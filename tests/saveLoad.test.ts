import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';
import {
  createSnapshot,
  describeProgress,
  parseSnapshot,
  serializeSnapshot,
  snapshotFileName,
} from '../src/ui/progressSave';

describe('progress save / load (file)', () => {
  it('builds a versioned snapshot with scenario metadata', () => {
    resetSimulation('cruise');
    runSimulation(2);
    const snapshot = createSnapshot(getSimulationState());
    expect(snapshot.version).toBe(1);
    expect(snapshot.scenarioId).toBe('cruise');
    expect(snapshotFileName(snapshot)).toMatch(/^a320-progress-cruise-.*\.json$/);
    expect(describeProgress(snapshot)).toContain('cruise');
  });

  it('round-trips through JSON serialization', () => {
    resetSimulation('cruise');
    runSimulation(2);
    const before = getSimulationState();
    const snapshot = createSnapshot(before);
    const restored = parseSnapshot(serializeSnapshot(snapshot));
    expect(restored.scenarioId).toBe('cruise');
    expect(restored.state.altFt).toBeCloseTo(before.altFt, 5);
    expect(restored.state.flightPlan.destination).toBe(
      snapshot.state.flightPlan.destination,
    );
  });

  it('releases a held trim wheel when a snapshot is loaded', () => {
    resetSimulation('takeoff');
    const snapshot = createSnapshot(getSimulationState());
    applySimCommand({ type: 'trim', direction: 1 });
    applySimCommand({ type: 'sim', action: 'loadState', state: snapshot.state, weather: snapshot.weather });
    const ths = getSimulationState().thsDeg;
    runSimulation(3);
    expect(getSimulationState().thsDeg).toBeCloseTo(ths, 3);
  });

  it('rejects invalid progress files', () => {
    expect(() => parseSnapshot('not json')).toThrow();
    expect(() => parseSnapshot('{"version":2}')).toThrow();
    expect(() => parseSnapshot('{"version":1}')).toThrow();
  });

  it('restores a snapshot through the loadState command', () => {
    resetSimulation('cruise');
    runSimulation(2);
    const savedAlt = getSimulationState().altFt;
    const snapshot = createSnapshot(getSimulationState());
    const fileText = serializeSnapshot(snapshot);

    // Diverge: switch scenario.
    resetSimulation('takeoff');
    expect(getSimulationState().scenarioId).toBe('takeoff');

    const loaded = parseSnapshot(fileText);
    applySimCommand({
      type: 'sim',
      action: 'loadState',
      state: loaded.state,
      weather: loaded.weather,
    });
    const restored = getSimulationState();
    expect(restored.scenarioId).toBe('cruise');
    expect(restored.altFt).toBeCloseTo(savedAlt, 0);
    expect(restored.flightPlan.destination).toBe(
      snapshot.state.flightPlan.destination,
    );
  });
});
