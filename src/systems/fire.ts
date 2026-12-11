/** Feux moteur/APU et fumée cargo : injection, détection, halon et temporisation. */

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
  const label = `MOTEUR ${index + 1}`;
  f.engineFire[index] = !f.engineFire[index];
  notice(
    s,
    f.engineFire[index]
      ? `FEU ${label} — SIMULATION ACTIVE`
      : `FEU ${label} — SIMULATION COUPÉE`,
  );
}

export function pullEngineFireHandle(s: SimState, index: number): void {
  const f = s.systems.failures;
  const label = `MOTEUR ${index + 1}`;
  if (!f.engineFire[index]) {
    notice(s, `${label} — PAS DE FEU`);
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
  notice(s, `${label} — EXTINCTEUR DÉCHARGÉ · MOTEUR COUPÉ`);
}

export function toggleApuFire(s: SimState): void {
  const f = s.systems.failures;
  f.apuFire = !f.apuFire;
  notice(
    s,
    f.apuFire ? 'FEU APU — SIMULATION ACTIVE' : 'FEU APU — SIMULATION COUPÉE',
  );
}

export function pullApuFireHandle(s: SimState): void {
  const f = s.systems.failures;
  if (!f.apuFire) {
    notice(s, 'APU — PAS DE FEU');
    return;
  }
  f.apuFire = false;
  stopApu(s);
  notice(s, 'APU — EXTINCTEUR DÉCHARGÉ · APU COUPÉE');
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
    `CARGO ${side === 'fwd' ? 'AVANT' : 'ARRIÈRE'} — ${
      f[key] ? 'FUMÉE DÉTECTÉE' : 'SIMULATION COUPÉE'
    }`,
  );
}

export function dischargeCargo(s: SimState, side: 'fwd' | 'aft'): void {
  const f = s.systems.failures;
  const smokeKey = side === 'fwd' ? 'cargoSmokeFwd' : 'cargoSmokeAft';
  const dischKey = side === 'fwd' ? 'cargoDischargeFwd' : 'cargoDischargeAft';
  const timerKey = side === 'fwd' ? 'cargoSuppressTimerFwd' : 'cargoSuppressTimerAft';
  const label = `CARGO ${side === 'fwd' ? 'AVANT' : 'ARRIÈRE'}`;
  if (!f[smokeKey]) {
    notice(s, `${label} — PAS DE FUMÉE`);
    return;
  }
  if (f[dischKey]) {
    notice(s, `${label} — HALON DÉJÀ ACTIF (${Math.ceil(f[timerKey])} s)`);
    return;
  }
  f[dischKey] = true;
  f[timerKey] = CARGO_SUPPRESSION_SECONDS;
  notice(s, `${label} — HALON DÉCHARGÉ · SUPPRESSION ${CARGO_SUPPRESSION_SECONDS} s`);
}

/** Fait avancer les temporisations de suppression cargo. */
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
      notice(s, `CARGO ${side === 'fwd' ? 'AVANT' : 'ARRIÈRE'} — FEU ÉTEINT`);
    }
  }
}
