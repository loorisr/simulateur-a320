import { describe, expect, it } from 'vitest';
import { createScenario } from '../src/sim/scenarios';
import { stepVerticalGuidance } from '../src/autoflight/verticalModes';
import { stepLateralGuidance } from '../src/autoflight/lateralModes';

describe('modes verticaux', () => {
  it('capture l’altitude sélectionnée par le bas', () => {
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

  it('capture une altitude en V/S à l’approche de la cible', () => {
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

  it('engage G/S quand l’ILS est valide et proche', () => {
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

  it('n’engage pas le G/S avant l’axe localizer', () => {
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

  it('ne descend pas en ALT quand l’avion est à la cible', () => {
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

describe('modes latéraux', () => {
  it('incline à droite pour rejoindre un cap à droite', () => {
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

  it('capture le LOC quand l’axe est proche', () => {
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

  it('suit l’axe au centre sans inclinaison parasite', () => {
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
