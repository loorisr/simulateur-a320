/** Moteur de simulation autonome, utilisable dans le Web Worker ou sans navigateur. */


import type { SimState } from '../core/bus';
import { clamp, norm360, roundTo } from '../core/units';
import { createScenario } from './scenarios';
import type { SimCommand } from '../worker/protocol';
import { stepEngines } from '../sim/engines';
import { handleSystemControl, stepSystems } from '../systems';
import { hydraulicPressureOk } from '../systems/hydraulic';
import { stepFlightModel } from '../sim/flightModel';
import { updateAdirs } from '../sim/adirs';
import { updateRadioNav } from '../sim/radionav';
import { DEFAULT_WEATHER, type Weather } from '../sim/weather';
import { stepLateralGuidance } from '../autoflight/lateralModes';
import { stepVerticalGuidance } from '../autoflight/verticalModes';
import { AutothrustController, thrustRatingFromLever } from '../autoflight/autothrust';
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


let state: SimState = createScenario('takeoff');
let weather: Weather = {
  ...DEFAULT_WEATHER,
  windSurface: { directionDeg: 275, speedKt: 8 },
};
let axes = { pitch: 0, roll: 0 };
let brakeAxis = 0;
let manual = { vsFpm: 0, bankDeg: 0 };
let wasOnGround = state.onGround;
let systemsAccumulator = 0;
let lastRadioAltFt = 99999;
const athr = new AutothrustController();
athr.reset(state.n1);


function message(text: string): void {
  state.mcduMessage = text;
  state.mcduMessageAt = Date.now();
}

function alert(text: string): void {
  state.alerts.message = text;
  state.alerts.messageAt = Date.now();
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
      if (threshold === 10) state.throttleLever = 0;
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

  manual.bankDeg = clamp(manual.bankDeg + axes.roll * 52 * dt, -67, 67);
  if (Math.abs(axes.pitch) > 0.01) {
    manual.vsFpm = clamp(manual.vsFpm + axes.pitch * 2300 * dt, -6500, 5500);
  }
  const maxUp = clamp(state.tasKt * 48, 1000, 6000);
  const maxDown = clamp(state.tasKt * 65, 1600, 6500);
  manual.vsFpm = clamp(manual.vsFpm, -maxDown, maxUp);
}

function refreshTargets(): void {
  const dist = distanceToDestinationNm(state.flightPlan, state.lat, state.lon);
  const managed = managedSpeed(state, state.phase, dist);
  const target = effectiveTargetSpeed(state, managed);
  state.managedSpeedKt = Math.round(managed.iasKt);
  state.managedMach = Math.round(managed.mach * 1000) / 1000;
  state.targetSpeedKt = Math.round(target.iasKt);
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
  state.eteMin = etaMinutes(state.distToDestNm, state.gsKt);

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
}

function autoTransitions(): void {
  const apOn = state.ap1 || state.ap2;

  // Démonstration du profil managé : au T/D, le FMGC lance la descente vers 3000 ft.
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
      message('T/D — DESCENTE MANAGÉE VERS 3000 FT');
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
    message('DÉCOLLAGE — POSITIF, MONTÉE');
  }

  if (!wasOnGround && state.onGround) {
    const autolandTouchdown =
      state.autolandPhase === 'LAND' ||
      state.autolandPhase === 'ALIGN' ||
      state.autolandPhase === 'FLARE' ||
      state.autolandPhase === 'ROLL_OUT';
    state.phase = 'DONE';
    if (autolandTouchdown) {
      state.autolandPhase = 'ROLL_OUT';
      state.vertMode = 'ROLL_OUT';
      state.vertArmed = null;
      state.latMode = 'LOC';
      state.latArmed = null;
      state.autolandWarning = false;
      if (state.spoilerArmed) state.spoilers = 1;
      state.autobrakeActive = state.autobrake !== 'OFF';
      message('ROLL OUT — FREINAGE AUTOMATIQUE');
    } else {
      // Toucher manuel : l'AP et l'A/THR se déconnectent.
      state.ap1 = false;
      state.ap2 = false;
      state.apStatus = 'OFF';
      state.athr = false;
      state.throttleLever = 0;
      state.vertMode = null;
      state.vertArmed = null;
      state.latMode = null;
      state.latArmed = null;
      state.autolandPhase = 'OFF';
      if (state.spoilerArmed) state.spoilers = 1;
      syncManualToState();
      message('TOUCHER — FREINEZ (B)');
    }
  }

  if (
    !state.onGround &&
    state.aglFt > 500 &&
    state.vertMode === 'SRS' &&
    state.phase !== 'GO_AROUND'
  ) {
    state.vertMode = state.fcu.alt > state.altFt + 100 ? 'CLB' : 'ALT';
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
    message('T/D — DESCENTE MANAGÉE');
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

  const apOn = state.ap1 || state.ap2;
  if (apOn) {
    if (!latHasCommand) latCmd = 0;
    if (!vertHasCommand) vsCmd = 0;
  } else {
    updateManualTargets(dt);
    latCmd = manual.bankDeg;
    vsCmd = manual.vsFpm;
  }

  state.thrustRating = thrustRatingFromLever(state.throttleLever);
  const athrResult = athr.step(state, state.targetSpeedKt, state.targetIsMach, dt);
  state.athrMode = athrResult.mode;
  stepEngines(state, dt, athrResult.n1Target);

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
      const autoBrake = autobrakeBrake(state.autobrake, state.iasKt);
      state.autobrakeActive = autoBrake > 0;
      state.brake = Math.max(state.brake, autoBrake);
      if (state.iasKt < 5) state.brake = 1;
    }
    if (state.brake > 0.05) state.parkingBrake = false;
  }

  stepFlightModel(state, dt, {
    vsFpm: vsCmd,
    bankDeg: latCmd,
    pitchInput: axes.pitch,
    rollInput: axes.roll,
    steerInput,
  });

  updateAdirs(state, weather);
  updateRadioNav(state);
  updateCallouts();

  updateFlightPhase(state);
  autoTransitions();
  updateFmsState();

  if (state.phase === 'APPROACH' && state.flaps < 2 && !state.onGround) {
    if (state.distToDestNm < 18 && state.iasKt > 220) {
      state.alerts.message = 'CONFIGURER L’APPROCHE';
      state.alerts.messageAt = Date.now();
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
    message('AÉROPORT INCONNU');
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
  message(successMessage ?? `PLAN ${plan.origin}/${plan.destination} CHARGÉ`);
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
  }
}

function engageAp(which: 1 | 2): void {
  if (state.onGround) {
    message('AP DISPONIBLE EN VOL');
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
  message(`AP${which} ENGAGÉ`);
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
    state.autobrakeActive = false;
  }
  if (wasOn) {
    state.alerts.apOffAt = state.time;
    message(reason);
  }
  syncManualToState();
}

function armApproach(): void {
  if (state.onGround) {
    message('APPROCHE INDISPONIBLE AU SOL');
    return;
  }
  syncIls();
  if (!findIls(state.flightPlan.destination, state.flightPlan.arrivalRunway ?? '')) {
    message('PAS D’ILS POUR LA DESTINATION');
    return;
  }
  state.fd = true;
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
      ? 'APPR ARMÉ — LOC ET G/S — AUTOLAND'
      : 'APPR ARMÉ — LOC ET G/S',
  );
}

function handleFcu(control: string, action: string): void {
  const s = state;
  switch (control) {
    case 'spd': {
      if (action === 'push') {
        s.fcu.spdManaged = true;
        message('SPD MANAGÉE');
        break;
      }
      if (action === 'pull') {
        s.fcu.spdManaged = false;
        if (s.fcu.spdIsMach) {
          s.fcu.spd = Math.round(s.targetMach * 100) / 100;
        } else {
          s.fcu.spd = Math.round(s.targetSpeedKt);
        }
        message('SPD SÉLECTÉE');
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
          message('NAV MANAGÉ');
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
        message(s.fcu.hdgIsTrk ? 'TRK SÉLECTÉE' : 'CAP SÉLECTÉ');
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
          message('ALT MANAGÉE');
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
        message('ALT MANAGÉE');
      } else {
        s.fcu.altManaged = false;
        if (s.ap1 || s.ap2) {
          if (s.fcu.alt > s.altFt + 120) s.vertMode = 'OP_CLB';
          else if (s.fcu.alt < s.altFt - 120) s.vertMode = 'OP_DES';
          else s.vertMode = 'ALT';
          s.vertArmed = null;
        }
        message('ALT SÉLECTÉE');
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
        message('V/S MANAGÉE');
        break;
      }
      if (action === 'pull') {
        s.fcu.vsManaged = false;
        s.fcu.vsIsFpa = false;
        if (s.ap1 || s.ap2) {
          s.vertMode = 'VS';
          s.vertArmed = null;
        }
        message('V/S SÉLECTÉE');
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

function handleConfig(action: string, autobrake?: import('../core/bus').AutobrakeMode): void {
  const s = state;
  switch (action) {
    case 'flapsDown': {
      if (!hydraulicPressureOk(s)) {
        message('HYD — VOLETS INDISPONIBLES');
        break;
      }
      if (s.flaps >= 4) break;
      const vfe = [250, 230, 215, 200, 185];
      if (s.iasKt > vfe[s.flaps + 1] + 10) {
        message('VFE DÉPASSÉE — RENTRER LES VOLETS');
        break;
      }
      s.flaps += 1;
      message(`VOLETS ${s.flaps}`);
      break;
    }
    case 'flapsUp': {
      if (!hydraulicPressureOk(s)) {
        message('HYD — VOLETS INDISPONIBLES');
        break;
      }
      if (s.flaps <= 0) break;
      s.flaps -= 1;
      message(`VOLETS ${s.flaps}`);
      break;
    }
    case 'gear': {
      if (!hydraulicPressureOk(s)) {
        message('HYD — TRAIN INDISPONIBLE');
        break;
      }
      if (!s.gearDown && s.iasKt > 250) {
        message('TROP RAPIDE POUR SORTIR LE TRAIN');
        break;
      }
      s.gearDown = !s.gearDown;
      message(s.gearDown ? 'TRAIN SORTI' : 'TRAIN RENTRÉ');
      break;
    }
    case 'spoilers':
      s.spoilers = s.spoilers > 0 ? 0 : 1;
      break;
    case 'spoilersArm':
      s.spoilerArmed = !s.spoilerArmed;
      message(s.spoilerArmed ? 'SPOILERS ARMÉS' : 'SPOILERS DÉSARMÉS');
      break;
    case 'spoilersDisarm':
      s.spoilerArmed = false;
      s.spoilers = 0;
      break;
    case 'parkingBrake':
      s.parkingBrake = !s.parkingBrake;
      if (s.parkingBrake) s.brake = 0;
      message(s.parkingBrake ? 'PARKING BRAKE ON' : 'PARKING BRAKE OFF');
      break;
    case 'reversers': {
      if (!s.onGround) {
        message('INVERSEURS — AU SOL UNIQUEMENT');
        break;
      }
      if (!s.engines.some((eng) => eng.running)) {
        message('INVERSEURS — MOTEURS ARRÊTÉS');
        break;
      }
      s.reverserDeployed = !s.reverserDeployed;
      if (s.reverserDeployed) {
        s.athr = false;
        s.throttleLever = 0;
        message('INVERSEURS DÉPLOYÉS — RALENTISSEMENT');
      } else {
        message('INVERSEURS RENTRÉS');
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
      const alt = clamp(Math.round((cmd.value ?? 35000) * 100), 5000, 41000);
      s.flightPlan.cruiseAltFt = alt;
      if (s.onGround) s.fcu.alt = alt;
      message(`ALT CROISIÈRE FL${Math.round(alt / 100)}`);
      break;
    }
    case 'insertWaypoint': {
      const ident = parseIdent(cmd.ident);
      const leg = insertWaypointByIdent(s.flightPlan, ident, cmd.index ?? s.flightPlan.activeLeg);
      if (leg) message(`${leg.ident} INSÉRÉ`);
      else message('POINT INCONNU');
      updateFmsState();
      break;
    }
    case 'directTo': {
      const ident = parseIdent(cmd.ident);
      if (directTo(s.flightPlan, ident)) {
        message(`DIRECT ${ident}`);
      } else {
        message('DIRECT IMPOSSIBLE');
      }
      updateFmsState();
      break;
    }
    case 'deleteLeg': {
      if (deleteLeg(s.flightPlan, cmd.index ?? -1)) message('POINT SUPPRIMÉ');
      else message('SUPPRESSION IMPOSSIBLE');
      updateFmsState();
      break;
    }
    case 'directToPoint': {
      const leg = directToCoordinates(s.flightPlan, cmd.lat ?? NaN, cmd.lon ?? NaN);
      if (leg) message('DIRECT POINT CARTE');
      else message('DIRECT CARTE IMPOSSIBLE');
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
        runway ? `PISTE ${runway} SÉLECTIONNÉE` : 'PISTE EFFACÉE',
      );
      break;
    }
    case 'setSid': {
      const sid = parseIdent(cmd.ident ?? '');
      if (sid && !findProcedure(sid, 'SID')) {
        message('SID INCONNU');
        break;
      }
      rebuildPlan(
        s.flightPlan.origin,
        s.flightPlan.destination,
        s.flightPlan.cruiseAltFt,
        s.flightPlan.arrivalRunway,
        sid || null,
        s.flightPlan.star,
        sid ? `SID ${sid} CHARGÉ` : 'SID EFFACÉ',
      );
      break;
    }
    case 'setStar': {
      const star = parseIdent(cmd.ident ?? '');
      if (star && !findProcedure(star, 'STAR')) {
        message('STAR INCONNUE');
        break;
      }
      rebuildPlan(
        s.flightPlan.origin,
        s.flightPlan.destination,
        s.flightPlan.cruiseAltFt,
        s.flightPlan.arrivalRunway,
        s.flightPlan.sid,
        star || null,
        star ? `STAR ${star} CHARGÉE` : 'STAR EFFACÉE',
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
      message('PERF ENREGISTRÉE');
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
        message(findNavaidByFreq(value, s.lat, s.lon) ? `VOR1 ${findNavaidByFreq(value, s.lat, s.lon)?.ident}` : 'VOR1 RÉGLÉ');
      } else if (radio === 'nav2') {
        s.radio.nav2Freq = value;
        message(findNavaidByFreq(value, s.lat, s.lon) ? `VOR2 ${findNavaidByFreq(value, s.lat, s.lon)?.ident}` : 'VOR2 RÉGLÉ');
      } else if (radio === 'ils') {
        s.radio.ilsFreq = value;
        const ils = ILS.find((i) => Math.abs(i.freqMhz - value) < 0.006);
        message(ils ? `ILS ${ils.airport}/${ils.runway}` : 'ILS INCONNU');
      }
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
        if (s.onGround) message('A/THR ARMÉ — ACTIF APRÈS DÉCOLLAGE');
        else message('A/THR ENGAGÉ');
        athr.reset(s.n1);
      } else {
        s.alerts.athrOffAt = s.time;
        message('A/THR OFF');
      }
      break;
    case 'loc':
      if (s.onGround) {
        message('LOC INDISPONIBLE AU SOL');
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
      message('LOC ARMÉ');
      break;
    case 'appr':
      armApproach();
      break;
    case 'exped':
      if (s.onGround) break;
      if (s.fcu.alt > s.altFt + 100) {
        s.vertMode = 'CLB';
        s.vertArmed = null;
        message('EXPED — MONTÉE');
      } else if (s.fcu.alt < s.altFt - 100) {
        s.vertMode = 'DES';
        s.vertArmed = null;
        message('EXPED — DESCENTE');
      }
      break;
    case 'disconnect':
      disconnectAp('AP OFF — COMMANDES MANUELLES');
      break;
    case 'toga':
      if (s.onGround) {
        if (!s.engines.some((eng) => eng.running)) {
          message('MOTEURS ARRÊTÉS — DÉMARRAGE PHASE 4');
          break;
        }
        s.throttleLever = 1;
        s.thrustRating = 'TOGA';
        s.parkingBrake = false;
        // Sécurité : les inverseurs sont automatiquement rentrés au décollage.
        s.reverserDeployed = false;
        s.phase = 'TAKEOFF';
        s.spoilers = 0;
        message('TOGA — DÉCOLLAGE');
      } else {
        disarmAutoland(s);
        s.phase = 'GO_AROUND';
        s.throttleLever = 1;
        s.thrustRating = 'TOGA';
        s.athr = false;
        s.fcu.alt = Math.max(5000, s.altFt + 3000);
        s.fcu.altManaged = false;
        s.vertMode = 'SRS';
        s.latMode = 'GA_TRK';
        s.latArmed = null;
        s.vertArmed = null;
        s.spoilers = 0;
        if (s.flaps > 2) s.flaps = 2;
        syncManualToState();
        message('REMISE DES GAZ');
      }
      break;
  }
}

function handleCommand(cmd: SimCommand): void {
  switch (cmd.type) {
    case 'axis': {
      axes.pitch = clamp(cmd.pitch, -1, 1);
      axes.roll = clamp(cmd.roll, -1, 1);
      if (
        Math.hypot(axes.pitch, axes.roll) > 0.55 &&
        (state.ap1 || state.ap2)
      ) {
        disconnectAp('AP OFF — COMMANDES PRIORITAIRES');
      }
      break;
    }
    case 'brake':
      brakeAxis = clamp(cmd.value, 0, 1);
      if (state.onGround) state.brake = brakeAxis;
      break;
    case 'throttle': {
      const value = clamp(cmd.value, 0, 1);
      const delta = Math.abs(value - state.throttleLever);
      state.throttleLever = value;
      state.thrustRating = thrustRatingFromLever(value);
      if (state.athr && delta > 0.03 && value < 0.95) {
        state.athr = false;
        state.alerts.athrOffAt = state.time;
        message('A/THR OFF — MANETTES');
      }
      if (state.parkingBrake && value > 0.4) state.parkingBrake = false;
      if (state.onGround && state.reverserDeployed && value > 0.3) {
        // Une poussée avant avec inverseurs sortis les rentre par sécurité.
        state.reverserDeployed = false;
        message('INVERSEURS RENTRÉS');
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
        message(state.fcu.spdIsMach ? 'MACH MANAGÉ' : 'SPD MANAGÉE');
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
      } else if (cmd.action === 'reset') {
        state = createScenario(cmd.scenarioId ?? 'takeoff');
        axes = { pitch: 0, roll: 0 };
        brakeAxis = 0;
        manual = { vsFpm: 0, bankDeg: 0 };
        athr.reset(state.n1);
        wasOnGround = state.onGround;
        systemsAccumulator = 0;
        stepSystems(state, 0);
        lastRadioAltFt = 99999;
        state.autolandWarning = false;
        state.autobrakeActive = false;
        state.callout = { text: '', at: state.time, seq: 0 };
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

// Valeurs initiales cohérentes.
refreshTargets();
updateFmsState();
syncIls();
updateRadioNav(state);
state.paused = false;

/** Accès à l'état courant. L'objet est remplacé lors d'un reset de scénario. */
export function getSimulationState(): SimState {
  return state;
}

/** Traite une commande UI/MCDU/FCU. */
export function applySimCommand(cmd: SimCommand): void {
  handleCommand(cmd);
}

/** Avance la simulation d'un pas de temps (le worker gère l'accumulateur). */
export function stepSimulation(dt: number): void {
  step(dt);
}

/** Exécute une durée de vol sans navigateur (banc de tests). */
export function runSimulation(seconds: number, dt = 1 / 60): void {
  const count = Math.max(1, Math.round(seconds / dt));
  for (let i = 0; i < count; i += 1) {
    if (!state.paused) stepSimulation(dt);
  }
}

/** Remet la simulation dans un scénario connu. */
export function resetSimulation(scenarioId = 'takeoff'): void {
  applySimCommand({ type: 'sim', action: 'reset', scenarioId });
}

/** Charge un état construit par un scénario ou un banc de tests. */
export function loadSimulationState(next: SimState): void {
  state = next;
  axes = { pitch: 0, roll: 0 };
  brakeAxis = 0;
  manual = { vsFpm: 0, bankDeg: 0 };
  athr.reset(state.n1);
  wasOnGround = state.onGround;
  lastRadioAltFt = 99999;
  state.paused = false;
  state.autolandWarning = false;
  state.autobrakeActive = false;
  state.callout = { text: '', at: state.time, seq: 0 };
  refreshTargets();
  updateFmsState();
  syncIls();
  updateRadioNav(state);
  updateAdirs(state, weather);
  systemsAccumulator = 0;
  stepSystems(state, 0);
}

/** Remplace la météo (vent, QNH, température) pour les tests ou l'UI. */
export function setSimulationWeather(next: Partial<Weather>): void {
  weather = { ...weather, ...next };
}

export function getSimulationWeather(): Weather {
  return weather;
}

