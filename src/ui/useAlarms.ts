import { useEffect, useRef } from 'react';
import type { SimState } from '../core/bus';

/** Synthesized alarms (no external audio). */

/** Continuous fire bell while a fire/smoke is active and not EMER CANC. */
export function shouldFireBell(s: SimState): boolean {
  const f = s.systems.failures;
  const active =
    f.engineFire.some(Boolean) || f.apuFire || f.cargoSmokeFwd || f.cargoSmokeAft;
  return active && !s.systems.warnings.emerCancActive;
}

export function useAlarms(state: SimState | null, muted: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  const lastApOff = useRef(0);
  const lastAthrOff = useRef(0);
  const lastMasterWarn = useRef(false);
  const lastMasterCaut = useRef(false);
  const lastEvac = useRef(false);
  const lastTa = useRef<string | null>(null);
  const lastRa = useRef<string | null>(null);
  const lastAltDiff = useRef<number | null>(null);
  const lastLaw = useRef<string | null>(null);
  const stateRef = useRef<SimState | null>(null);
  const tick = useRef(0);
  stateRef.current = state;
  const armed = useRef(false);

  useEffect(() => {
    const ensureContext = () => {
      if (!ctxRef.current) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctor) ctxRef.current = new Ctor();
      }
      void ctxRef.current?.resume();
    };
    const onGesture = () => {
      armed.current = true;
      ensureContext();
    };
    window.addEventListener('pointerdown', onGesture, { once: true });
    window.addEventListener('keydown', onGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, []);

  useEffect(() => {
    if (!state || muted) return;
    const ctx = ctxRef.current;
    if (!ctx) return;

    const beep = (start: number, duration: number, freq: number, type: OscillatorType = 'square', volume = 0.08) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.015);
      gain.gain.setValueAtTime(volume, start + duration - 0.03);
      gain.gain.linearRampToValueAtTime(0, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    };

    const cavalry = (t: number) => {
      for (let i = 0; i < 3; i += 1) {
        beep(t + i * 0.42, 0.14, 880, 'square', 0.07);
        beep(t + i * 0.42 + 0.17, 0.14, 620, 'square', 0.07);
      }
      beep(t + 1.32, 0.3, 440, 'sawtooth', 0.05);
    };

    const chime = (t: number, volume = 0.06) => {
      beep(t, 0.25, 880, 'sine', volume);
      beep(t + 0.3, 0.35, 660, 'sine', volume);
    };

    const fireStrike = (t: number) => {
      beep(t, 0.22, 950, 'square', 0.07);
      beep(t + 0.28, 0.22, 750, 'square', 0.07);
    };

    if (state.alerts.apOffAt > 0 && state.alerts.apOffAt !== lastApOff.current) {
      lastApOff.current = state.alerts.apOffAt;
      cavalry(ctx.currentTime + 0.02);
    }

    if (state.alerts.athrOffAt > 0 && state.alerts.athrOffAt !== lastAthrOff.current) {
      lastAthrOff.current = state.alerts.athrOffAt;
      const t = ctx.currentTime + 0.02;
      beep(t, 0.18, 520, 'triangle', 0.06);
      beep(t + 0.24, 0.18, 520, 'triangle', 0.06);
    }

    const w = state.systems.warnings;
    if (w.masterWarning && !lastMasterWarn.current) {
      const t = ctx.currentTime + 0.02;
      beep(t, 0.16, 880, 'sawtooth', 0.05);
      beep(t + 0.2, 0.16, 660, 'sawtooth', 0.05);
      beep(t + 0.4, 0.2, 880, 'sawtooth', 0.05);
    }
    if (w.masterCaution && !lastMasterCaut.current) {
      chime(ctx.currentTime + 0.02, 0.05);
    }
    // Triple click: flight control law degradation.
    const law = state.systems.fctl.law;
    if (lastLaw.current && law !== lastLaw.current && law !== 'NORMAL') {
      const t = ctx.currentTime + 0.02;
      for (let i = 0; i < 3; i += 1) beep(t + i * 0.12, 0.04, 2400, 'square', 0.06);
    }
    lastLaw.current = law;
    lastMasterWarn.current = w.masterWarning;
    lastMasterCaut.current = w.masterCaution;

    // Cabin chime on evacuation command.
    if (state.systems.emergency.evacuationActive && !lastEvac.current) {
      const t = ctx.currentTime + 0.02;
      chime(t);
      chime(t + 0.8);
    }
    lastEvac.current = state.systems.emergency.evacuationActive;

    // First fire strike immediately; the ticker below keeps it ringing.
    if (shouldFireBell(state)) fireStrike(ctx.currentTime + 0.02);

    // TCAS aural: "TRAFFIC TRAFFIC" then RA orders (tone substitutes).
    if (state.tcasAlert && state.tcasAlert !== lastTa.current) {
      const t = ctx.currentTime + 0.02;
      for (let i = 0; i < 3; i += 1) {
        beep(t + i * 0.22, 0.12, 1250, 'square', 0.06);
        beep(t + 0.8 + i * 0.22, 0.12, 1250, 'square', 0.06);
      }
    }
    lastTa.current = state.tcasAlert;
    const ra = state.tcasRaCmd;
    if (ra && ra !== lastRa.current) {
      const t = ctx.currentTime + 0.02;
      const seq = ra === 'CLIMB' ? [600, 900, 1200] : [1200, 900, 600];
      seq.forEach((f, i) => beep(t + i * 0.22, 0.18, f, 'square', 0.07));
    }
    lastRa.current = ra;

    // Altitude capture chime (1000 ft to go toward the FCU altitude).
    if (!state.onGround) {
      const diff = state.fcu.alt - state.baroAltFt;
      const prev = lastAltDiff.current;
      if (
        prev != null &&
        Math.abs(prev) > 1000 &&
        Math.abs(diff) <= 1000 &&
        Math.sign(prev) === Math.sign(diff) &&
        Math.abs(state.vsFpm) > 400
      ) {
        const t = ctx.currentTime + 0.02;
        beep(t, 0.3, 660, 'triangle', 0.06);
        beep(t + 0.05, 0.3, 880, 'triangle', 0.06);
      }
      lastAltDiff.current = diff;
    } else {
      lastAltDiff.current = null;
    }
  }, [state, muted]);

  // Ticker for continuous/repeated aurals: fire bell, AP cavalry while the
  // autoland warning persists, RA order reminders.
  useEffect(() => {
    if (muted) return;
    const id = setInterval(() => {
      const s = stateRef.current;
      const ctx = ctxRef.current;
      if (!s || !ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime + 0.02;
      const n = tick.current;
      tick.current = n + 1;
      const tone = (start: number, dur: number, freq: number, type: OscillatorType, vol: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(vol, start + 0.01);
        gain.gain.linearRampToValueAtTime(0, start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      };
      // Stall cricket (alternate / direct law stall warning).
      if (s.alerts.stall) {
        for (let i = 0; i < 4; i += 1) tone(t + i * 0.1, 0.05, 4200, 'square', 0.05);
      }
      // PTU "barking dog" while it runs on the ground.
      if (s.systems.hyd.ptuActive && s.onGround && n % 2 === 0) {
        tone(t, 0.12, 140, 'sawtooth', 0.08);
        tone(t + 0.18, 0.12, 120, 'sawtooth', 0.08);
      }
      if (shouldFireBell(s)) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.value = n % 2 === 0 ? 950 : 750;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.07, t + 0.015);
        gain.gain.linearRampToValueAtTime(0, t + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.26);
        return;
      }
      // Continuous repetitive chime while a red warning is not acknowledged.
      if (s.systems.warnings.masterWarning) {
        tone(t, 0.25, 1000, 'sine', 0.06);
        tone(t + 0.5, 0.25, 1000, 'sine', 0.06);
      }
      if (s.autolandWarning && n % 4 === 0) {
        for (let i = 0; i < 3; i += 1) {
          const mk = (start: number, freq: number) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'square';
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0, start);
            gain.gain.linearRampToValueAtTime(0.07, start + 0.015);
            gain.gain.linearRampToValueAtTime(0, start + 0.14);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + 0.16);
          };
          mk(t + i * 0.42, 880);
          mk(t + i * 0.42 + 0.17, 620);
        }
      }
      if (s.tcasRaCmd && n % 6 === 0 && !s.onGround) {
        const seq = s.tcasRaCmd === 'CLIMB' ? [600, 900, 1200] : [1200, 900, 600];
        seq.forEach((f, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'square';
          osc.frequency.value = f;
          gain.gain.setValueAtTime(0, t + i * 0.22);
          gain.gain.linearRampToValueAtTime(0.07, t + i * 0.22 + 0.015);
          gain.gain.linearRampToValueAtTime(0, t + i * 0.22 + 0.18);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t + i * 0.22);
          osc.stop(t + i * 0.22 + 0.2);
        });
      }
    }, 1000);
    return () => clearInterval(id);
  }, [muted]);
}
