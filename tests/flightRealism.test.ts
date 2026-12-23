import { describe, expect, it } from 'vitest';
import {
  applySimCommand as send,
  getSimulationState as state,
  resetSimulation,
  runSimulation,
  setSimulationWeather,
} from '../src/sim/simulation';
import { alongTrackNm, crossTrackNm } from '../src/core/geo';
import { createSnapshot, parseSnapshot, serializeSnapshot } from '../src/ui/progressSave';

function until(done: () => boolean, maxSeconds: number): boolean {
  for (let i = 0; i < maxSeconds * 60; i += 1) {
    if (done()) return true;
    runSimulation(1 / 60);
  }
  return done();
}

/** Aircraft just above the LFPG 26L runway, in manual flight. */
function shortFinal(vsFpm: number, gearDown = true): void {
  resetSimulation('ils');
  send({ type: 'ap', button: 'disconnect' });
  send({ type: 'throttle', value: 0 });
  runSimulation(1 / 60);
  const s = state();
  s.lat = s.radio.runwayElevFt != null ? 48.9949 : s.lat;
  s.lon = 2.60243;
  runSimulation(1 / 60);
  s.altFt = s.groundElevFt + 15;
  s.vsFpm = vsFpm;
  s.gearDown = gearDown;
  s.flaps = 3;
}

describe('go-around', () => {
  it('arms the A/THR, respects VFE and allows a second approach', () => {
    resetSimulation('ils');
    send({ type: 'ap', button: 'appr' });
    expect(until(() => state().radioAltFt < 400, 600)).toBe(true);
    send({ type: 'ap', button: 'toga' });
    runSimulation(4);
    expect(state().athrMode).toBe('MAN_TOGA');
    let overspeed = false;
    for (let i = 0; i < 240; i += 1) {
      runSimulation(1);
      overspeed ||= state().alerts.overspeed;
    }
    expect(state().flaps).toBe(2);
    expect(state().athr).toBe(true);
    expect(state().altFt).toBeGreaterThan(4500);
    expect(overspeed).toBe(false);
    send({ type: 'ap', button: 'appr' });
    expect(state().phase).toBe('APPROACH');
  });

  it('sounds OVERSPEED above VFE', () => {
    resetSimulation('ils');
    state().flaps = 3;
    state().tasKt = 230;
    runSimulation(1 / 60);
    expect(state().alerts.overspeed).toBe(true);
  });
});

describe('accidents', () => {
  it('ends the flight on a violent impact, and restarts with a scenario', () => {
    shortFinal(-4000);
    expect(until(() => state().onGround, 5)).toBe(true);
    expect(state().crashed).toContain('IMPACT');
    expect(state().engines.some((e) => e.running)).toBe(false);
    const { time, lat } = state();
    send({ type: 'ap', button: 'toga' });
    runSimulation(5);
    expect(state().time).toBe(time);
    expect(state().lat).toBe(lat);
    resetSimulation('takeoff');
    runSimulation(1);
    expect(state().crashed).toBeNull();
    expect(state().time).toBeGreaterThan(0);
  });

  it('slides to a stop on the belly without engines when the gear is up', () => {
    shortFinal(-300, false);
    expect(until(() => state().onGround, 10)).toBe(true);
    expect(state().crashed).toBeNull();
    expect(state().engines.some((e) => e.running)).toBe(false);
    expect(until(() => state().gsKt < 1, 60)).toBe(true);
  });

  it('locks the gear lever on the ground', () => {
    resetSimulation('takeoff');
    send({ type: 'config', action: 'gear' });
    expect(state().gearDown).toBe(true);
  });
});

describe('autobrake without autoland', () => {
  const rollout = (mode: 'OFF' | 'LO' | 'MED') => {
    shortFinal(-200);
    send({ type: 'config', action: 'autobrake', autobrake: mode });
    expect(until(() => state().onGround, 10)).toBe(true);
    runSimulation(10);
    return state().gsKt;
  };

  it('brakes after a manual touchdown, harder in MED than in LO', () => {
    const off = rollout('OFF');
    const lo = rollout('LO');
    const med = rollout('MED');
    expect(lo).toBeLessThan(off - 10);
    expect(med).toBeLessThan(lo - 10);
  });

  it('is disconnected by the pedals', () => {
    rollout('LO');
    expect(state().autobrakeActive).toBe(true);
    send({ type: 'brake', value: 1 });
    runSimulation(0.1);
    send({ type: 'brake', value: 0 });
    runSimulation(0.1);
    expect(state().autobrakeActive).toBe(false);
    expect(state().brake).toBe(0);
  });

  it('stops a rejected takeoff with MAX only, then lets the park brake be set', () => {
    for (const mode of ['MED', 'MAX'] as const) {
      resetSimulation('takeoff');
      send({ type: 'config', action: 'autobrake', autobrake: mode });
      send({ type: 'ap', button: 'toga' });
      expect(until(() => state().iasKt > 110, 60)).toBe(true);
      send({ type: 'throttle', value: 0 });
      runSimulation(1);
      expect(state().autobrakeActive).toBe(mode === 'MAX');
    }
    expect(until(() => state().gsKt < 1, 60)).toBe(true);
    send({ type: 'config', action: 'parkingBrake' });
    runSimulation(1);
    expect(state().parkingBrake).toBe(true);
  });
});

describe('corrupted progress files', () => {
  const corrupt = (patch: object) => {
    const snapshot = createSnapshot(state());
    return JSON.stringify({ ...snapshot, state: { ...snapshot.state, ...patch } });
  };

  it('rejects them and keeps the flight in progress', () => {
    resetSimulation('cruise');
    runSimulation(2);
    const alt = state().altFt;
    for (const patch of [
      { flightPlan: null },
      { flightPlan: { legs: null } },
      { flightPlan: { legs: [{ ident: 'X' }] } },
      { engines: [] },
      { systems: null },
      { lat: null },
      { altFt: 'abc' },
    ]) {
      const text = corrupt(patch);
      expect(() => parseSnapshot(text), text.slice(0, 40)).toThrow('Corrupted');
      send({ type: 'sim', action: 'loadState', state: JSON.parse(text).state });
      expect(state().mcduMessage).toContain('LOAD FAILED');
      runSimulation(1);
      expect(state().scenarioId).toBe('cruise');
      expect(Math.abs(state().altFt - alt)).toBeLessThan(100);
    }
  });

  it('still accepts a real save of every scenario', () => {
    for (const id of ['takeoff', 'cruise', 'ils', 'cold', 'full']) {
      resetSimulation(id);
      runSimulation(20);
      const text = serializeSnapshot(createSnapshot(state()));
      expect(parseSnapshot(text).state).toEqual(JSON.parse(text).state);
    }
  });
});

describe('ground roll', () => {
  /** Lateral deviation (m, right positive) and heading change at VR, hands off. */
  function takeoffRoll(crosswindKt: number, engineOut = false, rudder = 0) {
    resetSimulation('takeoff');
    const { lat, lon, hdgTrueDeg: hdg } = state();
    const wind = { directionDeg: (hdg + 90) % 360, speedKt: crosswindKt };
    setSimulationWeather({ windSurface: wind, windCruise: wind });
    if (engineOut) send({ type: 'instructor', action: 'schedule', failure: 'ENG1_FLAMEOUT', trigger: 'V1' });
    send({ type: 'ap', button: 'toga' });
    expect(until(() => state().iasKt >= state().perf.v1, 60)).toBe(true);
    send({ type: 'axis', pitch: 0, roll: rudder });
    runSimulation(5);
    send({ type: 'axis', pitch: 0, roll: 0 });
    const s = state();
    return {
      xtkM: Math.abs(crossTrackNm(s.lat, s.lon, lat, lon, hdg)) * 1852,
      alongM: alongTrackNm(s.lat, s.lon, lat, lon, hdg) * 1852,
      yaw: ((s.hdgTrueDeg - hdg + 540) % 360) - 180,
    };
  }

  it('does not slide sideways in a crosswind', () => {
    const r = takeoffRoll(25);
    expect(r.alongM).toBeGreaterThan(900);
    expect(r.xtkM).toBeLessThan(2);
  });

  it('yaws towards the failed engine after V1, and the rudder holds it', () => {
    const free = takeoffRoll(0, true);
    expect(free.yaw).toBeLessThan(-1);
    expect(takeoffRoll(0, true, 1).yaw).toBeGreaterThan(0);
  });
});

describe('load factor', () => {
  it('rises in a pull-up and drops in a push-over', () => {
    resetSimulation('cruise');
    send({ type: 'ap', button: 'disconnect' });
    send({ type: 'axis', pitch: 1, roll: 0 });
    runSimulation(1.5);
    expect(state().gLoad).toBeGreaterThan(1.3);
    send({ type: 'axis', pitch: -1, roll: 0 });
    runSimulation(2);
    expect(state().gLoad).toBeLessThan(0.7);
    send({ type: 'axis', pitch: 0, roll: 0 });
    runSimulation(10);
    expect(state().gLoad).toBeCloseTo(1, 1);
    expect(state().debrief.maxG).toBeGreaterThan(1.3);
    expect(state().debrief.minG).toBeLessThan(0.7);
  });
});
