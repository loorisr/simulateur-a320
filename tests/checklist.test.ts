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

describe('check-list vol complet', () => {
  it('propose un scénario vol complet et une check-list de 43 items', () => {
    expect(SCENARIOS.some((s) => s.id === 'full')).toBe(true);
    expect(CHECKLIST_GROUPS.reduce((n, g) => n + g.items.length, 0)).toBe(43);
  });

  it('démarre à 0 item puis valide les étapes de mise sous tension', () => {
    resetSimulation('full');
    // Portes fermées est déjà vrai à froid.
    expect(countDone()).toBe(1);
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'bat2' });
    applySimCommand({ type: 'system', control: 'extPwr' });
    runSimulation(0.4);
    const s = getSimulationState();
    expect(s.systems.electrical.acBusPowered).toBe(true);
    expect(countDone()).toBeGreaterThanOrEqual(5);
  });

  it('ne valide pas l’arrêt avant le toucher', () => {
    resetSimulation('full');
    const s = getSimulationState();
    const shutdown = CHECKLIST_GROUPS.find((g) => g.title.startsWith('ARRÊT'))!;
    expect(shutdown.items.every((i) => !checklistItemDone(i, s, {}))).toBe(true);
  });
});
