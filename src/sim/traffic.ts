/** Simplified AI traffic and TCAS logic (training only, no real traffic data). */

import type { SimState, TrafficIntruder } from '../core/bus';
import { distanceNm } from '../core/geo';

export function spawnTraffic(s: SimState): void {
  if (s.traffic.length > 0) return;
  // Three deterministic intruders around the aircraft for TCAS display.
  // Spawned outside TA range so a normal configuration stays alert-free;
  // they converge slowly for training encounters.
  s.traffic = [
    {
      ident: 'TRAFFIC1',
      lat: s.lat + 0.16,
      lon: s.lon + 0.02,
      altFt: s.altFt + 900,
      vsFpm: 0,
      distNm: 10,
      ta: false,
      ra: false,
      raCmd: null,
    },
    {
      ident: 'TRAFFIC2',
      lat: s.lat - 0.2,
      lon: s.lon - 0.02,
      altFt: s.altFt - 600,
      vsFpm: 500,
      distNm: 12,
      ta: false,
      ra: false,
      raCmd: null,
    },
    {
      ident: 'TRAFFIC3',
      lat: s.lat + 0.42,
      lon: s.lon - 0.1,
      altFt: s.altFt + 2500,
      vsFpm: -500,
      distNm: 26,
      ta: false,
      ra: false,
      raCmd: null,
    },
  ];
}

export function stepTraffic(s: SimState, dt: number): void {
  if (s.traffic.length === 0) spawnTraffic(s);
  let tcas: string | null = null;
  let raCmd: 'CLIMB' | 'DESCEND' | null = null;
  for (const t of s.traffic) {
    // Intruders drift slowly toward the ownship for training encounters.
    t.lat += ((s.lat - t.lat) * dt) / 900;
    t.lon += ((s.lon - t.lon) * dt) / 900;
    t.altFt += (t.vsFpm * dt) / 60;
    t.distNm = distanceNm(s.lat, s.lon, t.lat, t.lon);
    const altDiff = Math.abs(t.altFt - s.altFt);
    t.ta = t.distNm < 8 && altDiff < 1200;
    t.ra = t.distNm < 4 && altDiff < 700 && !s.onGround;
    t.raCmd = null;
    if (t.ra) {
      t.raCmd = t.altFt > s.altFt ? 'DESCEND' : 'CLIMB';
      tcas = `RA ${t.raCmd} — TRAFFIC`;
      raCmd = t.raCmd;
    } else if (t.ta && !tcas) {
      tcas = 'TA — TRAFFIC';
    }
  }
  s.tcasAlert = tcas;
  s.tcasRaCmd = raCmd;
}
