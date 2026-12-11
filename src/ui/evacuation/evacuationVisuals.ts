import type { SimState } from '../../core/bus';

export interface EvacDoorVisual {
  index: number;
  label: string;
  side: 'L' | 'R';
  open: boolean;
  armed: boolean;
  deployed: boolean;
  y: number;
}

const DOOR_KEYS = ['door1L', 'door1R', 'door2L', 'door2R'] as const;
const DOOR_LABELS = ['1L', '1R', '2L', '2R'] as const;

export function evacuationDoors(s: SimState): EvacDoorVisual[] {
  return DOOR_KEYS.map((key, index) => ({
    index,
    label: DOOR_LABELS[index],
    side: index % 2 === 0 ? 'L' : 'R',
    open: s.systems.doors[key],
    armed: s.systems.emergency.slidesArmed[index],
    deployed: s.systems.emergency.slidesDeployed[index],
    y: index < 2 ? 138 : 308,
  }));
}

export function evacuationSummary(s: SimState) {
  const doors = evacuationDoors(s);
  return {
    doors,
    armed: doors.filter((d) => d.armed).length,
    deployed: doors.filter((d) => d.deployed).length,
    open: doors.filter((d) => d.open).length,
    active: s.systems.emergency.evacuationActive,
  };
}
