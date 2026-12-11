/** Pressurisation simplifiée : altitude cabine, delta PSI, vanne de sortie. */

import type { SimState } from '../core/bus';
import { clamp } from '../core/units';

export type PressControl = 'pressMode' | 'outflowUp' | 'outflowDown';

export function stepPressurization(s: SimState, dt: number): void {
  const p = s.systems.press;
  if (s.onGround) {
    p.cabinAltFt += (0 - p.cabinAltFt) * Math.min(1, dt / 8);
    p.deltaPsi = 0;
    p.outflow = 1;
    p.targetCabinAltFt = 0;
    p.warning = false;
    return;
  }

  if (p.mode === 'AUTO') {
    p.targetCabinAltFt = clamp(s.altFt * 0.2, 0, 8000);
    p.outflow = clamp(0.2 + (p.cabinAltFt / 8000) * 0.5, 0.12, 0.85);
  } else {
    p.targetCabinAltFt = clamp((1 - p.outflow) * s.altFt * 0.95, 0, 25000);
  }

  const tau = p.mode === 'AUTO' ? 30 : 18;
  p.cabinAltFt += (p.targetCabinAltFt - p.cabinAltFt) * Math.min(1, dt / tau);
  p.deltaPsi = Math.max(0, (s.altFt - p.cabinAltFt) * 0.00032);
  p.warning = p.cabinAltFt > 9550 || p.deltaPsi > 9.5;
}

export function handlePressControl(s: SimState, control: PressControl): void {
  const p = s.systems.press;
  if (control === 'pressMode') {
    p.mode = p.mode === 'AUTO' ? 'MAN' : 'AUTO';
  } else if (control === 'outflowUp') {
    p.outflow = clamp(p.outflow + 0.05, 0, 1);
    p.mode = 'MAN';
  } else {
    p.outflow = clamp(p.outflow - 0.05, 0, 1);
    p.mode = 'MAN';
  }
}
