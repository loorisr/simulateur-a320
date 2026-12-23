import { useEffect, useRef } from 'react';
import type { SimState } from '../core/bus';

/** Synthesized alarms (no external audio). */

/** Continuous fire bell until the FIRE P/B is pushed, the MASTER WARN acknowledged or EMER CANC. */
export function shouldFireBell(s: SimState): boolean {
  const f = s.systems.failures;
  const active =
    f.engineFire.some((fire, i) => fire && !f.fireDrill[i].handle) ||
    (f.apuFire && !f.fireDrill[2].handle) ||
    f.cargoSmokeFwd ||
    f.cargoSmokeAft;
  return active && !s.systems.warnings.emerCancActive && !s.systems.warnings.warnAck;
}

export type AlarmSound =
  | 'cavalry'
  | 'athrOff'
  | 'masterWarn'
  | 'masterCaut'
  | 'lawClick'
  | 'evac'
  | 'fire'
  | 'tcasTa'
  | 'raClimb'
  | 'raDescend'
  | 'altAlert';

/** What the alarms last saw, to sound each event once. */
export interface AlarmMemory {
  apOffAt: number;
  athrOffAt: number;
  masterWarn: boolean;
  masterCaut: boolean;
  evac: boolean;
  fire: boolean;
  ta: string | null;
  ra: string | null;
  altDiff: number | null;
  law: string | null;
}

export function newAlarmMemory(): AlarmMemory {
  return {
    apOffAt: 0,
    athrOffAt: 0,
    masterWarn: false,
    masterCaut: false,
    evac: false,
    fire: false,
    ta: null,
    ra: null,
    altDiff: null,
    law: null,
  };
}

/**
 * Events that just started (pure, testable). Always updates the memory, even
 * when nothing can be heard, so a muted event never plays later.
 */
export function alarmEdges(m: AlarmMemory, s: SimState): AlarmSound[] {
  const out: AlarmSound[] = [];
  if (s.alerts.apOffAt > 0 && s.alerts.apOffAt !== m.apOffAt) out.push('cavalry');
  m.apOffAt = s.alerts.apOffAt;
  if (s.alerts.athrOffAt > 0 && s.alerts.athrOffAt !== m.athrOffAt) out.push('athrOff');
  m.athrOffAt = s.alerts.athrOffAt;

  const w = s.systems.warnings;
  if (w.masterWarning && !m.masterWarn) out.push('masterWarn');
  if (w.masterCaution && !m.masterCaut) out.push('masterCaut');
  m.masterWarn = w.masterWarning;
  m.masterCaut = w.masterCaution;

  // Triple click: flight control law degradation.
  const law = s.systems.fctl.law;
  if (m.law && law !== m.law && law !== 'NORMAL') out.push('lawClick');
  m.law = law;

  const evac = s.systems.emergency.evacuationActive;
  if (evac && !m.evac) out.push('evac');
  m.evac = evac;

  // First fire strike at once; the 1 s ticker keeps the bell ringing.
  const fire = shouldFireBell(s);
  if (fire && !m.fire) out.push('fire');
  m.fire = fire;

  if (s.tcasAlert && s.tcasAlert !== m.ta) out.push('tcasTa');
  m.ta = s.tcasAlert;
  if (s.tcasRaCmd && s.tcasRaCmd !== m.ra) out.push(s.tcasRaCmd === 'CLIMB' ? 'raClimb' : 'raDescend');
  m.ra = s.tcasRaCmd;

  // Altitude alert chime: 1000 ft to go toward the FCU altitude.
  if (!s.onGround) {
    const diff = s.fcu.alt - s.baroAltFt;
    const prev = m.altDiff;
    if (
      prev != null &&
      Math.abs(prev) > 1000 &&
      Math.abs(diff) <= 1000 &&
      Math.sign(prev) === Math.sign(diff) &&
      Math.abs(s.vsFpm) > 400
    ) {
      out.push('altAlert');
    }
    m.altDiff = diff;
  } else {
    m.altDiff = null;
  }
  return out;
}

/** One synthesized note: attack, hold, release. */
function tone(ctx: AudioContext, start: number, dur: number, freq: number, type: OscillatorType = 'square', vol = 0.07): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(vol, start + 0.015);
  gain.gain.setValueAtTime(vol, Math.max(start + 0.015, start + dur - 0.03));
  gain.gain.linearRampToValueAtTime(0, start + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

const cavalry = (ctx: AudioContext, t: number) => {
  for (let i = 0; i < 3; i += 1) {
    tone(ctx, t + i * 0.42, 0.14, 880);
    tone(ctx, t + i * 0.42 + 0.17, 0.14, 620);
  }
};

const raTones = (ctx: AudioContext, t: number, climb: boolean) =>
  (climb ? [600, 900, 1200] : [1200, 900, 600]).forEach((f, i) => tone(ctx, t + i * 0.22, 0.18, f));

const chime = (ctx: AudioContext, t: number, vol = 0.06) => {
  tone(ctx, t, 0.25, 880, 'sine', vol);
  tone(ctx, t + 0.3, 0.35, 660, 'sine', vol);
};

function playAlarm(ctx: AudioContext, sound: AlarmSound): void {
  const t = ctx.currentTime + 0.02;
  switch (sound) {
    case 'cavalry':
      cavalry(ctx, t);
      tone(ctx, t + 1.32, 0.3, 440, 'sawtooth', 0.05);
      break;
    case 'athrOff':
      tone(ctx, t, 0.18, 520, 'triangle', 0.06);
      tone(ctx, t + 0.24, 0.18, 520, 'triangle', 0.06);
      break;
    case 'masterWarn':
      tone(ctx, t, 0.16, 880, 'sawtooth', 0.05);
      tone(ctx, t + 0.2, 0.16, 660, 'sawtooth', 0.05);
      tone(ctx, t + 0.4, 0.2, 880, 'sawtooth', 0.05);
      break;
    case 'masterCaut':
      chime(ctx, t, 0.05);
      break;
    case 'lawClick':
      for (let i = 0; i < 3; i += 1) tone(ctx, t + i * 0.12, 0.04, 2400, 'square', 0.06);
      break;
    case 'evac':
      chime(ctx, t);
      chime(ctx, t + 0.8);
      break;
    case 'fire':
      tone(ctx, t, 0.22, 950);
      tone(ctx, t + 0.28, 0.22, 750);
      break;
    case 'tcasTa':
      for (let i = 0; i < 3; i += 1) {
        tone(ctx, t + i * 0.22, 0.12, 1250, 'square', 0.06);
        tone(ctx, t + 0.8 + i * 0.22, 0.12, 1250, 'square', 0.06);
      }
      break;
    case 'raClimb':
    case 'raDescend':
      raTones(ctx, t, sound === 'raClimb');
      break;
    case 'altAlert':
      tone(ctx, t, 0.3, 660, 'triangle', 0.06);
      tone(ctx, t + 0.05, 0.3, 880, 'triangle', 0.06);
      break;
  }
}

export function useAlarms(state: SimState | null, muted: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  const memory = useRef<AlarmMemory>(newAlarmMemory());
  const stateRef = useRef<SimState | null>(null);
  const tick = useRef(0);
  stateRef.current = state;

  useEffect(() => {
    const onGesture = () => {
      if (!ctxRef.current) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctor) ctxRef.current = new Ctor();
      }
      void ctxRef.current?.resume();
    };
    window.addEventListener('pointerdown', onGesture, { once: true });
    window.addEventListener('keydown', onGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, []);

  useEffect(() => {
    if (!state) return;
    const sounds = alarmEdges(memory.current, state);
    const ctx = ctxRef.current;
    if (muted || !ctx) return;
    sounds.forEach((sound) => playAlarm(ctx, sound));
  }, [state, muted]);

  // Ticker for continuous/repeated aurals: stall, PTU, fire bell, master
  // warning chime, AP cavalry while the autoland warning persists, RA reminders.
  useEffect(() => {
    if (muted) return;
    const id = setInterval(() => {
      const s = stateRef.current;
      const ctx = ctxRef.current;
      if (!s || !ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime + 0.02;
      const n = tick.current;
      tick.current = n + 1;
      // Stall cricket (alternate / direct law stall warning).
      if (s.alerts.stall) {
        for (let i = 0; i < 4; i += 1) tone(ctx, t + i * 0.1, 0.05, 4200, 'square', 0.05);
      }
      // PTU "barking dog" while it runs on the ground.
      if (s.systems.hyd.ptuActive && s.onGround && n % 2 === 0) {
        tone(ctx, t, 0.12, 140, 'sawtooth', 0.08);
        tone(ctx, t + 0.18, 0.12, 120, 'sawtooth', 0.08);
      }
      if (shouldFireBell(s)) {
        tone(ctx, t, 0.24, n % 2 === 0 ? 950 : 750);
        return;
      }
      // Continuous repetitive chime while a red warning is not acknowledged.
      if (s.systems.warnings.masterWarning) {
        tone(ctx, t, 0.25, 1000, 'sine', 0.06);
        tone(ctx, t + 0.5, 0.25, 1000, 'sine', 0.06);
      }
      if (s.autolandWarning && n % 4 === 0) cavalry(ctx, t);
      if (s.tcasRaCmd && n % 6 === 0 && !s.onGround) raTones(ctx, t, s.tcasRaCmd === 'CLIMB');
    }, 1000);
    return () => clearInterval(id);
  }, [muted]);
}
