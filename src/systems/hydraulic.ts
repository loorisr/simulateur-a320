/**
 * Hydraulics: GREEN (ENG 1 pump), BLUE (electric pump + RAT), YELLOW (ENG 2
 * pump + electric pump), automatic PTU between GREEN and YELLOW, brakes
 * (NORM on GREEN, ALTN on YELLOW + accumulator), brake temperature and fans.
 */

import type { HydraulicCircuit, SimState } from '../core/bus';
import { clamp } from '../core/units';

export type HydraulicControl =
  | 'hydGreen'
  | 'hydBlue'
  | 'hydYellow'
  | 'ptu'
  | 'hydLeakGreen'
  | 'hydLeakBlue'
  | 'hydLeakYellow'
  | 'yellowElecPump'
  | 'blueOvrd'
  | 'brakeFans';

const NOMINAL_PSI = 3000;
const PTU_DELTA_PSI = 500;
/** Pressure considered "available" by the consumers (ECAM LO PR threshold). */
export const HYD_LO_PSI = 1450;

function hasFluid(c: HydraulicCircuit): boolean {
  return c.reservoirPct > 3;
}

/** Recomputes pump outputs, PTU, pressures and brake source. */
export function updateHydraulics(s: SimState, dt = 0.1): void {
  const h = s.systems.hyd;
  const e = s.systems.electrical;
  const eng1 = s.engines[0].running;
  const eng2 = s.engines[1].running;
  const anyEngine = eng1 || eng2;

  // Main pumps (engine-driven or electric) and their power sources.
  h.green.pumpRunning = h.green.pumpOn && eng1;
  const blueElec = h.blue.pumpOn && e.ac1Powered && (anyEngine || h.blueOvrd);
  h.blue.pumpRunning = blueElec;
  h.yellow.pumpRunning = h.yellow.pumpOn && eng2;
  const yellowElec = h.yellowElecPump && e.ac2Powered;
  const rat = e.ratPowered;

  const greenSource = h.green.pumpRunning && hasFluid(h.green);
  const blueSource = (blueElec || rat) && hasFluid(h.blue);
  const yellowSource = (h.yellow.pumpRunning || yellowElec) && hasFluid(h.yellow);

  // Pressure builds in a couple of seconds and bleeds off when unpowered.
  const ramp = (c: HydraulicCircuit, target: number, rise: number) => {
    const rate = c.pressurePsi < target ? rise : 900;
    const step = rate * dt;
    c.pressurePsi =
      c.pressurePsi < target ? Math.min(target, c.pressurePsi + step) : Math.max(target, c.pressurePsi - step);
  };
  ramp(h.green, greenSource ? NOMINAL_PSI : 0, 2500);
  // The RAT alone gives ~2500 PSI.
  ramp(h.blue, blueSource ? (blueElec ? NOMINAL_PSI : 2500) : 0, 2500);
  ramp(h.yellow, yellowSource ? NOMINAL_PSI : 0, 2500);

  // PTU: inhibited during the first engine start (one engine, park brake ON).
  h.ptuInhibited = s.onGround && s.parkingBrake && eng1 !== eng2;
  const delta = h.green.pressurePsi - h.yellow.pressurePsi;
  // Starts above 500 PSI of difference, then runs while one side has no pump.
  h.ptuActive =
    h.ptuOn &&
    !h.ptuInhibited &&
    greenSource !== yellowSource &&
    hasFluid(h.green) &&
    hasFluid(h.yellow) &&
    (h.ptuActive || Math.abs(delta) > PTU_DELTA_PSI);
  if (h.ptuActive) {
    // The PTU keeps the failed side around 2,800 PSI (power, not fluid, is transferred).
    if (delta > 0) h.yellow.pressurePsi = Math.max(h.yellow.pressurePsi, h.green.pressurePsi - 200);
    else h.green.pressurePsi = Math.max(h.green.pressurePsi, h.yellow.pressurePsi - 200);
  }

  // Leaks drain the reservoir (about 50 s to empty).
  for (const c of [h.green, h.blue, h.yellow]) {
    if (c.leak) c.reservoirPct = Math.max(0, c.reservoirPct - 2 * dt);
  }

  // Brake accumulator on the yellow (ALTN) side.
  if (h.yellow.pressurePsi > HYD_LO_PSI) {
    h.brakeAccuPsi = Math.min(NOMINAL_PSI, h.brakeAccuPsi + 3000 * dt);
  } else if (s.brake > 0.1 || s.parkingBrake) {
    h.brakeAccuPsi = Math.max(0, h.brakeAccuPsi - 1200 * dt * Math.max(s.brake, 0.1));
  }

  // NORM braking needs GREEN, anti-skid and no park brake; otherwise ALTN on
  // YELLOW (with anti-skid), then the accumulator alone (no anti-skid).
  if (h.green.pressurePsi > HYD_LO_PSI && h.antiSkid && !s.parkingBrake) {
    h.brakeMode = 'NORM';
    h.brakePressurePsi = h.green.pressurePsi;
  } else if (h.yellow.pressurePsi > HYD_LO_PSI) {
    h.brakeMode = h.antiSkid ? 'ALTN' : 'ALTN_NO_ASKID';
    h.brakePressurePsi = Math.min(h.yellow.pressurePsi, 1000 + 2000 * Math.max(s.brake, s.parkingBrake ? 0.33 : 0));
  } else if (h.brakeAccuPsi > 500) {
    h.brakeMode = 'ACCU';
    h.brakePressurePsi = h.brakeAccuPsi * 0.66;
  } else {
    h.brakeMode = 'NONE';
    h.brakePressurePsi = 0;
  }
  h.brakeHot = h.brakeTempC > 300;
}

/** Anti-skid effective only on NORM or ALTN (not on accumulator alone). */
export function antiSkidActive(s: SimState): boolean {
  const m = s.systems.hyd.brakeMode;
  return m === 'NORM' || m === 'ALTN';
}

/** Heat sink of one carbon brake (J/°C): an RTO at MTOW gives ~600 °C. */
export const BRAKE_HEAT_CAPACITY_J_PER_C = 58000;
/** The fuse plugs deflate the tyre above this brake temperature. */
export const FUSE_PLUG_BRAKE_C = 800;

/**
 * Brake energy (J) absorbed by the 4 main wheels; leftShare 0..1 for the
 * differential braking (wheels 1-2 left, 3-4 right).
 */
export function addBrakeEnergy(s: SimState, joules: number, leftShare = 0.5): void {
  const t = s.systems.hyd.brakeTempsC;
  for (let i = 0; i < 4; i += 1) {
    const share = (i < 2 ? leftShare : 1 - leftShare) / 2;
    t[i] = Math.min(1100, t[i] + (joules * share) / BRAKE_HEAT_CAPACITY_J_PER_C);
  }
}

export function stepHydraulic(s: SimState, dt: number): void {
  updateHydraulics(s, dt);
  const h = s.systems.hyd;
  // Brake fans (ground) or airflow in flight (gear down) cool the brakes.
  const tau = h.brakeFans && s.onGround ? 600 : s.onGround ? 2400 : s.gearDown ? 900 : 1800;
  h.brakeTempsC.forEach((t, i) => {
    h.brakeTempsC[i] = t + (s.oatC - t) * Math.min(1, dt / tau);
    // Tyre pressure follows its temperature (lagging the brake); fuse plug.
    const tyreC = s.oatC + Math.max(0, h.brakeTempsC[i] - s.oatC) * 0.25;
    if (h.brakeTempsC[i] > FUSE_PLUG_BRAKE_C) h.tirePsi[i] = 0;
    else if (h.tirePsi[i] > 0) h.tirePsi[i] = (200 * (tyreC + 273)) / 293;
  });
  h.brakeTempC = Math.max(...h.brakeTempsC);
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
  else if (control === 'yellowElecPump') h.yellowElecPump = !h.yellowElecPump;
  else if (control === 'blueOvrd') h.blueOvrd = !h.blueOvrd;
  else if (control === 'brakeFans') h.brakeFans = !h.brakeFans;
  else h.ptuOn = !h.ptuOn;
  updateHydraulics(s, 0);
}

export function greenOk(s: SimState): boolean {
  return s.systems.hyd.green.pressurePsi > HYD_LO_PSI;
}
export function blueOk(s: SimState): boolean {
  return s.systems.hyd.blue.pressurePsi > HYD_LO_PSI;
}
export function yellowOk(s: SimState): boolean {
  return s.systems.hyd.yellow.pressurePsi > HYD_LO_PSI;
}

export function hydraulicPressureOk(s: SimState): boolean {
  return greenOk(s) || blueOk(s) || yellowOk(s);
}

export function brakePressureOk(s: SimState): boolean {
  return s.systems.hyd.brakePressurePsi > 500;
}
