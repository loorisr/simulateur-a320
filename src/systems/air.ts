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
  | 'tempAftDown'
  | 'bleed1'
  | 'bleed2'
  | 'blowerOvrd'
  | 'extractOvrd'
  | 'avionicsSmoke';

function move(current: number, target: number, tau: number, dt: number): number {
  return current + (target - current) * Math.min(1, dt / tau);
}

/**
 * Bleed air: one engine bleed valve per side (closed automatically with the
 * APU bleed open, an engine start or a leak on that side), APU bleed on the
 * left duct, X BLEED valve AUTO (opens with APU bleed) / OPEN / SHUT.
 */
export function updateAirSupply(s: SimState): boolean {
  const air = s.systems.air;
  const apuBleed = s.systems.apu.available && s.systems.apu.bleedOn;
  const dcOk = s.systems.electrical.dcBusPowered;
  const starting = s.engines.some((eng) => eng.startValveOpen);
  air.bleed1Open = air.bleed1 && s.engines[0].running && !apuBleed && !air.bleedLeakA && dcOk;
  air.bleed2Open = air.bleed2 && s.engines[1].running && !apuBleed && !air.bleedLeakB && dcOk;
  air.xBleed =
    air.xBleedSel === 'OPEN' || (air.xBleedSel === 'AUTO' && apuBleed && !air.bleedLeakA && !air.bleedLeakB);
  const side1 = air.bleed1Open || apuBleed;
  const side2 = air.bleed2Open || (air.xBleed && side1);
  const side1Fed = side1 || (air.xBleed && air.bleed2Open);
  air.supply = side1Fed || side2;

  for (const i of [0, 1] as const) {
    const open = i === 0 ? air.bleed1Open : air.bleed2Open;
    const n2 = s.engines[i].n2;
    const psi = open ? 32 + Math.max(0, n2 - 60) * 0.5 : apuBleed && (i === 0 || air.xBleed) ? 36 : 0;
    const temp = open ? 150 + Math.max(0, n2 - 60) * 1.5 + (air.wingAntiIce ? 20 : 0) : s.oatC;
    if (i === 0) {
      air.bleed1Psi = psi;
      air.bleed1TempC = apuBleed ? 180 : temp;
    } else {
      air.bleed2Psi = psi;
      air.bleed2TempC = apuBleed && air.xBleed ? 180 : temp;
    }
  }

  // Pack flow control valves: AC power, air on their side, closed during
  // engine start.
  const ac = s.systems.electrical.acBusPowered;
  air.pack1Open = air.pack1 && ac && side1Fed && !starting;
  air.pack2Open = air.pack2 && ac && side2 && !starting;
  // A single leak: degraded pressure, duct overheat risk.
  air.ductOverheat = air.bleedLeakA || air.bleedLeakB || air.ductTempC > 85;
  return air.supply;
}

/** Avionics ventilation: skin valve schedule and smoke evacuation. */
export function stepAvionicsVent(s: SimState, dt: number): void {
  const v = s.systems.avncs;
  // Closed-circuit in flight; open (or intermediate when warm) on ground.
  v.skinValve = v.blowerOvrd || v.extractOvrd
    ? 'INTERM'
    : !s.onGround
      ? 'CLOSED'
      : s.oatC > 12
        ? 'OPEN'
        : 'INTERM';
  // Smoke clears after ~90 s with BLOWER + EXTRACT in OVRD (air overboard).
  if (v.smoke && v.blowerOvrd && v.extractOvrd) {
    v.smokeTimer += dt;
    if (v.smokeTimer > 90) {
      v.smoke = false;
      v.smokeTimer = 0;
    }
  }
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
  const packs = ac && supply && (air.pack1Open || air.pack2Open);
  const packCount = (air.pack1Open ? 1 : 0) + (air.pack2Open ? 1 : 0);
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
  const pack1Target = air.pack1Open
    ? clamp((air.targetCockpitC + air.targetCabinFwdC) / 2 - 9 + (air.hotAir1 ? 4 : 0), -10, 30)
    : s.oatC;
  const pack2Target = air.pack2Open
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
      air.xBleedSel = air.xBleedSel === 'AUTO' ? 'OPEN' : air.xBleedSel === 'OPEN' ? 'SHUT' : 'AUTO';
      break;
    case 'bleed1':
      air.bleed1 = !air.bleed1;
      break;
    case 'bleed2':
      air.bleed2 = !air.bleed2;
      break;
    case 'blowerOvrd':
      s.systems.avncs.blowerOvrd = !s.systems.avncs.blowerOvrd;
      break;
    case 'extractOvrd':
      s.systems.avncs.extractOvrd = !s.systems.avncs.extractOvrd;
      break;
    case 'avionicsSmoke':
      s.systems.avncs.smoke = !s.systems.avncs.smoke;
      s.systems.avncs.smokeTimer = 0;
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
