/** Météo simplifiée : vent par couches, QNH, température. */

import { clamp, lerp, norm360, toRad } from '../core/units';

export interface Wind {
  directionDeg: number; // d'où vient le vent, météo
  speedKt: number;
}

export interface Weather {
  qnhHpa: number;
  surfaceTempC: number;
  windSurface: Wind;
  windCruise: Wind;
}

export const DEFAULT_WEATHER: Weather = {
  qnhHpa: 1013,
  surfaceTempC: 18,
  windSurface: { directionDeg: 260, speedKt: 8 },
  windCruise: { directionDeg: 300, speedKt: 65 },
};

/** Vent interpolé entre le sol et le FL350. */
export function windAt(altFt: number, weather: Weather): Wind {
  const t = clamp(altFt / 35000, 0, 1);
  const direction = norm360(
    lerp(weather.windSurface.directionDeg, weather.windCruise.directionDeg, t),
  );
  const speed = lerp(weather.windSurface.speedKt, weather.windCruise.speedKt, t);
  // Cisaillement doux près du sol.
  const shear = altFt < 2000 ? 0.6 + (altFt / 2000) * 0.4 : 1;
  return { directionDeg: direction, speedKt: speed * shear };
}

/** Composantes est/nord du vent (kt). */
export function windComponents(wind: Wind): { east: number; north: number } {
  const to = toRad(wind.directionDeg + 180);
  return {
    east: wind.speedKt * Math.sin(to),
    north: wind.speedKt * Math.cos(to),
  };
}
