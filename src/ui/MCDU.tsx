import { memo, useEffect, useRef, useState } from 'react';
import type { SimState } from '../core/bus';
import type { SimCommand } from '../worker/protocol';
import { distanceNm } from '../core/geo';
import { formatHdg } from '../core/units';
import { formatFreqMhz, searchWaypoints } from '../navdata/database';
import { routeDistanceNm } from '../fmgc/flightPlan';
import { computeFuelPrediction } from '../fmgc/fuelPrediction';
import { findProcedure, getProcedures } from '../fmgc/procedures';
import { takeoffSpeeds } from '../fmgc/performance';

type Page =
  | 'INIT'
  | 'INITB'
  | 'FPLN'
  | 'DIR'
  | 'PERF'
  | 'RADNAV'
  | 'PROG'
  | 'FUELPRED'
  | 'DEPARR'
  | 'TAKEOFF'
  | 'HOLD'
  | 'SEC'
  | 'WX'
  | 'APPR';

interface McduProps {
  state: SimState;
  send: (cmd: SimCommand) => void;
}

/** Page keys of the keyboard; the slew keys ← → turn the pages of a key. */
const PAGE_KEYS: Array<{ label: string; pages: Page[] }> = [
  { label: 'DIR', pages: ['DIR'] },
  { label: 'PROG', pages: ['PROG'] },
  { label: 'PERF', pages: ['TAKEOFF', 'PERF', 'APPR'] },
  { label: 'INIT', pages: ['INIT', 'INITB'] },
  { label: 'F-PLN', pages: ['FPLN', 'DEPARR', 'HOLD'] },
  { label: 'RAD NAV', pages: ['RADNAV'] },
  { label: 'FUEL PRED', pages: ['FUELPRED'] },
  { label: 'SEC F-PLN', pages: ['SEC'] },
  { label: 'ATC COMM', pages: ['WX'] },
];

interface Cell {
  label: string;
  value?: string;
  hint?: string;
  small?: boolean;
  active?: boolean;
  onLeft?: () => void;
  onRight?: () => void;
  leftTitle?: string;
  rightTitle?: string;
}

function parseNumber(input: string): number | null {
  const cleaned = input.replace(',', '.').replace(/FL/i, '').replace(/KT/i, '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Parses an MCDU constraint entry: `FL180`, `6000`, `220`, `6000/220`, `FL180/220`. */
export function parseConstraintInput(input: string): {
  altFt?: number | null;
  spdKt?: number | null;
} | null {
  const t = input.trim().toUpperCase();
  if (!t) return null;
  if (t === '-' || t === 'CLEAR') return { altFt: null, spdKt: null };
  const parseAlt = (s: string): number | null | undefined => {
    if (s === '') return undefined;
    if (s === '-') return null;
    let m = s.match(/^FL?(\d{2,3})$/);
    if (m) return Number(m[1]) * 100;
    m = s.match(/^A(\d{3,5})$/);
    if (m) return Number(m[1]);
    if (/^\d{3,5}$/.test(s)) {
      const n = Number(s);
      return n >= 800 ? n : undefined;
    }
    return undefined;
  };
  const parseSpd = (s: string): number | null | undefined => {
    if (s === '') return undefined;
    if (s === '-') return null;
    let m = s.match(/^S(\d{2,3})$/);
    if (m) return Number(m[1]);
    m = s.match(/^(\d{2,3})KT$/);
    if (m) return Number(m[1]);
    if (/^\d{2,3}$/.test(s)) return Number(s);
    return undefined;
  };
  if (t.includes('/')) {
    const [left, right] = t.split('/');
    const altFt = parseAlt(left.trim());
    const spdKt = parseSpd((right ?? '').trim());
    if (altFt === undefined && spdKt === undefined) return null;
    const out: { altFt?: number | null; spdKt?: number | null } = {};
    if (altFt !== undefined) out.altFt = altFt;
    if (spdKt !== undefined) out.spdKt = spdKt;
    return out;
  }
  if (/^(FL?|A)/.test(t)) {
    const altFt = parseAlt(t);
    return altFt === undefined ? null : { altFt };
  }
  if (/^\d{3,5}$/.test(t)) {
    const n = Number(t);
    return n <= 400 ? { spdKt: n } : { altFt: n };
  }
  if (/^(S|\d{2,3}KT$)/.test(t)) {
    const spdKt = parseSpd(t);
    return spdKt === undefined ? null : { spdKt };
  }
  if (/^\d{2,3}$/.test(t)) return { spdKt: Number(t) };
  return null;
}

/** Short constraint label for the F-PLN, e.g. `FL180/220`. */
export function constraintLabel(
  altFt: number | null | undefined,
  spdKt: number | null | undefined,
): string | undefined {
  const parts: string[] = [];
  if (altFt != null) parts.push(`FL${Math.round(altFt / 100)}`);
  if (spdKt != null) parts.push(`${Math.round(spdKt)}KT`);
  return parts.length ? parts.join('/') : undefined;
}

function McduComponent({ state, send }: McduProps) {
  const [page, setPage] = useState<Page>('INIT');
  const [scratch, setScratch] = useState('');
  const [offset, setOffset] = useState(0);
  const [msg, setMsg] = useState('');
  const lastMsgAt = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.mcduMessageAt !== lastMsgAt.current) {
      lastMsgAt.current = state.mcduMessageAt;
      setMsg(state.mcduMessage);
    }
  }, [state.mcduMessageAt, state.mcduMessage]);

  useEffect(() => {
    if (page === 'FPLN') {
      if (state.flightPlan.activeLeg < offset || state.flightPlan.activeLeg > offset + 5) {
        setOffset(Math.max(0, state.flightPlan.activeLeg - 1));
      }
    }
  }, [page, offset, state.flightPlan.activeLeg]);

  const plan = state.flightPlan;
  const routeDist = routeDistanceNm(plan);
  const fp = computeFuelPrediction(state);
  const suggestions =
    (page === 'INIT' || page === 'FPLN' || page === 'DIR') && scratch.trim().length >= 2
      ? searchWaypoints(scratch, 5)
      : [];

  const useScratchOrFill = (current: string, apply: (value: string) => void) => {
    if (!scratch.trim()) {
      setScratch(current);
      return;
    }
    apply(scratch.trim().toUpperCase());
  };

  const sendAndClear = (cmd: SimCommand) => {
    send(cmd);
    setScratch('');
  };

  const key = (text: string) => {
    if (text === 'CLR') setScratch((s) => s.slice(0, -1));
    else if (text === 'DEL') setScratch('');
    else if (text === 'SP') setScratch((s) => `${s} `);
    else setScratch((s) => (s.length < 24 ? s + text : s));
  };

  const pageKey = PAGE_KEYS.find((k) => k.pages.includes(page))!;
  const turnPage = (step: number) => {
    const n = pageKey.pages.length;
    setPage(pageKey.pages[(pageKey.pages.indexOf(page) + step + n) % n]);
  };
  const lastOffset = Math.max(0, state.flightPlan.legs.length - 6);
  const slew = (rows: number) => {
    if (page === 'FPLN') setOffset((o) => Math.max(0, Math.min(lastOffset, o + rows)));
  };
  const airport = () => {
    // AIRPORT key: next airport of the flight plan, the destination.
    setPage('FPLN');
    setOffset(lastOffset);
  };

  const lsk = (fn?: () => void) => () => fn?.();

  const pageInit = (): Cell[][] => [
    [
      {
        label: 'FROM',
        value: plan.origin || '----',
        onLeft: () => useScratchOrFill(plan.origin, (v) => sendAndClear({ type: 'mcdu', action: 'init', origin: v })),
      },
      {
        label: 'TO',
        value: plan.destination || '----',
        onRight: () => useScratchOrFill(plan.destination, (v) => sendAndClear({ type: 'mcdu', action: 'init', destination: v })),
      },
    ],
    [
      { label: 'CO RTE', value: `${plan.origin}/${plan.destination}`, small: true },
      {
        label: 'FL',
        value: `FL${Math.round(plan.cruiseAltFt / 100)}`,
        rightTitle: 'Enter cruise level',
        onRight: () => {
          if (!scratch.trim()) {
            setScratch(String(Math.round(plan.cruiseAltFt / 100)));
            return;
          }
          const fl = parseNumber(scratch);
          if (fl == null) {
            setMsg('INVALID ENTRY');
            return;
          }
          sendAndClear({ type: 'mcdu', action: 'setCruiseAlt', value: fl });
        },
      },
    ],
    [
      {
        label: 'ARR RWY',
        value: plan.arrivalRunway ?? '----',
        onLeft: () =>
          useScratchOrFill(plan.arrivalRunway ?? '', (v) =>
            sendAndClear({ type: 'mcdu', action: 'setArrival', runway: v }),
          ),
      },
      { label: 'TRIP', value: `${Math.round(routeDist)} NM` },
    ],
    [
      { label: 'GW', value: `${(state.grossWeightKg / 1000).toFixed(1)} T` },
      { label: 'WIND', value: `${Math.round(state.windDirDeg)}°/${Math.round(state.windKt)}` },
    ],
    [
      { label: 'TAS', value: `${Math.round(state.tasKt)} KT` },
      { label: 'PHASE', value: state.phase.replace('_', ' '), small: true },
    ],
    [
      { label: 'STATUS', value: 'INIT A', small: true },
      { label: 'NEXT', value: 'F-PLN', hint: 'LSK', onRight: () => setPage('FPLN') },
    ],
  ];

  const infoCell = (label: string, value: string, small = false): Cell => ({
    label,
    value,
    small,
    onLeft: () => setMsg(`${label} ${value} — COMPUTED VALUE`),
    onRight: () => setMsg(`${label} ${value} — COMPUTED VALUE`),
  });

  const pageInitB = (): Cell[][] => [
    [infoCell('TAXI', `${fp.taxiKg} KG`), infoCell('TRIP', `${fp.tripKg} KG`)],
    [
      infoCell('RTE RSV', `${fp.routeReserveKg} KG`),
      infoCell('FINAL', `${fp.finalReserveKg} KG`),
    ],
    [infoCell('ALTN', `${fp.alternateKg} KG`), infoCell('FOB', `${fp.fobKg} KG`)],
    [
      infoCell('MIN FUEL', `${fp.minFuelKg} KG`),
      infoCell('EXTRA', `${fp.extraKg} KG`),
    ],
    [
      infoCell('GW', `${fp.grossWeightT.toFixed(1)} T`),
      infoCell('ZFW', `${fp.zeroFuelT.toFixed(1)} T`),
    ],
    [
      { label: 'PAX', value: String(state.perf.paxCount), onLeft: () => setField('pax', state.perf.paxCount) },
      { label: 'CARGO', value: `${state.perf.cargoKg} KG`, onRight: () => setField('cargo', state.perf.cargoKg) },
    ],
    [
      { label: 'CG', value: `${state.perf.cgPct.toFixed(1)} %`, onLeft: () => setField('cg', state.perf.cgPct) },
      { label: 'COST IDX', value: String(state.perf.costIndex), onRight: () => setField('costIndex', state.perf.costIndex) },
    ],
    [
      { label: 'STATUS', value: 'INIT B', small: true },
      {
        label: 'NEXT',
        value: 'FUEL PRED',
        hint: 'LSK',
        onRight: () => setPage('FUELPRED'),
      },
    ],
  ];

  const pageFuelPred = (): Cell[][] => [
    [infoCell('FOB', `${fp.fobKg} KG`), infoCell('GW', `${fp.grossWeightT.toFixed(1)} T`)],
    [
      infoCell('TRIP', `${fp.remainingTripKg} KG`),
      infoCell('END', `${fp.endFuelKg} KG`),
    ],
    [
      infoCell('RTE RSV', `${fp.routeReserveKg} KG`),
      infoCell('ALTN', `${fp.alternateKg} KG`),
    ],
    [
      infoCell('FINAL', `${fp.finalReserveKg} KG`),
      infoCell('MIN FUEL', `${fp.minFuelKg} KG`),
    ],
    [
      infoCell('DEST DIST', `${fp.destDistNm} NM`),
      infoCell('DEST ETA', `${fp.destEtaMin} MIN`),
    ],
    [
      { label: 'STATUS', value: 'FUEL PRED', small: true },
      {
        label: 'NEXT',
        value: 'PROG',
        hint: 'LSK',
        onRight: () => setPage('PROG'),
      },
    ],
  ];

  const pageDepArr = (): Cell[][] => {
    const sids = getProcedures(plan.origin, 'SID');
    const stars = getProcedures(plan.destination, 'STAR', plan.arrivalRunway);

    const cycleSid = () => {
      if (sids.length === 0) {
        setMsg('NO SID AVAILABLE');
        return;
      }
      const idx = sids.findIndex((p) => p.id === plan.sid);
      const next = idx + 1 < sids.length ? sids[idx + 1] : null;
      send({ type: 'mcdu', action: 'setSid', ident: next?.id ?? '' });
    };
    const clearSid = () => send({ type: 'mcdu', action: 'setSid', ident: '' });
    const cycleSidTrans = () => {
      const proc = plan.sid ? findProcedure(plan.sid, 'SID') : null;
      const trans = proc?.transitions ?? [];
      if (!trans.length) {
        setMsg('NO TRANS AVAILABLE');
        return;
      }
      const missing = trans.find((t) => !plan.legs.some((l) => l.ident === t));
      if (!missing) {
        setMsg('TRANS IN PLAN');
        return;
      }
      send({ type: 'mcdu', action: 'insertWaypoint', ident: missing, index: 1 });
    };
    const cycleStar = () => {
      if (stars.length === 0) {
        setMsg('NO STAR AVAILABLE');
        return;
      }
      const idx = stars.findIndex((p) => p.id === plan.star);
      const next = idx + 1 < stars.length ? stars[idx + 1] : null;
      send({ type: 'mcdu', action: 'setStar', ident: next?.id ?? '' });
    };
    const clearStar = () => send({ type: 'mcdu', action: 'setStar', ident: '' });
    const cycleStarTrans = () => {
      const proc = plan.star ? findProcedure(plan.star, 'STAR') : null;
      const trans = proc?.transitions ?? [];
      if (!trans.length) {
        setMsg('NO TRANS AVAILABLE');
        return;
      }
      const missing = trans.find((t) => !plan.legs.some((l) => l.ident === t));
      if (!missing) {
        setMsg('TRANS IN PLAN');
        return;
      }
      send({ type: 'mcdu', action: 'insertWaypoint', ident: missing, index: Math.max(1, plan.legs.length - 1) });
    };

    return [
      [
        { label: 'ORIGIN', value: plan.origin },
        { label: 'DEST', value: plan.destination },
      ],
      [
        {
          label: 'SID',
          value: plan.sid ?? '----',
          hint: sids.length ? `${sids.length} AVAIL` : 'NONE',
          onLeft: cycleSid,
          leftTitle: 'Next SID',
        },
        {
          label: 'CLEAR SID',
          value: 'CLEAR',
          onRight: clearSid,
          rightTitle: 'Delete the SID',
        },
      ],
      [
        {
          label: 'STAR',
          value: plan.star ?? '----',
          hint: stars.length ? `${stars.length} AVAIL` : 'NONE',
          onLeft: cycleStar,
          leftTitle: 'Next STAR',
        },
        {
          label: 'CLEAR STAR',
          value: 'CLEAR',
          onRight: clearStar,
          rightTitle: 'Delete the STAR',
        },
      ],
      [
        { label: 'SID RWY', value: sids[0]?.runway ?? '----' },
        { label: 'STAR RWY', value: stars[0]?.runway ?? plan.arrivalRunway ?? '----' },
      ],
      [
        {
          label: 'SID TRANS',
          value: plan.sid ? (findProcedure(plan.sid, 'SID')?.transitions?.join(' ') ?? '----') : '----',
          onLeft: cycleSidTrans,
          leftTitle: 'Insert next SID transition fix',
        },
        {
          label: 'STAR TRANS',
          value: plan.star ? (findProcedure(plan.star, 'STAR')?.transitions?.join(' ') ?? '----') : '----',
          onRight: cycleStarTrans,
          rightTitle: 'Insert next STAR transition fix',
        },
      ],
      [
        { label: 'ARR RWY', value: plan.arrivalRunway ?? '----' },
        { label: 'APP', value: plan.arrivalRunway ? 'ILS' : '---' },
      ],
      [
        { label: 'F-PLN', value: 'BACK', onLeft: () => setPage('FPLN') },
        { label: 'INIT', value: 'BACK', onRight: () => setPage('INIT') },
      ],
    ];
  };

  const pageFpln = (): Cell[][] => {
    const rows: Cell[][] = [];
    const count = 6;
    for (let i = 0; i < count; i += 1) {
      const index = offset + i;
      const leg = plan.legs[index];
      const next = plan.legs[index + 1];
      if (!leg) {
        rows.push([{ label: '', value: '' }, { label: '', value: '' }]);
        continue;
      }
      const active = index === plan.activeLeg;
      const passed = index < plan.activeLeg;
      const seg = next ? distanceNm(leg.lat, leg.lon, next.lat, next.lon) : 0;
      const cstrParts: string[] = [];
      const cstr = constraintLabel(leg.altConstraintFt, leg.speedConstraintKt);
      if (cstr) cstrParts.push(cstr);
      if (leg.hold) cstrParts.push('HOLD');
      if (leg.missedApproach) cstrParts.push('MIS');
      const leftAction = () => {
        if (scratch.trim().toUpperCase() === 'DEL') {
          sendAndClear({ type: 'mcdu', action: 'deleteLeg', index });
          return;
        }
        const c = parseConstraintInput(scratch.trim());
        if (c) {
          sendAndClear({ type: 'mcdu', action: 'setConstraint', index, ...c });
          return;
        }
        if (scratch.trim()) {
          sendAndClear({ type: 'mcdu', action: 'insertWaypoint', ident: scratch.trim().toUpperCase(), index });
          return;
        }
        setScratch(leg.ident);
      };
      const rightAction = () => {
        if (scratch.trim()) {
          sendAndClear({ type: 'mcdu', action: 'directTo', ident: scratch.trim().toUpperCase() });
          return;
        }
        if (index > 0) send({ type: 'mcdu', action: 'directTo', ident: leg.ident });
      };
      rows.push([
        {
          label: `${active ? '→' : passed ? '·' : ' '} ${String(index).padStart(2, '0')}`,
          value: `${leg.ident}${leg.kind === 'airport' ? ' ⬛' : ''}`,
          active,
          onLeft: leftAction,
          leftTitle: 'Constraint FL180 · 220 · FL180/220 · waypoint ident to insert · DEL to delete',
          onRight: rightAction,
          rightTitle: 'DIRECT TO this waypoint',
        },
        {
          label: next ? 'DIST' : 'DEST',
          value: next ? `${Math.round(seg)} NM` : '----',
          hint: cstrParts.length ? cstrParts.join(' ') : undefined,
          active,
        },
      ]);
    }
    return rows;
  };

  const pageDir = (): Cell[][] => [
    [
      {
        label: 'WAYPOINT',
        value: scratch || '----',
        active: true,
        onLeft: () => {
          if (!scratch.trim()) {
            const wp = plan.legs[plan.activeLeg];
            setScratch(wp ? wp.ident : '');
            return;
          }
          sendAndClear({ type: 'mcdu', action: 'directTo', ident: scratch.trim().toUpperCase() });
        },
      },
      { label: 'ACTIVE', value: plan.legs[plan.activeLeg]?.ident ?? '----' },
    ],
    [
      { label: 'INSERT', value: 'DIRECT TO', hint: 'LSK 1L', onLeft: () => {
        if (!scratch.trim()) {
          setMsg('ENTER A WAYPOINT');
          return;
        }
        sendAndClear({ type: 'mcdu', action: 'directTo', ident: scratch.trim().toUpperCase() });
      } },
      { label: 'DIST', value: `${Math.round(state.nextWpDistNm)} NM` },
    ],
    [
      { label: 'DIR TO', value: 'EXECUTE', small: true, onLeft: () => {
        if (!scratch.trim()) {
          setMsg('ENTER A WAYPOINT');
          return;
        }
        sendAndClear({ type: 'mcdu', action: 'directTo', ident: scratch.trim().toUpperCase() });
      } },
      { label: 'CRS', value: state.nextWpCourseTrue != null ? formatHdg(state.nextWpCourseTrue - state.magVarDeg) : '---' },
    ],
    [
      { label: 'F-PLN', value: 'BACK', onLeft: () => setPage('FPLN') },
      { label: 'INIT', value: 'BACK', onRight: () => setPage('INIT') },
    ],
  ];

  const pagePerf = (): Cell[][] => [
    [
      { label: 'V1', value: String(state.perf.v1), onLeft: () => setField('v1', state.perf.v1) },
      { label: 'VR', value: String(state.perf.vr), onRight: () => setField('vr', state.perf.vr) },
    ],
    [
      { label: 'V2', value: String(state.perf.v2), onLeft: () => setField('v2', state.perf.v2) },
      { label: 'FLX', value: `${state.perf.flexC}°`, onRight: () => setField('flex', state.perf.flexC) },
    ],
    [
      { label: 'QNH', value: String(state.qnhHpa), onLeft: () => {
        if (!scratch.trim()) {
          setScratch(String(state.qnhHpa));
          return;
        }
        const n = parseNumber(scratch);
        if (n == null) setMsg('INVALID QNH');
        else sendAndClear({ type: 'mcdu', action: 'setQnh', value: n });
      } },
      { label: 'VAPP', value: String(state.perf.vapp), onRight: () => setField('vapp', state.perf.vapp) },
    ],
    [
      { label: 'TRANS ALT', value: String(state.perf.transAltFt), onLeft: () => setField('transAlt', state.perf.transAltFt) },
      { label: 'GW', value: `${(state.grossWeightKg / 1000).toFixed(1)} T` },
    ],
    [
      { label: 'TGT SPD', value: `${state.targetSpeedKt} KT`, small: true },
      { label: 'MACH', value: state.targetMach.toFixed(2), small: true },
    ],
    [
      { label: 'INIT', value: 'BACK', onLeft: () => setPage('INIT') },
      { label: 'F-PLN', value: 'BACK', onRight: () => setPage('FPLN') },
    ],
  ];

  const pageTakeoff = (): Cell[][] => {
    const to = takeoffSpeeds(state.grossWeightKg, state.perf.flexC, state.perf.paxCount);
    return [
      [
        { label: 'V1', value: String(state.perf.v1), onLeft: () => setField('v1', state.perf.v1) },
        { label: 'VR', value: String(state.perf.vr), onRight: () => setField('vr', state.perf.vr) },
      ],
      [
        { label: 'V2', value: String(state.perf.v2), onLeft: () => setField('v2', state.perf.v2) },
        { label: 'FLX', value: `${state.perf.flexC}°`, onRight: () => setField('flex', state.perf.flexC) },
      ],
      [
        {
          label: 'SPEEDS',
          value: 'COMPUTE',
          hint: `V1 ${to.v1} VR ${to.vr} V2 ${to.v2}`,
          onLeft: () => send({ type: 'mcdu', action: 'takeoffCalc' }),
          leftTitle: 'Compute V1/VR/V2 from weight and FLEX',
        },
        { label: 'FLEX N1', value: `${to.flexN1.toFixed(1)} %`, small: true },
      ],
      [
        { label: 'CG', value: `${state.perf.cgPct.toFixed(1)} %`, onLeft: () => setField('cg', state.perf.cgPct) },
        { label: 'GW', value: `${(state.grossWeightKg / 1000).toFixed(1)} T` },
      ],
      [
        { label: 'PAX', value: String(state.perf.paxCount), onLeft: () => setField('pax', state.perf.paxCount) },
        { label: 'FLAPS', value: state.flaps === 0 ? 'UP' : String(state.flaps) },
      ],
      [
        { label: 'PERF', value: 'BACK', onLeft: () => setPage('PERF') },
        { label: 'F-PLN', value: 'BACK', onRight: () => setPage('FPLN') },
      ],
    ];
  };

  const pageHold = (): Cell[][] => [
    [
      {
        label: 'HOLD FIX',
        value: scratch || state.holdIdent || plan.legs[plan.activeLeg]?.ident || '----',
        active: true,
        onLeft: () => {
          const ident = scratch.trim().toUpperCase() || plan.legs[plan.activeLeg]?.ident || '';
          if (!ident) {
            setMsg('ENTER A FIX');
            return;
          }
          sendAndClear({ type: 'mcdu', action: 'hold', ident });
        },
      },
      { label: 'STATE', value: state.holdActive ? `ACTIVE ${state.holdIdent}` : 'OFF' },
    ],
    [
      {
        label: 'SET HOLD',
        value: 'EXECUTE',
        hint: 'LSK 1L',
        onLeft: () => {
          const ident = scratch.trim().toUpperCase() || plan.legs[plan.activeLeg]?.ident || '';
          if (!ident) {
            setMsg('ENTER A FIX');
            return;
          }
          sendAndClear({ type: 'mcdu', action: 'hold', ident });
        },
      },
      {
        label: 'CLEAR',
        value: 'EXIT HOLD',
        onRight: () => send({ type: 'mcdu', action: 'holdClear' }),
      },
    ],
    [
      { label: 'F-PLN', value: 'BACK', onLeft: () => setPage('FPLN') },
      { label: 'DIR', value: 'BACK', onRight: () => setPage('DIR') },
    ],
  ];

  const pageSec = (): Cell[][] => {
    const sec = state.secFlightPlan;
    return [
      [
        { label: 'SEC RTE', value: sec ? `${sec.origin}/${sec.destination}` : '----', small: true },
        { label: 'LEGS', value: sec ? String(sec.legs.length) : '----' },
      ],
      [
        { label: 'SEC FIXES', value: sec ? sec.legs.map((l) => l.ident).slice(0, 4).join(' ') : 'NO SEC', small: true },
        {
          label: 'COPY ACTIVE',
          value: 'COPY',
          onRight: () => send({ type: 'mcdu', action: 'secCopy' }),
          rightTitle: 'Copy active plan to SEC',
        },
      ],
      [
        {
          label: 'SWAP',
          value: 'ACTIVATE SEC',
          onLeft: () => send({ type: 'mcdu', action: 'secSwap' }),
          leftTitle: 'Swap active and SEC plans',
        },
        {
          label: 'ERASE',
          value: 'DELETE SEC',
          onRight: () => send({ type: 'mcdu', action: 'secErase' }),
          rightTitle: 'Erase the SEC plan',
        },
      ],
      [
        { label: 'F-PLN', value: 'BACK', onLeft: () => setPage('FPLN') },
        { label: 'INIT', value: 'BACK', onRight: () => setPage('INIT') },
      ],
    ];
  };

  const pageWx = (): Cell[][] => {
    const presets = ['CAVOK', 'RAIN', 'CROSSWIND', 'STORM', 'WINTER'];
    const rows: Cell[][] = [
      [
        { label: 'METAR', value: state.metar || '----', small: true },
        { label: 'WX', value: state.weatherPreset, small: true },
      ],
      [
        { label: 'ATIS', value: state.atis || '----', small: true },
        { label: 'QNH', value: String(state.qnhHpa) },
      ],
    ];
    for (let i = 0; i < presets.length; i += 2) {
      const left = presets[i];
      const right = presets[i + 1];
      rows.push([
        {
          label: 'PRESET',
          value: left,
          active: state.weatherPreset === left,
          onLeft: () => send({ type: 'mcdu', action: 'setWeatherPreset', ident: left }),
        },
        right
          ? {
              label: 'PRESET',
              value: right,
              active: state.weatherPreset === right,
              onRight: () => send({ type: 'mcdu', action: 'setWeatherPreset', ident: right }),
            }
          : { label: '', value: '' },
      ]);
    }
    rows.push([
      {
        label: 'RWY DRY',
        value: 'NORMAL',
        active: state.runwayCond === 'DRY',
        onLeft: () => send({ type: 'mcdu', action: 'setRunwayCond', cond: 'DRY' }),
      },
      {
        label: 'RWY WET',
        value: 'REDUCED',
        active: state.runwayCond === 'WET',
        onRight: () => send({ type: 'mcdu', action: 'setRunwayCond', cond: 'WET' }),
      },
    ]);
    rows.push([
      {
        label: 'RWY CONTAM',
        value: 'POOR',
        active: state.runwayCond === 'CONTAMINATED',
        onLeft: () => send({ type: 'mcdu', action: 'setRunwayCond', cond: 'CONTAMINATED' }),
      },
      {
        label: 'RWY STATE',
        value: state.runwayCond,
        small: true,
      },
    ]);
    rows.push([
      { label: 'PROG', value: 'BACK', onLeft: () => setPage('PROG') },
      { label: 'INIT', value: 'BACK', onRight: () => setPage('INIT') },
    ]);
    return rows;
  };

  const pageAppr = (): Cell[][] => [
    [
      {
        label: 'ILS',
        value: formatFreqMhz(state.radio.ilsFreq),
        hint: state.radio.ilsIdent ?? '----',
        onLeft: () => setRadio('ils', state.radio.ilsFreq),
      },
      {
        label: 'RWY',
        value: state.radio.ilsRunway ?? plan.arrivalRunway ?? '----',
        hint: state.radio.ilsCat ? `CAT ${state.radio.ilsCat}` : plan.destination,
      },
    ],
    [
      { label: 'CRS', value: state.radio.ilsCourseTrue != null ? formatHdg(state.radio.ilsCourseTrue - state.magVarDeg) : '---' },
      { label: 'G/S', value: state.radio.ilsGsAngle != null ? `${state.radio.ilsGsAngle.toFixed(1)}°` : '---' },
    ],
    [
      { label: 'DH', value: state.radio.ilsCat === 'III' ? 'DH 50 FT' : 'DH 200 FT', small: true },
      { label: 'VOR RAW', value: `${state.radio.nav1Ident ?? '---'} ${state.radio.nav1DistNm != null ? state.radio.nav1DistNm.toFixed(1) : '--'} NM`, small: true },
    ],
    [
      {
        label: 'MISSED APPR',
        value: 'LOAD',
        hint: plan.arrivalRunway ?? 'NO RWY',
        onLeft: () => send({ type: 'mcdu', action: 'missedApproach' }),
        leftTitle: 'Load missed-approach legs',
      },
      { label: 'VOR2', value: `${state.radio.nav2Ident ?? '---'}`, small: true },
    ],
    [
      { label: 'RAD NAV', value: 'BACK', onLeft: () => setPage('RADNAV') },
      { label: 'F-PLN', value: 'BACK', onRight: () => setPage('FPLN') },
    ],
  ];

  const setField = (field: 'v1' | 'vr' | 'v2' | 'flex' | 'vapp' | 'transAlt' | 'costIndex' | 'pax' | 'cargo' | 'cg', current: number) => {
    if (!scratch.trim()) {
      setScratch(String(current));
      return;
    }
    const n = parseNumber(scratch);
    if (n == null) {
      setMsg('INVALID VALUE');
      return;
    }
    sendAndClear({ type: 'mcdu', action: 'setPerf', field, value: n });
  };


  const pageRadNav = (): Cell[][] => [
    [
      {
        label: 'VOR1',
        value: formatFreqMhz(state.radio.nav1Freq),
        hint: state.radio.nav1Ident ?? '----',
        onLeft: () => setRadio('nav1', state.radio.nav1Freq),
      },
      {
        label: 'VOR2',
        value: formatFreqMhz(state.radio.nav2Freq),
        hint: state.radio.nav2Ident ?? '----',
        onRight: () => setRadio('nav2', state.radio.nav2Freq),
      },
    ],
    [
      {
        label: 'ILS',
        value: formatFreqMhz(state.radio.ilsFreq),
        hint: state.radio.ilsIdent ?? '----',
        onLeft: () => setRadio('ils', state.radio.ilsFreq),
      },
      {
        label: 'AUTO',
        value: plan.arrivalRunway ?? '----',
        hint: `${plan.destination}`,
      },
    ],
    [
      { label: 'RADIAL', value: state.radio.nav1RadialDeg != null ? `${Math.round(state.radio.nav1RadialDeg)}° ${state.radio.nav1ToFrom ?? ''}` : '---' },
      { label: 'DME', value: state.radio.nav1DistNm != null ? `${state.radio.nav1DistNm.toFixed(1)} NM` : '---' },
    ],
    [
      { label: 'ILS CRS', value: state.radio.ilsCourseTrue != null ? formatHdg(state.radio.ilsCourseTrue - state.magVarDeg) : '---' },
      { label: 'DME', value: state.radio.dmeNm != null ? `${state.radio.dmeNm.toFixed(1)} NM` : '---' },
    ],
    [
      { label: 'LOC', value: state.radio.locValid ? `${state.radio.locDots.toFixed(2)} DOT` : 'NO SIGNAL', small: true },
      { label: 'G/S', value: state.radio.gsValid ? `${state.radio.gsDots.toFixed(2)} DOT` : 'NO SIGNAL', small: true },
    ],
    [
      { label: 'PROG', value: 'VIEW', onLeft: () => setPage('PROG') },
      { label: 'INIT', value: 'BACK', onRight: () => setPage('INIT') },
    ],
  ];

  const setRadio = (radio: 'nav1' | 'nav2' | 'ils', current: number) => {
    if (!scratch.trim()) {
      setScratch(formatFreqMhz(current));
      return;
    }
    const freq = parseNumber(scratch);
    if (freq == null || freq < 108 || freq > 118) {
      setMsg('INVALID FREQUENCY');
      return;
    }
    sendAndClear({ type: 'mcdu', action: 'setRadio', radio, value: freq });
  };

  const pageProg = (): Cell[][] => [
    [
      { label: 'POSITION', value: `${state.lat.toFixed(3)} ${state.lon.toFixed(3)}`, small: true },
      { label: 'PHASE', value: state.phase, small: true },
    ],
    [
      { label: 'ALT', value: `${Math.round(state.altFt)} FT` },
      { label: 'GS', value: `${Math.round(state.gsKt)} KT` },
    ],
    [
      { label: 'NEXT', value: state.nextWpIdent ?? '----' },
      { label: 'DIST', value: `${Math.round(state.nextWpDistNm)} NM` },
    ],
    [
      { label: 'DEST', value: plan.destination },
      { label: 'REMAIN', value: `${Math.round(state.distToDestNm)} NM` },
    ],
    [
      { label: 'T/D', value: state.tdDistNm != null ? `${Math.round(state.tdDistNm)} NM` : '---' },
      { label: 'ETE', value: `${Math.round(state.eteMin)} MIN` },
    ],
    [
      { label: 'WIND', value: `${Math.round(state.windDirDeg)}°/${Math.round(state.windKt)}` },
      { label: 'OAT', value: `${Math.round(state.oatC)}°C` },
    ],
  ];

  const pageCells = (() => {
    switch (page) {
      case 'INIT':
        return pageInit();
      case 'INITB':
        return pageInitB();
      case 'FPLN':
        return pageFpln();
      case 'DIR':
        return pageDir();
      case 'PERF':
        return pagePerf();
      case 'RADNAV':
        return pageRadNav();
      case 'PROG':
        return pageProg();
      case 'FUELPRED':
        return pageFuelPred();
      case 'DEPARR':
        return pageDepArr();
      case 'TAKEOFF':
        return pageTakeoff();
      case 'HOLD':
        return pageHold();
      case 'SEC':
        return pageSec();
      case 'WX':
        return pageWx();
      case 'APPR':
        return pageAppr();
    }
  })();

  const title =
    page === 'INIT'
      ? 'INIT A'
      : page === 'INITB'
        ? 'INIT B'
        : page === 'FUELPRED'
          ? 'FUEL PRED'
          : page === 'DEPARR'
            ? 'DEP/ARR'
            : page === 'RADNAV'
              ? 'RAD NAV'
              : page === 'SEC'
                ? 'SEC F-PLN'
                : page;

  return (
    <section className="mcdu">
      <div className="panel-title">
        <span>MCDU</span>
        <span className="panel-sub">FMS 1</span>
      </div>
      <div className="mcdu-screen">
        <div className="mcdu-screen-head">
          <span className="mcdu-airline">A320 SIM</span>
          <span className="mcdu-page-title">{title}</span>
          <span className="mcdu-page-num">{pageKey.pages.indexOf(page) + 1}/{pageKey.pages.length}{pageKey.pages.length > 1 ? ' ←→' : ''}</span>
        </div>
        <div className="mcdu-lines">
          {pageCells.map((row, rowIndex) => (
            <div className="mcdu-row" key={`row-${rowIndex}`}>
              <button type="button" className="lsk lsk-left" onClick={lsk(row[0]?.onLeft)} title={row[0]?.leftTitle ?? 'Left LSK'}>
                ‹
              </button>
              <div className={`mcdu-cell left ${row[0]?.active ? 'is-active' : ''}`}>
                <span className="mcdu-label">{row[0]?.label}</span>
                <span className={`mcdu-value ${row[0]?.small ? 'is-small' : ''}`}>{row[0]?.value}</span>
                {row[0]?.hint && <span className="mcdu-hint">{row[0]?.hint}</span>}
              </div>
              <div className={`mcdu-cell right ${row[1]?.active ? 'is-active' : ''}`}>
                <span className="mcdu-label">{row[1]?.label}</span>
                <span className={`mcdu-value ${row[1]?.small ? 'is-small' : ''}`}>{row[1]?.value}</span>
                {row[1]?.hint && <span className="mcdu-hint">{row[1]?.hint}</span>}
              </div>
              <button type="button" className="lsk lsk-right" onClick={lsk(row[1]?.onRight)} title={row[1]?.rightTitle ?? 'Right LSK'}>
                ›
              </button>
            </div>
          ))}
        </div>

        <div className="mcdu-scratch-row">
          <span className="mcdu-scratch-label">SCRATCHPAD</span>
          <input
            ref={inputRef}
            className="mcdu-scratch"
            value={scratch}
            onChange={(e) => setScratch(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setScratch('');
              }
            }}
            placeholder="Type or use the keypad below"
            spellCheck={false}
          />
          <button type="button" className="mcdu-clr" onClick={() => setScratch('')}>CLR</button>
        </div>
        {suggestions.length > 0 && (
          <div className="mcdu-suggestions">
            {suggestions.map((w) => (
              <button
                key={`${w.ident}-${w.kind}`}
                type="button"
                onClick={() => setScratch(w.ident)}
                title={w.name}
              >
                {w.ident}
                <small>{w.kind === 'airport' ? 'APT' : 'NAV'}</small>
              </button>
            ))}
          </div>
        )}
        <div className="mcdu-status">{msg || state.mcduMessage || 'READY'}</div>
      </div>

      <div className="mcdu-page-keys">
        {PAGE_KEYS.map((k) => (
          <button key={k.label} type="button" onClick={() => setPage(k.pages[0])}>{k.label}</button>
        ))}
        <button type="button" onClick={airport}>AIRPORT</button>
        <button type="button" aria-label="Previous page" onClick={() => turnPage(-1)}>←</button>
        <button type="button" aria-label="Next page" onClick={() => turnPage(1)}>→</button>
        <button type="button" aria-label="Scroll up" onClick={() => slew(-1)}>↑</button>
        <button type="button" aria-label="Scroll down" onClick={() => slew(1)}>↓</button>
      </div>

      <div className="mcdu-keypad">
        {['ABCDEFGHIJKLM', 'NOPQRSTUVWXYZ', '0123456789./'].map((row) => (
          <div className="mcdu-key-row" key={row}>
            {row.split('').map((ch) => (
              <button key={ch} type="button" onClick={() => key(ch)}>
                {ch}
              </button>
            ))}
          </div>
        ))}
        <div className="mcdu-key-row">
          <button type="button" onClick={() => key('SP')}>SP</button>
          <button type="button" onClick={() => key('CLR')}>CLR</button>
          <button type="button" onClick={() => key('DEL')}>DEL</button>
        </div>
      </div>
    </section>
  );
}


const mcduSignature = (s: SimState): string =>
  [
    s.flightPlan.origin,
    s.flightPlan.destination,
    s.flightPlan.arrivalRunway,
    s.flightPlan.cruiseAltFt,
    s.flightPlan.activeLeg,
    s.flightPlan.legs.map((l) => `${l.ident}:${l.kind}:${l.altConstraintFt ?? ''}:${l.speedConstraintKt ?? ''}:${l.hold ? 'H' : ''}:${l.missedApproach ? 'M' : ''}`).join(','),
    s.perf.v1,
    s.perf.vr,
    s.perf.v2,
    s.perf.flexC,
    s.perf.vapp,
    s.perf.transAltFt,
    s.perf.costIndex,
    s.perf.paxCount,
    s.perf.cargoKg,
    s.perf.cgPct,
    s.radio.ilsFreq,
    s.radio.nav1Freq,
    s.radio.nav2Freq,
    s.radio.nav1Ident,
    s.radio.nav2Ident,
    s.radio.ilsIdent,
    s.radio.nav1RadialDeg == null ? '' : Math.round(s.radio.nav1RadialDeg),
    s.radio.nav1ToFrom,
    s.radio.nav1DistNm == null ? '' : s.radio.nav1DistNm.toFixed(0),
    s.radio.dmeNm == null ? '' : s.radio.dmeNm.toFixed(1),
    s.radio.ilsCourseTrue == null ? '' : Math.round(s.radio.ilsCourseTrue),
    s.radio.ilsCat,
    s.radio.ilsGsAngle == null ? '' : s.radio.ilsGsAngle.toFixed(1),
    s.radio.ilsRunway,
    s.holdIdent,
    s.holdActive,
    s.runwayCond,
    s.secFlightPlan ? s.secFlightPlan.legs.map((l) => l.ident).join(',') : '',
    s.metar,
    s.weatherPreset,
    s.flaps,
    s.radio.locDots.toFixed(1),
    s.radio.gsDots.toFixed(1),
    s.radio.locValid,
    s.radio.gsValid,
    s.qnhHpa,
    s.baroStd,
    s.phase,
    s.mcduMessage,
    s.mcduMessageAt,
    s.grossWeightKg.toFixed(1),
    Math.round(s.windDirDeg),
    Math.round(s.windKt),
    s.lat.toFixed(3),
    s.lon.toFixed(3),
    Math.round(s.altFt),
    Math.round(s.gsKt),
    s.nextWpIdent,
    s.nextWpCourseTrue == null ? '' : Math.round(s.nextWpCourseTrue),
    Math.round(s.nextWpDistNm),
    Math.round(s.gsKt),
    Math.round(s.distToDestNm),
    Math.round(s.eteMin),
    s.tdDistNm == null ? '' : Math.round(s.tdDistNm),
    Math.round(s.oatC),
    Math.round(s.tasKt),
    Math.round(s.targetSpeedKt),
    s.targetMach.toFixed(2),
  ].join('|');

export const MCDU = memo(
  McduComponent,
  (a, b) => a.send === b.send && mcduSignature(a.state) === mcduSignature(b.state),
);
