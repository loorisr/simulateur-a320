/** Vertical state machine: ALT, V/S, CLB, DES, G/S, SRS. */

import type { SimState, VertArmed, VertMode } from '../core/bus';
import { FT_TO_M, G0, KT_TO_MS, clamp, fpaToFpm } from '../core/units';
import { vsForAltitudeCapture } from './controlLaws';
import { stepAutolandVertical } from './autoland';
import { activeWaypoint } from '../fmgc/flightPlan';

export interface VerticalGuidanceResult {
  mode: VertMode | null;
  armed: VertArmed | null;
  vsCmdFpm: number;
  hasCommand: boolean;
}

function captureThreshold(vsFpm: number): number {
  return Math.max(140, Math.min(700, Math.abs(vsFpm) / 7));
}

export function stepVerticalGuidance(s: SimState, targetIasKt: number): VerticalGuidanceResult {
  let mode = s.vertMode;
  let armed = s.vertArmed;
  let hasCommand = true;
  let vsCmd = 0;

  const autoland = stepAutolandVertical(s);
  if (autoland) {
    return {
      mode: autoland.mode,
      armed: null,
      vsCmdFpm: autoland.vsCmdFpm,
      hasCommand: true,
    };
  }

  if (s.onGround) {
    return { mode, armed, vsCmdFpm: 0, hasCommand: false };
  }

  const alt = s.baroAltFt;
  let altTarget = s.fcu.alt;
  // Managed vertical guidance respects the active waypoint altitude
  // constraint when close: do not climb through a constraint below the FCU
  // altitude, and do not descend through one above it.
  if (
    s.fcu.altManaged &&
    (mode === 'DES' || mode === 'CLB') &&
    (s.phase === 'CLIMB' || s.phase === 'DESCENT' || s.phase === 'APPROACH') &&
    s.nextWpDistNm < 25
  ) {
    const cstr = activeWaypoint(s.flightPlan)?.altConstraintFt;
    if (cstr != null) {
      if (mode === 'DES' && cstr > altTarget + 100) altTarget = cstr;
      if (mode === 'CLB' && cstr < altTarget - 100) altTarget = cstr;
    }
  }
  const error = altTarget - alt;

  // Glide capture: only after the localizer axis, otherwise an aircraft
  // still turning may capture a false slope.
  const onLocalizer =
    s.latMode === 'LOC' &&
    s.radio.locValid &&
    Math.abs(s.radio.locDots) <= 1.5;
  if (
    armed === 'GS' &&
    mode !== 'GS' &&
    onLocalizer &&
    s.radio.gsValid &&
    Math.abs(s.radio.gsDots) <= 1.3
  ) {
    mode = 'GS';
    armed = null;
  }

  // ALT armed during an open climb/descent.
  if (
    (mode === 'CLB' || mode === 'OP_CLB' || mode === 'DES' || mode === 'OP_DES' || mode === 'VS') &&
    Math.abs(error) < 1200
  ) {
    armed = 'ALT';
  }

  switch (mode) {
    case 'ALT':
    case 'ALT_CPT': {
      if (Math.abs(error) > 30) {
        mode = 'ALT_CPT';
        vsCmd = vsForAltitudeCapture(error, 1800);
      } else {
        mode = 'ALT';
        vsCmd = clamp(error * 0.9, -120, 120);
      }
      // Do not disarm a pending G/S: APPR is often armed in ALT.
      if (armed !== 'GS') armed = null;
      break;
    }
    case 'VS': {
      vsCmd = s.fcu.vsIsFpa
        ? fpaToFpm(s.fcu.vs, Math.max(60, s.gsKt))
        : s.fcu.vs;
      vsCmd = clamp(vsCmd, -6000, 4000);
      const threshold = captureThreshold(vsCmd);
      if (
        error * vsCmd > 0 &&
        Math.abs(error) <= threshold
      ) {
        mode = 'ALT_CPT';
        armed = null;
        vsCmd = vsForAltitudeCapture(error, 1500);
      }
      break;
    }
    case 'CLB':
    case 'OP_CLB': {
      if (alt >= altTarget - 120) {
        mode = 'ALT_CPT';
        armed = null;
        vsCmd = vsForAltitudeCapture(error, 1500);
        break;
      }
      // Speed on elevator: climb at the rate that absorbs the excess thrust
      // (speedTrendKt is an 8 s trend), corrected by the speed error.
      const accelMs2 = (s.speedTrendKt / 8) * KT_TO_MS;
      const energyFpm = s.vsFpm + ((s.tasKt * KT_TO_MS * accelMs2) / G0 / FT_TO_M) * 60;
      const minFpm = clamp(energyFpm * 0.3, 200, 1500);
      vsCmd = clamp(energyFpm + (s.iasKt - targetIasKt) * 42, minFpm, 5000);
      // Do not descend below the target altitude.
      if (vsCmd > 0 && alt + (vsCmd / 60) * 1.2 > altTarget) {
        vsCmd = Math.max(150, (altTarget - alt) * 8);
      }
      break;
    }
    case 'DES':
    case 'OP_DES': {
      if (alt <= altTarget + 120) {
        mode = 'ALT_CPT';
        armed = null;
        vsCmd = vsForAltitudeCapture(error, 1500);
        break;
      }
      vsCmd = clamp(-900 + (s.iasKt - targetIasKt) * 55, -3600, -250);
      if (vsCmd < 0 && alt + (vsCmd / 60) * 1.2 < altTarget) {
        vsCmd = Math.min(-150, (altTarget - alt) * 8);
      }
      break;
    }
    case 'GS': {
      const angle = s.radio.ilsGsAngle ?? 3;
      const base = -Math.abs(
        Math.max(60, s.gsKt) * 101.2686 * Math.tan((angle * Math.PI) / 180),
      );
      vsCmd = clamp(base + s.radio.gsDots * 95, -2600, 500);
      // Gentle flare very close to the ground.
      const agl = s.radioAltFt > 0 ? s.radioAltFt : s.altFt - s.groundElevFt;
      if (s.radio.gsValid && agl < 45) {
        vsCmd = Math.max(vsCmd, -180);
      }
      armed = null;
      break;
    }
    case 'SRS': {
      const target = Math.max(160, s.perf.v2 + 10);
      vsCmd = clamp(1300 + (target - s.iasKt) * 45, 300, 2600);
      armed = null;
      break;
    }
    default: {
      hasCommand = false;
      vsCmd = 0;
      // In cruise without a vertical mode: hold the selected altitude.
      if (s.fd) {
        if (Math.abs(error) > 100) {
          mode = 'ALT_CPT';
          vsCmd = vsForAltitudeCapture(error, 1500);
          hasCommand = true;
        }
      }
      break;
    }
  }

  // Do not let ALT capture mask the G/S.
  if (mode === 'GS') {
    armed = null;
  }

  return { mode, armed, vsCmdFpm: vsCmd, hasCommand };
}
