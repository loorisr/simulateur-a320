import { describe, expect, it } from 'vitest';
import {
  findIls,
  findIlsByFreq,
  searchWaypoints,
} from '../src/navdata/database';
import { selectedIls } from '../src/sim/radionav';
import { createScenario } from '../src/sim/scenarios';
import { createFlightPlan, directToCoordinates } from '../src/fmgc/flightPlan';

describe('navigation database', () => {
  it('prioritizes the TOU VOR in the search', () => {
    const results = searchWaypoints('TOU', 5);
    expect(results[0].ident).toBe('TOU');
    expect(results[0].kind).toBe('navaid');
  });

  it('finds the ILS for Roissy runway 26L', () => {
    const ils = findIls('LFPG', '26L');
    expect(ils?.freqMhz).toBeCloseTo(108.35, 2);
    expect(findIlsByFreq(108.35, 49, 2.55)?.airport).toBe('LFPG');
  });

  it('prefers the flight plan ILS over a reused frequency', () => {
    const s = createScenario('takeoff');
    s.radio.ilsFreq = 108.35;
    const ils = selectedIls(s);
    expect(ils?.airport).toBe('LFPG');
    expect(ils?.runway).toBe('26L');
  });
});


describe('map direct', () => {
  it('inserts a map point as the active leg', () => {
    const plan = createFlightPlan('LFBO', 'LFPG', 35000, '26L');
    const leg = directToCoordinates(plan, 45.2, 2.1);
    expect(leg?.ident).toBe('MAP');
    expect(plan.legs[plan.activeLeg].ident).toBe('MAP');
    expect(plan.legs[plan.activeLeg].lat).toBeCloseTo(45.2, 5);
  });
});
