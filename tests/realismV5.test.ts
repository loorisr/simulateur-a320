import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';
import { createScenario } from '../src/sim/scenarios';
import { speedStabilityFpmPerS, stepPitchTrim, thsEquilibrium, thsForTakeoff } from '../src/sim/pitchTrim';
import { computeFwcPhase, takeoffConfigFaults, updateWarnings } from '../src/systems/warnings';
import { iasFromQc, qcFromIas, stepAirData, votedIasKt } from '../src/systems/airData';
import { updateFlightControls } from '../src/systems/flightControls';
import { approachIdleN1, climbN1, detentN1, engineStartReadiness, idleN1, maxN1, thrustLimit } from '../src/sim/engines';
import { consumeFuelFromTanks, fuelLeakDiscrepancyKg, stepFuelSystem } from '../src/systems/fuel';
import { addBrakeEnergy, stepHydraulic } from '../src/systems/hydraulic';
import { microburstAt } from '../src/sim/wxEffects';
import { vlsKt } from '../src/fmgc/performance';
import { applyFailure, debriefCsv, scheduleFailure, stepInstructor } from '../src/sim/instructor';

const s = () => getSimulationState();
const alert = (st: ReturnType<typeof s>, text: string) => st.systems.warnings.items.find((i) => i.text === text);

describe('pitch trim (THS)', () => {
  it('sets the takeoff trim from the CG and autotrims in flight', () => {
    expect(thsForTakeoff(20)).toBeGreaterThan(thsForTakeoff(30));
    const st = createScenario('cruise');
    st.thsDeg = -3;
    for (let i = 0; i < 200; i += 1) stepPitchTrim(st, 0.1);
    expect(Math.abs(st.thsDeg - thsEquilibrium(st))).toBeLessThan(0.1);
    expect(speedStabilityFpmPerS(st)).toBe(0);
  });

  it('becomes speed-stable in DIRECT law (mistrim pitches the nose)', () => {
    const st = createScenario('cruise');
    st.systems.fctl.law = 'DIRECT';
    st.thsDeg = thsEquilibrium(st) + 2;
    expect(speedStabilityFpmPerS(st)).toBeGreaterThan(300);
    st.thsDeg = thsEquilibrium(st);
    expect(Math.abs(speedStabilityFpmPerS(st))).toBeLessThan(1);
  });
});

describe('FWC phases and T.O CONFIG', () => {
  it('flags a mistrimmed takeoff and raises CONFIG warnings at T.O power', () => {
    const st = createScenario('takeoff');
    st.thsDeg = thsForTakeoff(st.perf.cgPct) - 3;
    expect(takeoffConfigFaults(st)).toContain('CONFIG PITCH TRIM NOT IN T.O RANGE');
    st.thrustRating = 'TOGA';
    st.engines.forEach((e) => (e.running = true));
    updateWarnings(st);
    expect(st.systems.warnings.fwcPhase).toBe(3);
    expect(alert(st, 'CONFIG PITCH TRIM NOT IN T.O RANGE')?.severity).toBe('warning');
  });

  it('inhibits cautions above 80 kt during the takeoff run', () => {
    const st = createScenario('takeoff');
    st.thsDeg = thsForTakeoff(st.perf.cgPct);
    st.engines.forEach((e) => (e.running = true));
    st.thrustRating = 'TOGA';
    st.iasKt = 100;
    st.systems.warnings.fwcPhase = 3;
    st.systems.air.pack1 = false;
    st.systems.air.pack2 = false;
    st.systems.air.pack1Open = false;
    st.systems.air.pack2Open = false;
    updateWarnings(st);
    expect(computeFwcPhase(st)).toBe(4);
    expect(st.systems.warnings.items.filter((i) => i.severity === 'caution')).toEqual([]);
  });
});

describe('air data', () => {
  it('converts airspeed and impact pressure both ways', () => {
    expect(iasFromQc(qcFromIas(250))).toBeCloseTo(250, 3);
  });

  it('a blocked pitot reads high in a climb; two ADRs left -> ADR DISAGREE, ALTN law', () => {
    resetSimulation('cruise');
    const st = s();
    st.altFt = 20000;
    applyFailure(st, 'PITOT1');
    applySimCommand({ type: 'system', control: 'adr3' });
    st.altFt = 25000; // static pressure drops, trapped total pressure: IAS rises
    stepAirData(st);
    expect(st.airData.adr[0].iasKt).toBeGreaterThan(st.iasKt + 30);
    expect(st.airData.disagree).toBe(true);
    updateFlightControls(st);
    expect(st.systems.fctl.law).toBe('ALTN');
    updateWarnings(st);
    expect(alert(st, 'NAV ADR DISAGREE')).toBeDefined();
  });

  it('votes out a single wrong ADR out of three', () => {
    resetSimulation('cruise');
    const st = s();
    applyFailure(st, 'PITOT1');
    st.altFt += 5000;
    stepAirData(st);
    expect(Math.abs(votedIasKt(st) - st.iasKt)).toBeLessThan(1);
  });
});

describe('engines', () => {
  it('derates the FLEX N1 with the flexible temperature', () => {
    const st = createScenario('takeoff');
    st.oatC = 15;
    st.perf.flexC = 55;
    st.thrustRating = 'FLX';
    const flex = detentN1(st)!;
    st.thrustRating = 'TOGA';
    expect(flex).toBeLessThan(detentN1(st)! - 5);
    expect(detentN1(st)).toBe(maxN1(st.altFt));
  });

  it('shows the FADEC thrust limit: FLX on ground, TOGA, MCT and CLB in flight', () => {
    const st = createScenario('takeoff');
    st.oatC = 15;
    st.perf.flexC = 55;
    st.thrustRating = 'IDLE';
    expect(thrustLimit(st).mode).toBe('FLX');
    st.thrustRating = 'TOGA';
    expect(thrustLimit(st)).toEqual({ mode: 'TOGA', n1: maxN1(st.altFt) });
    const cr = createScenario('cruise');
    cr.thrustRating = 'CL';
    expect(thrustLimit(cr)).toEqual({ mode: 'CLB', n1: climbN1(cr.altFt) });
    cr.thrustRating = 'FLX';
    expect(thrustLimit(cr).mode).toBe('MCT');
  });

  it('only flags N1 above the 104 % red line', () => {
    const st = createScenario('cruise');
    st.engines[0].n1 = 101;
    updateWarnings(st);
    expect(alert(st, 'ENG 1 N1 OVER LIMIT')).toBeUndefined();
    st.engines[0].n1 = 105;
    updateWarnings(st);
    expect(alert(st, 'ENG 1 N1 OVER LIMIT')).toBeDefined();
  });

  it('raises the idle with flaps out in flight (approach idle)', () => {
    const st = createScenario('ils');
    st.flaps = 3;
    expect(approachIdleN1(st)).toBeGreaterThan(idleN1(st.altFt) + 4);
  });

  it('a seized engine spools down and cannot be relit', () => {
    resetSimulation('cruise');
    applyFailure(s(), 'ENG1_SEIZURE');
    runSimulation(10);
    expect(s().engines[0].n2).toBeLessThan(5);
    expect(engineStartReadiness(s(), 0)).toBe('FAILED');
    expect(alert(s(), 'ENG 1 FAIL')).toBeDefined();
  });
});

describe('fuel', () => {
  it('feeds from the center tank first with the slats retracted', () => {
    const st = createScenario('cruise');
    st.systems.fuel.centerKg = 2000;
    const inner = st.systems.fuel.innerLeftKg;
    consumeFuelFromTanks(st, 500, 'left');
    expect(st.systems.fuel.centerKg).toBe(1500);
    expect(st.systems.fuel.innerLeftKg).toBe(inner);
    st.flaps = 1;
    consumeFuelFromTanks(st, 100, 'left');
    expect(st.systems.fuel.innerLeftKg).toBe(inner - 100);
  });

  it('detects a leak with FOB + FU below the initial FOB', () => {
    resetSimulation('cruise');
    applyFailure(s(), 'FUEL_LEAK_L');
    for (let i = 0; i < 1200; i += 1) stepFuelSystem(s(), 1);
    expect(fuelLeakDiscrepancyKg(s())).toBeGreaterThan(500);
    updateWarnings(s());
    expect(alert(s(), 'FUEL LEAK')).toBeDefined();
  });
});

describe('brakes', () => {
  it('a rejected takeoff at 140 kt heats the brakes past the fuse plugs', () => {
    const st = createScenario('takeoff');
    const v = 140 * 0.5144;
    addBrakeEnergy(st, 0.5 * st.grossWeightKg * v * v * 0.85);
    stepHydraulic(st, 0.1);
    expect(st.systems.hyd.brakeTempC).toBeGreaterThan(450);
    addBrakeEnergy(st, 0.5 * st.grossWeightKg * v * v * 0.5);
    stepHydraulic(st, 0.1);
    expect(st.systems.hyd.tirePsi.some((p) => p === 0)).toBe(true);
  });

  it('heats the left wheels more with left differential braking', () => {
    const st = createScenario('takeoff');
    addBrakeEnergy(st, 20e6, 0.8);
    expect(st.systems.hyd.brakeTempsC[0]).toBeGreaterThan(st.systems.hyd.brakeTempsC[3] + 50);
  });
});

describe('weather', () => {
  it('microburst: headwind first, downdraft at the core, tailwind after', () => {
    expect(microburstAt(-1).headwindKt).toBeGreaterThan(20);
    expect(microburstAt(0).downdraftFpm).toBeGreaterThan(1000);
    expect(microburstAt(1).headwindKt).toBeLessThan(-20);
    expect(microburstAt(3).downdraftFpm).toBe(0);
  });

  it('ice accretion raises the VLS', () => {
    const st = createScenario('cruise');
    const clean = vlsKt(st);
    st.iceAccretion = 1;
    expect(vlsKt(st)).toBeGreaterThan(clean * 1.08);
  });

  it('triggers WINDSHEAR on a microburst approach', () => {
    resetSimulation('ils');
    applySimCommand({ type: 'instructor', action: 'schedule', failure: 'WINDSHEAR', trigger: 'NOW' });
    const seen = new Set<string>();
    for (let i = 0; i < 120; i += 1) {
      runSimulation(1);
      seen.add(s().windshear.alert);
      if (s().onGround) break;
    }
    expect(seen.has('AHEAD') || seen.has('WINDSHEAR')).toBe(true);
  });
});

describe('instructor station', () => {
  it('fires a failure armed at V1 and logs it', () => {
    const st = createScenario('takeoff');
    scheduleFailure(st, 'ENG1_FLAMEOUT', 'V1');
    st.engines.forEach((e) => (e.running = true));
    st.iasKt = st.perf.v1 - 5;
    stepInstructor(st);
    expect(st.instructor.pending).toHaveLength(1);
    st.iasKt = st.perf.v1 + 1;
    stepInstructor(st);
    expect(st.instructor.pending).toHaveLength(0);
    expect(st.engines[0].running).toBe(false);
    expect(st.instructor.log.at(-1)?.text).toContain('ENG 1 FLAMEOUT');
  });

  it('samples the flight and exports a CSV', () => {
    resetSimulation('cruise');
    runSimulation(12);
    const csv = debriefCsv(s()).split('\n');
    expect(csv[0]).toBe('t_s,phase,lat,lon,alt_ft,ias_kt,vs_fpm,n1_pct,g,bank_deg');
    expect(csv.length).toBeGreaterThanOrEqual(3);
  });
});

describe('ENG SD fuel used', () => {
  it('splits the fuel burnt between the two engines', () => {
    resetSimulation('cruise');
    runSimulation(60);
    const [e1, e2] = s().engines;
    expect(e1.fuelUsedKg).toBeGreaterThan(0);
    expect(e1.fuelUsedKg + e2.fuelUsedKg).toBeCloseTo(s().fuelUsedKg, 3);
  });
});
