/** SID/STAR de démonstration construits sur les navaids/pistes de la base locale. */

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
    leg(`IF${runway}`.slice(0, 5), final20.lat, final20.lon, `Interception ${runway}`, pathAlt(20)),
    leg(`F${runway}`.slice(0, 5), final10.lat, final10.lon, `Finale ${runway}`, pathAlt(10)),
  ];
}

const SID_LFBO_N = sidLegs('LFBO', '32L', 'A');
const SID_LFBO_S = sidLegs('LFBO', '32L', 'B');
const STAR_LFPG = starLegs('LFPG', '26L');

export const PROCEDURES: Procedure[] = [
  {
    id: 'TOU2N',
    name: 'TOU 2N — départ nord',
    airport: 'LFBO',
    type: 'SID',
    runway: '32L',
    legs: SID_LFBO_N,
  },
  {
    id: 'TOU2S',
    name: 'TOU 2S — départ sud',
    airport: 'LFBO',
    type: 'SID',
    runway: '32L',
    legs: SID_LFBO_S,
  },
  {
    id: 'PTV26L',
    name: 'PTV 26L — arrivée PTV',
    airport: 'LFPG',
    type: 'STAR',
    runway: '26L',
    legs: STAR_LFPG,
  },
];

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
