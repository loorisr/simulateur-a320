/**
 * Cabin pressure control: two CPCs alternating at each landing, AUTO schedule
 * (ground, pre-pressurization, climb, cruise, descent to LDG ELEV), manual
 * outflow valve, safety valves (8.6 / -0.5 PSI), RAM AIR, passenger oxygen.
 */

import type { SimState } from '../core/bus';
import { alertMessage } from '../core/bus';
import { clamp } from '../core/units';
import { isaAtAltitude, pressureAltitudeFt } from '../sim/atmosphere';
import { findAirport } from '../navdata/database';

export type PressControl =
  | 'pressMode'
  | 'outflowUp'
  | 'outflowDown'
  | 'ldgElevUp'
  | 'ldgElevDown'
  | 'ldgElevAuto'
  | 'ramAir';

const PSI = 6894.757;
/** Normal maximum differential pressure held by the CPC. */
export const MAX_DP_PSI = 8.06;
export const SAFETY_DP_PSI = 8.6;
const NEG_DP_PSI = -0.5;
export const EXCESS_CAB_ALT_FT = 9550;
const PAX_OXY_FT = 14000;

function pressurePsi(altFt: number): number {
  return isaAtAltitude(altFt).pressurePa / PSI;
}

function altFromPsi(psi: number): number {
  return pressureAltitudeFt(psi * PSI);
}

/** Pack inflow available to pressurize the cabin. */
function inflow(s: SimState): boolean {
  const air = s.systems.air;
  return air.pack1Open || air.pack2Open;
}

export function stepPressurization(s: SimState, dt: number): void {
  const p = s.systems.press;
  const ambientPsi = pressurePsi(s.altFt);

  if (p.ldgElevAuto) {
    p.ldgElevFt = findAirport(s.flightPlan.destination)?.elevFt ?? 0;
  }
  if (s.onGround) p.depElevFt = s.groundElevFt;

  // Schedule (AUTO).
  const prev = p.schedule;
  if (s.onGround) {
    const takeoffThrust = s.thrustRating === 'TOGA' || s.thrustRating === 'FLX';
    p.schedule = takeoffThrust ? 'TO' : 'GND';
    // The CPCs swap 70 s after each landing (immediately here).
    if (prev === 'DES' || prev === 'CRZ' || prev === 'CLB') p.activeSys = p.activeSys === 1 ? 2 : 1;
  } else if (s.phase === 'DESCENT' || s.phase === 'APPROACH' || (s.vsFpm < -500 && prev !== 'CLB')) {
    p.schedule = 'DES';
  } else if (Math.abs(s.vsFpm) < 300 && s.phase === 'CRUISE') {
    p.schedule = 'CRZ';
  } else if (s.vsFpm > 300 || prev === 'TO' || prev === 'GND') {
    p.schedule = 'CLB';
  }

  const packs = inflow(s);
  const leakFpm = Math.max(0, p.deltaPsi) * 150;
  let cabinVs: number;

  if (p.mode === 'MAN') {
    // Equilibrium opening for the current ΔP with the packs running.
    const eq = packs ? clamp(0.95 * (1 - p.deltaPsi / 10), 0.02, 1) : 0;
    cabinVs = (p.outflow - eq) * 6000 + (packs ? 0 : leakFpm);
    p.targetCabinAltFt = p.cabinAltFt;
  } else {
    const ambientAlt = s.altFt;
    // Lowest cabin altitude allowed by the max ΔP.
    const dpFloor = altFromPsi(ambientPsi + MAX_DP_PSI);
    let target: number;
    let vsMin = -750;
    let vsMax = 1000;
    switch (p.schedule) {
      case 'GND':
        target = ambientAlt;
        vsMin = -20000;
        vsMax = 20000;
        break;
      case 'TO':
        // Pre-pressurization: ΔP 0.1 PSI below the field.
        target = altFromPsi(ambientPsi + 0.1);
        break;
      case 'DES': {
        const ldg = altFromPsi(pressurePsi(p.ldgElevFt) + 0.1);
        target = Math.max(dpFloor, ldg);
        // Reach the landing elevation at touchdown.
        const minutesToLand = Math.max(1, (s.altFt - p.ldgElevFt) / Math.max(300, -s.vsFpm));
        vsMin = clamp((ldg - p.cabinAltFt) / minutesToLand, -750, -50);
        vsMax = 500;
        break;
      }
      default:
        target = clamp(Math.max(dpFloor, Math.min(p.depElevFt, p.ldgElevFt)), -500, 8000);
    }
    p.targetCabinAltFt = target;
    // On ground the outflow valve is fully open: fast equalization (~12 s).
    const gain = p.schedule === 'GND' ? 5 : 1;
    cabinVs = clamp((target - p.cabinAltFt) * gain, vsMin, vsMax);
    // Without pack inflow the cabin can only leak towards ambient.
    if (!packs && !s.onGround) cabinVs = Math.max(cabinVs, leakFpm);
    // Outflow opening that this rate implies (display).
    const eq = packs ? clamp(0.95 * (1 - p.deltaPsi / 10), 0.02, 1) : 0;
    p.outflow = s.onGround && p.schedule === 'GND' ? 1 : clamp(eq + cabinVs / 6000, 0, 1);
  }

  // RAM AIR only flows below 1 PSI ΔP: it vents the cabin towards ambient.
  if (p.ramAir && p.deltaPsi < 1 && !s.onGround) cabinVs = Math.max(cabinVs, leakFpm + 300);

  p.cabinAltFt += (cabinVs * dt) / 60;
  if (s.onGround && p.schedule === 'GND' && Math.abs(p.cabinAltFt - s.altFt) < 5) p.cabinAltFt = s.altFt;

  // Safety valves.
  let dp = pressurePsi(p.cabinAltFt) - ambientPsi;
  p.safetyValve = false;
  if (dp > SAFETY_DP_PSI) {
    p.cabinAltFt = altFromPsi(ambientPsi + SAFETY_DP_PSI);
    p.safetyValve = true;
  } else if (dp < NEG_DP_PSI) {
    p.cabinAltFt = altFromPsi(ambientPsi + NEG_DP_PSI);
    p.safetyValve = true;
  }
  dp = pressurePsi(p.cabinAltFt) - ambientPsi;
  p.deltaPsi = Math.abs(dp) < 0.005 ? 0 : dp;
  p.cabinVsFpm = dt > 0 ? cabinVs : p.cabinVsFpm;

  if (p.cabinAltFt > PAX_OXY_FT && !p.paxOxy) {
    p.paxOxy = true;
    alertMessage(s, 'PAX OXY MASKS DEPLOYED');
  }
  p.warning = p.cabinAltFt > EXCESS_CAB_ALT_FT;
}

export function handlePressControl(s: SimState, control: PressControl): void {
  const p = s.systems.press;
  switch (control) {
    case 'pressMode':
      p.mode = p.mode === 'AUTO' ? 'MAN' : 'AUTO';
      break;
    case 'outflowUp':
      p.outflow = clamp(p.outflow + 0.05, 0, 1);
      p.mode = 'MAN';
      break;
    case 'outflowDown':
      p.outflow = clamp(p.outflow - 0.05, 0, 1);
      p.mode = 'MAN';
      break;
    case 'ldgElevUp':
    case 'ldgElevDown':
      p.ldgElevAuto = false;
      p.ldgElevFt = clamp(p.ldgElevFt + (control === 'ldgElevUp' ? 250 : -250), -2000, 14000);
      break;
    case 'ldgElevAuto':
      p.ldgElevAuto = true;
      break;
    case 'ramAir':
      p.ramAir = !p.ramAir;
      break;
  }
}
