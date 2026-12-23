/** Startup scenarios: runway, cruise, ILS approach. */

import { createInitialState, type AutobrakeMode, type SimState } from '../core/bus';
import { bearingTrue, destinationPoint, distanceNm } from '../core/geo';
import { norm360, roundTo } from '../core/units';
import { createFlightPlan } from '../fmgc/flightPlan';
import { iasToTas, machFromTas, tasFromMach, tasToIas } from '../sim/atmosphere';
import { createEngineState } from '../sim/engines';
import { ADIRS_ALIGN_SECONDS } from '../systems/adirs';
import { setFuelTotal } from '../systems/fuel';
import {
  findIls,
  getRunway,
  nearestAirport,
  type NavAirport,
  type NavIls,
  type NavRunway,
} from '../navdata/database';

function applyPlan(s: SimState): void {
  const plan = createFlightPlan('LFBO', 'LFPG', 35000, '26L');
  s.flightPlan = plan;
  s.radio.nav1Freq = 117.7; // TOU
  s.radio.nav2Freq = 114.5; // LMG
  const ils = findIls('LFPG', '26L');
  s.radio.ilsFreq = ils?.freqMhz ?? 108.35;
  s.fcu.alt = 35000;
  s.fcu.spd = 250;
  s.fcu.spdManaged = true;
  s.perf = {
    v1: 145,
    vr: 150,
    v2: 155,
    flexC: 55,
    vapp: 140,
    transAltFt: 5000,
    costIndex: 30,
    paxCount: 150,
    cargoKg: 2000,
    cgPct: 25,
  };
  s.qnhHpa = 1013;
  s.baroStd = false;
  s.windDirDeg = 275;
  s.windKt = 8;
  s.zeroFuelKg = 57500;
  s.fuelKg = 6500;
  s.fuelUsedKg = 0;
  setFuelTotal(s, 6500);
  s.engines = [createEngineState(20, true), createEngineState(20, true)];
}

function findRunwayPair(
  airport: NavAirport | undefined,
  ident: string,
): NavRunway | undefined {
  if (!airport) return undefined;
  return airport.runways.find((r) => r.ident === ident);
}

export function createScenario(id: string): SimState {
  const s = createInitialState();
  s.scenarioId = id;
  s.paused = false;
  s.timeScale = 1;
  s.time = 0;
  s.startedAt = Date.now();
  s.alerts = {
    apOffAt: 0,
    athrOffAt: 0,
    speedLow: false,
    stall: false,
    overspeed: false,
    hardLandingAt: 0,
    message: null,
    messageAt: 0,
  };

  applyPlan(s);

  if (id === 'cruise') {
    setupCruise(s);
  } else if (id === 'ils') {
    setupIls(s);
  } else if (id === 'cold' || id === 'full') {
    setupColdAndDark(s);
    if (id === 'full') s.mcduMessage = 'FULL FLIGHT — CHECKLIST (K)';
  } else {
    setupTakeoff(s);
  }

  updateInitialDerived(s);
  return s;
}

function setupTakeoff(s: SimState): void {
  const airport = nearestAirport(43.6291, 1.3638, 10)?.airport;
  const rwy = findRunwayPair(airport, '32L') ?? getRunway('LFBO', '32L');
  const lat = rwy?.lat ?? 43.618999;
  const lon = rwy?.lon ?? 1.3721;
  const heading = rwy?.heading ?? 323;
  const elev = rwy?.elevFt ?? 497;

  s.lat = lat;
  s.lon = lon;
  s.altFt = elev;
  s.groundElevFt = elev;
  s.aglFt = 0;
  s.hdgTrueDeg = heading;
  s.trackTrueDeg = heading;
  s.pitchDeg = 0;
  s.bankDeg = 0;
  s.iasKt = 0;
  s.tasKt = 0;
  s.gsKt = 0;
  s.mach = 0;
  s.vsFpm = 0;
  s.onGround = true;
  s.flaps = 1;
  s.gearDown = true;
  s.spoilers = 0;
  s.spoilerArmed = false;
  s.parkingBrake = true;
  s.brake = 0;
  s.throttleLevers = [0, 0];
  s.thrustRating = 'IDLE';
  s.fd = true;
  s.ap1 = false;
  s.ap2 = false;
  s.athr = false;
  s.apStatus = 'OFF';
  s.latMode = null;
  s.latArmed = null;
  s.vertMode = null;
  s.vertArmed = null;
  s.athrMode = 'THR_LVR';
  s.fcu.hdg = roundTo(heading - s.magVarDeg, 1);
  s.fcu.hdgManaged = false;
  s.fcu.alt = 35000;
  s.fcu.altManaged = false;
  s.fcu.vs = 0;
  s.fcu.vsManaged = false;
  s.phase = 'PREFLIGHT';
  s.mcduMessage = 'READY FOR TAKEOFF — Push the thrust levers (TOGA)';
  s.mcduMessageAt = s.startedAt;
  s.alerts.message = 'READY FOR TAKEOFF';
  s.alerts.messageAt = s.startedAt;
}

function setupCruise(s: SimState): void {
  const plan = createFlightPlan('LFBO', 'LFPG', 35000, '26L');
  plan.activeLeg = 3; // AMB
  s.flightPlan = plan;
  const from = plan.legs[2]; // LMG
  const to = plan.legs[3]; // AMB
  const course = bearingTrue(from.lat, from.lon, to.lat, to.lon);
  const legDist = distanceNm(from.lat, from.lon, to.lat, to.lon);
  const pos = destinationPoint(from.lat, from.lon, course, Math.max(1, legDist - 40));
  const mach = 0.78;
  const tas = tasFromMach(mach, 35000);

  s.lat = pos.lat;
  s.lon = pos.lon;
  s.altFt = 35000;
  s.groundElevFt = 0;
  s.aglFt = 35000;
  s.hdgTrueDeg = course;
  s.trackTrueDeg = course;
  s.iasKt = tasToIas(tas, 35000);
  s.tasKt = tas;
  s.mach = mach;
  s.vsFpm = 0;
  s.onGround = false;
  s.flaps = 0;
  s.gearDown = false;
  s.spoilers = 0;
  s.parkingBrake = false;
  s.brake = 0;
  s.throttleLevers = [0.72, 0.72];
  s.thrustRating = 'CL';
  s.fd = true;
  s.ap1 = true;
  s.ap2 = false;
  s.athr = true;
  s.apStatus = 'AP1';
  s.latMode = 'NAV';
  s.latArmed = null;
  s.vertMode = 'ALT';
  s.vertArmed = null;
  s.athrMode = 'MACH';
  s.n1 = 70;
  s.n1Cmd = 70;
  s.engines = [createEngineState(70, true), createEngineState(70, true)];
  s.fcu.alt = 35000;
  s.fcu.altManaged = false;
  s.fcu.spdManaged = true;
  s.fcu.hdgManaged = true;
  s.fcu.hdg = roundTo(course - s.magVarDeg, 1);
  s.systems.press.mode = 'AUTO';
  s.systems.press.cabinAltFt = 7000;
  s.systems.press.targetCabinAltFt = 7000;
  s.systems.press.deltaPsi = 8.96;
  s.systems.press.outflow = 0.6;
  s.systems.press.warning = false;
  s.systems.press.schedule = 'CRZ';
  s.phase = 'CRUISE';
  s.systems.warnings.fwcPhase = 6;
  s.mcduMessage = 'CRUISE — AP1 / NAV / ALT';
  s.mcduMessageAt = s.startedAt;
}

export interface ApproachSetup {
  distanceNm?: number;
  iasKt?: number;
  autobrake?: AutobrakeMode;
  windDirDeg?: number;
  windKt?: number;
}

/** Positions the aircraft on ILS final, landing configuration, AP/ATHR engaged. */
export function applyApproachSetup(
  s: SimState,
  ils: NavIls,
  setup: ApproachSetup = {},
): void {
  const rwy = getRunway(ils.airport, ils.runway);
  if (!rwy) return;
  const course = ils.courseTrue;
  const distanceBefore = setup.distanceNm ?? 10;
  const pos = destinationPoint(rwy.lat, rwy.lon, course + 180, distanceBefore);
  const alt = Math.round(
    rwy.elevFt +
      50 +
      distanceBefore * 6076.12 * Math.tan((ils.gsAngle * Math.PI) / 180),
  );
  const ias = setup.iasKt ?? Math.max(148, s.perf.vapp);
  const tas = iasToTas(ias, alt);

  const plan = createFlightPlan('LFBO', ils.airport, 35000, ils.runway);
  plan.activeLeg = plan.legs.length - 1;
  s.flightPlan = plan;

  s.lat = pos.lat;
  s.lon = pos.lon;
  s.altFt = alt;
  s.groundElevFt = rwy.elevFt;
  s.aglFt = alt - rwy.elevFt;
  s.radioAltFt = alt - rwy.elevFt;
  s.hdgTrueDeg = course;
  s.trackTrueDeg = course;
  s.iasKt = ias;
  s.tasKt = tas;
  s.mach = machFromTas(tas, alt);
  s.vsFpm = -Math.round(
    Math.max(60, ias) * 101.2686 * Math.tan((ils.gsAngle * Math.PI) / 180),
  );
  s.onGround = false;
  s.flaps = 3;
  s.gearDown = true;
  s.spoilers = 0;
  s.parkingBrake = false;
  s.brake = 0;
  s.spoilerArmed = true;
  s.throttleLevers = [0.72, 0.72];
  s.thrustRating = 'CL';
  s.fd = true;
  s.ap1 = true;
  s.ap2 = false;
  s.athr = true;
  s.apStatus = 'AP1';
  s.latMode = 'LOC';
  s.latArmed = null;
  s.vertMode = 'GS';
  s.vertArmed = null;
  s.athrMode = 'SPEED';
  s.n1 = 60;
  s.n1Cmd = 60;
  s.engines = [createEngineState(60, true), createEngineState(60, true)];
  s.fuelKg = 6500;
  s.zeroFuelKg = 57500;
  setFuelTotal(s, 6500);
  s.fcu.alt = 3000;
  s.fcu.altManaged = false;
  s.fcu.spd = ias;
  s.fcu.spdManaged = true;
  s.fcu.hdg = roundTo(course - s.magVarDeg, 1);
  s.fcu.hdgManaged = false;
  s.radio.ilsFreq = ils.freqMhz;
  s.radio.nav1Freq = 117.7;
  s.radio.nav2Freq = 114.5;
  s.perf.vapp = ias;
  s.autolandPhase = 'ARMED';
  s.autolandWarning = false;
  s.autobrake = setup.autobrake ?? 'MED';
  s.autobrakeActive = false;
  s.phase = 'APPROACH';
  s.systems.warnings.fwcPhase = 6;
  s.qnhHpa = 1013;
  s.baroAltFt = alt;
  if (setup.windDirDeg != null) s.windDirDeg = setup.windDirDeg;
  if (setup.windKt != null) s.windKt = setup.windKt;
  s.mcduMessage = `ILS APPROACH ${ils.airport}/${ils.runway} — APPR COUPLED`;
  s.mcduMessageAt = s.startedAt;
}

/** Approach scenario for any ILS in the database (useful for automated flights). */
export function createApproachScenario(ils: NavIls, setup: ApproachSetup = {}): SimState {
  const s = createInitialState();
  s.scenarioId = 'ils';
  s.time = 0;
  s.paused = false;
  s.timeScale = 1;
  s.startedAt = Date.now();
  applyPlan(s);
  applyApproachSetup(s, ils, setup);
  updateInitialDerived(s);
  s.baroAltFt = s.altFt;
  return s;
}

function setupIls(s: SimState): void {
  const ils = findIls('LFPG', '26L');
  if (!ils) {
    setupCruise(s);
    return;
  }
  applyApproachSetup(s, ils, { distanceNm: 10, autobrake: 'MED' });
}

function setupColdAndDark(s: SimState): void {
  setupTakeoff(s);
  const engine = createEngineState(0, false);
  engine.n2 = 0;
  engine.egtC = 15;
  engine.oilPressurePsi = 0;
  engine.oilTempC = 15;
  engine.masterOn = false;
  engine.startValveOpen = false;
  s.engines = [{ ...engine }, { ...engine }];
  s.n1 = 0;
  s.n1Cmd = 0;
  s.thrustLb = 0;
  s.throttleLevers = [0, 0];
  s.thrustRating = 'IDLE';
  s.parkingBrake = true;
  s.flaps = 0;
  s.gearDown = true;
  s.spoilers = 0;
  s.spoilerArmed = false;
  s.fd = false;
  s.ap1 = false;
  s.ap2 = false;
  s.athr = false;
  s.apStatus = 'OFF';
  s.autolandPhase = 'OFF';
  s.autobrake = 'OFF';
  s.latMode = null;
  s.vertMode = null;
  s.phase = 'PREFLIGHT';
  s.systems.warnings.fwcPhase = 1;
  s.systems.electrical = {
    bat1: false,
    bat2: false,
    extPwr: false,
    extPwrAvailable: true,
    gen1: true,
    gen2: true,
    acBusPowered: false,
    dcBusPowered: false,
    batteryVoltage: 0,
    acVoltage: 0,
    frequency: 0,
    apuGenPowered: false,
    gen1Powered: false,
    gen2Powered: false,
    ratDeployed: false,
    ratPowered: false,
    emergencyGenOnline: false,
    acEssPowered: false,
    dcEssPowered: false,
    bat1Ah: 23,
    bat2Ah: 23,
    loadShedActive: false,
    staticInverterOn: false,
    ac1Powered: false,
    ac2Powered: false,
    dc1Powered: false,
    dc2Powered: false,
    dcBatPowered: false,
    busTie: true,
    busTieClosed: false,
    essTrOn: false,
    galyShed: false,
    idgDisc: [false, false],
    idgFault: [false, false],
    idgOilC: [15, 15],
    busFault: [false, false],
  };
  s.systems.apu = {
    masterOn: false,
    starting: false,
    running: false,
    available: false,
    startTimer: 0,
    flap: 0,
    coolTimer: 0,
    rpm: 0,
    egtC: 15,
    bleedOn: false,
    genOn: false,
    fuelFlowKgH: 0,
    fault: false,
  };
  s.systems.air.cockpitC = 19;
  s.systems.air.cabinFwdC = 20;
  s.systems.air.cabinAftC = 20;
  s.systems.air.ductTempC = 19;
  s.systems.air.supply = false;
  s.systems.air.pack1 = true;
  s.systems.air.pack2 = true;
  s.systems.press.mode = 'AUTO';
  s.systems.press.cabinAltFt = 0;
  s.systems.press.deltaPsi = 0;
  s.systems.hyd.green = { pumpOn: false, pressurePsi: 0, reservoirPct: 100, leak: false, pumpRunning: false };
  s.systems.hyd.blue = { pumpOn: false, pressurePsi: 0, reservoirPct: 100, leak: false, pumpRunning: false };
  s.systems.hyd.yellow = { pumpOn: false, pressurePsi: 0, reservoirPct: 100, leak: false, pumpRunning: false };
  s.systems.hyd.ptuOn = true;
  s.systems.hyd.ptuActive = false;
  s.systems.hyd.brakePressurePsi = 0;
  s.systems.hyd.brakeTempC = 20;
  s.systems.hyd.brakeTempsC = [20, 20, 20, 20];
  s.systems.hyd.tirePsi = [200, 200, 200, 200];
  s.systems.hyd.brakeHot = false;
  s.systems.hyd.brakeAccuPsi = 3000;
  s.systems.lights = { nav: false, beacon: false, strobe: false, landing: false, taxi: false, wing: false, seatBelts: false, noSmoking: false };
  s.thsDeg = 0;
  s.systems.warnings.fireTestUntil = 0;
  s.systems.warnings.items = [];
  s.systems.warnings.masterWarning = false;
  s.systems.warnings.masterCaution = false;
  s.systems.warnings.warnAck = false;
  s.systems.warnings.cautAck = false;
  s.systems.warnings.lastKey = '';
  s.systems.warnings.cleared = [];
  s.systems.warnings.ecamStatus = false;
  s.systems.warnings.emerCancActive = false;
  s.systems.warnings.toConfigOk = null;
  s.systems.warnings.toConfigMsg = '';
  s.systems.fuel.pumpLeft = [false, false];
  s.systems.fuel.pumpRight = [false, false];
  s.systems.fuel.pumpCenter = [false, false];
  s.systems.fuel.xFeed = false;
  s.systems.engineMode = 'NORM';
  s.systems.fuel.feedPressureLeft = false;
  s.systems.fuel.feedPressureRight = false;
  s.systems.fuel.lowPressure = true;
  setFuelTotal(s, 6500);
  s.systems.fuel.fuelTempC = 12;
  s.systems.air.wingAntiIce = false;
  s.systems.air.engAntiIce1 = false;
  s.systems.air.engAntiIce2 = false;
  s.systems.air.bleedLeakA = false;
  s.systems.air.bleedLeakB = false;
  s.systems.air.ductOverheat = false;
  s.secFlightPlan = null;
  s.holdIdent = null;
  s.holdActive = false;
  s.holdPhase = 'INBOUND';
  s.holdCourseTrue = null;
  s.holdLegEndT = 0;
  s.weatherPreset = 'CAVOK';
  s.tawsAlert = null;
  s.tcasAlert = null;
  s.tcasRaCmd = null;
  s.traffic = [];
  s.efobKg = 6500;
  s.efobTimeMin = 0;
  s.systems.adirs = [
    { mode: 'OFF', aligned: false, alignRemaining: ADIRS_ALIGN_SECONDS },
    { mode: 'OFF', aligned: false, alignRemaining: ADIRS_ALIGN_SECONDS },
    { mode: 'OFF', aligned: false, alignRemaining: ADIRS_ALIGN_SECONDS },
  ];
  s.qnhHpa = 1013;
  s.baroStd = false;
  s.alerts.message = null;
  s.alerts.messageAt = 0;
  s.mcduMessage = 'COLD AIRCRAFT — OVERHEAD (O) · FAST ALIGN IN IOS (I)';
  s.mcduMessageAt = s.startedAt;
}

function updateInitialDerived(s: SimState): void {
  s.baroAltFt = s.altFt;
  s.magVarDeg = 1.3;
  s.hdgMagDeg = norm360(s.hdgTrueDeg - s.magVarDeg);
  s.trackMagDeg = norm360(s.trackTrueDeg - s.magVarDeg);
  s.nextWpIdent = s.flightPlan.legs[s.flightPlan.activeLeg]?.ident ?? null;
  s.targetSpeedKt = s.fcu.spd;
  s.targetMach = 0.78;
  s.managedSpeedKt = 250;
  s.managedMach = 0.78;
  s.oatC = 15;
  s.windDirDeg = 275;
  s.windKt = 8;
}
