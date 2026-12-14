import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';
import { parseConstraintInput } from '../src/ui/MCDU';
import { targetSpeed } from '../src/fmgc/performance';
import { distanceNm } from '../src/core/geo';

describe('MCDU constraint entry', () => {
  it('parses FL, feet, speed and combined entries', () => {
    expect(parseConstraintInput('FL180')).toEqual({ altFt: 18000 });
    expect(parseConstraintInput('6000')).toEqual({ altFt: 6000 });
    expect(parseConstraintInput('220')).toEqual({ spdKt: 220 });
    expect(parseConstraintInput('S220')).toEqual({ spdKt: 220 });
    expect(parseConstraintInput('220KT')).toEqual({ spdKt: 220 });
    expect(parseConstraintInput('FL180/220')).toEqual({ altFt: 18000, spdKt: 220 });
    expect(parseConstraintInput('6000/220')).toEqual({ altFt: 6000, spdKt: 220 });
    expect(parseConstraintInput('A6000')).toEqual({ altFt: 6000 });
    expect(parseConstraintInput('-')).toEqual({ altFt: null, spdKt: null });
    expect(parseConstraintInput('TOU')).toBeNull();
    expect(parseConstraintInput('')).toBeNull();
  });

  it('sets and clears a waypoint constraint', () => {
    resetSimulation('cruise');
    const idx = getSimulationState().flightPlan.activeLeg;
    applySimCommand({ type: 'mcdu', action: 'setConstraint', index: idx, altFt: 18000, spdKt: 220 });
    const leg = getSimulationState().flightPlan.legs[idx];
    expect(leg.altConstraintFt).toBe(18000);
    expect(leg.speedConstraintKt).toBe(220);
    expect(getSimulationState().mcduMessage).toContain('CSTR');
    applySimCommand({ type: 'mcdu', action: 'setConstraint', index: idx, altFt: null, spdKt: null });
    const cleared = getSimulationState().flightPlan.legs[idx];
    expect(cleared.altConstraintFt).toBeNull();
    expect(cleared.speedConstraintKt).toBeNull();
  });

  it('clamps constraints and rejects bad legs', () => {
    resetSimulation('cruise');
    applySimCommand({ type: 'mcdu', action: 'setConstraint', index: 1, altFt: 99999, spdKt: 500 });
    const leg = getSimulationState().flightPlan.legs[1];
    expect(leg.altConstraintFt).toBe(45000);
    expect(leg.speedConstraintKt).toBe(350);
    applySimCommand({ type: 'mcdu', action: 'setConstraint', index: 999, altFt: 5000 });
    expect(getSimulationState().mcduMessage).toContain('NOT POSSIBLE');
  });
});

describe('managed guidance respects constraints', () => {
  it('caps managed speed at the active speed constraint when close', () => {
    resetSimulation('cruise');
    const s = getSimulationState();
    const idx = s.flightPlan.activeLeg;
    applySimCommand({ type: 'mcdu', action: 'setConstraint', index: idx, spdKt: 220 });
    const after = getSimulationState();
    after.nextWpDistNm = 5;
    const managed = { iasKt: 300, mach: 0.78, isMach: true };
    const target = targetSpeed(after, managed);
    expect(target.iasKt).toBeLessThanOrEqual(220);
  });

  it('levels managed DES at an altitude constraint above the FCU altitude', () => {
    resetSimulation('cruise');
    const s = getSimulationState();
    s.phase = 'DESCENT';
    s.fcu.alt = 3000;
    s.fcu.altManaged = true;
    s.vertMode = 'DES';
    s.altFt = 12000;
    s.baroAltFt = 12000;
    const idx = s.flightPlan.activeLeg;
    applySimCommand({ type: 'mcdu', action: 'setConstraint', index: idx, altFt: 8000 });
    const after = getSimulationState();
    after.phase = 'DESCENT';
    after.fcu.alt = 3000;
    after.fcu.altManaged = true;
    after.vertMode = 'DES';
    after.altFt = 12000;
    after.baroAltFt = 12000;
    after.nextWpDistNm = 10;
    // Step the vertical guidance directly through the simulation.
    runSimulation(5);
    const stepped = getSimulationState();
    // Still above the constraint: descending toward 8000, not diving to 3000.
    expect(stepped.altFt).toBeGreaterThan(7900);
  });
});

describe('SEC plan, HOLD, missed approach and weather', () => {
  it('copies, swaps and erases the SEC plan', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'mcdu', action: 'secCopy' });
    expect(getSimulationState().secFlightPlan).not.toBeNull();
    applySimCommand({ type: 'mcdu', action: 'secSwap' });
    expect(getSimulationState().mcduMessage).toContain('SWAPPED');
    applySimCommand({ type: 'mcdu', action: 'secErase' });
    expect(getSimulationState().secFlightPlan).toBeNull();
    expect(getSimulationState().mcduMessage).toContain('ERASED');
  });

  it('accepts the cruise altitude as a flight level or in feet', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'mcdu', action: 'setCruiseAlt', value: 350 });
    expect(getSimulationState().flightPlan.cruiseAltFt).toBe(35000);
    applySimCommand({ type: 'mcdu', action: 'setCruiseAlt', value: 33000 });
    expect(getSimulationState().flightPlan.cruiseAltFt).toBe(33000);
  });

  it('sets and clears a hold', () => {
    resetSimulation('cruise');
    const fix = getSimulationState().flightPlan.legs[3].ident;
    applySimCommand({ type: 'mcdu', action: 'hold', ident: fix });
    expect(getSimulationState().holdIdent).toBe(fix);
    expect(getSimulationState().holdActive).toBe(true);
    applySimCommand({ type: 'mcdu', action: 'holdClear' });
    expect(getSimulationState().holdActive).toBe(false);
  });

  it('flies a racetrack at the hold fix, then resumes the plan once cleared', () => {
    resetSimulation('cruise');
    const s0 = getSimulationState();
    const leg = s0.flightPlan.activeLeg;
    const fix = s0.flightPlan.legs[leg];
    applySimCommand({ type: 'mcdu', action: 'hold', ident: fix.ident });
    let maxDist = 0;
    for (let i = 0; i < 40; i += 1) {
      runSimulation(30);
      const s = getSimulationState();
      expect(s.latMode).toBe('NAV');
      expect(s.flightPlan.activeLeg).toBe(leg);
      if (s.holdCourseTrue != null) maxDist = Math.max(maxDist, distanceNm(s.lat, s.lon, fix.lat, fix.lon));
    }
    expect(getSimulationState().holdCourseTrue).not.toBeNull();
    expect(maxDist).toBeLessThan(25);
    applySimCommand({ type: 'mcdu', action: 'holdClear' });
    runSimulation(300);
    expect(getSimulationState().flightPlan.activeLeg).toBeGreaterThan(leg);
  });

  it('computes takeoff speeds from weight', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'mcdu', action: 'takeoffCalc' });
    const s = getSimulationState();
    expect(s.perf.v1).toBeGreaterThanOrEqual(115);
    expect(s.perf.vr).toBe(s.perf.v1 + 6);
    expect(s.perf.v2).toBe(s.perf.v1 + 11);
  });

  it('loads a missed approach with constraints', () => {
    resetSimulation('cruise');
    applySimCommand({ type: 'mcdu', action: 'missedApproach' });
    const plan = getSimulationState().flightPlan;
    const last = plan.legs[plan.legs.length - 1];
    expect(last.missedApproach).toBe(true);
    expect(last.altConstraintFt).toBeGreaterThan(3000);
    expect(last.speedConstraintKt).toBe(220);
  });

  it('switches weather presets with METAR/ATIS', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'mcdu', action: 'setWeatherPreset', ident: 'STORM' });
    const s = getSimulationState();
    expect(s.weatherPreset).toBe('STORM');
    expect(s.windKt).toBeGreaterThan(25);
    expect(s.metar).toContain('LFPG');
    expect(s.metar).toContain('Q0995');
    expect(s.atis).toContain('LFPG');
    expect(s.atis).toContain('26L');
    applySimCommand({ type: 'mcdu', action: 'setWeatherPreset', ident: 'CAVOK' });
    expect(getSimulationState().weatherPreset).toBe('CAVOK');
  });

  it('sets load and cost index via setPerf', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'mcdu', action: 'setPerf', field: 'pax', value: 170 });
    applySimCommand({ type: 'mcdu', action: 'setPerf', field: 'cargo', value: 3000 });
    applySimCommand({ type: 'mcdu', action: 'setPerf', field: 'costIndex', value: 60 });
    const s = getSimulationState();
    expect(s.perf.paxCount).toBe(170);
    expect(s.perf.cargoKg).toBe(3000);
    expect(s.perf.costIndex).toBe(60);
    expect(s.zeroFuelKg).toBe(Math.round(42500 + 170 * 84 + 3000));
  });
});
