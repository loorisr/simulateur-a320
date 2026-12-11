/** Lois de commande et petites briques PID. */

import { clamp } from '../core/units';

export class Pid {
  private integral = 0;
  private prevError = 0;
  private initialized = false;

  constructor(
    private kp: number,
    private ki: number,
    private kd: number,
    private outMin: number,
    private outMax: number,
  ) {}

  reset(): void {
    this.integral = 0;
    this.prevError = 0;
    this.initialized = false;
  }

  update(error: number, dt: number): number {
    if (dt <= 0) return clamp(this.kp * error, this.outMin, this.outMax);
    if (!this.initialized) {
      this.prevError = error;
      this.initialized = true;
    }
    this.integral += error * dt;
    const derivative = (error - this.prevError) / dt;
    this.prevError = error;
    let out = this.kp * error + this.ki * this.integral + this.kd * derivative;
    if (out > this.outMax) {
      out = this.outMax;
      if (error > 0) this.integral -= error * dt;
    } else if (out < this.outMin) {
      out = this.outMin;
      if (error < 0) this.integral -= error * dt;
    }
    return out;
  }
}

export function bankForHeadingError(errorDeg: number, maxBank = 25): number {
  return clamp(errorDeg * 2.1, -maxBank, maxBank);
}

export function bankForTrackError(errorDeg: number, currentBank: number, maxBank = 25): number {
  return clamp(errorDeg * 2.3 - currentBank * 0.18, -maxBank, maxBank);
}

export function bankForCrossTrack(
  xtkNm: number,
  courseErrorDeg: number,
  maxBank = 25,
): number {
  // Positif à droite de la route : incliner à gauche.
  return clamp(-xtkNm * 3.2 - courseErrorDeg * 1.2, -maxBank, maxBank);
}

export function bankForLocalizer(
  locDots: number,
  courseErrorDeg: number,
  maxBank = 25,
): number {
  // locDots positif : axe à droite, donc incliner à droite.
  return clamp(locDots * 11 - courseErrorDeg * 1.4, -maxBank, maxBank);
}

export function vsForAltitudeCapture(errorFt: number, maxVs = 1800): number {
  return clamp(errorFt * 1.25, -maxVs, maxVs);
}

export function rateLimit(current: number, target: number, maxRate: number, dt: number): number {
  const maxDelta = maxRate * dt;
  return current + clamp(target - current, -maxDelta, maxDelta);
}

/** Mélange une valeur vers une cible avec une constante de temps. */
export function firstOrder(current: number, target: number, tau: number, dt: number): number {
  if (tau <= 0) return target;
  return current + (target - current) * Math.min(1, dt / tau);
}
