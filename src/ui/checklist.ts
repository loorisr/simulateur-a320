import type { SimState } from '../core/bus';
import { allDoorsClosed } from '../systems/doors';

export interface ChecklistItem {
  id: string;
  label: string;
  auto?: (s: SimState) => boolean;
  manual?: boolean;
}

export interface ChecklistGroup {
  title: string;
  items: ChecklistItem[];
}

export const CHECKLIST_GROUPS: ChecklistGroup[] = [
  {
    title: 'COCKPIT PREPARATION',
    items: [
      { id: 'bat1', label: 'BAT 1 … ON', auto: (s) => s.systems.electrical.bat1 },
      { id: 'bat2', label: 'BAT 2 … ON', auto: (s) => s.systems.electrical.bat2 },
      { id: 'ext', label: 'EXT PWR … ON', auto: (s) => s.systems.electrical.extPwr || s.systems.electrical.apuGenPowered },
      { id: 'adirs', label: 'ADIRS 1-2-3 … NAV / ALIGNED', auto: (s) => s.systems.adirs.every((u) => u.mode === 'NAV' && u.aligned) },
      { id: 'brief', label: 'Departure and approach briefing', manual: true },
    ],
  },
  {
    title: 'APU / AIR',
    items: [
      { id: 'apuMaster', label: 'APU MASTER … ON', auto: (s) => s.systems.apu.masterOn },
      { id: 'apuAvail', label: 'APU … AVAIL', auto: (s) => s.systems.apu.available },
      { id: 'apuGen', label: 'APU GEN … ON', auto: (s) => s.systems.apu.genOn },
      { id: 'pumpsL', label: 'L TK PUMPS … ON', auto: (s) => s.systems.fuel.pumpLeft.every(Boolean) },
      { id: 'pumpsR', label: 'R TK PUMPS … ON', auto: (s) => s.systems.fuel.pumpRight.every(Boolean) },
      { id: 'xbleed', label: 'APU BLEED + X BLEED … ON', auto: (s) => s.systems.apu.bleedOn && s.systems.air.xBleed },
      { id: 'packs', label: 'PACK 1 + PACK 2 … ON', auto: (s) => s.systems.electrical.acBusPowered && s.systems.air.pack1 && s.systems.air.pack2 },
    ],
  },
  {
    title: 'ENGINE START',
    items: [
      { id: 'engMode', label: 'ENG MODE … START', auto: (s) => s.systems.engineMode === 'START' },
      { id: 'master2', label: 'ENG MASTER 2 … ON', auto: (s) => s.engines[1].masterOn },
      { id: 'eng2', label: 'ENG 2 … RUN / N2 stable', auto: (s) => s.engines[1].running && s.engines[1].n2 > 55 },
      { id: 'master1', label: 'ENG MASTER 1 … ON', auto: (s) => s.engines[0].masterOn },
      { id: 'eng1', label: 'ENG 1 … RUN / N2 stable', auto: (s) => s.engines[0].running && s.engines[0].n2 > 55 },
      { id: 'engModeNorm', label: 'ENG MODE … NORM', auto: (s) => s.engines.every((e) => e.running) && s.systems.engineMode === 'NORM' },
    ],
  },
  {
    title: 'AFTER START',
    items: [
      { id: 'extOff', label: 'EXT PWR … OFF', auto: (s) => s.engines.every((e) => e.running) && !s.systems.electrical.extPwr },
      { id: 'apuBleedOff', label: 'APU BLEED … OFF', auto: (s) => s.engines.every((e) => e.running) && !s.systems.apu.bleedOn },
      { id: 'apuMasterOff', label: 'APU MASTER … OFF', auto: (s) => s.engines.every((e) => e.running) && !s.systems.apu.masterOn },
      { id: 'beacon', label: 'BEACON … ON', auto: (s) => s.systems.lights.beacon },
    ],
  },
  {
    title: 'BEFORE TAKEOFF',
    items: [
      { id: 'doorsClosed', label: 'DOORS + CARGO … CLOSED', auto: (s) => allDoorsClosed(s.systems.doors) },
      { id: 'parkOff', label: 'PARKING BRAKE … OFF', auto: (s) => !s.parkingBrake },
      { id: 'flaps', label: 'FLAPS … 1+F / 2', auto: (s) => s.flaps >= 1 },
      { id: 'takeoff', label: 'TOGA then rotate at VR', auto: (s) => !s.onGround },
      { id: 'ap', label: 'AP1 + A/THR … ON', auto: (s) => (s.ap1 || s.ap2) && s.athr },
      { id: 'gearUp', label: 'GEAR … UP', auto: (s) => !s.gearDown },
      { id: 'flapsUp', label: 'FLAPS … UP', auto: (s) => !s.onGround && s.phase !== 'PREFLIGHT' && s.flaps === 0 },
    ],
  },
  {
    title: 'CRUISE / DESCENT',
    items: [
      { id: 'cruise', label: 'CRUISE reached', auto: (s) => s.phase === 'CRUISE' },
      { id: 'descent', label: 'DESCENT / T/D', auto: (s) => s.phase === 'DESCENT' || s.phase === 'APPROACH' },
    ],
  },
  {
    title: 'APPROACH / LANDING',
    items: [
      { id: 'appr', label: 'APPR … LOC + G/S', auto: (s) => s.latMode === 'LOC' || s.vertMode === 'GS' },
      { id: 'autoland', label: 'AUTOLAND … ARMED', auto: (s) => s.autolandPhase !== 'OFF' },
      { id: 'flapsLand', label: 'FLAPS … 3 / FULL', auto: (s) => s.flaps >= 3 },
      { id: 'gearDown', label: 'GEAR … DOWN', auto: (s) => (s.phase === 'APPROACH' || s.phase === 'DONE') && s.gearDown },
      { id: 'landed', label: 'TOUCHDOWN / ROLLOUT', auto: (s) => s.phase === 'DONE' },
      { id: 'reversers', label: 'REVERSERS … DEPLOYED', auto: (s) => s.reverserDeployed || (s.phase === 'DONE' && s.gsKt < 40) },
    ],
  },
  {
    title: 'STOP / PARKING',
    items: [
      { id: 'park', label: 'PARKING BRAKE … ON', auto: (s) => s.phase === 'DONE' && s.parkingBrake },
      { id: 'engOff', label: 'ENG MASTER 1 + 2 … OFF', auto: (s) => s.phase === 'DONE' && !s.engines[0].masterOn && !s.engines[1].masterOn },
      { id: 'pumpsOff', label: 'FUEL PUMPS … OFF', auto: (s) => s.phase === 'DONE' && ![...s.systems.fuel.pumpLeft, ...s.systems.fuel.pumpRight].some(Boolean) },
      { id: 'apuOff', label: 'APU … OFF', auto: (s) => s.phase === 'DONE' && !s.systems.apu.masterOn },
      { id: 'powerOff', label: 'BATTERIES / EXT PWR … OFF', auto: (s) => s.phase === 'DONE' && !s.systems.electrical.bat1 && !s.systems.electrical.bat2 && !s.systems.electrical.extPwr },
      { id: 'shutdown', label: 'Aircraft powered down', manual: true },
    ],
  },
];

export function checklistItemDone(item: ChecklistItem, state: SimState, manual: Record<string, boolean>): boolean {
  if (item.manual) return !!manual[item.id];
  return item.auto ? item.auto(state) : false;
}
