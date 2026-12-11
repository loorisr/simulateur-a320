import { describe, expect, it } from 'vitest';
import {
  iasToTas,
  isaAtAltitude,
  machFromTas,
  pressureAltitudeFt,
  tasToIas,
} from '../src/sim/atmosphere';

describe('ISA atmosphere', () => {
  it('gives the correct conditions at sea level', () => {
    const a = isaAtAltitude(0);
    expect(a.temperatureK).toBeCloseTo(288.15, 2);
    expect(a.pressurePa).toBeCloseTo(101325, 0);
    expect(a.density).toBeCloseTo(1.225, 2);
  });

  it('cools and depressurizes with altitude', () => {
    const a = isaAtAltitude(35000);
    expect(a.temperatureK).toBeCloseTo(218.8, 0);
    expect(a.pressurePa).toBeGreaterThan(22000);
    expect(a.pressurePa).toBeLessThan(24000);
    expect(a.densityRatio).toBeLessThan(0.4);
  });

  it('converts IAS/TAS consistently', () => {
    const tas = iasToTas(250, 30000);
    expect(tas).toBeGreaterThan(400);
    expect(tasToIas(tas, 30000)).toBeCloseTo(250, 3);
  });

  it('computes a consistent Mach', () => {
    const tas = iasToTas(250, 35000);
    const mach = machFromTas(tas, 35000);
    expect(mach).toBeCloseTo(0.78, 1);
  });

  it('recovers the standard pressure altitude', () => {
    expect(pressureAltitudeFt(101325)).toBeCloseTo(0, 0);
    const alt = pressureAltitudeFt(isaAtAltitude(20000).pressurePa);
    expect(alt).toBeCloseTo(20000, -1);
  });
});
