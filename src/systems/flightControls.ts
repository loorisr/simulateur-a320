/**
 * Flight control computers (ELAC 1/2, SEC 1/2/3, FAC 1/2) and control law
 * reconfiguration: NORMAL -> ALTN -> DIRECT (gear down in ALTN) -> MECH.
 * Simplified from the FCOM reconfiguration tables.
 */

import type { ControlLaw, SimState } from '../core/bus';
import { blueOk, greenOk, yellowOk } from './hydraulic';
import { vlsKt } from '../fmgc/performance';
import { validAdrCount, validIrCount } from './airData';

export type FctlControl = 'elac1' | 'elac2' | 'sec1' | 'sec2' | 'sec3' | 'fac1' | 'fac2';

/** Speeds of the normal-law low-speed protections, as fractions of VLS. */
export const ALPHA_PROT_RATIO = 0.92;
export const ALPHA_FLOOR_RATIO = 0.88;
export const ALPHA_MAX_RATIO = 0.86;

export function updateFlightControls(s: SimState): void {
  const f = s.systems.fctl;
  const e = s.systems.electrical;
  const g = greenOk(s);
  const b = blueOk(s);
  const y = yellowOk(s);

  // Power supplies (FCOM): ELAC 1 / SEC 1 on DC ESS, ELAC 2 / SEC 2-3 on DC 2,
  // FAC 1 on AC ESS + DC ESS, FAC 2 on AC 2 + DC 2.
  f.elacOk = [f.elac[0] && e.dcEssPowered, f.elac[1] && e.dc2Powered];
  f.secOk = [f.sec[0] && e.dcEssPowered, f.sec[1] && e.dc2Powered, f.sec[2] && e.dc2Powered];
  f.facOk = [f.fac[0] && e.acEssPowered && e.dcEssPowered, f.fac[1] && e.ac2Powered && e.dc2Powered];

  const anyElac = f.elacOk.some(Boolean);
  const anySec = f.secOk.some(Boolean);
  const anyFac = f.facOk.some(Boolean);
  const adrCount = validAdrCount(s);
  const irCount = validIrCount(s);
  const doubleHyd = (!g && !b) || (!g && !y);

  let law: ControlLaw = 'NORMAL';
  if (s.onGround) law = 'NORMAL';
  else if (!anyElac && !anySec) law = 'MECH';
  else if (!anyElac || !anyFac || adrCount < 2 || irCount < 2 || s.airData.disagree || doubleHyd) law = 'ALTN';
  // In alternate law the aircraft reverts to direct law when the gear is down.
  if (law === 'ALTN' && s.gearDown && !s.onGround) law = 'DIRECT';
  f.law = law;

  // Surface authority from hydraulics: ailerons G/B + spoilers G/B/Y for
  // roll, elevators G/B/Y for pitch. MECH keeps only rudder and THS.
  const roll = (g || b ? 0.75 : 0) + (g || b || y ? 0.25 : 0);
  const pitch = g || b || y ? 1 : 0;
  f.rollAuthority = law === 'MECH' ? (g || b || y ? 0.25 : 0) : roll;
  f.pitchAuthority = law === 'MECH' ? (g || y ? 0.3 : 0) : pitch;

  // Alpha floor (normal law only): TOGA when deep in the low-speed range.
  if (law !== 'NORMAL' || s.onGround || s.radioAltFt < 100) {
    f.alphaFloor = false;
  } else {
    const vls = vlsKt(s);
    if (s.iasKt < vls * ALPHA_FLOOR_RATIO) f.alphaFloor = true;
    else if (s.iasKt > vls) f.alphaFloor = false;
  }
}

export function handleFctlControl(s: SimState, control: FctlControl): void {
  const f = s.systems.fctl;
  const index = Number(control.slice(-1)) - 1;
  if (control.startsWith('elac')) f.elac[index] = !f.elac[index];
  else if (control.startsWith('sec')) f.sec[index] = !f.sec[index];
  else f.fac[index] = !f.fac[index];
  updateFlightControls(s);
}

/** Autopilot needs normal law, one FAC and one ELAC. */
export function autopilotAvailable(s: SimState): boolean {
  const f = s.systems.fctl;
  return f.law === 'NORMAL' && f.facOk.some(Boolean) && f.elacOk.some(Boolean);
}

export function lawLabel(law: ControlLaw): string {
  switch (law) {
    case 'NORMAL':
      return 'NORMAL LAW';
    case 'ALTN':
      return 'ALTN LAW';
    case 'DIRECT':
      return 'DIRECT LAW';
    case 'MECH':
      return 'MECH BACKUP';
  }
}
