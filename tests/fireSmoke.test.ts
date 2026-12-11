import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';

describe('feu moteur et fumée cargo', () => {
  it('déclenche ENG 1 FIRE, MASTER WARN puis décharge la poignée', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'system', control: 'eng1Fire' });
    runSimulation(0.5);
    let s = getSimulationState();
    expect(s.systems.failures.engineFire[0]).toBe(true);
    expect(s.systems.warnings.items.some((i) => i.text === 'ENG 1 FIRE')).toBe(true);
    expect(s.systems.warnings.masterWarning).toBe(true);
    expect(s.engines[0].running).toBe(true);

    applySimCommand({ type: 'system', control: 'eng1FireHandle' });
    runSimulation(0.5);
    s = getSimulationState();
    expect(s.systems.failures.engineFire[0]).toBe(false);
    expect(s.systems.warnings.items.some((i) => i.text === 'ENG 1 FIRE')).toBe(false);
    expect(s.systems.warnings.masterWarning).toBe(false);
    expect(s.engines[0].masterOn).toBe(false);
    expect(s.engines[0].running).toBe(false);
    expect(s.mcduMessage).toContain('EXTINCTEUR DÉCHARGÉ');
  });

  it('déclenche CARGO FWD SMOKE puis décharge le halon', () => {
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
    expect(s.mcduMessage).toContain('HALON DÉCHARGÉ');

    runSimulation(12);
    s = getSimulationState();
    expect(s.systems.failures.cargoSmokeFwd).toBe(false);
    expect(s.systems.failures.cargoDischargeFwd).toBe(false);
    expect(s.systems.warnings.items.some((i) => i.text === 'CARGO FWD SMOKE')).toBe(false);
    expect(s.mcduMessage).toContain('FEU ÉTEINT');
  });

  it('gère les deux feux moteur et les deux soutes indépendamment', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'system', control: 'eng2Fire' });
    applySimCommand({ type: 'system', control: 'cargoAftSmoke' });
    runSimulation(0.5);
    let s = getSimulationState();
    expect(s.systems.warnings.items.some((i) => i.text === 'ENG 2 FIRE')).toBe(true);
    expect(s.systems.warnings.items.some((i) => i.text === 'CARGO AFT SMOKE')).toBe(true);

    applySimCommand({ type: 'system', control: 'eng2FireHandle' });
    applySimCommand({ type: 'system', control: 'cargoAftDisch' });
    runSimulation(12.5);
    s = getSimulationState();
    expect(s.systems.failures.engineFire[1]).toBe(false);
    expect(s.systems.failures.cargoSmokeAft).toBe(false);
    expect(s.systems.failures.cargoDischargeAft).toBe(false);
    expect(s.engines[1].running).toBe(false);
  });
});
