/** Engine/APU fire drill (FIRE P/B, agents 1 and 2) and cargo smoke. */

import type { SimState } from '../core/bus';
import { mcduMessage as notice, newFireDrill } from '../core/bus';
import { stopApu } from './apu';

export const CARGO_SUPPRESSION_SECONDS = 12;
/** Index of the APU in failures.fireDrill (0 and 1 are the engines). */
export const APU_LOOP = 2;
/** Agent 1 is discharged 10 s after the FIRE P/B (N1 decreased), agent 2 30 s after agent 1. */
export const AGENT_1_DELAY_S = 10;
export const AGENT_2_DELAY_S = 30;
/** Time for a discharged bottle to put the fire out. */
const EXTINCTION_S = 5;
const LOOP_LABELS = ['ENG 1', 'ENG 2', 'APU'];

export function onFire(s: SimState, loop: number): boolean {
  const f = s.systems.failures;
  return loop === APU_LOOP ? f.apuFire : f.engineFire[loop];
}

function setFire(s: SimState, loop: number, fire: boolean): void {
  const f = s.systems.failures;
  if (loop === APU_LOOP) f.apuFire = fire;
  else f.engineFire[loop] = fire;
}

/** Instructor: starts the fire, or removes it and refills the bottles. */
function toggleFire(s: SimState, loop: number): void {
  const fire = !onFire(s, loop);
  setFire(s, loop, fire);
  if (!fire) s.systems.failures.fireDrill[loop] = newFireDrill();
  notice(s, `${LOOP_LABELS[loop]} FIRE — SIMULATION ${fire ? 'ACTIVE' : 'OFF'}`);
}

/**
 * FIRE P/B: arms the squibs and isolates the engine (LP fuel valve, hydraulic
 * fire valve, bleed, generator) or stops the APU. Works without a fire (ENG
 * FAIL with damage); a second push resets it.
 */
export function pushFireButton(s: SimState, loop: number): void {
  const d = s.systems.failures.fireDrill[loop];
  d.handle = !d.handle;
  d.handleAt = s.time;
  if (d.handle && loop === APU_LOOP) stopApu(s);
  notice(s, `${LOOP_LABELS[loop]} FIRE P/B — ${d.handle ? 'ISOLATED, SQUIBS ARMED' : 'RESET'}`);
}

export function dischargeAgent(s: SimState, loop: number, bottle: 0 | 1): void {
  const d = s.systems.failures.fireDrill[loop];
  const label = `${LOOP_LABELS[loop]} AGENT${loop === APU_LOOP ? '' : ` ${bottle + 1}`}`;
  if (!d.handle) {
    notice(s, `${label} — PUSH THE FIRE P/B FIRST`);
  } else if (d.agents[bottle]) {
    notice(s, `${label} — BOTTLE EMPTY`);
  } else {
    d.agents[bottle] = true;
    d.agentAt = s.time;
    notice(s, `${label} — EXTINGUISHER DISCHARGED`);
  }
}

export type FireControl =
  | 'eng1Fire'
  | 'eng2Fire'
  | 'eng1FireHandle'
  | 'eng2FireHandle'
  | 'apuFire'
  | 'apuFireHandle'
  | 'eng1Agent1'
  | 'eng1Agent2'
  | 'eng2Agent1'
  | 'eng2Agent2'
  | 'apuAgent'
  | 'cargoFwdSmoke'
  | 'cargoAftSmoke'
  | 'cargoFwdDisch'
  | 'cargoAftDisch';


export function toggleEngineFire(s: SimState, index: number): void {
  toggleFire(s, index);
}

export function toggleApuFire(s: SimState): void {
  toggleFire(s, APU_LOOP);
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

/** Extinction of the engine / APU fires, and cargo suppression timers. */
export function stepFailures(s: SimState, dt: number): void {
  const f = s.systems.failures;
  f.fireDrill.forEach((d, loop) => {
    const bottles = d.agents.filter(Boolean).length;
    if (!onFire(s, loop) || bottles < (d.persistent ? 2 : 1) || s.time - d.agentAt < EXTINCTION_S) return;
    setFire(s, loop, false);
    notice(s, `${LOOP_LABELS[loop]} — FIRE EXTINGUISHED`);
  });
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
