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

function take(s: SimState, kg: number, side: 'left' | 'right' | 'apu' | 'both'): number {
  const f = s.systems.fuel;
  let remaining = Math.max(0, kg);
  const takeFrom = (tank: 'innerLeftKg' | 'innerRightKg' | 'centerKg' | 'outerLeftKg' | 'outerRightKg') => {
    if (remaining <= 0) return;
    const qty = f[tank];
    const used = Math.min(qty, remaining);
    f[tank] = qty - used;
    remaining -= used;
  };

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

/** Consumption to distribute across tanks. */
export function consumeFuelFromTanks(
  s: SimState,
  kg: number,
  side: 'left' | 'right' | 'apu' | 'both' = 'both',
): void {
  take(s, kg, side);
}

export function feedAvailable(s: SimState, side: 'left' | 'right'): boolean {
  const f = s.systems.fuel;
  const ac = s.systems.electrical.acBusPowered;
  if (!ac) return false;
  if (side === 'left') {
    const own = f.pumpLeft && f.innerLeftKg > 0;
    const cross = f.xFeed && f.pumpRight && f.innerRightKg > 0;
    const center = f.pumpCenter && f.centerKg > 0;
    return own || cross || center;
  }
  const own = f.pumpRight && f.innerRightKg > 0;
  const cross = f.xFeed && f.pumpLeft && f.innerLeftKg > 0;
  const center = f.pumpCenter && f.centerKg > 0;
  return own || cross || center;
}

export function stepFuelSystem(s: SimState, dt: number): void {
  const f = s.systems.fuel;
  const ac = s.systems.electrical.acBusPowered;
  f.feedPressureLeft = feedAvailable(s, 'left');
  f.feedPressureRight = feedAvailable(s, 'right');
  f.lowPressure = f.feedPressureLeft === false || f.feedPressureRight === false;

  // Fuel temperature follows the outside air with a long lag (cold soak).
  const tempTarget = Math.min(s.oatC, 15 - Math.max(0, s.altFt - 20000) / 2500);
  f.fuelTempC += (tempTarget - f.fuelTempC) * Math.min(1, dt / 600);

  // Automatic center-to-wing transfer.
  if (ac && f.pumpCenter && f.centerKg > 0) {
    const rate = 6000 / 3600;
    const amount = Math.min(f.centerKg, rate * dt);
    const target = f.innerLeftKg <= f.innerRightKg ? 'innerLeftKg' : 'innerRightKg';
    const capacityLeft = 5435 - f.innerLeftKg;
    if (target === 'innerLeftKg' && capacityLeft > 0) {
      const moved = Math.min(amount, capacityLeft);
      f.centerKg -= moved;
      f.innerLeftKg += moved;
    } else {
      const capacityRight = 5435 - f.innerRightKg;
      if (capacityRight > 0) {
        const moved = Math.min(amount, capacityRight);
        f.centerKg -= moved;
        f.innerRightKg += moved;
      }
    }
  }

  // Running engines without fuel pressure shut down.
  for (let i = 0; i < 2; i += 1) {
    const eng = s.engines[i];
    const feed = i === 0 ? f.feedPressureLeft : f.feedPressureRight;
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
  f.feedPressureLeft = feedAvailable(s, 'left');
  f.feedPressureRight = feedAvailable(s, 'right');
  syncFuelTotals(s);
}
