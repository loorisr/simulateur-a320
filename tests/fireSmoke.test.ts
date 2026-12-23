import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';

describe('engine fire and cargo smoke', () => {
  it('runs the ENG FIRE drill: lever, master, FIRE P/B, agent 1', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'system', control: 'eng1Fire' });
    runSimulation(0.5);
    let s = getSimulationState();
    expect(s.systems.failures.engineFire[0]).toBe(true);
    expect(s.systems.warnings.items.some((i) => i.text === 'ENG 1 FIRE')).toBe(true);
    expect(s.systems.warnings.masterWarning).toBe(true);
    expect(s.engines[0].running).toBe(true);

    // The squibs are only armed by the FIRE P/B.
    applySimCommand({ type: 'system', control: 'eng1Agent1' });
    expect(getSimulationState().mcduMessage).toContain('PUSH THE FIRE P/B FIRST');
    applySimCommand({ type: 'system', control: 'eng1FireHandle' });
    runSimulation(12);
    s = getSimulationState();
    // The P/B isolates the engine but does not put the fire out.
    expect(s.systems.failures.engineFire[0]).toBe(true);
    expect(s.engines[0].running).toBe(false);
    expect(s.systems.electrical.gen1Powered).toBe(false);
    expect(s.systems.hyd.green.pumpRunning).toBe(false);
    expect(s.systems.air.bleed1Open).toBe(false);
    applySimCommand({ type: 'system', control: 'eng1Agent1' });
    applySimCommand({ type: 'system', control: 'engMaster1' });
    runSimulation(6);
    s = getSimulationState();
    expect(s.systems.failures.engineFire[0]).toBe(false);
    expect(s.systems.warnings.items.some((i) => i.text === 'ENG 1 FIRE')).toBe(false);
    expect(s.systems.warnings.masterWarning).toBe(false);
    expect(s.engines[0].masterOn).toBe(false);
    expect(s.mcduMessage).toContain('FIRE EXTINGUISHED');
  });

  it('needs the second bottle for a persistent fire', () => {
    resetSimulation('cruise');
    applySimCommand({ type: 'instructor', action: 'schedule', failure: 'ENG2_FIRE_2', trigger: 'NOW' });
    applySimCommand({ type: 'system', control: 'eng2FireHandle' });
    runSimulation(10);
    applySimCommand({ type: 'system', control: 'eng2Agent1' });
    runSimulation(20);
    let s = getSimulationState();
    expect(s.systems.failures.engineFire[1]).toBe(true);
    const lines = () => getSimulationState().systems.warnings.items.find((i) => i.text === 'ENG 2 FIRE')?.actions ?? [];
    expect(lines().some((l) => l.startsWith('IF FIRE AFTER'))).toBe(true);
    runSimulation(11);
    expect(lines().some((l) => l.startsWith('AGENT 2...'))).toBe(true);
    applySimCommand({ type: 'system', control: 'eng2Agent2' });
    runSimulation(6);
    s = getSimulationState();
    expect(s.systems.failures.engineFire[1]).toBe(false);
    expect(s.engines[0].running).toBe(true);
  });

  it('triggers CARGO FWD SMOKE then discharges halon', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'system', control: 'cargoFwdSmoke' });
    runSimulation(0.5);
    let s = getSimulationState();
    expect(s.systems.failures.cargoSmokeFwd).toBe(true);
    expect(s.systems.warnings.items.some((i) => i.text === 'CARGO FWD SMOKE')).toBe(true);
    expect(s.systems.warnings.masterWarning).toBe(true);

    applySimCommand({ type: 'system', control: 'cargoFwdDisch' });
    runSimulation(0.5);
    s = getSimulationState();
    expect(s.systems.failures.cargoDischargeFwd).toBe(true);
    expect(s.systems.failures.cargoSmokeFwd).toBe(true);
    expect(s.systems.failures.cargoSuppressTimerFwd).toBeGreaterThan(10);
    expect(s.systems.warnings.items.some((i) => i.text === 'CARGO FWD SMOKE')).toBe(true);
    expect(s.mcduMessage).toContain('HALON DISCHARGED');

    runSimulation(12);
    s = getSimulationState();
    expect(s.systems.failures.cargoSmokeFwd).toBe(false);
    expect(s.systems.failures.cargoDischargeFwd).toBe(false);
    expect(s.systems.warnings.items.some((i) => i.text === 'CARGO FWD SMOKE')).toBe(false);
    expect(s.mcduMessage).toContain('FIRE EXTINGUISHED');
  });

  it('handles both engine fires and both cargo holds independently', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'system', control: 'eng2Fire' });
    applySimCommand({ type: 'system', control: 'cargoAftSmoke' });
    runSimulation(0.5);
    let s = getSimulationState();
    expect(s.systems.warnings.items.some((i) => i.text === 'ENG 2 FIRE')).toBe(true);
    expect(s.systems.warnings.items.some((i) => i.text === 'CARGO AFT SMOKE')).toBe(true);

    applySimCommand({ type: 'system', control: 'eng2FireHandle' });
    applySimCommand({ type: 'system', control: 'eng2Agent1' });
    applySimCommand({ type: 'system', control: 'cargoAftDisch' });
    runSimulation(12.5);
    s = getSimulationState();
    expect(s.systems.failures.engineFire[1]).toBe(false);
    expect(s.systems.failures.cargoSmokeAft).toBe(false);
    expect(s.systems.failures.cargoDischargeAft).toBe(false);
    expect(s.engines[1].running).toBe(false);
  });
});
