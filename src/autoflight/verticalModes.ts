/** Machine à états verticale : ALT, V/S, CLB, DES, G/S, SRS. */

import type { SimState, VertArmed, VertMode } from '../core/bus';
import { clamp, fpaToFpm } from '../core/units';
import { vsForAltitudeCapture } from './controlLaws';
import { stepAutolandVertical } from './autoland';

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
  const altTarget = s.fcu.alt;
  const error = altTarget - alt;
  const closingVs = s.vsFpm;

  // Capture du glide : uniquement après l'axe localizer, sinon un avion
  // encore en virage peut capturer une fausse pente.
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

  // ALT armée en montée/descente ouverte.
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
      // Ne pas désarmer un G/S en attente : APPR est souvent armé en ALT.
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
      vsCmd = clamp(600 + (s.iasKt - targetIasKt) * 42, 200, 2600);
      // Ne pas passer sous l'altitude cible.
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
      // Arrondi doux très près du sol.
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
      // En croisière sans mode vertical : maintenir l'altitude sélectionnée.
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

  // Ne pas laisser la capture ALT masquer le G/S.
  if (mode === 'GS') {
    armed = null;
  }

  return { mode, armed, vsCmdFpm: vsCmd, hasCommand };
}

/** Rayon de capture autour de l'altitude sélectionnée, utile aux tests. */
export function altitudeCaptureWindow(vsFpm: number): number {
  return captureThreshold(vsFpm);
}

export function shouldCaptureGlide(s: SimState): boolean {
  return s.radio.gsValid && Math.abs(s.radio.gsDots) <= 1.3;
}
