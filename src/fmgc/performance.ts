/** Simplified A320 performance: configuration speeds and managed speeds. */

import { clamp } from '../core/units';
import { RHO0, iasToTas, isaAtAltitude, machFromTas, tasFromMach } from '../sim/atmosphere';
import type { FlightPhase, SimState } from '../core/bus';
import { activeWaypoint } from './flightPlan';

export const WING_AREA_M2 = 122.6;
export const G0 = 9.80665;

const CLMAX_BY_FLAPS = [1.4, 1.8, 2.1, 2.4, 2.7];

export function clMax(flaps: number): number {
  return CLMAX_BY_FLAPS[clamp(Math.round(flaps), 0, 4)];
}

/** 1g stall speed in kt IAS. */
export function vs1gKt(weightKg: number, flaps: number, altFt: number): number {
  const atmo = isaAtAltitude(altFt);
  const v = Math.sqrt((2 * weightKg * G0) / (atmo.density * WING_AREA_M2 * clMax(flaps)));
  return v * 1.943844 * Math.sqrt(atmo.densityRatio);
}

/** Indicated speed corresponding to a Mach at a given altitude. */
export function iasFromMach(mach: number, altFt: number): number {
  return tasFromMach(mach, altFt) * Math.sqrt(isaAtAltitude(altFt).densityRatio);
}

export function vlsKt(s: SimState): number {
  // Airframe ice raises the stall speed (+10 % at full accretion).
  return Math.max(105, vs1gKt(s.grossWeightKg, s.flaps, s.altFt) * 1.23 * (1 + 0.1 * (s.iceAccretion ?? 0)));
}

export function fSpeedKt(s: SimState): number {
  return Math.max(145, vs1gKt(s.grossWeightKg, 0, s.altFt) * 1.18 + 4);
}

export function sSpeedKt(s: SimState): number {
  return Math.max(155, vs1gKt(s.grossWeightKg, 0, s.altFt) * 1.28 + 8);
}

export function vappKt(s: SimState): number {
  const computed = vs1gKt(s.grossWeightKg, 4, s.altFt) * 1.23;
  return Math.max(computed, s.perf.vapp);
}

export function vmoKt(altFt: number): number {
  return altFt > 25000 ? 320 : 350;
}

export interface ManagedTarget {
  iasKt: number;
  mach: number;
  isMach: boolean;
}

const MACH_CRUISE = 0.78;
const MACH_CLIMB = 0.78;

/** FMGC managed speed depending on phase and altitude. */
export function managedSpeed(
  s: SimState,
  phase: FlightPhase,
  distToDestNm: number,
): ManagedTarget {
  const alt = s.altFt;
  const below10000 = alt < 10000;
  const machIas = (m: number, at: number) => iasFromMach(m, at);
  const climbIas = Math.min(300, machIas(MACH_CLIMB, Math.max(alt, 20000)));

  switch (phase) {
    case 'TAKEOFF':
      return { iasKt: Math.max(s.perf.v2, 145), mach: machFromTas(s.perf.v2, alt), isMach: false };
    case 'CLIMB':
      return below10000
        ? { iasKt: 250, mach: machFromTas(250, alt), isMach: false }
        : { iasKt: climbIas, mach: MACH_CLIMB, isMach: true };
    case 'CRUISE':
      return { iasKt: machIas(MACH_CRUISE, alt), mach: MACH_CRUISE, isMach: true };
    case 'DESCENT':
      if (below10000) {
        return { iasKt: 250, mach: machFromTas(250, alt), isMach: false };
      }
      if (alt > 25000) {
        const ias = Math.min(300, machIas(MACH_CRUISE, alt));
        return { iasKt: ias, mach: MACH_CRUISE, isMach: true };
      }
      return { iasKt: Math.min(300, machIas(MACH_CRUISE, alt)), mach: MACH_CRUISE, isMach: false };
    case 'APPROACH': {
      const landingConfig = s.flaps >= 3 && s.gearDown;
      const finalSpeed = distToDestNm < 18 && alt < 6000 && landingConfig;
      let ias: number;
      if (finalSpeed) {
        ias = vappKt(s);
      } else if (alt > 9000) {
        ias = 250;
      } else if (landingConfig) {
        ias = Math.max(vappKt(s), vlsKt(s) + 20);
      } else {
        ias = Math.max(210, vlsKt(s) + 20);
      }
      return {
        iasKt: ias,
        mach: machFromTas(iasToTas(ias, alt), alt),
        isMach: false,
      };
    }
    case 'GO_AROUND':
      return { iasKt: Math.max(s.perf.v2, 150), mach: machFromTas(s.perf.v2, alt), isMach: false };
    default:
      return below10000
        ? { iasKt: 250, mach: machFromTas(250, alt), isMach: false }
        : { iasKt: climbIas, mach: MACH_CLIMB, isMach: true };
  }
}

/** Effective target speed (managed or selected on the FCU). */
export function targetSpeed(s: SimState, managed: ManagedTarget): ManagedTarget {
  if (s.fcu.spdManaged) {
    // Managed speed respects the active waypoint speed constraint when close.
    const wp = activeWaypoint(s.flightPlan);
    if (
      wp?.speedConstraintKt != null &&
      s.nextWpDistNm < 12 &&
      managed.iasKt > wp.speedConstraintKt
    ) {
      const iasKt = Math.max(vlsKt(s), wp.speedConstraintKt);
      return {
        iasKt,
        mach: machFromTas(iasToTas(iasKt, s.altFt), s.altFt),
        isMach: false,
      };
    }
    return managed;
  }
  if (s.fcu.spdIsMach) {
    return {
      iasKt: iasFromMach(s.fcu.spd, s.altFt),
      mach: s.fcu.spd,
      isMach: true,
    };
  }
  return {
    iasKt: s.fcu.spd,
    mach: machFromTas(iasToTas(s.fcu.spd, s.altFt), s.altFt),
    isMach: false,
  };
}

/** Estimated landing distance (m) for the EFB, including condition factors. */
export function landingDistanceM(
  weightKg: number,
  headwindKt: number,
  flaps: number,
  cond: 'DRY' | 'WET' | 'CONTAMINATED',
): number {
  const wT = weightKg / 1000;
  const base = 1450 + Math.max(0, wT - 60) * 12;
  const flapAdd = [600, 350, 180, 60, 0][clamp(Math.round(flaps), 0, 4)];
  const windFactor = headwindKt >= 0 ? Math.max(0.72, 1 - headwindKt * 0.008) : 1 - headwindKt * 0.012;
  const condFactor = cond === 'WET' ? 1.3 : cond === 'CONTAMINATED' ? 1.8 : 1;
  // 15 % operational margin included.
  return Math.round((base + flapAdd) * windFactor * condFactor * 1.15);
}

/** Top-of-descent distance (3° rule, + deceleration). */
export function todDistanceNm(currentAltFt: number, targetAltFt: number): number {
  const delta = Math.max(0, currentAltFt - targetAltFt);
  return delta * 0.0034 + 12;
}

/** Vertical path speed for a 3° slope. */
export function descentVsForGs(gsKt: number, angleDeg = 3): number {
  return -Math.abs(gsKt * 101.2686 * Math.tan((angleDeg * Math.PI) / 180));
}

/** Takeoff speeds from weight, flex and cost index (simplified A320 model). */
export function takeoffSpeeds(weightKg: number, flexC: number, paxCount = 150): {
  v1: number;
  vr: number;
  v2: number;
  flexN1: number;
} {
  const wT = weightKg / 1000;
  const base = 118 + (wT - 55) * 1.9;
  const v1 = Math.round(Math.min(160, Math.max(115, base - (flexC - 30) * 0.25)));
  const vr = v1 + 5 + Math.round(paxCount / 150);
  const v2 = vr + 5;
  const flexN1 = Math.max(82, Math.min(96, 97 - (flexC - 40) * 0.35 - (wT - 64) * 0.15));
  return { v1, vr, v2, flexN1 };
}

/** Cost-index correction: higher CI flies faster in climb/cruise. */
export function costIndexDelta(costIndex: number): number {
  return Math.max(-20, Math.min(30, (costIndex - 30) * 0.4));
}

/** Zero-fuel weight from pax + cargo (simplified: 84 kg per pax). */
export function zeroFuelWeightKg(paxCount: number, cargoKg: number): number {
  const DOW_KG = 42500;
  return Math.round(DOW_KG + paxCount * 84 + cargoKg);
}

/** Step climb recommendation: +2000 ft when light enough. */
export function stepClimbTarget(weightKg: number, currentAltFt: number): number | null {
  if (currentAltFt >= 39000) return null;
  if (weightKg < 60000 && currentAltFt < 39000) return Math.min(39000, currentAltFt + 2000);
  return null;
}
