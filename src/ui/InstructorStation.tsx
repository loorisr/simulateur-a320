import { useState } from 'react';
import type { FailureId, FailureTrigger, SimState } from '../core/bus';
import type { SystemControl } from '../systems';
import type { SimCommand } from '../worker/protocol';
import { FAILURE_LABELS, debriefCsv, failureActive } from '../sim/instructor';
import { WEATHER_PRESETS, type Weather } from '../sim/weather';

const TURBULENCE_LEVELS: Array<{ label: string; value: number | null }> = [
  { label: 'AUTO', value: null },
  { label: 'NONE', value: 0 },
  { label: 'LIGHT', value: 0.25 },
  { label: 'MODERATE', value: 0.5 },
  { label: 'SEVERE', value: 0.85 },
];

type Tab = 'FAIL' | 'GND' | 'WX' | 'LOG' | 'DEBRIEF';

const TRIGGERS: Array<{ id: FailureTrigger; label: string; unit: string }> = [
  { id: 'NOW', label: 'NOW', unit: '' },
  { id: 'V1', label: 'AT V1', unit: '' },
  { id: 'ALT', label: 'AT ALT', unit: 'FT' },
  { id: 'IAS', label: 'AT IAS', unit: 'KT' },
  { id: 'TIME', label: 'IN', unit: 'S' },
];

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function fmtTime(t: number): string {
  const m = Math.floor(t / 60);
  return `${m}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
}

function FailTab({ state, send }: { state: SimState; send: (cmd: SimCommand) => void }) {
  const [trigger, setTrigger] = useState<FailureTrigger>('NOW');
  const [value, setValue] = useState(0);
  const unit = TRIGGERS.find((t) => t.id === trigger)?.unit;
  const pending = state.instructor.pending;
  return (
    <div className="efb-section">
      <div className="efb-row">
        {TRIGGERS.map((t) => (
          <button key={t.id} type="button" className={trigger === t.id ? 'is-on' : ''} onClick={() => setTrigger(t.id)}>
            {t.label}
          </button>
        ))}
        {unit && (
          <label className="ios-value">
            <input type="number" value={value} onChange={(e) => setValue(Number(e.target.value))} /> {unit}
          </label>
        )}
      </div>
      <div className="ios-grid">
        {(Object.keys(FAILURE_LABELS) as FailureId[]).map((f) => (
          <button
            key={f}
            type="button"
            className={failureActive(state, f) ? 'is-on' : ''}
            aria-pressed={failureActive(state, f)}
            onClick={() => send({ type: 'instructor', action: 'schedule', failure: f, trigger, value })}
          >
            {FAILURE_LABELS[f]}
          </button>
        ))}
      </div>
      <div className="efb-row">
        <button
          type="button"
          className={state.instructor.forceIcing ? 'is-on' : ''}
          onClick={() => send({ type: 'instructor', action: 'icing' })}
        >
          ICING CONDITIONS
        </button>
        <button type="button" onClick={() => send({ type: 'instructor', action: 'clear' })}>
          CLEAR FAILURES
        </button>
      </div>
      {pending.length > 0 && (
        <div className="efb-grid">
          {pending.map((p) => (
            <button
              key={p.id}
              type="button"
              title="Cancel"
              onClick={() => send({ type: 'instructor', action: 'cancel', id: p.id })}
            >
              ✕ {FAILURE_LABELS[p.failure]} — {p.trigger}
              {p.trigger === 'V1' ? '' : ` ${p.trigger === 'TIME' ? Math.max(0, Math.round(p.value - state.time)) : p.value}`}
            </button>
          ))}
        </div>
      )}
      <p className="efb-note">
        ICE {Math.round(state.iceAccretion * 100)} % · TURB {Math.round(state.turbulence * 100)} % ·
        W/S {state.windshear.active ? `${state.windshear.progressNm.toFixed(1)} NM` : 'OFF'}
      </p>
    </div>
  );
}

const DOORS = [
  ['door1L', 'PAX 1L'],
  ['door1R', 'PAX 1R'],
  ['door2L', 'PAX 2L'],
  ['door2R', 'PAX 2R'],
  ['cargoFwd', 'CARGO FWD'],
  ['cargoAft', 'CARGO AFT'],
] as const;

/** Cabin and ground crew actions, not available from the cockpit. */
function GroundTab({ state, send }: { state: SimState; send: (cmd: SimCommand) => void }) {
  const { doors, emergency, press } = state.systems;
  const doorsAvailable = state.onGround && press.deltaPsi < 0.5;
  return (
    <div className="efb-section">
      <div className="efb-row">
        <button
          type="button"
          className={state.instructor.fastAlign ? 'is-on' : ''}
          aria-pressed={state.instructor.fastAlign}
          onClick={() => send({ type: 'instructor', action: 'fastAlign' })}
        >
          FAST ALIGN {state.instructor.fastAlign ? 'ON' : 'OFF'}
        </button>
        <span className="efb-note">IRS alignment in 30 s instead of 7 min</span>
      </div>
      <div className="ios-grid">
        {DOORS.map(([id, label]) => (
          <button key={id} type="button" className={doors[id] ? 'is-on' : ''} disabled={!doorsAvailable} onClick={() => send({ type: 'system', control: id })}>
            {label} {doors[id] ? 'OPEN' : 'CLOSED'}
          </button>
        ))}
        {(['1L', '1R', '2L', '2R'] as const).map((id, i) => {
          const deployed = emergency.slidesDeployed[i];
          const armed = emergency.slidesArmed[i];
          return (
            <button
              key={id}
              type="button"
              className={armed || deployed ? 'is-on' : ''}
              disabled={!state.onGround || doors[`door${id}`] || deployed}
              onClick={() => send({ type: 'system', control: `slide${id}` as SystemControl })}
            >
              SLIDE {id} {deployed ? 'DEPLOYED' : armed ? 'ARMED' : 'DISARMED'}
            </button>
          );
        })}
      </div>
      <p className="efb-note">Doors: on ground, cabin depressurized only. Opening an armed door deploys its slide.</p>
    </div>
  );
}

function NumberField({ label, unit, value, onChange }: {
  label: string;
  unit: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="ios-value">
      {label} <input type="number" value={value} onChange={(e) => onChange(Number(e.target.value))} /> {unit}
    </label>
  );
}

function WxTab({ state, send }: { state: SimState; send: (cmd: SimCommand) => void }) {
  // Form starts from the weather in force; APPLY sends it live to the simulation.
  const [form, setForm] = useState<Weather>(state.weather);
  const set = (patch: Partial<Weather>) => setForm((f) => ({ ...f, ...patch }));
  const apply = (patch: Partial<Weather>) => send({ type: 'instructor', action: 'weather', weather: patch });
  const current = state.weather;
  return (
    <div className="efb-section">
      <div className="efb-row">
        {Object.keys(WEATHER_PRESETS).map((id) => (
          <button
            key={id}
            type="button"
            className={current.preset === id ? 'is-on' : ''}
            onClick={() => {
              send({ type: 'mcdu', action: 'setWeatherPreset', ident: id });
              setForm(WEATHER_PRESETS[id]);
            }}
          >
            {id}
          </button>
        ))}
      </div>
      <div className="efb-row">
        <NumberField label="SFC WIND" unit="°" value={form.windSurface.directionDeg}
          onChange={(v) => set({ windSurface: { ...form.windSurface, directionDeg: v } })} />
        <NumberField label="/" unit="KT" value={form.windSurface.speedKt}
          onChange={(v) => set({ windSurface: { ...form.windSurface, speedKt: v } })} />
      </div>
      <div className="efb-row">
        <NumberField label="FL350 WIND" unit="°" value={form.windCruise.directionDeg}
          onChange={(v) => set({ windCruise: { ...form.windCruise, directionDeg: v } })} />
        <NumberField label="/" unit="KT" value={form.windCruise.speedKt}
          onChange={(v) => set({ windCruise: { ...form.windCruise, speedKt: v } })} />
      </div>
      <div className="efb-row">
        <NumberField label="QNH" unit="HPA" value={form.qnhHpa} onChange={(v) => set({ qnhHpa: v })} />
        <NumberField label="SFC TEMP" unit="°C" value={form.surfaceTempC} onChange={(v) => set({ surfaceTempC: v })} />
        <button
          type="button"
          onClick={() =>
            apply({ windSurface: form.windSurface, windCruise: form.windCruise, qnhHpa: form.qnhHpa, surfaceTempC: form.surfaceTempC })
          }
        >
          APPLY
        </button>
      </div>
      <div className="efb-row">
        <span>TURBULENCE</span>
        {TURBULENCE_LEVELS.map((t) => (
          <button
            key={t.label}
            type="button"
            className={(current.turbulence ?? null) === t.value ? 'is-on' : ''}
            onClick={() => apply({ turbulence: t.value ?? undefined })}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="efb-row">
        <button type="button" onClick={() => send({ type: 'instructor', action: 'schedule', failure: 'WINDSHEAR', trigger: 'NOW' })}>
          {FAILURE_LABELS.WINDSHEAR}
        </button>
      </div>
      <p className="efb-note">
        IN FORCE {current.windSurface.directionDeg}/{current.windSurface.speedKt} KT · Q{current.qnhHpa} ·{' '}
        {current.surfaceTempC} °C · AT A/C {Math.round(state.windDirDeg)}/{Math.round(state.windKt)} KT · TURB{' '}
        {Math.round(state.turbulence * 100)} %. QNH changes the METAR/ATIS: the crew must reset the altimeter.
      </p>
    </div>
  );
}

function LogTab({ state }: { state: SimState }) {
  const log = [...state.instructor.log].reverse();
  return (
    <div className="efb-section ios-log">
      {log.length === 0 && <p className="efb-note">No event yet.</p>}
      {log.map((e, i) => (
        <div key={i}>
          <span>{fmtTime(e.t)}</span> {e.text}
        </div>
      ))}
    </div>
  );
}

function DebriefTab({ state }: { state: SimState }) {
  const d = state.debrief;
  const tdVs = d.touchdownVsFpm;
  return (
    <div className="efb-section">
      <div className="efb-grid">
        <span>TOUCHDOWN V/S</span>
        <b className={tdVs != null && tdVs < -360 ? 'warn' : ''}>{tdVs != null ? `${tdVs} FPM` : '----'}</b>
        <span>TOUCHDOWN G</span>
        <b>{d.touchdownG ?? '----'}</b>
        <span>G MIN / MAX</span>
        <b>{d.minG.toFixed(2)} / {d.maxG.toFixed(2)}</b>
        <span>MAX BANK</span>
        <b className={d.maxBankDeg > 33 ? 'warn' : ''}>{Math.round(d.maxBankDeg)}°</b>
        <span>MAX VMO EXCEEDANCE</span>
        <b className={d.maxOverspeedKt > 0 ? 'warn' : ''}>{d.maxOverspeedKt > 0 ? `+${Math.round(d.maxOverspeedKt)} KT` : 'NONE'}</b>
        <span>SAMPLES</span>
        <b>{d.samples.length} (5 S)</b>
      </div>
      <div className="efb-row">
        <button type="button" onClick={() => download('flight-log.csv', debriefCsv(state))}>EXPORT CSV</button>
      </div>
    </div>
  );
}

export function InstructorStation({ state, send, onClose, tutorOn, onTutorToggle }: {
  state: SimState;
  send: (cmd: SimCommand) => void;
  onClose: () => void;
  tutorOn: boolean;
  onTutorToggle: () => void;
}) {
  const [tab, setTab] = useState<Tab>('FAIL');
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="efb-panel" onClick={(e) => e.stopPropagation()}>
        <header className="efb-head">
          <div>
            <h2>IOS — INSTRUCTOR STATION</h2>
            <p>Failures, doors and slides, live weather, event log and debrief</p>
          </div>
          <button
            type="button"
            className={tutorOn ? 'is-on' : ''}
            onClick={onTutorToggle}
            title="Shows the next step and deviations on the glareshield"
          >
            MONITOR {tutorOn ? 'ON' : 'OFF'}
          </button>
          <button type="button" className="overhead-close" onClick={onClose}>CLOSE (I)</button>
        </header>
        <div className="efb-tabs">
          {(['FAIL', 'GND', 'WX', 'LOG', 'DEBRIEF'] as const).map((t) => (
            <button key={t} type="button" className={tab === t ? 'is-on' : ''} onClick={() => setTab(t)}>
              {t === 'FAIL' ? 'FAILURES' : t === 'GND' ? 'GROUND' : t === 'WX' ? 'WEATHER' : t}
            </button>
          ))}
        </div>
        {tab === 'FAIL' && <FailTab state={state} send={send} />}
        {tab === 'GND' && <GroundTab state={state} send={send} />}
        {/* Remount on any weather change (preset, MCDU) so APPLY never sends stale values. */}
        {tab === 'WX' && <WxTab key={JSON.stringify(state.weather)} state={state} send={send} />}
        {tab === 'LOG' && <LogTab state={state} />}
        {tab === 'DEBRIEF' && <DebriefTab state={state} />}
      </div>
    </div>
  );
}
