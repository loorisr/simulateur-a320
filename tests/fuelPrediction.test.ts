import { describe, expect, it } from 'vitest';
import { getSimulationState, resetSimulation } from '../src/sim/simulation';
import { routeDistanceNm } from '../src/fmgc/flightPlan';
import {
  computeFuelPrediction,
  estimateTripFuelKg,
  TRIP_FUEL_KG_PER_NM,
} from '../src/fmgc/fuelPrediction';

describe('MCDU fuel predictions', () => {
  it('estimates trip fuel with a 200 kg minimum', () => {
    expect(estimateTripFuelKg(0)).toBe(200);
    expect(estimateTripFuelKg(100)).toBe(Math.round(100 * TRIP_FUEL_KG_PER_NM));
    expect(estimateTripFuelKg(400)).toBe(2600);
  });

  it('produces consistent values for INIT B and FUEL PRED', () => {
    resetSimulation('cruise');
    const s = getSimulationState();
    const fp = computeFuelPrediction(s);
    expect(fp.tripKg).toBe(estimateTripFuelKg(routeDistanceNm(s.flightPlan)));
    expect(fp.minFuelKg).toBe(
      fp.tripKg + fp.routeReserveKg + fp.finalReserveKg + fp.alternateKg,
    );
    expect(fp.extraKg).toBeGreaterThanOrEqual(0);
    expect(fp.fobKg).toBe(Math.round(s.fuelKg));
    expect(fp.endFuelKg).toBe(Math.max(0, fp.fobKg - fp.remainingTripKg));
    expect(fp.grossWeightT).toBeCloseTo(s.grossWeightKg / 1000, 5);
    expect(fp.zeroFuelT).toBeCloseTo(s.zeroFuelKg / 1000, 5);
    expect(fp.destEtaMin).toBeGreaterThan(0);
  });

  it('shows END at zero when remaining fuel is insufficient', () => {
    resetSimulation('cruise');
    const s = getSimulationState();
    s.fuelKg = 100;
    const fp = computeFuelPrediction(s);
    expect(fp.extraKg).toBe(0);
    expect(fp.endFuelKg).toBe(0);
  });
});
