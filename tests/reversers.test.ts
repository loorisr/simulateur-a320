import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
} from '../src/sim/simulation';

describe('thrust reversers', () => {
  it('deploy and stow on the ground with engines running', () => {
    resetSimulation('takeoff');
    expect(getSimulationState().onGround).toBe(true);
    expect(getSimulationState().reverserDeployed).toBe(false);

    applySimCommand({ type: 'config', action: 'reversers' });
    expect(getSimulationState().reverserDeployed).toBe(true);
    expect(getSimulationState().athr).toBe(false);

    applySimCommand({ type: 'config', action: 'reversers' });
    expect(getSimulationState().reverserDeployed).toBe(false);
  });

  it('automatically stows the reversers at TOGA', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'config', action: 'reversers' });
    expect(getSimulationState().reverserDeployed).toBe(true);

    applySimCommand({ type: 'ap', button: 'toga' });
    expect(getSimulationState().reverserDeployed).toBe(false);
  });

  it('stows the reversers when the levers are advanced', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'config', action: 'reversers' });
    expect(getSimulationState().reverserDeployed).toBe(true);

    applySimCommand({ type: 'throttle', value: 0.8 });
    expect(getSimulationState().reverserDeployed).toBe(false);
  });

  it('refuses the reversers in flight', () => {
    resetSimulation('cruise');
    expect(getSimulationState().onGround).toBe(false);

    applySimCommand({ type: 'config', action: 'reversers' });
    expect(getSimulationState().reverserDeployed).toBe(false);
    expect(getSimulationState().mcduMessage).toContain('ON GROUND ONLY');
  });
});
