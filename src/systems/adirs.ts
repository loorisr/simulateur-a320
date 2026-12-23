/** ADIRS: inertial alignment, 7 min at rest (30 s with the instructor FAST ALIGN). */

import type { SimState } from '../core/bus';

export const ADIRS_ALIGN_SECONDS = 420;
const FAST_ALIGN_FACTOR = 14;

export function toggleAdirsUnit(s: SimState, index: number): void {
  const unit = s.systems.adirs[index];
  if (!unit) return;
  if (unit.mode === 'OFF') {
    unit.mode = 'NAV';
    unit.aligned = false;
    unit.alignRemaining = ADIRS_ALIGN_SECONDS;
  } else {
    unit.mode = 'OFF';
    unit.aligned = false;
    unit.alignRemaining = ADIRS_ALIGN_SECONDS;
  }
}

export function stepAdirs(s: SimState, dt: number): void {
  for (const unit of s.systems.adirs) {
    if (unit.mode === 'OFF') {
      unit.aligned = false;
      unit.alignRemaining = ADIRS_ALIGN_SECONDS;
      continue;
    }
    if (!unit.aligned) {
      if (!s.systems.electrical.dcBusPowered) continue;
      // Motion detected on the ground: the alignment starts again.
      if (s.onGround && s.gsKt > 2) {
        unit.alignRemaining = ADIRS_ALIGN_SECONDS;
        continue;
      }
      unit.alignRemaining = Math.max(0, unit.alignRemaining - dt * (s.instructor.fastAlign ? FAST_ALIGN_FACTOR : 1));
      if (unit.alignRemaining <= 0) unit.aligned = true;
    }
  }
}

export function adirsAligned(s: SimState): boolean {
  return s.systems.adirs.every((u) => u.mode !== 'OFF' && u.aligned);
}

export function adirsAligning(s: SimState): boolean {
  return s.systems.adirs.some((u) => u.mode !== 'OFF' && !u.aligned);
}
