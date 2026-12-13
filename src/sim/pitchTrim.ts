/**
 * Trimmable horizontal stabilizer (THS): autotrim in NORMAL / ALTN law,
 * manual trim wheel otherwise, and the speed stability that appears once the
 * autotrim is lost (DIRECT / MECH).
 */

import type { SimState } from '../core/bus';
import { G0, KT_TO_MS, clamp } from '../core/units';
import { isaAtAltitude } from './atmosphere';
import { A320 } from './flightModel';
import { greenOk, yellowOk } from '../systems/hydraulic';

export const THS_MAX_UP = 13.5;
export const THS_MAX_DN = -4;
/** THS motors: 0.3 °/s on the trim wheel, a little faster for the autotrim. */
const MANUAL_RATE = 0.3;
const AUTO_RATE = 0.6;
/** Nose-up rate (fpm/s) per degree of THS away from the equilibrium. */
export const SPEED_STABILITY_FPM_S = 220;

/** Takeoff trim from the CG (%MAC): 20 % -> 2.5° UP, 30 % -> 0°. */
export function thsForTakeoff(cgPct: number): number {
  return clamp(2.5 - (cgPct - 20) * 0.25, -2.5, 3.5);
}

/** THS setting that balances the aircraft at the current speed and config. */
export function thsEquilibrium(s: SimState): number {
  const rho = isaAtAltitude(s.altFt).density;
  const v = Math.max(40, s.tasKt) * KT_TO_MS;
  const cl = (s.grossWeightKg * G0) / (0.5 * rho * v * v * A320.wingAreaM2);
  const flaps = clamp(Math.round(s.flaps), 0, 4);
  return clamp(0.5 + 4.5 * (cl - 0.45) - (s.perf.cgPct - 25) * 0.2 - flaps * 0.6, THS_MAX_DN, THS_MAX_UP);
}

/** The THS needs the green or yellow hydraulic motors. */
export function thsAvailable(s: SimState): boolean {
  return greenOk(s) || yellowOk(s);
}

export function autotrimActive(s: SimState): boolean {
  const law = s.systems.fctl.law;
  return !s.onGround && !s.flareMode && (law === 'NORMAL' || law === 'ALTN') && thsAvailable(s);
}

/** Moves the THS: autotrim towards the equilibrium, or keeps the pilot setting. */
export function stepPitchTrim(s: SimState, dt: number): void {
  if (!autotrimActive(s)) return;
  const target = thsEquilibrium(s);
  const step = AUTO_RATE * dt;
  s.thsDeg += clamp(target - s.thsDeg, -step, step);
}

/** Trim wheel: +1 nose up, -1 nose down, for dt seconds. */
export function manualTrim(s: SimState, direction: number, dt: number): boolean {
  if (!thsAvailable(s)) return false;
  s.thsDeg = clamp(s.thsDeg + Math.sign(direction) * MANUAL_RATE * dt, THS_MAX_DN, THS_MAX_UP);
  return true;
}

/**
 * Without autotrim the aircraft is speed-stable: trimmed nose-up (THS above
 * the equilibrium) means the nose keeps rising. Returns fpm/s.
 */
export function speedStabilityFpmPerS(s: SimState): number {
  if (autotrimActive(s) || s.onGround) return 0;
  return (s.thsDeg - thsEquilibrium(s)) * SPEED_STABILITY_FPM_S;
}
