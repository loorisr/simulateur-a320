import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
} from '../src/sim/simulation';
import { evacuationDoors, evacuationSummary } from '../src/ui/evacuation/evacuationVisuals';

describe('vue d’évacuation animée', () => {
  it('présente les quatre portes avec leur côté et leur position', () => {
    resetSimulation('takeoff');
    const doors = evacuationDoors(getSimulationState());
    expect(doors.map((d) => d.label)).toEqual(['1L', '1R', '2L', '2R']);
    expect(doors.map((d) => d.side)).toEqual(['L', 'R', 'L', 'R']);
    expect(doors.map((d) => d.y)).toEqual([138, 138, 308, 308]);
    expect(doors.every((d) => !d.open && !d.armed && !d.deployed)).toBe(true);
  });

  it('reflète l’armement et le déploiement d’une glissière', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'system', control: 'slide1L' });
    let summary = evacuationSummary(getSimulationState());
    expect(summary.armed).toBe(1);
    expect(summary.deployed).toBe(0);

    applySimCommand({ type: 'system', control: 'door1L' });
    summary = evacuationSummary(getSimulationState());
    expect(summary.armed).toBe(0);
    expect(summary.deployed).toBe(1);
    expect(summary.open).toBe(1);
    expect(summary.doors[0].deployed).toBe(true);
  });

  it('reflète deux toboggans déployés par EVAC', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'system', control: 'slide1L' });
    applySimCommand({ type: 'system', control: 'slide2R' });
    applySimCommand({ type: 'system', control: 'evac' });
    const summary = evacuationSummary(getSimulationState());
    expect(summary.active).toBe(true);
    expect(summary.open).toBe(2);
    expect(summary.deployed).toBe(2);
    expect(summary.doors[0].deployed).toBe(true);
    expect(summary.doors[3].deployed).toBe(true);
  });
});
