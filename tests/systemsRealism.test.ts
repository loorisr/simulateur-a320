import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  loadSimulationState,
  resetSimulation,
  runSimulation,
  stepSimulation,
} from '../src/sim/simulation';
import { updateFlightControls } from '../src/systems/flightControls';
import { statusInfo } from '../src/systems/warnings';
import { vlsKt } from '../src/fmgc/performance';
import type { SimState } from '../src/core/bus';

const sys = (control: string) =>
  applySimCommand({ type: 'system', control } as Parameters<typeof applySimCommand>[0]);
const s = () => getSimulationState();
const alert = (text: string) => s().systems.warnings.items.find((i) => i.text === text);

describe('electrical distribution', () => {
  it('feeds AC BUS 1 from GEN 2 through the bus tie, and loses it with BUS TIE OFF', () => {
    resetSimulation('cruise');
    sys('gen1');
    runSimulation(1);
    expect(s().systems.electrical.ac1Powered).toBe(true);
    expect(s().systems.electrical.busTieClosed).toBe(true);
    expect(s().systems.electrical.galyShed).toBe(true);
    sys('busTie');
    runSimulation(1);
    expect(s().systems.electrical.ac1Powered).toBe(false);
    expect(s().systems.electrical.ac2Powered).toBe(true);
    // AC ESS transfers to AC BUS 2.
    expect(s().systems.electrical.acEssPowered).toBe(true);
    expect(alert('ELEC AC BUS 1 FAULT')).toBeDefined();
  });

  it('overheats a faulty IDG, then loses the generator once disconnected', () => {
    resetSimulation('cruise');
    sys('idg1Fault');
    runSimulation(120);
    const ovht = alert('ELEC IDG 1 OIL OVHT');
    expect(ovht?.actions?.[0]).toContain('IDG 1');
    sys('idg1');
    runSimulation(1);
    expect(s().systems.electrical.gen1Powered).toBe(false);
    expect(alert('ELEC GEN 1 FAULT')).toBeDefined();
    // Cannot be reconnected in flight.
    sys('idg1');
    expect(s().systems.electrical.idgDisc[0]).toBe(true);
  });

  it('goes to ELEC EMER CONFIG with both IDGs lost: RAT, ALTN law, engines kept running', () => {
    resetSimulation('cruise');
    sys('idg1');
    sys('idg2');
    runSimulation(2);
    const e = s().systems.electrical;
    expect(e.ratDeployed).toBe(true);
    expect(e.emergencyGenOnline).toBe(true);
    expect(e.acEssPowered).toBe(true);
    expect(e.dc2Powered).toBe(false);
    expect(alert('ELEC EMER CONFIG')?.severity).toBe('warning');
    expect(s().systems.fctl.law).toBe('ALTN');
    expect(s().ap1 || s().ap2).toBe(false);
    // Gravity feed keeps the engines running without the AC fuel pumps.
    expect(s().engines.every((eng) => eng.running)).toBe(true);
    expect(statusInfo(s()).limitations).toContain('ELEC EMER CONFIG : LAND ASAP');
  });
});

describe('flight control laws', () => {
  it('reverts to ALTN law with both ELACs off, then DIRECT with the gear down', () => {
    resetSimulation('cruise');
    expect(s().systems.fctl.law).toBe('NORMAL');
    sys('elac1');
    sys('elac2');
    runSimulation(0.5);
    expect(s().systems.fctl.law).toBe('ALTN');
    expect(s().apStatus).toBe('OFF');
    expect(alert('F/CTL ALTN LAW')).toBeDefined();
    applySimCommand({ type: 'ap', button: 'ap1' });
    expect(s().ap1).toBe(false);
    s().gearDown = true;
    runSimulation(0.5);
    expect(s().systems.fctl.law).toBe('DIRECT');
    expect(statusInfo(s()).limitations).toContain('MAN PITCH TRIM : USE');
  });

  it('brings the bank back to 33° stick free in normal law', () => {
    resetSimulation('cruise');
    applySimCommand({ type: 'ap', button: 'ap1' });
    applySimCommand({ type: 'axis', pitch: 0, roll: 1 });
    runSimulation(2);
    applySimCommand({ type: 'axis', pitch: 0, roll: 0 });
    runSimulation(12);
    expect(Math.abs(s().bankDeg)).toBeLessThan(38);
    expect(Math.abs(s().bankDeg)).toBeGreaterThan(28);
  });

  it('triggers alpha floor (TOGA) in normal law at very low speed', () => {
    resetSimulation('cruise');
    runSimulation(0.2);
    const st = s();
    st.iasKt = vlsKt(st) * 0.85;
    updateFlightControls(st);
    expect(st.systems.fctl.alphaFloor).toBe(true);
    stepSimulation(1 / 60);
    expect(s().athrMode).toBe('A_FLOOR');
  });
});

describe('hydraulics', () => {
  it('lets the PTU power GREEN from YELLOW after an engine 1 shutdown', () => {
    resetSimulation('takeoff');
    s().parkingBrake = false;
    runSimulation(1);
    sys('engMaster1');
    runSimulation(6);
    const h = s().systems.hyd;
    expect(h.green.pumpRunning).toBe(false);
    expect(h.ptuActive).toBe(true);
    expect(h.green.pressurePsi).toBeGreaterThan(2500);
    sys('ptu');
    runSimulation(6);
    expect(s().systems.hyd.green.pressurePsi).toBeLessThan(1450);
    // Normal brakes lost: ALTN brakes on yellow.
    expect(s().systems.hyd.brakeMode).toBe('ALTN');
  });

  it('inhibits the PTU with one engine running and the park brake set', () => {
    resetSimulation('takeoff');
    s().parkingBrake = true;
    sys('engMaster1');
    runSimulation(6);
    expect(s().systems.hyd.ptuInhibited).toBe(true);
    expect(s().systems.hyd.ptuActive).toBe(false);
  });
});

describe('pressurization', () => {
  it('climbs the cabin without packs, then deploys the passenger masks', () => {
    resetSimulation('cruise');
    sys('pack1');
    sys('pack2');
    runSimulation(240);
    const w = alert('CAB PR EXCESS CAB ALT');
    expect(w?.severity).toBe('warning');
    expect(w?.actions).toContain('CREW OXY MASKS.........USE');
    runSimulation(360);
    expect(s().systems.press.paxOxy).toBe(true);
  });

  it('limits ΔP with the safety valve when the manual outflow valve is closed', () => {
    resetSimulation('cruise');
    s().systems.press.mode = 'MAN';
    s().systems.press.outflow = 0;
    runSimulation(120);
    expect(s().systems.press.safetyValve).toBe(true);
    expect(s().systems.press.deltaPsi).toBeLessThanOrEqual(8.61);
  });

  it('uses the destination elevation as AUTO LDG ELEV', () => {
    resetSimulation('cruise');
    runSimulation(0.2);
    expect(s().systems.press.ldgElevAuto).toBe(true);
    expect(s().systems.press.ldgElevFt).toBeGreaterThan(300);
    sys('ldgElevUp');
    expect(s().systems.press.ldgElevAuto).toBe(false);
  });
});

describe('bleed, fuel transfer and avionics ventilation', () => {
  it('closes the pack without its engine bleed unless the cross bleed opens', () => {
    resetSimulation('takeoff');
    runSimulation(0.5);
    expect(s().systems.air.pack1Open).toBe(true);
    sys('bleed1');
    runSimulation(0.5);
    expect(s().systems.air.bleed1Open).toBe(false);
    expect(s().systems.air.pack1Open).toBe(false);
    sys('xBleed'); // AUTO -> OPEN
    runSimulation(0.5);
    expect(s().systems.air.xBleedSel).toBe('OPEN');
    expect(s().systems.air.pack1Open).toBe(true);
  });

  it('opens the outer tank transfer valve below 750 kg in the inner tank', () => {
    resetSimulation('cruise');
    const f = s().systems.fuel;
    f.innerLeftKg = 700;
    f.outerLeftKg = 690;
    runSimulation(5);
    expect(s().systems.fuel.outerXfer[0]).toBe(true);
    expect(s().systems.fuel.outerLeftKg).toBeLessThan(690);
  });

  it('clears avionics smoke with BLOWER and EXTRACT in OVRD', () => {
    resetSimulation('cruise');
    sys('avionicsSmoke');
    expect(alert('AVIONICS SMOKE')?.actions?.length).toBeGreaterThan(1);
    sys('blowerOvrd');
    sys('extractOvrd');
    runSimulation(95);
    expect(s().systems.avncs.smoke).toBe(false);
  });
});

describe('save compatibility', () => {
  it('fills the new systems when loading an older save file', () => {
    resetSimulation('cruise');
    const old = JSON.parse(JSON.stringify(s())) as SimState;
    const systems = old.systems as unknown as Record<string, unknown>;
    delete systems.fctl;
    delete systems.avncs;
    delete (old.systems.electrical as unknown as Record<string, unknown>).idgDisc;
    loadSimulationState(old);
    runSimulation(0.5);
    expect(s().systems.fctl.law).toBe('NORMAL');
    expect(s().systems.electrical.idgDisc).toEqual([false, false]);
  });
});
