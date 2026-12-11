/** Simplified terrain: smoothed influence of airports and their runways. */

import { distanceNm } from '../core/geo';
import { clamp } from '../core/units';
import { AIRPORTS } from '../navdata/database';

export interface GroundInfo {
  elevationFt: number;
  airportIdent: string | null;
  runwayIdent: string | null;
}

/**
 * Ground altitude around the position.
 * The airport altitude is applied progressively within a 25 NM radius,
 * and the runway altitude takes over within the last 5 miles to avoid
 * an abrupt jump in v1 on final.
 */
export function groundInfoAt(lat: number, lon: number): GroundInfo {
  let bestElev = 0;
  let bestAirport: string | null = null;
  let bestRunway: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const airport of AIRPORTS) {
    const dAirport = distanceNm(lat, lon, airport.lat, airport.lon);
    if (dAirport > 26 || dAirport >= bestDistance) continue;
    const influence = clamp((26 - dAirport) / 10, 0, 1);
    if (influence <= 0) continue;
    let elev = airport.elevFt * influence;
    let runwayIdent: string | null = null;
    let nearestRunwayDist = Number.POSITIVE_INFINITY;
    let nearestRunwayElev = airport.elevFt;

    for (const rwy of airport.runways) {
      const d = distanceNm(lat, lon, rwy.lat, rwy.lon);
      if (d < nearestRunwayDist) {
        nearestRunwayDist = d;
        nearestRunwayElev = rwy.elevFt;
        runwayIdent = rwy.ident;
      }
    }

    if (nearestRunwayDist < 5) {
      const runwayFactor = clamp((5 - nearestRunwayDist) / 5, 0, 1);
      elev = elev * (1 - runwayFactor) + nearestRunwayElev * runwayFactor;
    } else {
      runwayIdent = null;
    }

    bestElev = elev;
    bestAirport = airport.ident;
    bestRunway = runwayIdent;
    bestDistance = dAirport;
  }

  return {
    elevationFt: Math.round(bestElev),
    airportIdent: bestAirport,
    runwayIdent: bestRunway,
  };
}
