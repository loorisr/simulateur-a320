#!/usr/bin/env node
/**
 * Génère src/navdata/data.ts depuis les CSV publics OurAirports.
 * Usage : npm run navdata
 *
 * Les fréquences ILS ne sont pas fournies par OurAirports : la table ci-dessous
 * contient des valeurs de démonstration cohérentes, à remplacer par des données
 * officielles si besoin. Ne pas utiliser pour la navigation réelle.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = path.join(ROOT, 'scripts', 'navdata-src');
const OUT = path.join(ROOT, 'src', 'navdata', 'data.ts');
const BASE = 'https://davidmegginson.github.io/ourairports-data';

const FILES = {
  airports: 'airports.csv',
  runways: 'runways.csv',
  navaids: 'navaids.csv',
};

const ILS_SPEC = [
  ['LFBO', '32L', 110.9],
  ['LFBO', '32R', 109.1],
  ['LFPG', '26L', 110.35],
  ['LFPG', '26R', 110.75],
  ['LFPG', '27L', 111.9],
  ['LFPG', '27R', 111.35],
  ['LFLL', '35L', 110.75],
  ['LFLL', '35R', 109.95],
  ['LFMN', '04R', 110.3],
  ['LFMN', '04L', 109.7],
  ['LFBD', '23', 110.3],
  ['LFML', '31R', 110.55],
  ['LFRS', '21', 109.9],
  ['LFPO', '24', 110.35],
  ['LFPO', '06', 111.35],
  ['LFSB', '15', 110.55],
  ['LFQQ', '26', 110.15],
  ['LFMT', '30', 109.95],
  ['LFRN', '28', 110.15],
  ['LFST', '25', 110.9],
  ['LFOB', '22', 109.75],
  ['LFKB', '34', 110.55],
  ['LFBZ', '27', 110.15],
];

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows;
  return body
    .filter((r) => r.length === header.length)
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

async function loadCsv(name) {
  const local = path.join(SRC_DIR, name);
  if (existsSync(local)) return readFile(local, 'utf8');
  const res = await fetch(`${BASE}/${name}`);
  if (!res.ok) throw new Error(`Téléchargement impossible : ${name} (${res.status})`);
  return res.text();
}

const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const round = (v, digits = 6) => Number(v.toFixed(digits));
const clean = (v) => (v && v.trim() ? v.trim() : null);

const [airportsCsv, runwaysCsv, navaidsCsv] = await Promise.all([
  loadCsv(FILES.airports),
  loadCsv(FILES.runways),
  loadCsv(FILES.navaids),
]);

const airportsRows = parseCsv(airportsCsv).filter(
  (r) =>
    r.iso_country === 'FR' &&
    r.ident.startsWith('LF') &&
    (r.type === 'large_airport' || r.type === 'medium_airport'),
);
const airportIdents = new Set(airportsRows.map((r) => r.ident));

const runwayRows = parseCsv(runwaysCsv).filter(
  (r) =>
    airportIdents.has(r.airport_ident) &&
    r.closed === '0' &&
    num(r.length_ft) > 2500,
);

const runwaysByAirport = new Map();
for (const r of runwayRows) {
  const list = runwaysByAirport.get(r.airport_ident) ?? [];
  const common = {
    lengthFt: Math.round(num(r.length_ft)),
    widthFt: Math.round(num(r.width_ft)),
    surface: r.surface || 'ASP',
  };
  if (r.le_ident && r.le_latitude_deg) {
    list.push({
      ident: r.le_ident,
      lat: round(num(r.le_latitude_deg)),
      lon: round(num(r.le_longitude_deg)),
      elevFt: Math.round(num(r.le_elevation_ft)),
      heading: round(num(r.le_heading_degT), 1),
      ...common,
    });
  }
  if (r.he_ident && r.he_latitude_deg) {
    list.push({
      ident: r.he_ident,
      lat: round(num(r.he_latitude_deg)),
      lon: round(num(r.he_longitude_deg)),
      elevFt: Math.round(num(r.he_elevation_ft)),
      heading: round(num(r.he_heading_degT), 1),
      ...common,
    });
  }
  runwaysByAirport.set(r.airport_ident, list);
}

const airports = airportsRows
  .map((r) => ({
    ident: r.ident,
    name: r.name,
    lat: round(num(r.latitude_deg)),
    lon: round(num(r.longitude_deg)),
    elevFt: Math.round(num(r.elevation_ft)),
    city: r.municipality || '',
    iata: clean(r.iata_code),
    type: r.type,
    runways: runwaysByAirport.get(r.ident) ?? [],
  }))
  .sort((a, b) => a.ident.localeCompare(b.ident));

const navaids = parseCsv(navaidsCsv)
  .filter(
    (r) =>
      r.iso_country === 'FR' &&
      ['VOR', 'VOR-DME', 'VORTAC', 'NDB', 'DME', 'NDB-DME', 'TACAN'].includes(r.type),
  )
  .map((r) => ({
    ident: r.ident,
    name: r.name,
    type: r.type,
    freqKhz: Math.round(num(r.frequency_khz)),
    lat: round(num(r.latitude_deg)),
    lon: round(num(r.longitude_deg)),
    elevFt: Math.round(num(r.elevation_ft)),
    airport: clean(r.associated_airport),
  }))
  .filter((n) => n.freqKhz > 0)
  .sort((a, b) => a.ident.localeCompare(b.ident) || a.type.localeCompare(b.type));

const airportByIdent = new Map(airports.map((a) => [a.ident, a]));
const ils = [];
for (const [airportIdent, runwayIdent, freqMhz] of ILS_SPEC) {
  const airport = airportByIdent.get(airportIdent);
  const runway = airport?.runways.find((r) => r.ident === runwayIdent);
  if (!runway) continue;
  ils.push({
    airport: airportIdent,
    runway: runwayIdent,
    freqMhz,
    courseTrue: runway.heading,
    lat: runway.lat,
    lon: runway.lon,
    elevFt: runway.elevFt,
    gsAngle: 3,
  });
}

const json = (value) => JSON.stringify(value, null, 0);
const out = `// Données de navigation générées à partir des CSV publics OurAirports (domaine public).
// Les fréquences ILS sont des données de démonstration, voir README.md.
// Régénérer avec : npm run navdata

export type NavAirport = { ident: string; name: string; lat: number; lon: number; elevFt: number; city: string; iata: string | null; type: string; runways: NavRunway[] };
export type NavRunway = { ident: string; lat: number; lon: number; elevFt: number; heading: number; lengthFt: number; widthFt: number; surface: string };
export type NavNavaid = { ident: string; name: string; type: string; freqKhz: number; lat: number; lon: number; elevFt: number; airport: string | null };
export type NavIls = { airport: string; runway: string; freqMhz: number; courseTrue: number; lat: number; lon: number; elevFt: number; gsAngle: number };

export const AIRPORTS: NavAirport[] = ${json(airports)};

export const NAVAIDS: NavNavaid[] = ${json(navaids)};

export const ILS: NavIls[] = ${json(ils)};
`;

await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, out, 'utf8');
console.log(
  `navdata : ${airports.length} aéroports, ${[...runwaysByAirport.values()].reduce(
    (n, r) => n + r.length,
    0,
  )} pistes, ${navaids.length} navaids, ${ils.length} ILS -> ${path.relative(ROOT, OUT)}`,
);
