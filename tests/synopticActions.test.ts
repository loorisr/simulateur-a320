import { describe, expect, it } from 'vitest';
import { synopticAction } from '../src/ui/ecam/synopticActions';
import { getSimulationState, resetSimulation } from '../src/sim/simulation';

describe('ECAM synoptic actions', () => {
  it('maps electrical, fuel, hydraulic and door commands', () => {
    resetSimulation('takeoff');
    const s = getSimulationState();
    expect(synopticAction('bat1', s)).toEqual({
      kind: 'command',
      command: { type: 'system', control: 'bat1' },
    });
    expect(synopticAction('fuelLeft', s)).toEqual({
      kind: 'command',
      command: { type: 'system', control: 'fuelLeft' },
    });
    expect(synopticAction('ptu', s)).toEqual({
      kind: 'command',
      command: { type: 'system', control: 'ptu' },
    });
    expect(synopticAction('door2R', s)).toEqual({
      kind: 'command',
      command: { type: 'system', control: 'door2R' },
    });
    expect(synopticAction('slide1L', s)).toEqual({
      kind: 'command',
      command: { type: 'system', control: 'slide1L' },
    });
  });

  it('cycles autobrake and configuration commands', () => {
    resetSimulation('takeoff');
    const s = getSimulationState();
    s.autobrake = 'OFF';
    expect(synopticAction('autobrake', s)).toEqual({
      kind: 'command',
      command: { type: 'config', action: 'autobrake', autobrake: 'LO' },
    });
    s.autobrake = 'LO';
    expect(synopticAction('autobrake', s)).toEqual({
      kind: 'command',
      command: { type: 'config', action: 'autobrake', autobrake: 'MED' },
    });
    s.autobrake = 'MAX';
    expect(synopticAction('autobrake', s)).toEqual({
      kind: 'command',
      command: { type: 'config', action: 'autobrake', autobrake: 'OFF' },
    });
    expect(synopticAction('gear', s)).toEqual({
      kind: 'command',
      command: { type: 'config', action: 'gear' },
    });
    expect(synopticAction('flapsDown', s)).toEqual({
      kind: 'command',
      command: { type: 'config', action: 'flapsDown' },
    });
    expect(synopticAction('parkingBrake', s)).toEqual({
      kind: 'command',
      command: { type: 'config', action: 'parkingBrake' },
    });
  });

  it('navigates to pages from STATUS', () => {
    resetSimulation('takeoff');
    const s = getSimulationState();
    for (const page of ['ENG', 'BLEED', 'PRESS', 'ELEC', 'HYD', 'FUEL', 'APU', 'COND', 'DOOR', 'WHEEL', 'FCTL', 'CRUISE', 'STATUS'] as const) {
      expect(synopticAction(`page:${page}`, s)).toEqual({ kind: 'page', page });
    }
  });

  it('ignores non-interactive areas', () => {
    resetSimulation('takeoff');
    expect(synopticAction('inconnu', getSimulationState())).toBeNull();
  });
});
