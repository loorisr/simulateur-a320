/** Relief simplifié : influence lissée des aéroports et de leurs pistes. */

import { distanceNm } from '../core/geo';
import { clamp } from '../core/units';
import { AIRPORTS } from '../navdata/database';

export interface GroundInfo {
  elevationFt: number;
  airportIdent: string | null;
  runwayIdent: string | null;
}

/**
 * Altitude du sol autour de la position.
 * L'altitude d'aéroport est appliquée progressivement dans un rayon de 25 NM,
 * et l'altitude de piste prend le relais dans les 5 derniers milles pour éviter
 * le saut brutal de la v1 en finale.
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
