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

describe('portes et cargo', () => {
  it('démarre portes fermées et les ouvre/ferme au sol', () => {
    resetSimulation('takeoff');
    expect(allDoorsClosed(getSimulationState().systems.doors)).toBe(true);

    toggle('door1L');
    expect(getSimulationState().systems.doors.door1L).toBe(true);
    expect(getSimulationState().mcduMessage).toContain('1L OUVERTE');

    toggle('door1L');
    expect(getSimulationState().systems.doors.door1L).toBe(false);
    expect(getSimulationState().mcduMessage).toContain('1L FERMÉE');
  });

  it('gère les portes passagers, cargo et le verrouillage en vol', () => {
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
    expect(getSimulationState().mcduMessage).toContain('VERROUILLÉE EN VOL');
  });

  it('refuse une porte si la cabine est pressurisée', () => {
    resetSimulation('takeoff');
    getSimulationState().systems.press.deltaPsi = 3;
    toggle('door2R');
    expect(getSimulationState().systems.doors.door2R).toBe(false);
    expect(getSimulationState().mcduMessage).toContain('CABINE PRESSURISÉE');
  });

  it('déclenche DOOR OPEN quand une porte est ouverte moteurs en marche', () => {
    resetSimulation('takeoff');
    toggle('cargoFwd');
    const s = getSimulationState();
    expect(s.systems.warnings.items.some((i) => i.text === 'DOOR OPEN')).toBe(true);
    expect(s.systems.warnings.masterCaution).toBe(true);
  });
});
