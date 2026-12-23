import { describe, expect, it } from 'vitest';
import { applySimCommand, getSimulationState as s, resetSimulation, runSimulation } from '../src/sim/simulation';
import type { SystemControl } from '../src/systems';
import { overheadLights } from '../src/ui/overheadLights';

const lit = () =>
  Object.fromEntries(
    Object.entries(overheadLights(s()))
      .filter(([, legends]) => legends.length > 0)
      .map(([id, legends]) => [id, legends.map((l) => l.text).join(' ')]),
  );
const sys = (control: SystemControl) => applySimCommand({ type: 'system', control });

describe('dark cockpit', () => {
  it('has no light in normal cruise', () => {
    resetSimulation('cruise');
    runSimulation(3);
    expect(lit()).toEqual({});
  });

  it('lights only what is off, in use or failed', () => {
    resetSimulation('cruise');
    runSimulation(1);
    sys('fuelL1');
    sys('engAntiIce1');
    applySimCommand({ type: 'instructor', action: 'schedule', failure: 'AC_BUS1', trigger: 'NOW' });
    runSimulation(5);
    expect(lit()).toMatchObject({ fuelL1: 'OFF', fuelR1: 'FAULT', engAntiIce1: 'ON', pack1: 'FAULT', hydBlue: 'FAULT' });
    expect(lit()).not.toHaveProperty('fuelR2');
    expect(lit()).not.toHaveProperty('pack2');
  });

  it('shows only the ground power light on a cold aircraft', () => {
    resetSimulation('cold');
    runSimulation(1);
    expect(lit()).toEqual({ extPwr: 'AVAIL' });
    sys('bat1');
    sys('bat2');
    sys('extPwr');
    sys('hydGreen');
    runSimulation(1);
    // Unpressurized circuits are normal with the engines stopped.
    expect(s().systems.warnings.items.filter((i) => i.system === 'HYD')).toEqual([]);
  });

  it('arms the squibs with the FIRE P/B, then shows the discharged bottle', () => {
    resetSimulation('cruise');
    applySimCommand({ type: 'instructor', action: 'schedule', failure: 'ENG1_FIRE', trigger: 'NOW' });
    runSimulation(1);
    expect(lit()).toMatchObject({ eng1FireHandle: 'FIRE' });
    expect(lit()).not.toHaveProperty('eng1Agent1');
    sys('eng1FireHandle');
    runSimulation(12);
    sys('eng1Agent1');
    runSimulation(1);
    expect(lit()).toMatchObject({ eng1Agent1: 'SQUIB DISCH', eng1Agent2: 'SQUIB' });
  });
});
