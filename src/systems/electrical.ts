/** Distribution électrique simplifiée : batteries, prise de parc, générateurs. */

import type { SimState } from '../core/bus';

export type ElectricalControl = 'bat1' | 'bat2' | 'extPwr' | 'gen1' | 'gen2';

export function updateElectrical(s: SimState): void {
  const e = s.systems.electrical;
  const apu = s.systems.apu;
  const apuGenPowered = apu.genOn && apu.available;
  const gen1Powered = e.gen1 && s.engines[0].running;
  const gen2Powered = e.gen2 && s.engines[1].running;

  e.apuGenPowered = apuGenPowered;
  e.gen1Powered = gen1Powered;
  e.gen2Powered = gen2Powered;
  e.acBusPowered = e.extPwr || apuGenPowered || gen1Powered || gen2Powered;
  e.dcBusPowered = e.bat1 || e.bat2 || e.acBusPowered;
  e.acVoltage = e.acBusPowered ? 115 : 0;
  e.frequency = e.acBusPowered ? 400 : 0;
  e.batteryVoltage = e.bat1 || e.bat2 ? 28 : e.acBusPowered ? 28 : 0;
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
  }
  updateElectrical(s);
}
