/**
 * Simplified "point mass + attitude" flight model.
 * The vertical trajectory follows a vertical speed command (pilot or AP),
 * speed evolves with thrust, drag and slope. The displayed attitude is derived
 * from the required lift, giving a credible PFD without a full aero model.
 */

import type { SimState } from '../core/bus';
import {
  FT_TO_M,
  G0,
  KT_TO_MS,
  MS_TO_KT,
  angleDiff,
  clamp,
  norm360,
  toDeg,
  toRad,
} from '../core/units';
import { clMax } from '../fmgc/performance';
import { isaAtAltitude, tasToIas } from './atmosphere';
import { windComponents } from './weather';
import { groundInfoAt } from './terrain';
import { thsForTakeoff } from './pitchTrim';
import { addBrakeEnergy } from '../systems/hydraulic';

export const A320 = {
  wingAreaM2: 122.6,
  aspectRatio: 9.5,
  oswald: 0.8,
  cd0: 0.021,
  flapDrag: [0, 0.012, 0.024, 0.038, 0.055],
  flapCl0: [0.2, 0.35, 0.55, 0.72, 0.88],
  gearDrag: 0.017,
  spoilerDrag: 0.055,
  rollingFriction: 0.018,
  brakeMax: 0.38,
  /** Fuselage sliding on the runway, gear up. */
  bellyFriction: 0.4,
};

/** Above this sink rate the landing is an accident (hard landing alert from 1250 fpm). */
export const CRASH_SINK_FPM = 2000;

export interface FlightModelCommand {
  vsFpm: number;
  bankDeg: number;
  pitchInput: number;
  rollInput: number;
  /** Ground steering imposed by the AP (ROLL OUT); takes priority over rollInput. */
  steerInput?: number;
  /** Nosewheel tiller (-1..1); full authority at standstill, fading by 60 kt. */
  tillerInput?: number;
}

/** Braking friction factor for the reported runway condition. */
export function runwayFriction(cond: SimState['runwayCond']): number {
  switch (cond) {
    case 'WET':
      return 0.62;
    case 'CONTAMINATED':
      return 0.38;
    default:
      return 1;
  }
}

export function stepFlightModel(s: SimState, dt: number, cmd: FlightModelCommand): void {
  const ground = groundInfoAt(s.lat, s.lon);
  s.groundElevFt = ground.elevationFt;

  const atmo = isaAtAltitude(s.altFt);
  const mass = s.grossWeightKg;
  const weight = mass * G0;
  const flaps = clamp(Math.round(s.flaps), 0, 4);

  if (s.onGround) {
    stepOnGround(s, dt, cmd, atmo.density, weight, flaps);
  } else {
    stepInAir(s, dt, cmd, atmo.density, weight, flaps, mass);
  }

  s.groundElevFt = groundInfoAt(s.lat, s.lon).elevationFt;
  s.aglFt = Math.max(0, s.altFt - s.groundElevFt);
  s.aoaDeg = Math.max(0, s.pitchDeg - toDeg(Math.asin(clamp(
    (s.vsFpm * FT_TO_M) / 60 / Math.max(1, s.tasKt * KT_TO_MS),
    -0.7,
    0.7,
  ))));
  s.hdgMagDeg = norm360(s.hdgTrueDeg - s.magVarDeg);
  s.trackMagDeg = norm360(s.trackTrueDeg - s.magVarDeg);
}

function stepOnGround(
  s: SimState,
  dt: number,
  cmd: FlightModelCommand,
  rho: number,
  weight: number,
  flaps: number,
): void {
  s.pitchDeg = 0;
  s.bankDeg = 0;
  s.vsFpm = 0;
  s.altFt = s.groundElevFt;
  s.aglFt = 0;
  s.gLoad = 1;

  const tasMs = Math.max(0, s.tasKt * KT_TO_MS);
  const q = 0.5 * rho * tasMs * tasMs;
  const cd0 = A320.cd0 + A320.flapDrag[flaps] + (s.gearDown ? A320.gearDrag : 0);
  const drag = q * A320.wingAreaM2 * cd0;
  const thrust = s.engines[0].thrustN + s.engines[1].thrustN;
  const rolling = !s.gearDown
    ? weight * A320.bellyFriction
    : s.parkingBrake ? weight * 0.5 : weight * A320.rollingFriction;
  const brakeFactor = !s.gearDown ? 0 : s.systems.hyd.brakePressurePsi > 500 ? 1 : 0.05;
  // Slippery runways and a failed/disconnected anti-skid degrade braking.
  const grip =
    runwayFriction(s.runwayCond) * (s.systems.hyd.antiSkid ? 1 : 0.75);
  const brakes = (s.parkingBrake
    ? weight * 0.55
    : s.brake * weight * A320.brakeMax + s.spoilers * weight * 0.09) * brakeFactor * grip;
  const reverse =
    s.reverserDeployed && s.tasKt > 1 && s.engines.some((eng) => eng.running)
      ? weight * 0.16
      : 0;
  // Wheel brakes turn kinetic energy into heat (spoiler drag excluded).
  if (!s.parkingBrake && s.tasKt > 1) {
    const wheelBrakes = s.brake * weight * A320.brakeMax * brakeFactor * grip;
    const pedal = clamp(cmd.rollInput, -1, 1);
    addBrakeEnergy(s, wheelBrakes * s.tasKt * KT_TO_MS * dt, 0.5 - pedal * 0.3);
  }
  const net = thrust - drag - rolling - brakes - reverse;
  const accel = net / s.grossWeightKg;

  s.tasKt = Math.max(0, s.tasKt + accel * MS_TO_KT * dt);
  s.iasKt = s.tasKt;
  s.mach = 0;

  // Wind only acts once the aircraft is moving.
  const wind = windComponents({ directionDeg: s.windDirDeg, speedKt: s.windKt });
  const windFactor = clamp(s.tasKt / 50, 0, 1);
  // The tyres hold the crosswind: only the wind along the runway changes the ground speed.
  const alongWind = wind.east * Math.sin(toRad(s.hdgTrueDeg)) + wind.north * Math.cos(toRad(s.hdgTrueDeg));
  s.gsKt = Math.max(0, s.tasKt + alongWind * windFactor);
  // Touchdown with a crab angle: the main gear swings the nose onto the track.
  let slip = angleDiff(s.hdgTrueDeg, s.trackTrueDeg);
  const decrab = slip * Math.min(1, dt / 0.4);
  slip -= decrab;
  s.hdgTrueDeg = norm360(s.hdgTrueDeg + decrab);

  // Ground steering: AP rollout has priority; otherwise the rudder pedals
  // (small nosewheel deflection) blend with the tiller (large deflection at
  // low speed). Pedals + brakes also give differential braking.
  if (!s.gearDown) {
    // Sliding on the fuselage: no steering.
  } else if (cmd.steerInput != null) {
    const steerRate =
      s.autolandPhase === 'ROLL_OUT'
        ? clamp(10 - s.tasKt * 0.03, 3, 10)
        : clamp(7 - s.tasKt * 0.035, 1.4, 7);
    if (Math.abs(cmd.steerInput) > 0.05) {
      s.hdgTrueDeg = norm360(s.hdgTrueDeg + cmd.steerInput * steerRate * dt);
    }
  } else {
    const rudder = clamp(cmd.rollInput, -1, 1);
    const tiller = clamp(cmd.tillerInput ?? 0, -1, 1);
    const tillerAuth = clamp(1 - s.tasKt / 60, 0, 1);
    const rudderRate = clamp(7 - s.tasKt * 0.035, 1.4, 7) * 0.35;
    // The rudder gains authority with the airspeed and holds an engine failure at V1.
    const rudderAero = 0.65 * (s.tasKt / 145) ** 2;
    let yaw = rudder * (rudderRate + rudderAero) + tiller * 22 * tillerAuth;
    if (s.brake > 0.1) yaw += rudder * s.brake * 9 * grip;
    if (Math.abs(yaw) > 0.03) {
      s.hdgTrueDeg = norm360(s.hdgTrueDeg + yaw * dt);
    }
  }

  const thrustDiff = s.engines[0].thrustN - s.engines[1].thrustN;
  const asymYaw = clamp(thrustDiff / 110000, -1, 1) * 0.9 * clamp(s.tasKt / 60, 0, 1);
  s.hdgTrueDeg = norm360(s.hdgTrueDeg + asymYaw * dt);
  s.trackTrueDeg = norm360(s.hdgTrueDeg + slip);
  s.trackMagDeg = norm360(s.trackTrueDeg - s.magVarDeg);

  if (s.gsKt > 0.5) {
    const distNm = (s.gsKt * dt) / 3600;
    const p = destinationPointLocal(s.lat, s.lon, s.trackTrueDeg, distNm);
    s.lat = p.lat;
    s.lon = p.lon;
  }

  // A nose-down mistrimmed THS needs a larger stick input to rotate.
  const vr = s.perf.vr;
  const mistrim = Math.max(0, thsForTakeoff(s.perf.cgPct) - s.thsDeg);
  if (s.gearDown && s.tasKt >= vr - 1 && cmd.vsFpm > 120 + mistrim * 250) {
    s.onGround = false;
    s.altFt = s.groundElevFt + 4;
    s.vsFpm = clamp(cmd.vsFpm, 500, 2200);
    s.pitchDeg = clamp(6 + cmd.pitchInput * 4, 4, 12);
    s.aglFt = 4;
    s.parkingBrake = false;
    s.brake = 0;
  }
}

function stepInAir(
  s: SimState,
  dt: number,
  cmd: FlightModelCommand,
  rho: number,
  weight: number,
  flaps: number,
  mass: number,
): void {
  const tasMs = Math.max(25, s.tasKt * KT_TO_MS);
  const prevIas = s.iasKt;

  // Bank and vertical speed response (first order).
  const bankTarget = clamp(cmd.bankDeg, -67, 67);
  s.bankDeg += (bankTarget - s.bankDeg) * Math.min(1, dt / 0.9);
  const prevVs = s.vsFpm;
  const vsTau = s.autolandPhase === 'FLARE' ? 0.45 : s.autolandPhase === 'LAND' ? 0.9 : 1.35;
  s.vsFpm += (clamp(cmd.vsFpm, -6500, 5500) - s.vsFpm) * Math.min(1, dt / vsTau);
  // Ground cushion felt in manual flight only (the autoland flare law
  // already compensates for it).
  if (s.vsFpm < 0 && s.autolandPhase === 'OFF' && !s.ap1 && !s.ap2) {
    s.vsFpm += clamp(1 - s.aglFt / 56, 0, 1) * 80 * Math.min(1, dt / vsTau);
  }

  const gamma = Math.asin(
    clamp((s.vsFpm * FT_TO_M) / 60 / tasMs, -0.65, 0.65),
  );
  const gammaDeg = toDeg(gamma);
  const cosBank = Math.max(0.25, Math.cos(toRad(s.bankDeg)));

  const q = 0.5 * rho * tasMs * tasMs;
  const clRequired = weight / Math.max(1, q * A320.wingAreaM2 * cosBank);
  // Wing ice: CLmax -20 % (stall speed +10 %).
  const clMaxCurrent = clMax(flaps) * (1 - 0.2 * s.iceAccretion);
  const stalled = clRequired > clMaxCurrent * 1.015;

  // Stall: lift collapses, the aircraft pitches down.
  if (stalled) {
    s.vsFpm -= (clRequired - clMaxCurrent) * 900 * dt;
  }

  const cl = Math.min(clRequired, clMaxCurrent * 1.12);
  // Ground effect below half a wingspan (~56 ft): less induced drag, cushion.
  const groundEffect = clamp(1 - s.aglFt / 56, 0, 1);
  const induced =
    ((cl * cl) / (Math.PI * A320.aspectRatio * A320.oswald)) * (1 - 0.3 * groundEffect);
  const cd =
    A320.cd0 +
    A320.flapDrag[flaps] +
    (s.gearDown ? A320.gearDrag : 0) +
    s.spoilers * A320.spoilerDrag +
    induced +
    (stalled ? 0.06 : 0) +
    s.iceAccretion * 0.008;

  const drag = q * A320.wingAreaM2 * cd;
  const thrust = s.engines[0].thrustN + s.engines[1].thrustN;
  const gravity = mass * G0 * Math.sin(gamma);
  const accel = (thrust - drag - gravity) / mass;
  s.tasKt = clamp(s.tasKt + accel * MS_TO_KT * dt, 35, 520);

  const ias = tasToIas(s.tasKt, s.altFt);
  s.iasKt = Math.max(0, ias);
  const atmo = isaAtAltitude(s.altFt);
  s.mach = (s.tasKt * KT_TO_MS) / atmo.speedOfSoundMs;

  // Alpha and displayed attitude, consistent with the required lift.
  const alphaRad = (cl - A320.flapCl0[flaps]) / 5.35;
  s.pitchDeg = clamp(gammaDeg + toDeg(alphaRad) + 0.4, -15, 35);
  // Load factor: turn plus the vertical acceleration (pull-up, push-over).
  const vertG = ((s.vsFpm - prevVs) * FT_TO_M) / 60 / Math.max(dt, 0.001) / G0;
  s.gLoad += (clamp((1 + vertG) / cosBank, -1, 2.6) - s.gLoad) * Math.min(1, dt / 0.2);

  // Turn: w = g tan(phi) / V.
  const turnRateDeg = toDeg((G0 * Math.tan(toRad(s.bankDeg))) / tasMs);
  const thrustDiff = s.engines[0].thrustN - s.engines[1].thrustN;
  const asymYaw = clamp((thrustDiff / 150000) * 2.5, -2.5, 2.5);
  s.hdgTrueDeg = norm360(
    s.hdgTrueDeg + (clamp(turnRateDeg, -7, 7) + asymYaw) * dt,
  );

  const wind = windComponents({ directionDeg: s.windDirDeg, speedKt: s.windKt });
  const east = s.tasKt * Math.sin(toRad(s.hdgTrueDeg)) + wind.east;
  const north = s.tasKt * Math.cos(toRad(s.hdgTrueDeg)) + wind.north;
  s.gsKt = Math.max(0, Math.hypot(east, north));
  s.trackTrueDeg = norm360(toDeg(Math.atan2(east, north)));

  s.altFt += (s.vsFpm * dt) / 60;
  if (s.altFt < 0 && s.groundElevFt <= 0) s.altFt = 0;

  if (s.gsKt > 0.2) {
    const distNm = (s.gsKt * dt) / 3600;
    const p = destinationPointLocal(s.lat, s.lon, s.trackTrueDeg, distNm);
    s.lat = p.lat;
    s.lon = p.lon;
  }

  // Contact with the ground.
  if (s.altFt <= s.groundElevFt + 1) {
    const descentRate = Math.abs(prevVs);
    s.altFt = s.groundElevFt;
    s.onGround = true;
    s.vsFpm = 0;
    s.pitchDeg = 0;
    s.bankDeg = 0;
    s.aglFt = 0;
    if (s.spoilerArmed) s.spoilers = 1;
    if (descentRate > CRASH_SINK_FPM) {
      s.crashed = `IMPACT AT ${Math.round(descentRate)} FPM`;
      s.tasKt = 0;
      s.iasKt = 0;
      s.gsKt = 0;
    }
    if (s.crashed || !s.gearDown) {
      // Engines destroyed by the impact, or by the scrape on a gear-up landing.
      for (const eng of s.engines) {
        eng.running = false;
        eng.failure = 'SEIZURE';
      }
    }
    if (descentRate > 1250) {
      s.alerts.hardLandingAt = s.time;
      s.alerts.message = 'HARD LANDING';
      s.alerts.messageAt = s.time;
    }
  }

  s.aoaDeg = Math.max(0, s.pitchDeg - gammaDeg);
  const trend = ((s.iasKt - prevIas) / Math.max(dt, 0.001)) * 8;
  s.speedTrendKt += (trend - s.speedTrendKt) * Math.min(1, dt / 1.2);
}

function destinationPointLocal(
  lat: number,
  lon: number,
  bearing: number,
  distNm: number,
): { lat: number; lon: number } {
  const R = 3440.065;
  const d = distNm / R;
  const b = toRad(bearing);
  const p1 = toRad(lat);
  const l1 = toRad(lon);
  const p2 = Math.asin(
    Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b),
  );
  const l2 =
    l1 +
    Math.atan2(
      Math.sin(b) * Math.sin(d) * Math.cos(p1),
      Math.cos(d) - Math.sin(p1) * Math.sin(p2),
    );
  return { lat: toDeg(p2), lon: ((toDeg(l2) + 540) % 360) - 180 };
}
