/** Passenger and cargo doors: states, locking and ground controls. */

import type { DoorsState, SimState } from '../core/bus';

export type DoorControl =
  | 'door1L'
  | 'door1R'
  | 'door2L'
  | 'door2R'
  | 'cargoFwd'
  | 'cargoAft';

export type EmergencyControl = 'slide1L' | 'slide1R' | 'slide2L' | 'slide2R' | 'evac';

export const SLIDE_LABELS = ['SLIDE 1L', 'SLIDE 1R', 'SLIDE 2L', 'SLIDE 2R'];

const DOOR_KEYS: Array<'door1L' | 'door1R' | 'door2L' | 'door2R'> = [
  'door1L',
  'door1R',
  'door2L',
  'door2R',
];

const DOOR_SLIDE_INDEX: Partial<Record<DoorControl, number>> = {
  door1L: 0,
  door1R: 1,
  door2L: 2,
  door2R: 3,
};

export const DOOR_LABELS: Record<DoorControl, string> = {
  door1L: 'DOOR 1L',
  door1R: 'DOOR 1R',
  door2L: 'DOOR 2L',
  door2R: 'DOOR 2R',
  cargoFwd: 'CARGO FWD',
  cargoAft: 'CARGO AFT',
};

function message(s: SimState, text: string): void {
  s.mcduMessage = text;
  s.mcduMessageAt = Date.now();
}

export function openDoorLabels(doors: DoorsState): string[] {
  return (Object.keys(DOOR_LABELS) as DoorControl[])
    .filter((id) => doors[id])
    .map((id) => DOOR_LABELS[id]);
}

export function allDoorsClosed(doors: DoorsState): boolean {
  return (Object.keys(DOOR_LABELS) as DoorControl[]).every((id) => !doors[id]);
}

export function toggleDoor(s: SimState, control: DoorControl): void {
  const label = DOOR_LABELS[control];
  if (!s.onGround) {
    message(s, `${label} — LOCKED IN FLIGHT`);
    return;
  }
  if (s.systems.press.deltaPsi > 0.5) {
    message(s, `${label} — CABIN PRESSURIZED`);
    return;
  }
  const opening = !s.systems.doors[control];
  s.systems.doors[control] = opening;

  const slide = DOOR_SLIDE_INDEX[control];
  if (opening && slide != null) {
    const emergency = s.systems.emergency;
    if (emergency.slidesArmed[slide]) {
      emergency.slidesArmed[slide] = false;
      emergency.slidesDeployed[slide] = true;
      message(s, `${label} OPEN — SLIDE DEPLOYED`);
      return;
    }
  }

  message(s, `${label} ${opening ? 'OPEN' : 'CLOSED'}`);
}

/** Arms or disarms a passenger door slide. */
export function toggleSlide(s: SimState, index: number): void {
  const emergency = s.systems.emergency;
  const label = SLIDE_LABELS[index];
  if (!s.onGround) {
    message(s, `${label} — ON GROUND ONLY`);
    return;
  }
  if (s.systems.doors[DOOR_KEYS[index]]) {
    message(s, `${label} — CLOSE THE DOOR FIRST`);
    return;
  }
  if (emergency.slidesDeployed[index]) {
    message(s, `${label} — ALREADY DEPLOYED`);
    return;
  }
  emergency.slidesArmed[index] = !emergency.slidesArmed[index];
  message(
    s,
    `${label} ${emergency.slidesArmed[index] ? 'ARMED' : 'DISARMED'}`,
  );
}

/** Evacuation command: horn + opening of the doors whose slide is armed. */
export function toggleEvacuation(s: SimState): void {
  const emergency = s.systems.emergency;
  if (!s.onGround) {
    message(s, 'EVACUATION — ON GROUND ONLY');
    return;
  }
  if (emergency.evacuationActive) {
    emergency.evacuationActive = false;
    message(s, 'EVACUATION — CANCELLED');
    return;
  }
  emergency.evacuationActive = true;
  let opened = 0;
  for (let i = 0; i < DOOR_KEYS.length; i += 1) {
    if (emergency.slidesArmed[i] && !s.systems.doors[DOOR_KEYS[i]]) {
      s.systems.doors[DOOR_KEYS[i]] = true;
      emergency.slidesArmed[i] = false;
      emergency.slidesDeployed[i] = true;
      opened += 1;
    }
  }
  message(
    s,
    opened > 0
      ? `EVACUATION — ${opened} SLIDE(S) DEPLOYED`
      : 'EVACUATION — HORN + LIGHTS',
  );
}
