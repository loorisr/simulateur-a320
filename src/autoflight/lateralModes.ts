/** Machine à états et loi de commande latérales (HDG, TRK, NAV, LOC). */

import type { LatArmed, LatMode, SimState } from '../core/bus';
import { angleDiff, clamp } from '../core/units';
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
  /** Vrai si l'AP/FD a une consigne latérale exploitable. */
  hasCommand: boolean;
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

  // Capture LOC : on engage quand l'axe est proche et valide.
  if (armed === 'LOC' && s.radio.locValid && Math.abs(s.radio.locDots) <= 1.5) {
    mode = 'LOC';
    armed = null;
  }

  // Capture NAV : on engage quand on est proche de la branche active.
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
