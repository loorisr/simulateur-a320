import { describe, expect, it } from 'vitest';
import {
  activeCourseTrue,
  activeWaypoint,
  createFlightPlan,
  sequenceActiveLeg,
} from '../src/fmgc/flightPlan';
import { findProcedure, getProcedures } from '../src/fmgc/procedures';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
} from '../src/sim/simulation';

describe('demo SID/STAR procedures', () => {
  it('provides the LFBO 32L and LFPG 26L procedures', () => {
    expect(getProcedures('LFBO', 'SID').map((p) => p.id)).toEqual(['TOU2N', 'TOU2S']);
    expect(getProcedures('LFPG', 'STAR', '26L').map((p) => p.id)).toEqual(['PTV26L']);
    expect(findProcedure('TOU2N', 'SID')?.legs.map((l) => l.ident)).toEqual([
      'LF32A',
      'TOU',
    ]);
    expect(findProcedure('TOU2S', 'SID')?.legs.map((l) => l.ident)).toEqual([
      'LF32B',
      'TOU',
    ]);
    expect(findProcedure('PTV26L', 'STAR')?.legs.map((l) => l.ident)).toEqual([
      'IF26L',
      'F26L',
    ]);
  });

  it('inserts a SID between origin and route without duplicates', () => {
    const plan = createFlightPlan('LFBO', 'LFPG', 35000, '26L', 'TOU2N');
    expect(plan.sid).toBe('TOU2N');
    expect(plan.legs.slice(0, 4).map((l) => l.ident)).toEqual([
      'LFBO',
      'LF32A',
      'TOU',
      'LMG',
    ]);
    expect(plan.legs.filter((l) => l.ident === 'TOU')).toHaveLength(1);
    expect(plan.activeLeg).toBe(1);
    expect(activeWaypoint(plan)?.ident).toBe('LF32A');
  });

  it('inserts a STAR before the destination and replaces the synthetic final', () => {
    const plan = createFlightPlan('LFBO', 'LFPG', 35000, '26L', null, 'PTV26L');
    expect(plan.star).toBe('PTV26L');
    expect(plan.legs.slice(-4).map((l) => l.ident)).toEqual([
      'PTV',
      'IF26L',
      'F26L',
      'LFPG',
    ]);
    expect(new Set(plan.legs.map((l) => l.ident)).size).toBe(plan.legs.length);
  });

  it('sequences the SID then the STAR with the correct courses', () => {
    const plan = createFlightPlan('LFBO', 'LFPG', 35000, '26L', 'TOU2N', 'PTV26L');
    plan.activeLeg = 1;
    expect(activeCourseTrue(plan)).toBeGreaterThan(300);
    expect(activeCourseTrue(plan)).toBeLessThan(345);

    const sidFix = plan.legs[1];
    expect(sequenceActiveLeg(plan, sidFix.lat, sidFix.lon)).toBe(true);
    expect(activeWaypoint(plan)?.ident).toBe('TOU');

    const starIndex = plan.legs.findIndex((l) => l.ident === 'IF26L');
    plan.activeLeg = starIndex;
    // PTV → IF26L arrives from the south-west, then the IF26L → F26L leg follows the axis.
    expect(activeCourseTrue(plan)).toBeGreaterThan(20);
    expect(activeCourseTrue(plan)).toBeLessThan(50);
    expect(sequenceActiveLeg(plan, plan.legs[starIndex].lat, plan.legs[starIndex].lon)).toBe(true);
    expect(activeWaypoint(plan)?.ident).toBe('F26L');
    expect(activeCourseTrue(plan)).toBeGreaterThan(250);
    expect(activeCourseTrue(plan)).toBeLessThan(280);
  });

  it('selects and clears SID/STAR from MCDU commands', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'mcdu', action: 'setSid', ident: 'TOU2N' });
    let s = getSimulationState();
    expect(s.flightPlan.sid).toBe('TOU2N');
    expect(activeWaypoint(s.flightPlan)?.ident).toBe('LF32A');

    applySimCommand({ type: 'mcdu', action: 'setStar', ident: 'PTV26L' });
    s = getSimulationState();
    expect(s.flightPlan.star).toBe('PTV26L');
    expect(s.flightPlan.legs.map((l) => l.ident)).toContain('IF26L');
    expect(activeWaypoint(s.flightPlan)?.ident).toBe('LF32A');

    applySimCommand({ type: 'mcdu', action: 'setSid', ident: '' });
    applySimCommand({ type: 'mcdu', action: 'setStar', ident: '' });
    s = getSimulationState();
    expect(s.flightPlan.sid).toBeNull();
    expect(s.flightPlan.star).toBeNull();
    expect(s.mcduMessage).toContain('STAR CLEARED');
  });
});
