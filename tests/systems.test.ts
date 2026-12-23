import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';
import { adirsAligned } from '../src/systems/adirs';
import { updateWarnings } from '../src/systems/warnings';

describe('phase 3 systems — electrical, APU, ADIRS', () => {
  it('starts cold and dark, without power or engine', () => {
    resetSimulation('cold');
    const s = getSimulationState();
    expect(s.engines.every((e) => !e.running)).toBe(true);
    expect(s.systems.electrical.acBusPowered).toBe(false);
    expect(s.systems.electrical.dcBusPowered).toBe(false);
    expect(s.systems.apu.available).toBe(false);
    expect(s.systems.adirs.every((u) => u.mode === 'OFF')).toBe(true);
    expect(s.parkingBrake).toBe(true);
  });

  it('turns on the battery (DC) then the ground power unit (AC)', () => {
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

  it('starts the APU in 50 s and powers AC via APU GEN', () => {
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

  it('refuses an APU start without DC power', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'apuMaster' });
    applySimCommand({ type: 'system', control: 'apuStart' });
    runSimulation(0.3);
    expect(getSimulationState().systems.apu.fault).toBe(true);
    expect(getSimulationState().systems.apu.starting).toBe(false);
  });

  it('aligns the three ADIRS in 7 min, or 30 s with the instructor option', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'system', control: 'bat1' });
    for (const control of ['adirs1', 'adirs2', 'adirs3'] as const) applySimCommand({ type: 'system', control });
    runSimulation(415);
    expect(adirsAligned(getSimulationState())).toBe(false);
    runSimulation(6);
    expect(adirsAligned(getSimulationState())).toBe(true);

    resetSimulation('cold');
    applySimCommand({ type: 'instructor', action: 'fastAlign' });
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'adirs1' });
    applySimCommand({ type: 'system', control: 'adirs2' });
    applySimCommand({ type: 'system', control: 'adirs3' });
    runSimulation(29);
    expect(adirsAligned(getSimulationState())).toBe(false);
    runSimulation(2);
    expect(adirsAligned(getSimulationState())).toBe(true);
  });

  it('cuts AC displays when ground power is switched off without APU', () => {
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


describe('cold aircraft consistency', () => {
  it('blocks TOGA until the engines are started', () => {
    resetSimulation('cold');
    applySimCommand({ type: 'ap', button: 'toga' });
    const s = getSimulationState();
    expect(s.phase).toBe('PREFLIGHT');
    expect(s.mcduMessage).toContain('ENGINES STOPPED');
    expect(s.throttleLevers).toEqual([0, 0]);
  });
});

describe('phase 4 — fuel and engine start', () => {
  it('shows consistent tanks and transfers the center tank', () => {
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

  it('starts engine 2 with APU BLEED, pumps and ENG MASTER', () => {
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

  it('refuses engine start without APU BLEED', () => {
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

  it('shuts down the engine when the master is switched off', () => {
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

describe('phase 4 — completion criteria', () => {
  it('starts both engines from the APU and accounts for fuel within 1 kg', () => {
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

  it('keeps the engines on gravity feed at low level when the pumps are off', () => {
    resetSimulation('takeoff');
    runSimulation(1);
    applySimCommand({ type: 'system', control: 'fuelLeft' });
    applySimCommand({ type: 'system', control: 'fuelRight' });
    applySimCommand({ type: 'system', control: 'fuelCenter' });
    runSimulation(2);
    const s = getSimulationState();
    expect(s.systems.fuel.feedPressureLeft).toBe(false);
    expect(s.engines[0].running).toBe(true);
    expect(s.systems.warnings.items.some((i) => i.text === 'FUEL LO PR')).toBe(true);
  });

  it('flames out the engines when the wing tanks are dry and the pumps off', () => {
    resetSimulation('cruise');
    runSimulation(1);
    const st = getSimulationState();
    st.systems.fuel.innerLeftKg = 0;
    st.systems.fuel.innerRightKg = 0;
    st.systems.fuel.outerLeftKg = 0;
    st.systems.fuel.outerRightKg = 0;
    applySimCommand({ type: 'system', control: 'fuelLeft' });
    applySimCommand({ type: 'system', control: 'fuelRight' });
    applySimCommand({ type: 'system', control: 'fuelCenter' });
    runSimulation(2);
    const s = getSimulationState();
    // The center tank fuel is unusable without its pumps.
    expect(s.systems.fuel.centerKg).toBeGreaterThan(0);
    expect(s.engines[0].running).toBe(false);
    expect(s.engines[1].running).toBe(false);
  });
});

describe('phase 5 — air, temperatures and pressurization', () => {
  it('holds the zones at the selected temperature and the cabin below 8,000 ft at FL350', () => {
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

  it('warms the cabin with APU BLEED + X BLEED and packs', () => {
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

  it('triggers an alert when the manual outflow valve is opened wide', () => {
    resetSimulation('cruise');
    const st = getSimulationState();
    st.systems.press.mode = 'MAN';
    st.systems.press.outflow = 1;
    runSimulation(90);
    const s = getSimulationState();
    expect(s.systems.press.cabinAltFt).toBeGreaterThan(9550);
    expect(s.systems.press.warning).toBe(true);
  });

  it('computes pack outlet and cuts it with the pack', () => {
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

  it('returns the cabin to field elevation and 0 PSI on the ground', () => {
    resetSimulation('takeoff');
    const st = getSimulationState();
    st.systems.press.cabinAltFt = 7000;
    st.systems.press.deltaPsi = 8;
    runSimulation(60);
    const s = getSimulationState();
    expect(Math.abs(s.systems.press.cabinAltFt - s.altFt)).toBeLessThan(10);
    expect(s.systems.press.deltaPsi).toBe(0);
    expect(s.systems.press.warning).toBe(false);
  });
});

describe('phase 6 — hydraulics, brakes, lights and alerts', () => {
  it('provides 3,000 PSI by default and cuts flaps/gear without pressure', () => {
    resetSimulation('cold');
    expect(getSimulationState().systems.hyd.green.pressurePsi).toBe(0);
    applySimCommand({ type: 'config', action: 'gear' });
    expect(getSimulationState().gearDown).toBe(true);
    applySimCommand({ type: 'system', control: 'hydBlue' });
    applySimCommand({ type: 'system', control: 'bat1' });
    applySimCommand({ type: 'system', control: 'extPwr' });
    runSimulation(2);
    // The blue electric pump needs an engine running, or BLUE PUMP OVRD.
    expect(getSimulationState().systems.hyd.blue.pressurePsi).toBe(0);
    applySimCommand({ type: 'system', control: 'blueOvrd' });
    runSimulation(2);
    expect(getSimulationState().systems.hyd.blue.pressurePsi).toBe(3000);
  });

  it('generates a MASTER WARNING on FIRE TEST and acknowledges it', () => {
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

  it('lights a hydraulic MASTER CAUTION and acknowledges it', () => {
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

  it('shows a low engine oil pressure alert', () => {
    resetSimulation('takeoff');
    runSimulation(1);
    const s = getSimulationState();
    s.engines[0].oilPressurePsi = 10;
    updateWarnings(s);
    expect(s.systems.warnings.items.some((i) => i.text === 'ENG 1 OIL LO PR')).toBe(true);
    expect(s.systems.warnings.masterCaution).toBe(true);
  });

  it('handles lights and brake temperature', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'system', control: 'wingLight' });
    applySimCommand({ type: 'system', control: 'landingLight' });
    expect(getSimulationState().systems.lights.wing).toBe(true);
    expect(getSimulationState().systems.lights.landing).toBe(true);
    // Brakes only heat while the wheels turn: roll first, then brake.
    getSimulationState().parkingBrake = false;
    getSimulationState().gsKt = 110;
    getSimulationState().tasKt = 110;
    getSimulationState().iasKt = 110;
    applySimCommand({ type: 'brake', value: 0.9 });
    runSimulation(25);
    expect(getSimulationState().systems.hyd.brakeTempC).toBeGreaterThan(100);
    expect(getSimulationState().systems.hyd.brakePressurePsi).toBeGreaterThan(500);
  });
});
