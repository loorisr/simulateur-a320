import { describe, expect, it } from 'vitest';
import { createScenario } from '../src/sim/scenarios';
import { AutothrustController } from '../src/autoflight/autothrust';
import { stepEngines } from '../src/sim/engines';
import { stepFlightModel } from '../src/sim/flightModel';

describe('auto-poussée', () => {
  it('accélère la correction quand la vitesse est basse', () => {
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

  it('utilise THR CLB en montée et THR IDLE en descente', () => {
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

describe('modèle de vol', () => {
  it('accélère au décollage et décolle à la rotation', () => {
    const s = createScenario('takeoff');
    s.throttleLever = 1;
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
