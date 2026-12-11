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

describe('inventaire des alertes ECAM', () => {
  it('ne produit aucune alerte en configuration normale', () => {
    resetSimulation('cruise');
    runSimulation(1);
    updateWarnings(getSimulationState());
    expect(items()).toEqual([]);
  });

  it('signale un générateur coupé et efface l’alerte au rétablissement', () => {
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

  it('signale EGT, huile et vibration moteur hors limites', () => {
    resetSimulation('takeoff');
    const s = getSimulationState();
    s.engines[0].egtC = 930;
    s.engines[0].oilTempC = 160;
    s.engines[0].vibration = 0.95;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'ENG 1 EGT HIGH')).toBe(true);
    expect(items().some((i) => i.text === 'ENG 1 OIL HOT')).toBe(true);
    expect(items().some((i) => i.text === 'ENG 1 VIB HIGH')).toBe(true);

    s.engines[0].egtC = 450;
    s.engines[0].oilTempC = 70;
    s.engines[0].vibration = 0.2;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'ENG 1 EGT HIGH')).toBe(false);
    expect(items().some((i) => i.text === 'ENG 1 OIL HOT')).toBe(false);
    expect(items().some((i) => i.text === 'ENG 1 VIB HIGH')).toBe(false);
  });

  it('signale les défauts de pompe et de réservoir hydraulique', () => {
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

  it('distingue CABIN ALT HIGH et DELTA P HIGH', () => {
    resetSimulation('cruise');
    const s = getSimulationState();
    s.systems.press.cabinAltFt = 10000;
    s.systems.press.deltaPsi = 5;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'CABIN ALT HIGH')).toBe(true);
    expect(items().some((i) => i.text === 'DELTA P HIGH')).toBe(false);

    s.systems.press.cabinAltFt = 6000;
    s.systems.press.deltaPsi = 10;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'CABIN ALT HIGH')).toBe(false);
    expect(items().some((i) => i.text === 'DELTA P HIGH')).toBe(true);
  });

  it('signale une perte d’air packs et un déséquilibre carburant', () => {
    resetSimulation('cruise');
    const s = getSimulationState();
    s.systems.air.supply = false;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'PACK 1 FAULT')).toBe(true);
    expect(items().some((i) => i.text === 'PACK 2 FAULT')).toBe(true);

    s.systems.air.supply = true;
    s.systems.fuel.innerLeftKg = 5000;
    s.systems.fuel.innerRightKg = 2000;
    updateWarnings(s);
    expect(items().some((i) => i.text === 'PACK 1 FAULT')).toBe(false);
    expect(items().some((i) => i.text === 'FUEL IMBALANCE')).toBe(true);
  });
});
