import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';
import { engineStartReadiness } from '../src/sim/engines';

describe('in-flight engine relight', () => {
  it('allows windmilling above 220 kt', () => {
    resetSimulation('cruise');
    const s = getSimulationState();
    s.systems.engineMode = 'START';
    s.engines[0].masterOn = true;
    s.engines[0].running = false;

    expect(engineStartReadiness(s, 0)).toBe('OUT_OF_ENVELOPE'); // FL350
    s.altFt = 25000;
    expect(engineStartReadiness(s, 0)).toBe('READY_WINDMILL');

    s.systems.engineMode = 'NORM';
    expect(engineStartReadiness(s, 0)).toBe('NO_MODE');

    s.systems.engineMode = 'START';
    s.iasKt = 180;
    expect(engineStartReadiness(s, 0)).toBe('OUT_OF_ENVELOPE'); // starter: FL200 max
    s.altFt = 15000;
    expect(engineStartReadiness(s, 0)).toBe('NO_BLEED');

    s.systems.apu.available = true;
    s.systems.apu.bleedOn = true;
    expect(engineStartReadiness(s, 0)).toBe('READY_APU');

    s.systems.apu.available = false;
    s.systems.apu.bleedOn = false;
    s.systems.fuel.pumpLeft = [false, false];
    s.systems.fuel.pumpCenter = [false, false];
    s.systems.fuel.xFeed = false;
    expect(engineStartReadiness(s, 0)).toBe('NO_FEED');

    s.systems.fuel.pumpLeft = [true, true];
    s.fuelKg = 0;
    expect(engineStartReadiness(s, 0)).toBe('NO_FUEL');
  });

  it('relights engine 1 by windmilling with engine 2 running', () => {
    resetSimulation('cruise');
    // Windmill relight envelope: below FL270.
    getSimulationState().altFt = 25000;
    getSimulationState().fcu.alt = 25000;
    runSimulation(1);
    applySimCommand({ type: 'system', control: 'engMode' });
    applySimCommand({ type: 'system', control: 'engMaster1' });
    runSimulation(5);
    expect(getSimulationState().engines[0].running).toBe(false);
    expect(getSimulationState().mcduMessage).toContain('ENGINE 1 — SHUT DOWN');

    applySimCommand({ type: 'system', control: 'engMaster1' });
    expect(getSimulationState().mcduMessage).toContain('WINDMILL');

    runSimulation(35);
    const s = getSimulationState();
    expect(s.engines[0].running).toBe(true);
    expect(s.engines[0].n2).toBeGreaterThan(50);
    expect(s.engines[0].startValveOpen).toBe(false);
    expect(s.engines[1].running).toBe(true);
    expect(s.mcduMessage).toContain('WINDMILL START SUCCESSFUL');
  });

  it('reports ENG MODE START if the mode was left on NORM', () => {
    resetSimulation('cruise');
    applySimCommand({ type: 'system', control: 'engMaster1' });
    runSimulation(1);
    applySimCommand({ type: 'system', control: 'engMaster1' });
    expect(getSimulationState().mcduMessage).toContain('ENG MODE START');
  });
});
