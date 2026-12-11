/** APU : démarrage, disponibilité, générateur et prélèvement d'air. */

import type { SimState } from '../core/bus';
import { clamp } from '../core/units';
import { consumeFuelFromTanks } from './fuel';

export const APU_START_SECONDS = 50;

export function stopApu(s: SimState, fault = false): void {
  const a = s.systems.apu;
  a.masterOn = false;
  a.starting = false;
  a.running = false;
  a.available = false;
  a.startTimer = 0;
  a.rpm = 0;
  a.bleedOn = false;
  a.genOn = false;
  a.fuelFlowKgH = 0;
  a.fault = fault;
  a.egtC = Math.max(15, s.oatC);
}

export function stepApu(s: SimState, dt: number): void {
  const a = s.systems.apu;
  const e = s.systems.electrical;
  if (!a.masterOn) {
    a.starting = false;
    a.running = false;
    a.available = false;
    a.startTimer = 0;
    a.rpm = Math.max(0, a.rpm - 20 * dt);
    a.fuelFlowKgH = 0;
    a.genOn = false;
    a.bleedOn = false;
    a.egtC += (Math.max(15, s.oatC) - a.egtC) * Math.min(1, dt / 12);
    return;
  }

  if (a.starting) {
    if (!e.dcBusPowered) {
      a.starting = false;
      a.fault = true;
      a.startTimer = 0;
      a.rpm = 0;
      return;
    }
    a.startTimer = Math.min(APU_START_SECONDS, a.startTimer + dt);
    a.rpm = clamp((a.startTimer / APU_START_SECONDS) * 100, 0, 100);
    a.fuelFlowKgH = 60;
    if (a.startTimer >= APU_START_SECONDS) {
      a.starting = false;
      a.running = true;
      a.available = true;
      a.fault = false;
      a.rpm = 100;
      a.egtC = 420;
    }
  }

  if (a.running) {
    a.available = true;
    a.fuelFlowKgH = 130;
    a.egtC += (s.oatC + 330 - a.egtC) * Math.min(1, dt / 8);
    a.rpm = 100;
  } else if (!a.starting) {
    a.fuelFlowKgH = 0;
    a.egtC += (Math.max(15, s.oatC) - a.egtC) * Math.min(1, dt / 12);
  }

  if (a.fuelFlowKgH > 0) {
    const burn = (a.fuelFlowKgH * dt) / 3600;
    if (s.fuelKg <= burn) {
      consumeFuelFromTanks(s, s.fuelKg, 'apu');
      stopApu(s, true);
      s.alerts.message = 'APU — CARBURANT ÉPUISÉ';
      s.alerts.messageAt = Date.now();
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
  a.startTimer = 0;
  a.rpm = 0;
  a.fault = false;
  return true;
}

export function toggleApuMaster(s: SimState): void {
  const a = s.systems.apu;
  if (a.masterOn) stopApu(s);
  else {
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
