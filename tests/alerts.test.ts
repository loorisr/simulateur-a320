import { describe, expect, it } from 'vitest';
import {
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';
import { updateWarnings } from '../src/systems/warnings';

function items() {
  return getSimulationState().systems.warnings.items;
}

describe('ECAM alerts inventory', () => {
  it('produces no alert in normal configuration', () => {
    resetSimulation('cruise');
    runSimulation(1);
    updateWarnings(getSimulationState());
    expect(items()).toEqual([]);
  });

  it('reports a generator off and clears the alert when restored', () => {
    resetSimulation('takeoff');
    const s = getSimulationState();
    s.systems.electrical.gen1 = false;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'GEN 1 OFF')).toBe(true);
    expect(s.systems.warnings.masterCaution).toBe(true);

    s.systems.electrical.gen1 = true;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'GEN 1 OFF')).toBe(false);
  });

  it('reports engine EGT, oil and vibration out of limits', () => {
    resetSimulation('takeoff');
    const s = getSimulationState();
    s.engines[0].egtC = 960;
    s.engines[0].oilTempC = 160;
    s.engines[0].vibration = 0.95;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'ENG 1 EGT OVER LIMIT')).toBe(true);
    expect(items().some((i) => i.text === 'ENG 1 OIL HOT')).toBe(true);
    expect(items().some((i) => i.text === 'ENG 1 VIB HIGH')).toBe(true);

    s.engines[0].egtC = 450;
    s.engines[0].oilTempC = 70;
    s.engines[0].vibration = 0.2;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'ENG 1 EGT OVER LIMIT')).toBe(false);
    expect(items().some((i) => i.text === 'ENG 1 OIL HOT')).toBe(false);
    expect(items().some((i) => i.text === 'ENG 1 VIB HIGH')).toBe(false);
  });

  it('reports hydraulic pump and reservoir faults', () => {
    resetSimulation('takeoff');
    const s = getSimulationState();
    s.systems.hyd.blue.pumpOn = true;
    s.systems.hyd.blue.pressurePsi = 400;
    s.systems.hyd.yellow.reservoirPct = 12;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'HYD BLUE PUMP')).toBe(true);
    expect(items().some((i) => i.text === 'HYD YELLOW RSVR LO')).toBe(true);

    s.systems.hyd.blue.pressurePsi = 3000;
    s.systems.hyd.yellow.reservoirPct = 100;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'HYD BLUE PUMP')).toBe(false);
    expect(items().some((i) => i.text === 'HYD YELLOW RSVR LO')).toBe(false);
  });

  it('distinguishes EXCESS CAB ALT from SAFETY VALVE OPEN', () => {
    resetSimulation('cruise');
    const s = getSimulationState();
    s.systems.press.cabinAltFt = 10000;
    s.systems.press.deltaPsi = 5;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'CAB PR EXCESS CAB ALT')).toBe(true);
    expect(items().some((i) => i.text === 'CAB PR SAFETY VALVE OPEN')).toBe(false);

    s.systems.press.cabinAltFt = 6000;
    s.systems.press.deltaPsi = 8.6;
    s.systems.press.safetyValve = true;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'CAB PR EXCESS CAB ALT')).toBe(false);
    expect(items().some((i) => i.text === 'CAB PR SAFETY VALVE OPEN')).toBe(true);
  });

  it('reports air pack loss and a fuel imbalance', () => {
    resetSimulation('cruise');
    const s = getSimulationState();
    s.systems.air.pack1Open = false;
    s.systems.air.pack2Open = false;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'PACK 1 FAULT')).toBe(true);
    expect(items().some((i) => i.text === 'PACK 2 FAULT')).toBe(true);

    s.systems.air.pack1Open = true;
    s.systems.air.pack2Open = true;
    s.systems.fuel.innerLeftKg = 5000;
    s.systems.fuel.innerRightKg = 2000;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'PACK 1 FAULT')).toBe(false);
    expect(items().some((i) => i.text === 'FUEL IMBALANCE')).toBe(true);
  });
});
