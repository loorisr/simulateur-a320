import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  stepSimulation,
} from '../../src/sim/simulation';
import { alongTrackNm, crossTrackNm } from '../../src/core/geo';
import { findIls, getRunway } from '../../src/navdata/database';
import { CHECKLIST_GROUPS, checklistItemDone } from '../../src/ui/checklist';

const DT = 1 / 30;

function state() {
  return getSimulationState();
}

function run(seconds: number): void {
  const steps = Math.ceil(seconds / DT);
  for (let i = 0; i < steps; i += 1) stepSimulation(DT);
}

function until(predicate: () => boolean, maxSeconds: number): boolean {
  const steps = Math.ceil(maxSeconds / DT);
  for (let i = 0; i < steps; i += 1) {
    stepSimulation(DT);
    if (predicate()) return true;
  }
  return false;
}

function sys(control: Parameters<typeof applySimCommand>[0]): void {
  applySimCommand(control);
}

describe('full flight LFBO → LFPG', () => {
  it('runs through cold aircraft, engines, flight, autoland, taxi and engine shutdown', () => {
    resetSimulation('full');
    expect(state().systems.electrical.acBusPowered).toBe(false);

    // Power-up, ADIRS, APU.
    sys({ type: 'instructor', action: 'fastAlign' });
    sys({ type: 'system', control: 'bat1' });
    sys({ type: 'system', control: 'bat2' });
    sys({ type: 'system', control: 'extPwr' });
    sys({ type: 'system', control: 'adirs1' });
    sys({ type: 'system', control: 'adirs2' });
    sys({ type: 'system', control: 'adirs3' });
    sys({ type: 'system', control: 'apuMaster' });
    sys({ type: 'system', control: 'apuStart' });
    run(51);
    expect(state().systems.apu.available).toBe(true);
    sys({ type: 'system', control: 'apuBleed' });
    sys({ type: 'system', control: 'xBleed' });
    sys({ type: 'system', control: 'apuGen' });
    sys({ type: 'system', control: 'fuelLeft' });
    sys({ type: 'system', control: 'fuelRight' });
    sys({ type: 'system', control: 'hydGreen' });
    sys({ type: 'system', control: 'hydBlue' });
    sys({ type: 'system', control: 'hydYellow' });
    sys({ type: 'system', control: 'engMode' });
    sys({ type: 'system', control: 'engMaster1' });
    sys({ type: 'system', control: 'engMaster2' });
    run(55);
    expect(state().engines[0].running).toBe(true);
    expect(state().engines[1].running).toBe(true);
    expect(state().systems.adirs.every((u) => u.aligned)).toBe(true);

    // Assisted manual takeoff.
    sys({ type: 'ap', button: 'toga' });
    expect(until(() => state().iasKt > 155, 60)).toBe(true);
    sys({ type: 'axis', pitch: 1, roll: 0 });
    run(1.0);
    sys({ type: 'axis', pitch: 0, roll: 0 });
    expect(until(() => !state().onGround, 20)).toBe(true);
    run(3);
    expect(state().altFt).toBeGreaterThan(state().groundElevFt + 50);

    // AP, NAV, managed climb, configuration.
    sys({ type: 'ap', button: 'ap1' });
    sys({ type: 'ap', button: 'athr' });
    sys({ type: 'fcu', control: 'hdg', action: 'push' });
    sys({ type: 'fcu', control: 'alt', action: 'push' });
    sys({ type: 'config', action: 'gear' });
    sys({ type: 'config', action: 'flapsUp' });
    sys({ type: 'config', action: 'flapsUp' });
    expect(until(() => state().phase === 'CRUISE', 2400)).toBe(true);
    expect(state().altFt).toBeGreaterThan(33000);
    expect(state().latMode).toBe('NAV');
    console.log(
      'CRUISE',
      Math.round(state().time),
      Math.round(state().altFt),
      Math.round(state().iasKt),
      state().nextWpIdent,
    );

    // Descent to 3,500 ft (final approach altitude at 10 NM).
    let guard = 0;
    while (state().fcu.alt > 3500 && guard < 200) {
      applySimCommand({ type: 'fcu', control: 'alt', action: 'down' });
      guard += 1;
    }
    sys({ type: 'fcu', control: 'alt', action: 'push' });
    expect(until(() => state().distToDestNm < 42, 3200)).toBe(true);

    // APPR armed before the axis, then approach configuration.
    sys({ type: 'ap', button: 'appr' });
    sys({ type: 'fcu', control: 'spd', action: 'pull' });
    let speedGuard = 0;
    while (state().fcu.spd > 180 && speedGuard < 100) {
      applySimCommand({ type: 'fcu', control: 'spd', action: 'down' });
      speedGuard += 1;
    }
    expect(until(() => state().iasKt < 210, 240)).toBe(true);
    sys({ type: 'config', action: 'flapsDown' });
    sys({ type: 'config', action: 'flapsDown' });
    sys({ type: 'config', action: 'flapsDown' });
    sys({ type: 'config', action: 'gear' });
    sys({ type: 'fcu', control: 'spd', action: 'push' });
    sys({ type: 'config', action: 'autobrake', autobrake: 'MED' });

    expect(until(() => state().latMode === 'LOC', 900)).toBe(true);
    expect(
      until(() => state().vertMode === 'GS' || state().autolandPhase === 'LAND', 900),
    ).toBe(true);
    console.log(
      'AXIS',
      Math.round(state().distToDestNm),
      Math.round(state().altFt),
      Math.round(state().iasKt),
      state().radio.locDots,
      state().radio.gsDots,
      state().autolandPhase,
    );

    let touchdownVs = 0;
    let touchdownLat = 0;
    let touchdownDist = 0;
    let touchdownTime = 0;
    let prevVs = state().vsFpm;
    let landed = false;
    let reversersOut = false;
    for (let i = 0; i < Math.ceil(900 / DT); i += 1) {
      prevVs = state().vsFpm;
      stepSimulation(DT);
      const s = state();
      if (s.onGround) {
        if (!landed) {
          landed = true;
          touchdownTime = s.time;
          touchdownVs = prevVs;
          const ils0 = findIls('LFPG', '26L')!;
          const runway0 = getRunway('LFPG', '26L')!;
          touchdownLat =
            Math.abs(
              crossTrackNm(s.lat, s.lon, runway0.lat, runway0.lon, ils0.courseTrue),
            ) * 1852;
          touchdownDist =
            alongTrackNm(s.lat, s.lon, runway0.lat, runway0.lon, ils0.courseTrue) *
            1852;
          sys({ type: 'config', action: 'reversers' });
          reversersOut = state().reverserDeployed;
        }
        if (reversersOut && s.gsKt < 40) {
          sys({ type: 'config', action: 'reversers' });
          reversersOut = false;
        }
        if (s.gsKt < 2) break;
      }
    }
    expect(landed).toBe(true);
    expect(state().reverserDeployed).toBe(false);
    expect(touchdownVs).toBeLessThan(-40);
    expect(touchdownLat).toBeLessThan(15);
    const ilsRwy = findIls('LFPG', '26L')!;
    const runway = getRunway('LFPG', '26L')!;
    const stopDist =
      alongTrackNm(state().lat, state().lon, runway.lat, runway.lon, ilsRwy.courseTrue) *
      1852;
    expect(stopDist).toBeGreaterThan(touchdownDist);
    expect(stopDist).toBeLessThan(runway.lengthFt * 0.3048);
    console.log(
      'TOUCHDOWN',
      Math.round(touchdownTime),
      Math.round(touchdownVs),
      Math.round(touchdownLat),
      Math.round(touchdownDist),
      'RUNWAY STOP',
      Math.round(stopDist),
      'm',
      state().autolandPhase,
      state().apStatus,
    );

    // Taxi to a stop, then engine/APU shutdown.
    expect(until(() => state().gsKt < 2, 120)).toBe(true);
    sys({ type: 'config', action: 'parkingBrake' });
    sys({ type: 'ap', button: 'disconnect' });
    sys({ type: 'system', control: 'engMaster1' });
    sys({ type: 'system', control: 'engMaster2' });
    sys({ type: 'system', control: 'fuelLeft' });
    sys({ type: 'system', control: 'fuelRight' });

    // Engines and APU take time to stop: wait for spool-down.
    expect(
      until(() => state().engines.every((e) => !e.running && !e.masterOn), 180),
    ).toBe(true);
    sys({ type: 'system', control: 'apuMaster' });
    // EXT PWR switches off automatically in flight: only toggle it if it is ON.
    if (state().systems.electrical.extPwr) {
      sys({ type: 'system', control: 'extPwr' });
    }
    if (state().systems.electrical.bat1) sys({ type: 'system', control: 'bat1' });
    if (state().systems.electrical.bat2) sys({ type: 'system', control: 'bat2' });
    expect(
      until(
        () =>
          !state().systems.electrical.acBusPowered &&
          !state().systems.electrical.dcBusPowered,
        180,
      ),
    ).toBe(true);

    const end = state();
    expect(end.onGround).toBe(true);
    expect(end.phase).toBe('DONE');
    expect(end.engines.every((e) => !e.running && !e.masterOn)).toBe(true);
    expect(end.systems.apu.masterOn).toBe(false);
    expect(end.systems.electrical.acBusPowered).toBe(false);
    expect(end.systems.electrical.dcBusPowered).toBe(false);
    expect(end.parkingBrake).toBe(true);
    expect(end.reverserDeployed).toBe(false);
    expect(end.fuelUsedKg).toBeGreaterThan(2000);
    expect(end.fuelKg).toBeGreaterThan(0);

    // The shutdown checklist must be satisfied by the final simulated state.
    const shutdown = CHECKLIST_GROUPS.find((g) => g.title.startsWith('STOP'))!;
    for (const item of shutdown.items) {
      if (!item.manual) {
        expect(checklistItemDone(item, end, {}), item.label).toBe(true);
      }
    }
    console.log(
      'SHUTDOWN',
      Math.round(end.time),
      Math.round(end.fuelUsedKg),
      Math.round(end.fuelKg),
      end.phase,
    );
  }, 240000);
});
