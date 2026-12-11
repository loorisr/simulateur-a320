/** Accès à la base de navigation embarquée (OurAirports). */

import {
  AIRPORTS,
  ILS,
  NAVAIDS,
  type NavAirport,
  type NavIls,
  type NavNavaid,
  type NavRunway,
} from './data';
import { distanceNm } from '../core/geo';
import { toRad } from '../core/units';

export { AIRPORTS, ILS, NAVAIDS };
export type { NavAirport, NavIls, NavNavaid, NavRunway };

const airportByIdent = new Map<string, NavAirport>();
for (const a of AIRPORTS) airportByIdent.set(a.ident, a);

const navaidByIdent = new Map<string, NavNavaid[]>();
for (const n of NAVAIDS) {
  const list = navaidByIdent.get(n.ident) ?? [];
  list.push(n);
  navaidByIdent.set(n.ident, list);
}
for (const list of navaidByIdent.values()) {
  list.sort((a, b) => navaidPriority(a) - navaidPriority(b));
}

function navaidPriority(n: NavNavaid): number {
  if (n.type.includes('VOR')) return 0;
  if (n.type.includes('DME')) return 1;
  return 2;
}

export interface WaypointRef {
  ident: string;
  name: string;
  lat: number;
  lon: number;
  kind: 'airport' | 'navaid';
  navaidType?: string;
}

export function findAirport(ident: string): NavAirport | undefined {
  return airportByIdent.get(ident.trim().toUpperCase());
}

export function findNavaids(ident: string): NavNavaid[] {
  return navaidByIdent.get(ident.trim().toUpperCase()) ?? [];
}

/** Recherche un point par identifiant : aéroport d'abord, puis navaid. */
export function findWaypoint(ident: string): WaypointRef | undefined {
  const key = ident.trim().toUpperCase();
  const airport = airportByIdent.get(key);
  if (airport) {
    return {
      ident: airport.ident,
      name: airport.city || airport.name,
      lat: airport.lat,
      lon: airport.lon,
      kind: 'airport',
    };
  }
  const navaid = navaidByIdent.get(key)?.[0];
  if (navaid) {
    return {
      ident: navaid.ident,
      name: navaid.name,
      lat: navaid.lat,
      lon: navaid.lon,
      kind: 'navaid',
      navaidType: navaid.type,
    };
  }
  return undefined;
}

export function getRunway(airportIdent: string, runwayIdent: string): NavRunway | undefined {
  const airport = findAirport(airportIdent);
  if (!airport) return undefined;
  return airport.runways.find((r) => r.ident === runwayIdent);
}

export function findIls(airportIdent: string, runwayIdent: string): NavIls | undefined {
  return ILS.find((i) => i.airport === airportIdent && i.runway === runwayIdent);
}

export function findIlsByFreq(
  freqMhz: number,
  lat?: number,
  lon?: number,
): NavIls | undefined {
  const matches = ILS.filter((i) => Math.abs(i.freqMhz - freqMhz) < 0.006);
  if (matches.length === 0) return undefined;
  if (lat == null || lon == null) return matches[0];
  return matches.reduce((best, i) =>
    distanceNm(lat, lon, i.lat, i.lon) < distanceNm(lat, lon, best.lat, best.lon) ? i : best,
  );
}

export function findNavaidByFreq(
  freqMhz: number,
  lat?: number,
  lon?: number,
): NavNavaid | undefined {
  const matches = NAVAIDS.filter((n) => Math.abs(n.freqKhz / 1000 - freqMhz) < 0.006);
  if (matches.length === 0) return undefined;
  if (lat == null || lon == null) return matches[0];
  return matches.reduce((best, n) =>
    distanceNm(lat, lon, n.lat, n.lon) < distanceNm(lat, lon, best.lat, best.lon) ? n : best,
  );
}

export function nearestAirport(
  lat: number,
  lon: number,
  maxNm = Number.POSITIVE_INFINITY,
): { airport: NavAirport; distNm: number } | null {
  let best: { airport: NavAirport; distNm: number } | null = null;
  for (const a of AIRPORTS) {
    const d = distanceNm(lat, lon, a.lat, a.lon);
    if (d <= maxNm && (!best || d < best.distNm)) best = { airport: a, distNm: d };
  }
  return best;
}

export function airportsWithin(lat: number, lon: number, rangeNm: number): NavAirport[] {
  return AIRPORTS.filter((a) => distanceNm(lat, lon, a.lat, a.lon) <= rangeNm);
}

export function navaidsWithin(lat: number, lon: number, rangeNm: number): NavNavaid[] {
  return NAVAIDS.filter(
    (n) => n.type.includes('VOR') && distanceNm(lat, lon, n.lat, n.lon) <= rangeNm,
  );
}

export function searchAirports(query: string, limit = 8): NavAirport[] {
  const q = query.trim().toUpperCase();
  if (!q) return [];
  const starts: NavAirport[] = [];
  const contains: NavAirport[] = [];
  for (const a of AIRPORTS) {
    if (a.ident.startsWith(q) || (a.iata && a.iata.toUpperCase().startsWith(q))) {
      starts.push(a);
    } else if (
      a.name.toUpperCase().includes(q) ||
      (a.city && a.city.toUpperCase().includes(q))
    ) {
      contains.push(a);
    }
  }
  return [...starts, ...contains].slice(0, limit);
}

/** Recherche générique dans les aéroports et navaids pour le MCDU. */
export function searchWaypoints(query: string, limit = 8): WaypointRef[] {
  const q = query.trim().toUpperCase();
  if (!q) return [];
  const scored: Array<{ ref: WaypointRef; score: number }> = [];

  for (const a of AIRPORTS) {
    let score: number | null = null;
    if (a.ident === q) score = 0;
    else if (a.ident.startsWith(q)) score = 1;
    else if (a.iata && a.iata.toUpperCase() === q) score = 1;
    else if (a.name.toUpperCase().includes(q) || (a.city && a.city.toUpperCase().includes(q))) score = 4;
    if (score != null) {
      scored.push({
        score,
        ref: {
          ident: a.ident,
          name: a.city || a.name,
          lat: a.lat,
          lon: a.lon,
          kind: 'airport',
        },
      });
    }
  }

  for (const n of NAVAIDS) {
    let score: number | null = null;
    if (n.ident === q) score = 0;
    else if (n.ident.startsWith(q)) score = 2;
    else if (n.name.toUpperCase().includes(q)) score = 5;
    if (score != null) {
      scored.push({
        score,
        ref: {
          ident: n.ident,
          name: n.name,
          lat: n.lat,
          lon: n.lon,
          kind: 'navaid',
          navaidType: n.type,
        },
      });
    }
  }

  const out: WaypointRef[] = [];
  const seen = new Set<string>();
  for (const item of scored.sort((a, b) => a.score - b.score || a.ref.ident.localeCompare(b.ref.ident))) {
    if (seen.has(item.ref.ident)) continue;
    seen.add(item.ref.ident);
    out.push(item.ref);
    if (out.length >= limit) break;
  }
  return out;
}

export function runwayLengthM(runway: NavRunway): number {
  return runway.lengthFt * 0.3048;
}

/** Cap magnétique d'une piste (arrondi pour l'affichage). */
export function runwayMagneticHeading(runway: NavRunway, variationDeg: number): number {
  return (runway.heading - variationDeg + 360) % 360;
}

/** Nombre de pistes utilisables, pour les vignettes de scénario. */
export function airportRunwayIdents(ident: string): string[] {
  return findAirport(ident)?.runways.map((r) => r.ident) ?? [];
}

/** Rayon de virage standard (NM) pour un angle d'inclinaison et une vitesse. */
export function turnRadiusNm(tasKt: number, bankDeg: number): number {
  const v = tasKt * 0.514444;
  const g = 9.80665;
  const r = (v * v) / (g * Math.tan(toRad(Math.max(1, bankDeg))));
  return r / 1852;
}

export function frequencyToMhz(value: string): number | null {
  const normalized = value.replace(',', '.').trim();
  if (!/^\d{3}(\.\d{1,2})?$/.test(normalized)) return null;
  const n = Number(normalized);
  if (n < 108 || n > 118) return null;
  return n;
}

export function formatFreqMhz(freq: number): string {
  return freq.toFixed(3).replace(/0$/, '');
}
