/** Prévisions carburant MCDU : INIT B et FUEL PRED. */

import type { SimState } from '../core/bus';
import { routeDistanceNm } from './flightPlan';

export interface FuelPrediction {
  taxiKg: number;
  tripKg: number;
  routeReserveKg: number;
  finalReserveKg: number;
  alternateKg: number;
  minFuelKg: number;
  extraKg: number;
  remainingTripKg: number;
  endFuelKg: number;
  fobKg: number;
  grossWeightT: number;
  zeroFuelT: number;
  destDistNm: number;
  destEtaMin: number;
}

/** Consommation planifiée approximative d’un A320 (kg/NM). */
export const TRIP_FUEL_KG_PER_NM = 6.5;

export function estimateTripFuelKg(distanceNm: number): number {
  return Math.max(200, Math.round(Math.max(0, distanceNm) * TRIP_FUEL_KG_PER_NM));
}

export function computeFuelPrediction(s: SimState): FuelPrediction {
  const plannedDistanceNm = routeDistanceNm(s.flightPlan);
  const tripKg = estimateTripFuelKg(plannedDistanceNm);
  const routeReserveKg = Math.round(tripKg * 0.05);
  const finalReserveKg = 500;
  const alternateKg = 800;
  const taxiKg = 200;
  const minFuelKg = tripKg + routeReserveKg + finalReserveKg + alternateKg;
  const remainingTripKg = estimateTripFuelKg(s.distToDestNm);
  // ETA : vitesse sol réelle en vol, sinon vitesse de croisière planifiée.
  const etaSpeedKt = s.gsKt > 80 ? s.gsKt : 440;
  return {
    taxiKg,
    tripKg,
    routeReserveKg,
    finalReserveKg,
    alternateKg,
    minFuelKg,
    extraKg: Math.max(0, Math.round(s.fuelKg - minFuelKg)),
    remainingTripKg,
    endFuelKg: Math.max(0, Math.round(s.fuelKg - remainingTripKg)),
    fobKg: Math.round(s.fuelKg),
    grossWeightT: s.grossWeightKg / 1000,
    zeroFuelT: s.zeroFuelKg / 1000,
    destDistNm: Math.round(s.distToDestNm),
    destEtaMin: Math.max(0, Math.round((s.distToDestNm / etaSpeedKt) * 60)),
  };
}
