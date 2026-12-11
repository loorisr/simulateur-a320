/** Orchestration of the non-engine systems. */

import type { SimState } from '../core/bus';
import { updateElectrical, handleElectricalControl } from './electrical';
import { stepApu, startApu, toggleApuBleed, toggleApuGenerator, toggleApuMaster } from './apu';
import { stepAdirs, toggleAdirsUnit } from './adirs';
import { stepFuelSystem, toggleFuelControl } from './fuel';
import { handleAirControl, stepAir, type AirControl } from './air';
import { handlePressControl, stepPressurization, type PressControl } from './pressurization';
import { handleHydraulicControl, stepHydraulic, type HydraulicControl } from './hydraulic';
import { handleLightControl, type LightControl } from './lights';
import { ackMasterCaution, ackMasterWarning, ecamClear, ecamRecall, emerCanc, toConfigTest, triggerFireTest, updateWarnings } from './warnings';
import {
  toggleDoor,
  toggleEvacuation,
  toggleSlide,
  type DoorControl,
  type EmergencyControl,
} from './doors';
import {
  dischargeCargo,
  pullApuFireHandle,
  pullEngineFireHandle,
  stepFailures,
  toggleApuFire,
  toggleCargoSmoke,
  toggleEngineFire,
  type FireControl,
} from './fire';
import { engineStartReadiness } from '../sim/engines';

function notice(s: SimState, text: string): void {
  s.mcduMessage = text;
  s.mcduMessageAt = Date.now();
}

export type SystemControl =
  | 'bat1'
  | 'bat2'
  | 'extPwr'
  | 'gen1'
  | 'gen2'
  | 'rat'
  | 'apuMaster'
  | 'apuStart'
  | 'apuGen'
  | 'apuBleed'
  | 'adirs1'
  | 'adirs2'
  | 'adirs3'
  | 'fuelLeft'
  | 'fuelRight'
  | 'fuelCenter'
  | 'xFeed'
  | 'engMode'
  | 'engMaster1'
  | 'engMaster2'
  | AirControl
  | PressControl
  | HydraulicControl
  | LightControl
  | DoorControl
  | FireControl
  | EmergencyControl
  | 'antiSkid'
  | 'fireTest'
  | 'masterWarnAck'
  | 'masterCautAck'
  | 'ecamClr'
  | 'ecamRcl'
  | 'emerCanc'
  | 'toConfig';

export function stepSystems(s: SimState, dt: number): void {
  stepFailures(s, dt);
  stepApu(s, dt);
  updateElectrical(s, dt);
  stepFuelSystem(s, dt);
  stepAir(s, dt);
  stepPressurization(s, dt);
  stepHydraulic(s, dt);
  stepAdirs(s, dt);
  updateWarnings(s);
}

export function handleSystemControl(s: SimState, control: SystemControl): void {
  switch (control) {
    case 'bat1':
    case 'bat2':
    case 'extPwr':
    case 'gen1':
    case 'gen2':
    case 'rat':
      handleElectricalControl(s, control);
      return;
    case 'apuMaster':
      toggleApuMaster(s);
      break;
    case 'apuStart':
      if (!s.systems.apu.masterOn) {
        notice(s, 'APU MASTER OFF');
      } else {
        startApu(s);
      }
      break;
    case 'apuGen':
      toggleApuGenerator(s);
      break;
    case 'apuBleed':
      toggleApuBleed(s);
      break;
    case 'adirs1':
      toggleAdirsUnit(s, 0);
      break;
    case 'adirs2':
      toggleAdirsUnit(s, 1);
      break;
    case 'adirs3':
      toggleAdirsUnit(s, 2);
      break;
    case 'fuelLeft':
    case 'fuelRight':
    case 'fuelCenter':
    case 'xFeed':
      toggleFuelControl(s, control);
      break;
    case 'engMode':
      s.systems.engineMode = s.systems.engineMode === 'START' ? 'NORM' : 'START';
      notice(
        s,
        s.systems.engineMode === 'START'
          ? 'ENG MODE START — IGNITION READY'
          : 'ENG MODE NORM',
      );
      break;
    case 'engMaster1':
    case 'engMaster2': {
      const index = control === 'engMaster1' ? 0 : 1;
      const eng = s.engines[index];
      eng.masterOn = !eng.masterOn;
      const label = `ENGINE ${index + 1}`;
      if (!eng.masterOn) {
        notice(s, `${label} — SHUT DOWN`);
        break;
      }
      if (eng.running) break;
      const readiness = engineStartReadiness(s, index);
      if (readiness === 'READY_WINDMILL') {
        notice(s, `${label} — WINDMILL, IGNITION`);
      } else if (readiness === 'READY_APU') {
        notice(s, `${label} — APU BLEED START`);
      } else if (readiness === 'NO_MODE') {
        notice(s, `${label} — SET ENG MODE START`);
      } else if (readiness === 'NO_FEED') {
        notice(s, `${label} — INSUFFICIENT FUEL SUPPLY`);
      } else if (readiness === 'NO_FUEL') {
        notice(s, `${label} — FUEL EXHAUSTED`);
      } else if (readiness === 'NO_BLEED') {
        notice(s, `${label} — APU BLEED REQUIRED (OR > 220 KT)`);
      }
      break;
    }
    case 'pressMode':
    case 'outflowUp':
    case 'outflowDown':
      handlePressControl(s, control);
      break;
    case 'hydGreen':
    case 'hydBlue':
    case 'hydYellow':
    case 'ptu':
      handleHydraulicControl(s, control);
      break;
    case 'antiSkid': {
      const h = s.systems.hyd;
      h.antiSkid = !h.antiSkid;
      notice(s, h.antiSkid ? 'ANTI SKID ON' : 'ANTI SKID OFF — BRAKING DEGRADED');
      break;
    }
    case 'navLight':
    case 'beaconLight':
    case 'strobeLight':
    case 'landingLight':
    case 'taxiLight':
    case 'wingLight':
      handleLightControl(s, control);
      break;
    case 'door1L':
    case 'door1R':
    case 'door2L':
    case 'door2R':
    case 'cargoFwd':
    case 'cargoAft':
      toggleDoor(s, control);
      break;
    case 'eng1Fire':
      toggleEngineFire(s, 0);
      break;
    case 'eng2Fire':
      toggleEngineFire(s, 1);
      break;
    case 'eng1FireHandle':
      pullEngineFireHandle(s, 0);
      break;
    case 'eng2FireHandle':
      pullEngineFireHandle(s, 1);
      break;
    case 'apuFire':
      toggleApuFire(s);
      break;
    case 'apuFireHandle':
      pullApuFireHandle(s);
      break;
    case 'cargoFwdSmoke':
      toggleCargoSmoke(s, 'fwd');
      break;
    case 'cargoAftSmoke':
      toggleCargoSmoke(s, 'aft');
      break;
    case 'cargoFwdDisch':
      dischargeCargo(s, 'fwd');
      break;
    case 'cargoAftDisch':
      dischargeCargo(s, 'aft');
      break;
    case 'slide1L':
      toggleSlide(s, 0);
      break;
    case 'slide1R':
      toggleSlide(s, 1);
      break;
    case 'slide2L':
      toggleSlide(s, 2);
      break;
    case 'slide2R':
      toggleSlide(s, 3);
      break;
    case 'evac':
      toggleEvacuation(s);
      break;
    case 'fireTest':
      triggerFireTest(s);
      break;
    case 'masterWarnAck':
      ackMasterWarning(s);
      break;
    case 'masterCautAck':
      ackMasterCaution(s);
      break;
    case 'ecamClr':
      ecamClear(s);
      break;
    case 'ecamRcl':
      ecamRecall(s);
      break;
    case 'emerCanc':
      emerCanc(s);
      break;
    case 'toConfig':
      toConfigTest(s);
      break;
  }
  if (control.startsWith('temp') || control === 'pack1' || control === 'pack2' || control === 'packFlow' || control === 'hotAir1' || control === 'hotAir2' || control === 'xBleed' || control === 'wingAntiIce' || control === 'engAntiIce1' || control === 'engAntiIce2' || control === 'bleedLeakA' || control === 'bleedLeakB') {
    handleAirControl(s, control as AirControl);
  }
  updateElectrical(s);
  stepFuelSystem(s, 0);
  updateWarnings(s);
}
