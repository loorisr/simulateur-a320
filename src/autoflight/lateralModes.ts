/** Lateral state machine and control law (HDG, TRK, NAV, LOC). */

import type { LatArmed, LatMode, SimState } from '../core/bus';
import { angleDiff, clamp, norm360 } from '../core/units';
import { bearingTrue, distanceNm } from '../core/geo';
import { activeWaypoint } from '../fmgc/flightPlan';
import {
  bankForCrossTrack,
  bankForHeadingError,
  bankForLocalizer,
  bankForTrackError,
} from './controlLaws';
import { lateralPathInfo, sequenceIfNeeded } from '../fmgc/lateralGuidance';
import { stepAutolandLateral } from './autoland';

export interface LateralGuidanceResult {
  mode: LatMode | null;
  armed: LatArmed | null;
  bankCmdDeg: number;
  /** True if the AP/FD has a usable lateral command. */
  hasCommand: boolean;
}

/** Right turn toward the target until the track is within 45° of `alignCourse`. */
function rightTurnBank(s: SimState, targetTrue: number, alignCourse: number): number {
  const aligned = Math.abs(angleDiff(s.trackTrueDeg, alignCourse)) < 45;
  const err = aligned ? angleDiff(s.trackTrueDeg, targetTrue) : norm360(targetTrue - s.trackTrueDeg);
  return bankForTrackError(err, s.bankDeg, 25);
}

/**
 * Standard right-hand racetrack at the hold fix: fly to the fix, turn outbound,
 * 1 minute outbound once established, turn back to the fix. Null when not holding.
 * shortcut: no entry procedures (direct/parallel/teardrop), the first fix passage sets the inbound course.
 */
function holdBankCmd(s: SimState): number | null {
  const wp = activeWaypoint(s.flightPlan);
  if (!s.holdActive || !wp || wp.ident !== s.holdIdent) return null;
  if (s.holdPhase === 'INBOUND') {
    const toFix = bearingTrue(s.lat, s.lon, wp.lat, wp.lon);
    if (distanceNm(s.lat, s.lon, wp.lat, wp.lon) < 1) {
      s.holdCourseTrue ??= s.trackTrueDeg;
      s.holdPhase = 'OUTBOUND';
      s.holdLegEndT = 0;
    } else {
      return s.holdCourseTrue == null
        ? bankForTrackError(angleDiff(s.trackTrueDeg, toFix), s.bankDeg, 25)
        : rightTurnBank(s, toFix, s.holdCourseTrue);
    }
  }
  const outbound = norm360((s.holdCourseTrue ?? s.trackTrueDeg) + 180);
  if (s.holdLegEndT === 0 && Math.abs(angleDiff(s.trackTrueDeg, outbound)) < 5) {
    s.holdLegEndT = s.time + 60;
  }
  if (s.holdLegEndT > 0 && s.time >= s.holdLegEndT) s.holdPhase = 'INBOUND';
  return rightTurnBank(s, outbound, outbound);
}

export function stepLateralGuidance(s: SimState): LateralGuidanceResult {
  let mode = s.latMode;
  let armed = s.latArmed;

  const autoland = stepAutolandLateral(s);
  if (autoland) {
    return {
      mode: mode ?? 'LOC',
      armed: null,
      bankCmdDeg: autoland.bankCmdDeg,
      hasCommand: true,
    };
  }

  // LOC capture: engaged when the axis is close and valid.
  if (armed === 'LOC' && s.radio.locValid && Math.abs(s.radio.locDots) <= 1.5) {
    mode = 'LOC';
    armed = null;
  }

  // NAV capture: engaged when close to the active branch.
  if (armed === 'NAV' && mode !== 'NAV') {
    const path = lateralPathInfo(s.flightPlan, s.lat, s.lon, s.trackTrueDeg);
    if (path.courseTrue != null && Math.abs(path.xtkNm) < 2.5) {
      mode = 'NAV';
      armed = null;
    }
  }

  let bankCmd = 0;
  let hasCommand = true;

  switch (mode) {
    case 'LOC': {
      if (!s.radio.locValid || s.radio.ilsCourseTrue == null) {
        bankCmd = 0;
        break;
      }
      const courseError = angleDiff(s.radio.ilsCourseTrue, s.trackTrueDeg);
      bankCmd = bankForLocalizer(s.radio.locDots, courseError, 25);
      break;
    }
    case 'NAV': {
      const holdBank = holdBankCmd(s);
      if (holdBank != null) {
        bankCmd = holdBank;
        break;
      }
      sequenceIfNeeded(s.flightPlan, s.lat, s.lon, s.tasKt);
      const path = lateralPathInfo(s.flightPlan, s.lat, s.lon, s.trackTrueDeg);
      if (path.courseTrue == null) {
        bankCmd = 0;
      } else {
        bankCmd = bankForCrossTrack(path.xtkNm, path.courseErrorDeg, 25);
      }
      break;
    }
    case 'HDG': {
      const targetTrue = (s.fcu.hdg + s.magVarDeg + 360) % 360;
      const err = angleDiff(s.hdgTrueDeg, targetTrue);
      bankCmd = clamp(
        bankForHeadingError(err, 25) - s.bankDeg * 0.16,
        -25,
        25,
      );
      break;
    }
    case 'TRK': {
      const targetTrue = (s.fcu.hdg + s.magVarDeg + 360) % 360;
      const err = angleDiff(s.trackTrueDeg, targetTrue);
      bankCmd = bankForTrackError(err, s.bankDeg, 25);
      break;
    }
    case 'RWY':
    case 'GA_TRK': {
      bankCmd = clamp(-s.bankDeg * 0.35, -12, 12);
      break;
    }
    default:
      hasCommand = false;
      bankCmd = 0;
  }

  return { mode, armed, bankCmdDeg: bankCmd, hasCommand };
}
