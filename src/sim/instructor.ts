/**
 * Instructor station: failures armed on a trigger (now, altitude, IAS, V1,
 * delay), event log and flight debrief (samples, exceedances, CSV export).
 */

import type { FailureId, FailureTrigger, SimState } from '../core/bus';
import { newFireDrill } from '../core/bus';
import { handleSystemControl, type SystemControl } from '../systems';
import { vmaxKt } from '../fmgc/performance';
import { isaAtAltitude } from './atmosphere';
import { qcFromIas } from '../systems/airData';

export const FAILURE_LABELS: Record<FailureId, string> = {
  ENG1_FLAMEOUT: 'ENG 1 FLAMEOUT',
  ENG2_FLAMEOUT: 'ENG 2 FLAMEOUT',
  ENG1_SEIZURE: 'ENG 1 SEIZURE',
  ENG2_SEIZURE: 'ENG 2 SEIZURE',
  ENG1_DAMAGE: 'ENG 1 DAMAGE',
  ENG2_DAMAGE: 'ENG 2 DAMAGE',
  ENG1_FIRE: 'ENG 1 FIRE',
  ENG2_FIRE: 'ENG 2 FIRE',
  ENG1_FIRE_2: 'ENG 1 FIRE (2 AGENTS)',
  ENG2_FIRE_2: 'ENG 2 FIRE (2 AGENTS)',
  APU_FIRE: 'APU FIRE',
  PITOT1: 'PITOT 1 BLOCKED',
  PITOT2: 'PITOT 2 BLOCKED',
  PITOT3: 'PITOT 3 BLOCKED',
  PITOT_ALL: 'PITOTS 1+2 BLOCKED',
  PROBE_HEAT: 'PROBE HEAT 1+2 FAULT',
  ADR1: 'ADR 1 FAULT',
  ADR2: 'ADR 2 FAULT',
  ADR3: 'ADR 3 FAULT',
  IR1: 'IR 1 FAULT',
  IR2: 'IR 2 FAULT',
  IR3: 'IR 3 FAULT',
  FUEL_LEAK_L: 'FUEL LEAK LEFT',
  FUEL_LEAK_R: 'FUEL LEAK RIGHT',
  HYD_G_LEAK: 'HYD GREEN LEAK',
  HYD_B_LEAK: 'HYD BLUE LEAK',
  HYD_Y_LEAK: 'HYD YELLOW LEAK',
  IDG1: 'IDG 1 OIL OVHT',
  IDG2: 'IDG 2 OIL OVHT',
  AC_BUS1: 'AC BUS 1 FAULT',
  AC_BUS2: 'AC BUS 2 FAULT',
  BLEED_LEAK_A: 'BLEED LEAK SIDE 1',
  BLEED_LEAK_B: 'BLEED LEAK SIDE 2',
  ELAC1: 'ELAC 1 FAULT',
  ELAC2: 'ELAC 2 FAULT',
  AVNCS_SMOKE: 'AVIONICS SMOKE',
  CARGO_SMOKE: 'FWD CARGO SMOKE',
  CARGO_AFT_SMOKE: 'AFT CARGO SMOKE',
  WINDSHEAR: 'MICROBURST AHEAD',
};

const CONTROL_FAILURES: Partial<Record<FailureId, SystemControl>> = {
  ENG1_FIRE: 'eng1Fire',
  ENG2_FIRE: 'eng2Fire',
  ENG1_FIRE_2: 'eng1Fire',
  ENG2_FIRE_2: 'eng2Fire',
  APU_FIRE: 'apuFire',
  BLEED_LEAK_A: 'bleedLeakA',
  BLEED_LEAK_B: 'bleedLeakB',
  HYD_G_LEAK: 'hydLeakGreen',
  HYD_B_LEAK: 'hydLeakBlue',
  HYD_Y_LEAK: 'hydLeakYellow',
  IDG1: 'idg1Fault',
  IDG2: 'idg2Fault',
  AVNCS_SMOKE: 'avionicsSmoke',
  CARGO_SMOKE: 'cargoFwdSmoke',
  CARGO_AFT_SMOKE: 'cargoAftSmoke',
};

export function logEvent(s: SimState, text: string): void {
  s.instructor.log.push({ t: s.time, text });
  if (s.instructor.log.length > 300) s.instructor.log.shift();
}

/** Iced pitot with a failed heater: the total pressure is trapped now. */
function blockPitot(s: SimState, i: number): void {
  const adr = s.airData.adr[i];
  adr.heatFault = true;
  adr.pitotBlocked = true;
  adr.ptFrozenPa = isaAtAltitude(s.altFt).pressurePa + qcFromIas(s.iasKt);
}

/** Failure present now (highlighted on the station). */
export function failureActive(s: SimState, id: FailureId): boolean {
  const { failures: f, hyd, electrical: e, air, fuel, avncs } = s.systems;
  const drill = f.fireDrill;
  switch (id) {
    case 'ENG1_FLAMEOUT':
    case 'ENG2_FLAMEOUT':
    case 'ENG1_SEIZURE':
    case 'ENG2_SEIZURE':
    case 'ENG1_DAMAGE':
    case 'ENG2_DAMAGE':
      return s.engines[Number(id[3]) - 1].failure === id.slice(5);
    case 'ENG1_FIRE': return f.engineFire[0] && !drill[0].persistent;
    case 'ENG2_FIRE': return f.engineFire[1] && !drill[1].persistent;
    case 'ENG1_FIRE_2': return f.engineFire[0] && drill[0].persistent;
    case 'ENG2_FIRE_2': return f.engineFire[1] && drill[1].persistent;
    case 'APU_FIRE': return f.apuFire;
    case 'PITOT1':
    case 'PITOT2':
    case 'PITOT3':
      return s.airData.adr[Number(id[5]) - 1].pitotBlocked;
    case 'PITOT_ALL': return s.airData.adr[0].pitotBlocked && s.airData.adr[1].pitotBlocked;
    case 'PROBE_HEAT': return s.airData.adr[0].heatFault && s.airData.adr[1].heatFault;
    case 'ADR1':
    case 'ADR2':
    case 'ADR3':
      return s.airData.adr[Number(id[3]) - 1].fault;
    case 'IR1':
    case 'IR2':
    case 'IR3':
      return s.airData.ir[Number(id[2]) - 1].fault;
    case 'FUEL_LEAK_L': return fuel.leak[0];
    case 'FUEL_LEAK_R': return fuel.leak[1];
    case 'HYD_G_LEAK': return hyd.green.leak;
    case 'HYD_B_LEAK': return hyd.blue.leak;
    case 'HYD_Y_LEAK': return hyd.yellow.leak;
    case 'IDG1': return e.idgFault[0];
    case 'IDG2': return e.idgFault[1];
    case 'AC_BUS1': return e.busFault[0];
    case 'AC_BUS2': return e.busFault[1];
    case 'BLEED_LEAK_A': return air.bleedLeakA;
    case 'BLEED_LEAK_B': return air.bleedLeakB;
    case 'ELAC1': return !s.systems.fctl.elac[0];
    case 'ELAC2': return !s.systems.fctl.elac[1];
    case 'AVNCS_SMOKE': return avncs.smoke;
    case 'CARGO_SMOKE': return f.cargoSmokeFwd;
    case 'CARGO_AFT_SMOKE': return f.cargoSmokeAft;
    case 'WINDSHEAR': return s.windshear.active;
  }
}

export function applyFailure(s: SimState, failure: FailureId): void {
  const control = CONTROL_FAILURES[failure];
  // The system controls are toggles: a failure already present stays.
  if (control && !failureActive(s, failure)) handleSystemControl(s, control);
  if (failure === 'ENG1_FIRE_2') s.systems.failures.fireDrill[0].persistent = true;
  if (failure === 'ENG2_FIRE_2') s.systems.failures.fireDrill[1].persistent = true;
  if (failure === 'AC_BUS1') s.systems.electrical.busFault[0] = true;
  if (failure === 'AC_BUS2') s.systems.electrical.busFault[1] = true;
  const eng = failure.startsWith('ENG') ? s.engines[Number(failure[3]) - 1] : null;
  if (eng && failure.endsWith('FLAMEOUT')) {
    eng.running = false;
    eng.failure = 'FLAMEOUT';
  } else if (eng && failure.endsWith('SEIZURE')) {
    eng.running = false;
    eng.failure = 'SEIZURE';
  } else if (eng && failure.endsWith('DAMAGE')) eng.failure = 'DAMAGE';
  else if (failure.startsWith('PITOT')) {
    if (failure === 'PITOT_ALL') [0, 1].forEach((i) => blockPitot(s, i));
    else blockPitot(s, Number(failure.slice(-1)) - 1);
  } else if (failure === 'PROBE_HEAT') {
    s.airData.adr[0].heatFault = true;
    s.airData.adr[1].heatFault = true;
  } else if (failure.startsWith('ADR')) s.airData.adr[Number(failure.slice(-1)) - 1].fault = true;
  else if (failure.startsWith('IR')) s.airData.ir[Number(failure.slice(-1)) - 1].fault = true;
  else if (failure === 'FUEL_LEAK_L') s.systems.fuel.leak[0] = true;
  else if (failure === 'FUEL_LEAK_R') s.systems.fuel.leak[1] = true;
  else if (failure === 'ELAC1') s.systems.fctl.elac[0] = false;
  else if (failure === 'ELAC2') s.systems.fctl.elac[1] = false;
  else if (failure === 'WINDSHEAR') {
    s.windshear.active = true;
    s.windshear.progressNm = -3.5;
  }
  logEvent(s, `FAILURE ${FAILURE_LABELS[failure]}`);
}

export function scheduleFailure(s: SimState, failure: FailureId, trigger: FailureTrigger, value = 0): void {
  if (trigger === 'NOW') {
    applyFailure(s, failure);
    return;
  }
  const i = s.instructor;
  i.pending.push({ id: i.nextId, failure, trigger, value: trigger === 'TIME' ? s.time + value : value });
  i.nextId += 1;
  logEvent(s, `ARMED ${FAILURE_LABELS[failure]} @ ${trigger}${trigger === 'V1' ? '' : ` ${value}`}`);
}

export function cancelFailure(s: SimState, id: number): void {
  s.instructor.pending = s.instructor.pending.filter((p) => p.id !== id);
}

/** Clears every failure the station can insert. */
export function clearFailures(s: SimState): void {
  s.instructor.pending = [];
  s.instructor.forceIcing = false;
  s.engines.forEach((e) => {
    if (e.failure === 'DAMAGE') e.failure = null;
  });
  s.airData.adr.forEach((a) => {
    a.fault = false;
    a.heatFault = false;
  });
  s.airData.ir.forEach((r) => (r.fault = false));
  s.systems.fuel.leak = [false, false];
  const { failures: f, hyd, electrical: e, air, avncs } = s.systems;
  f.engineFire = [false, false];
  f.apuFire = false;
  f.fireDrill = [newFireDrill(), newFireDrill(), newFireDrill()];
  f.cargoSmokeFwd = false;
  f.cargoSmokeAft = false;
  for (const c of [hyd.green, hyd.blue, hyd.yellow]) c.leak = false;
  e.idgFault = [false, false];
  e.busFault = [false, false];
  air.bleedLeakA = false;
  air.bleedLeakB = false;
  avncs.smoke = false;
  s.windshear.active = false;
  logEvent(s, 'FAILURES CLEARED');
}

function triggered(s: SimState, trigger: FailureTrigger, value: number): boolean {
  switch (trigger) {
    case 'ALT':
      return !s.onGround && Math.abs(s.altFt - value) < 150;
    case 'IAS':
      return s.iasKt >= value;
    case 'V1':
      return s.onGround && s.perf.v1 > 0 && s.iasKt >= s.perf.v1;
    case 'TIME':
      return s.time >= value;
    default:
      return true;
  }
}

export function stepInstructor(s: SimState): void {
  const i = s.instructor;
  if (i.pending.length) {
    const fire = i.pending.filter((p) => triggered(s, p.trigger, p.value));
    if (fire.length) {
      i.pending = i.pending.filter((p) => !fire.includes(p));
      fire.forEach((p) => applyFailure(s, p.failure));
    }
  }
  stepDebrief(s);
}

const SAMPLE_PERIOD_S = 5;

function stepDebrief(s: SimState): void {
  const d = s.debrief;
  if (!s.onGround) {
    d.maxG = Math.max(d.maxG, s.gLoad);
    d.minG = Math.min(d.minG, s.gLoad);
    d.maxBankDeg = Math.max(d.maxBankDeg, Math.abs(s.bankDeg));
    d.maxOverspeedKt = Math.max(d.maxOverspeedKt, s.iasKt - vmaxKt(s));
  }
  if (s.time - d.lastSampleT >= SAMPLE_PERIOD_S) {
    d.lastSampleT = s.time;
    d.samples.push({
      t: Math.round(s.time),
      phase: s.phase,
      lat: s.lat,
      lon: s.lon,
      alt: Math.round(s.altFt),
      ias: Math.round(s.iasKt),
      vs: Math.round(s.vsFpm),
      n1: Math.round((s.engines[0].n1 + s.engines[1].n1) / 2),
      g: Number(s.gLoad.toFixed(2)),
      bank: Math.round(s.bankDeg),
    });
    if (d.samples.length > 2000) d.samples.shift();
  }
}

/** Touchdown record (called by the simulation on the air -> ground transition). */
export function recordTouchdown(s: SimState, vsFpm: number, g: number): void {
  s.debrief.touchdownVsFpm = Math.round(vsFpm);
  s.debrief.touchdownG = Number(g.toFixed(2));
  logEvent(s, `TOUCHDOWN ${Math.round(vsFpm)} FPM ${g.toFixed(2)} G`);
}

export function debriefCsv(s: SimState): string {
  const head = 't_s,phase,lat,lon,alt_ft,ias_kt,vs_fpm,n1_pct,g,bank_deg';
  const rows = s.debrief.samples.map((x) =>
    [x.t, x.phase, x.lat.toFixed(5), x.lon.toFixed(5), x.alt, x.ias, x.vs, x.n1, x.g, x.bank].join(','),
  );
  return [head, ...rows].join('\n');
}
