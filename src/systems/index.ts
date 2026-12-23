/** Orchestration of the non-engine systems. */

import type { SimState } from '../core/bus';
import { mcduMessage as notice } from '../core/bus';
import { updateElectrical, handleElectricalControl, type ElectricalControl } from './electrical';
import { handleFctlControl, updateFlightControls, type FctlControl } from './flightControls';
import { handleAirDataControl, stepAirData, type AirDataControl } from './airData';
import { stepApu, startApu, toggleApuBleed, toggleApuGenerator, toggleApuMaster } from './apu';
import { stepAdirs, toggleAdirsUnit } from './adirs';
import { stepFuelSystem, toggleFuelControl, type FuelControl } from './fuel';
import { handleAirControl, stepAir, stepAvionicsVent, type AirControl } from './air';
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
  APU_LOOP,
  dischargeAgent,
  dischargeCargo,
  pushFireButton,
  stepFailures,
  toggleApuFire,
  toggleCargoSmoke,
  toggleEngineFire,
  type FireControl,
} from './fire';
import { engineStartReadiness } from '../sim/engines';


export type SystemControl =
  | ElectricalControl
  | FctlControl
  | AirDataControl
  | 'signsBelts'
  | 'signsNoSmoking'
  | 'apuMaster'
  | 'apuStart'
  | 'apuGen'
  | 'apuBleed'
  | 'adirs1'
  | 'adirs2'
  | 'adirs3'
  | FuelControl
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

const AIR_CONTROLS = new Set<string>([
  'pack1', 'pack2', 'packFlow', 'hotAir', 'xBleed', 'wingAntiIce', 'engAntiIce1', 'engAntiIce2',
  'bleedLeakA', 'bleedLeakB', 'tempCockpitUp', 'tempCockpitDown', 'tempFwdUp', 'tempFwdDown', 'tempAftUp',
  'tempAftDown', 'bleed1', 'bleed2', 'blowerOvrd', 'extractOvrd', 'avionicsSmoke',
]);

export function stepSystems(s: SimState, dt: number): void {
  stepFailures(s, dt);
  stepApu(s, dt);
  updateElectrical(s, dt);
  stepFuelSystem(s, dt);
  stepAir(s, dt);
  stepAvionicsVent(s, dt);
  stepPressurization(s, dt);
  stepHydraulic(s, dt);
  stepAirData(s);
  updateFlightControls(s);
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
    case 'busTie':
    case 'idg1':
    case 'idg2':
    case 'idg1Fault':
    case 'idg2Fault':
      handleElectricalControl(s, control);
      break;
    case 'adr1':
    case 'adr2':
    case 'adr3':
    case 'ir1':
    case 'ir2':
    case 'ir3':
    case 'airDataSel':
    case 'attHdgSel':
    case 'probeHeat':
      handleAirDataControl(s, control);
      break;
    case 'signsBelts':
      s.systems.lights.seatBelts = !s.systems.lights.seatBelts;
      break;
    case 'signsNoSmoking':
      s.systems.lights.noSmoking = !s.systems.lights.noSmoking;
      break;
    case 'elac1':
    case 'elac2':
    case 'sec1':
    case 'sec2':
    case 'sec3':
    case 'fac1':
    case 'fac2':
      handleFctlControl(s, control);
      break;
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
    case 'fuelL1':
    case 'fuelL2':
    case 'fuelR1':
    case 'fuelR2':
    case 'fuelC1':
    case 'fuelC2':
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
      } else if (readiness === 'OUT_OF_ENVELOPE') {
        notice(s, `${label} — OUT OF RELIGHT ENVELOPE (FL270 WINDMILL / FL200 STARTER)`);
      } else if (readiness === 'FAILED') {
        notice(s, `${label} — ENGINE DAMAGED, NO RELIGHT`);
      }
      break;
    }
    case 'pressMode':
    case 'outflowUp':
    case 'outflowDown':
    case 'ldgElevUp':
    case 'ldgElevDown':
    case 'ldgElevAuto':
    case 'ramAir':
      handlePressControl(s, control);
      break;
    case 'hydGreen':
    case 'hydBlue':
    case 'hydYellow':
    case 'ptu':
    case 'hydLeakGreen':
    case 'hydLeakBlue':
    case 'hydLeakYellow':
    case 'yellowElecPump':
    case 'blueOvrd':
    case 'brakeFans':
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
      pushFireButton(s, 0);
      break;
    case 'eng2FireHandle':
      pushFireButton(s, 1);
      break;
    case 'apuFire':
      toggleApuFire(s);
      break;
    case 'apuFireHandle':
      pushFireButton(s, APU_LOOP);
      break;
    case 'eng1Agent1':
    case 'eng1Agent2':
    case 'eng2Agent1':
    case 'eng2Agent2':
      dischargeAgent(s, Number(control[3]) - 1, control.endsWith('1') ? 0 : 1);
      break;
    case 'apuAgent':
      dischargeAgent(s, APU_LOOP, 0);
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
  if (AIR_CONTROLS.has(control)) handleAirControl(s, control as AirControl);
  updateElectrical(s, 0);
  stepFuelSystem(s, 0);
  stepAirData(s);
  updateFlightControls(s);
  updateWarnings(s);
}
