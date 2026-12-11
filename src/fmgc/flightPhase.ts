/** Transitions automatiques des phases de vol. */

import type { FlightPhase, SimState } from '../core/bus';
import { distanceNm } from '../core/geo';
import { todDistanceNm } from './performance';
import { destinationLeg } from './flightPlan';

export function updateFlightPhase(s: SimState): void {
  const dest = destinationLeg(s.flightPlan);
  const distToDest = dest
    ? distanceNm(s.lat, s.lon, dest.lat, dest.lon)
    : Number.POSITIVE_INFINITY;

  switch (s.phase) {
    case 'PREFLIGHT':
      if (!s.onGround) {
        s.phase = 'CLIMB';
      } else if (s.throttleLever > 0.5 || s.iasKt > 40) {
        s.phase = 'TAKEOFF';
      }
      break;
    case 'TAKEOFF':
      if (!s.onGround) s.phase = 'CLIMB';
      break;
    case 'CLIMB':
      if (s.altFt >= s.flightPlan.cruiseAltFt - 400 && Math.abs(s.vsFpm) < 900) {
        s.phase = 'CRUISE';
      }
      break;
    case 'CRUISE': {
      const tod = todDistanceNm(s.altFt, s.fcu.alt);
      if (
        s.fcu.alt < s.altFt - 500 &&
        (distToDest <= tod || s.vsFpm < -300)
      ) {
        s.phase = 'DESCENT';
      }
      break;
    }
    case 'DESCENT':
      if (distToDest <= 28 || s.altFt < 10000) {
        s.phase = 'APPROACH';
      }
      break;
    case 'APPROACH':
      if (s.onGround) s.phase = 'DONE';
      break;
    case 'GO_AROUND':
      if (!s.onGround && s.altFt > s.groundElevFt + 400) s.phase = 'CLIMB';
      break;
    case 'DONE':
      break;
    default:
      break;
  }

  if (s.phase === 'DONE' && s.onGround && s.iasKt < 3) {
    // Avion arrêté à destination : phase finale stabilisée.
    s.phase = 'DONE';
  }
}

export function phaseLabel(phase: FlightPhase): string {
  switch (phase) {
    case 'PREFLIGHT':
      return 'PRÉPARATION';
    case 'TAKEOFF':
      return 'DÉCOLLAGE';
    case 'CLIMB':
      return 'MONTÉE';
    case 'CRUISE':
      return 'CROISIÈRE';
    case 'DESCENT':
      return 'DESCENTE';
    case 'APPROACH':
      return 'APPROCHE';
    case 'GO_AROUND':
      return 'REMISE DES GAZ';
    case 'DONE':
      return 'ARRIVÉE';
  }
}
