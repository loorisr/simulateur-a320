/** Auto-poussée A/THR : SPEED/MACH, THR CLB, THR IDLE, modes manuels. */

import type { AthrMode, SimState } from '../core/bus';
import { clamp } from '../core/units';
import { idleN1, maxN1 } from '../sim/engines';

export interface AutothrustResult {
  mode: AthrMode;
  n1Target: number;
}

export function thrustRatingFromLever(lever: number): SimState['thrustRating'] {
  if (lever >= 0.97) return 'TOGA';
  if (lever >= 0.84) return 'FLX';
  if (lever >= 0.68) return 'CL';
  return 'IDLE';
}

export class AutothrustController {
  private integral = 55;
  private initialized = false;

  reset(n1 = 55): void {
    this.integral = n1;
    this.initialized = false;
  }

  step(s: SimState, targetIasKt: number, targetIsMach: boolean, dt: number): AutothrustResult {
    const idle = idleN1(s.altFt);
    const max = maxN1(s.altFt);

    if (
      s.autolandPhase === 'ROLL_OUT' ||
      (s.autolandPhase === 'FLARE' && s.radioAltFt < 12)
    ) {
      this.integral = idle;
      return { mode: 'THR_IDLE', n1Target: idle };
    }

    if (!s.athr || s.onGround) {
      const leverN1 = idle + clamp(s.throttleLever, 0, 1) * (100 - idle);
      let mode: AthrMode = 'THR_LVR';
      if (s.thrustRating === 'TOGA' && !s.athr) mode = 'MAN_TOGA';
      else if (s.thrustRating === 'FLX' && !s.athr) mode = 'MAN_FLX';
      return { mode, n1Target: s.onGround ? leverN1 : leverN1 };
    }

    let mode: AthrMode;
    const vert = s.vertMode;
    if (vert === 'CLB' || vert === 'OP_CLB' || vert === 'SRS') {
      mode = 'THR_CLB';
      const n1 = Math.min(90, max);
      this.integral = n1;
      return { mode, n1Target: n1 };
    }
    if (vert === 'DES' || vert === 'OP_DES') {
      mode = 'THR_IDLE';
      this.integral = idle;
      return { mode, n1Target: idle };
    }

    mode = targetIsMach ? 'MACH' : 'SPEED';
    const error = targetIasKt - s.iasKt;
    if (!this.initialized) {
      this.integral = clamp(s.n1, 25, 95);
      this.initialized = true;
    }
    // Intégrateur = poussée de trim ; correction proportionnelle autour.
    this.integral = clamp(this.integral + error * dt * 0.2, 20, 99);
    const n1 = clamp(this.integral + error * 1.9, idle, max);

    // Anti-emballement : si la vitesse est très au-dessus, réduire l'intégrateur.
    if (error < -30) this.integral = clamp(this.integral - 12 * dt, 20, 99);
    if (error > 30) this.integral = clamp(this.integral + 12 * dt, 20, 99);

    return { mode, n1Target: n1 };
  }
}
