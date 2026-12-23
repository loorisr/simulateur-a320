/**
 * Weather effects on the aircraft: turbulence, airframe / engine icing and a
 * microburst (predictive + reactive windshear alerts).
 */

import type { SimState } from '../core/bus';
import { FT_TO_M, G0, clamp } from '../core/units';
import type { Weather } from './weather';

/** Turbulence intensity 0..1 per preset (convective cells, gusty wind). */
const TURBULENCE: Record<string, number> = { CAVOK: 0, RAIN: 0.25, CROSSWIND: 0.35, STORM: 0.7, WINTER: 0.15 };
const MOIST = new Set(['RAIN', 'STORM', 'WINTER']);
/** Microburst cell: half-width (NM), outflow (kt) and core downdraft (fpm). */
const CELL_HALF_NM = 1;
const OUTFLOW_KT = 30;
const DOWNDRAFT_FPM = 1500;

/** Smooth pseudo-random gust in [-1, 1] (deterministic, sum of sines). */
function gust(t: number, seed: number): number {
  return (Math.sin(t * 1.7 + seed) + Math.sin(t * 0.63 + seed * 2.1) * 0.7 + Math.sin(t * 3.1 + seed * 0.4) * 0.3) / 2;
}

/** Icing conditions: visible moisture (cloud) and OAT between -20 and +5 °C. */
export function inIcingConditions(s: SimState, weather: Weather): boolean {
  if (s.instructor.forceIcing) return true;
  const preset = weather.preset ?? 'CAVOK';
  if (!MOIST.has(preset) || s.onGround) return false;
  const base = weather.ceilingFt ?? 3000;
  const inCloud = s.radioAltFt > base && s.altFt < base + 12000;
  return inCloud && s.oatC <= 5 && s.oatC >= -20;
}

/** Microburst outflow (headwind > 0) and downdraft at x NM from the core. */
export function microburstAt(xNm: number): { headwindKt: number; downdraftFpm: number } {
  const x = xNm / CELL_HALF_NM;
  if (Math.abs(x) >= 1.5) return { headwindKt: 0, downdraftFpm: 0 };
  // Headwind before the core, tailwind after it, faded out over 0.5 cell.
  const fade = Math.abs(x) > 1 ? (1.5 - Math.abs(x)) / 0.5 : 1;
  const xc = clamp(x, -1, 1);
  return {
    headwindKt: -OUTFLOW_KT * Math.sin((Math.PI * xc) / 2) * fade,
    downdraftFpm: DOWNDRAFT_FPM * Math.cos((Math.PI * xc) / 2) * fade,
  };
}

export function stepWeatherEffects(s: SimState, weather: Weather, dt: number): void {
  const preset = weather.preset ?? 'CAVOK';

  // Turbulence: stronger low and in convective weather.
  const lowFactor = s.radioAltFt < 3000 ? 1 : s.altFt < 20000 ? 0.6 : 0.3;
  s.turbulence = s.onGround ? 0 : (weather.turbulence ?? TURBULENCE[preset] ?? 0) * lowFactor;
  if (s.turbulence > 0) {
    const gustFpmPerS = gust(s.time, 1) * s.turbulence * 900;
    s.vsFpm += gustFpmPerS * dt;
    s.gLoad += (gustFpmPerS * FT_TO_M) / 60 / G0;
    s.bankDeg += gust(s.time, 7) * s.turbulence * 6 * dt;
    s.tasKt += gust(s.time, 3) * s.turbulence * 4 * dt;
  }

  // Ice accretion without wing anti-ice; shed with it.
  s.icingConditions = inIcingConditions(s, weather);
  const wingAi = s.systems.air.wingAntiIce;
  if (s.icingConditions && !wingAi) s.iceAccretion = Math.min(1, s.iceAccretion + dt / 600);
  else if (wingAi || !s.icingConditions) s.iceAccretion = Math.max(0, s.iceAccretion - dt / (wingAi ? 90 : 900));

  stepWindshear(s, dt);
}

function stepWindshear(s: SimState, dt: number): void {
  const w = s.windshear;
  if (!w.active || s.onGround) {
    w.alert = 'NONE';
    w.headwindKt = 0;
    w.downdraftFpm = 0;
    if (s.onGround) w.active = false;
    return;
  }
  w.progressNm += (s.gsKt * dt) / 3600;
  const prevHw = w.headwindKt;
  const cell = microburstAt(w.progressNm);
  w.headwindKt = cell.headwindKt;
  w.downdraftFpm = cell.downdraftFpm;
  // A changing headwind changes the airspeed at once (inertia).
  s.tasKt = Math.max(0, s.tasKt + (w.headwindKt - prevHw));
  s.altFt -= (w.downdraftFpm / 60) * dt;

  const low = s.radioAltFt < 1500;
  const prev = w.alert;
  // Reactive: shear decreasing the energy (tailwind growing or downdraft).
  const losing = w.headwindKt - prevHw < -0.02 * dt * 60 || w.downdraftFpm > 600;
  if (low && Math.abs(w.progressNm) <= CELL_HALF_NM && losing) w.alert = 'WINDSHEAR';
  else if (low && w.progressNm < -CELL_HALF_NM && w.progressNm > -4) w.alert = 'AHEAD';
  else if (w.progressNm > 1.5 * CELL_HALF_NM) {
    w.alert = 'NONE';
    w.active = false;
  } else if (w.alert !== 'WINDSHEAR') w.alert = 'NONE';
  if (w.alert !== prev && w.alert !== 'NONE') {
    const text = w.alert === 'WINDSHEAR' ? 'WINDSHEAR WINDSHEAR WINDSHEAR' : 'WINDSHEAR AHEAD';
    s.callout = { text, at: s.time, seq: s.callout.seq + 1 };
  }
}

