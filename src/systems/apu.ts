/** APU: start, availability, generator and air bleed. */

import type { SimState } from '../core/bus';
import { alertMessage } from '../core/bus';
import { clamp } from '../core/units';
import { consumeFuelFromTanks } from './fuel';

/** START P/B to AVAIL, including the 6 s of air intake flap opening. */
export const APU_START_SECONDS = 50;
const FLAP_SECONDS = 6;
/** The APU runs on after MASTER OFF until 60 s have passed since the last bleed use. */
export const APU_COOLDOWN_SECONDS = 60;

/** Emergency shutdown (FIRE P/B, fault): no cooldown. */
export function stopApu(s: SimState, fault = false): void {
  const a = s.systems.apu;
  a.masterOn = false;
  a.starting = false;
  a.running = false;
  a.available = false;
  a.startTimer = 0;
  a.coolTimer = 0;
  a.bleedOn = false;
  a.fuelFlowKgH = 0;
  a.fault = fault;
}

export function stepApu(s: SimState, dt: number): void {
  const a = s.systems.apu;
  const e = s.systems.electrical;
  // The intake flap closes once the APU has run down.
  const flapOpen = a.masterOn || a.running || a.rpm > 7;
  a.flap = clamp(a.flap + ((flapOpen ? 1 : -1) * dt) / FLAP_SECONDS, 0, 1);

  if (a.running) {
    a.coolTimer = a.bleedOn && a.masterOn ? APU_COOLDOWN_SECONDS : Math.max(0, a.coolTimer - dt);
  }
  if (!a.masterOn) a.bleedOn = false;
  if (!a.masterOn && !(a.running && a.coolTimer > 0)) {
    a.starting = false;
    a.running = false;
    a.available = false;
    a.startTimer = 0;
    a.rpm = Math.max(0, a.rpm - 5 * dt);
    a.fuelFlowKgH = 0;
    a.egtC += (Math.max(15, s.oatC) - a.egtC) * Math.min(1, dt / 40);
    return;
  }

  if (a.starting) {
    if (!e.dcBusPowered) {
      a.starting = false;
      a.fault = true;
      a.startTimer = 0;
      return;
    }
    a.startTimer = Math.min(APU_START_SECONDS, a.startTimer + dt);
    const p = clamp((a.startTimer - FLAP_SECONDS) / (APU_START_SECONDS - FLAP_SECONDS), 0, 1);
    a.rpm = Math.max(a.rpm, 100 * p * p * (3 - 2 * p));
    // Light-up at about 5 % N, EGT peak during the acceleration.
    const lit = a.rpm > 5;
    a.fuelFlowKgH = lit ? 60 : 0;
    a.egtC += ((!lit ? Math.max(15, s.oatC) : a.rpm < 75 ? 760 : 430) - a.egtC) * Math.min(1, dt / 6);
    if (a.startTimer >= APU_START_SECONDS) {
      a.starting = false;
      a.running = true;
      a.fault = false;
    }
  }

  if (a.running) {
    a.available = true;
    a.fuelFlowKgH = 130;
    a.egtC += (s.oatC + 330 + (a.bleedOn ? 60 : 0) - a.egtC) * Math.min(1, dt / 8);
    a.rpm = 100;
  } else if (!a.starting) {
    a.fuelFlowKgH = 0;
    a.rpm = Math.max(0, a.rpm - 5 * dt);
    a.egtC += (Math.max(15, s.oatC) - a.egtC) * Math.min(1, dt / 40);
  }

  if (a.fuelFlowKgH > 0) {
    const burn = (a.fuelFlowKgH * dt) / 3600;
    if (s.fuelKg <= burn) {
      consumeFuelFromTanks(s, s.fuelKg, 'apu');
      stopApu(s, true);
      alertMessage(s, 'APU — FUEL EXHAUSTED');
    } else {
      consumeFuelFromTanks(s, burn, 'apu');
    }
  }
}

export function startApu(s: SimState): boolean {
  const a = s.systems.apu;
  if (!a.masterOn || a.running || a.starting) return false;
  if (!s.systems.electrical.dcBusPowered || s.fuelKg <= 1) {
    a.fault = true;
    return false;
  }
  a.starting = true;
  // Already open: no wait for the intake flap.
  a.startTimer = a.flap * FLAP_SECONDS;
  a.fault = false;
  return true;
}

export function toggleApuMaster(s: SimState): void {
  const a = s.systems.apu;
  if (a.masterOn) {
    a.masterOn = false;
    a.bleedOn = false;
    a.starting = false;
  } else {
    a.masterOn = true;
    a.fault = false;
  }
}

export function toggleApuGenerator(s: SimState): void {
  s.systems.apu.genOn = !s.systems.apu.genOn;
}

export function toggleApuBleed(s: SimState): void {
  s.systems.apu.bleedOn = !s.systems.apu.bleedOn;
}
