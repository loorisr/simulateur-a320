import { memo, useEffect, useRef, useState } from 'react';
import type { SimState } from '../core/bus';
import type { SimCommand } from '../worker/protocol';
import { distanceNm } from '../core/geo';
import { formatHdg } from '../core/units';
import { formatFreqMhz, searchWaypoints } from '../navdata/database';
import { routeDistanceNm } from '../fmgc/flightPlan';
import { computeFuelPrediction } from '../fmgc/fuelPrediction';
import { getProcedures } from '../fmgc/procedures';

type Page = 'INIT' | 'INITB' | 'FPLN' | 'DIR' | 'PERF' | 'RADNAV' | 'PROG' | 'FUELPRED' | 'DEPARR';

interface McduProps {
  state: SimState;
  send: (cmd: SimCommand) => void;
}

const PAGES: Array<{ id: Page; label: string }> = [
  { id: 'INIT', label: 'INIT' },
  { id: 'INITB', label: 'INIT B' },
  { id: 'FPLN', label: 'F-PLN' },
  { id: 'DIR', label: 'DIR' },
  { id: 'PERF', label: 'PERF' },
  { id: 'RADNAV', label: 'RAD NAV' },
  { id: 'PROG', label: 'PROG' },
  { id: 'FUELPRED', label: 'FUEL PRED' },
  { id: 'DEPARR', label: 'DEP/ARR' },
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
        rightTitle: 'Saisir le niveau de croisière',
        onRight: () => {
          if (!scratch.trim()) {
            setScratch(String(Math.round(plan.cruiseAltFt / 100)));
            return;
          }
          const fl = parseNumber(scratch);
          if (fl == null) {
            setMsg('ENTRÉE INVALIDE');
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
    onLeft: () => setMsg(`${label} ${value} — VALEUR CALCULÉE`),
    onRight: () => setMsg(`${label} ${value} — VALEUR CALCULÉE`),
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
        setMsg('AUCUNE SID DISPONIBLE');
        return;
      }
      const idx = sids.findIndex((p) => p.id === plan.sid);
      const next = idx + 1 < sids.length ? sids[idx + 1] : null;
      send({ type: 'mcdu', action: 'setSid', ident: next?.id ?? '' });
    };
    const clearSid = () => send({ type: 'mcdu', action: 'setSid', ident: '' });
    const cycleStar = () => {
      if (stars.length === 0) {
        setMsg('AUCUNE STAR DISPONIBLE');
        return;
      }
      const idx = stars.findIndex((p) => p.id === plan.star);
      const next = idx + 1 < stars.length ? stars[idx + 1] : null;
      send({ type: 'mcdu', action: 'setStar', ident: next?.id ?? '' });
    };
    const clearStar = () => send({ type: 'mcdu', action: 'setStar', ident: '' });

    return [
      [
        { label: 'ORIGIN', value: plan.origin },
        { label: 'DEST', value: plan.destination },
      ],
      [
        {
          label: 'SID',
          value: plan.sid ?? '----',
          hint: sids.length ? `${sids.length} DISPO` : 'NONE',
          onLeft: cycleSid,
          leftTitle: 'SID suivante',
        },
        {
          label: 'EFFACER SID',
          value: 'CLEAR',
          onRight: clearSid,
          rightTitle: 'Effacer la SID',
        },
      ],
      [
        {
          label: 'STAR',
          value: plan.star ?? '----',
          hint: stars.length ? `${stars.length} DISPO` : 'NONE',
          onLeft: cycleStar,
          leftTitle: 'STAR suivante',
        },
        {
          label: 'EFFACER STAR',
          value: 'CLEAR',
          onRight: clearStar,
          rightTitle: 'Effacer la STAR',
        },
      ],
      [
        { label: 'SID RWY', value: sids[0]?.runway ?? '----' },
        { label: 'STAR RWY', value: stars[0]?.runway ?? plan.arrivalRunway ?? '----' },
      ],
      [
        { label: 'ARR RWY', value: plan.arrivalRunway ?? '----' },
        { label: 'APP', value: plan.arrivalRunway ? 'ILS' : '---' },
      ],
      [
        { label: 'F-PLN', value: 'RETOUR', onLeft: () => setPage('FPLN') },
        { label: 'INIT', value: 'RETOUR', onRight: () => setPage('INIT') },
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
      const leftAction = () => {
        if (scratch.trim().toUpperCase() === 'DEL') {
          sendAndClear({ type: 'mcdu', action: 'deleteLeg', index });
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
          leftTitle: 'Insérer le scratchpad avant ce point / DEL pour supprimer',
          onRight: rightAction,
          rightTitle: 'DIRECT TO ce point',
        },
        {
          label: next ? 'DIST' : 'DEST',
          value: next ? `${Math.round(seg)} NM` : '----',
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
          setMsg('ENTRER UN POINT');
          return;
        }
        sendAndClear({ type: 'mcdu', action: 'directTo', ident: scratch.trim().toUpperCase() });
      } },
      { label: 'DIST', value: `${Math.round(state.nextWpDistNm)} NM` },
    ],
    [
      { label: 'DIR TO', value: 'EXÉCUTER', small: true, onLeft: () => {
        if (!scratch.trim()) {
          setMsg('ENTRER UN POINT');
          return;
        }
        sendAndClear({ type: 'mcdu', action: 'directTo', ident: scratch.trim().toUpperCase() });
      } },
      { label: 'CRS', value: state.nextWpCourseTrue != null ? formatHdg(state.nextWpCourseTrue - state.magVarDeg) : '---' },
    ],
    [
      { label: 'F-PLN', value: 'RETOUR', onLeft: () => setPage('FPLN') },
      { label: 'INIT', value: 'RETOUR', onRight: () => setPage('INIT') },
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
        if (n == null) setMsg('QNH INVALIDE');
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
      { label: 'INIT', value: 'RETOUR', onLeft: () => setPage('INIT') },
      { label: 'F-PLN', value: 'RETOUR', onRight: () => setPage('FPLN') },
    ],
  ];

  const setField = (field: 'v1' | 'vr' | 'v2' | 'flex' | 'vapp' | 'transAlt', current: number) => {
    if (!scratch.trim()) {
      setScratch(String(current));
      return;
    }
    const n = parseNumber(scratch);
    if (n == null) {
      setMsg('VALEUR INVALIDE');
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
      { label: 'PROG', value: 'VOIR', onLeft: () => setPage('PROG') },
      { label: 'INIT', value: 'RETOUR', onRight: () => setPage('INIT') },
    ],
  ];

  const setRadio = (radio: 'nav1' | 'nav2' | 'ils', current: number) => {
    if (!scratch.trim()) {
      setScratch(formatFreqMhz(current));
      return;
    }
    const freq = parseNumber(scratch);
    if (freq == null || freq < 108 || freq > 118) {
      setMsg('FRÉQUENCE INVALIDE');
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
            : page;

  return (
    <section className="mcdu">
      <div className="panel-title">
        <span>MCDU</span>
        <span className="panel-sub">FMS 1</span>
      </div>
      <div className="mcdu-tabs">
        {PAGES.map((p) => (
          <button key={p.id} type="button" className={page === p.id ? 'is-on' : ''} onClick={() => setPage(p.id)}>
            {p.label}
          </button>
        ))}
      </div>

      <div className="mcdu-screen">
        <div className="mcdu-screen-head">
          <span className="mcdu-airline">A320 SIM</span>
          <span className="mcdu-page-title">{title}</span>
          <span className="mcdu-page-num">1/1</span>
        </div>
        <div className="mcdu-lines">
          {pageCells.map((row, rowIndex) => (
            <div className="mcdu-row" key={`row-${rowIndex}`}>
              <button type="button" className="lsk lsk-left" onClick={lsk(row[0]?.onLeft)} title={row[0]?.leftTitle ?? 'LSK gauche'}>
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
              <button type="button" className="lsk lsk-right" onClick={lsk(row[1]?.onRight)} title={row[1]?.rightTitle ?? 'LSK droit'}>
                ›
              </button>
            </div>
          ))}
        </div>

        {page === 'FPLN' && (
          <div className="mcdu-page-nav">
            <button type="button" onClick={() => setOffset((o) => Math.max(0, o - 6))}>▲</button>
            <span>{offset + 1}–{Math.min(offset + 6, plan.legs.length)} / {plan.legs.length}</span>
            <button type="button" onClick={() => setOffset((o) => Math.min(Math.max(0, plan.legs.length - 6), o + 6))}>▼</button>
          </div>
        )}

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
            placeholder="Tapez ou utilisez le clavier ci-dessous"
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
        <div className="mcdu-status">{msg || state.mcduMessage || 'PRÊT'}</div>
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
          <button type="button" className="mcdu-key-wide" onClick={() => setPage('FPLN')}>F-PLN</button>
          <button type="button" className="mcdu-key-wide" onClick={() => setPage('INIT')}>INIT</button>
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
    s.flightPlan.legs.map((l) => `${l.ident}:${l.kind}`).join(','),
    s.perf.v1,
    s.perf.vr,
    s.perf.v2,
    s.perf.flexC,
    s.perf.vapp,
    s.perf.transAltFt,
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
