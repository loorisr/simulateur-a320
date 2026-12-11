import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';
import { engineStartReadiness } from '../src/sim/engines';

describe('redémarrage moteur en vol', () => {
  it('autorise le ventmillage au-dessus de 220 kt', () => {
    resetSimulation('cruise');
    const s = getSimulationState();
    s.systems.engineMode = 'START';
    s.engines[0].masterOn = true;
    s.engines[0].running = false;

    expect(engineStartReadiness(s, 0)).toBe('READY_WINDMILL');

    s.systems.engineMode = 'NORM';
    expect(engineStartReadiness(s, 0)).toBe('NO_MODE');

    s.systems.engineMode = 'START';
    s.iasKt = 180;
    expect(engineStartReadiness(s, 0)).toBe('NO_BLEED');

    s.systems.apu.available = true;
    s.systems.apu.bleedOn = true;
    expect(engineStartReadiness(s, 0)).toBe('READY_APU');

    s.systems.apu.available = false;
    s.systems.apu.bleedOn = false;
    s.systems.fuel.pumpLeft = false;
    s.systems.fuel.pumpCenter = false;
    s.systems.fuel.xFeed = false;
    expect(engineStartReadiness(s, 0)).toBe('NO_FEED');

    s.systems.fuel.pumpLeft = true;
    s.fuelKg = 0;
    expect(engineStartReadiness(s, 0)).toBe('NO_FUEL');
  });

  it('relight le moteur 1 en ventmillage avec le moteur 2 en marche', () => {
    resetSimulation('cruise');
    runSimulation(1);
    applySimCommand({ type: 'system', control: 'engMode' });
    applySimCommand({ type: 'system', control: 'engMaster1' });
    runSimulation(5);
    expect(getSimulationState().engines[0].running).toBe(false);
    expect(getSimulationState().mcduMessage).toContain('MOTEUR 1 — COUPÉ');

    applySimCommand({ type: 'system', control: 'engMaster1' });
    expect(getSimulationState().mcduMessage).toContain('VENTMILLAGE');

    runSimulation(35);
    const s = getSimulationState();
    expect(s.engines[0].running).toBe(true);
    expect(s.engines[0].n2).toBeGreaterThan(50);
    expect(s.engines[0].startValveOpen).toBe(false);
    expect(s.engines[1].running).toBe(true);
    expect(s.mcduMessage).toContain('VENTMILLAGE RÉUSSI');
  });

  it('signale ENG MODE START si le mode est resté sur NORM', () => {
    resetSimulation('cruise');
    applySimCommand({ type: 'system', control: 'engMaster1' });
    runSimulation(1);
    applySimCommand({ type: 'system', control: 'engMaster1' });
    expect(getSimulationState().mcduMessage).toContain('ENG MODE START');
  });
});
