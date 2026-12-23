import { describe, expect, it } from 'vitest';
import { createScenario } from '../src/sim/scenarios';
import { computeFma } from '../src/autoflight/fma';
import { managedSpeed, targetSpeed, iasFromMach, fSpeedKt, sSpeedKt } from '../src/fmgc/performance';
import { stepVerticalGuidance } from '../src/autoflight/verticalModes';
import { updateAdirs } from '../src/sim/adirs';
import { groundInfoAt } from '../src/sim/terrain';
import { DEFAULT_WEATHER } from '../src/sim/weather';
import { bearingTrue, destinationPoint } from '../src/core/geo';
import { stepEngines } from '../src/sim/engines';
import { stepFlightModel } from '../src/sim/flightModel';
import { setFuelTotal } from '../src/systems/fuel';
import {
  applySimCommand,
  getSimulationState,
  getSimulationWeather,
  resetSimulation,
  runSimulation,
  setSimulationWeather,
} from '../src/sim/simulation';

describe('v1 → v2 fixes', () => {
  it('interprets the selected Mach as a Mach, not as 3 kt', () => {
    const s = createScenario('cruise');
    s.fcu.spdManaged = false;
    s.fcu.spdIsMach = true;
    s.fcu.spd = 0.78;
    const t = targetSpeed(s, managedSpeed(s, 'CRUISE', 200));
    expect(t.isMach).toBe(true);
    expect(t.iasKt).toBeGreaterThan(200);
    expect(t.iasKt).toBeCloseTo(iasFromMach(0.78, s.altFt), 0);
  });

  it('orders the F and S speeds correctly', () => {
    const s = createScenario('cruise');
    expect(fSpeedKt(s)).toBeLessThan(sSpeedKt(s));
  });

  it('does not show CAT 3 in cruise, only on a valid approach', () => {
    const cruise = createScenario('cruise');
    expect(computeFma(cruise).capability).toBe('---');
    const ils = createScenario('ils');
    ils.radio.locValid = true;
    ils.radio.gsValid = true;
    expect(computeFma(ils).capability).toBe('CAT 3 SINGLE');
    ils.ap2 = true;
    ils.apStatus = 'AP1+2';
    expect(computeFma(ils).capability).toBe('CAT 3 DUAL');
    ils.athr = false;
    expect(computeFma(ils).capability).toBe('CAT 1');
  });

  it('decouples QNH from weather and makes the AP follow baro altitude', () => {
    resetSimulation('takeoff');
    setSimulationWeather({ ...DEFAULT_WEATHER, qnhHpa: 1000 });
    applySimCommand({ type: 'mcdu', action: 'setQnh', value: 1013 });
    expect(getSimulationWeather().qnhHpa).toBe(1000);
    expect(getSimulationState().qnhHpa).toBe(1013);

    const s = createScenario('cruise');
    s.altFt = 35000;
    s.baroAltFt = 34000;
    s.fcu.alt = 35000;
    s.vertMode = 'ALT';
    s.vsFpm = 0;
    const r = stepVerticalGuidance(s, 250);
    expect(r.mode).toBe('ALT_CPT');
    expect(r.vsCmdFpm).toBeGreaterThan(0);
  });

  it('smooths terrain around LFPG without abrupt jumps', () => {
    const ils = { lat: 48.9949, lon: 2.60243, course: 265.1 };
    const elevations = [10, 6, 4, 2, 0.4, 0].map((d) => {
      const p = destinationPoint(ils.lat, ils.lon, ils.course + 180, d);
      return groundInfoAt(p.lat, p.lon).elevationFt;
    });
    for (let i = 1; i < elevations.length; i += 1) {
      expect(Math.abs(elevations[i] - elevations[i - 1])).toBeLessThan(150);
    }
    expect(elevations[elevations.length - 1]).toBeGreaterThan(280);
  });

  it('takes wind into account on the ground', () => {
    const still = createScenario('takeoff');
    still.tasKt = 80;
    still.iasKt = 80;
    still.windKt = 0;
    stepFlightModel(still, 1 / 60, { vsFpm: 0, bankDeg: 0, pitchInput: 0, rollInput: 0 });
    const cross = createScenario('takeoff');
    cross.tasKt = 80;
    cross.iasKt = 80;
    cross.windDirDeg = 90;
    cross.windKt = 20;
    stepFlightModel(cross, 1 / 60, { vsFpm: 0, bankDeg: 0, pitchInput: 0, rollInput: 0 });
    // The tyres hold the crosswind: the track stays on the heading, a headwind slows the aircraft.
    expect(cross.trackTrueDeg).toBeCloseTo(cross.hdgTrueDeg, 3);
    const head = createScenario('takeoff');
    head.tasKt = 80;
    head.windDirDeg = head.hdgTrueDeg;
    head.windKt = 20;
    stepFlightModel(head, 1 / 60, { vsFpm: 0, bankDeg: 0, pitchInput: 0, rollInput: 0 });
    expect(still.gsKt - head.gsKt).toBeCloseTo(20, 0);
    expect(still.trackTrueDeg).toBeCloseTo(still.hdgTrueDeg, 3);
  });

  it('handles two independent engines, fuel burn and fuel starvation', () => {
    const s = createScenario('takeoff');
    s.engines = [
      { ...s.engines[0], n1: 20, running: true },
      { ...s.engines[1], n1: 20, running: true },
    ];
    setFuelTotal(s, 100);
    for (let i = 0; i < 120; i += 1) stepEngines(s, 1 / 60, 75, 55);
    expect(s.engines[0].n1).toBeGreaterThan(s.engines[1].n1);
    expect(s.engines[0].thrustN).toBeGreaterThan(s.engines[1].thrustN);
    expect(s.fuelKg).toBeLessThan(100);
    expect(s.grossWeightKg).toBeCloseTo(s.zeroFuelKg + s.fuelKg, 2);
    setFuelTotal(s, 0);
    stepEngines(s, 1 / 60, 80);
    expect(s.engines[0].running).toBe(false);
    expect(s.engines[1].running).toBe(false);
    expect(s.engines[0].thrustN).toBe(0);
    expect(s.grossWeightKg).toBeCloseTo(s.zeroFuelKg, 2);
  });

  it('simulates much faster than real time without a browser', () => {
    resetSimulation('takeoff');
    const t0 = performance.now();
    runSimulation(257);
    const elapsed = performance.now() - t0;
    console.log(`257 s simulated in ${elapsed.toFixed(1)} ms (factor ${(257000 / elapsed).toFixed(0)}×)`);
    expect(elapsed).toBeLessThan(2500);
  });
});
