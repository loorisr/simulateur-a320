/** Autoland : LAND, FLARE, ROLL OUT, alignement piste et freinage automatique. */

import type { AutobrakeMode, SimState, VertMode } from '../core/bus';
import { clamp } from '../core/units';

export interface AutolandVerticalCommand {
  mode: VertMode;
  vsCmdFpm: number;
}

export interface AutolandLateralCommand {
  bankCmdDeg: number;
}

function autolandActive(s: SimState): boolean {
  return (
    s.autolandPhase === 'LAND' ||
    s.autolandPhase === 'ALIGN' ||
    s.autolandPhase === 'FLARE' ||
    s.autolandPhase === 'ROLL_OUT'
  );
}

/** Arme l'autoland depuis APPR. */
export function armAutoland(s: SimState): void {
  s.autolandWarning = false;
  s.autolandPhase = s.ap1 || s.ap2 ? 'ARMED' : 'OFF';
}

export function disarmAutoland(s: SimState): void {
  s.autolandWarning = false;
  s.autolandPhase = 'OFF';
}

/** Pente G/S actuelle (fpm), réutilisée par les modes LAND/ALIGN. */
function glideVs(s: SimState): number {
  const angle = s.radio.ilsGsAngle ?? 3;
  const base = -Math.abs(
    Math.max(60, s.gsKt) * 101.2686 * Math.tan((angle * Math.PI) / 180),
  );
  return clamp(base + s.radio.gsDots * 95, -2600, 500);
}

/** Profil d'arrondi : part de la vitesse verticale courante et vise -180 fpm au toucher. */
export function flareVs(radioAltFt: number, currentVsFpm = -700): number {
  if (radioAltFt <= 1) return -180;
  const t = clamp(radioAltFt / 50, 0, 1);
  return -180 + (currentVsFpm + 180) * t;
}

/**
 * Machine à états verticale de l'autoland. Retourne une consigne si un mode
 * LAND/FLARE/ROLL OUT est actif ; sinon laisse le guidage G/S normal opérer.
 */
export function stepAutolandVertical(s: SimState): AutolandVerticalCommand | null {
  const apOn = s.ap1 || s.ap2;
  const below200 = !s.onGround && s.radioAltFt < 200;

  if (s.autolandPhase === 'OFF') {
    s.autolandWarning = false;
    return null;
  }

  if (!apOn) {
    s.autolandWarning = below200;
    s.autolandPhase = 'OFF';
    return null;
  }

  if (s.autolandPhase === 'ARMED') {
    if (s.onGround) return null;
    if (!s.athr) {
      s.autolandWarning = below200;
      return null;
    }
    const canLand =
      s.radioAltFt < 400 &&
      s.radio.locValid &&
      (s.radio.gsValid || s.vertMode === 'GS' || s.vertMode === 'GS_CPT');
    if (!canLand) {
      s.autolandWarning = below200;
      return null;
    }
    s.autolandPhase = 'LAND';
    s.vertMode = 'LAND';
    s.autolandWarning = false;
    return { mode: 'LAND', vsCmdFpm: glideVs(s) };
  }

  if (s.autolandPhase === 'LAND' || s.autolandPhase === 'ALIGN') {
    if (s.radioAltFt < 150 && s.autolandPhase === 'LAND') {
      s.autolandPhase = 'ALIGN';
    }
    if (s.radioAltFt < 50) {
      s.autolandPhase = 'FLARE';
      s.vertMode = 'FLARE';
      return { mode: 'FLARE', vsCmdFpm: flareVs(s.radioAltFt, s.vsFpm) };
    }
    s.vertMode = 'LAND';
    // En LAND, on suit le G/S ; on tolère une perte de signal sous 50 ft,
    // gérée par le profil FLARE.
    s.autolandWarning =
      below200 && !s.radio.locValid && s.radioAltFt > 50;
    return { mode: 'LAND', vsCmdFpm: glideVs(s) };
  }

  if (s.autolandPhase === 'FLARE') {
    s.autolandWarning = below200 && !s.radio.locValid;
    return { mode: 'FLARE', vsCmdFpm: flareVs(s.radioAltFt, s.vsFpm) };
  }

  if (s.autolandPhase === 'ROLL_OUT') {
    s.autolandWarning = false;
    return { mode: 'ROLL_OUT', vsCmdFpm: 0 };
  }

  return null;
}

/**
 * Alignement latéral sur l'axe de piste en LAND/ALIGN/FLARE.
 * La consigne reste volontairement douce à basse hauteur.
 */
export function stepAutolandLateral(s: SimState): AutolandLateralCommand | null {
  if (!autolandActive(s)) return null;
  const maxBank =
    s.autolandPhase === 'LAND'
      ? 15
      : s.autolandPhase === 'ALIGN'
        ? 10
        : s.autolandPhase === 'FLARE'
          ? 5
          : 0;
  if (maxBank === 0) return { bankCmdDeg: 0 };
  const xtk = s.radio.runwayXtkNm;
  const trackError = s.radio.runwayTrackErrorDeg;
  const bank = clamp(-xtk * 18 - trackError * 2.2, -maxBank, maxBank);
  return { bankCmdDeg: bank };
}

/** Direction au sol pendant ROLL OUT ([-1, 1]). */
export function autolandGroundSteer(s: SimState): number {
  if (s.autolandPhase !== 'ROLL_OUT') return 0;
  const xtk = s.radio.runwayXtkNm;
  const trackError = s.radio.runwayTrackErrorDeg;
  return clamp(-xtk * 12 - trackError * 0.18, -1, 1);
}

/** Freinage automatique demandé par la sélection LO/MED/MAX. */
export function autobrakeBrake(mode: AutobrakeMode, speedKt: number): number {
  if (mode === 'OFF' || speedKt < 3) return 0;
  if (mode === 'LO') return 0.32;
  if (mode === 'MED') return 0.56;
  return 0.85;
}

export function autolandCapability(
  s: SimState,
): 'NONE' | 'CAT 1' | 'CAT 3 SINGLE' | 'CAT 3 DUAL' {
  const active =
    s.autolandPhase === 'LAND' ||
    s.autolandPhase === 'ALIGN' ||
    s.autolandPhase === 'FLARE' ||
    s.autolandPhase === 'ROLL_OUT';
  if (!active && (!s.radio.locValid || !s.radio.gsValid)) return 'NONE';
  if (!(s.ap1 || s.ap2) || !s.athr) return 'CAT 1';
  return s.ap1 && s.ap2 ? 'CAT 3 DUAL' : 'CAT 3 SINGLE';
}
