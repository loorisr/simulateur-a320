/** Atmosphère standard ISA (troposphère + stratosphère basse). */

import { FT_TO_M, KT_TO_MS, M_TO_FT, clamp } from '../core/units';

export const T0_K = 288.15;
export const P0_PA = 101325;
export const RHO0 = 1.225;
export const R_AIR = 287.05287;
export const GAMMA_AIR = 1.4;
export const LAPSE = 0.0065;
export const TROPOPAUSE_M = 11000;
export const T_TROP_K = T0_K - LAPSE * TROPOPAUSE_M; // 216.65
export const P_TROP_PA = P0_PA * (T_TROP_K / T0_K) ** (9.80665 / (R_AIR * LAPSE));

export interface Atmosphere {
  altitudeM: number;
  temperatureK: number;
  pressurePa: number;
  density: number;
  densityRatio: number;
  pressureRatio: number;
  speedOfSoundMs: number;
}

export function isaAtAltitude(altFt: number): Atmosphere {
  const h = clamp(altFt * FT_TO_M, -1000, 30000);
  let temperatureK: number;
  let pressurePa: number;

  if (h <= TROPOPAUSE_M) {
    temperatureK = T0_K - LAPSE * h;
    pressurePa = P0_PA * (temperatureK / T0_K) ** (9.80665 / (R_AIR * LAPSE));
  } else {
    temperatureK = T_TROP_K;
    pressurePa = P_TROP_PA * Math.exp((-9.80665 * (h - TROPOPAUSE_M)) / (R_AIR * T_TROP_K));
  }

  const density = pressurePa / (R_AIR * temperatureK);
  return {
    altitudeM: h,
    temperatureK,
    pressurePa,
    density,
    densityRatio: density / RHO0,
    pressureRatio: pressurePa / P0_PA,
    speedOfSoundMs: Math.sqrt(GAMMA_AIR * R_AIR * temperatureK),
  };
}

/** Vitesse vraie (kt) depuis la vitesse indiquée (kt), approximation d'EAS. */
export function iasToTas(iasKt: number, altFt: number): number {
  const atmo = isaAtAltitude(altFt);
  return iasKt / Math.sqrt(Math.max(0.05, atmo.densityRatio));
}

/** Vitesse indiquée depuis la vitesse vraie (kt). */
export function tasToIas(tasKt: number, altFt: number): number {
  const atmo = isaAtAltitude(altFt);
  return tasKt * Math.sqrt(Math.max(0.05, atmo.densityRatio));
}

export function machFromTas(tasKt: number, altFt: number): number {
  const atmo = isaAtAltitude(altFt);
  return (tasKt * KT_TO_MS) / atmo.speedOfSoundMs;
}

export function tasFromMach(mach: number, altFt: number): number {
  const atmo = isaAtAltitude(altFt);
  return (mach * atmo.speedOfSoundMs) / KT_TO_MS;
}

/** Altitude-pression approchée depuis une pression statique. */
export function pressureAltitudeFt(pressurePa: number): number {
  const ratio = pressurePa / P0_PA;
  const h = (T0_K / LAPSE) * (1 - ratio ** (R_AIR * LAPSE / 9.80665));
  return clamp(h, -1000, 20000) * M_TO_FT;
}

/** Écart ISA en °C. */
export function isaDeviationC(altFt: number, oatC: number): number {
  return oatC - (isaAtAltitude(altFt).temperatureK - 273.15);
}

export function celsiusFromKelvin(k: number): number {
  return k - 273.15;
}
