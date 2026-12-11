/** Guidage latéral : écart de route, séquencement des points, T/D. */

import { angleDiff, toRad } from '../core/units';
import { distanceNm } from '../core/geo';
import {
  activeCourseTrue,
  activeWaypoint,
  previousWaypoint,
  sequenceActiveLeg,
  type FlightPlan,
} from './flightPlan';

export interface LateralPathInfo {
  activeIdent: string | null;
  courseTrue: number | null;
  distToWpNm: number;
  xtkNm: number;
  courseErrorDeg: number;
}

/** Erreur latérale par rapport à la branche active (approximation locale). */
export function lateralPathInfo(
  plan: FlightPlan,
  lat: number,
  lon: number,
  trackTrueDeg: number,
): LateralPathInfo {
  const wp = activeWaypoint(plan);
  const prev = previousWaypoint(plan);
  const course = activeCourseTrue(plan);
  if (!wp) {
    return {
      activeIdent: null,
      courseTrue: null,
      distToWpNm: 0,
      xtkNm: 0,
      courseErrorDeg: 0,
    };
  }
  const distToWp = distanceNm(lat, lon, wp.lat, wp.lon);
  if (!prev || course == null) {
    return {
      activeIdent: wp.ident,
      courseTrue: course,
      distToWpNm: distToWp,
      xtkNm: 0,
      courseErrorDeg: 0,
    };
  }
  const cosLat = Math.cos(((prev.lat + wp.lat) / 2) * (Math.PI / 180));
  const bx = (wp.lon - prev.lon) * cosLat * 60;
  const by = (wp.lat - prev.lat) * 60;
  const px = (lon - prev.lon) * cosLat * 60;
  const py = (lat - prev.lat) * 60;
  const len = Math.hypot(bx, by);
  const xtk = len > 0.01 ? (px * by - py * bx) / len : 0;
  const brgToAc = (Math.atan2(px, py) * 180) / Math.PI;
  return {
    activeIdent: wp.ident,
    courseTrue: course,
    distToWpNm: distToWp,
    xtkNm: xtk,
    courseErrorDeg: angleDiff(course, trackTrueDeg),
  };
}

export function sequenceIfNeeded(
  plan: FlightPlan,
  lat: number,
  lon: number,
  tasKt = 0,
): boolean {
  const radiusNm =
    tasKt > 60
      ? Math.max(
          2.2,
          ((tasKt * 0.514444) ** 2 / (9.80665 * Math.tan(toRad(25)))) / 1852 * 1.15,
        )
      : 2.2;
  return sequenceActiveLeg(plan, lat, lon, radiusNm);
}
