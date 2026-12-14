import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';
import { createSnapshot } from '../src/ui/progressSave';
import { tutorAdvice } from '../src/ui/Tutor';

describe('instructor live weather', () => {
  it('changes wind, QNH, temperature and turbulence in flight', () => {
    resetSimulation('cruise');
    const isaDevBefore = getSimulationState().isaDevC;
    applySimCommand({
      type: 'instructor',
      action: 'weather',
      weather: {
        windSurface: { directionDeg: 370, speedKt: 500 },
        windCruise: { directionDeg: 90, speedKt: 120 },
        qnhHpa: 998,
        surfaceTempC: 30,
        turbulence: 0.85,
      },
    });
    runSimulation(1);
    const s = getSimulationState();
    expect(s.weather.windSurface).toEqual({ directionDeg: 10, speedKt: 150 }); // clamped
    expect(s.weather.qnhHpa).toBe(998);
    expect(s.metar).toContain('Q0998');
    expect(s.isaDevC).toBeGreaterThan(isaDevBefore);
    expect(s.turbulence).toBeGreaterThan(0.2);
    // Cruise wind now from the east at FL350-ish.
    expect(s.windKt).toBeGreaterThan(90);
    expect(createSnapshot(s).weather.qnhHpa).toBe(998);

    applySimCommand({ type: 'instructor', action: 'weather', weather: { turbulence: undefined } });
    runSimulation(1);
    expect(getSimulationState().turbulence).toBe(0); // AUTO: CAVOK preset has none
  });
});

describe('weather presets', () => {
  it('sets the outside temperature from the preset surface temperature', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'mcdu', action: 'setWeatherPreset', ident: 'WINTER' });
    runSimulation(0.1);
    const s = getSimulationState();
    // Sea-level airport: OAT matches the METAR temperature (-4 °C).
    expect(s.oatC).toBeCloseTo(-4 - s.groundElevFt * 0.0019812, 0);
  });
});

describe('pedagogical monitor', () => {
  it('points to the next procedure step', () => {
    resetSimulation('cruise');
    const { next } = tutorAdvice(getSimulationState());
    expect(next?.label).toContain('DESCENT');
  });

  it('flags deviations from a stabilized approach', () => {
    resetSimulation('cruise');
    const s = structuredClone(getSimulationState());
    expect(tutorAdvice(s).deviations).toEqual([]);
    Object.assign(s, { phase: 'APPROACH', altFt: 800, aglFt: 800, radioAltFt: 800, iasKt: 200, vsFpm: -1500, gearDown: false, flaps: 1, bankDeg: 40 });
    const d = tutorAdvice(s).deviations.join(' | ');
    expect(d).toContain('BANK');
    expect(d).toContain('GEAR NOT DOWN');
    expect(d).toContain('FLAPS');
    expect(d).toContain('FAST');
    expect(d).toContain('SINK RATE');
  });
});
