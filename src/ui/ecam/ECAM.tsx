import { useEffect, useState } from 'react';
import { flapLabel, utcClock, type SimState } from '../../core/bus';
import type { SimCommand } from '../../worker/protocol';
import { adirsAligning } from '../../systems/adirs';
import { leverN1 } from '../../autoflight/autothrust';
import { affectedSystems, ecamFailures, memoLines, statusInfo } from '../../systems/warnings';
import { indicated } from '../../systems/airData';
import { centerPumpsRunning, fuelLeakDiscrepancyKg } from '../../systems/fuel';
import { autotrimActive } from '../../sim/pitchTrim';
import { approachIdleN1, EGT_AMBER_C, EGT_REDLINE_C, idleN1, N1_REDLINE, thrustLimit } from '../../sim/engines';
import { lawLabel } from '../../systems/flightControls';
import { EcamSynoptic } from './EcamSynoptic';
import { synopticAction } from './synopticActions';

export type SdPage = 'ENG' | 'BLEED' | 'PRESS' | 'ELEC' | 'HYD' | 'FUEL' | 'APU' | 'COND' | 'DOOR' | 'WHEEL' | 'FCTL' | 'CRUISE' | 'STATUS';

const PAGE_LABEL: Record<SdPage, string> = {
  ENG: 'ENG',
  BLEED: 'BLEED',
  PRESS: 'PRESS',
  ELEC: 'ELEC',
  HYD: 'HYD',
  FUEL: 'FUEL',
  APU: 'APU',
  COND: 'COND',
  DOOR: 'DOOR',
  WHEEL: 'WHEEL',
  FCTL: 'F/CTL',
  CRUISE: 'CRUISE',
  STATUS: 'STATUS',
};

/** SD page called by the ECAM for each alert system. */
const ALERT_PAGE: Partial<Record<string, SdPage>> = {
  ELEC: 'ELEC',
  HYD: 'HYD',
  PRESS: 'PRESS',
  'F/CTL': 'FCTL',
  AIR: 'BLEED',
  FUEL: 'FUEL',
  BRK: 'WHEEL',
  ENG: 'ENG',
  APU: 'APU',
  CARGO: 'DOOR',
  DOOR: 'DOOR',
  WHEEL: 'WHEEL',
  VENT: 'BLEED',
};

/** SD page shown without failure for each FWC flight phase. */
function phasePage(state: SimState): SdPage {
  const phase = state.systems.warnings.fwcPhase;
  if (phase === 1 || phase === 10) return 'DOOR';
  if (phase >= 3 && phase <= 5) return 'ENG';
  if (phase === 6) return state.gearDown ? 'WHEEL' : 'CRUISE';
  return 'WHEEL';
}

function Row({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'warn' | 'off' }) {
  return (
    <div className="ecam-row">
      <span>{label}</span>
      <b className={tone ?? ''}>{value}</b>
    </div>
  );
}

/** Round E/WD gauge: arc, red line, needle, digital readout. Angles in degrees clockwise from 12 o'clock. */
function Dial({
  label, value, max, from, to, ticks, tickLabel = String, red, amber, limit, lever, cmd, text, tone,
}: {
  label: string;
  value: number;
  max: number;
  from: number;
  to: number;
  ticks: number[];
  tickLabel?: (v: number) => string;
  red: number;
  amber?: number;
  limit?: number;
  lever?: number;
  cmd?: number;
  text: string;
  tone: string;
}) {
  const cx = 50;
  const cy = 44;
  const r = 34;
  const angle = (v: number) => from + (Math.max(0, Math.min(max, v)) / max) * (to - from);
  const pt = (v: number, rr: number) => {
    const a = (angle(v) * Math.PI) / 180;
    return [cx + rr * Math.sin(a), cy - rr * Math.cos(a)] as const;
  };
  const arc = (a: number, b: number) => {
    const [x1, y1] = pt(a, r);
    const [x2, y2] = pt(b, r);
    return `M${x1} ${y1}A${r} ${r} 0 ${angle(b) - angle(a) > 180 ? 1 : 0} 1 ${x2} ${y2}`;
  };
  const tick = (v: number, r1: number, r2: number, cls: string) => {
    const [x1, y1] = pt(v, r1);
    const [x2, y2] = pt(v, r2);
    return <line className={cls} x1={x1} y1={y1} x2={x2} y2={y2} />;
  };
  const [nx, ny] = pt(value, r - 2);
  const [dot, frac] = text.split('.');
  return (
    <svg className="ecam-dial" viewBox="0 0 100 78" role="img" aria-label={`${label} ${text}`}>
      <path className="dial-arc" d={arc(0, red)} />
      <path className="dial-red" d={arc(red, max)} />
      {ticks.map((t) => {
        const [tx, ty] = pt(t, r - 9);
        return (
          <g key={t}>
            {tick(t, r - 4, r, 'dial-tick')}
            <text className="dial-num" x={tx} y={ty + 2.5} textAnchor="middle">{tickLabel(t)}</text>
          </g>
        );
      })}
      {amber != null && tick(amber, r - 4, r + 3, 'dial-amber')}
      {limit != null && tick(limit, r, r + 5, 'dial-amber')}
      {cmd != null && <path className="dial-cmd" d={arc(Math.min(value, cmd), Math.max(value, cmd))} />}
      {lever != null && (() => {
        const [lx, ly] = pt(lever, r + 5);
        return <circle className="dial-lever" cx={lx} cy={ly} r={2.4} />;
      })()}
      <line className={`dial-needle ${tone}`} x1={cx} y1={cy} x2={nx} y2={ny} />
      <rect className="dial-box" x={cx + 2} y={cy + 6} width={36} height={13} rx={1} />
      <text className={`dial-value ${tone}`} x={cx + 36} y={cy + 16.5} textAnchor="end">
        {dot}{frac != null && <tspan className="dial-frac">.{frac}</tspan>}
      </text>
      <text className="dial-label" x={2} y={76}>{label}</text>
    </svg>
  );
}

export function ECAM({ state, send }: { state: SimState; send: (cmd: SimCommand) => void }) {
  const [page, setPage] = useState<SdPage>('DOOR');
  const e = state.systems.electrical;
  const apu = state.systems.apu;
  const fuel = state.systems.fuel;
  const air = state.systems.air;
  const press = state.systems.press;
  const hyd = state.systems.hyd;
  const fctl = state.systems.fctl;
  const failures = state.systems.failures;
  const emergency = state.systems.emergency;

  const handleSynoptic = (id: string) => {
    const action = synopticAction(id, state);
    if (!action) return;
    if (action.kind === 'page') setPage(action.page);
    else send(action.command);
  };

  const failuresShown = ecamFailures(state);
  const affected = affectedSystems(state);
  // Page called by the ECAM: current failure, affected system, STATUS, then the flight phase.
  const autoPage: SdPage =
    (failuresShown[0] && ALERT_PAGE[failuresShown[0].system]) ??
    (affected[0] && failuresShown.length === 0 ? ALERT_PAGE[affected[0]] : undefined) ??
    (state.systems.warnings.ecamStatus
      ? 'STATUS'
      : state.systems.engineMode === 'START' && !state.engines.every((eng) => eng.running)
        ? 'ENG'
        : apu.starting
          ? 'APU'
          : phasePage(state));
  // A page selected by hand stays until the ECAM calls another one.
  useEffect(() => setPage(autoPage), [autoPage]);

  if (!e.dcBusPowered && !e.dcEssPowered) {
    return (
      <section className="ecam ecam-off">
        <div className="ecam-off-title">ECAM</div>
        <div className="ecam-off-text">DC POWER LOST</div>
        <div className="ecam-off-sub">BATTERIES OFF — OVERHEAD (O)</div>
      </section>
    );
  }

  const memos: Array<{ text: string; tone: string }> = [];
  if (apu.starting) memos.push({ text: 'APU START', tone: 'warn' });
  else if (apu.available) memos.push({ text: 'APU AVAIL', tone: 'ok' });
  if (apu.fault) memos.push({ text: 'APU FAULT', tone: 'danger' });
  if (apu.bleedOn) memos.push({ text: 'APU BLEED', tone: 'ok' });
  if (adirsAligning(state)) {
    const minutes = Math.ceil(Math.max(...state.systems.adirs.map((u) => (u.mode === 'OFF' ? 0 : u.alignRemaining))) / 60);
    memos.push({ text: `IRS IN ALIGN ${minutes} MN`, tone: 'ok' });
  }
  if (state.parkingBrake) memos.push({ text: 'PARK BRK', tone: 'warn' });
  if (state.systems.engineMode === 'START' && state.engines.some((eng) => eng.masterOn && !eng.running)) memos.push({ text: 'ENG START', tone: 'warn' });
  if (!fuel.pumpLeft.some(Boolean)) memos.push({ text: 'L TK PUMPS', tone: 'warn' });
  if (!fuel.pumpRight.some(Boolean)) memos.push({ text: 'R TK PUMPS', tone: 'warn' });
  if (state.spoilerArmed) memos.push({ text: 'GND SPLRS ARM', tone: 'ok' });
  if (e.extPwr) memos.push({ text: 'EXT PWR', tone: 'ok' });
  // FWC phase inhibition (cautions masked in phases 4-5 and 7-8).
  const fwcPhase = state.systems.warnings.fwcPhase;
  if (fwcPhase === 4 || fwcPhase === 5) memos.push({ text: 'T.O INHIBIT', tone: 'off' });
  if (fwcPhase === 7 || fwcPhase === 8) memos.push({ text: 'LDG INHIBIT', tone: 'off' });
  if (state.iceAccretion > 0.05 || state.icingConditions) memos.push({ text: 'ICE DETECTED', tone: 'warn' });
  if (state.systems.lights.seatBelts) memos.push({ text: 'SEAT BELTS', tone: 'ok' });
  if (air.wingAntiIce) memos.push({ text: 'WING A.ICE', tone: 'ok' });
  if (air.engAntiIce1 || air.engAntiIce2) memos.push({ text: 'ENG A.ICE', tone: 'ok' });
  if (e.loadShedActive) memos.push({ text: 'LOAD SHED', tone: 'warn' });
  if (state.systems.warnings.emerCancActive) memos.push({ text: 'EMER CANC', tone: 'warn' });
  if (state.holdActive && state.holdIdent) memos.push({ text: `HOLD ${state.holdIdent}`, tone: 'warn' });
  if (state.runwayCond === 'CONTAMINATED') memos.push({ text: 'RWY CONTAMINATED', tone: 'warn' });
  if (state.tawsAlert) memos.push({ text: state.tawsAlert, tone: 'danger' });
  if (state.tcasAlert) memos.push({ text: state.tcasAlert, tone: state.tcasRaCmd ? 'danger' : 'warn' });
  if (state.tcasRaCmd) memos.push({ text: state.tcasRaCmd === 'CLIMB' ? 'RA CLIMB' : 'RA DESCEND', tone: 'danger' });

  const status = statusInfo(state);
  const statusContent = status.limitations.length + status.inop.length > 0;
  const pumps = (pb: [boolean, boolean]) => pb.map((on) => (on ? 'ON' : 'OFF')).join('/');
  if (!air.pack1 && !air.pack2) memos.push({ text: 'PACKS OFF', tone: 'warn' });
  if (failures.apuFire) memos.push({ text: 'APU FIRE', tone: 'danger' });
  if (failures.cargoSmokeFwd || failures.cargoSmokeAft) {
    memos.push({ text: 'CARGO SMOKE', tone: 'danger' });
  }
  if (failures.cargoDischargeFwd) {
    memos.push({ text: `HALON FWD ${Math.ceil(failures.cargoSuppressTimerFwd)} s`, tone: 'ok' });
  }
  if (failures.cargoDischargeAft) {
    memos.push({ text: `HALON AFT ${Math.ceil(failures.cargoSuppressTimerAft)} s`, tone: 'ok' });
  }
  if (emergency.slidesDeployed.some(Boolean)) {
    memos.push({ text: `SLIDE ${emergency.slidesDeployed.filter(Boolean).length} DEP`, tone: 'warn' });
  }
  if (emergency.evacuationActive) memos.push({ text: 'EVAC', tone: 'danger' });
  if (press.ramAir) memos.push({ text: 'RAM AIR ON', tone: 'ok' });
  if (press.paxOxy) memos.push({ text: 'PAX OXY MASKS', tone: 'warn' });
  if (hyd.brakeFans) memos.push({ text: 'BRK FAN', tone: 'ok' });
  if (fctl.alphaFloor) memos.push({ text: 'A.FLOOR', tone: 'warn' });
  if (state.systems.electrical.ratDeployed) {
    memos.push({
      text: state.systems.electrical.ratPowered ? 'RAT POWER' : 'RAT DEPLOYED',
      tone: state.systems.electrical.ratPowered ? 'ok' : 'warn',
    });
  }

  const toLdgMemo = memoLines(state);
  const n1 = (i: number) => Math.round(state.engines[i].n1);
  const n1Raw = (i: number) => state.engines[i].n1;
  const egtTone = (i: number) =>
    egt(i) > EGT_REDLINE_C ? 'danger' : egt(i) > EGT_AMBER_C && state.thrustRating !== 'TOGA' && state.thrustRating !== 'FLX' ? 'warn' : '';
  const limit = thrustLimit(state);
  // A single green IDLE when both engines are at idle in flight.
  const bothIdle =
    !state.onGround &&
    state.engines.every((e) => e.running && e.n1 < approachIdleN1(state) + 2);
  const confLabel =
    state.flaps === 1 && (state.onGround || state.iasKt < 210) ? '1+F' : state.flaps === 0 ? '0' : flapLabel(state.flaps);
  const egt = (i: number) => Math.round(state.engines[i].egtC);
  const ff = (i: number) => Math.round(state.engines[i].fuelFlowKgH);
  const tatC = Math.round((state.oatC + 273.15) * (1 + 0.2 * state.mach * state.mach) - 273.15);
  const signed = (v: number) => `${v >= 0 ? '+' : ''}${v}`;

  const sd = () => {
    switch (page) {
      // These synoptics already show every value.
      case 'ELEC':
      case 'HYD':
      case 'APU':
        return null;
      case 'ENG':
        return (
          <>
            <Row label="MODE" value={state.systems.engineMode} tone={state.systems.engineMode === 'START' ? 'warn' : 'ok'} />
            <Row label="MASTER 1 / 2" value={`${state.engines[0].masterOn ? 'ON' : 'OFF'} / ${state.engines[1].masterOn ? 'ON' : 'OFF'}`} />
            <Row
              label="ENG 1 / 2 FIRE"
              value={`${failures.engineFire[0] ? 'FIRE' : 'CLEAR'} / ${failures.engineFire[1] ? 'FIRE' : 'CLEAR'}`}
              tone={failures.engineFire.some(Boolean) ? 'warn' : 'ok'}
            />
            <Row label="START VALVE" value={`${state.engines[0].startValveOpen ? 'OPEN' : 'CLOSED'} / ${state.engines[1].startValveOpen ? 'OPEN' : 'CLOSED'}`} />
            <Row label="START TIMER" value={`${Math.round(state.engines[0].startTimer)} / ${Math.round(state.engines[1].startTimer)} s`} />
          </>
        );
      case 'COND': {
        return (
          <>
            <Row label="PACK 1 / 2" value={`${air.pack1 ? 'ON' : 'OFF'} / ${air.pack2 ? 'ON' : 'OFF'}`} tone={air.pack1 || air.pack2 ? 'ok' : 'off'} />
            <Row label="FLOW" value={air.packFlow} />
            <Row label="AIR SUPPLY" value={air.supply ? 'BLEED OK' : 'NO BLEED'} tone={air.supply ? 'ok' : 'warn'} />
            <Row label="DUCT" value={`${Math.round(air.ductTempC)} °C`} />
            <Row
              label="PACK 1 VALVE / OUT"
              value={`${air.pack1Open ? 'OPEN' : 'CLOSED'} / ${Math.round(air.pack1OutC)} °C`}
              tone={air.pack1 ? 'ok' : 'off'}
            />
            <Row
              label="PACK 2 VALVE / OUT"
              value={`${air.pack2Open ? 'OPEN' : 'CLOSED'} / ${Math.round(air.pack2OutC)} °C`}
              tone={air.pack2 ? 'ok' : 'off'}
            />
            <Row label="COCKPIT" value={`${Math.round(air.cockpitC)} → ${Math.round(air.targetCockpitC)} °C`} tone={Math.abs(air.cockpitC - air.targetCockpitC) < 1 ? 'ok' : 'warn'} />
            <Row label="CABIN FWD" value={`${Math.round(air.cabinFwdC)} → ${Math.round(air.targetCabinFwdC)} °C`} tone={Math.abs(air.cabinFwdC - air.targetCabinFwdC) < 1 ? 'ok' : 'warn'} />
            <Row label="CABIN AFT" value={`${Math.round(air.cabinAftC)} → ${Math.round(air.targetCabinAftC)} °C`} tone={Math.abs(air.cabinAftC - air.targetCabinAftC) < 1 ? 'ok' : 'warn'} />
            <Row label="HOT AIR" value={air.hotAir ? 'ON' : 'OFF'} tone={air.hotAir ? 'ok' : 'warn'} />
          </>
        );
      }
      case 'PRESS':
        return (
          <>
            <Row label="MODE" value={press.mode === 'AUTO' ? `AUTO · SYS ${press.activeSys}` : 'MAN'} tone={press.mode === 'AUTO' ? 'ok' : 'warn'} />
            <Row label="SCHEDULE" value={press.schedule} />
            <Row label="LDG ELEV" value={`${press.ldgElevAuto ? 'AUTO' : 'MAN'} ${Math.round(press.ldgElevFt)} ft`} tone={press.ldgElevAuto ? 'ok' : 'warn'} />
            <Row label="CABIN ALT" value={`${Math.round(press.cabinAltFt)} ft`} tone={press.warning ? 'warn' : 'ok'} />
            <Row label="CABIN V/S" value={`${Math.round(press.cabinVsFpm / 50) * 50} ft/min`} tone={Math.abs(press.cabinVsFpm) > 1800 ? 'warn' : 'ok'} />
            <Row label="SAFETY VALVE" value={press.safetyValve ? 'OPEN' : 'CLOSED'} tone={press.safetyValve ? 'warn' : 'ok'} />
            <Row label="RAM AIR / PAX OXY" value={`${press.ramAir ? 'ON' : 'OFF'} / ${press.paxOxy ? 'DEPLOYED' : 'STOWED'}`} tone={press.paxOxy ? 'warn' : 'ok'} />
            <Row label="TARGET ALT" value={`${Math.round(press.targetCabinAltFt)} ft`} />
            <Row label="DELTA P" value={`${press.deltaPsi.toFixed(1)} PSI`} tone={press.warning ? 'warn' : 'ok'} />
            <Row label="OUTFLOW" value={`${Math.round(press.outflow * 100)} %`} />
            <Row label="X BLEED" value={air.xBleed ? 'OPEN' : 'CLOSED'} tone={air.xBleed ? 'ok' : 'off'} />
            <Row label="ALERT" value={press.warning ? 'EXCESS CAB ALT' : 'NORMAL'} tone={press.warning ? 'warn' : 'ok'} />
          </>
        );
      case 'BLEED':
        return (
          <>
            <Row
              label="ENG 1 BLEED"
              value={`${air.bleed1Open ? 'OPEN' : 'SHUT'} · ${Math.round(air.bleed1Psi)} PSI · ${Math.round(air.bleed1TempC)} °C`}
              tone={air.bleed1Open ? 'ok' : air.bleed1 ? 'off' : 'warn'}
            />
            <Row
              label="ENG 2 BLEED"
              value={`${air.bleed2Open ? 'OPEN' : 'SHUT'} · ${Math.round(air.bleed2Psi)} PSI · ${Math.round(air.bleed2TempC)} °C`}
              tone={air.bleed2Open ? 'ok' : air.bleed2 ? 'off' : 'warn'}
            />
            <Row
              label="APU BLEED"
              value={apu.available ? (apu.bleedOn ? 'OPEN' : 'CLOSED') : 'N/S'}
              tone={apu.bleedOn ? 'ok' : 'off'}
            />
            <Row label="X BLEED" value={`${air.xBleedSel} · ${air.xBleed ? 'OPEN' : 'SHUT'}`} tone={air.xBleed ? 'ok' : 'off'} />
            <Row label="PACK VALVE 1 / 2" value={`${air.pack1Open ? 'OPEN' : 'SHUT'} / ${air.pack2Open ? 'OPEN' : 'SHUT'}`} tone={air.pack1Open && air.pack2Open ? 'ok' : 'warn'} />
            <Row label="FLOW" value={air.packFlow} />
            <Row label="AVNCS SKIN VALVE" value={`${state.systems.avncs.skinValve}${state.systems.avncs.blowerOvrd || state.systems.avncs.extractOvrd ? ' · OVRD' : ''}`} tone={state.systems.avncs.smoke ? 'warn' : 'ok'} />
            <Row label="DUCT TEMP" value={`${Math.round(air.ductTempC)} °C`} />
            <Row label="PRESSURE" value={air.supply ? 'NORMAL' : 'LOW'} tone={air.supply ? 'ok' : 'warn'} />
          </>
        );
      case 'DOOR': {
        const doors = state.systems.doors;
        const openCount = [
          doors.door1L,
          doors.door1R,
          doors.door2L,
          doors.door2R,
          doors.cargoFwd,
          doors.cargoAft,
        ].filter(Boolean).length;
        const doorValue = (open: boolean) => (open ? 'OPEN' : 'CLOSED');
        const doorTone = (open: boolean) => (open ? 'warn' : 'ok');
        return (
          <>
            <Row
              label="DOOR 1L / 1R"
              value={`${doorValue(doors.door1L)} / ${doorValue(doors.door1R)}`}
              tone={doorTone(doors.door1L || doors.door1R)}
            />
            <Row
              label="DOOR 2L / 2R"
              value={`${doorValue(doors.door2L)} / ${doorValue(doors.door2R)}`}
              tone={doorTone(doors.door2L || doors.door2R)}
            />
            <Row
              label="CARGO FWD / AFT"
              value={`${doorValue(doors.cargoFwd)} / ${doorValue(doors.cargoAft)}`}
              tone={doorTone(doors.cargoFwd || doors.cargoAft)}
            />
            <Row
              label="DOORS OPEN"
              value={`${openCount} / 6`}
              tone={openCount > 0 ? 'warn' : 'ok'}
            />
            <Row
              label="LOCK STATUS"
              value={state.onGround ? 'GND — UNLOCKED' : 'FLT — LOCKED'}
              tone={state.onGround ? 'ok' : 'off'}
            />
            <Row
              label="SLIDES ARM / DEP"
              value={`${emergency.slidesArmed.filter(Boolean).length} / ${emergency.slidesDeployed.filter(Boolean).length}`}
              tone={emergency.slidesDeployed.some(Boolean) ? 'warn' : 'ok'}
            />
            <Row
              label="EVACUATION"
              value={emergency.evacuationActive ? 'ACTIVE' : 'OFF'}
              tone={emergency.evacuationActive ? 'warn' : 'off'}
            />
            <Row
              label="CABIN ΔP"
              value={`${state.systems.press.deltaPsi.toFixed(1)} PSI`}
              tone={state.systems.press.deltaPsi > 0.5 ? 'warn' : 'ok'}
            />
          </>
        );
      }
      case 'WHEEL':
        return (
          <>
            <Row label="TRAIN" value={state.gearDown ? 'DOWN' : 'UP'} tone={state.gearDown ? 'ok' : 'off'} />
            <Row label="AUTOBRAKE" value={state.autobrake} tone={state.autobrake === 'OFF' ? 'off' : 'ok'} />
            <Row label="PARK BRAKE" value={state.parkingBrake ? 'ON' : 'OFF'} tone={state.parkingBrake ? 'warn' : 'off'} />
            <Row label="BRAKE PRESS" value={`${Math.round(hyd.brakePressurePsi)} PSI · ${hyd.brakeMode}`} tone={hyd.brakeMode === 'NORM' ? 'ok' : 'warn'} />
            <Row label="ACCU / A-SKID" value={`${Math.round(hyd.brakeAccuPsi)} PSI / ${hyd.antiSkid && (hyd.brakeMode === 'NORM' || hyd.brakeMode === 'ALTN') ? 'ON' : 'OFF'}`} tone={hyd.brakeAccuPsi > 800 ? 'ok' : 'warn'} />
            <Row label="BRK FANS" value={hyd.brakeFans ? 'ON' : 'OFF'} tone={hyd.brakeFans ? 'ok' : 'off'} />
            <Row label="BRAKE °C 1 2 | 3 4" value={hyd.brakeTempsC.map((t) => Math.round(t)).join(' ').replace(/^(\S+ \S+) /, '$1 | ')} tone={state.systems.hyd.brakeHot ? 'warn' : 'ok'} />
            <Row label="TYRE PSI 1 2 | 3 4" value={hyd.tirePsi.map((p) => Math.round(p)).join(' ').replace(/^(\S+ \S+) /, '$1 | ')} tone={hyd.tirePsi.some((p) => p < 150) ? 'warn' : 'ok'} />
            <Row
              label="REVERSERS"
              value={state.reverserDeployed ? 'DEPLOYED' : 'STOWED'}
              tone={state.reverserDeployed ? 'ok' : 'off'}
            />
          </>
        );
      case 'FCTL':
        return (
          <>
            <Row label="AP" value={state.apStatus} tone={state.apStatus === 'OFF' ? 'off' : 'ok'} />
            <Row label="LAT / VERT" value={`${state.latMode ?? '---'} / ${state.vertMode ?? '---'}`} />
            <Row label="FLAPS" value={`${state.flaps}`} />
            <Row label="SPOILERS" value={`${Math.round(state.spoilers * 100)} %${state.spoilerArmed ? ' · ARMED' : ''}`} />
            <Row label="SPD BRK" value={state.spoilerArmed ? 'ARMED' : 'OFF'} tone={state.spoilerArmed ? 'ok' : 'off'} />
            <Row label="HYD G / B / Y" value={`${Math.round(state.systems.hyd.green.pressurePsi)} / ${Math.round(state.systems.hyd.blue.pressurePsi)} / ${Math.round(state.systems.hyd.yellow.pressurePsi)} PSI`} tone={state.systems.hyd.green.pressurePsi > 1000 ? 'ok' : 'warn'} />
            <Row label="LAW" value={lawLabel(fctl.law)} tone={fctl.law === 'NORMAL' ? 'ok' : 'warn'} />
            <Row label="ELAC 1 / 2" value={fctl.elacOk.map((ok) => (ok ? 'OK' : 'FAULT')).join(' / ')} tone={fctl.elacOk.every(Boolean) ? 'ok' : 'warn'} />
            <Row label="SEC 1 / 2 / 3" value={fctl.secOk.map((ok) => (ok ? 'OK' : 'FAULT')).join(' / ')} tone={fctl.secOk.every(Boolean) ? 'ok' : 'warn'} />
            <Row label="FAC 1 / 2" value={fctl.facOk.map((ok) => (ok ? 'OK' : 'FAULT')).join(' / ')} tone={fctl.facOk.every(Boolean) ? 'ok' : 'warn'} />
            <Row label="PITCH TRIM (THS)" value={`${Math.abs(state.thsDeg).toFixed(1)}° ${state.thsDeg >= 0 ? 'UP' : 'DN'}${autotrimActive(state) ? ' · AUTO' : ' · MAN'}`} tone={autotrimActive(state) || state.onGround ? 'ok' : 'warn'} />
            <Row label="ADR 1 / 2 / 3" value={state.airData.adr.map((a) => (a.valid ? `${Math.round(indicated(state, a))}` : 'OFF')).join(' / ')} tone={state.airData.disagree ? 'warn' : 'ok'} />
            <Row label="ROLL / PITCH AUTH" value={`${Math.round(fctl.rollAuthority * 100)} / ${Math.round(fctl.pitchAuthority * 100)} %`} tone={fctl.rollAuthority >= 1 && fctl.pitchAuthority >= 1 ? 'ok' : 'warn'} />
          </>
        );
      case 'CRUISE':
        return (
          <>
            <Row label="PHASE" value={state.phase} />
            <Row label="ALTITUDE" value={`${Math.round(state.altFt)} ft`} />
            <Row label="IAS / MACH" value={`${Math.round(state.iasKt)} kt / M ${state.mach.toFixed(2)}`} />
            <Row label="GS / TAS" value={`${Math.round(state.gsKt)} / ${Math.round(state.tasKt)} kt`} />
            <Row label="DEST" value={`${state.flightPlan.destination} · ${Math.round(state.distToDestNm)} NM`} />
            <Row label="ETE" value={`${Math.round(state.eteMin)} MIN`} />
            <Row label="T/D" value={state.tdDistNm == null ? '---' : `${Math.round(state.tdDistNm)} NM`} />
            <Row label="WIND" value={`${Math.round(state.windDirDeg)}° / ${Math.round(state.windKt)} kt`} />
            <Row label="SAT" value={`${Math.round(state.oatC)} °C`} />
            <Row label="GW / FOB" value={`${Math.round(state.grossWeightKg / 1000)} t / ${Math.round(state.fuelKg)} kg`} />
          </>
        );
      case 'FUEL':
        return (
          <>
            <Row label="CENTER" value={`${Math.round(fuel.centerKg)} kg`} />
            <Row label="INNER L / R" value={`${Math.round(fuel.innerLeftKg)} / ${Math.round(fuel.innerRightKg)} kg`} />
            <Row label="OUTER L / R" value={`${Math.round(fuel.outerLeftKg)} / ${Math.round(fuel.outerRightKg)} kg`} />
            <Row label="FOB" value={`${Math.round(state.fuelKg)} kg`} tone={state.fuelKg < 1500 ? 'warn' : 'ok'} />
            <Row label="USED" value={`${Math.round(state.fuelUsedKg)} kg`} />
            <Row label="FOB + FU / INIT" value={`${Math.round(state.fuelKg + state.fuelUsedKg)} / ${Math.round(fuel.initFobKg)} kg`} tone={fuelLeakDiscrepancyKg(state) > 500 ? 'warn' : 'ok'} />
            <Row label="CTR TK MODE" value={centerPumpsRunning(state) ? 'AUTO · FEEDING' : fuel.pumpCenter.some(Boolean) ? 'AUTO · OFF (SLATS)' : 'MAN OFF'} tone={centerPumpsRunning(state) ? 'ok' : 'off'} />
            <Row label="PUMPS L · R · CTR (1/2)" value={`${pumps(fuel.pumpLeft)} · ${pumps(fuel.pumpRight)} · ${pumps(fuel.pumpCenter)}`} />
            <Row label="X FEED" value={fuel.xFeed ? 'OPEN' : 'CLOSED'} tone={fuel.xFeed ? 'ok' : 'off'} />
            <Row label="OUTER XFR L / R" value={`${fuel.outerXfer[0] ? 'OPEN' : 'SHUT'} / ${fuel.outerXfer[1] ? 'OPEN' : 'SHUT'}`} tone={fuel.outerXfer.some(Boolean) ? 'ok' : 'off'} />
            <Row label="PRESS L / R" value={`${fuel.feedPressureLeft ? 'OK' : 'LOW'} / ${fuel.feedPressureRight ? 'OK' : 'LOW'}`} tone={fuel.feedPressureLeft && fuel.feedPressureRight ? 'ok' : 'warn'} />
            <Row label="FUEL TEMP" value={`${fuel.fuelTempC.toFixed(1)} °C`} tone={fuel.fuelTempC < -35 ? 'warn' : 'ok'} />
            <Row label="EFOB" value={`${Math.round(state.efobKg)} kg`} tone={state.efobKg < 1500 ? 'warn' : 'ok'} />
          </>
        );
      case 'STATUS':
        return (
          <>
            <div className="ecam-status-block">
              <span className="ecam-status-head">LIMITATIONS</span>
              {status.limitations.length === 0 ? <i className="ok">NIL</i> : status.limitations.map((l) => <i key={l} className="ecam-action">{l}</i>)}
            </div>
            <div className="ecam-status-block">
              <span className="ecam-status-head">INOP SYS</span>
              {status.inop.length === 0 ? <i className="ok">NIL</i> : status.inop.map((l) => <i key={l} className="warn">{l}</i>)}
            </div>
          </>
        );
    }
  };

  return (
    <section className="ecam">
      <div className="ecam-head">
        <span>ECAM</span>
        <span className="ecam-page">E/WD</span>
        <span className="ecam-fob">FOB {Math.round(state.fuelKg)} kg</span>
      </div>

      <div className="ecam-ewd">
        {[0, 1].map((i) => (
          <div className="ecam-engine" key={i}>
            <div className="ecam-engine-top">
              <span>ENG {i + 1}</span>
              {/* AVAIL for 10 s after the start; FAIL in amber when it stopped by itself. */}
              {state.engines[i].running && state.time - state.engines[i].availAt < 10 && (
                <b className="ok ecam-avail">AVAIL</b>
              )}
              {!state.engines[i].running && state.engines[i].masterOn && !state.engines[i].startValveOpen && !state.onGround && (
                <b className="warn">FAIL</b>
              )}
              {failures.engineFire[i] && <em className="ecam-fire">FIRE</em>}
              {state.reverserDeployed && <em className="ecam-rev">REV</em>}
            </div>
            <div className="ecam-dials">
              <Dial
                label="N1 %"
                value={n1Raw(i)}
                max={110}
                from={-120}
                to={90}
                ticks={[50, 100]}
                tickLabel={(v) => String(v / 10)}
                red={N1_REDLINE}
                limit={limit.n1}
                lever={leverN1(state, state.throttleLevers[i])}
                cmd={state.athr && state.throttleLevers[i] > 0.67 ? state.n1Cmd : undefined}
                text={n1Raw(i).toFixed(1)}
                tone={n1Raw(i) > N1_REDLINE ? 'danger' : ''}
              />
              <Dial
                label="EGT °C"
                value={egt(i)}
                max={1000}
                from={-90}
                to={90}
                ticks={[0, 500]}
                red={EGT_REDLINE_C}
                amber={EGT_AMBER_C}
                text={String(egt(i))}
                tone={egtTone(i)}
              />
            </div>
            <div className="ecam-eng-meta">
              <span>N2 {state.engines[i].n2.toFixed(1)}</span>
              <span>FF {ff(i)} KG/H</span>
            </div>
          </div>
        ))}
        <div className="ecam-memos">
          <div className="ecam-thr-limit">
            <i>{limit.mode}</i>
            <b>{limit.n1.toFixed(1)}</b> %
            {limit.mode === 'FLX' && <i>+{Math.round(state.perf.flexC)}°C</i>}
          </div>
          {toLdgMemo && (
            <span className="ecam-memo ok">
              {toLdgMemo.title} MEMO
              {toLdgMemo.lines.map((l) => (
                <i key={l.text} className={l.done ? 'ecam-memo-done' : 'ecam-action'}>{l.text}</i>
              ))}
            </span>
          )}
          {failuresShown.slice(0, 3).map((f, i) => (
            <span key={f.text} className={`ecam-alert ${f.severity === 'warning' ? 'danger' : 'warn'} ${i === 0 ? 'is-current' : ''}`}>
              {f.text}
              {i === 0 && f.actions?.slice(0, 5).map((line) => (
                <i key={line} className="ecam-action">-{line}</i>
              ))}
            </span>
          ))}
          {failuresShown.length > 3 && <span className="ecam-memo off">+{failuresShown.length - 3} ▼</span>}
          {affected.map((system) => (
            <span key={system} className="ecam-affected">*{system}</span>
          ))}
          {memos.slice(0, failuresShown.length ? 3 : 6).map((m) => (
            <span key={m.text} className={`ecam-memo ${m.tone}`}>{m.text}</span>
          ))}
        </div>

        <div className="ecam-ewd-foot">
          {bothIdle && <span className="ecam-idle">IDLE</span>}
          <span className={`ecam-flap-box ${state.flaps > 0 ? 'is-out' : ''}`}>
            <i>S F</i>{confLabel}
          </span>
          <span>SPD BRK <b>{state.spoilerArmed ? 'ARM' : `${Math.round(state.spoilers * 100)} %`}</b></span>
          {statusContent && page !== 'STATUS' && state.engines.some((eng) => eng.running) && <span className="ecam-sts">STS</span>}
        </div>
      </div>

      <div className="ecam-tabs">
        {(Object.keys(PAGE_LABEL) as SdPage[]).map((p) => (
          <button
            key={p}
            type="button"
            className={page === p ? 'is-on' : ''}
            onClick={() => setPage(p)}
          >
            {PAGE_LABEL[p]}
          </button>
        ))}
      </div>
      <div className="ecam-actions">
        <button type="button" title="Clear one failure, then the affected systems, then STATUS" onClick={() => send({ type: 'system', control: 'ecamClr' })}>CLR</button>
        <button type="button" title="Recall the cleared failures" onClick={() => send({ type: 'system', control: 'ecamRcl' })}>RCL</button>
        <button type="button" className={page === 'STATUS' ? 'is-on' : ''} title="Show status page" onClick={() => setPage('STATUS')}>STS</button>
        <button
          type="button"
          className={state.systems.warnings.emerCancActive ? 'is-on danger' : 'danger'}
          title="Cancel emergency audio"
          onClick={() => send({ type: 'system', control: 'emerCanc' })}
        >
          EMER CANC
        </button>
        <button type="button" title="Takeoff configuration test" onClick={() => send({ type: 'system', control: 'toConfig' })}>T.O CONFIG</button>
        {state.systems.warnings.toConfigOk != null && (
          <span className={`ecam-toconfig ${state.systems.warnings.toConfigOk ? 'ok' : 'warn'}`}>
            {state.systems.warnings.toConfigMsg}
          </span>
        )}
      </div>
      <div className="ecam-limits">
        <span>ILS {state.radio.ilsIdent ?? '--'}{state.radio.ilsCat ? ` CAT ${state.radio.ilsCat}` : ''}{state.radio.ilsGsAngle ? ` ${state.radio.ilsGsAngle.toFixed(1)}°` : ''}</span>
      </div>
      <div className="ecam-sd">
        <div className="ecam-sd-title">
          SD {PAGE_LABEL[page]}
          {page !== 'CRUISE' && page !== 'STATUS' && <span className="ecam-sd-hint">· CLICKABLE</span>}
        </div>
        <EcamSynoptic page={page} state={state} onAction={handleSynoptic} />
        <div className="ecam-sd-grid is-status">{sd()}</div>
        {/* SD permanent data: TAT, SAT, UTC, GW. */}
        <div className="ecam-sd-foot">
          <span>TAT <b>{signed(tatC)}</b> °C</span>
          <span>SAT <b>{signed(Math.round(state.oatC))}</b> °C</span>
          <span><b>{utcClock(state).slice(0, 2)}</b>H<b>{utcClock(state).slice(3, 5)}</b></span>
          <span>GW <b>{Math.round(state.grossWeightKg / 100) * 100}</b> KG</span>
        </div>
      </div>
    </section>
  );
}
