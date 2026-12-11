/** Engine/APU fire and cargo smoke: injection, detection, halon and timing. */

import type { SimState } from '../core/bus';
import { stopApu } from './apu';

export const CARGO_SUPPRESSION_SECONDS = 12;

export type FireControl =
  | 'eng1Fire'
  | 'eng2Fire'
  | 'eng1FireHandle'
  | 'eng2FireHandle'
  | 'apuFire'
  | 'apuFireHandle'
  | 'cargoFwdSmoke'
  | 'cargoAftSmoke'
  | 'cargoFwdDisch'
  | 'cargoAftDisch';

function notice(s: SimState, text: string): void {
  s.mcduMessage = text;
  s.mcduMessageAt = Date.now();
}

export function toggleEngineFire(s: SimState, index: number): void {
  const f = s.systems.failures;
  const label = `ENGINE ${index + 1}`;
  f.engineFire[index] = !f.engineFire[index];
  notice(
    s,
    f.engineFire[index]
      ? `FIRE ${label} — SIMULATION ACTIVE`
      : `FIRE ${label} — SIMULATION OFF`,
  );
}

export function pullEngineFireHandle(s: SimState, index: number): void {
  const f = s.systems.failures;
  const label = `ENGINE ${index + 1}`;
  if (!f.engineFire[index]) {
    notice(s, `${label} — NO FIRE`);
    return;
  }
  f.engineFire[index] = false;
  const eng = s.engines[index];
  eng.masterOn = false;
  eng.running = false;
  eng.startValveOpen = false;
  eng.ignition = false;
  eng.fuelFlowKgH = 0;
  eng.thrustN = 0;
  notice(s, `${label} — EXTINGUISHER DISCHARGED · ENGINE SHUT DOWN`);
}

export function toggleApuFire(s: SimState): void {
  const f = s.systems.failures;
  f.apuFire = !f.apuFire;
  notice(
    s,
    f.apuFire ? 'APU FIRE — SIMULATION ACTIVE' : 'APU FIRE — SIMULATION OFF',
  );
}

export function pullApuFireHandle(s: SimState): void {
  const f = s.systems.failures;
  if (!f.apuFire) {
    notice(s, 'APU — NO FIRE');
    return;
  }
  f.apuFire = false;
  stopApu(s);
  notice(s, 'APU — EXTINGUISHER DISCHARGED · APU SHUT DOWN');
}

export function toggleCargoSmoke(s: SimState, side: 'fwd' | 'aft'): void {
  const f = s.systems.failures;
  const key = side === 'fwd' ? 'cargoSmokeFwd' : 'cargoSmokeAft';
  const dischKey = side === 'fwd' ? 'cargoDischargeFwd' : 'cargoDischargeAft';
  const timerKey = side === 'fwd' ? 'cargoSuppressTimerFwd' : 'cargoSuppressTimerAft';
  f[key] = !f[key];
  if (!f[key]) {
    f[dischKey] = false;
    f[timerKey] = 0;
  }
  notice(
    s,
    `CARGO ${side === 'fwd' ? 'FWD' : 'AFT'} — ${
      f[key] ? 'SMOKE DETECTED' : 'SIMULATION OFF'
    }`,
  );
}

export function dischargeCargo(s: SimState, side: 'fwd' | 'aft'): void {
  const f = s.systems.failures;
  const smokeKey = side === 'fwd' ? 'cargoSmokeFwd' : 'cargoSmokeAft';
  const dischKey = side === 'fwd' ? 'cargoDischargeFwd' : 'cargoDischargeAft';
  const timerKey = side === 'fwd' ? 'cargoSuppressTimerFwd' : 'cargoSuppressTimerAft';
  const label = `CARGO ${side === 'fwd' ? 'FWD' : 'AFT'}`;
  if (!f[smokeKey]) {
    notice(s, `${label} — NO SMOKE`);
    return;
  }
  if (f[dischKey]) {
    notice(s, `${label} — HALON ALREADY ACTIVE (${Math.ceil(f[timerKey])} s)`);
    return;
  }
  f[dischKey] = true;
  f[timerKey] = CARGO_SUPPRESSION_SECONDS;
  notice(s, `${label} — HALON DISCHARGED · SUPPRESSION ${CARGO_SUPPRESSION_SECONDS} s`);
}

/** Advances the cargo suppression timers. */
export function stepFailures(s: SimState, dt: number): void {
  const f = s.systems.failures;
  for (const side of ['fwd', 'aft'] as const) {
    const smokeKey = side === 'fwd' ? 'cargoSmokeFwd' : 'cargoSmokeAft';
    const dischKey = side === 'fwd' ? 'cargoDischargeFwd' : 'cargoDischargeAft';
    const timerKey = side === 'fwd' ? 'cargoSuppressTimerFwd' : 'cargoSuppressTimerAft';
    if (!f[smokeKey]) {
      f[dischKey] = false;
      f[timerKey] = 0;
      continue;
    }
    if (!f[dischKey]) continue;
    const remaining = Math.max(0, f[timerKey] - dt);
    f[timerKey] = remaining;
    if (remaining <= 0) {
      f[smokeKey] = false;
      f[dischKey] = false;
      f[timerKey] = 0;
      notice(s, `CARGO ${side === 'fwd' ? 'FWD' : 'AFT'} — FIRE EXTINGUISHED`);
    }
  }
}
