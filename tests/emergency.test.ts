import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';

describe('feu APU', () => {
  it('déclenche APU FIRE puis la poignée coupe l’APU', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'extPwr' });
    applySimCommand({ type: 'system', control: 'apuMaster' });
    applySimCommand({ type: 'system', control: 'apuStart' });
    runSimulation(51);
    expect(getSimulationState().systems.apu.available).toBe(true);

    applySimCommand({ type: 'system', control: 'apuFire' });
    runSimulation(0.5);
    let s = getSimulationState();
    expect(s.systems.failures.apuFire).toBe(true);
    expect(s.systems.warnings.items.some((i) => i.text === 'APU FIRE')).toBe(true);
    expect(s.systems.warnings.masterWarning).toBe(true);

    applySimCommand({ type: 'system', control: 'apuFireHandle' });
    runSimulation(0.5);
    s = getSimulationState();
    expect(s.systems.failures.apuFire).toBe(false);
    expect(s.systems.apu.available).toBe(false);
    expect(s.systems.apu.masterOn).toBe(false);
    expect(s.systems.warnings.items.some((i) => i.text === 'APU FIRE')).toBe(false);
    expect(s.mcduMessage).toContain('EXTINCTEUR DÉCHARGÉ');
  });
});

describe('glissières et évacuation', () => {
  it('arme une glissière et la déploie à l’ouverture de la porte', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'system', control: 'slide1L' });
    expect(getSimulationState().systems.emergency.slidesArmed[0]).toBe(true);

    applySimCommand({ type: 'system', control: 'door1L' });
    const s = getSimulationState();
    expect(s.systems.doors.door1L).toBe(true);
    expect(s.systems.emergency.slidesArmed[0]).toBe(false);
    expect(s.systems.emergency.slidesDeployed[0]).toBe(true);
    expect(s.mcduMessage).toContain('GLISSIÈRE DÉPLOYÉE');
  });

  it('refuse d’armer une glissière si la porte est ouverte ou en vol', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'system', control: 'door1R' });
    applySimCommand({ type: 'system', control: 'slide1R' });
    expect(getSimulationState().systems.emergency.slidesArmed[1]).toBe(false);
    expect(getSimulationState().mcduMessage).toContain('FERMER LA PORTE');

    resetSimulation('cruise');
    applySimCommand({ type: 'system', control: 'slide2L' });
    expect(getSimulationState().systems.emergency.slidesArmed[2]).toBe(false);
    expect(getSimulationState().mcduMessage).toContain('AU SOL UNIQUEMENT');
  });

  it('commande l’évacuation et ouvre les portes dont la glissière est armée', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'system', control: 'slide1L' });
    applySimCommand({ type: 'system', control: 'slide2R' });
    applySimCommand({ type: 'system', control: 'evac' });
    let s = getSimulationState();
    expect(s.systems.emergency.evacuationActive).toBe(true);
    expect(s.systems.doors.door1L).toBe(true);
    expect(s.systems.doors.door2R).toBe(true);
    expect(s.systems.doors.door1R).toBe(false);
    expect(s.systems.emergency.slidesDeployed[0]).toBe(true);
    expect(s.systems.emergency.slidesDeployed[3]).toBe(true);
    expect(s.mcduMessage).toContain('ÉVACUATION');

    applySimCommand({ type: 'system', control: 'evac' });
    s = getSimulationState();
    expect(s.systems.emergency.evacuationActive).toBe(false);
    expect(s.mcduMessage).toContain('ANNULÉE');
  });
});
