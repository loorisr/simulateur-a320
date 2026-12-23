/**
 * Electrical distribution: AC BUS 1/2 with bus tie, TR 1/2 + ESS TR, DC BUS 1/2,
 * DC BAT, AC/DC ESS, IDGs, emergency generator (RAT) and static inverter.
 */

import type { SimState } from '../core/bus';
import { alertMessage, mcduMessage } from '../core/bus';

export type ElectricalControl =
  | 'bat1'
  | 'bat2'
  | 'extPwr'
  | 'gen1'
  | 'gen2'
  | 'rat'
  | 'busTie'
  | 'idg1'
  | 'idg2'
  | 'idg1Fault'
  | 'idg2Fault';

function alert(s: SimState, text: string): void {
  alertMessage(s, text);
  mcduMessage(s, text);
}

const BAT_CAPACITY_AH = 23;
const BAT_DRAIN_A_PER_BUS = 22;
const BAT_CHARGE_A = 8;
/** IDG oil temperature limits (°C): caution, then the IDG seizes. */
export const IDG_OVHT_C = 185;
const IDG_FAIL_C = 215;

export function updateElectrical(s: SimState, dt = 0.1): void {
  const e = s.systems.electrical;
  const apu = s.systems.apu;
  const apuGenPowered = apu.genOn && apu.available;
  // The FIRE P/B also deactivates the generator of its engine.
  const drill = s.systems.failures.fireDrill;
  const gen1Powered = e.gen1 && s.engines[0].running && !e.idgDisc[0] && !drill[0].handle;
  const gen2Powered = e.gen2 && s.engines[1].running && !e.idgDisc[1] && !drill[1].handle;
  e.apuGenPowered = apuGenPowered;
  e.gen1Powered = gen1Powered;
  e.gen2Powered = gen2Powered;

  // Each side takes its own generator first; otherwise EXT PWR, APU GEN or the
  // opposite generator through the bus tie contactors (BUS TIE AUTO).
  const external = e.extPwr || apuGenPowered;
  const ac1 = !e.busFault[0] && (gen1Powered || (e.busTie && (external || gen2Powered)));
  const ac2 = !e.busFault[1] && (gen2Powered || (e.busTie && (external || gen1Powered)));
  e.ac1Powered = ac1;
  e.ac2Powered = ac2;
  e.busTieClosed = e.busTie && (gen1Powered !== gen2Powered || (!gen1Powered && !gen2Powered && external));
  const mainAc = ac1 || ac2;
  e.acBusPowered = mainAc;
  // One generator for the whole aircraft in flight: GALY & CAB shed.
  const sources = [gen1Powered, gen2Powered, apuGenPowered].filter(Boolean).length;
  e.galyShed = !s.onGround && mainAc && sources === 1 && !e.extPwr;

  // RAT auto-deployment when airborne, fast enough, and AC BUS 1 + 2 are lost.
  if (!s.onGround && !mainAc && !e.ratDeployed && s.iasKt > 100) {
    e.ratDeployed = true;
    alert(s, 'RAT AUTO DEPLOYED — EMERGENCY GENERATOR');
  }
  const ratPower = e.ratDeployed && !s.onGround && s.iasKt > 100;
  e.ratPowered = ratPower;
  e.emergencyGenOnline = ratPower && !mainAc;

  // TR 1 / TR 2 feed DC BUS 1 / 2; the DC tie keeps both alive with one TR.
  const tr1 = ac1;
  const tr2 = ac2;
  e.dc1Powered = tr1 || tr2;
  e.dc2Powered = tr1 || tr2;
  const bats = (e.bat1 && e.bat1Ah > 0.01) || (e.bat2 && e.bat2Ah > 0.01);
  e.dcBatPowered = e.dc1Powered || bats;
  e.dcBusPowered = e.dcBatPowered;

  // AC ESS: AC BUS 1, auto transfer to AC BUS 2, then emergency generator,
  // then static inverter from the batteries.
  e.staticInverterOn = !mainAc && !e.emergencyGenOnline && bats;
  e.acEssPowered = mainAc || e.emergencyGenOnline || e.staticInverterOn;
  // ESS TR takes over DC ESS when TR 1 is lost or on emergency generator.
  e.essTrOn = (!tr1 && ac2) || e.emergencyGenOnline;
  e.dcEssPowered = e.dc1Powered || e.essTrOn || bats;
  e.loadShedActive = !mainAc && (e.emergencyGenOnline || e.staticInverterOn);

  e.acVoltage = e.acEssPowered ? 115 : 0;
  e.frequency = e.acEssPowered ? 400 : 0;
  e.batteryVoltage = e.bat1 || e.bat2 ? (e.dc1Powered ? 28 : 25.5) : mainAc ? 28 : 0;
  e.extPwrAvailable = s.onGround;
  if (!e.extPwrAvailable) e.extPwr = false;

  if (dt > 0) {
    // IDG oil: normal 70-110 °C, runaway when a fault is injected.
    for (let i = 0; i < 2; i += 1) {
      const running = s.engines[i].running && !e.idgDisc[i];
      const target = !running ? s.oatC : e.idgFault[i] ? 240 : 75 + (s.engines[i].n2 / 100) * 25;
      const tau = e.idgFault[i] && running ? 90 : 120;
      e.idgOilC[i] += (target - e.idgOilC[i]) * Math.min(1, dt / tau);
      if (running && e.idgOilC[i] > IDG_FAIL_C) {
        e.idgDisc[i] = true;
        alert(s, `IDG ${i + 1} FAILED — GEN ${i + 1} LOST`);
      }
    }

    const charging = e.dc1Powered;
    for (const key of ['bat1Ah', 'bat2Ah'] as const) {
      const on = key === 'bat1Ah' ? e.bat1 : e.bat2;
      if (!on) continue;
      if (charging) {
        e[key] = Math.min(BAT_CAPACITY_AH, e[key] + (BAT_CHARGE_A * dt) / 3600);
      } else if (!e.emergencyGenOnline) {
        // The batteries share the DC load when no TR is available.
        e[key] = Math.max(0, e[key] - ((BAT_DRAIN_A_PER_BUS / 2) * dt) / 3600);
      }
    }
    // Flat batteries drop the DC BAT bus.
    if (e.bat1Ah <= 0.01) e.bat1 = false;
    if (e.bat2Ah <= 0.01) e.bat2 = false;
    const batsLeft = e.bat1 || e.bat2;
    e.dcBatPowered = e.dc1Powered || batsLeft;
    e.dcBusPowered = e.dcBatPowered;
    e.staticInverterOn = e.staticInverterOn && batsLeft;
    e.acEssPowered = mainAc || e.emergencyGenOnline || e.staticInverterOn;
    e.dcEssPowered = e.dc1Powered || e.essTrOn || batsLeft;
  }
}

export function handleElectricalControl(s: SimState, control: ElectricalControl): void {
  const e = s.systems.electrical;
  switch (control) {
    case 'bat1':
      e.bat1 = !e.bat1;
      break;
    case 'bat2':
      e.bat2 = !e.bat2;
      break;
    case 'extPwr':
      if (e.extPwrAvailable) e.extPwr = !e.extPwr;
      break;
    case 'gen1':
      e.gen1 = !e.gen1;
      break;
    case 'gen2':
      e.gen2 = !e.gen2;
      break;
    case 'busTie':
      e.busTie = !e.busTie;
      break;
    case 'idg1':
    case 'idg2': {
      const i = control === 'idg1' ? 0 : 1;
      if (!e.idgDisc[i]) {
        e.idgDisc[i] = true;
        alert(s, `IDG ${i + 1} DISCONNECTED`);
      } else if (s.onGround && !s.engines[i].running) {
        // Reconnection is a ground maintenance action, engine stopped.
        e.idgDisc[i] = false;
        e.idgFault[i] = false;
        alert(s, `IDG ${i + 1} RECONNECTED`);
      } else {
        alert(s, `IDG ${i + 1} — RECONNECT ON GROUND, ENGINE OFF`);
      }
      break;
    }
    case 'idg1Fault':
      e.idgFault[0] = !e.idgFault[0];
      break;
    case 'idg2Fault':
      e.idgFault[1] = !e.idgFault[1];
      break;
    case 'rat':
      e.ratDeployed = !e.ratDeployed;
      alert(
        s,
        e.ratDeployed
          ? s.onGround
            ? 'RAT DEPLOYED — NO POWER ON GROUND'
            : 'RAT DEPLOYED — EMERGENCY GENERATOR'
          : 'RAT STOWED',
      );
      break;
  }
  updateElectrical(s);
}
