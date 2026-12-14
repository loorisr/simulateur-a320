import { describe, expect, it } from 'vitest';
import {
  applySimCommand,
  getSimulationState,
  resetSimulation,
  runSimulation,
} from '../src/sim/simulation';
import { runwayFriction } from '../src/sim/flightModel';
import { autobrakeBrake } from '../src/autoflight/autoland';
import { landingDistanceM } from '../src/fmgc/performance';
import { alarmEdges, newAlarmMemory, shouldFireBell } from '../src/ui/useAlarms';

describe('runway condition and braking', () => {
  it('scales grip by runway condition', () => {
    expect(runwayFriction('DRY')).toBe(1);
    expect(runwayFriction('WET')).toBeLessThan(1);
    expect(runwayFriction('CONTAMINATED')).toBeLessThan(runwayFriction('WET'));
  });

  it('scales autobrake by friction', () => {
    const dry = autobrakeBrake('MED', 120, 1);
    expect(autobrakeBrake('MED', 120, 0.38)).toBeLessThan(dry);
    expect(autobrakeBrake('OFF', 120, 1)).toBe(0);
  });

  it('sets runway condition and degrades braking on contaminated runways', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'mcdu', action: 'setRunwayCond', cond: 'CONTAMINATED' });
    expect(getSimulationState().runwayCond).toBe('CONTAMINATED');
    expect(getSimulationState().mcduMessage).toContain('CONTAMINATED');
    applySimCommand({ type: 'mcdu', action: 'setRunwayCond', cond: 'DRY' });
    expect(getSimulationState().runwayCond).toBe('DRY');
  });

  it('warns when anti-skid is off', () => {
    resetSimulation('takeoff');
    expect(getSimulationState().systems.hyd.antiSkid).toBe(true);
    applySimCommand({ type: 'system', control: 'antiSkid' });
    const s = getSimulationState();
    expect(s.systems.hyd.antiSkid).toBe(false);
    expect(s.mcduMessage).toContain('ANTI SKID');
  });

  it('stops shorter on dry runways than contaminated ones', () => {
    const setupRoll = () => {
      resetSimulation('takeoff');
      const s = getSimulationState();
      s.iasKt = 120;
      s.tasKt = 120;
      s.spoilers = 0;
      applySimCommand({ type: 'brake', value: 1 });
    };
    setupRoll();
    (getSimulationState() as { runwayCond: 'DRY' }).runwayCond = 'DRY';
    runSimulation(8);
    const dryGs = getSimulationState().gsKt;
    setupRoll();
    applySimCommand({ type: 'mcdu', action: 'setRunwayCond', cond: 'CONTAMINATED' });
    runSimulation(8);
    const contamGs = getSimulationState().gsKt;
    expect(contamGs).toBeGreaterThan(dryGs);
  });
});

describe('nosewheel tiller and differential braking', () => {
  it('turns with the tiller at standstill and fades with speed', () => {
    resetSimulation('takeoff');
    const h0 = getSimulationState().hdgTrueDeg;
    applySimCommand({ type: 'axis', pitch: 0, roll: 0, tiller: 1 });
    expect(getSimulationState().tiller).toBe(1);
    runSimulation(1);
    const slowTurn = getSimulationState().hdgTrueDeg - h0;
    expect(slowTurn).toBeGreaterThan(3);

    resetSimulation('takeoff');
    const s = getSimulationState();
    s.iasKt = 120;
    s.tasKt = 120;
    applySimCommand({ type: 'axis', pitch: 0, roll: 0, tiller: 1 });
    runSimulation(1);
    const fastTurn = getSimulationState().hdgTrueDeg - s.hdgTrueDeg;
    expect(Math.abs(fastTurn)).toBeLessThan(Math.abs(slowTurn));
  });

  it('adds differential yaw when braking with pedal input', () => {
    resetSimulation('takeoff');
    applySimCommand({ type: 'axis', pitch: 0, roll: 1 });
    runSimulation(1);
    const pedalOnly = getSimulationState().hdgTrueDeg;

    resetSimulation('takeoff');
    const h0 = getSimulationState().hdgTrueDeg;
    applySimCommand({ type: 'axis', pitch: 0, roll: 1 });
    applySimCommand({ type: 'brake', value: 1 });
    runSimulation(1);
    const withBrake = getSimulationState().hdgTrueDeg - h0;
    expect(withBrake - (pedalOnly - h0)).toBeGreaterThan(1);
  });
});

describe('managed climb respects altitude constraints', () => {
  it('levels at a SID constraint below the FCU altitude', () => {
    resetSimulation('takeoff');
    const s = getSimulationState();
    s.phase = 'CLIMB';
    s.fcu.alt = 35000;
    s.fcu.altManaged = true;
    s.vertMode = 'CLB';
    s.altFt = 7900;
    s.baroAltFt = 7900;
    const idx = s.flightPlan.activeLeg;
    const leg = s.flightPlan.legs[idx];
    s.lat = leg.lat - 0.005;
    s.lon = leg.lon;
    applySimCommand({ type: 'mcdu', action: 'setConstraint', index: idx, altFt: 8000 });
    runSimulation(20);
    const capped = getSimulationState();
    expect(capped.altFt).toBeLessThan(8150);
  });
});

describe('EFB landing performance', () => {
  it('grows with weight and contamination, shrinks with headwind', () => {
    const base = landingDistanceM(64000, 0, 4, 'DRY');
    expect(landingDistanceM(72000, 0, 4, 'DRY')).toBeGreaterThan(base);
    expect(landingDistanceM(64000, 0, 4, 'WET')).toBeGreaterThan(base);
    expect(landingDistanceM(64000, 0, 4, 'CONTAMINATED')).toBeGreaterThan(
      landingDistanceM(64000, 0, 4, 'WET'),
    );
    expect(landingDistanceM(64000, 15, 4, 'DRY')).toBeLessThan(base);
    expect(landingDistanceM(64000, 0, 0, 'DRY')).toBeGreaterThan(base);
  });
});

describe('continuous aural alerts', () => {
  it('rings the fire bell until EMER CANC', () => {
    resetSimulation('takeoff');
    expect(shouldFireBell(getSimulationState())).toBe(false);
    applySimCommand({ type: 'system', control: 'eng1Fire' });
    expect(shouldFireBell(getSimulationState())).toBe(true);
    applySimCommand({ type: 'system', control: 'emerCanc' });
    expect(shouldFireBell(getSimulationState())).toBe(false);
  });

  it('sounds each alarm event once, even if it was missed while muted', () => {
    resetSimulation('takeoff');
    const memory = newAlarmMemory();
    alarmEdges(memory, getSimulationState());
    applySimCommand({ type: 'system', control: 'eng1Fire' });
    // 30 state messages a second: the first fire strike plays only on the first.
    expect(alarmEdges(memory, getSimulationState())).toContain('fire');
    expect(alarmEdges(memory, getSimulationState())).not.toContain('fire');
    // An event seen while muted (edges computed, nothing played) is not replayed later.
    getSimulationState().alerts.apOffAt = 42;
    expect(alarmEdges(memory, getSimulationState())).toContain('cavalry');
    expect(alarmEdges(memory, getSimulationState())).not.toContain('cavalry');
  });
});
