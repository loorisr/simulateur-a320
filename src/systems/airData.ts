/**
 * Air data / inertial references: 3 ADR + 3 IR with their power supplies,
 * probe heat, pitot icing (trapped total pressure), ADR voting, AIR DATA and
 * ATT HDG switching, and the ISIS on the standby probe (shared with ADR 3).
 */

import type { AdrState, SimState } from '../core/bus';
import { isaAtAltitude, P0_PA } from '../sim/atmosphere';

export type AirDataControl =
  | 'adr1'
  | 'adr2'
  | 'adr3'
  | 'ir1'
  | 'ir2'
  | 'ir3'
  | 'airDataSel'
  | 'attHdgSel'
  | 'probeHeat';

const A0_KT = 661.47;
/** ADR rejected by the voting beyond this airspeed difference. */
export const ADR_DISAGREE_KT = 16;

/** Impact pressure (Pa) for a calibrated airspeed (kt). */
export function qcFromIas(iasKt: number): number {
  return P0_PA * ((1 + 0.2 * (iasKt / A0_KT) ** 2) ** 3.5 - 1);
}

/** Calibrated airspeed (kt) for an impact pressure (Pa). */
export function iasFromQc(qcPa: number): number {
  if (qcPa <= 0) return 0;
  return A0_KT * Math.sqrt(5 * ((qcPa / P0_PA + 1) ** (2 / 7) - 1));
}

/** Indicated airspeed of an ADR: live unless its pitot is blocked. */
export function indicated(s: SimState, adr: AdrState): number {
  return adr.pitotBlocked ? adr.iasKt : s.iasKt;
}

function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
}

export function stepAirData(s: SimState): void {
  const d = s.airData;
  const e = s.systems.electrical;
  const ps = isaAtAltitude(s.altFt).pressurePa;
  // Probe heat: automatic with an engine running or in flight, or PB ON.
  d.probeHeatActive = e.acEssPowered && (d.probeHeatOn || !s.onGround || s.engines.some((x) => x.running));

  // ADR 1 on AC ESS, ADR 2 on AC 2, ADR 3 on AC 1; IRs keep a battery backup.
  const adrPower = [e.acEssPowered, e.ac2Powered, e.ac1Powered];
  const irPower = [e.acEssPowered || e.dcBatPowered, e.ac2Powered || e.dcBatPowered, e.ac1Powered || e.dcBatPowered];

  d.adr.forEach((adr: AdrState, i) => {
    const unitOn = s.systems.adirs[i].mode !== 'OFF';
    adr.valid = adr.on && !adr.fault && unitOn && adrPower[i];
    const heated = d.probeHeatActive && !adr.heatFault;
    if (!adr.pitotBlocked && s.icingConditions && !heated && !s.onGround) {
      adr.pitotBlocked = true;
      adr.ptFrozenPa = ps + qcFromIas(s.iasKt);
    } else if (adr.pitotBlocked && heated && !s.icingConditions) {
      adr.pitotBlocked = false;
    }
    adr.iasKt = adr.pitotBlocked ? iasFromQc(adr.ptFrozenPa - ps) : s.iasKt;
    adr.altFt = s.baroAltFt;
  });
  d.ir.forEach((ir, i) => {
    ir.valid = ir.on && !ir.fault && s.systems.adirs[i].mode !== 'OFF' && s.systems.adirs[i].aligned && irPower[i];
  });

  // ISIS shares the standby probe with ADR 3.
  d.isisIasKt = d.adr[2].iasKt;
  d.isisAltFt = s.baroAltFt;

  const valid = d.adr.filter((a) => a.valid).map((a) => a.iasKt);
  d.disagree = valid.length === 2 && Math.abs(valid[0] - valid[1]) > ADR_DISAGREE_KT;
}

/**
 * Airspeed used by the flight controls and the A/THR: median of the valid
 * ADRs (an outlier is rejected; two wrong ADRs out-vote the good one).
 */
export function votedIasKt(s: SimState): number {
  const valid = s.airData.adr.filter((a) => a.valid).map((a) => indicated(s, a));
  if (valid.length === 0) return s.iasKt;
  return median(valid);
}

/** ADRs rejected by the voting (more than 16 kt from the median). */
export function rejectedAdrs(s: SimState): number[] {
  const voted = votedIasKt(s);
  const valid = s.airData.adr.filter((a) => a.valid).length;
  if (valid < 3) return [];
  return s.airData.adr.flatMap((a, i) => (a.valid && Math.abs(indicated(s, a) - voted) > ADR_DISAGREE_KT ? [i] : []));
}

export function validAdrCount(s: SimState): number {
  return s.airData.adr.filter((a) => a.valid).length;
}

export function validIrCount(s: SimState): number {
  return s.airData.ir.filter((a) => a.valid).length;
}

/** ADR / IR feeding a side's PFD after the AIR DATA / ATT HDG selectors. */
export function sideSources(s: SimState, side: 'CAPT' | 'FO'): { adr: number; ir: number } {
  const d = s.airData;
  const adr = side === 'CAPT' ? (d.airDataSel === 'CAPT_3' ? 2 : 0) : d.airDataSel === 'FO_3' ? 2 : 1;
  const ir = side === 'CAPT' ? (d.attHdgSel === 'CAPT_3' ? 2 : 0) : d.attHdgSel === 'FO_3' ? 2 : 1;
  return { adr, ir };
}

export function handleAirDataControl(s: SimState, control: AirDataControl): void {
  const d = s.airData;
  const cycle = (v: 'NORM' | 'CAPT_3' | 'FO_3') => (v === 'NORM' ? 'CAPT_3' : v === 'CAPT_3' ? 'FO_3' : 'NORM');
  if (control.startsWith('adr')) {
    const a = d.adr[Number(control.slice(-1)) - 1];
    a.on = !a.on;
  } else if (control.startsWith('ir')) {
    const r = d.ir[Number(control.slice(-1)) - 1];
    r.on = !r.on;
  } else if (control === 'airDataSel') d.airDataSel = cycle(d.airDataSel);
  else if (control === 'attHdgSel') d.attHdgSel = cycle(d.attHdgSel);
  else d.probeHeatOn = !d.probeHeatOn;
  stepAirData(s);
}
