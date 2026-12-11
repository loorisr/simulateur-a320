/** Geodesy: distances, headings, tracks and cross-track error. */

import { angleDiff, clamp, norm360, toDeg, toRad } from './units';

export const EARTH_RADIUS_NM = 3440.065;
const DEG = Math.PI / 180;

/** Great-circle distance in nautical miles. */
export function distanceNm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = lat1 * DEG;
  const p2 = lat2 * DEG;
  const dp = (lat2 - lat1) * DEG;
  const dl = (lon2 - lon1) * DEG;
  const a =
    Math.sin(dp / 2) ** 2 +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_RADIUS_NM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Initial true bearing from 1 to 2, in degrees. */
export function bearingTrue(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const p1 = lat1 * DEG;
  const p2 = lat2 * DEG;
  const dl = (lon2 - lon1) * DEG;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return norm360(toDeg(Math.atan2(y, x)));
}

/** Destination point from a point, a bearing and a distance (NM). */
export function destinationPoint(
  lat: number,
  lon: number,
  bearing: number,
  distNm: number,
): { lat: number; lon: number } {
  const d = distNm / EARTH_RADIUS_NM;
  const b = bearing * DEG;
  const p1 = lat * DEG;
  const l1 = lon * DEG;
  const p2 = Math.asin(
    Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b),
  );
  const l2 =
    l1 +
    Math.atan2(
      Math.sin(b) * Math.sin(d) * Math.cos(p1),
      Math.cos(d) - Math.sin(p1) * Math.sin(p2),
    );
  return { lat: p2 / DEG, lon: ((l2 / DEG + 540) % 360) - 180 };
}

/**
 * Signed cross-track error of a point relative to a route (origin A, course heading).
 * Positive = right of the route.
 */
export function crossTrackNm(
  lat: number,
  lon: number,
  originLat: number,
  originLon: number,
  courseDeg: number,
  distFromOriginNm?: number,
): number {
  const d = distFromOriginNm ?? distanceNm(originLat, originLon, lat, lon);
  if (d < 0.0001) return 0;
  const brg = bearingTrue(originLat, originLon, lat, lon);
  const x = Math.asin(
    clamp(Math.sin(d / EARTH_RADIUS_NM) * Math.sin((brg - courseDeg) * DEG), -1, 1),
  );
  return x * EARTH_RADIUS_NM;
}

/** Distance travelled along the route (positive ahead of the origin). */
export function alongTrackNm(
  lat: number,
  lon: number,
  originLat: number,
  originLon: number,
  courseDeg: number,
): number {
  const d = distanceNm(originLat, originLon, lat, lon);
  const xtk = crossTrackNm(lat, lon, originLat, originLon, courseDeg, d);
  const ratio = Math.cos(xtk / EARTH_RADIUS_NM) === 0
    ? 0
    : Math.cos(d / EARTH_RADIUS_NM) / Math.cos(xtk / EARTH_RADIUS_NM);
  const along = EARTH_RADIUS_NM * Math.acos(clamp(ratio, -1, 1));
  const brg = bearingTrue(originLat, originLon, lat, lon);
  return Math.abs(angleDiff(courseDeg, brg)) > 90 ? -along : along;
}

/**
 * Simplified magnetic variation for Western Europe (2026).
 * Good enough for training; do not use for real navigation.
 */
export function magneticVariationDeg(lat: number, lon: number): number {
  if (lat < 35 || lat > 60 || lon < -12 || lon > 20) {
    // Coarse model outside the area covered by the demo database.
    return clamp(0.1 * lon, -15, 15);
  }
  return clamp(1.55 + 0.2 * (lon - 2.5) + 0.045 * (lat - 47), -2, 4.5);
}

/** Local east/north offset in NM (flat approximation, valid for the ND display). */
export function localOffsetNm(
  lat0: number,
  lon0: number,
  lat: number,
  lon: number,
): { east: number; north: number } {
  return {
    east: (lon - lon0) * Math.cos(toRad(lat0)) * 60,
    north: (lat - lat0) * 60,
  };
}

/** Point projected onto a route segment (local approximation). */
export function projectOnSegment(
  lat: number,
  lon: number,
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number,
): { t: number; distNm: number; lat: number; lon: number } {
  const cosLat = Math.cos(toRad((aLat + bLat) / 2));
  const ax = 0;
  const ay = 0;
  const bx = (bLon - aLon) * cosLat * 60;
  const by = (bLat - aLat) * 60;
  const px = (lon - aLon) * cosLat * 60;
  const py = (lat - aLat) * 60;
  const len2 = bx * bx + by * by;
  const t = len2 > 1e-9 ? clamp((px * bx + py * by) / len2, 0, 1) : 0;
  const qx = bx * t;
  const qy = by * t;
  return {
    t,
    distNm: Math.hypot(px - qx, py - qy),
    lat: aLat + (qy / 60),
    lon: aLon + (bx * t) / (cosLat * 60),
  };
}
