/** Simplified weather: layered wind, QNH, temperature, presets, METAR/ATIS. */

import { clamp, lerp, norm360, toRad } from '../core/units';

export interface Wind {
  directionDeg: number; // where the wind comes from, meteorological
  speedKt: number;
}

export interface Weather {
  qnhHpa: number;
  surfaceTempC: number;
  windSurface: Wind;
  windCruise: Wind;
  preset?: string;
  visibilityM?: number;
  ceilingFt?: number | null;
  /** Instructor turbulence intensity 0..1; unset = from the preset. */
  turbulence?: number;
}

export const DEFAULT_WEATHER: Weather = {
  qnhHpa: 1013,
  surfaceTempC: 18,
  windSurface: { directionDeg: 260, speedKt: 8 },
  windCruise: { directionDeg: 300, speedKt: 65 },
  preset: 'CAVOK',
  visibilityM: 10000,
  ceilingFt: null,
};

export const WEATHER_PRESETS: Record<string, Weather> = {
  CAVOK: {
    qnhHpa: 1013,
    surfaceTempC: 18,
    windSurface: { directionDeg: 260, speedKt: 8 },
    windCruise: { directionDeg: 300, speedKt: 65 },
    preset: 'CAVOK',
    visibilityM: 10000,
    ceilingFt: null,
  },
  RAIN: {
    qnhHpa: 1002,
    surfaceTempC: 12,
    windSurface: { directionDeg: 250, speedKt: 18 },
    windCruise: { directionDeg: 280, speedKt: 70 },
    preset: 'RAIN',
    visibilityM: 4000,
    ceilingFt: 2500,
  },
  CROSSWIND: {
    qnhHpa: 1010,
    surfaceTempC: 15,
    windSurface: { directionDeg: 200, speedKt: 22 },
    windCruise: { directionDeg: 290, speedKt: 60 },
    preset: 'CROSSWIND',
    visibilityM: 8000,
    ceilingFt: null,
  },
  STORM: {
    qnhHpa: 995,
    surfaceTempC: 20,
    windSurface: { directionDeg: 230, speedKt: 32 },
    windCruise: { directionDeg: 270, speedKt: 85 },
    preset: 'STORM',
    visibilityM: 2000,
    ceilingFt: 1500,
  },
  WINTER: {
    qnhHpa: 1025,
    surfaceTempC: -4,
    windSurface: { directionDeg: 20, speedKt: 12 },
    windCruise: { directionDeg: 310, speedKt: 55 },
    preset: 'WINTER',
    visibilityM: 6000,
    ceilingFt: 4000,
  },
};

/** Wind interpolated between the ground and FL350. */
export function windAt(altFt: number, weather: Weather): Wind {
  const t = clamp(altFt / 35000, 0, 1);
  const direction = norm360(
    lerp(weather.windSurface.directionDeg, weather.windCruise.directionDeg, t),
  );
  const speed = lerp(weather.windSurface.speedKt, weather.windCruise.speedKt, t);
  // Gentle shear near the ground.
  const shear = altFt < 2000 ? 0.6 + (altFt / 2000) * 0.4 : 1;
  return { directionDeg: direction, speedKt: speed * shear };
}

/** East/north wind components (kt). */
export function windComponents(wind: Wind): { east: number; north: number } {
  const to = toRad(wind.directionDeg + 180);
  return {
    east: wind.speedKt * Math.sin(to),
    north: wind.speedKt * Math.cos(to),
  };
}

/** Simplified METAR string for an airport. */
export function metarString(icao: string, w: Weather, timeUtc = '100000Z'): string {
  const wd = String(Math.round(w.windSurface.directionDeg)).padStart(3, '0');
  const ws = String(Math.round(w.windSurface.speedKt)).padStart(2, '0');
  const vis = (w.visibilityM ?? 10000) >= 10000 ? '9999' : String(w.visibilityM).padStart(4, '0');
  const cld = w.ceilingFt == null ? 'NSC' : `BKN${String(Math.round((w.ceilingFt ?? 0) / 100)).padStart(3, '0')}`;
  const t = Math.round(w.surfaceTempC);
  const td = Math.round(w.surfaceTempC - 3);
  const fmtT = (v: number) => (v < 0 ? `M${String(Math.abs(v)).padStart(2, '0')}` : String(v).padStart(2, '0'));
  const q = `Q${String(Math.round(w.qnhHpa)).padStart(4, '0')}`;
  return `METAR ${icao} ${timeUtc} ${wd}${ws}KT ${vis} ${cld} ${fmtT(t)}/${fmtT(td)} ${q}`;
}

/** Simplified ATIS string for training use. */
export function atisString(icao: string, runway: string, w: Weather, info = 'A'): string {
  const m = metarString(icao, w);
  return `${icao} ATIS ${info} — RWY ${runway} IN USE — ${m} — CONFIRM ${info} ON FIRST CONTACT`;
}
