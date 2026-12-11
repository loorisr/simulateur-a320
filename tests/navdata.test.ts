import { describe, expect, it } from 'vitest';
import {
  findIls,
  findIlsByFreq,
  searchWaypoints,
} from '../src/navdata/database';
import { selectedIls } from '../src/sim/radionav';
import { createScenario } from '../src/sim/scenarios';
import { createFlightPlan, directToCoordinates } from '../src/fmgc/flightPlan';

describe('base de navigation', () => {
  it('priorise le VOR TOU dans la recherche', () => {
    const results = searchWaypoints('TOU', 5);
    expect(results[0].ident).toBe('TOU');
    expect(results[0].kind).toBe('navaid');
  });

  it('retrouve l’ILS de la piste 26L de Roissy', () => {
    const ils = findIls('LFPG', '26L');
    expect(ils?.freqMhz).toBeCloseTo(110.35, 2);
    expect(findIlsByFreq(110.35, 49, 2.55)?.airport).toBe('LFPG');
  });

  it('préfère l’ILS du plan de vol à une fréquence réutilisée', () => {
    const s = createScenario('takeoff');
    s.radio.ilsFreq = 110.35;
    const ils = selectedIls(s);
    expect(ils?.airport).toBe('LFPG');
    expect(ils?.runway).toBe('26L');
  });
});


describe('direct carte', () => {
  it('insère un point carte comme branche active', () => {
    const plan = createFlightPlan('LFBO', 'LFPG', 35000, '26L');
    const leg = directToCoordinates(plan, 45.2, 2.1);
    expect(leg?.ident).toBe('MAP');
    expect(plan.legs[plan.activeLeg].ident).toBe('MAP');
    expect(plan.legs[plan.activeLeg].lat).toBeCloseTo(45.2, 5);
  });
});
