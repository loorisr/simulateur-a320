import { useEffect, useRef } from 'react';
import type { SimState } from '../core/bus';

/** Alarmes synthétisées (aucun son externe). */
export function useAlarms(state: SimState | null, muted: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  const lastApOff = useRef(0);
  const lastAthrOff = useRef(0);
  const lastMasterWarn = useRef(false);
  const lastMasterCaut = useRef(false);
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

    if (state.alerts.apOffAt > 0 && state.alerts.apOffAt !== lastApOff.current) {
      lastApOff.current = state.alerts.apOffAt;
      const t = ctx.currentTime + 0.02;
      // Trois double-bips descendus, style alarme de déconnexion.
      for (let i = 0; i < 3; i += 1) {
        beep(t + i * 0.42, 0.14, 880, 'square', 0.07);
        beep(t + i * 0.42 + 0.17, 0.14, 620, 'square', 0.07);
      }
      beep(t + 1.32, 0.3, 440, 'sawtooth', 0.05);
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
      beep(ctx.currentTime + 0.02, 0.2, 620, 'triangle', 0.05);
    }
    lastMasterWarn.current = w.masterWarning;
    lastMasterCaut.current = w.masterCaution;
  }, [state, muted]);
}
