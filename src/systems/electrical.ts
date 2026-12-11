/** Simplified electrical distribution: batteries, ground power, generators, RAT. */

import type { SimState } from '../core/bus';

export type ElectricalControl = 'bat1' | 'bat2' | 'extPwr' | 'gen1' | 'gen2' | 'rat';

function alert(s: SimState, text: string): void {
  s.alerts.message = text;
  s.alerts.messageAt = Date.now();
  s.mcduMessage = text;
  s.mcduMessageAt = Date.now();
}

export function updateElectrical(s: SimState): void {
  const e = s.systems.electrical;
  const apu = s.systems.apu;
  const apuGenPowered = apu.genOn && apu.available;
  const gen1Powered = e.gen1 && s.engines[0].running;
  const gen2Powered = e.gen2 && s.engines[1].running;
  const mainAc = e.extPwr || apuGenPowered || gen1Powered || gen2Powered;

  e.apuGenPowered = apuGenPowered;
  e.gen1Powered = gen1Powered;
  e.gen2Powered = gen2Powered;
  e.acBusPowered = mainAc;
  e.dcBusPowered = e.bat1 || e.bat2 || mainAc;

  // RAT auto-deployment when the aircraft is airborne, fast enough, and all
  // main AC sources are lost. Manual deployment remains available on the ground.
  if (!s.onGround && !mainAc && !e.ratDeployed && s.iasKt > 100) {
    e.ratDeployed = true;
    alert(s, 'RAT AUTO DEPLOYED — EMERGENCY GENERATOR');
  }

  const ratPower = e.ratDeployed && !s.onGround && s.iasKt > 100;
  e.ratPowered = ratPower;
  e.emergencyGenOnline = ratPower;
  // AC ESS is normally fed by the main AC bus. The emergency generator only
  // supplies the essential buses, not the whole aircraft.
  e.acEssPowered = mainAc || ratPower;
  e.dcEssPowered = e.dcBusPowered || ratPower;
  e.acVoltage = mainAc || ratPower ? 115 : 0;
  e.frequency = mainAc || ratPower ? 400 : 0;
  e.batteryVoltage = e.bat1 || e.bat2 ? 28 : mainAc ? 28 : 0;
  e.extPwrAvailable = s.onGround;
  if (!e.extPwrAvailable) e.extPwr = false;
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
