import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
} from '../src/sim/simulation';
import { allDoorsClosed } from '../src/systems/doors';

function toggle(control: 'door1L' | 'door1R' | 'door2L' | 'door2R' | 'cargoFwd' | 'cargoAft') {
  applySimCommand({ type: 'system', control });
}

describe('doors and cargo', () => {
  it('starts with doors closed and opens/closes them on the ground', () => {
    resetSimulation('takeoff');
    expect(allDoorsClosed(getSimulationState().systems.doors)).toBe(true);

    toggle('door1L');
    expect(getSimulationState().systems.doors.door1L).toBe(true);
    expect(getSimulationState().mcduMessage).toContain('DOOR 1L OPEN');

    toggle('door1L');
    expect(getSimulationState().systems.doors.door1L).toBe(false);
    expect(getSimulationState().mcduMessage).toContain('DOOR 1L CLOSED');
  });

  it('handles passenger and cargo doors and in-flight locking', () => {
    resetSimulation('takeoff');
    for (const door of ['door2L', 'cargoFwd', 'cargoAft'] as const) {
      toggle(door);
    }
    const s = getSimulationState();
    expect(s.systems.doors.door2L).toBe(true);
    expect(s.systems.doors.cargoFwd).toBe(true);
    expect(s.systems.doors.cargoAft).toBe(true);

    resetSimulation('cruise');
    toggle('door1L');
    expect(getSimulationState().systems.doors.door1L).toBe(false);
    expect(getSimulationState().mcduMessage).toContain('LOCKED IN FLIGHT');
  });

  it('refuses a door when the cabin is pressurized', () => {
    resetSimulation('takeoff');
    getSimulationState().systems.press.deltaPsi = 3;
    toggle('door2R');
    expect(getSimulationState().systems.doors.door2R).toBe(false);
    expect(getSimulationState().mcduMessage).toContain('CABIN PRESSURIZED');
  });

  it('triggers DOOR OPEN when a door is open with engines running', () => {
    resetSimulation('takeoff');
    toggle('cargoFwd');
    const s = getSimulationState();
    expect(s.systems.warnings.items.some((i) => i.text === 'DOOR OPEN')).toBe(true);
    expect(s.systems.warnings.masterCaution).toBe(true);
  });
});
