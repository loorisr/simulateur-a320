import { describe, expect, it } from 'vitest';
import { createScenario } from '../src/sim/scenarios';
import { stepVerticalGuidance } from '../src/autoflight/verticalModes';
import { stepLateralGuidance } from '../src/autoflight/lateralModes';

describe('vertical modes', () => {
  it('captures the selected altitude from below', () => {
    const s = createScenario('cruise');
    s.vertMode = 'ALT';
    s.fcu.alt = 35000;
    s.altFt = 34850;
    s.baroAltFt = 34850;
    s.vsFpm = 0;
    const r = stepVerticalGuidance(s, 250);
    expect(r.mode).toBe('ALT_CPT');
    expect(r.vsCmdFpm).toBeGreaterThan(0);
  });

  it('captures an altitude in V/S when approaching the target', () => {
    const s = createScenario('cruise');
    s.vertMode = 'VS';
    s.vsFpm = -700;
    s.fcu.vs = -700;
    s.fcu.alt = 3000;
    s.altFt = 3120;
    s.baroAltFt = 3120;
    const r = stepVerticalGuidance(s, 250);
    expect(r.mode).toBe('ALT_CPT');
  });

  it('engages G/S when the ILS is valid and close', () => {
    const s = createScenario('ils');
    s.vertMode = 'ALT';
    s.vertArmed = 'GS';
    s.latMode = 'LOC';
    s.radio.locValid = true;
    s.radio.locDots = 0.1;
    s.radio.gsValid = true;
    s.radio.gsDots = 0.2;
    const r = stepVerticalGuidance(s, 145);
    expect(r.mode).toBe('GS');
    expect(r.armed).toBeNull();
    expect(r.vsCmdFpm).toBeLessThan(0);
  });

  it('does not engage G/S before the localizer axis', () => {
    const s = createScenario('ils');
    s.vertMode = 'ALT';
    s.vertArmed = 'GS';
    s.latMode = 'NAV';
    s.radio.locValid = false;
    s.radio.locDots = 0;
    s.radio.gsValid = true;
    s.radio.gsDots = 0.2;
    const r = stepVerticalGuidance(s, 145);
    expect(r.mode).not.toBe('GS');
    expect(r.armed).toBe('GS');
  });

  it('does not descend in ALT when the aircraft is at the target', () => {
    const s = createScenario('cruise');
    s.vertMode = 'ALT';
    s.fcu.alt = 35000;
    s.altFt = 35000;
    s.vsFpm = 0;
    const r = stepVerticalGuidance(s, 250);
    expect(r.mode).toBe('ALT');
    expect(Math.abs(r.vsCmdFpm)).toBeLessThan(50);
  });
});

describe('lateral modes', () => {
  it('banks right to join a heading to the right', () => {
    const s = createScenario('cruise');
    s.latMode = 'HDG';
    s.latArmed = null;
    s.hdgTrueDeg = 0;
    s.fcu.hdg = 30;
    s.magVarDeg = 0;
    s.bankDeg = 0;
    const r = stepLateralGuidance(s);
    expect(r.bankCmdDeg).toBeGreaterThan(5);
  });

  it('captures LOC when the axis is close', () => {
    const s = createScenario('ils');
    s.latMode = 'HDG';
    s.latArmed = 'LOC';
    s.radio.locValid = true;
    s.radio.locDots = 0.5;
    s.radio.ilsCourseTrue = 265;
    s.trackTrueDeg = 265;
    const r = stepLateralGuidance(s);
    expect(r.mode).toBe('LOC');
    expect(r.armed).toBeNull();
    expect(r.bankCmdDeg).toBeGreaterThan(0);
  });

  it('tracks the centered axis without spurious bank', () => {
    const s = createScenario('ils');
    s.latMode = 'LOC';
    s.latArmed = null;
    s.radio.locValid = true;
    s.radio.locDots = 0;
    s.radio.ilsCourseTrue = 265;
    s.trackTrueDeg = 265;
    const r = stepLateralGuidance(s);
    expect(Math.abs(r.bankCmdDeg)).toBeLessThan(0.5);
  });
});
