/** Hydraulic circuits, PTU, brakes and brake temperature. */

import type { SimState } from '../core/bus';
import { clamp } from '../core/units';

export type HydraulicControl =
  | 'hydGreen'
  | 'hydBlue'
  | 'hydYellow'
  | 'ptu'
  | 'hydLeakGreen'
  | 'hydLeakBlue'
  | 'hydLeakYellow';

export function updateHydraulics(s: SimState): void {
  const h = s.systems.hyd;
  const ac = s.systems.electrical.acBusPowered;
  const ratPower = s.systems.electrical.ratPowered;
  const eng1 = s.engines[0].running;
  const eng2 = s.engines[1].running;

  // RAT drives the BLUE circuit in flight (emergency hydraulic power).
  const greenAvailable = h.green.pumpOn && (eng1 || ac) && !h.green.leak;
  const blueAvailable = (h.blue.pumpOn && ac && !h.blue.leak) || (ratPower && !h.blue.leak);
  const yellowAvailable = h.yellow.pumpOn && (eng2 || ac) && !h.yellow.leak;

  h.green.pressurePsi = greenAvailable ? 3000 : Math.max(0, h.green.pressurePsi - 900 * 0.1);
  h.blue.pressurePsi = blueAvailable ? 3000 : Math.max(0, h.blue.pressurePsi - 900 * 0.1);
  h.yellow.pressurePsi = yellowAvailable ? 3000 : Math.max(0, h.yellow.pressurePsi - 900 * 0.1);
  if (greenAvailable) h.green.pressurePsi = 3000;
  if (blueAvailable) h.blue.pressurePsi = 3000;
  if (yellowAvailable) h.yellow.pressurePsi = 3000;

  // Reservoir leak: quantity drains while the leak is active.
  for (const c of [h.green, h.blue, h.yellow]) {
    if (c.leak) c.reservoirPct = Math.max(0, c.reservoirPct - 0.4);
  }

  h.ptuActive = h.ptuOn && (h.green.pressurePsi > 1500 || h.yellow.pressurePsi > 1500);
  if (h.ptuActive) {
    const max = Math.max(h.green.pressurePsi, h.yellow.pressurePsi);
    h.green.pressurePsi = Math.max(h.green.pressurePsi, max);
    h.yellow.pressurePsi = Math.max(h.yellow.pressurePsi, max);
  }

  // Brake accumulator: a few applications remain available without pressure.
  if (Math.max(h.green.pressurePsi, h.yellow.pressurePsi) > 1500) {
    h.brakeAccuPsi = Math.min(3000, h.brakeAccuPsi + 300);
  } else if (s.brake > 0.1 || s.parkingBrake) {
    h.brakeAccuPsi = Math.max(0, h.brakeAccuPsi - 120);
  }
  const hydPressure = Math.max(h.green.pressurePsi, h.yellow.pressurePsi, h.brakeAccuPsi * 0.5);
  h.brakePressurePsi = hydPressure;
  h.brakeHot = h.brakeTempC > 300;
}

export function stepHydraulic(s: SimState, dt: number): void {
  updateHydraulics(s);
  const h = s.systems.hyd;
  const braking = s.onGround && (s.brake > 0.1 || s.autobrakeActive || s.parkingBrake);
  if (braking && h.brakePressurePsi > 500) {
    h.brakeTempC = clamp(h.brakeTempC + s.brake * 12 * dt, -50, 650);
  } else {
    h.brakeTempC += (s.oatC - h.brakeTempC) * Math.min(1, dt / 240);
  }
  h.brakeHot = h.brakeTempC > 300;
}

export function handleHydraulicControl(s: SimState, control: HydraulicControl): void {
  const h = s.systems.hyd;
  if (control === 'hydGreen') h.green.pumpOn = !h.green.pumpOn;
  else if (control === 'hydBlue') h.blue.pumpOn = !h.blue.pumpOn;
  else if (control === 'hydYellow') h.yellow.pumpOn = !h.yellow.pumpOn;
  else if (control === 'hydLeakGreen') h.green.leak = !h.green.leak;
  else if (control === 'hydLeakBlue') h.blue.leak = !h.blue.leak;
  else if (control === 'hydLeakYellow') h.yellow.leak = !h.yellow.leak;
  else h.ptuOn = !h.ptuOn;
  updateHydraulics(s);
}

export function hydraulicPressureOk(s: SimState): boolean {
  return Math.max(
    s.systems.hyd.green.pressurePsi,
    s.systems.hyd.blue.pressurePsi,
    s.systems.hyd.yellow.pressurePsi,
  ) > 1000;
}

export function brakePressureOk(s: SimState): boolean {
  return s.systems.hyd.brakePressurePsi > 500;
}
