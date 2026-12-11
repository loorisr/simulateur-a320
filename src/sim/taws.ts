/** Simplified TAWS/GPWS (training only). */

import type { SimState } from '../core/bus';

export function stepTaws(s: SimState): void {
  if (s.onGround) {
    s.tawsAlert = null;
    return;
  }
  const ra = s.radioAltFt;
  const vs = s.vsFpm;
  // Mode 1: excessive sink rate close to terrain.
  if (ra < 1500 && vs < -2200) {
    s.tawsAlert = 'PULL UP — SINK RATE';
    return;
  }
  // Mode 2: terrain closure with gear up in approach.
  if (s.phase === 'APPROACH' && ra < 800 && !s.gearDown && vs < -800) {
    s.tawsAlert = 'TERRAIN AHEAD — GEAR';
    return;
  }
  // Mode 4: too low with gear/flaps not in landing configuration.
  if (ra < 500 && ra > 50 && !s.gearDown && s.phase === 'APPROACH') {
    s.tawsAlert = 'TOO LOW — GEAR';
    return;
  }
  // Mode 5: below glide slope (simplified).
  if (s.vertMode === 'GS' && s.radio.gsValid && Math.abs(s.radio.gsDots) > 1.6 && ra < 1000) {
    s.tawsAlert = 'GLIDESLOPE';
    return;
  }
  s.tawsAlert = null;
}
