import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';
import { adirsAligned } from '../src/systems/adirs';
import { updateWarnings } from '../src/systems/warnings';

describe('systèmes phase 3 — électricité, APU, ADIRS', () => {
  it('démarre avion froid, sans alimentation ni moteur', () => {
    resetSimulation('cold');
    const s = getSimulationState();
    expect(s.engines.every((e) => !e.running)).toBe(true);
    expect(s.systems.electrical.acBusPowered).toBe(false);
    expect(s.systems.electrical.dcBusPowered).toBe(false);
    expect(s.systems.apu.available).toBe(false);
    expect(s.systems.adirs.every((u) => u.mode === 'OFF')).toBe(true);
    expect(s.parkingBrake).toBe(true);
  });

  it('allume la batterie (DC) puis le groupe de parc (AC)', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'bat1' });
    runSimulation(0.3);
    let s = getSimulationState();
    expect(s.systems.electrical.dcBusPowered).toBe(true);
    expect(s.systems.electrical.acBusPowered).toBe(false);

    applySimCommand({ type: 'system', control: 'extPwr' });
    runSimulation(0.3);
    s = getSimulationState();
    expect(s.systems.electrical.acBusPowered).toBe(true);
    expect(s.systems.electrical.acVoltage).toBe(115);
  });

  it('démarre l’APU en 50 s et alimente l’AC via APU GEN', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'apuMaster' });
    applySimCommand({ type: 'system', control: 'apuStart' });
    runSimulation(49);
    expect(getSimulationState().systems.apu.available).toBe(false);
    expect(getSimulationState().systems.apu.starting).toBe(true);
    runSimulation(2);
    const s = getSimulationState();
    expect(s.systems.apu.available).toBe(true);
    expect(s.systems.apu.rpm).toBe(100);
    expect(s.fuelKg).toBeLessThan(6500);
    applySimCommand({ type: 'system', control: 'apuGen' });
    runSimulation(0.3);
    expect(getSimulationState().systems.electrical.acBusPowered).toBe(true);
  });

  it('refuse un démarrage APU sans alimentation DC', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'apuMaster' });
    applySimCommand({ type: 'system', control: 'apuStart' });
    runSimulation(0.3);
    expect(getSimulationState().systems.apu.fault).toBe(true);
    expect(getSimulationState().systems.apu.starting).toBe(false);
  });

  it('aligne les trois ADIRS après 30 s sous tension', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'adirs1' });
    applySimCommand({ type: 'system', control: 'adirs2' });
    applySimCommand({ type: 'system', control: 'adirs3' });
    runSimulation(29);
    expect(adirsAligned(getSimulationState())).toBe(false);
    runSimulation(2);
    expect(adirsAligned(getSimulationState())).toBe(true);
  });

  it('coupe les écrans AC quand le groupe de parc est coupé sans APU', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'extPwr' });
    runSimulation(0.3);
    expect(getSimulationState().systems.electrical.acBusPowered).toBe(true);
    applySimCommand({ type: 'system', control: 'extPwr' });
    runSimulation(0.3);
    expect(getSimulationState().systems.electrical.acBusPowered).toBe(false);
    expect(getSimulationState().systems.electrical.dcBusPowered).toBe(true);
  });
});


describe('cohérence avion froid', () => {
  it('bloque TOGA tant que les moteurs ne sont pas démarrés', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'ap', button: 'toga' });
    const s = getSimulationState();
    expect(s.phase).toBe('PREFLIGHT');
    expect(s.mcduMessage).toContain('MOTEURS ARRÊTÉS');
    expect(s.throttleLever).toBe(0);
  });
});

describe('phase 4 — carburant et démarrage moteur', () => {
  it('affiche des réservoirs cohérents et transfère le central', () => {
    resetSimulation('cold');
    const s = getSimulationState();
    expect(s.systems.fuel.centerKg).toBeGreaterThan(0);
    expect(s.systems.fuel.innerLeftKg).toBeGreaterThan(0);
    expect(s.fuelKg).toBeCloseTo(6500, 0);
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'fuelCenter' });
    runSimulation(1);
    expect(getSimulationState().systems.fuel.feedPressureLeft).toBe(false);
  });

  it('démarre le moteur 2 avec APU BLEED, pompes et ENG MASTER', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'extPwr' });
    applySimCommand({ type: 'system', control: 'apuMaster' });
    applySimCommand({ type: 'system', control: 'apuStart' });
    runSimulation(51);
    expect(getSimulationState().systems.apu.available).toBe(true);
    applySimCommand({ type: 'system', control: 'apuBleed' });
    applySimCommand({ type: 'system', control: 'apuGen' });
    applySimCommand({ type: 'system', control: 'fuelLeft' });
    applySimCommand({ type: 'system', control: 'fuelRight' });
    applySimCommand({ type: 'system', control: 'engMode' });
    applySimCommand({ type: 'system', control: 'engMaster2' });
    runSimulation(20);
    let s = getSimulationState();
    expect(s.engines[0].running).toBe(false);
    expect(s.engines[1].masterOn).toBe(true);
    expect(s.engines[1].n2).toBeGreaterThan(10);
    expect(s.engines[1].startTimer).toBeGreaterThan(0);
    runSimulation(32);
    s = getSimulationState();
    expect(s.engines[1].running).toBe(true);
    expect(s.engines[1].n2).toBeGreaterThan(55);
    expect(s.engines[1].egtC).toBeGreaterThan(350);
    expect(s.systems.engineMode).toBe('START');
    expect(s.fuelKg).toBeLessThan(6499);
  });

  it('refuse le démarrage moteur sans APU BLEED', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'extPwr' });
    applySimCommand({ type: 'system', control: 'fuelLeft' });
    applySimCommand({ type: 'system', control: 'fuelRight' });
    applySimCommand({ type: 'system', control: 'engMode' });
    applySimCommand({ type: 'system', control: 'engMaster2' });
    runSimulation(55);
    expect(getSimulationState().engines[1].running).toBe(false);
    expect(getSimulationState().engines[1].n2).toBeLessThan(5);
  });

  it('coupe le moteur si le master est coupé', () => {
    resetSimulation('takeoff');
    runSimulation(1);
    expect(getSimulationState().engines[0].running).toBe(true);
    applySimCommand({ type: 'system', control: 'engMaster1' });
    runSimulation(5);
    expect(getSimulationState().engines[0].masterOn).toBe(false);
    expect(getSimulationState().engines[0].running).toBe(false);
    expect(getSimulationState().engines[0].n1).toBeLessThan(10);
  });
});

describe('phase 4 — critères de fin', () => {
  it('démarre les deux moteurs depuis l’APU et conserve le carburant à 1 kg', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'extPwr' });
    applySimCommand({ type: 'system', control: 'apuMaster' });
    applySimCommand({ type: 'system', control: 'apuStart' });
    runSimulation(50);
    applySimCommand({ type: 'system', control: 'apuBleed' });
    applySimCommand({ type: 'system', control: 'fuelLeft' });
    applySimCommand({ type: 'system', control: 'fuelRight' });
    applySimCommand({ type: 'system', control: 'engMode' });
    applySimCommand({ type: 'system', control: 'engMaster1' });
    applySimCommand({ type: 'system', control: 'engMaster2' });
    runSimulation(55);
    const s = getSimulationState();
    expect(s.engines[0].running).toBe(true);
    expect(s.engines[1].running).toBe(true);
    expect(s.engines[0].n2).toBeGreaterThan(55);
    expect(s.engines[1].egtC).toBeGreaterThan(350);
    expect(Math.abs(s.fuelKg + s.fuelUsedKg - 6500)).toBeLessThan(1);
    expect(s.systems.fuel.innerLeftKg + s.systems.fuel.innerRightKg).toBeGreaterThan(0);
  });

  it('coupe les moteurs si les pompes carburant sont coupées', () => {
    resetSimulation('takeoff');
    runSimulation(1);
    expect(getSimulationState().engines[0].running).toBe(true);
    applySimCommand({ type: 'system', control: 'fuelLeft' });
    applySimCommand({ type: 'system', control: 'fuelRight' });
    applySimCommand({ type: 'system', control: 'fuelCenter' });
    runSimulation(2);
    const s = getSimulationState();
    expect(s.systems.fuel.feedPressureLeft).toBe(false);
    expect(s.engines[0].running).toBe(false);
    expect(s.engines[1].running).toBe(false);
  });
});

describe('phase 5 — air, températures et pressurisation', () => {
  it('tient les zones à la température choisie et la cabine sous 8 000 ft à FL350', () => {
    resetSimulation('cruise');
    runSimulation(180);
    const s = getSimulationState();
    expect(s.systems.air.pack1).toBe(true);
    expect(s.systems.air.supply).toBe(true);
    expect(Math.abs(s.systems.air.cockpitC - s.systems.air.targetCockpitC)).toBeLessThan(1);
    expect(Math.abs(s.systems.air.cabinFwdC - s.systems.air.targetCabinFwdC)).toBeLessThan(1);
    expect(s.systems.press.cabinAltFt).toBeLessThan(8000);
    expect(s.systems.press.cabinAltFt).toBeGreaterThan(5000);
    expect(s.systems.press.deltaPsi).toBeGreaterThan(5);
    expect(s.systems.press.warning).toBe(false);
  });

  it('réchauffe la cabine avec APU BLEED + X BLEED et des packs', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'extPwr' });
    applySimCommand({ type: 'system', control: 'apuMaster' });
    applySimCommand({ type: 'system', control: 'apuStart' });
    runSimulation(51);
    applySimCommand({ type: 'system', control: 'apuBleed' });
    applySimCommand({ type: 'system', control: 'xBleed' });
    applySimCommand({ type: 'system', control: 'apuGen' });
    applySimCommand({ type: 'system', control: 'tempCockpitUp' });
    applySimCommand({ type: 'system', control: 'tempCockpitUp' });
    applySimCommand({ type: 'system', control: 'packFlow' });
    runSimulation(100);
    const s = getSimulationState();
    expect(s.systems.air.supply).toBe(true);
    expect(s.systems.air.packFlow).toBe('HI');
    expect(s.systems.air.cockpitC).toBeGreaterThan(23);
    expect(s.systems.air.cockpitC).toBeLessThan(25.5);
  });

  it('déclenche une alerte si la pressurisation manuelle est fermée', () => {
    resetSimulation('cruise');
    const st = getSimulationState();
    st.systems.press.mode = 'MAN';
    st.systems.press.outflow = 0;
    runSimulation(90);
    const s = getSimulationState();
    expect(s.systems.press.cabinAltFt).toBeGreaterThan(9550);
    expect(s.systems.press.warning).toBe(true);
  });

  it('calcule la sortie des packs et la coupe avec le pack', () => {
    resetSimulation('cruise');
    runSimulation(120);
    let s = getSimulationState();
    expect(s.systems.air.pack1OutC).toBeLessThan(20);
    expect(s.systems.air.pack1OutC).toBeGreaterThan(-10);
    expect(s.systems.air.pack2OutC).toBeLessThan(20);

    applySimCommand({ type: 'system', control: 'pack1' });
    runSimulation(90);
    s = getSimulationState();
    expect(s.systems.air.pack1).toBe(false);
    expect(s.systems.air.pack1OutC).toBeLessThan(0);
  });

  it('ramène la cabine à 0 ft et 0 PSI au sol', () => {
    resetSimulation('takeoff');
    const st = getSimulationState();
    st.systems.press.cabinAltFt = 7000;
    st.systems.press.deltaPsi = 8;
    runSimulation(60);
    const s = getSimulationState();
    expect(s.systems.press.cabinAltFt).toBeLessThan(10);
    expect(s.systems.press.deltaPsi).toBe(0);
    expect(s.systems.press.warning).toBe(false);
  });
});

describe('phase 6 — hydraulique, freins, feux et alertes', () => {
  it('fournit 3 000 PSI par défaut et coupe les volets/train sans pression', () => {
    resetSimulation('cold');
    expect(getSimulationState().systems.hyd.green.pressurePsi).toBe(0);
    applySimCommand({ type: 'config', action: 'gear' });
    expect(getSimulationState().gearDown).toBe(true);
    applySimCommand({ type: 'system', control: 'hydBlue' });
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'extPwr' });
    runSimulation(1);
    expect(getSimulationState().systems.hyd.blue.pressurePsi).toBe(3000);
  });

  it('génère un MASTER WARNING sur FIRE TEST et l’acquitte', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'extPwr' });
    runSimulation(0.5);
    applySimCommand({ type: 'system', control: 'fireTest' });
    runSimulation(0.3);
    let s = getSimulationState();
    expect(s.systems.warnings.items.some((i) => i.text === 'FIRE TEST')).toBe(true);
    expect(s.systems.warnings.masterWarning).toBe(true);
    applySimCommand({ type: 'system', control: 'masterWarnAck' });
    runSimulation(0.2);
    s = getSimulationState();
    expect(s.systems.warnings.masterWarning).toBe(false);
    runSimulation(7);
    expect(s.systems.warnings.items.some((i) => i.text === 'FIRE TEST')).toBe(false);
  });

  it('allume un MASTER CAUTION hydraulique et l’acquitte', () => {
    resetSimulation('takeoff');
    runSimulation(1);
    applySimCommand({ type: 'system', control: 'hydGreen' });
    applySimCommand({ type: 'system', control: 'hydBlue' });
    applySimCommand({ type: 'system', control: 'hydYellow' });
    runSimulation(4);
    let s = getSimulationState();
    expect(s.systems.warnings.masterCaution).toBe(true);
    expect(s.systems.warnings.items.some((i) => i.text.startsWith('HYD'))).toBe(true);
    applySimCommand({ type: 'system', control: 'masterCautAck' });
    runSimulation(0.2);
    s = getSimulationState();
    expect(s.systems.warnings.masterCaution).toBe(false);
  });

  it('affiche une alerte de pression d’huile moteur basse', () => {
    resetSimulation('takeoff');
    runSimulation(1);
    const s = getSimulationState();
    s.engines[0].oilPressurePsi = 10;
    updateWarnings(s);
    expect(s.systems.warnings.items.some((i) => i.text === 'ENG 1 OIL LO PR')).toBe(true);
    expect(s.systems.warnings.masterCaution).toBe(true);
  });

  it('gère les feux et la température des freins', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'system', control: 'beaconLight' });
    applySimCommand({ type: 'system', control: 'landingLight' });
    expect(getSimulationState().systems.lights.beacon).toBe(true);
    expect(getSimulationState().systems.lights.landing).toBe(true);
    applySimCommand({ type: 'brake', value: 0.9 });
    runSimulation(25);
    expect(getSimulationState().systems.hyd.brakeTempC).toBeGreaterThan(100);
    expect(getSimulationState().systems.hyd.brakePressurePsi).toBeGreaterThan(500);
  });
});
