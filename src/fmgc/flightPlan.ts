/** Flight plan: structure, construction, editing and distances. */

import { destinationPoint, distanceNm } from '../core/geo';
import { findAirport, findIls, findWaypoint } from '../navdata/database';
import { findProcedure } from './procedures';

export type LegKind = 'airport' | 'navaid' | 'runway' | 'wpt' | 'pseudo';

export interface FlightPlanLeg {
  ident: string;
  name?: string;
  lat: number;
  lon: number;
  kind: LegKind;
  altConstraintFt?: number | null;
  speedConstraintKt?: number | null;
  hold?: boolean;
  missedApproach?: boolean;
}

export interface FlightPlan {
  origin: string;
  destination: string;
  arrivalRunway: string | null;
  sid: string | null;
  star: string | null;
  cruiseAltFt: number;
  legs: FlightPlanLeg[];
  activeLeg: number;
}

/** Demo routes linking the real VORs of the database. */
const PRESET_ROUTES: Record<string, string[]> = {
  'LFBO-LFPG': ['TOU', 'LMG', 'AMB', 'PTV'],
  'LFPG-LFBO': ['PTV', 'AMB', 'LMG', 'TOU'],
  'LFBO-LFMN': ['GAI', 'MEN', 'FJR'],
  'LFMN-LFBO': ['FJR', 'MEN', 'GAI'],
  'LFBO-LFLL': ['TOU', 'MEN'],
  'LFLL-LFBO': ['MEN', 'TOU'],
  'LFPG-LFMN': ['MLN', 'BRY', 'CTL', 'FJR'],
  'LFMN-LFPG': ['FJR', 'CTL', 'BRY', 'MLN'],
};

function toPlanLeg(wp: {
  ident: string;
  name?: string;
  lat: number;
  lon: number;
  kind: LegKind;
}): FlightPlanLeg {
  return { ident: wp.ident, name: wp.name, lat: wp.lat, lon: wp.lon, kind: wp.kind };
}

export function createFlightPlan(
  originIdent: string,
  destinationIdent: string,
  cruiseAltFt = 35000,
  arrivalRunway: string | null = null,
  sidId: string | null = null,
  starId: string | null = null,
): FlightPlan {
  const origin = findAirport(originIdent);
  const destination = findAirport(destinationIdent);
  const legs: FlightPlanLeg[] = [];

  const pushUnique = (next: FlightPlanLeg) => {
    if (legs.length > 0 && legs[legs.length - 1].ident === next.ident) return;
    legs.push(next);
  };

  if (origin) {
    legs.push({
      ident: origin.ident,
      name: origin.city || origin.name,
      lat: origin.lat,
      lon: origin.lon,
      kind: 'airport',
    });
  }

  const sid =
    sidId && origin ? findProcedure(sidId, 'SID') : null;
  const validSid = sid && sid.airport === origin?.ident ? sid : null;
  if (validSid) {
    for (const procedureLeg of validSid.legs) pushUnique({ ...procedureLeg });
  }

  const preset = PRESET_ROUTES[`${originIdent}-${destinationIdent}`] ?? [];
  for (const via of preset) {
    const wp = findWaypoint(via);
    if (wp) pushUnique(toPlanLeg(wp));
  }

  const star =
    starId && destination ? findProcedure(starId, 'STAR') : null;
  const validStar =
    star &&
    star.airport === destination?.ident &&
    (!star.runway || !arrivalRunway || star.runway === arrivalRunway)
      ? star
      : null;

  if (validStar) {
    for (const procedureLeg of validStar.legs) pushUnique({ ...procedureLeg });
  } else if (destination && arrivalRunway) {
    const ils = findIls(destination.ident, arrivalRunway);
    if (ils) {
      // Interception point aligned with the axis to join final without
      // crossing the localizer while in lateral cruise.
      for (const distanceNm of [20, 10]) {
        const fix = destinationPoint(
          ils.lat,
          ils.lon,
          ils.courseTrue + 180,
          distanceNm,
        );
        const ident =
          distanceNm === 10 ? `F${arrivalRunway}` : `IF${arrivalRunway}`;
        pushUnique({
          ident: ident.slice(0, 5),
          name:
            distanceNm === 10
              ? `Final ${arrivalRunway}`
              : `Intercept ${arrivalRunway}`,
          lat: fix.lat,
          lon: fix.lon,
          kind: 'wpt',
          altConstraintFt: Math.round(
            ils.elevFt +
              50 +
              distanceNm *
                6076.12 *
                Math.tan((ils.gsAngle * Math.PI) / 180),
          ),
        });
      }
    }
  }

  if (destination) {
    legs.push({
      ident: destination.ident,
      name: destination.city || destination.name,
      lat: destination.lat,
      lon: destination.lon,
      kind: 'airport',
    });
  }

  return {
    origin: origin?.ident ?? originIdent,
    destination: destination?.ident ?? destinationIdent,
    arrivalRunway,
    sid: validSid?.id ?? null,
    star: validStar?.id ?? null,
    cruiseAltFt,
    legs,
    activeLeg: Math.min(1, Math.max(0, legs.length - 1)),
  };
}

export function cloneFlightPlan(plan: FlightPlan): FlightPlan {
  return {
    ...plan,
    legs: plan.legs.map((l) => ({ ...l })),
  };
}

export function activeWaypoint(plan: FlightPlan): FlightPlanLeg | null {
  return plan.legs[plan.activeLeg] ?? null;
}

export function previousWaypoint(plan: FlightPlan): FlightPlanLeg | null {
  if (plan.activeLeg <= 0) return null;
  return plan.legs[plan.activeLeg - 1] ?? null;
}

export function destinationLeg(plan: FlightPlan): FlightPlanLeg | null {
  const last = plan.legs[plan.legs.length - 1];
  return last ?? null;
}

/** True course of the active branch. */
export function activeCourseTrue(plan: FlightPlan): number | null {
  const prev = previousWaypoint(plan);
  const next = activeWaypoint(plan);
  if (!prev || !next) return null;
  return bearingOf(prev, next);
}

function bearingOf(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const p1 = (a.lat * Math.PI) / 180;
  const p2 = (b.lat * Math.PI) / 180;
  const dl = ((b.lon - a.lon) * Math.PI) / 180;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function distanceToActiveLegNm(plan: FlightPlan, lat: number, lon: number): number {
  const wp = activeWaypoint(plan);
  if (!wp) return 0;
  return distanceNm(lat, lon, wp.lat, wp.lon);
}

/** Distance remaining along the plan branches. */
export function distanceToDestinationNm(
  plan: FlightPlan,
  lat: number,
  lon: number,
): number {
  if (plan.legs.length === 0) return 0;
  const active = Math.min(plan.activeLeg, plan.legs.length - 1);
  const first = plan.legs[active];
  let total = distanceNm(lat, lon, first.lat, first.lon);
  for (let i = active; i < plan.legs.length - 1; i += 1) {
    const a = plan.legs[i];
    const b = plan.legs[i + 1];
    total += distanceNm(a.lat, a.lon, b.lat, b.lon);
  }
  return total;
}

export function routeDistanceNm(plan: FlightPlan): number {
  let total = 0;
  for (let i = 0; i < plan.legs.length - 1; i += 1) {
    total += distanceNm(
      plan.legs[i].lat,
      plan.legs[i].lon,
      plan.legs[i + 1].lat,
      plan.legs[i + 1].lon,
    );
  }
  return total;
}

/** Sequence the active waypoint if the aircraft has passed it or is within its radius. */
export function sequenceActiveLeg(
  plan: FlightPlan,
  lat: number,
  lon: number,
  captureRadiusNm = 2.2,
): boolean {
  if (plan.activeLeg >= plan.legs.length - 1) return false;
  const wp = activeWaypoint(plan);
  if (!wp) return false;
  const d = distanceNm(lat, lon, wp.lat, wp.lon);
  const prev = previousWaypoint(plan);
  let passed = false;
  if (prev) {
    const brg = bearingOf(prev, wp);
    const brgToAc = bearingOf(prev, { lat, lon });
    const diff = Math.abs(((brgToAc - brg + 540) % 360) - 180);
    passed = d < captureRadiusNm || (diff > 90 && d < 8);
  }
  if (passed) {
    plan.activeLeg += 1;
    return true;
  }
  return false;
}

export function insertLeg(plan: FlightPlan, leg: FlightPlanLeg, atIndex: number): boolean {
  if (atIndex <= 0 || atIndex >= plan.legs.length) return false;
  plan.legs.splice(atIndex, 0, leg);
  if (atIndex < plan.activeLeg) plan.activeLeg += 1;
  return true;
}

export function deleteLeg(plan: FlightPlan, index: number): boolean {
  if (index <= 0 || index >= plan.legs.length - 1) return false;
  plan.legs.splice(index, 1);
  if (plan.activeLeg > index) plan.activeLeg -= 1;
  return true;
}

export function directToCoordinates(
  plan: FlightPlan,
  lat: number,
  lon: number,
  ident = 'MAP',
): FlightPlanLeg | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (plan.activeLeg >= plan.legs.length) return null;
  const leg: FlightPlanLeg = {
    ident,
    name: 'Map point',
    lat,
    lon,
    kind: 'wpt',
  };
  plan.legs.splice(plan.activeLeg, 0, leg);
  return leg;
}

export function directTo(plan: FlightPlan, ident: string): boolean {
  const key = ident.trim().toUpperCase();
  const existing = plan.legs.findIndex((l) => l.ident === key);
  if (existing >= 0) {
    if (existing < plan.legs.length - 1) {
      plan.legs.splice(plan.activeLeg, existing - plan.activeLeg);
      plan.activeLeg = Math.min(plan.activeLeg, plan.legs.length - 1);
    } else {
      plan.activeLeg = existing;
    }
    return true;
  }
  const wp = findWaypoint(key);
  if (!wp) return false;
  if (plan.activeLeg >= plan.legs.length) return false;
  plan.legs.splice(plan.activeLeg, 0, toPlanLeg(wp));
  return true;
}

/** Inserts a waypoint before the active branch (or at the given index). */
export function insertWaypointByIdent(
  plan: FlightPlan,
  ident: string,
  index = plan.activeLeg,
): FlightPlanLeg | null {
  const wp = findWaypoint(ident);
  if (!wp) return null;
  if (index <= 0 || index >= plan.legs.length) return null;
  const leg = toPlanLeg(wp);
  plan.legs.splice(index, 0, leg);
  if (index < plan.activeLeg) plan.activeLeg += 1;
  return leg;
}

/** Creates a holding pattern at a waypoint (racetrack placeholder). */
export function insertHold(plan: FlightPlan, ident: string): boolean {
  const key = ident.trim().toUpperCase();
  const idx = plan.legs.findIndex((l) => l.ident === key);
  if (idx < 0) return false;
  plan.legs[idx] = { ...plan.legs[idx], hold: true };
  return true;
}

/** Appends missed-approach legs after the destination. */
export function appendMissedApproach(plan: FlightPlan, legs: FlightPlanLeg[]): void {
  for (const leg of legs) {
    if (plan.legs.length === 0 || plan.legs[plan.legs.length - 1].ident !== leg.ident) {
      plan.legs.push({ ...leg });
    }
  }
}

export function routeLabel(plan: FlightPlan): string {
  return `${plan.origin || '----'}/${plan.destination || '----'}`;
}

/** Cruise altitude in feet from a flight level (e.g. FL350). */
export function flightLevelToFt(fl: number): number {
  return Math.round(fl) * 100;
}

/** Copy of the plan with the arrival runway and its associated ILS frequency. */
export function withArrivalRunway(plan: FlightPlan, runway: string | null): FlightPlan {
  return { ...cloneFlightPlan(plan), arrivalRunway: runway };
}

/** ETA in minutes from a distance and a ground speed. */
export function etaMinutes(distanceRemainingNm: number, gsKt: number): number {
  if (gsKt < 30) return 0;
  return (distanceRemainingNm / gsKt) * 60;
}

export function updatePlanCruiseAlt(plan: FlightPlan, altFt: number): void {
  plan.cruiseAltFt = Math.max(5000, Math.min(41000, Math.round(altFt / 100) * 100));
}

export function planSummary(plan: FlightPlan): string {
  return plan.legs.map((l) => l.ident).join(' ');
}

