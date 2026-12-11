import { describe, expect, it } from 'vitest';
import { createScenario } from '../src/sim/scenarios';
import {
  iasFromMach,
  managedSpeed,
  targetSpeed,
  todDistanceNm,
  vappKt,
  vlsKt,
  vs1gKt,
} from '../src/fmgc/performance';
import { createFlightPlan } from '../src/fmgc/flightPlan';

describe('A320 performance', () => {
  it('computes plausible stall and VLS speeds', () => {
    const s = createScenario('ils');
    const vs = vs1gKt(64000, 4, 0);
    expect(vs).toBeGreaterThan(100);
    expect(vs).toBeLessThan(140);
    expect(vlsKt(s)).toBeGreaterThan(120);
    expect(vappKt(s)).toBeGreaterThanOrEqual(140);
  });

  it('gives a managed cruise speed at Mach .78', () => {
    const s = createScenario('cruise');
    const target = managedSpeed(s, 'CRUISE', 200);
    expect(target.isMach).toBe(true);
    expect(target.mach).toBeCloseTo(0.78, 2);
    expect(target.iasKt).toBeCloseTo(iasFromMach(0.78, 35000), 1);
  });

  it('honors the FCU selected speed', () => {
    const s = createScenario('cruise');
    s.fcu.spdManaged = false;
    s.fcu.spdIsMach = false;
    s.fcu.spd = 280;
    const target = targetSpeed(s, managedSpeed(s, 'CRUISE', 200));
    expect(target.iasKt).toBe(280);
    expect(target.isMach).toBe(false);
  });

  it('does not request VAPP until the configuration is extended', () => {
    const s = createScenario('cruise');
    s.phase = 'APPROACH';
    s.altFt = 6000;
    s.flaps = 0;
    s.gearDown = false;
    const clean = managedSpeed(s, 'APPROACH', 15);
    expect(clean.iasKt).toBeGreaterThanOrEqual(200);
    s.flaps = 3;
    s.gearDown = true;
    const landing = managedSpeed(s, 'APPROACH', 15);
    expect(landing.iasKt).toBeLessThan(clean.iasKt);
  });

  it('computes a T/D close to 110 NM from FL350', () => {
    const d = todDistanceNm(35000, 3000);
    expect(d).toBeGreaterThan(100);
    expect(d).toBeLessThan(125);
  });

  it('builds an LFBO-LFPG flight plan with the demo VORs', () => {
    const plan = createFlightPlan('LFBO', 'LFPG', 35000, '26L');
    expect(plan.legs[0].ident).toBe('LFBO');
    expect(plan.legs.some((l) => l.ident === 'TOU')).toBe(true);
    expect(plan.legs[plan.legs.length - 1].ident).toBe('LFPG');
  });
});
