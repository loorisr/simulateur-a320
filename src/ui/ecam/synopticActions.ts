/** Actions triggered by the clickable areas of the ECAM synoptics. */

import type { SimState } from '../../core/bus';
import type { SimCommand } from '../../worker/protocol';
import type { SystemControl } from '../../systems';
import type { SdPage } from './ECAM';

export type SynopticAction =
  | { kind: 'command'; command: SimCommand }
  | { kind: 'page'; page: SdPage };

const SYSTEM_ACTIONS: Record<string, SystemControl> = {
  bat1: 'bat1',
  bat2: 'bat2',
  extPwr: 'extPwr',
  gen1: 'gen1',
  gen2: 'gen2',
  rat: 'rat',
  busTie: 'busTie',
  bleed1: 'bleed1',
  bleed2: 'bleed2',
  yellowElecPump: 'yellowElecPump',
  blueOvrd: 'blueOvrd',
  brakeFans: 'brakeFans',
  ramAir: 'ramAir',
  elac1: 'elac1',
  elac2: 'elac2',
  sec1: 'sec1',
  sec2: 'sec2',
  sec3: 'sec3',
  fac1: 'fac1',
  fac2: 'fac2',
  apuGen: 'apuGen',
  apuMaster: 'apuMaster',
  apuStart: 'apuStart',
  apuBleed: 'apuBleed',
  fuelLeft: 'fuelLeft',
  fuelRight: 'fuelRight',
  fuelCenter: 'fuelCenter',
  fuelL1: 'fuelL1',
  fuelL2: 'fuelL2',
  fuelR1: 'fuelR1',
  fuelR2: 'fuelR2',
  fuelC1: 'fuelC1',
  fuelC2: 'fuelC2',
  xFeed: 'xFeed',
  hydGreen: 'hydGreen',
  hydBlue: 'hydBlue',
  hydYellow: 'hydYellow',
  ptu: 'ptu',
  hydLeakGreen: 'hydLeakGreen',
  hydLeakBlue: 'hydLeakBlue',
  hydLeakYellow: 'hydLeakYellow',
  pack1: 'pack1',
  pack2: 'pack2',
  xBleed: 'xBleed',
  wingAntiIce: 'wingAntiIce',
  engAntiIce1: 'engAntiIce1',
  engAntiIce2: 'engAntiIce2',
  bleedLeakA: 'bleedLeakA',
  bleedLeakB: 'bleedLeakB',
  pressMode: 'pressMode',
  outflowUp: 'outflowUp',
  door1L: 'door1L',
  door1R: 'door1R',
  door2L: 'door2L',
  door2R: 'door2R',
  cargoFwd: 'cargoFwd',
  cargoAft: 'cargoAft',
  slide1L: 'slide1L',
  slide1R: 'slide1R',
  slide2L: 'slide2L',
  slide2R: 'slide2R',
  evac: 'evac',
  engMaster1: 'engMaster1',
  engMaster2: 'engMaster2',
  ecamClr: 'ecamClr',
  ecamRcl: 'ecamRcl',
  emerCanc: 'emerCanc',
  toConfig: 'toConfig',
};

const PAGE_ACTIONS: Record<string, SdPage> = {
  'page:ENG': 'ENG',
  'page:BLEED': 'BLEED',
  'page:PRESS': 'PRESS',
  'page:ELEC': 'ELEC',
  'page:HYD': 'HYD',
  'page:FUEL': 'FUEL',
  'page:APU': 'APU',
  'page:COND': 'COND',
  'page:DOOR': 'DOOR',
  'page:WHEEL': 'WHEEL',
  'page:FCTL': 'FCTL',
  'page:CRUISE': 'CRUISE',
  'page:STATUS': 'STATUS',
};

const AUTOBRAKE_ORDER = ['OFF', 'LO', 'MED', 'MAX'] as const;

export function synopticAction(id: string, state: SimState): SynopticAction | null {
  const page = PAGE_ACTIONS[id];
  if (page) return { kind: 'page', page };

  const control = SYSTEM_ACTIONS[id];
  if (control) return { kind: 'command', command: { type: 'system', control } };

  if (id === 'autobrake') {
    const index = AUTOBRAKE_ORDER.indexOf(state.autobrake);
    const next = AUTOBRAKE_ORDER[(index + 1) % AUTOBRAKE_ORDER.length];
    return {
      kind: 'command',
      command: { type: 'config', action: 'autobrake', autobrake: next },
    };
  }

  if (
    id === 'gear' ||
    id === 'flapsDown' ||
    id === 'spoilers' ||
    id === 'reversers' ||
    id === 'parkingBrake'
  ) {
    return {
      kind: 'command',
      command: { type: 'config', action: id },
    };
  }

  return null;
}
