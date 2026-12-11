/** ECAM alerts and MASTER WARN / MASTER CAUT logic. */

import type { EcamWarning, SimState } from '../core/bus';
import { adirsAligning } from './adirs';
import { openDoorLabels } from './doors';

export function collectWarnings(s: SimState): EcamWarning[] {
  const items: EcamWarning[] = [];
  const add = (text: string, severity: EcamWarning['severity'], system: string) =>
    items.push({ text, severity, system });

  if (s.time < s.systems.warnings.fireTestUntil) add('FIRE TEST', 'warning', 'FIRE');
  if (!s.systems.electrical.acBusPowered && !s.systems.electrical.acEssPowered) {
    add('AC BUS OFF', 'warning', 'ELEC');
  } else if (!s.systems.electrical.acBusPowered && s.systems.electrical.ratPowered) {
    add('RAT — EMERGENCY POWER', 'caution', 'ELEC');
  }
  if (!s.systems.electrical.dcBusPowered && !s.systems.electrical.dcEssPowered) {
    add('DC BUS OFF', 'warning', 'ELEC');
  }
  if (s.systems.electrical.loadShedActive) add('LOAD SHED ACTIVE', 'caution', 'ELEC');
  if (s.systems.electrical.staticInverterOn) add('STATIC INVERTER', 'caution', 'ELEC');
  s.engines.forEach((eng, i) => {
    if (eng.running && !(i === 0 ? s.systems.electrical.gen1 : s.systems.electrical.gen2)) {
      add(`GEN ${i + 1} OFF`, 'caution', 'ELEC');
    }
  });
  if (s.systems.press.cabinAltFt > 9550) add('CABIN ALT HIGH', 'warning', 'PRESS');
  if (s.systems.press.deltaPsi > 9.5) add('DELTA P HIGH', 'warning', 'PRESS');
  if (s.autolandWarning) add('AUTOLAND', 'warning', 'AUTO FLT');
  if (s.alerts.stall) add('STALL', 'warning', 'F/CTL');
  if (s.tawsAlert) add(s.tawsAlert, 'warning', 'TAWS');
  if (s.tcasAlert) add(s.tcasAlert, s.tcasAlert.startsWith('RA') ? 'warning' : 'caution', 'TCAS');
  for (const [name, circuit] of [
    ['GREEN', s.systems.hyd.green],
    ['BLUE', s.systems.hyd.blue],
    ['YELLOW', s.systems.hyd.yellow],
  ] as const) {
    if (circuit.leak) add(`HYD ${name} LEAK`, 'caution', 'HYD');
    if (circuit.pressurePsi < 1000) add(`HYD ${name} LO`, 'caution', 'HYD');
    if (circuit.pumpOn && circuit.pressurePsi < 1000) add(`HYD ${name} PUMP`, 'caution', 'HYD');
    if (circuit.reservoirPct < 30) add(`HYD ${name} RSVR LO`, 'caution', 'HYD');
  }
  if (s.systems.hyd.brakeAccuPsi < 800) add('BRAKE ACCU LO', 'caution', 'BRK');
  if (s.systems.hyd.brakeHot) add('BRAKE HOT', 'caution', 'BRK');
  if (!s.systems.hyd.antiSkid) add('ANTI SKID OFF', 'caution', 'BRK');
  if (s.systems.apu.fault) add('APU FAULT', 'caution', 'APU');
  if (s.systems.air.bleedLeakA) add('BLEED A LEAK', 'warning', 'AIR');
  if (s.systems.air.bleedLeakB) add('BLEED B LEAK', 'warning', 'AIR');
  if (s.systems.air.ductOverheat) add('DUCT OVERHEAT', 'caution', 'AIR');
  if (s.engines.some((e) => e.running) && (s.systems.air.wingAntiIce || s.systems.air.engAntiIce1 || s.systems.air.engAntiIce2)) {
    // Informational: anti-ice bleed penalty is active (handled as memo below).
  }
  if (s.engines[0].running && s.systems.air.pack1 && !s.onGround && s.systems.electrical.acBusPowered && !s.systems.air.supply) {
    add('PACK 1 FAULT', 'caution', 'AIR');
  }
  if (s.engines[1].running && s.systems.air.pack2 && !s.onGround && s.systems.electrical.acBusPowered && !s.systems.air.supply) {
    add('PACK 2 FAULT', 'caution', 'AIR');
  }
  if (s.fuelKg < 1500) add('FUEL LOW', 'caution', 'FUEL');
  if (s.systems.fuel.fuelTempC < -35) add('FUEL TEMP LOW', 'caution', 'FUEL');
  if (Math.abs(s.systems.fuel.innerLeftKg - s.systems.fuel.innerRightKg) > 1500) {
    add('FUEL IMBALANCE', 'caution', 'FUEL');
  }
  if (s.systems.fuel.lowPressure && s.engines.some((e) => e.running)) add('FUEL LO PR', 'caution', 'FUEL');
  if (s.alerts.speedLow) add('SPEED LOW', 'caution', 'F/CTL');
  s.engines.forEach((eng, i) => {
    if (eng.running && eng.oilPressurePsi < 20) {
      add(`ENG ${i + 1} OIL LO PR`, 'caution', 'ENG');
    }
    if (eng.running && eng.egtC > 900) add(`ENG ${i + 1} EGT HIGH`, 'caution', 'ENG');
    if (eng.running && eng.n1 > 100.5) add(`ENG ${i + 1} N1 LIMIT`, 'warning', 'ENG');
    if (eng.startFault) add(`ENG ${i + 1} ${eng.startFault}`, 'warning', 'ENG');
    if (eng.running && eng.oilTempC > 150) add(`ENG ${i + 1} OIL HOT`, 'caution', 'ENG');
    if (eng.running && eng.oilQtyL < 10) add(`ENG ${i + 1} OIL LOW`, 'caution', 'ENG');
    if (eng.running && eng.vibration > 0.8) add(`ENG ${i + 1} VIB HIGH`, 'caution', 'ENG');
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
  // ECAM CLR suppresses cautions temporarily (acknowledged procedure).
  const w = s.systems.warnings;
  if (s.time < w.ecamClrUntil) {
    return items.filter((i) => i.severity === 'warning');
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

export function ecamClear(s: SimState): void {
  s.systems.warnings.ecamClrUntil = s.time + 60;
  s.systems.warnings.ecamRecalled = false;
  s.mcduMessage = 'ECAM CLR — CAUTIONS INHIBITED 60 S';
  s.mcduMessageAt = Date.now();
}

export function ecamRecall(s: SimState): void {
  s.systems.warnings.ecamClrUntil = 0;
  s.systems.warnings.ecamRecalled = true;
  s.mcduMessage = 'ECAM RCL — WARNINGS RECALLED';
  s.mcduMessageAt = Date.now();
}

export function emerCanc(s: SimState): void {
  s.systems.warnings.emerCancActive = !s.systems.warnings.emerCancActive;
  s.mcduMessage = s.systems.warnings.emerCancActive ? 'EMER CANC — AUDIO CANCELLED' : 'EMER CANC — RESET';
  s.mcduMessageAt = Date.now();
}

export function toConfigTest(s: SimState): void {
  const flapsOk = s.flaps >= 1 && s.flaps <= 3;
  const gearOk = true; // gear lever simulated separately
  const spoilerOk = !s.spoilers || s.spoilerArmed === false || s.onGround;
  const brakeOk = !s.parkingBrake;
  const ok = flapsOk && spoilerOk && brakeOk && s.onGround;
  s.systems.warnings.toConfigOk = ok;
  s.systems.warnings.toConfigMsg = ok
    ? 'T.O CONFIG NORMAL'
    : `T.O CONFIG ${!flapsOk ? 'FLAPS ' : ''}${!spoilerOk ? 'SPOILERS ' : ''}${!brakeOk ? 'PARK BRK ' : ''}${!s.onGround ? 'NOT ON GROUND' : ''}`.trim();
  s.mcduMessage = s.systems.warnings.toConfigMsg;
  s.mcduMessageAt = Date.now();
}
