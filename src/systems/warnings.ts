/** Alertes ECAM et logique MASTER WARN / MASTER CAUT. */

import type { EcamWarning, SimState } from '../core/bus';
import { adirsAligning } from './adirs';
import { openDoorLabels } from './doors';

export function collectWarnings(s: SimState): EcamWarning[] {
  const items: EcamWarning[] = [];
  const add = (text: string, severity: EcamWarning['severity'], system: string) =>
    items.push({ text, severity, system });

  if (s.time < s.systems.warnings.fireTestUntil) add('FIRE TEST', 'warning', 'FIRE');
  if (!s.systems.electrical.acBusPowered) add('AC BUS OFF', 'warning', 'ELEC');
  if (!s.systems.electrical.dcBusPowered) add('DC BUS OFF', 'warning', 'ELEC');
  if (s.systems.press.warning) add('CABIN ALT', 'warning', 'PRESS');
  if (s.autolandWarning) add('AUTOLAND', 'warning', 'AUTO FLT');
  if (s.alerts.stall) add('STALL', 'warning', 'F/CTL');
  if (s.systems.hyd.green.pressurePsi < 1000) add('HYD GREEN LO', 'caution', 'HYD');
  if (s.systems.hyd.blue.pressurePsi < 1000) add('HYD BLUE LO', 'caution', 'HYD');
  if (s.systems.hyd.yellow.pressurePsi < 1000) add('HYD YELLOW LO', 'caution', 'HYD');
  if (s.systems.hyd.brakeHot) add('BRAKE HOT', 'caution', 'BRK');
  if (s.systems.apu.fault) add('APU FAULT', 'caution', 'APU');
  if (s.fuelKg < 1500) add('FUEL LOW', 'caution', 'FUEL');
  if (s.systems.fuel.lowPressure && s.engines.some((e) => e.running)) add('FUEL LO PR', 'caution', 'FUEL');
  if (s.alerts.speedLow) add('SPEED LOW', 'caution', 'F/CTL');
  s.engines.forEach((eng, i) => {
    if (eng.running && eng.oilPressurePsi < 20) {
      add(`ENG ${i + 1} OIL LO PR`, 'caution', 'ENG');
    }
  });
  if (adirsAligning(s)) add('ADIRS ALIGN', 'advisory', 'NAV');
  s.systems.failures.engineFire.forEach((fire, i) => {
    if (fire) add(`ENG ${i + 1} FIRE`, 'warning', 'ENG');
  });
  if (s.systems.failures.apuFire) add('APU FIRE', 'warning', 'APU');
  if (s.systems.failures.cargoSmokeFwd) add('CARGO FWD SMOKE', 'warning', 'CARGO');
  if (s.systems.failures.cargoSmokeAft) add('CARGO AFT SMOKE', 'warning', 'CARGO');
  const openDoors = openDoorLabels(s.systems.doors);
  if (openDoors.length > 0 && (s.engines.some((e) => e.running) || !s.onGround)) {
    add('DOOR OPEN', 'caution', 'DOOR');
  }
  return items;
}

export function updateWarnings(s: SimState): void {
  const w = s.systems.warnings;
  const items = collectWarnings(s);
  const key = items.map((i) => `${i.severity}:${i.text}`).join('|');
  if (key !== w.lastKey) {
    w.lastKey = key;
    w.warnAck = false;
    w.cautAck = false;
  }
  w.items = items;
  const hasWarning = items.some((i) => i.severity === 'warning');
  const hasCaution = items.some((i) => i.severity === 'caution');
  w.masterWarning = hasWarning && !w.warnAck;
  w.masterCaution = hasCaution && !w.cautAck;
  if (!hasWarning) w.warnAck = false;
  if (!hasCaution) w.cautAck = false;
}

export function ackMasterWarning(s: SimState): void {
  s.systems.warnings.warnAck = true;
  s.systems.warnings.masterWarning = false;
}

export function ackMasterCaution(s: SimState): void {
  s.systems.warnings.cautAck = true;
  s.systems.warnings.masterCaution = false;
}

export function triggerFireTest(s: SimState): void {
  s.systems.warnings.fireTestUntil = s.time + 6;
}
