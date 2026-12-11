/** Radio navigation: VOR/DME and ILS. */

import type { SimState } from '../core/bus';
import { bearingTrue, destinationPoint, distanceNm } from '../core/geo';
import { angleDiff, clamp, norm360, toDeg, toRad } from '../core/units';
import { findIls, findIlsByFreq, findNavaidByFreq, getRunway, type NavIls } from '../navdata/database';

export function magToTrue(degMag: number, variationDeg: number): number {
  return norm360(degMag + variationDeg);
}

export function trueToMag(degTrue: number, variationDeg: number): number {
  return norm360(degTrue - variationDeg);
}

export function updateVor(s: SimState): void {
  const nav1 = findNavaidByFreq(s.radio.nav1Freq, s.lat, s.lon);
  if (nav1) {
    const dist = distanceNm(s.lat, s.lon, nav1.lat, nav1.lon);
    const bearingTo = bearingTrue(s.lat, s.lon, nav1.lat, nav1.lon);
    const radial = bearingTrue(nav1.lat, nav1.lon, s.lat, s.lon);
    s.radio.nav1Ident = nav1.ident;
    s.radio.nav1DistNm = Math.hypot(dist, (s.altFt - nav1.elevFt) / 6076.12);
    s.radio.nav1RadialDeg = radial;
    s.radio.nav1BearingDeg = bearingTo;
    s.radio.nav1ToFrom = Math.abs(((bearingTo - s.hdgTrueDeg + 540) % 360) - 180) < 90 ? 'TO' : 'FROM';
  } else {
    s.radio.nav1Ident = null;
    s.radio.nav1DistNm = null;
    s.radio.nav1RadialDeg = null;
    s.radio.nav1BearingDeg = null;
    s.radio.nav1ToFrom = null;
  }

  const nav2 = findNavaidByFreq(s.radio.nav2Freq, s.lat, s.lon);
  if (nav2) {
    const dist = distanceNm(s.lat, s.lon, nav2.lat, nav2.lon);
    const bearingTo = bearingTrue(s.lat, s.lon, nav2.lat, nav2.lon);
    const radial = bearingTrue(nav2.lat, nav2.lon, s.lat, s.lon);
    s.radio.nav2Ident = nav2.ident;
    s.radio.nav2DistNm = Math.hypot(dist, (s.altFt - nav2.elevFt) / 6076.12);
    s.radio.nav2RadialDeg = radial;
    s.radio.nav2BearingDeg = bearingTo;
    s.radio.nav2ToFrom = Math.abs(((bearingTo - s.hdgTrueDeg + 540) % 360) - 180) < 90 ? 'TO' : 'FROM';
  } else {
    s.radio.nav2Ident = null;
    s.radio.nav2DistNm = null;
    s.radio.nav2RadialDeg = null;
    s.radio.nav2BearingDeg = null;
    s.radio.nav2ToFrom = null;
  }
}

interface IlsGeometry {
  distBeforeNm: number;
  xtkNm: number;
  angleDeg: number;
  distToThresholdNm: number;
}

/** Approach geometry: distance before threshold and lateral deviation. */
export function ilsGeometry(
  ils: NavIls,
  lat: number,
  lon: number,
): IlsGeometry {
  const d = distanceNm(ils.lat, ils.lon, lat, lon);
  const brg = bearingTrue(ils.lat, ils.lon, lat, lon);
  const delta = toRad(((brg - ils.courseTrue + 540) % 360) - 180);
  const along = d * Math.cos(delta);
  const xtk = d * Math.sin(delta);
  const distBefore = -along;
  const angle = distBefore > 0.01 ? toDeg(Math.atan2(xtk, distBefore)) : 0;
  return {
    distBeforeNm: distBefore,
    xtkNm: xtk,
    angleDeg: angle,
    distToThresholdNm: d,
  };
}

export function ilsPathAltitudeFt(ils: NavIls, distanceToThresholdNm: number): number {
  return ils.elevFt + 50 + distanceToThresholdNm * 6076.12 * Math.tan(toRad(ils.gsAngle));
}

export function selectedIls(s: SimState): NavIls | undefined {
  const planned = s.flightPlan.arrivalRunway
    ? findIls(s.flightPlan.destination, s.flightPlan.arrivalRunway)
    : undefined;
  if (planned && Math.abs(planned.freqMhz - s.radio.ilsFreq) < 0.006) return planned;
  return findIlsByFreq(s.radio.ilsFreq, s.lat, s.lon);
}

export function updateIls(s: SimState): void {
  const ils = selectedIls(s);
  if (!ils) {
    s.radio.ilsIdent = null;
    s.radio.ilsAirport = null;
    s.radio.ilsRunway = null;
    s.radio.ilsCourseTrue = null;
    s.radio.ilsGsAngle = null;
    s.radio.locDots = 0;
    s.radio.gsDots = 0;
    s.radio.locValid = false;
    s.radio.gsValid = false;
    s.radio.dmeNm = null;
    s.radio.runwayCourseTrue = null;
    s.radio.runwayThresholdLat = null;
    s.radio.runwayThresholdLon = null;
    s.radio.runwayFarLat = null;
    s.radio.runwayFarLon = null;
    s.radio.runwayLengthFt = null;
    s.radio.runwayElevFt = null;
    s.radio.runwayXtkNm = 0;
    s.radio.runwayTrackErrorDeg = 0;
    return;
  }

  s.radio.ilsIdent = `${ils.airport}/${ils.runway}`;
  s.radio.ilsAirport = ils.airport;
  s.radio.ilsRunway = ils.runway;
  s.radio.ilsCourseTrue = ils.courseTrue;
  s.radio.ilsGsAngle = ils.gsAngle;

  const runway = getRunway(ils.airport, ils.runway);
  const runwayLengthFt = runway?.lengthFt ?? 9000;
  const runwayLengthNm = runwayLengthFt / 6076.12;
  const far = destinationPoint(
    ils.lat,
    ils.lon,
    ils.courseTrue + 180,
    runwayLengthNm,
  );
  s.radio.runwayCourseTrue = ils.courseTrue;
  s.radio.runwayThresholdLat = ils.lat;
  s.radio.runwayThresholdLon = ils.lon;
  s.radio.runwayFarLat = far.lat;
  s.radio.runwayFarLon = far.lon;
  s.radio.runwayLengthFt = runwayLengthFt;
  s.radio.runwayElevFt = ils.elevFt;

  const geo = ilsGeometry(ils, s.lat, s.lon);
  s.radio.runwayXtkNm = geo.xtkNm;
  s.radio.runwayTrackErrorDeg = angleDiff(ils.courseTrue, s.trackTrueDeg);

  // The LOC antenna is located beyond the opposite threshold: the signal is kept
  // until the aircraft leaves the runway, and no longer only before the threshold.
  const locToleranceNm = Math.max(
    0.22,
    Math.min(1.5, Math.max(0.05, geo.distBeforeNm) * Math.tan(toRad(2.5))),
  );
  const locValid =
    geo.distToThresholdNm < 35 &&
    geo.distBeforeNm > -runwayLengthNm - 0.5 &&
    Math.abs(geo.xtkNm) < locToleranceNm;
  const angularDeviation =
    geo.distBeforeNm > 0.05
      ? geo.angleDeg
      : toDeg(Math.atan2(geo.xtkNm, 0.15));
  const locDots = locValid ? clamp(-angularDeviation / 1.25, -2, 2) : 0;

  const pathAlt = ilsPathAltitudeFt(ils, Math.max(0, geo.distBeforeNm));
  const verticalAngleDeg =
    geo.distBeforeNm > 0.1
      ? toDeg(Math.atan2(s.altFt - pathAlt, geo.distBeforeNm * 6076.12))
      : 0;
  const gsValid =
    geo.distBeforeNm > 0.06 &&
    geo.distBeforeNm < 25 &&
    Math.abs(verticalAngleDeg) < 2.2;
  const gsDots = gsValid ? clamp(-verticalAngleDeg / 0.35, -2, 2) : 0;

  // LOC angular deviation in degrees, kept for the autoland.
  s.radio.locDots = Math.round(locDots * 100) / 100;
  s.radio.gsDots = Math.round(gsDots * 100) / 100;
  s.radio.locValid = locValid;
  s.radio.gsValid = gsValid;
  s.radio.dmeNm =
    geo.distBeforeNm > 0
      ? Math.hypot(geo.distToThresholdNm, (s.altFt - ils.elevFt) / 6076.12)
      : null;
}

export function updateRadioNav(s: SimState): void {
  updateVor(s);
  updateIls(s);
}
