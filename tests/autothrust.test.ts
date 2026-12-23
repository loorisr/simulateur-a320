import { describe, expect, it } from 'vitest';
import { createScenario } from '../src/sim/scenarios';
import { AutothrustController } from '../src/autoflight/autothrust';
import { stepEngines } from '../src/sim/engines';
import { stepFlightModel } from '../src/sim/flightModel';

describe('autothrust', () => {
  it('increases the correction when speed is low', () => {
    const s = createScenario('cruise');
    s.athr = true;
    s.vertMode = 'ALT';
    s.n1 = 50;
    s.iasKt = 220;
    const athr = new AutothrustController();
    athr.reset(50);
    const first = athr.step(s, 250, false, 1 / 60);
    s.iasKt = 280;
    const second = athr.step(s, 250, false, 1 / 60);
    expect(first.n1Target).toBeGreaterThan(50);
    expect(second.n1Target).toBeLessThan(first.n1Target);
  });

  it('uses THR CLB in climb and THR IDLE in descent', () => {
    const s = createScenario('cruise');
    s.athr = true;
    s.vertMode = 'CLB';
    const athr = new AutothrustController();
    const climb = athr.step(s, 250, false, 0.1);
    expect(climb.mode).toBe('THR_CLB');
    expect(climb.n1Target).toBeGreaterThan(80);
    s.vertMode = 'DES';
    const descent = athr.step(s, 250, false, 0.1);
    expect(descent.mode).toBe('THR_IDLE');
    expect(descent.n1Target).toBeLessThan(35);
  });
});

describe('flight model', () => {
  it('accelerates on takeoff and lifts off at rotation', () => {
    const s = createScenario('takeoff');
    s.throttleLevers = [1, 1];
    s.thrustRating = 'TOGA';
    s.parkingBrake = false;
    s.brake = 0;
    for (let i = 0; i < 60 * 30; i += 1) {
      stepEngines(s, 1 / 60, 100);
      stepFlightModel(s, 1 / 60, { vsFpm: 0, bankDeg: 0, pitchInput: 0, rollInput: 0 });
    }
    expect(s.onGround).toBe(true);
    expect(s.iasKt).toBeGreaterThan(100);
    expect(s.lat).not.toBe(43.618999);

    for (let i = 0; i < 60 * 4; i += 1) {
      stepEngines(s, 1 / 60, 100);
      stepFlightModel(s, 1 / 60, { vsFpm: 1200, bankDeg: 0, pitchInput: 1, rollInput: 0 });
    }
    expect(s.onGround).toBe(false);
    expect(s.altFt).toBeGreaterThan(s.groundElevFt + 20);
    expect(s.vsFpm).toBeGreaterThan(200);
  });
});
