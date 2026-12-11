import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../src/core/bus';
import { CHECKLIST_GROUPS, checklistItemDone } from '../src/ui/checklist';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';

function countDone(): number {
  const s = getSimulationState();
  let done = 0;
  for (const group of CHECKLIST_GROUPS) {
    for (const item of group.items) {
      if (checklistItemDone(item, s, {})) done += 1;
    }
  }
  return done;
}

describe('full flight checklist', () => {
  it('offers a full flight scenario and a 43-item checklist', () => {
    expect(SCENARIOS.some((s) => s.id === 'full')).toBe(true);
    expect(CHECKLIST_GROUPS.reduce((n, g) => n + g.items.length, 0)).toBe(43);
  });

  it('starts with the doors-closed item then validates the power-up steps', () => {
    resetSimulation('full');
    // Doors closed is already true when cold.
    expect(countDone()).toBe(1);
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'bat2' });
    applySimCommand({ type: 'system', control: 'extPwr' });
    runSimulation(0.4);
    const s = getSimulationState();
    expect(s.systems.electrical.acBusPowered).toBe(true);
    expect(countDone()).toBeGreaterThanOrEqual(5);
  });

  it('does not validate shutdown before touchdown', () => {
    resetSimulation('full');
    const s = getSimulationState();
    const shutdown = CHECKLIST_GROUPS.find((g) => g.title.startsWith('STOP'))!;
    expect(shutdown.items.every((i) => !checklistItemDone(i, s, {}))).toBe(true);
  });
});
