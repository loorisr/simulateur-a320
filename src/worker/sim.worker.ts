/// <reference lib="webworker" />

/** Web Worker entry point: timing, snapshots and UI messages. */

import type { SimCommand, WorkerMessage } from './protocol';
import {
  applySimCommand,
  getSimulationState,
  stepSimulation,
} from '../sim/simulation';

const FIXED_DT = 1 / 60;
const SEND_INTERVAL_MS = 33;
const MAX_STEPS_PER_TICK = 20;

let accumulator = 0;
let lastTick = performance.now();
let lastSend = 0;
/** Last debrief sample time sent; NaN forces a full send. */
let lastSampleT = Number.NaN;
const workerScope = self as unknown as DedicatedWorkerGlobalScope;

function postState(): void {
  const state = getSimulationState();
  // The debrief history (up to 2000 samples) changes every 5 s: skip copying it 30 times a second.
  const sampleT = state.debrief.samples.at(-1)?.t ?? -1;
  const msg: WorkerMessage =
    sampleT === lastSampleT
      ? { type: 'state', state: { ...state, debrief: { ...state.debrief, samples: [] } }, samplesUnchanged: true }
      : { type: 'state', state };
  lastSampleT = sampleT;
  workerScope.postMessage(msg);
  lastSend = performance.now();
}

function loop(): void {
  const now = performance.now();
  const elapsed = Math.min(0.25, (now - lastTick) / 1000);
  lastTick = now;
  const state = getSimulationState();

  if (!state.paused) {
    accumulator += elapsed * state.timeScale;
    let steps = 0;
    while (accumulator >= FIXED_DT && steps < MAX_STEPS_PER_TICK) {
      stepSimulation(FIXED_DT);
      accumulator -= FIXED_DT;
      steps += 1;
    }
    if (steps >= MAX_STEPS_PER_TICK) accumulator = 0;
  }

  if (now - lastSend >= (state.paused ? 250 : SEND_INTERVAL_MS)) {
    postState();
  }
}

workerScope.onmessage = (event: MessageEvent<SimCommand>) => {
  const cmd = event.data;
  applySimCommand(cmd);
  lastSampleT = Number.NaN; // reset/load may replace the samples
  if (cmd.type === 'sim' && cmd.action === 'reset') {
    accumulator = 0;
    lastTick = performance.now();
  }
  postState();
};

postState();
setInterval(loop, 10);
