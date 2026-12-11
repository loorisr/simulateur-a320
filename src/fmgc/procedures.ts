/** Demo SIDs/STARs built on the navaids/runways of the local database. */

import type { FlightPlanLeg } from './flightPlan';
import { destinationPoint } from '../core/geo';
import { findIls, findWaypoint, getRunway } from '../navdata/database';

export type ProcedureType = 'SID' | 'STAR';

export interface Procedure {
  id: string;
  name: string;
  airport: string;
  type: ProcedureType;
  runway?: string;
  transitions?: string[];
  legs: FlightPlanLeg[];
}

function leg(
  ident: string,
  lat: number,
  lon: number,
  name?: string,
  altConstraintFt?: number,
): FlightPlanLeg {
  return {
    ident: ident.slice(0, 5),
    name,
    lat,
    lon,
    kind: 'wpt',
    ...(altConstraintFt != null ? { altConstraintFt } : {}),
  };
}

function sidLegs(airport: string, runway: string, suffix: 'A' | 'B'): FlightPlanLeg[] {
  const rwy = getRunway(airport, runway);
  const tou = findWaypoint('TOU');
  if (!rwy || !tou) return [];
  const heading = rwy.heading || 323;
  const distance = suffix === 'A' ? 3 : 5;
  const fix = destinationPoint(rwy.lat, rwy.lon, heading, distance);
  return [
    leg(`LF${runway.slice(0, 2)}${suffix}`, fix.lat, fix.lon, `SID ${distance} NM`, suffix === 'A' ? 3000 : 4000),
    leg(tou.ident, tou.lat, tou.lon, tou.name, 6000),
  ];
}

function starLegs(airport: string, runway: string): FlightPlanLeg[] {
  const ils = findIls(airport, runway);
  if (!ils) return [];
  const final20 = destinationPoint(ils.lat, ils.lon, ils.courseTrue + 180, 20);
  const final10 = destinationPoint(ils.lat, ils.lon, ils.courseTrue + 180, 10);
  const pathAlt = (distanceNm: number) =>
    Math.round(
      ils.elevFt +
        50 +
        distanceNm * 6076.12 * Math.tan((ils.gsAngle * Math.PI) / 180),
    );
  return [
    leg(`IF${runway}`.slice(0, 5), final20.lat, final20.lon, `Intercept ${runway}`, pathAlt(20)),
    leg(`F${runway}`.slice(0, 5), final10.lat, final10.lon, `Final ${runway}`, pathAlt(10)),
  ];
}

const SID_LFBO_N = sidLegs('LFBO', '32L', 'A');
const SID_LFBO_S = sidLegs('LFBO', '32L', 'B');
const STAR_LFPG = starLegs('LFPG', '26L');

export const PROCEDURES: Procedure[] = [
  {
    id: 'TOU2N',
    name: 'TOU 2N — north departure',
    airport: 'LFBO',
    type: 'SID',
    runway: '32L',
    transitions: ['TOU', 'LMG'],
    legs: SID_LFBO_N,
  },
  {
    id: 'TOU2S',
    name: 'TOU 2S — south departure',
    airport: 'LFBO',
    type: 'SID',
    runway: '32L',
    transitions: ['TOU', 'GAI'],
    legs: SID_LFBO_S,
  },
  {
    id: 'PTV26L',
    name: 'PTV 26L — PTV arrival',
    airport: 'LFPG',
    type: 'STAR',
    runway: '26L',
    transitions: ['PTV', 'AMB'],
    legs: STAR_LFPG,
  },
];

/** Builds missed-approach legs for an ILS runway (climb straight ahead + hold). */
export function missedApproachLegs(airport: string, runway: string): FlightPlanLeg[] {
  const ils = findIls(airport, runway);
  if (!ils) return [];
  const course = ils.courseTrue;
  const climb = destinationPoint(ils.lat, ils.lon, course, 5);
  const turn = destinationPoint(climb.lat, climb.lon, (course + 40) % 360, 8);
  return [
    {
      ident: `M${runway.slice(0, 3)}`,
      name: `Missed approach ${runway}`,
      lat: climb.lat,
      lon: climb.lon,
      kind: 'wpt',
      altConstraintFt: Math.round(ils.elevFt + 3000),
      speedConstraintKt: 220,
      missedApproach: true,
    },
    {
      ident: 'HOLD',
      name: `Hold ${runway}`,
      lat: turn.lat,
      lon: turn.lon,
      kind: 'wpt',
      altConstraintFt: Math.round(ils.elevFt + 4000),
      speedConstraintKt: 220,
      hold: true,
      missedApproach: true,
    },
  ];
}

export function getProcedures(
  airport: string,
  type: ProcedureType,
  runway?: string | null,
): Procedure[] {
  return PROCEDURES.filter(
    (p) =>
      p.airport === airport &&
      p.type === type &&
      (!runway || !p.runway || p.runway === runway),
  );
}

export function findProcedure(id: string, type?: ProcedureType): Procedure | null {
  const key = id.trim().toUpperCase();
  return PROCEDURES.find((p) => p.id === key && (!type || p.type === type)) ?? null;
}

export function procedureSummary(p: Procedure): string {
  return `${p.type} ${p.id} · ${p.legs.map((l) => l.ident).join(' ')}`;
}
