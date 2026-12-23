import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState as s,
  loadSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';
import { affectedSystems, ecamFailures } from '../src/systems/warnings';
import type { SystemControl } from '../src/systems';
import type { FailureId, SimState } from '../src/core/bus';

const sys = (control: SystemControl) => applySimCommand({ type: 'system', control });
const fail = (failure: FailureId) => applySimCommand({ type: 'instructor', action: 'schedule', failure, trigger: 'NOW' });

describe('consumers on their own bus', () => {
  it('loses pack 1, the blue pump and the pumps 1 with AC BUS 1, nothing on side 2', () => {
    resetSimulation('cruise');
    runSimulation(1);
    fail('AC_BUS1');
    runSimulation(5);
    const { electrical, air, hyd, fuel } = s().systems;
    expect([electrical.ac1Powered, electrical.ac2Powered]).toEqual([false, true]);
    expect([air.pack1Open, air.pack2Open]).toEqual([false, true]);
    expect(hyd.blue.pumpRunning).toBe(false);
    // Pumps 2 still feed both engines.
    expect([fuel.feedPressureLeft, fuel.feedPressureRight]).toEqual([true, true]);
    sys('fuelL2');
    sys('fuelC2');
    runSimulation(0.5);
    expect(s().systems.fuel.feedPressureLeft).toBe(false);
    expect(s().systems.fuel.feedPressureRight).toBe(true);
  });
});

describe('ECAM flow', () => {
  it('attaches the consequences to AC BUS 1, then CLR goes failure, systems, STATUS', () => {
    resetSimulation('cruise');
    runSimulation(1);
    fail('AC_BUS1');
    runSimulation(5);
    expect(ecamFailures(s()).map((i) => i.text)).toEqual(['ELEC AC BUS 1 FAULT']);
    const affected = affectedSystems(s());
    expect(affected).toEqual(expect.arrayContaining(['HYD', 'AIR', 'FUEL']));
    sys('ecamClr');
    expect(ecamFailures(s())).toEqual([]);
    expect(s().systems.warnings.ecamStatus).toBe(false);
    affected.forEach(() => sys('ecamClr'));
    expect(affectedSystems(s())).toEqual([]);
    expect(s().systems.warnings.ecamStatus).toBe(true);
    sys('ecamClr');
    expect(s().systems.warnings.ecamStatus).toBe(false);
    // Still cleared later on; RCL brings it back.
    runSimulation(70);
    expect(ecamFailures(s())).toEqual([]);
    sys('ecamRcl');
    expect(ecamFailures(s())).toHaveLength(1);
  });

  it('clears one failure at a time without a new chime, and shows it again if it reoccurs', () => {
    resetSimulation('cruise');
    runSimulation(1);
    sys('gen1');
    s().systems.hyd.antiSkid = false;
    runSimulation(0.5);
    expect(ecamFailures(s())).toHaveLength(2);
    sys('masterCautAck');
    sys('ecamClr');
    runSimulation(0.5);
    expect(ecamFailures(s())).toHaveLength(1);
    expect(s().systems.warnings.masterCaution).toBe(false);
    sys('gen1');
    runSimulation(0.5);
    sys('gen1');
    runSimulation(0.5);
    expect(ecamFailures(s()).some((i) => i.text === 'GEN 1 OFF')).toBe(true);
    expect(s().systems.warnings.masterCaution).toBe(true);
  });
});

describe('two thrust levers', () => {
  it('lets one engine at idle while the A/THR keeps the other', () => {
    resetSimulation('cruise');
    applySimCommand({ type: 'ap', button: 'ap1' });
    if (!s().athr) applySimCommand({ type: 'ap', button: 'athr' });
    runSimulation(5);
    applySimCommand({ type: 'throttle', value: 0, engine: 0 });
    runSimulation(25);
    expect(s().athr).toBe(true);
    expect(s().engines[0].n1).toBeLessThan(40);
    expect(s().engines[1].n1).toBeGreaterThan(75);
    applySimCommand({ type: 'throttle', value: 0, engine: 1 });
    expect(s().athr).toBe(false);
  });

  it('removes the THR LEVER line once done', () => {
    resetSimulation('cruise');
    fail('ENG1_FLAMEOUT');
    runSimulation(1);
    const lines = () => ecamFailures(s()).find((i) => i.text === 'ENG 1 FAIL')?.actions ?? [];
    expect(lines().some((l) => l.startsWith('THR LEVER 1'))).toBe(true);
    applySimCommand({ type: 'throttle', value: 0, engine: 0 });
    runSimulation(0.5);
    expect(lines().some((l) => l.startsWith('THR LEVER 1'))).toBe(false);
  });
});

describe('APU start and shutdown', () => {
  it('opens the flap first, peaks in EGT, then cools down 60 s after bleed use', () => {
    resetSimulation('cold');
    sys('bat1');
    sys('apuMaster');
    sys('apuStart');
    runSimulation(5);
    expect(s().systems.apu.flap).toBeGreaterThan(0.7);
    expect(s().systems.apu.rpm).toBe(0);
    let peak = 0;
    for (let i = 0; i < 46; i += 1) {
      runSimulation(1);
      peak = Math.max(peak, s().systems.apu.egtC);
    }
    expect(s().systems.apu.available).toBe(true);
    expect(peak).toBeGreaterThan(600);
    sys('apuBleed');
    runSimulation(2);
    sys('apuMaster');
    runSimulation(50);
    expect(s().systems.apu.available).toBe(true);
    runSimulation(12);
    expect(s().systems.apu.available).toBe(false);
    expect(s().systems.apu.rpm).toBeGreaterThan(50);
    runSimulation(30);
    expect(s().systems.apu.flap).toBe(0);
  });
});

describe('instructor and old saves', () => {
  it('clears every inserted failure', () => {
    resetSimulation('cruise');
    (['ENG1_FIRE_2', 'APU_FIRE', 'HYD_G_LEAK', 'IDG1', 'AC_BUS2', 'BLEED_LEAK_A', 'CARGO_AFT_SMOKE', 'AVNCS_SMOKE'] as const).forEach(fail);
    // Inserting the same failure twice does not remove it.
    fail('HYD_G_LEAK');
    expect(s().systems.hyd.green.leak).toBe(true);
    applySimCommand({ type: 'instructor', action: 'clear' });
    runSimulation(1);
    const { failures, hyd, electrical, air, avncs } = s().systems;
    expect([failures.engineFire[0], failures.apuFire, failures.cargoSmokeAft, hyd.green.leak, electrical.idgFault[0], electrical.busFault[1], air.bleedLeakA, avncs.smoke]).toEqual(Array(8).fill(false));
  });

  it('loads a save with a single lever and one button per tank', () => {
    resetSimulation('cruise');
    const old = JSON.parse(JSON.stringify(s())) as SimState;
    const raw = old as unknown as Record<string, unknown>;
    delete raw.throttleLevers;
    raw.throttleLever = 0.5;
    Object.assign(old.systems.fuel, { pumpLeft: true, pumpRight: false, pumpCenter: true });
    loadSimulationState(old);
    expect(s().throttleLevers).toEqual([0.5, 0.5]);
    expect(s().systems.fuel.pumpRight).toEqual([false, false]);
  });
});
