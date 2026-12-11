/** Air conditioning: packs, cabin temperatures, hot air, X BLEED and anti-ice. */

import type { SimState } from '../core/bus';
import { clamp } from '../core/units';

export type AirControl =
  | 'pack1'
  | 'pack2'
  | 'packFlow'
  | 'hotAir1'
  | 'hotAir2'
  | 'xBleed'
  | 'wingAntiIce'
  | 'engAntiIce1'
  | 'engAntiIce2'
  | 'bleedLeakA'
  | 'bleedLeakB'
  | 'tempCockpitUp'
  | 'tempCockpitDown'
  | 'tempFwdUp'
  | 'tempFwdDown'
  | 'tempAftUp'
  | 'tempAftDown';

function move(current: number, target: number, tau: number, dt: number): number {
  return current + (target - current) * Math.min(1, dt / tau);
}

export function updateAirSupply(s: SimState): boolean {
  const air = s.systems.air;
  const apuAir =
    s.systems.apu.available && s.systems.apu.bleedOn && air.xBleed;
  const engineAir = s.engines.some((eng) => eng.running);
  // A bleed leak isolates its side; both leaks cut the supply.
  const leakBoth = air.bleedLeakA && air.bleedLeakB;
  const leakSingle = air.bleedLeakA || air.bleedLeakB;
  air.supply = (apuAir || engineAir) && !leakBoth;
  // Single leak: degraded pressure, duct overheat risk.
  air.ductOverheat = leakSingle || air.ductTempC > 85;
  return air.supply;
}

/** Extra fuel penalty (fraction) when anti-ice bleeds engine air. */
export function antiIceFuelFactor(s: SimState): number {
  const air = s.systems.air;
  let f = 1;
  if (air.wingAntiIce) f += 0.03;
  if (air.engAntiIce1) f += 0.012;
  if (air.engAntiIce2) f += 0.012;
  return f;
}

export function stepAir(s: SimState, dt: number): void {
  const air = s.systems.air;
  const ac = s.systems.electrical.acBusPowered;
  const supply = updateAirSupply(s);
  const packs = ac && supply && (air.pack1 || air.pack2);
  const packCount = (air.pack1 ? 1 : 0) + (air.pack2 ? 1 : 0);
  const flowTau = air.packFlow === 'HI' ? 12 : air.packFlow === 'LO' ? 40 : 22;
  const tau = packCount === 2 ? flowTau : packCount === 1 ? flowTau * 1.6 : 180;

  const zones: Array<{ key: 'cockpitC' | 'cabinFwdC' | 'cabinAftC'; targetKey: 'targetCockpitC' | 'targetCabinFwdC' | 'targetCabinAftC'; hot: boolean }> = [
    { key: 'cockpitC', targetKey: 'targetCockpitC', hot: air.hotAir1 },
    { key: 'cabinFwdC', targetKey: 'targetCabinFwdC', hot: air.hotAir1 || air.hotAir2 },
    { key: 'cabinAftC', targetKey: 'targetCabinAftC', hot: air.hotAir2 },
  ];

  for (const zone of zones) {
    const target = packs
      ? clamp(air[zone.targetKey] + (zone.hot ? 1.5 : 0), 18, 30)
      : s.oatC;
    air[zone.key] = move(air[zone.key], target, packs ? tau : 240, dt);
  }

  const ductTarget = packs
    ? clamp(
        (air.targetCockpitC + air.targetCabinFwdC + air.targetCabinAftC) / 3 +
          (air.hotAir1 || air.hotAir2 ? 8 : 0) +
          (air.bleedLeakA || air.bleedLeakB ? 25 : 0),
        5,
        95,
      )
    : s.oatC;
  air.ductTempC = move(air.ductTempC, ductTarget, 14, dt);
  air.ductOverheat = air.ductOverheat || air.ductTempC > 85;

  // Output of each pack: cold if the pack is supplied, otherwise outside
  // temperature. Hot air slightly raises the output target.
  const pack1Target = ac && supply && air.pack1
    ? clamp((air.targetCockpitC + air.targetCabinFwdC) / 2 - 9 + (air.hotAir1 ? 4 : 0), -10, 30)
    : s.oatC;
  const pack2Target = ac && supply && air.pack2
    ? clamp((air.targetCabinFwdC + air.targetCabinAftC) / 2 - 9 + (air.hotAir2 ? 4 : 0), -10, 30)
    : s.oatC;
  air.pack1OutC = move(air.pack1OutC, pack1Target, 18, dt);
  air.pack2OutC = move(air.pack2OutC, pack2Target, 18, dt);
}

export function handleAirControl(s: SimState, control: AirControl): void {
  const air = s.systems.air;
  switch (control) {
    case 'pack1':
      air.pack1 = !air.pack1;
      break;
    case 'pack2':
      air.pack2 = !air.pack2;
      break;
    case 'packFlow':
      air.packFlow = air.packFlow === 'LO' ? 'NORM' : air.packFlow === 'NORM' ? 'HI' : 'LO';
      break;
    case 'hotAir1':
      air.hotAir1 = !air.hotAir1;
      break;
    case 'hotAir2':
      air.hotAir2 = !air.hotAir2;
      break;
    case 'xBleed':
      air.xBleed = !air.xBleed;
      break;
    case 'wingAntiIce':
      air.wingAntiIce = !air.wingAntiIce;
      break;
    case 'engAntiIce1':
      air.engAntiIce1 = !air.engAntiIce1;
      break;
    case 'engAntiIce2':
      air.engAntiIce2 = !air.engAntiIce2;
      break;
    case 'bleedLeakA':
      air.bleedLeakA = !air.bleedLeakA;
      break;
    case 'bleedLeakB':
      air.bleedLeakB = !air.bleedLeakB;
      break;
    case 'tempCockpitUp':
      air.targetCockpitC = clamp(air.targetCockpitC + 1, 18, 30);
      break;
    case 'tempCockpitDown':
      air.targetCockpitC = clamp(air.targetCockpitC - 1, 18, 30);
      break;
    case 'tempFwdUp':
      air.targetCabinFwdC = clamp(air.targetCabinFwdC + 1, 18, 30);
      break;
    case 'tempFwdDown':
      air.targetCabinFwdC = clamp(air.targetCabinFwdC - 1, 18, 30);
      break;
    case 'tempAftUp':
      air.targetCabinAftC = clamp(air.targetCabinAftC + 1, 18, 30);
      break;
    case 'tempAftDown':
      air.targetCabinAftC = clamp(air.targetCabinAftC - 1, 18, 30);
      break;
  }
  updateAirSupply(s);
}
