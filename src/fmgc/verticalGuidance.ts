/** Profil vertical managé : vitesses, T/D et point de descente. */

import { distanceNm } from '../core/geo';
import type { SimState } from '../core/bus';
import { todDistanceNm } from './performance';
import type { FlightPlan } from './flightPlan';

export interface TodInfo {
  distNm: number | null;
  lat: number | null;
  lon: number | null;
}

/** Point de début de descente, reculé depuis la destination le long du plan. */
export function computeTod(
  plan: FlightPlan,
  s: SimState,
  targetAltFt: number = s.fcu.alt,
): TodInfo {
  if (
    s.phase !== 'CRUISE' ||
    targetAltFt >= s.altFt - 100 ||
    s.altFt < 5000
  ) {
    return { distNm: null, lat: null, lon: null };
  }
  const todDist = todDistanceNm(s.altFt, targetAltFt);
  if (plan.legs.length < 2) return { distNm: todDist, lat: null, lon: null };

  let remaining = todDist;
  for (let i = plan.legs.length - 1; i > 0; i -= 1) {
    const a = plan.legs[i - 1];
    const b = plan.legs[i];
    const seg = distanceNm(a.lat, a.lon, b.lat, b.lon);
    if (seg <= 0.001) continue;
    if (remaining <= seg) {
      const along = seg - remaining;
      const dLat = b.lat - a.lat;
      const dLon = b.lon - a.lon;
      return {
        distNm: todDist,
        lat: a.lat + (dLat * along) / seg,
        lon: a.lon + (dLon * along) / seg,
      };
    }
    remaining -= seg;
  }
  return { distNm: todDist, lat: plan.legs[0].lat, lon: plan.legs[0].lon };
}

/** Altitude cible de descente managée. */
export function descentTargetAlt(s: SimState): number {
  return s.fcu.alt;
}
