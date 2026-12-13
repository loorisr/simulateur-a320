/** Simplified CFM56 engines: two independent engines, APU start, N1/N2/EGT. */

import { clamp } from '../core/units';
import { isaAtAltitude } from './atmosphere';
import type { EngineState, SimState } from '../core/bus';
import { consumeFuelFromTanks, feedAvailable } from '../systems/fuel';

export const ENGINE_COUNT = 2;
export const MAX_THRUST_PER_ENGINE_N = 117900;

export function idleN1(altFt: number): number {
  return clamp(20 + altFt / 1500, 20, 32);
}

export function maxN1(altFt: number): number {
  return clamp(100 - altFt / 550, 82, 100);
}

export function createEngineState(n1 = 20, running = true): EngineState {
  const n2 = running ? 59 + Math.max(0, n1 - 20) * 0.5 : 0;
  return {
    n1: running ? n1 : 0,
    n2,
    egtC: running ? (n1 > 30 ? 450 + (n1 - 20) * 2.4 : 450) : 15,
    fuelFlowKgH: running ? fuelFlowForN1(n1) : 0,
    thrustN: 0,
    running,
    masterOn: running,
    startValveOpen: false,
    ignition: false,
    startTimer: 0,
    oilPressurePsi: running ? 45 : 0,
    oilTempC: running ? 70 : 15,
    vibration: running ? 0.2 : 0,
    startFault: null,
    oilQtyL: 18,
    failure: null,
    availAt: -999,
    fuelUsedKg: 0,
  };
}

/** Fuel flow per engine (kg/h). */
export function fuelFlowForN1(n1: number): number {
  if (n1 <= 82) return 300 + Math.max(0, n1 - 20) * (900 / 62);
  return Math.min(4800, 1200 + (n1 - 82) * (3600 / 13));
}

function egtTarget(n1: number): number {
  return 450 + Math.max(0, n1 - 20) * 2.74 + Math.max(0, n1 - 82) * 12.8;
}

export type EngineStartReadiness =
  | 'RUNNING'
  | 'MASTER_OFF'
  | 'NO_FUEL'
  | 'NO_MODE'
  | 'NO_FEED'
  | 'READY_WINDMILL'
  | 'READY_APU'
  | 'NO_BLEED'
  | 'OUT_OF_ENVELOPE'
  | 'FAILED';

/** Relight envelope (FCOM): windmill below FL270 above 220 kt, starter below FL200. */
export const WINDMILL_CEILING_FT = 27000;
export const STARTER_RELIGHT_CEILING_FT = 20000;

/** Approach idle: higher idle with slats/flaps out, for a quick go-around. */
export function approachIdleN1(s: SimState): number {
  const base = idleN1(s.altFt);
  const antiIce = s.systems.air.engAntiIce1 || s.systems.air.engAntiIce2 || s.systems.air.wingAntiIce ? 3 : 0;
  return !s.onGround && s.flaps >= 1 ? base + 6 + antiIce : base + antiIce;
}

/** CFM56-5B red lines. */
export const N1_REDLINE = 104;
export const EGT_REDLINE_C = 950;
/** EGT shown amber above this (except during takeoff). */
export const EGT_AMBER_C = 915;

/** Climb N1 (CL detent, A/THR active). */
export function climbN1(altFt: number): number {
  return Math.min(90, maxN1(altFt));
}

/** FADEC thrust limit shown on the E/WD: mode and N1, FLX with its temperature. */
export function thrustLimit(s: SimState): { mode: 'TOGA' | 'FLX' | 'MCT' | 'CLB'; n1: number } {
  if (s.thrustRating === 'TOGA') return { mode: 'TOGA', n1: maxN1(s.altFt) };
  if (s.thrustRating === 'FLX') return { mode: s.onGround ? 'FLX' : 'MCT', n1: detentN1(s)! };
  // On ground before takeoff the FLX limit is shown once a FLEX temp is set.
  if (s.onGround && s.perf.flexC > s.oatC) {
    return { mode: 'FLX', n1: detentN1({ ...s, thrustRating: 'FLX' })! };
  }
  return { mode: 'CLB', n1: climbN1(s.altFt) };
}

/** Takeoff N1 for the thrust lever detent: TOGA, FLX (derated) or MCT in flight. */
export function detentN1(s: SimState): number | null {
  const max = maxN1(s.altFt);
  if (s.thrustRating === 'TOGA') return max;
  if (s.thrustRating !== 'FLX') return null;
  if (!s.onGround) return max - 3; // MCT
  // Flexible temperature: ~0.25 % N1 per °C above the OAT, at most 25 %.
  return max - clamp(s.perf.flexC - s.oatC, 0, 60) * 0.25;
}

/** Why an engine can or cannot be started, both on the ground and in flight. */
export function engineStartReadiness(s: SimState, index: number): EngineStartReadiness {
  const eng = s.engines[index];
  if (eng.running) return 'RUNNING';
  if (eng.failure === 'SEIZURE' || eng.failure === 'DAMAGE') return 'FAILED';
  if (!eng.masterOn) return 'MASTER_OFF';
  if (s.fuelKg <= 1) return 'NO_FUEL';
  if (s.systems.engineMode !== 'START') return 'NO_MODE';
  if (!feedAvailable(s, index === 0 ? 'left' : 'right')) return 'NO_FEED';
  // In flight, windmilling allows a relight without the APU above 220 kt.
  if (!s.onGround && s.iasKt > 220 && s.altFt < WINDMILL_CEILING_FT) return 'READY_WINDMILL';
  if (!s.onGround && s.altFt >= STARTER_RELIGHT_CEILING_FT) return 'OUT_OF_ENVELOPE';
  if (s.systems.apu.available && s.systems.apu.bleedOn) return 'READY_APU';
  return 'NO_BLEED';
}

function startConditions(s: SimState, index: number): boolean {
  const readiness = engineStartReadiness(s, index);
  return readiness === 'READY_APU' || readiness === 'READY_WINDMILL';
}

/**
 * Start sequence: N2 rises to 16 %, ignition, fuel at about 22 %,
 * acceleration up to idle (≈50 s in total).
 */
function stepStartSequence(s: SimState, eng: EngineState, index: number, dt: number): boolean {
  if (!startConditions(s, index)) {
    eng.startTimer = 0;
    eng.startValveOpen = false;
    eng.ignition = false;
    eng.fuelFlowKgH = 0;
    eng.n2 = Math.max(0, eng.n2 - 8 * dt);
    eng.n1 = Math.max(0, eng.n1 - 8 * dt);
    eng.egtC += (Math.max(15, s.oatC) - eng.egtC) * Math.min(1, dt / 10);
    eng.thrustN = 0;
    eng.oilPressurePsi = Math.max(0, eng.oilPressurePsi - 10 * dt);
    return false;
  }

  const windmill = engineStartReadiness(s, index) === 'READY_WINDMILL';
  const duration = windmill ? 30 : 50;
  eng.startTimer = Math.min(duration, eng.startTimer + dt);
  eng.startValveOpen = !windmill && eng.startTimer < 46;
  const t = eng.startTimer;

  // Windmilling: no starter, ignition and fuel on the rotation
  // sustained by airspeed. Shorter sequence than an APU start.
  if (windmill) {
    if (t > 1.5) {
      eng.ignition = true;
      eng.fuelFlowKgH = 280;
      eng.fuelUsedKg = (eng.fuelUsedKg || 0) + consumeFuelFromTanks(s, (eng.fuelFlowKgH * dt) / 3600, index === 0 ? 'left' : 'right');
    } else {
      eng.ignition = false;
      eng.fuelFlowKgH = 0;
    }
    eng.n2 = Math.max(eng.n2, clamp(20 + (t / duration) * 39, 0, 59));
    eng.n1 = 0;
    eng.thrustN = 0;
    eng.egtC += ((t < 15 ? 540 : 450) - eng.egtC) * Math.min(1, dt / 4);
    eng.oilPressurePsi = clamp(eng.oilPressurePsi + 20 * dt, 0, 45);
    if (t >= duration) {
      eng.running = true;
      eng.availAt = s.time;
      eng.startValveOpen = false;
      eng.ignition = false;
      eng.startTimer = 0;
      eng.n1 = idleN1(s.altFt);
      eng.n2 = 59;
      eng.egtC = 450;
      eng.fuelFlowKgH = fuelFlowForN1(eng.n1);
      eng.oilPressurePsi = 45;
      eng.failure = null;
      s.mcduMessage = `ENG ${index + 1} — WINDMILL START SUCCESSFUL`;
      s.mcduMessageAt = Date.now();
    }
    return true;
  }

  if (t < 12) {
    eng.n2 = (t / 12) * 16;
    eng.ignition = false;
    eng.fuelFlowKgH = 0;
    eng.startFault = null;
  } else if (t < 16) {
    eng.n2 = 16;
    eng.ignition = true;
    eng.fuelFlowKgH = 0;
    eng.startFault = null;
  } else {
    eng.ignition = t < 38;
    eng.fuelFlowKgH = 280;
    // Hung start: N2 stagnates if bleed is marginal (simulated by low N2 rise).
    const bleedOk = s.systems.apu.available && s.systems.apu.bleedOn;
    const n2Rate = bleedOk || !s.onGround ? 1 : 0.55;
    eng.n2 = clamp(16 + ((t - 16) / 30) * 43 * n2Rate, 16, 59);
    eng.egtC += ((t < 35 ? 540 + (bleedOk ? 0 : 120) : 450) - eng.egtC) * Math.min(1, dt / 4);
    eng.fuelUsedKg = (eng.fuelUsedKg || 0) + consumeFuelFromTanks(s, (eng.fuelFlowKgH * dt) / 3600, index === 0 ? 'left' : 'right');
    if (t > 30 && eng.n2 < 28) {
      // Hung start: starter cannot accelerate the core.
      eng.startFault = 'HUNG START';
      eng.running = false;
      eng.startValveOpen = false;
      eng.ignition = false;
      eng.fuelFlowKgH = 0;
      s.alerts.message = `ENG ${index + 1} — HUNG START`;
      s.alerts.messageAt = Date.now();
      return true;
    }
    if (t >= 46) {
      eng.running = true;
      eng.availAt = s.time;
      eng.startValveOpen = false;
      eng.ignition = false;
      eng.startTimer = 0;
      eng.n1 = idleN1(s.altFt);
      eng.n2 = 59;
      eng.egtC = 450;
      eng.fuelFlowKgH = fuelFlowForN1(eng.n1);
      eng.oilPressurePsi = 45;
      eng.failure = null;
    }
  }
  eng.n1 = 0;
  eng.thrustN = 0;
  eng.oilPressurePsi = clamp(eng.oilPressurePsi + 20 * dt, 0, 45);
  if (eng.egtC > 725) {
    eng.startFault = 'HOT START';
    eng.running = false;
    eng.startTimer = 0;
    eng.startValveOpen = false;
    eng.ignition = false;
    eng.fuelFlowKgH = 0;
    s.alerts.message = `ENG ${index + 1} — HOT START (EGT)`;
    s.alerts.messageAt = Date.now();
  }
  return true;
}

function stepOneEngine(s: SimState, eng: EngineState, dt: number, targetN1: number, index: number): void {
  if (eng.failure === 'SEIZURE') {
    // Seized core: the rotors stop within seconds, no windmilling.
    eng.running = false;
    eng.n1 = Math.max(0, eng.n1 - 25 * dt);
    eng.n2 = Math.max(0, eng.n2 - 25 * dt);
    eng.fuelFlowKgH = 0;
    eng.thrustN = 0;
    eng.oilPressurePsi = Math.max(0, eng.oilPressurePsi - 20 * dt);
    eng.vibration = eng.n1 > 1 ? 1.2 : 0;
    eng.egtC += (Math.max(15, s.oatC) - eng.egtC) * Math.min(1, dt / 20);
    return;
  }
  if (!eng.masterOn) {
    if (eng.running) {
      eng.running = false;
    }
    eng.startValveOpen = false;
    eng.ignition = false;
    eng.startTimer = 0;
    eng.n1 = Math.max(0, eng.n1 - 7 * dt);
    eng.n2 = Math.max(0, eng.n2 - 7 * dt);
    eng.fuelFlowKgH = 0;
    eng.thrustN = 0;
    eng.oilPressurePsi = Math.max(0, eng.oilPressurePsi - 12 * dt);
    eng.egtC += (Math.max(15, s.oatC) - eng.egtC) * Math.min(1, dt / 10);
    return;
  }

  if (!eng.running) {
    const starting = stepStartSequence(s, eng, index, dt);
    if (starting || !startConditions(s, index)) return;
  }

  if (!eng.masterOn) return;

  // Damaged engine: N1 limited, EGT and vibration high.
  const damaged = eng.failure === 'DAMAGE';
  const target = clamp(Math.max(targetN1, approachIdleN1(s)), 18, damaged ? 70 : 101);
  const tau = target > eng.n1 ? 2.8 : 1.7;
  eng.n1 = clamp(eng.n1 + ((target - eng.n1) / tau) * dt, 0, 101);
  const n2Target = 59 + Math.max(0, eng.n1 - 20) * 0.5;
  eng.n2 = clamp(eng.n2 + ((n2Target - eng.n2) / 2.0) * dt, 0, 101);
  const egtT = egtTarget(eng.n1) + (damaged ? 180 : 0);
  eng.egtC = clamp(eng.egtC + ((egtT - eng.egtC) / 3.5) * dt, 0, 950);
  const antiIce = s.systems.air.wingAntiIce ? 1.03 : 1;
  eng.fuelFlowKgH = fuelFlowForN1(eng.n1) * antiIce;
  eng.oilPressurePsi = clamp(20 + eng.n1 * 0.7, 0, 90);
  eng.oilTempC = clamp(eng.oilTempC + ((40 + eng.n1 * 0.7 - eng.oilTempC) / 20) * dt, -50, 160);
  eng.oilQtyL = Math.max(8, eng.oilQtyL - eng.fuelFlowKgH * 0.0000008 * dt);
  // Engine icing (no engine anti-ice) raises the fan vibration.
  const iced = index === 0 ? !s.systems.air.engAntiIce1 : !s.systems.air.engAntiIce2;
  const iceVib = s.icingConditions && iced && !s.onGround ? s.iceAccretion * 1.5 : 0;
  eng.vibration = damaged ? 5.5 : clamp(0.15 + eng.n1 * 0.004 + iceVib, 0, 3);
  // N1 redline: sustained operation above the limit triggers an ECAM warning.
  if (eng.running && eng.n1 > 101) eng.n1 = 101;

  const atmo = isaAtAltitude(s.altFt);
  eng.thrustN = MAX_THRUST_PER_ENGINE_N * (eng.n1 / 100) ** 2.9 * atmo.densityRatio ** 0.75;
  if (eng.fuelFlowKgH > 0) {
    eng.fuelUsedKg = (eng.fuelUsedKg || 0) + consumeFuelFromTanks(s, (eng.fuelFlowKgH * dt) / 3600, index === 0 ? 'left' : 'right');
  }
  if (s.fuelKg <= 0) {
    eng.running = false;
    eng.fuelFlowKgH = 0;
    eng.thrustN = 0;
  }
}

/** Advances both engines. */
export function stepEngines(
  s: SimState,
  dt: number,
  n1Target: number,
  n1Target2 = n1Target,
): void {
  stepOneEngine(s, s.engines[0], dt, n1Target, 0);
  stepOneEngine(s, s.engines[1], dt, n1Target2, 1);

  s.n1Cmd = (clamp(n1Target, 18, 101) + clamp(n1Target2, 18, 101)) / 2;
  s.n1 = (s.engines[0].n1 + s.engines[1].n1) / 2;
  const thrustN = s.engines[0].thrustN + s.engines[1].thrustN;
  s.thrustLb = thrustN / 4.4482216152605;
  s.grossWeightKg = s.zeroFuelKg + s.fuelKg;
}

export function maxThrustLb(altFt: number): number {
  const densityFactor = isaAtAltitude(altFt).densityRatio ** 0.75;
  return (ENGINE_COUNT * MAX_THRUST_PER_ENGINE_N * densityFactor) / 4.4482216152605;
}
