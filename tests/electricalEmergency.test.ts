import { describe, expect, it } from 'vitest';
import { applySimCommand, getSimulationState, resetSimulation } from '../src/sim/simulation';
import { updateElectrical } from '../src/systems/electrical';

describe('emergency electrical power and RAT', () => {
  it('deploys the RAT manually on the ground without generating power', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'rat' });
    const s = getSimulationState();
    expect(s.systems.electrical.ratDeployed).toBe(true);
    expect(s.systems.electrical.ratPowered).toBe(false);
    expect(s.systems.electrical.emergencyGenOnline).toBe(false);
    // The static inverter feeds AC ESS from the batteries on the ground.
    expect(s.systems.electrical.staticInverterOn).toBe(true);
    expect(s.systems.electrical.acEssPowered).toBe(true);
    expect(s.systems.electrical.dcEssPowered).toBe(true);
    expect(s.mcduMessage).toContain('NO POWER ON GROUND');
  });

  it('auto-deploys the RAT in flight when all main AC sources are lost', () => {
    resetSimulation('cruise');
    const s = getSimulationState();
    s.engines[0].running = false;
    s.engines[1].running = false;
    s.systems.electrical.gen1 = false;
    s.systems.electrical.gen2 = false;
    s.systems.electrical.extPwr = false;
    s.systems.apu.available = false;
    s.systems.apu.genOn = false;
    s.iasKt = 250;
    updateElectrical(s);

    expect(s.systems.electrical.ratDeployed).toBe(true);
    expect(s.systems.electrical.ratPowered).toBe(true);
    expect(s.systems.electrical.emergencyGenOnline).toBe(true);
    expect(s.systems.electrical.acEssPowered).toBe(true);
    expect(s.systems.electrical.dcEssPowered).toBe(true);
    expect(s.alerts.message).toContain('RAT AUTO DEPLOYED');
  });

  it('keeps the RAT deployed but loses emergency power below 100 kt', () => {
    resetSimulation('cruise');
    const s = getSimulationState();
    s.engines[0].running = false;
    s.engines[1].running = false;
    s.systems.electrical.gen1 = false;
    s.systems.electrical.gen2 = false;
    s.systems.electrical.extPwr = false;
    s.systems.electrical.bat1 = false;
    s.systems.electrical.bat2 = false;
    s.systems.apu.available = false;
    s.systems.apu.genOn = false;
    s.systems.electrical.ratDeployed = true;
    s.iasKt = 80;
    updateElectrical(s);
    expect(s.systems.electrical.ratDeployed).toBe(true);
    expect(s.systems.electrical.ratPowered).toBe(false);
    expect(s.systems.electrical.acEssPowered).toBe(false);
  });

  it('allows manual deployment and stowing in flight', () => {
    resetSimulation('cruise');
    applySimCommand({ type: 'system', control: 'rat' });
    expect(getSimulationState().systems.electrical.ratDeployed).toBe(true);
    expect(getSimulationState().systems.electrical.ratPowered).toBe(true);
    applySimCommand({ type: 'system', control: 'rat' });
    expect(getSimulationState().systems.electrical.ratDeployed).toBe(false);
    expect(getSimulationState().systems.electrical.ratPowered).toBe(false);
  });
});
