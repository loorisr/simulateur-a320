import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
} from '../src/sim/simulation';

describe('inverseurs de poussée', () => {
  it('se déploient et se rentrent au sol, moteurs en marche', () => {
    resetSimulation('takeoff');
    expect(getSimulationState().onGround).toBe(true);
    expect(getSimulationState().reverserDeployed).toBe(false);

    applySimCommand({ type: 'config', action: 'reversers' });
    expect(getSimulationState().reverserDeployed).toBe(true);
    expect(getSimulationState().athr).toBe(false);

    applySimCommand({ type: 'config', action: 'reversers' });
    expect(getSimulationState().reverserDeployed).toBe(false);
  });

  it('rentre automatiquement les inverseurs au TOGA', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'config', action: 'reversers' });
    expect(getSimulationState().reverserDeployed).toBe(true);

    applySimCommand({ type: 'ap', button: 'toga' });
    expect(getSimulationState().reverserDeployed).toBe(false);
  });

  it('rentre les inverseurs si on avance les manettes', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'config', action: 'reversers' });
    expect(getSimulationState().reverserDeployed).toBe(true);

    applySimCommand({ type: 'throttle', value: 0.8 });
    expect(getSimulationState().reverserDeployed).toBe(false);
  });

  it('refuse les inverseurs en vol', () => {
    resetSimulation('cruise');
    expect(getSimulationState().onGround).toBe(false);

    applySimCommand({ type: 'config', action: 'reversers' });
    expect(getSimulationState().reverserDeployed).toBe(false);
    expect(getSimulationState().mcduMessage).toContain('AU SOL');
  });
});
