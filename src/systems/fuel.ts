/** Fuel: tanks, pumps, center transfer, engine feed. */

import type { SimState } from '../core/bus';
import { clamp } from '../core/units';

export function fuelTotal(s: SimState): number {
  const f = s.systems.fuel;
  return f.centerKg + f.innerLeftKg + f.innerRightKg + f.outerLeftKg + f.outerRightKg;
}

export function syncFuelTotals(s: SimState): void {
  s.fuelKg = Math.max(0, fuelTotal(s));
  s.grossWeightKg = s.zeroFuelKg + s.fuelKg;
}

/**
 * CTR TK MODE AUTO: the center pumps run (and, with their higher pressure,
 * feed the engines first) while the slats are retracted.
 * shortcut: the 2 min run after engine start is ignored, add it if the
 * takeoff center fuel burn matters.
 */
export function centerPumpsRunning(s: SimState): boolean {
  const f = s.systems.fuel;
  return f.pumpCenter && s.systems.electrical.acBusPowered && f.centerKg > 0 && s.flaps === 0;
}

function take(s: SimState, kg: number, side: 'left' | 'right' | 'apu' | 'both'): number {
  const f = s.systems.fuel;
  const centerFirst = side !== 'apu' && centerPumpsRunning(s);
  let remaining = Math.max(0, kg);
  const takeFrom = (tank: 'innerLeftKg' | 'innerRightKg' | 'centerKg' | 'outerLeftKg' | 'outerRightKg') => {
    if (remaining <= 0) return;
    const qty = f[tank];
    const used = Math.min(qty, remaining);
    f[tank] = qty - used;
    remaining -= used;
  };

  if (centerFirst) takeFrom('centerKg');
  if (side === 'both') {
    takeFrom('innerLeftKg');
    takeFrom('innerRightKg');
    takeFrom('centerKg');
  } else if (side === 'left') {
    takeFrom('innerLeftKg');
    takeFrom('centerKg');
    if (f.xFeed) takeFrom('innerRightKg');
  } else if (side === 'right') {
    takeFrom('innerRightKg');
    takeFrom('centerKg');
    if (f.xFeed) takeFrom('innerLeftKg');
  } else {
    takeFrom('innerLeftKg');
    takeFrom('centerKg');
  }
  const used = Math.max(0, kg - remaining);
  s.fuelUsedKg += used;
  syncFuelTotals(s);
  return used;
}

/** Consumption to distribute across tanks; returns the fuel actually burnt. */
export function consumeFuelFromTanks(
  s: SimState,
  kg: number,
  side: 'left' | 'right' | 'apu' | 'both' = 'both',
): number {
  return take(s, kg, side);
}

export function feedAvailable(s: SimState, side: 'left' | 'right'): boolean {
  const f = s.systems.fuel;
  const ac = s.systems.electrical.acBusPowered;
  if (!ac) return false;
  if (side === 'left') {
    const own = f.pumpLeft && f.innerLeftKg > 0;
    const cross = f.xFeed && f.pumpRight && f.innerRightKg > 0;
    const center = centerPumpsRunning(s);
    return own || cross || center;
  }
  const own = f.pumpRight && f.innerRightKg > 0;
  const cross = f.xFeed && f.pumpLeft && f.innerLeftKg > 0;
  const center = centerPumpsRunning(s);
  return own || cross || center;
}

/** Inner tank level that opens the outer-to-inner transfer valves. */
export const OUTER_XFER_KG = 750;
/**
 * Engine supplied by suction (no pump pressure) from its own inner tank.
 * shortcut: fuel assumed deaerated, so no flameout at the current FL; the
 * FL300 gravity ceiling is only shown as an ECAM limitation.
 */
export function gravityFeed(s: SimState, side: 'left' | 'right'): boolean {
  const f = s.systems.fuel;
  return (side === 'left' ? f.innerLeftKg : f.innerRightKg) > 0;
}

export function stepFuelSystem(s: SimState, dt: number): void {
  const f = s.systems.fuel;
  f.feedPressureLeft = feedAvailable(s, 'left');
  f.feedPressureRight = feedAvailable(s, 'right');
  f.lowPressure = f.feedPressureLeft === false || f.feedPressureRight === false;

  // Fuel temperature follows the outside air with a long lag (cold soak).
  const tempTarget = Math.min(s.oatC, 15 - Math.max(0, s.altFt - 20000) / 2500);
  f.fuelTempC += (tempTarget - f.fuelTempC) * Math.min(1, dt / 600);

  // FOB at engine start: reference for the FOB + FU leak check.
  if (!s.engines.some((e) => e.running)) f.initFobKg = fuelTotal(s) + s.fuelUsedKg;

  // Training failure: leak of 3000 kg/h from an inner tank.
  for (const [i, inner] of [
    [0, 'innerLeftKg'],
    [1, 'innerRightKg'],
  ] as const) {
    if (f.leak[i]) f[inner] = Math.max(0, f[inner] - (3000 / 3600) * dt);
  }

  // Outer tanks drain by gravity into the inner tanks once these reach 750 kg;
  // the valves stay open until the next refuel.
  const xferRate = (1800 / 3600) * dt;
  for (const [i, inner, outer] of [
    [0, 'innerLeftKg', 'outerLeftKg'],
    [1, 'innerRightKg', 'outerRightKg'],
  ] as const) {
    if (f[inner] < OUTER_XFER_KG && f[outer] > 0) f.outerXfer[i] = true;
    if (f.outerXfer[i] && f[outer] > 0) {
      const moved = Math.min(f[outer], xferRate, 5435 - f[inner]);
      f[outer] -= moved;
      f[inner] += moved;
    }
  }

  // Running engines without pump pressure keep running on gravity feed from
  // their inner tank; the center tank is unusable without its pumps.
  for (let i = 0; i < 2; i += 1) {
    const eng = s.engines[i];
    const side = i === 0 ? 'left' : 'right';
    const feed = (i === 0 ? f.feedPressureLeft : f.feedPressureRight) || gravityFeed(s, side);
    if (eng.running && !feed) {
      eng.running = false;
      s.alerts.message = `ENG ${i + 1} — FUEL PRESSURE`;
      s.alerts.messageAt = Date.now();
    }
  }

  if (fuelTotal(s) <= 0.1) {
    for (const eng of s.engines) {
      eng.running = false;
      eng.thrustN = 0;
      eng.fuelFlowKgH = 0;
    }
    if (s.systems.apu.running || s.systems.apu.starting) {
      s.systems.apu.running = false;
      s.systems.apu.starting = false;
      s.systems.apu.available = false;
      s.systems.apu.fuelFlowKgH = 0;
      s.alerts.message = 'FUEL EXHAUSTED';
      s.alerts.messageAt = Date.now();
    }
  }
  syncFuelTotals(s);
}

export function toggleFuelControl(
  s: SimState,
  control: 'fuelLeft' | 'fuelRight' | 'fuelCenter' | 'xFeed',
): void {
  const f = s.systems.fuel;
  if (control === 'fuelLeft') f.pumpLeft = !f.pumpLeft;
  else if (control === 'fuelRight') f.pumpRight = !f.pumpRight;
  else if (control === 'fuelCenter') f.pumpCenter = !f.pumpCenter;
  else f.xFeed = !f.xFeed;
  f.feedPressureLeft = feedAvailable(s, 'left');
  f.feedPressureRight = feedAvailable(s, 'right');
}

/** FOB + fuel used below the FOB at engine start: a leak. */
export function fuelLeakDiscrepancyKg(s: SimState): number {
  return s.systems.fuel.initFobKg - (fuelTotal(s) + s.fuelUsedKg);
}

export function clampFuelTanks(s: SimState): void {
  const f = s.systems.fuel;
  f.centerKg = clamp(f.centerKg, 0, 6480);
  f.innerLeftKg = clamp(f.innerLeftKg, 0, 5435);
  f.innerRightKg = clamp(f.innerRightKg, 0, 5435);
  f.outerLeftKg = clamp(f.outerLeftKg, 0, 690);
  f.outerRightKg = clamp(f.outerRightKg, 0, 690);
  syncFuelTotals(s);
}

/** Fills the tanks according to a total quantity (demo). */
export function setFuelTotal(s: SimState, totalKg: number): void {
  const f = s.systems.fuel;
  const total = Math.max(0, Math.min(18730, totalKg));
  f.centerKg = Math.min(1000, total);
  let remaining = total - f.centerKg;
  f.innerLeftKg = Math.min(2750, remaining / 2);
  f.innerRightKg = Math.min(2750, remaining - f.innerLeftKg);
  remaining -= f.innerLeftKg + f.innerRightKg;
  f.outerLeftKg = Math.min(690, remaining / 2);
  f.outerRightKg = Math.min(690, remaining - f.outerLeftKg);
  f.outerXfer = [false, false];
  f.initFobKg = total + s.fuelUsedKg;
  f.feedPressureLeft = feedAvailable(s, 'left');
  f.feedPressureRight = feedAvailable(s, 'right');
  syncFuelTotals(s);
}
