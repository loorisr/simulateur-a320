/** A/THR autothrust: SPEED/MACH, THR CLB, THR IDLE, manual modes. */

import type { AthrMode, SimState } from '../core/bus';
import { clamp } from '../core/units';
import { climbN1, detentN1, idleN1, maxN1 } from '../sim/engines';
import { votedIasKt } from '../systems/airData';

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

/** Same lever angle to N1 law as the FADEC manual mode, detents excluded. */
export function leverN1(s: SimState, lever: number): number {
  const idle = idleN1(s.altFt);
  return idle + clamp(lever, 0, 1) * (100 - idle);
}

/**
 * N1 command of one engine. Manual: its own lever. A/THR active: the A/THR
 * target, limited by a lever left below the CL detent.
 */
export function engineN1(s: SimState, result: AutothrustResult, lever: number): number {
  const rating = thrustRatingFromLever(lever);
  const manual = detentN1(s, rating) ?? leverN1(s, lever);
  if (!s.athr || s.onGround) return result.mode === 'THR_IDLE' ? result.n1Target : manual;
  return rating === 'IDLE' ? Math.min(result.n1Target, manual) : result.n1Target;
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
      let mode: AthrMode = 'THR_LVR';
      if (s.thrustRating === 'TOGA' && !s.athr) mode = 'MAN_TOGA';
      else if (s.thrustRating === 'FLX' && !s.athr) mode = 'MAN_FLX';
      return { mode, n1Target: detentN1(s) ?? leverN1(s, Math.max(...s.throttleLevers)) };
    }

    let mode: AthrMode;
    const vert = s.vertMode;
    if (vert === 'SRS' && s.thrustRating === 'TOGA') {
      // A/THR armed: the levers hold TOGA until the thrust reduction altitude.
      this.integral = max;
      return { mode: 'MAN_TOGA', n1Target: max };
    }
    if (vert === 'CLB' || vert === 'OP_CLB' || vert === 'SRS') {
      mode = 'THR_CLB';
      const n1 = climbN1(s.altFt);
      this.integral = n1;
      return { mode, n1Target: n1 };
    }
    if (vert === 'DES' || vert === 'OP_DES') {
      mode = 'THR_IDLE';
      this.integral = idle;
      return { mode, n1Target: idle };
    }

    mode = targetIsMach ? 'MACH' : 'SPEED';
    // The A/THR flies the voted ADR airspeed (wrong with blocked pitots).
    const error = targetIasKt - votedIasKt(s);
    if (!this.initialized) {
      this.integral = clamp(s.n1, 25, 95);
      this.initialized = true;
    }
    // Integrator = trim thrust; proportional correction around it.
    this.integral = clamp(this.integral + error * dt * 0.2, 20, 99);
    const n1 = clamp(this.integral + error * 1.9, idle, max);

    // Anti-windup: if the speed is far above target, reduce the integrator.
    if (error < -30) this.integral = clamp(this.integral - 12 * dt, 20, 99);
    if (error > 30) this.integral = clamp(this.integral + 12 * dt, 20, 99);

    return { mode, n1Target: n1 };
  }
}
