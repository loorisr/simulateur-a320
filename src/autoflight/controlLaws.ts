/** Control laws and small PID building blocks. */

import { clamp } from '../core/units';

export function bankForHeadingError(errorDeg: number, maxBank = 25): number {
  return clamp(errorDeg * 2.1, -maxBank, maxBank);
}

export function bankForTrackError(errorDeg: number, currentBank: number, maxBank = 25): number {
  return clamp(errorDeg * 2.3 - currentBank * 0.18, -maxBank, maxBank);
}

export function bankForCrossTrack(
  xtkNm: number,
  courseErrorDeg: number,
  maxBank = 25,
): number {
  // Positive right of the track: bank left.
  return clamp(-xtkNm * 3.2 - courseErrorDeg * 1.2, -maxBank, maxBank);
}

export function bankForLocalizer(
  locDots: number,
  courseErrorDeg: number,
  maxBank = 25,
): number {
  // Positive locDots: axis to the right, so bank right.
  return clamp(locDots * 11 - courseErrorDeg * 1.4, -maxBank, maxBank);
}

export function vsForAltitudeCapture(errorFt: number, maxVs = 1800): number {
  return clamp(errorFt * 1.25, -maxVs, maxVs);
}
