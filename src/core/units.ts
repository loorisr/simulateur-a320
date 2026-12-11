/** Conversions d'unités aéronautiques. Toutes les valeurs internes de la physique sont en SI. */

export const KT_TO_MS = 0.5144444444444445;
export const MS_TO_KT = 1 / KT_TO_MS;
export const FT_TO_M = 0.3048;
export const M_TO_FT = 1 / FT_TO_M;
export const NM_TO_M = 1852;
export const M_TO_NM = 1 / NM_TO_M;
export const FPM_TO_MS = 0.3048 / 60;
export const MS_TO_FPM = 1 / FPM_TO_MS;
export const LB_TO_N = 4.4482216152605;
export const N_TO_LB = 1 / LB_TO_N;
export const INHG_TO_HPA = 33.8638866667;
export const HPA_TO_INHG = 1 / INHG_TO_HPA;

export const G0 = 9.80665;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/** Normalise un angle dans [0, 360). */
export function norm360(deg: number): number {
  const r = deg % 360;
  return r < 0 ? r + 360 : r;
}

/** Différence signée b - a, ramenée dans [-180, 180]. */
export function angleDiff(a: number, b: number): number {
  return norm360(b - a + 180) - 180;
}

/** Pente (degrés) vers vitesse verticale (ft/min) pour une vitesse sol. */
export function fpaToFpm(fpaDeg: number, gsKt: number): number {
  return gsKt * 101.2686 * Math.tan(toRad(fpaDeg));
}

/** Vitesse verticale vers pente en degrés. */
export function fpmToFpa(fpm: number, gsKt: number): number {
  if (gsKt < 1) return 0;
  return toDeg(Math.atan2(fpm, gsKt * 101.2686));
}

/** Arrondi à un pas donné. */
export function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

export function formatHdg(deg: number): string {
  return String(Math.round(norm360(deg)) % 360).padStart(3, '0');
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}
