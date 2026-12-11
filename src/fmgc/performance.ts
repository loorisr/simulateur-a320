/** Performances A320 simplifiées : vitesses de configuration et vitesses managées. */

import { clamp } from '../core/units';
import { RHO0, iasToTas, isaAtAltitude, machFromTas, tasFromMach } from '../sim/atmosphere';
import type { FlightPhase, SimState } from '../core/bus';

export const WING_AREA_M2 = 122.6;
export const G0 = 9.80665;

const CLMAX_BY_FLAPS = [1.4, 1.8, 2.1, 2.4, 2.7];

export function clMax(flaps: number): number {
  return CLMAX_BY_FLAPS[clamp(Math.round(flaps), 0, 4)];
}

/** Vitesse de décrochage 1g en kt IAS. */
export function vs1gKt(weightKg: number, flaps: number, altFt: number): number {
  const atmo = isaAtAltitude(altFt);
  const v = Math.sqrt((2 * weightKg * G0) / (atmo.density * WING_AREA_M2 * clMax(flaps)));
  return v * 1.943844 * Math.sqrt(atmo.densityRatio);
}

/** Vitesse indiquée correspondant à un Mach à une altitude donnée. */
export function iasFromMach(mach: number, altFt: number): number {
  return tasFromMach(mach, altFt) * Math.sqrt(isaAtAltitude(altFt).densityRatio);
}

export function vlsKt(s: SimState): number {
  return Math.max(105, vs1gKt(s.grossWeightKg, s.flaps, s.altFt) * 1.23);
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

/** Vitesse managée du FMGC selon la phase et l'altitude. */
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

/** Vitesse cible effective (managée ou sélectée au FCU). */
export function targetSpeed(s: SimState, managed: ManagedTarget): ManagedTarget {
  if (s.fcu.spdManaged) return managed;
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

/** Distance de début de descente (règle des 3°, + décélération). */
export function todDistanceNm(currentAltFt: number, targetAltFt: number): number {
  const delta = Math.max(0, currentAltFt - targetAltFt);
  return delta * 0.0034 + 12;
}

/** Vitesse verticale de trajectoire pour une pente à 3°. */
export function descentVsForGs(gsKt: number, angleDeg = 3): number {
  return -Math.abs(gsKt * 101.2686 * Math.tan((angleDeg * Math.PI) / 180));
}
