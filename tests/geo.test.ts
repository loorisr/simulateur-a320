import { describe, expect, it } from 'vitest';
import {
  bearingTrue,
  crossTrackNm,
  destinationPoint,
  distanceNm,
  magneticVariationDeg,
} from '../src/core/geo';

describe('geodesy', () => {
  it('measures the LFBO → LFPG distance plausibly', () => {
    const d = distanceNm(43.6291, 1.3638, 49.00896, 2.554117);
    expect(d).toBeGreaterThan(300);
    expect(d).toBeLessThan(360);
  });

  it('finds a north-east heading toward Paris', () => {
    const brg = bearingTrue(43.6291, 1.3638, 49.00896, 2.554117);
    expect(brg).toBeGreaterThan(0);
    expect(brg).toBeLessThan(45);
  });

  it('projects and recovers a destination point', () => {
    const p = destinationPoint(45, 0, 90, 10);
    expect(p.lat).toBeCloseTo(45, 3);
    expect(distanceNm(45, 0, p.lat, p.lon)).toBeCloseTo(10, 2);
  });

  it('signs cross-track correctly', () => {
    const right = destinationPoint(45, 0, 90, 1);
    const left = destinationPoint(45, 0, 270, 1);
    expect(crossTrackNm(right.lat, right.lon, 45, 0, 0)).toBeGreaterThan(0.9);
    expect(crossTrackNm(left.lat, left.lon, 45, 0, 0)).toBeLessThan(-0.9);
  });

  it('provides a realistic magnetic variation in France', () => {
    expect(magneticVariationDeg(43.63, 1.36)).toBeGreaterThan(0);
    expect(magneticVariationDeg(48.85, 2.35)).toBeGreaterThan(0.5);
    expect(magneticVariationDeg(48.85, 2.35)).toBeLessThan(4);
  });
});
