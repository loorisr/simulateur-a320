import { useEffect, useRef } from 'react';
import type { SimState } from '../core/bus';

/** Approach callouts: browser speech synthesis, with beeps as fallback. */
export function useCallouts(state: SimState | null, muted: boolean) {
  const lastSeq = useRef(0);
  const ctxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!state || muted) return;
    if (state.callout.seq === lastSeq.current || state.callout.seq === 0) return;
    lastSeq.current = state.callout.seq;
    const text = state.callout.text;
    if (!text) return;

    if ('speechSynthesis' in window) {
      const utterance = new SpeechSynthesisUtterance(
        text === 'RETARD' ? 'RETARD' : text,
      );
      utterance.lang = 'en-US';
      utterance.rate = 1.05;
      utterance.pitch = 1;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
      return;
    }

    if (!ctxRef.current) {
      const Ctor =
        globalThis.AudioContext ??
        (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) ctxRef.current = new Ctor();
    }
    const ctx = ctxRef.current;
    if (!ctx) return;
    void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const t = ctx.currentTime;
    osc.start(t);
    osc.stop(t + 0.12);
  }, [state, muted]);

  useEffect(() => {
    if (muted && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  }, [muted]);
}
