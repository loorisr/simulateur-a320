/// <reference lib="webworker" />

/** Point d'entrée du Web Worker : cadencement, snapshots et messages UI. */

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
const workerScope = self as unknown as DedicatedWorkerGlobalScope;

function postState(): void {
  const msg: WorkerMessage = { type: 'state', state: getSimulationState() };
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
  if (cmd.type === 'sim' && cmd.action === 'reset') {
    accumulator = 0;
    lastTick = performance.now();
  }
  postState();
};

postState();
setInterval(loop, 10);
