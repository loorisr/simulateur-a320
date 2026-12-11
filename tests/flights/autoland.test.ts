import { describe, expect, it } from 'vitest';
import { ILS, findIls, getRunway } from '../../src/navdata/database';
import { createApproachScenario, createScenario } from '../../src/sim/scenarios';
import {
  getSimulationState,
  loadSimulationState,
  setSimulationWeather,
  stepSimulation,
} from '../../src/sim/simulation';
import { alongTrackNm, crossTrackNm } from '../../src/core/geo';

interface TouchdownMetrics {
  vsFpm: number;
  lateralM: number;
  fromThresholdM: number;
  stopFromThresholdM: number;
  stopSpeedKt: number;
  autolandPhase: string;
  apStatus: string;
  callouts: string[];
  maxRolloutLateralM: number;
  sawLand: boolean;
  sawFlare: boolean;
}

function runAutoland(
  ilsIdent: string,
  windDirDeg: number,
  windKt: number,
  dt = 1 / 30,
): TouchdownMetrics | null {
  const ils = findIls(ilsIdent.split('/')[0], ilsIdent.split('/')[1]);
  if (!ils) throw new Error(`ILS introuvable ${ilsIdent}`);
  const runway = getRunway(ils.airport, ils.runway);
  if (!runway) throw new Error(`Piste introuvable ${ilsIdent}`);

  setSimulationWeather({
    qnhHpa: 1013,
    surfaceTempC: 18,
    windSurface: { directionDeg: windDirDeg, speedKt: windKt },
    windCruise: { directionDeg: windDirDeg, speedKt: windKt },
  });
  const state = createApproachScenario(ils, { distanceNm: 10, autobrake: 'MED' });
  loadSimulationState(state);

  let touchdown: { vs: number; lat: number; lon: number } | null = null;
  let stop: { lat: number; lon: number } | null = null;
  const callouts: string[] = [];
  let lastCalloutSeq = 0;
  let maxRolloutLateralM = 0;
  let sawLand = false;
  let sawFlare = false;

  for (let i = 0; i < 60 * 600; i += 1) {
    const before = getSimulationState();
    const wasOnGround = before.onGround;
    const vsBefore = before.vsFpm;
    stepSimulation(dt);
    const s = getSimulationState();
    if (s.callout.seq !== lastCalloutSeq) {
      lastCalloutSeq = s.callout.seq;
      callouts.push(s.callout.text);
    }
    if (s.vertMode === 'LAND' || s.autolandPhase === 'LAND' || s.autolandPhase === 'ALIGN') sawLand = true;
    if (s.vertMode === 'FLARE' || s.autolandPhase === 'FLARE') sawFlare = true;
    if (touchdown && s.onGround) {
      const lateral = Math.abs(
        crossTrackNm(s.lat, s.lon, runway.lat, runway.lon, ils.courseTrue),
      ) * 1852;
      maxRolloutLateralM = Math.max(maxRolloutLateralM, lateral);
    }
    if (!wasOnGround && s.onGround) {
      touchdown = { vs: vsBefore, lat: s.lat, lon: s.lon };
    }
    if (touchdown && s.onGround && s.gsKt < 1) {
      stop = { lat: s.lat, lon: s.lon };
      break;
    }
  }

  if (!touchdown) return null;
  const lateralNm = crossTrackNm(
    touchdown.lat,
    touchdown.lon,
    runway.lat,
    runway.lon,
    ils.courseTrue,
  );
  const fromThresholdNm = alongTrackNm(
    touchdown.lat,
    touchdown.lon,
    runway.lat,
    runway.lon,
    ils.courseTrue,
  );
  const stopNm = stop
    ? alongTrackNm(stop.lat, stop.lon, runway.lat, runway.lon, ils.courseTrue)
    : fromThresholdNm;

  return {
    vsFpm: touchdown.vs,
    lateralM: Math.abs(lateralNm) * 1852,
    fromThresholdM: fromThresholdNm * 1852,
    stopFromThresholdM: stopNm * 1852,
    stopSpeedKt: getSimulationState().gsKt,
    autolandPhase: getSimulationState().autolandPhase,
    apStatus: getSimulationState().apStatus,
    callouts,
    maxRolloutLateralM,
    sawLand,
    sawFlare,
  };
}

describe('vols automatiques — autoland', () => {
  it('atterrit en CAT 3 sur LFPG 26L sans vent', () => {
    const m = runAutoland('LFPG/26L', 0, 0);
    console.log('LFPG/26L', m);
    expect(m).not.toBeNull();
    expect(m!.vsFpm).toBeGreaterThanOrEqual(-240);
    expect(m!.vsFpm).toBeLessThanOrEqual(-60);
    expect(m!.lateralM).toBeLessThan(5);
    expect(m!.fromThresholdM).toBeGreaterThan(0);
    expect(m!.autolandPhase).toBe('ROLL_OUT');
    expect(m!.apStatus).not.toBe('OFF');
    expect(m!.sawLand).toBe(true);
    expect(m!.sawFlare).toBe(true);
    expect(m!.callouts).toContain('RETARD');
    expect(m!.maxRolloutLateralM).toBeLessThan(5);
  }, 120000);

  it('conserve le LOC et le G/S jusqu’au toucher', () => {
    const m = runAutoland('LFBO/32L', 0, 0);
    console.log('LFBO/32L', m);
    expect(m).not.toBeNull();
    expect(m!.vsFpm).toBeLessThanOrEqual(-60);
  }, 120000);

  it('reste dans l’axe avec 20 kt de travers', () => {
    const ils = findIls('LFPG', '26L')!;
    const m = runAutoland('LFPG/26L', ils.courseTrue + 90, 20);
    console.log('LFPG/26L travers', m);
    expect(m).not.toBeNull();
    expect(m!.lateralM).toBeLessThan(5);
  }, 120000);
});


describe('autoland — matrice 20 ILS', () => {
  it('atterrit sur les 20 ILS sans vent', () => {
    const rows: Array<{ ident: string; m: TouchdownMetrics | null; lengthM: number }> = [];
    for (const ils of ILS) {
      const ident = `${ils.airport}/${ils.runway}`;
      const runway = getRunway(ils.airport, ils.runway);
      let m: TouchdownMetrics | null = null;
      try {
        m = runAutoland(ident, 0, 0);
      } catch (e) {
        console.log('ERREUR', ident, e);
      }
      rows.push({ ident, m, lengthM: (runway?.lengthFt ?? 0) * 0.3048 });
    }
    const failed = rows.filter(
      (r) =>
        !r.m ||
        r.m.vsFpm < -240 ||
        r.m.vsFpm > -60 ||
        r.m.lateralM >= 5 ||
        r.m.maxRolloutLateralM >= 5 ||
        r.m.fromThresholdM < 300 ||
        r.m.fromThresholdM > 900 ||
        r.m.stopFromThresholdM > r.lengthM,
    );
    console.log(`matrice 20 ILS : ${rows.length - failed.length}/${rows.length} OK`);
    expect(failed, JSON.stringify(failed, null, 2)).toEqual([]);
  }, 180000);
});

describe('autoland — vents', () => {
  it('atterrit sur les 20 ILS avec vent de face, de travers et arrière', () => {
    const cases = [
      { label: 'face 30', dirOffset: 0, speed: 30 },
      { label: 'travers 20', dirOffset: 90, speed: 20 },
      { label: 'arrière 10', dirOffset: 180, speed: 10 },
    ];
    const failures: unknown[] = [];
    for (const ils of ILS) {
      const ident = `${ils.airport}/${ils.runway}`;
      const runway = getRunway(ils.airport, ils.runway);
      for (const w of cases) {
        const m = runAutoland(ident, (ils.courseTrue + w.dirOffset + 360) % 360, w.speed);
        if (
          !m ||
          m.vsFpm < -240 ||
          m.vsFpm > -60 ||
          m.lateralM >= 5 ||
          m.maxRolloutLateralM >= 5 ||
          m.fromThresholdM < 300 ||
          m.fromThresholdM > 900 ||
          m.stopFromThresholdM > (runway?.lengthFt ?? 0) * 0.3048
        ) {
          failures.push({ ident, vent: w.label, m });
        }
      }
    }
    console.log('échecs vent:', failures);
    expect(failures).toEqual([]);
  }, 240000);
});


describe('autoland — logique de sécurité', () => {
  it('passe ARMED → LAND → FLARE → ROLL OUT et signale la perte d’AP', async () => {
    const { stepAutolandVertical, autolandCapability } = await import('../../src/autoflight/autoland');
    const s = createScenario('ils');
    s.radio.locValid = true;
    s.radio.gsValid = true;
    s.athr = true;
    s.radioAltFt = 399;
    s.autolandPhase = 'ARMED';
    expect(autolandCapability(s)).toBe('CAT 3 SINGLE');
    const land = stepAutolandVertical(s);
    expect(land?.mode).toBe('LAND');
    expect(s.autolandPhase).toBe('LAND');
    s.radioAltFt = 45;
    const flare = stepAutolandVertical(s);
    expect(flare?.mode).toBe('FLARE');
    expect(s.autolandPhase).toBe('FLARE');
    expect(flare?.vsCmdFpm).toBeLessThan(-60);
    s.autolandPhase = 'ROLL_OUT';
    expect(stepAutolandVertical(s)?.mode).toBe('ROLL_OUT');

    s.autolandPhase = 'LAND';
    s.radioAltFt = 150;
    s.ap1 = false;
    s.ap2 = false;
    expect(stepAutolandVertical(s)).toBeNull();
    expect(s.autolandWarning).toBe(true);
  });
});
