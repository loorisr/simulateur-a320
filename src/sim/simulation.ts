/** Standalone simulation engine, usable in the Web Worker or without a browser. */


import { alertMessage, mcduMessage, restoreState, type SimState } from '../core/bus';
import { clamp, norm360, roundTo } from '../core/units';
import { createScenario } from './scenarios';
import type { SimCommand } from '../worker/protocol';
import { maxN1, stepEngines } from '../sim/engines';
import { handleSystemControl, stepSystems } from '../systems';
import { greenOk, yellowOk } from '../systems/hydraulic';
import { ALPHA_MAX_RATIO, ALPHA_PROT_RATIO, autopilotAvailable } from '../systems/flightControls';
import { votedIasKt } from '../systems/airData';
import { setFuelTotal } from '../systems/fuel';
import { stepWeatherEffects } from './wxEffects';
import { cancelFailure, clearFailures, logEvent, recordTouchdown, scheduleFailure, stepInstructor } from './instructor';
import { manualTrim, speedStabilityFpmPerS, stepPitchTrim } from './pitchTrim';
import { stepFlightModel, runwayFriction } from '../sim/flightModel';
import { updateAdirs } from '../sim/adirs';
import { updateRadioNav } from '../sim/radionav';
import { DEFAULT_WEATHER, WEATHER_PRESETS, atisString, metarString, type Weather, type Wind } from '../sim/weather';
import { stepTraffic } from '../sim/traffic';
import { stepTaws } from '../sim/taws';
import { stepLateralGuidance } from '../autoflight/lateralModes';
import { stepVerticalGuidance } from '../autoflight/verticalModes';
import { AutothrustController, engineN1, thrustRatingFromLever } from '../autoflight/autothrust';
import {
  armAutoland,
  autolandGroundSteer,
  autobrakeBrake,
  disarmAutoland,
} from '../autoflight/autoland';
import {
  managedSpeed,
  targetSpeed as effectiveTargetSpeed,
  todDistanceNm,
  VFE_KT,
  vlsKt,
  vmaxKt,
  vmoKt,
  zeroFuelWeightKg,
} from '../fmgc/performance';
import { computeTod } from '../fmgc/verticalGuidance';
import { updateFlightPhase } from '../fmgc/flightPhase';
import {
  activeCourseTrue,
  activeWaypoint,
  createFlightPlan,
  deleteLeg,
  directTo,
  directToCoordinates,
  distanceToActiveLegNm,
  distanceToDestinationNm,
  etaMinutes,
  insertWaypointByIdent,
} from '../fmgc/flightPlan';
import {
  ILS,
  findAirport,
  findIls,
  findNavaidByFreq,
} from '../navdata/database';
import { findProcedure } from '../fmgc/procedures';


/** Thrust lever position of the CL detent. */
const CL_LEVER = 0.72;

let state: SimState = createScenario('takeoff');
let weather: Weather = {
  ...DEFAULT_WEATHER,
  windSurface: { directionDeg: 275, speedKt: 8 },
};
let axes = { pitch: 0, roll: 0 };
let tillerAxis = 0;
/** Trim wheel held: +1 nose up, -1 nose down. */
let trimAxis = 0;
let brakeAxis = 0;
let manual = { vsFpm: 0, bankDeg: 0 };
let wasOnGround = state.onGround;
/** Last airborne V/S and g, for the touchdown record. */
let lastAirVsFpm = 0;
let lastAirG = 1;
let systemsAccumulator = 0;
let lastRadioAltFt = 99999;
let metarKey = '';
const athr = new AutothrustController();
athr.reset(state.n1);


function message(text: string): void {
  mcduMessage(state, text);
}

function alert(text: string): void {
  alertMessage(state, text);
}

function updateCallouts(): void {
  if (state.onGround) {
    lastRadioAltFt = 0;
    return;
  }
  const approachCallouts =
    state.phase === 'APPROACH' ||
    state.autolandPhase === 'ARMED' ||
    state.autolandPhase === 'LAND' ||
    state.autolandPhase === 'ALIGN' ||
    state.autolandPhase === 'FLARE';
  if (!approachCallouts) {
    lastRadioAltFt = 99999;
    return;
  }
  const ra = state.radioAltFt;
  const thresholds = [1000, 500, 200, 100, 50, 40, 30, 20, 10];
  for (const threshold of thresholds) {
    if (lastRadioAltFt > threshold && ra <= threshold) {
      const text =
        threshold === 200
          ? 'MINIMUM'
          : threshold === 10
            ? 'RETARD'
            : String(threshold);
      state.callout = { text, at: state.time, seq: state.callout.seq + 1 };
      if (threshold === 10) state.throttleLevers = [0, 0];
      break;
    }
  }
  lastRadioAltFt = ra;
}

function syncManualToState(): void {
  manual.vsFpm = state.vsFpm;
  manual.bankDeg = state.bankDeg;
}

function updateManualTargets(dt: number): void {
  if (state.onGround) {
    manual.bankDeg = 0;
    if (
      (state.phase === 'TAKEOFF' || state.phase === 'PREFLIGHT') &&
      state.iasKt >= state.perf.vr - 2 &&
      axes.pitch > 0.05
    ) {
      manual.vsFpm = 700 + axes.pitch * 1500;
    } else {
      manual.vsFpm = 0;
    }
    return;
  }

  const fctl = state.systems.fctl;
  const law = fctl.law;
  // Roll / pitch rates per law, scaled by the hydraulic authority.
  const rollRate = (law === 'NORMAL' || law === 'ALTN' ? 52 : law === 'DIRECT' ? 34 : 12) * fctl.rollAuthority;
  const pitchRate = (law === 'DIRECT' ? 2800 : law === 'MECH' ? 700 : 2300) * fctl.pitchAuthority;
  manual.bankDeg = clamp(manual.bankDeg + axes.roll * rollRate * dt, -67, 67);
  if (Math.abs(axes.pitch) > 0.01) {
    manual.vsFpm = clamp(manual.vsFpm + axes.pitch * pitchRate * dt, -6500, 5500);
  }
  const maxUp = clamp(state.tasKt * 48, 1000, 6000);
  const maxDown = clamp(state.tasKt * 65, 1600, 6500);
  manual.vsFpm = clamp(manual.vsFpm, -maxDown, maxUp);

  // Without autotrim (DIRECT / MECH) the aircraft is speed-stable.
  manual.vsFpm += speedStabilityFpmPerS(state) * dt;

  if (law !== 'NORMAL') {
    state.flareMode = false;
    return;
  }
  // Flare law: below 50 ft the attitude is memorized, then from 30 ft a
  // slight nose-down is introduced: the pilot has to flare.
  if (state.radioAltFt < 50 && state.vsFpm < 0) state.flareMode = true;
  else if (state.radioAltFt > 100) state.flareMode = false;
  if (state.flareMode && state.radioAltFt < 30) manual.vsFpm -= 100 * dt;
  // Normal law protections.
  const vls = vlsKt(state);
  const highSpeed = votedIasKt(state) > vmoKt(state.altFt) + 6 || state.mach > 0.83;
  // Bank: spiral stability back to 33° stick free, 45° in high speed.
  const bankLimitFree = highSpeed ? 0 : 33;
  if (Math.abs(axes.roll) < 0.05 && Math.abs(manual.bankDeg) > bankLimitFree) {
    manual.bankDeg -= Math.sign(manual.bankDeg) * Math.min(Math.abs(manual.bankDeg) - bankLimitFree, 5 * dt);
  }
  manual.bankDeg = clamp(manual.bankDeg, highSpeed ? -45 : -67, highSpeed ? 45 : 67);
  // Pitch attitude: +30° / -15°.
  if (state.pitchDeg > 30) manual.vsFpm = Math.min(manual.vsFpm, state.vsFpm);
  if (state.pitchDeg < -15) manual.vsFpm = Math.max(manual.vsFpm, state.vsFpm);
  // High speed protection: automatic nose-up.
  if (highSpeed) manual.vsFpm = Math.max(manual.vsFpm, state.vsFpm + 1200 * dt);
  // High AOA: stick free holds alpha prot, full back stick stops at alpha max.
  if (state.iasKt < vls * ALPHA_PROT_RATIO && axes.pitch > -0.05) {
    manual.vsFpm = Math.min(manual.vsFpm, state.vsFpm - 600 * dt);
  }
  if (state.iasKt < vls * ALPHA_MAX_RATIO) {
    manual.vsFpm = Math.min(manual.vsFpm, state.vsFpm - 1500 * dt);
  }
}

function refreshTargets(): void {
  const dist = distanceToDestinationNm(state.flightPlan, state.lat, state.lon);
  const managed = managedSpeed(state, state.phase, dist);
  const target = effectiveTargetSpeed(state, managed);
  state.managedSpeedKt = Math.round(managed.iasKt);
  state.managedMach = Math.round(managed.mach * 1000) / 1000;
  // With the flaps out the FMGC never targets more than VFE - 5.
  state.targetSpeedKt = Math.round(state.flaps > 0 ? Math.min(target.iasKt, vmaxKt(state) - 5) : target.iasKt);
  state.targetMach = Math.round(target.mach * 1000) / 1000;
  state.targetIsMach = target.isMach;
}

function updateFmsState(): void {
  const plan = state.flightPlan;
  const wp = activeWaypoint(plan);
  state.distToDestNm = distanceToDestinationNm(plan, state.lat, state.lon);
  state.nextWpIdent = wp?.ident ?? null;
  state.nextWpDistNm = wp ? distanceToActiveLegNm(plan, state.lat, state.lon) : 0;
  state.nextWpCourseTrue = activeCourseTrue(plan);
  state.nextWpAltCstrFt = wp?.altConstraintFt ?? null;
  state.nextWpSpdCstrKt = wp?.speedConstraintKt ?? null;
  state.eteMin = etaMinutes(state.distToDestNm, state.gsKt);
  // EFOB: remaining trip minus current fuel burn estimate.
  const tripPerNm = 6.5;
  const remainingTrip = state.distToDestNm * tripPerNm;
  state.efobKg = Math.max(0, Math.round(state.fuelKg - remainingTrip));
  state.efobTimeMin = state.gsKt > 60 ? Math.round((state.efobKg / Math.max(1, state.engines.reduce((a, e) => a + e.fuelFlowKgH, 0))) * 60) : 0;

  let todTarget = state.fcu.alt;
  if (
    state.scenarioId === 'cruise' &&
    state.phase === 'CRUISE' &&
    state.fcu.alt > state.altFt - 1000
  ) {
    todTarget = 3000;
  }
  const tod = computeTod(plan, state, todTarget);
  state.tdDistNm = tod.distNm;
  state.tdLat = tod.lat;
  state.tdLon = tod.lon;
  // METAR/ATIS (training strings): rebuilt only when the weather or the destination changes.
  const dest = state.flightPlan.destination || 'LFPG';
  const rwy = state.flightPlan.arrivalRunway || '26L';
  const key = `${dest}/${rwy}`;
  if (state.weather !== weather || key !== metarKey || !state.metar) {
    if (state.weather !== weather) {
      // Presets and instructor alike: OAT follows the surface temperature (sea-level reference).
      state.isaDevC = weather.surfaceTempC - 15;
    }
    state.weather = weather;
    metarKey = key;
    state.metar = metarString(dest, weather);
    state.atis = atisString(dest, rwy, weather);
  }
}

function autoTransitions(): void {
  const apOn = state.ap1 || state.ap2;

  // Managed profile demo: at the T/D, the FMGC starts the descent to 3000 ft.
  if (
    state.scenarioId === 'cruise' &&
    state.phase === 'CRUISE' &&
    apOn &&
    state.fcu.alt >= state.altFt - 1000
  ) {
    const dist = distanceToDestinationNm(state.flightPlan, state.lat, state.lon);
    const tod = todDistanceNm(state.altFt, 3000);
    if (dist <= tod) {
      state.fcu.alt = 3000;
      state.fcu.altManaged = true;
      state.phase = 'DESCENT';
      state.vertMode = 'DES';
      state.vertArmed = null;
      message('T/D — MANAGED DESCENT TO 3000 FT');
    }
  }

  if (wasOnGround && !state.onGround) {
    state.phase = 'CLIMB';
    state.parkingBrake = false;
    if (state.fd) {
      state.latMode = 'RWY';
      state.vertMode = 'SRS';
      state.latArmed = null;
      state.vertArmed = null;
    }
    message('TAKEOFF — POSITIVE RATE, CLIMB');
    logEvent(state, `LIFTOFF ${Math.round(state.iasKt)} KT`);
  }

  if (!wasOnGround && state.onGround) {
    recordTouchdown(state, lastAirVsFpm, Math.max(lastAirG, 1 + Math.abs(lastAirVsFpm) / 1200));
    if (state.crashed) {
      state.ap1 = false;
      state.ap2 = false;
      state.apStatus = 'OFF';
      state.athr = false;
      state.throttleLevers = [0, 0];
      state.autolandPhase = 'OFF';
      state.autolandWarning = false;
      state.phase = 'DONE';
      state.alerts.stall = false;
      logEvent(state, `CRASH — ${state.crashed}`);
      message(`CRASH — ${state.crashed}`);
      wasOnGround = true;
      return;
    }
    const autolandTouchdown =
      state.autolandPhase === 'LAND' ||
      state.autolandPhase === 'ALIGN' ||
      state.autolandPhase === 'FLARE' ||
      state.autolandPhase === 'ROLL_OUT';
    state.phase = 'DONE';
    state.autobrakeActive = state.autobrake !== 'OFF' && state.gearDown;
    if (autolandTouchdown) {
      state.autolandPhase = 'ROLL_OUT';
      state.vertMode = 'ROLL_OUT';
      state.vertArmed = null;
      state.latMode = 'LOC';
      state.latArmed = null;
      state.autolandWarning = false;
      if (state.spoilerArmed) state.spoilers = 1;
      message('ROLL OUT — AUTOMATIC BRAKING');
    } else {
      // Manual touchdown: the AP and A/THR disconnect.
      state.ap1 = false;
      state.ap2 = false;
      state.apStatus = 'OFF';
      state.athr = false;
      state.throttleLevers = [0, 0];
      state.vertMode = null;
      state.vertArmed = null;
      state.latMode = null;
      state.latArmed = null;
      state.autolandPhase = 'OFF';
      if (state.spoilerArmed) state.spoilers = 1;
      syncManualToState();
      message(
        !state.gearDown
          ? 'GEAR UP LANDING — ENGINES DESTROYED'
          : state.autobrakeActive
            ? `TOUCHDOWN — AUTOBRAKE ${state.autobrake}`
            : 'TOUCHDOWN — BRAKE (B)',
      );
      if (!state.gearDown) {
        alert('GEAR UP LANDING');
        logEvent(state, 'GEAR UP LANDING');
      }
    }
  }

  if (
    !state.onGround &&
    state.aglFt > 500 &&
    state.vertMode === 'SRS' &&
    state.phase !== 'GO_AROUND'
  ) {
    state.vertMode = state.fcu.alt > state.altFt + 100 ? 'CLB' : 'ALT';
    // Thrust reduction: with the A/THR armed the levers come back to CL.
    if (state.athr) state.throttleLevers = state.throttleLevers.map((l) => Math.min(l, CL_LEVER)) as [number, number];
    state.latMode = state.fcu.hdgManaged
      ? 'NAV'
      : state.fcu.hdgIsTrk
        ? 'TRK'
        : 'HDG';
    if (!state.fcu.hdgManaged && state.latMode === 'HDG') {
      state.fcu.hdg = roundTo(state.hdgMagDeg, 1);
    }
  }

  if (
    state.phase === 'DESCENT' &&
    apOn &&
    state.vertMode !== 'DES' &&
    state.vertMode !== 'OP_DES' &&
    state.vertMode !== 'GS' &&
    state.fcu.alt < state.altFt - 400 &&
    (state.fcu.altManaged || state.scenarioId === 'cruise')
  ) {
    state.vertMode = 'DES';
    state.vertArmed = null;
    message('T/D — MANAGED DESCENT');
  }

  if (state.phase === 'APPROACH' && !state.onGround) {
    const dest = state.flightPlan.destination;
    const ils = ILS.find((i) => i.airport === dest);
    if (ils && Math.abs(state.radio.ilsFreq - ils.freqMhz) > 0.001 && state.radio.ilsFreq === 0) {
      state.radio.ilsFreq = ils.freqMhz;
    }
  }

  wasOnGround = state.onGround;
}

function step(dt: number): void {
  if (state.crashed) return;
  state.time += dt;
  refreshTargets();

  let latCmd = state.fdBankCmdDeg;
  let vsCmd = state.fdVsCmdFpm;
  let latHasCommand = false;
  let vertHasCommand = false;

  if (state.fd) {
    const lat = stepLateralGuidance(state);
    state.latMode = lat.mode;
    state.latArmed = lat.armed;
    state.fdBankCmdDeg = lat.bankCmdDeg;
    latCmd = lat.bankCmdDeg;
    latHasCommand = lat.hasCommand;

    const vert = stepVerticalGuidance(state, state.targetSpeedKt);
    state.vertMode = vert.mode;
    state.vertArmed = vert.armed;
    state.fdVsCmdFpm = vert.vsCmdFpm;
    vsCmd = vert.vsCmdFpm;
    vertHasCommand = vert.hasCommand;
  }

  // Loss of normal law (or of the FACs / ELACs) disconnects the autopilot.
  if ((state.ap1 || state.ap2) && !autopilotAvailable(state)) disconnectAp('AP OFF — F/CTL');

  const apOn = state.ap1 || state.ap2;
  if (apOn) {
    if (!latHasCommand) latCmd = 0;
    if (!vertHasCommand) vsCmd = 0;
  } else {
    updateManualTargets(dt);
    latCmd = manual.bankDeg;
    vsCmd = manual.vsFpm;
  }

  if (trimAxis !== 0) manualTrim(state, trimAxis, dt);
  stepPitchTrim(state, dt);
  if (state.onGround) state.flareMode = false;

  state.thrustRating = thrustRatingFromLever(Math.max(...state.throttleLevers));
  const athrResult = athr.step(state, state.targetSpeedKt, state.targetIsMach, dt);
  state.athrMode = athrResult.mode;
  let n1Targets = state.throttleLevers.map((lever) => engineN1(state, athrResult, lever));
  if (state.systems.fctl.alphaFloor) {
    // A.FLOOR: TOGA thrust whatever the A/THR state.
    state.athrMode = 'A_FLOOR';
    n1Targets = n1Targets.map(() => maxN1(state.altFt));
  }
  stepEngines(state, dt, n1Targets[0], n1Targets[1]);

  systemsAccumulator += dt;
  while (systemsAccumulator >= 0.1) {
    stepSystems(state, 0.1);
    systemsAccumulator -= 0.1;
  }

  let steerInput: number | undefined;
  if (state.onGround) {
    state.brake = clamp(brakeAxis, 0, 1);
    if (state.autolandPhase === 'ROLL_OUT') {
      steerInput = autolandGroundSteer(state);
    }
    if (state.autobrakeActive && (brakeAxis > 0.1 || Math.max(...state.throttleLevers) > 0.1)) {
      state.autobrakeActive = false;
      message('AUTOBRAKE OFF — PILOT ACTION');
    }
    if (state.autobrakeActive) {
      const autoBrake = autobrakeBrake(state.autobrake, state.iasKt, runwayFriction(state.runwayCond));
      // Holds the aircraft once stopped, until the pilot takes over.
      state.brake = Math.max(state.brake, state.iasKt < 5 ? 1 : autoBrake);
    }
    if (state.brake > 0.05) state.parkingBrake = false;
  }

  if (!state.onGround) {
    lastAirVsFpm = state.vsFpm;
    lastAirG = state.gLoad;
  }
  stepFlightModel(state, dt, {
    vsFpm: vsCmd,
    bankDeg: latCmd,
    pitchInput: axes.pitch,
    rollInput: axes.roll,
    // Nose wheel steering is powered by the yellow circuit.
    steerInput: yellowOk(state) ? steerInput : 0,
    tillerInput: yellowOk(state) ? tillerAxis : 0,
  });

  updateAdirs(state, weather);
  stepWeatherEffects(state, weather, dt);
  stepInstructor(state);
  updateRadioNav(state);
  updateCallouts();
  stepTraffic(state, dt);
  stepTaws(state);

  updateFlightPhase(state);
  autoTransitions();
  updateFmsState();

  if (state.phase === 'APPROACH' && state.flaps < 2 && !state.onGround) {
    if (state.distToDestNm < 18 && state.iasKt > 220) {
      alert('CONFIGURE THE APPROACH');
    }
  }
}

function rebuildPlan(
  origin: string,
  destination: string,
  cruiseAltFt: number,
  arrivalRunway: string | null,
  sid: string | null = null,
  star: string | null = null,
  successMessage?: string,
): void {
  const oldActive = activeWaypoint(state.flightPlan)?.ident ?? null;
  const plan = createFlightPlan(
    origin,
    destination,
    cruiseAltFt,
    arrivalRunway,
    sid,
    star,
  );
  if (plan.legs.length < 2) {
    message('UNKNOWN AIRPORT');
    return;
  }
  if (state.onGround && state.phase === 'PREFLIGHT') {
    plan.activeLeg = Math.min(1, Math.max(0, plan.legs.length - 1));
  } else if (oldActive) {
    const idx = plan.legs.findIndex((leg) => leg.ident === oldActive);
    if (idx >= 0) plan.activeLeg = idx;
  }
  state.flightPlan = plan;
  state.fcu.alt = cruiseAltFt;
  syncIls();
  message(successMessage ?? `PLAN ${plan.origin}/${plan.destination} LOADED`);
  updateFmsState();
}

function syncIls(): void {
  const plan = state.flightPlan;
  const airport = findAirport(plan.destination);
  if (!airport) return;
  let runway = plan.arrivalRunway;
  if (!runway) {
    const ils = ILS.find((i) => i.airport === plan.destination);
    if (ils) {
      runway = ils.runway;
      plan.arrivalRunway = runway;
    }
  }
  if (!runway) return;
  const ils = findIls(plan.destination, runway);
  if (ils) {
    state.radio.ilsFreq = ils.freqMhz;
    state.radio.ilsIdent = `${plan.destination} ${runway}`;
    state.radio.ilsAirport = plan.destination;
    state.radio.ilsRunway = runway;
    state.radio.ilsCourseTrue = ils.courseTrue;
    state.radio.ilsGsAngle = ils.gsAngle;
    // Simplified CAT: major hubs CAT III, others CAT I.
    state.radio.ilsCat = plan.destination === 'LFPG' || plan.destination === 'LFBO' ? 'III' : 'I';
  }
}

function engageAp(which: 1 | 2): void {
  if (state.onGround) {
    message('AP AVAILABLE IN FLIGHT');
    return;
  }
  if (!autopilotAvailable(state)) {
    message('AP UNAVAILABLE — F/CTL');
    return;
  }
  state.fd = true;
  if (which === 1) state.ap1 = true;
  else state.ap2 = true;
  state.apStatus = state.ap1 && state.ap2 ? 'AP1+2' : state.ap1 ? 'AP1' : 'AP2';
  state.alerts.apOffAt = 0;
  syncManualToState();
  athr.reset(state.n1);

  if (
    state.latMode == null ||
    state.latMode === 'RWY' ||
    state.latMode === 'GA_TRK'
  ) {
    state.latMode = state.fcu.hdgManaged
      ? 'NAV'
      : state.fcu.hdgIsTrk
        ? 'TRK'
        : 'HDG';
    state.latArmed = null;
  }

  if (state.vertMode == null || state.vertMode === 'SRS' || state.vertMode === 'ALT_CPT') {
    if (state.fcu.alt > state.altFt + 150) {
      state.vertMode = state.fcu.altManaged ? 'CLB' : 'OP_CLB';
    } else if (state.fcu.alt < state.altFt - 150) {
      state.vertMode = state.fcu.altManaged ? 'DES' : 'OP_DES';
    } else {
      state.vertMode = 'ALT_CPT';
    }
    state.vertArmed = null;
  }
  message(`AP${which} ENGAGED`);
}

function disconnectAp(reason = 'AP OFF'): void {
  const wasOn = state.ap1 || state.ap2;
  const below200 = !state.onGround && state.radioAltFt < 200;
  state.ap1 = false;
  state.ap2 = false;
  state.apStatus = 'OFF';
  if (state.autolandPhase !== 'OFF') {
    state.autolandPhase = 'OFF';
    state.autolandWarning = below200;
    state.vertMode = null;
    state.vertArmed = null;
    state.latMode = null;
    state.latArmed = null;
  }
  if (wasOn) {
    state.alerts.apOffAt = state.time;
    message(reason);
  }
  syncManualToState();
}

function armApproach(): void {
  if (state.onGround) {
    message('APPROACH UNAVAILABLE ON GROUND');
    return;
  }
  syncIls();
  if (!findIls(state.flightPlan.destination, state.flightPlan.arrivalRunway ?? '')) {
    message('NO ILS FOR THE DESTINATION');
    return;
  }
  state.fd = true;
  // After a go-around, a new approach activates the approach phase again.
  if (state.phase === 'CLIMB') state.phase = 'APPROACH';
  state.latArmed = 'LOC';
  state.vertArmed = 'GS';
  if (state.fcu.alt > 5000) state.fcu.alt = 3000;
  state.fcu.altManaged = false;
  if (state.radio.locValid && Math.abs(state.radio.locDots) <= 1.5) {
    state.latMode = 'LOC';
    state.latArmed = null;
  }
  if (state.radio.gsValid && Math.abs(state.radio.gsDots) <= 1.3) {
    state.vertMode = 'GS';
    state.vertArmed = null;
  }
  armAutoland(state);
  message(
    state.autolandPhase === 'ARMED'
      ? 'APPR ARMED — LOC AND G/S — AUTOLAND'
      : 'APPR ARMED — LOC AND G/S',
  );
}

/** Payload entry (PERF or LOAD page): clamps it and updates ZFW / gross weight. */
function setLoadField(field: 'pax' | 'cargo' | 'cg', value: number): void {
  const perf = state.perf;
  if (field === 'pax') perf.paxCount = clamp(Math.round(value), 0, 190);
  if (field === 'cargo') perf.cargoKg = clamp(Math.round(value), 0, 10000);
  if (field === 'cg') perf.cgPct = clamp(Math.round(value * 10) / 10, 15, 40);
  state.zeroFuelKg = zeroFuelWeightKg(perf.paxCount, perf.cargoKg);
  state.grossWeightKg = state.zeroFuelKg + state.fuelKg;
}

function handleFcu(control: string, action: string): void {
  const s = state;
  switch (control) {
    case 'spd': {
      if (action === 'push') {
        s.fcu.spdManaged = true;
        message('SPD MANAGED');
        break;
      }
      if (action === 'pull') {
        s.fcu.spdManaged = false;
        if (s.fcu.spdIsMach) {
          s.fcu.spd = Math.round(s.targetMach * 100) / 100;
        } else {
          s.fcu.spd = Math.round(s.targetSpeedKt);
        }
        message('SPD SELECTED');
        break;
      }
      if (s.fcu.spdManaged) {
        s.fcu.spdManaged = false;
        if (s.fcu.spdIsMach) s.fcu.spd = Math.round(s.targetMach * 100) / 100;
        else s.fcu.spd = Math.round(s.targetSpeedKt);
      }
      if (s.fcu.spdIsMach) {
        const delta = action === 'up' ? 0.01 : -0.01;
        s.fcu.spd = clamp(Math.round((s.fcu.spd + delta) * 100) / 100, 0.5, 0.85);
      } else {
        const delta = action === 'up' ? 1 : -1;
        s.fcu.spd = clamp(Math.round(s.fcu.spd + delta), 100, 350);
      }
      break;
    }
    case 'hdg': {
      if (action === 'push') {
        disarmAutoland(s);
        s.fcu.hdgManaged = true;
        s.fd = true;
        if (s.ap1 || s.ap2 || s.fd) {
          if (s.latMode === 'LOC' || s.latArmed === 'LOC') {
            s.latMode = s.fcu.hdgIsTrk ? 'TRK' : 'HDG';
          }
          if (s.latMode === 'NAV') {
            s.latArmed = null;
          } else {
            s.latArmed = 'NAV';
          }
          s.vertArmed = s.vertArmed === 'GS' ? null : s.vertArmed;
          message('NAV MANAGED');
        }
        break;
      }
      if (action === 'pull') {
        disarmAutoland(s);
        s.fcu.hdgManaged = false;
        s.fcu.hdg = Math.round(s.hdgMagDeg);
        if (s.ap1 || s.ap2 || s.fd) {
          s.latMode = s.fcu.hdgIsTrk ? 'TRK' : 'HDG';
          s.latArmed = null;
        }
        message(s.fcu.hdgIsTrk ? 'TRK SELECTED' : 'HDG SELECTED');
        break;
      }
      s.fcu.hdgManaged = false;
      const delta = action === 'up' ? 1 : -1;
      s.fcu.hdg = norm360(Math.round(s.fcu.hdg + delta));
      if (s.ap1 || s.ap2) {
        s.latMode = s.fcu.hdgIsTrk ? 'TRK' : 'HDG';
        s.latArmed = null;
      }
      break;
    }
    case 'alt': {
      if (action === 'up' || action === 'down') {
        const step = s.fcu.alt >= 10000 ? 1000 : 100;
        s.fcu.alt = clamp(
          Math.round((s.fcu.alt + (action === 'up' ? step : -step)) / 100) * 100,
          0,
          41000,
        );
        break;
      }
      s.fd = true;
      if (action === 'push') {
        s.fcu.altManaged = true;
        if (!s.ap1 && !s.ap2) {
          message('ALT MANAGED');
          break;
        }
        if (s.fcu.alt > s.altFt + 120) {
          s.vertMode = 'CLB';
          s.vertArmed = null;
        } else if (s.fcu.alt < s.altFt - 120) {
          s.vertMode = 'DES';
          s.vertArmed = null;
        } else {
          s.vertMode = 'ALT';
          s.vertArmed = null;
        }
        message('ALT MANAGED');
      } else {
        s.fcu.altManaged = false;
        if (s.ap1 || s.ap2) {
          if (s.fcu.alt > s.altFt + 120) s.vertMode = 'OP_CLB';
          else if (s.fcu.alt < s.altFt - 120) s.vertMode = 'OP_DES';
          else s.vertMode = 'ALT';
          s.vertArmed = null;
        }
        message('ALT SELECTED');
      }
      break;
    }
    case 'vs': {
      if (action === 'push') {
        s.fcu.vsManaged = true;
        s.fd = true;
        if (s.ap1 || s.ap2) {
          if (s.fcu.alt > s.altFt + 120) s.vertMode = 'CLB';
          else if (s.fcu.alt < s.altFt - 120) s.vertMode = 'DES';
          else s.vertMode = 'ALT_CPT';
          s.vertArmed = null;
        }
        message('V/S MANAGED');
        break;
      }
      if (action === 'pull') {
        s.fcu.vsManaged = false;
        s.fcu.vsIsFpa = false;
        if (s.ap1 || s.ap2) {
          s.vertMode = 'VS';
          s.vertArmed = null;
        }
        message('V/S SELECTED');
        break;
      }
      s.fcu.vsManaged = false;
      if (s.fcu.vsIsFpa) {
        const delta = action === 'up' ? 0.1 : -0.1;
        s.fcu.vs = clamp(Math.round((s.fcu.vs + delta) * 10) / 10, -9.9, 9.9);
      } else {
        const step = Math.abs(s.fcu.vs) >= 1000 ? 500 : 100;
        s.fcu.vs = clamp(s.fcu.vs + (action === 'up' ? step : -step), -6000, 4000);
      }
      if (s.ap1 || s.ap2) {
        s.vertMode = 'VS';
        s.vertArmed = null;
      }
      break;
    }
    case 'baro': {
      if (action === 'std') {
        s.baroStd = !s.baroStd;
        if (s.baroStd) s.qnhHpa = 1013;
      } else if (action === 'up' || action === 'down') {
        s.baroStd = false;
        s.qnhHpa = clamp(s.qnhHpa + (action === 'up' ? 1 : -1), 950, 1050);
      }
      break;
    }
  }
}

/** RTO: levers back to idle above 72 kt with MAX armed brakes at once. */
function rejectTakeoff(): void {
  if (state.phase !== 'TAKEOFF' || !state.onGround || state.iasKt < 72) return;
  if (state.spoilerArmed) state.spoilers = 1;
  if (state.autobrake !== 'MAX') return;
  state.autobrakeActive = true;
  message('REJECTED TAKEOFF — AUTOBRAKE MAX');
}

/** Slats on GREEN/BLUE, flaps on GREEN/YELLOW: one pair is enough to move. */
function flapsHydOk(s: SimState): boolean {
  return greenOk(s) || yellowOk(s) || s.systems.hyd.blue.pressurePsi > 1450;
}

function handleConfig(action: string, autobrake?: import('../core/bus').AutobrakeMode): void {
  const s = state;
  switch (action) {
    case 'flapsDown': {
      if (!flapsHydOk(s)) {
        message('HYD — FLAPS UNAVAILABLE');
        break;
      }
      if (s.flaps >= 4) break;
      if (s.iasKt > VFE_KT[s.flaps + 1] + 10) {
        message('VFE EXCEEDED — RETRACT FLAPS');
        break;
      }
      s.flaps += 1;
      message(`FLAPS ${s.flaps}`);
      break;
    }
    case 'flapsUp': {
      if (!flapsHydOk(s)) {
        message('HYD — FLAPS UNAVAILABLE');
        break;
      }
      if (s.flaps <= 0) break;
      s.flaps -= 1;
      message(`FLAPS ${s.flaps}`);
      break;
    }
    case 'gear': {
      if (s.onGround) {
        message('GEAR LEVER LOCKED ON GROUND');
        break;
      }
      // Retraction needs GREEN; extension falls back on gravity.
      if (s.gearDown && !greenOk(s)) {
        message('HYD G LO — GEAR RETRACTION UNAVAILABLE');
        break;
      }
      if (!s.gearDown && !greenOk(s)) message('GRAVITY GEAR EXTENSION');
      if (!s.gearDown && s.iasKt > 250) {
        message('TOO FAST TO EXTEND GEAR');
        break;
      }
      s.gearDown = !s.gearDown;
      message(s.gearDown ? 'GEAR DOWN' : 'GEAR UP');
      break;
    }
    case 'spoilers':
      s.spoilers = s.spoilers > 0 ? 0 : 1;
      break;
    case 'spoilersArm':
      s.spoilerArmed = !s.spoilerArmed;
      message(s.spoilerArmed ? 'SPOILERS ARMED' : 'SPOILERS DISARMED');
      break;
    case 'spoilersDisarm':
      s.spoilerArmed = false;
      s.spoilers = 0;
      break;
    case 'parkingBrake':
      s.parkingBrake = !s.parkingBrake;
      if (s.parkingBrake) {
        s.brake = 0;
        s.autobrakeActive = false;
      }
      message(s.parkingBrake ? 'PARKING BRAKE ON' : 'PARKING BRAKE OFF');
      break;
    case 'reversers': {
      if (!s.onGround) {
        message('REVERSERS — ON GROUND ONLY');
        break;
      }
      if (!s.engines.some((eng) => eng.running)) {
        message('REVERSERS — ENGINES STOPPED');
        break;
      }
      s.reverserDeployed = !s.reverserDeployed;
      if (s.reverserDeployed) {
        s.athr = false;
        s.throttleLevers = [0, 0];
        message('REVERSERS DEPLOYED — DECELERATION');
        rejectTakeoff();
      } else {
        message('REVERSERS STOWED');
      }
      break;
    }
    case 'autobrake':
      s.autobrake = autobrake ?? 'OFF';
      s.autobrakeActive = false;
      message(`AUTOBRAKE ${s.autobrake}`);
      break;
  }
}

function parseIdent(value: string | undefined): string {
  return (value ?? '').trim().toUpperCase();
}

function handleMcdu(cmd: Extract<SimCommand, { type: 'mcdu' }>): void {
  const s = state;
  switch (cmd.action) {
    case 'init': {
      const origin = parseIdent(cmd.origin ?? s.flightPlan.origin);
      const destination = parseIdent(cmd.destination ?? s.flightPlan.destination);
      const cruise = cmd.value ?? s.flightPlan.cruiseAltFt;
      const arrival =
        destination === s.flightPlan.destination ? s.flightPlan.arrivalRunway : null;
      rebuildPlan(
        origin,
        destination,
        cruise,
        arrival,
        s.flightPlan.sid,
        s.flightPlan.star,
      );
      break;
    }
    case 'setCruiseAlt': {
      // Accepts a flight level (350) or feet (35000).
      const value = cmd.value ?? 350;
      const alt = clamp(Math.round(value > 1000 ? value : value * 100), 5000, 41000);
      s.flightPlan.cruiseAltFt = alt;
      if (s.onGround) s.fcu.alt = alt;
      message(`CRUISE ALT FL${Math.round(alt / 100)}`);
      break;
    }
    case 'insertWaypoint': {
      const ident = parseIdent(cmd.ident);
      const leg = insertWaypointByIdent(s.flightPlan, ident, cmd.index ?? s.flightPlan.activeLeg);
      if (leg) message(`${leg.ident} INSERTED`);
      else message('UNKNOWN WAYPOINT');
      updateFmsState();
      break;
    }
    case 'directTo': {
      const ident = parseIdent(cmd.ident);
      if (directTo(s.flightPlan, ident)) {
        message(`DIRECT ${ident}`);
      } else {
        message('DIRECT NOT POSSIBLE');
      }
      updateFmsState();
      break;
    }
    case 'deleteLeg': {
      if (deleteLeg(s.flightPlan, cmd.index ?? -1)) message('WAYPOINT DELETED');
      else message('DELETE NOT POSSIBLE');
      updateFmsState();
      break;
    }
    case 'directToPoint': {
      const leg = directToCoordinates(s.flightPlan, cmd.lat ?? NaN, cmd.lon ?? NaN);
      if (leg) message('DIRECT TO MAP POINT');
      else message('DIRECT TO MAP NOT POSSIBLE');
      updateFmsState();
      break;
    }
    case 'setArrival': {
      const runway = cmd.runway ?? null;
      rebuildPlan(
        s.flightPlan.origin,
        s.flightPlan.destination,
        s.flightPlan.cruiseAltFt,
        runway,
        s.flightPlan.sid,
        s.flightPlan.star,
        runway ? `RUNWAY ${runway} SELECTED` : 'RUNWAY CLEARED',
      );
      break;
    }
    case 'setSid': {
      const sid = parseIdent(cmd.ident ?? '');
      if (sid && !findProcedure(sid, 'SID')) {
        message('UNKNOWN SID');
        break;
      }
      rebuildPlan(
        s.flightPlan.origin,
        s.flightPlan.destination,
        s.flightPlan.cruiseAltFt,
        s.flightPlan.arrivalRunway,
        sid || null,
        s.flightPlan.star,
        sid ? `SID ${sid} LOADED` : 'SID CLEARED',
      );
      break;
    }
    case 'setStar': {
      const star = parseIdent(cmd.ident ?? '');
      if (star && !findProcedure(star, 'STAR')) {
        message('UNKNOWN STAR');
        break;
      }
      rebuildPlan(
        s.flightPlan.origin,
        s.flightPlan.destination,
        s.flightPlan.cruiseAltFt,
        s.flightPlan.arrivalRunway,
        s.flightPlan.sid,
        star || null,
        star ? `STAR ${star} LOADED` : 'STAR CLEARED',
      );
      break;
    }
    case 'setPerf': {
      const field = cmd.field;
      const value = cmd.value ?? 0;
      if (!field) break;
      if (field === 'v1') s.perf.v1 = clamp(Math.round(value), 100, 180);
      if (field === 'vr') s.perf.vr = clamp(Math.round(value), 100, 190);
      if (field === 'v2') s.perf.v2 = clamp(Math.round(value), 110, 200);
      if (field === 'flex') s.perf.flexC = clamp(Math.round(value), 40, 70);
      if (field === 'vapp') s.perf.vapp = clamp(Math.round(value), 115, 180);
      if (field === 'transAlt') s.perf.transAltFt = clamp(Math.round(value), 3000, 18000);
      if (field === 'costIndex') s.perf.costIndex = clamp(Math.round(value), 0, 100);
      if (field === 'pax' || field === 'cargo' || field === 'cg') setLoadField(field, value);
      message('PERF SAVED');
      break;
    }
    case 'setQnh': {
      s.qnhHpa = clamp(Math.round(cmd.value ?? 1013), 950, 1050);
      s.baroStd = false;
      message(`QNH ${s.qnhHpa}`);
      break;
    }
    case 'setRadio': {
      const radio = cmd.radio;
      const value = cmd.value ?? 0;
      if (radio === 'nav1') {
        s.radio.nav1Freq = value;
        message(findNavaidByFreq(value, s.lat, s.lon) ? `VOR1 ${findNavaidByFreq(value, s.lat, s.lon)?.ident}` : 'VOR1 SET');
      } else if (radio === 'nav2') {
        s.radio.nav2Freq = value;
        message(findNavaidByFreq(value, s.lat, s.lon) ? `VOR2 ${findNavaidByFreq(value, s.lat, s.lon)?.ident}` : 'VOR2 SET');
      } else if (radio === 'ils') {
        s.radio.ilsFreq = value;
        const ils = ILS.find((i) => Math.abs(i.freqMhz - value) < 0.006);
        message(ils ? `ILS ${ils.airport}/${ils.runway}` : 'UNKNOWN ILS');
      }
      break;
    }
    case 'hold': {
      const ident = parseIdent(cmd.ident ?? s.nextWpIdent ?? '');
      const idx = s.flightPlan.legs.findIndex((l) => l.ident === ident);
      if (idx >= 0) {
        s.flightPlan.legs[idx] = { ...s.flightPlan.legs[idx], hold: true };
        s.holdIdent = ident;
        s.holdActive = true;
        s.holdPhase = 'INBOUND';
        s.holdCourseTrue = null;
        s.holdLegEndT = 0;
        message(`HOLD AT ${ident}`);
      } else {
        message('HOLD NOT POSSIBLE');
      }
      updateFmsState();
      break;
    }
    case 'holdClear': {
      if (s.holdIdent) {
        const idx = s.flightPlan.legs.findIndex((l) => l.ident === s.holdIdent);
        if (idx >= 0) s.flightPlan.legs[idx] = { ...s.flightPlan.legs[idx], hold: false };
      }
      s.holdIdent = null;
      s.holdActive = false;
      message('HOLD CLEARED');
      break;
    }
    case 'secCopy': {
      s.secFlightPlan = { ...s.flightPlan, legs: s.flightPlan.legs.map((l) => ({ ...l })) };
      message('SEC F-PLN COPIED');
      break;
    }
    case 'secSwap': {
      if (!s.secFlightPlan) {
        message('NO SEC F-PLN');
        break;
      }
      const tmp = s.flightPlan;
      s.flightPlan = s.secFlightPlan;
      s.secFlightPlan = tmp;
      message('SEC / ACTIVE SWAPPED');
      updateFmsState();
      break;
    }
    case 'secErase': {
      if (!s.secFlightPlan) {
        message('NO SEC F-PLN');
        break;
      }
      s.secFlightPlan = null;
      message('SEC F-PLN ERASED');
      break;
    }
    case 'setConstraint': {
      const idx = cmd.index ?? -1;
      const leg = s.flightPlan.legs[idx];
      if (!leg) {
        message('CSTR NOT POSSIBLE');
        break;
      }
      if (cmd.altFt !== undefined) {
        leg.altConstraintFt =
          cmd.altFt == null ? null : clamp(Math.round(cmd.altFt), 0, 45000);
      }
      if (cmd.spdKt !== undefined) {
        leg.speedConstraintKt =
          cmd.spdKt == null ? null : clamp(Math.round(cmd.spdKt), 100, 350);
      }
      message(
        leg.altConstraintFt == null && leg.speedConstraintKt == null
          ? `${leg.ident} CSTR CLEARED`
          : `${leg.ident} CSTR ${leg.altConstraintFt != null ? `${leg.altConstraintFt} FT` : ''}${leg.altConstraintFt != null && leg.speedConstraintKt != null ? ' / ' : ''}${leg.speedConstraintKt != null ? `${leg.speedConstraintKt} KT` : ''}`,
      );
      updateFmsState();
      break;
    }
    case 'missedApproach': {
      const rwy = s.flightPlan.arrivalRunway;
      const dest = s.flightPlan.destination;
      if (!rwy) {
        message('NO ARRIVAL RWY');
        break;
      }
      const ils = ILS.find((i) => i.airport === dest && i.runway === rwy);
      if (!ils) {
        message('NO ILS FOR MISSED APPR');
        break;
      }
      s.flightPlan.legs.push({
        ident: `M${rwy.slice(0, 3)}`,
        name: `Missed approach ${rwy}`,
        lat: ils.lat,
        lon: ils.lon,
        kind: 'wpt',
        altConstraintFt: Math.round(ils.elevFt + 3000),
        speedConstraintKt: 220,
        missedApproach: true,
      });
      message(`MISSED APPR ${rwy} LOADED`);
      updateFmsState();
      break;
    }
    case 'setRunwayCond': {
      const cond = cmd.cond;
      if (cond !== 'DRY' && cond !== 'WET' && cond !== 'CONTAMINATED') {
        message('INVALID RWY COND');
        break;
      }
      s.runwayCond = cond;
      message(
        cond === 'DRY'
          ? 'RWY DRY — NORMAL BRAKING'
          : cond === 'WET'
            ? 'RWY WET — BRAKING REDUCED'
            : 'RWY CONTAMINATED — BRAKING POOR',
      );
      break;
    }
    case 'takeoffCalc': {
      const wT = s.grossWeightKg / 1000;
      const base = 118 + (wT - 55) * 1.9;
      const v1 = Math.round(Math.min(160, Math.max(115, base - (s.perf.flexC - 30) * 0.25)));
      s.perf.v1 = v1;
      s.perf.vr = v1 + 6;
      s.perf.v2 = v1 + 11;
      message(`TO SPEEDS V1 ${s.perf.v1} VR ${s.perf.vr} V2 ${s.perf.v2}`);
      break;
    }
    case 'setCostIndex': {
      s.perf.costIndex = clamp(Math.round(cmd.value ?? 30), 0, 100);
      message(`COST INDEX ${s.perf.costIndex}`);
      break;
    }
    case 'setLoad': {
      const field = cmd.field;
      const value = cmd.value ?? 0;
      if (field === 'pax' || field === 'cargo' || field === 'cg') setLoadField(field, value);
      message(`LOAD PAX ${s.perf.paxCount} CARGO ${s.perf.cargoKg}`);
      break;
    }
    case 'setWeatherPreset': {
      const preset = parseIdent(cmd.ident ?? 'CAVOK');
      const wp = (WEATHER_PRESETS as Record<string, Weather>)[preset] ?? WEATHER_PRESETS.CAVOK;
      weather = { ...wp };
      s.weatherPreset = wp.preset ?? preset;
      s.windDirDeg = wp.windSurface.directionDeg;
      s.windKt = wp.windSurface.speedKt;
      s.qnhHpa = wp.qnhHpa;
      s.oatC = wp.surfaceTempC;
      message(`WX ${s.weatherPreset} — ${metarString(s.flightPlan.destination || 'LFPG', weather)}`);
      updateFmsState();
      break;
    }
    case 'setFuelTotal': {
      const total = cmd.value ?? s.fuelKg;
      const t = Math.max(0, Math.min(18730, total));
      setFuelTotal(s, t);
      message(`FUEL ${Math.round(t)} KG`);
      updateFmsState();
      break;
    }
  }
}

function handleAp(button: string): void {
  const s = state;
  switch (button) {
    case 'ap1':
      if (s.ap1) {
        s.ap1 = false;
        s.apStatus = s.ap2 ? 'AP2' : 'OFF';
        if (!s.ap1 && !s.ap2) {
          s.alerts.apOffAt = s.time;
          syncManualToState();
          message('AP OFF');
        }
      } else {
        engageAp(1);
      }
      break;
    case 'ap2':
      if (s.ap2) {
        s.ap2 = false;
        s.apStatus = s.ap1 ? 'AP1' : 'OFF';
        if (!s.ap1 && !s.ap2) {
          s.alerts.apOffAt = s.time;
          syncManualToState();
          message('AP OFF');
        }
      } else {
        engageAp(2);
      }
      break;
    case 'athr':
      s.athr = !s.athr;
      if (s.athr) {
        s.fd = true;
        if (s.onGround) message('A/THR ARMED — ACTIVE AFTER TAKEOFF');
        else message('A/THR ENGAGED');
        // The A/THR is limited by the levers: bring them to CL if both are below.
        if (!s.onGround && Math.max(...s.throttleLevers) < CL_LEVER) s.throttleLevers = [CL_LEVER, CL_LEVER];
        athr.reset(s.n1);
      } else {
        s.alerts.athrOffAt = s.time;
        message('A/THR OFF');
      }
      break;
    case 'loc':
      if (s.onGround) {
        message('LOC UNAVAILABLE ON GROUND');
        break;
      }
      disarmAutoland(s);
      syncIls();
      s.fd = true;
      s.latArmed = 'LOC';
      if (s.radio.locValid && Math.abs(s.radio.locDots) <= 1.5) {
        s.latMode = 'LOC';
        s.latArmed = null;
      }
      message('LOC ARMED');
      break;
    case 'appr':
      armApproach();
      break;
    case 'exped':
      if (s.onGround) break;
      if (s.fcu.alt > s.altFt + 100) {
        s.vertMode = 'CLB';
        s.vertArmed = null;
        message('EXPED — CLIMB');
      } else if (s.fcu.alt < s.altFt - 100) {
        s.vertMode = 'DES';
        s.vertArmed = null;
        message('EXPED — DESCENT');
      }
      break;
    case 'disconnect':
      disconnectAp('AP OFF — MANUAL CONTROL');
      break;
    case 'toga':
      if (s.onGround) {
        if (!s.engines.some((eng) => eng.running)) {
          message('ENGINES STOPPED — START PHASE 4');
          break;
        }
        s.throttleLevers = [1, 1];
        s.thrustRating = 'TOGA';
        s.parkingBrake = false;
        // Safety: the reversers are automatically stowed at takeoff.
        s.reverserDeployed = false;
        s.phase = 'TAKEOFF';
        s.spoilers = 0;
        message('TOGA — TAKEOFF');
      } else {
        disarmAutoland(s);
        s.phase = 'GO_AROUND';
        s.throttleLevers = [1, 1];
        s.thrustRating = 'TOGA';
        // The go-around arms the A/THR: it takes over at the thrust reduction.
        s.athr = true;
        s.fcu.spdManaged = true;
        s.fcu.alt = Math.max(5000, s.altFt + 3000);
        s.fcu.altManaged = false;
        s.vertMode = 'SRS';
        s.latMode = 'GA_TRK';
        s.latArmed = null;
        s.vertArmed = null;
        s.spoilers = 0;
        if (s.flaps > 2) s.flaps = 2;
        syncManualToState();
        message('GO AROUND');
      }
      break;
  }
}

function handleCommand(cmd: SimCommand): void {
  switch (cmd.type) {
    case 'axis': {
      axes.pitch = clamp(cmd.pitch, -1, 1);
      axes.roll = clamp(cmd.roll, -1, 1);
      tillerAxis = clamp(cmd.tiller ?? 0, -1, 1);
      state.tiller = tillerAxis;
      state.stick = { pitch: axes.pitch, roll: axes.roll };
      if (
        Math.hypot(axes.pitch, axes.roll) > 0.55 &&
        (state.ap1 || state.ap2)
      ) {
        disconnectAp('AP OFF — PRIORITY CONTROL');
      }
      break;
    }
    case 'instructor':
      if (cmd.action === 'schedule' && cmd.failure) scheduleFailure(state, cmd.failure, cmd.trigger ?? 'NOW', cmd.value ?? 0);
      else if (cmd.action === 'cancel' && cmd.id != null) cancelFailure(state, cmd.id);
      else if (cmd.action === 'clear') clearFailures(state);
      else if (cmd.action === 'fastAlign') state.instructor.fastAlign = !state.instructor.fastAlign;
      else if (cmd.action === 'icing') state.instructor.forceIcing = !state.instructor.forceIcing;
      else if (cmd.action === 'weather' && cmd.weather) applyInstructorWeather(cmd.weather);
      break;
    case 'trim':
      trimAxis = Math.sign(cmd.direction);
      break;
    case 'brake':
      brakeAxis = clamp(cmd.value, 0, 1);
      if (state.onGround) state.brake = brakeAxis;
      break;
    case 'throttle': {
      const value = clamp(cmd.value, 0, 1);
      const before = Math.max(...state.throttleLevers);
      const moved = state.throttleLevers.some((l, i) => i !== 1 - (cmd.engine ?? i) && Math.abs(value - l) > 0.03);
      if (cmd.engine === undefined) state.throttleLevers = [value, value];
      else state.throttleLevers[cmd.engine] = value;
      const highest = Math.max(...state.throttleLevers);
      const toIdle = highest < 0.1 && before >= 0.1;
      state.thrustRating = thrustRatingFromLever(highest);
      // One lever alone (engine failure) keeps the A/THR on the other engine.
      if (state.athr && moved && value < 0.95 && (cmd.engine === undefined || highest < 0.1)) {
        state.athr = false;
        state.alerts.athrOffAt = state.time;
        message('A/THR OFF — LEVERS');
      }
      if (toIdle) rejectTakeoff();
      if (state.parkingBrake && value > 0.4) state.parkingBrake = false;
      if (state.onGround && state.reverserDeployed && value > 0.3) {
        // Forward thrust with reversers deployed stows them for safety.
        state.reverserDeployed = false;
        message('REVERSERS STOWED');
      }
      break;
    }
    case 'fcu':
      handleFcu(cmd.control, cmd.action);
      break;
    case 'toggle': {
      if (cmd.what === 'spdMach') {
        state.fcu.spdIsMach = !state.fcu.spdIsMach;
        if (state.fcu.spdIsMach) {
          state.fcu.spd = Math.round(state.targetMach * 100) / 100;
        } else {
          state.fcu.spd = Math.round(state.targetSpeedKt);
        }
        state.fcu.spdManaged = true;
        message(state.fcu.spdIsMach ? 'MACH MANAGED' : 'SPD MANAGED');
      } else if (cmd.what === 'hdgTrk') {
        state.fcu.hdgIsTrk = !state.fcu.hdgIsTrk;
        if (state.latMode === 'HDG') state.latMode = 'TRK';
        else if (state.latMode === 'TRK') state.latMode = 'HDG';
      } else if (cmd.what === 'vsFpa') {
        state.fcu.vsIsFpa = !state.fcu.vsIsFpa;
        state.fcu.vs = state.fcu.vsIsFpa ? 3 : Math.round(state.vsFpm / 100) * 100;
      } else if (cmd.what === 'fd') {
        if (state.ap1 || state.ap2) {
          disconnectAp('AP OFF — FD OFF');
        }
        state.fd = !state.fd;
        if (!state.fd) {
          state.latMode = null;
          state.latArmed = null;
          state.vertMode = null;
          state.vertArmed = null;
        }
      }
      break;
    }
    case 'ap':
      handleAp(cmd.button);
      break;
    case 'config':
      handleConfig(cmd.action, cmd.autobrake);
      break;
    case 'mcdu':
      handleMcdu(cmd);
      break;
    case 'system':
      handleSystemControl(state, cmd.control);
      break;
    case 'sim': {
      if (cmd.action === 'pause') state.paused = true;
      else if (cmd.action === 'resume') state.paused = false;
      else if (cmd.action === 'timeScale') {
        state.timeScale = [1, 2, 4, 8].includes(cmd.value ?? 1) ? (cmd.value ?? 1) : 1;
      } else if (cmd.action === 'loadState') {
        const previous = { state, weather };
        try {
          if (cmd.weather) weather = { ...weather, ...cmd.weather };
          if (cmd.state) {
            loadSimulationState(cmd.state as SimState);
            message('PROGRESS LOADED');
          }
        } catch {
          // Corrupted file: the flight in progress goes on.
          ({ state, weather } = previous);
          resetTransientState();
          syncManualToState();
          message('LOAD FAILED — CORRUPTED FILE');
        }
      } else if (cmd.action === 'reset') {
        state = createScenario(cmd.scenarioId ?? 'takeoff');
        resetTransientState();
        stepSystems(state, 0);
        weather = {
          ...DEFAULT_WEATHER,
          windSurface: { directionDeg: 275, speedKt: 8 },
        };
        refreshTargets();
        updateFmsState();
        syncIls();
      }
      break;
    }
    case 'requestState':
      break;
  }
}

// Consistent initial values.
refreshTargets();
updateFmsState();
syncIls();
updateRadioNav(state);
state.paused = false;

/** Access to the current state. The object is replaced on a scenario reset. */
export function getSimulationState(): SimState {
  return state;
}

/** Processes a UI/MCDU/FCU command. */
export function applySimCommand(cmd: SimCommand): void {
  handleCommand(cmd);
}

/** Advances the simulation by one time step (the worker handles the accumulator). */
export function stepSimulation(dt: number): void {
  step(dt);
}

/** Runs a flight duration without a browser (test bench). */
export function runSimulation(seconds: number, dt = 1 / 60): void {
  const count = Math.max(1, Math.round(seconds / dt));
  for (let i = 0; i < count; i += 1) {
    if (!state.paused) stepSimulation(dt);
  }
}

const cleanWind = (w: Wind): Wind => ({
  directionDeg: norm360(Math.round(w.directionDeg)),
  speedKt: clamp(Math.round(w.speedKt), 0, 150),
});

/** Live weather change from the instructor station (values clamped to plausible ranges). */
function applyInstructorWeather(next: Partial<Weather>): void {
  const w: Weather = { ...weather };
  if (next.windSurface) w.windSurface = cleanWind(next.windSurface);
  if (next.windCruise) w.windCruise = cleanWind(next.windCruise);
  if (next.qnhHpa != null) w.qnhHpa = clamp(Math.round(next.qnhHpa), 950, 1050);
  if (next.surfaceTempC != null) w.surfaceTempC = clamp(Math.round(next.surfaceTempC), -40, 50);
  if ('turbulence' in next) w.turbulence = next.turbulence == null ? undefined : clamp(next.turbulence, 0, 1);
  weather = w;
  logEvent(
    state,
    `WX ${w.windSurface.directionDeg}/${w.windSurface.speedKt} KT · Q${w.qnhHpa} · ${w.surfaceTempC} °C · TURB ${w.turbulence == null ? 'AUTO' : Math.round(w.turbulence * 100) + ' %'}`,
  );
  updateFmsState();
}

/** Clears inputs and per-flight memory kept outside `state` (scenario reset and save load). */
function resetTransientState(): void {
  axes = { pitch: 0, roll: 0 };
  tillerAxis = 0;
  trimAxis = 0;
  brakeAxis = 0;
  manual = { vsFpm: 0, bankDeg: 0 };
  athr.reset(state.n1);
  wasOnGround = state.onGround;
  lastAirVsFpm = 0;
  lastAirG = 1;
  systemsAccumulator = 0;
  lastRadioAltFt = 99999;
  state.autolandWarning = false;
  state.autobrakeActive = false;
  state.callout = { text: '', at: state.time, seq: 0 };
}

/** Puts the simulation back into a known scenario. */
export function resetSimulation(scenarioId = 'takeoff'): void {
  applySimCommand({ type: 'sim', action: 'reset', scenarioId });
}

/** Loads a state built by a scenario, a test bench or a save file. Throws if it is corrupted. */
export function loadSimulationState(next: SimState): void {
  state = restoreState(next);
  resetTransientState();
  state.paused = false;
  refreshTargets();
  updateFmsState();
  syncIls();
  updateRadioNav(state);
  updateAdirs(state, weather);
  stepSystems(state, 0);
}

/** Replaces the weather (wind, QNH, temperature) for tests or the UI. */
export function setSimulationWeather(next: Partial<Weather>): void {
  weather = { ...weather, ...next };
}

export function getSimulationWeather(): Weather {
  return weather;
}

