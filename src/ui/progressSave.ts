import type { SimState } from '../core/bus';
import type { Weather } from '../sim/weather';

export interface ProgressSnapshot {
  version: 1;
  savedAt: number;
  scenarioId: string;
  phase: string;
  state: SimState;
  weather: Weather;
}

function deepCopy<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Builds a portable snapshot of the current progress (pure, testable). */
export function createSnapshot(state: SimState, weather?: Weather): ProgressSnapshot {
  return {
    version: 1,
    savedAt: Date.now(),
    scenarioId: state.scenarioId,
    phase: state.phase,
    state: deepCopy(state),
    weather: weather
      ? deepCopy(weather)
      : {
          qnhHpa: state.qnhHpa,
          surfaceTempC: state.oatC,
          windSurface: { directionDeg: state.windDirDeg, speedKt: state.windKt },
          windCruise: { directionDeg: state.windDirDeg, speedKt: state.windKt },
        },
  };
}

/** Serializes a snapshot to a JSON file payload. */
export function serializeSnapshot(snapshot: ProgressSnapshot): string {
  return JSON.stringify(snapshot);
}

/** Validates and parses a snapshot from file text. Throws on invalid files. */
export function parseSnapshot(text: string): ProgressSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Not a valid JSON file');
  }
  const snapshot = parsed as Partial<ProgressSnapshot>;
  if (!snapshot || snapshot.version !== 1 || !snapshot.state || !snapshot.weather) {
    throw new Error('Not an A320 progress file (version 1 expected)');
  }
  if (typeof snapshot.state !== 'object' || typeof snapshot.scenarioId !== 'string') {
    throw new Error('Corrupted progress file');
  }
  return snapshot as ProgressSnapshot;
}

/** Reads a user-picked file into a validated snapshot. */
export function readSnapshotFile(file: File): Promise<ProgressSnapshot> {
  return file.text().then((text) => parseSnapshot(text));
}

/** Suggests a file name like `a320-progress-takeoff-20261212-180500.json`. */
export function snapshotFileName(snapshot: ProgressSnapshot): string {
  const stamp = new Date(snapshot.savedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}`;
  const time = `${pad(stamp.getHours())}${pad(stamp.getMinutes())}${pad(stamp.getSeconds())}`;
  const scenario = snapshot.scenarioId.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'flight';
  return `a320-progress-${scenario}-${date}-${time}.json`;
}

/** Triggers a download of the snapshot as a JSON file (browser only). */
export function downloadSnapshot(snapshot: ProgressSnapshot): string {
  const blob = new Blob([serializeSnapshot(snapshot)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const fileName = snapshotFileName(snapshot);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return fileName;
}

export function describeProgress(snapshot: ProgressSnapshot): string {
  const date = new Date(snapshot.savedAt).toLocaleString();
  return `${snapshot.scenarioId} · ${snapshot.phase} · ${date}`;
}
