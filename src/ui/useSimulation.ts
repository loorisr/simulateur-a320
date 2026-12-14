import { useCallback, useEffect, useRef, useState } from 'react';
import type { SimState } from '../core/bus';
import type { SimCommand, WorkerMessage } from '../worker/protocol';

export function useSimulation() {
  const [state, setState] = useState<SimState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('../worker/sim.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Worker unavailable');
      return;
    }
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const msg = event.data;
      if (msg?.type !== 'state') return;
      setState((prev) =>
        msg.samplesUnchanged && prev
          ? { ...msg.state, debrief: { ...msg.state.debrief, samples: prev.debrief.samples } }
          : msg.state,
      );
    };
    worker.onerror = (event) => {
      setError(event.message || 'Web Worker error');
    };
    worker.postMessage({ type: 'requestState' } satisfies SimCommand);
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const send = useCallback((cmd: SimCommand) => {
    workerRef.current?.postMessage(cmd);
  }, []);

  useEffect(() => {
    if (import.meta.env.DEV && state) {
      (window as unknown as { __a320?: SimState }).__a320 = state;
    }
  }, [state]);

  return { state, send, error };
}
