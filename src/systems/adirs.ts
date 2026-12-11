/** ADIRS : alignement inertiel simplifié (30 s). */

import type { SimState } from '../core/bus';

export const ADIRS_ALIGN_SECONDS = 30;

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
      unit.alignRemaining = Math.max(0, unit.alignRemaining - dt);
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
