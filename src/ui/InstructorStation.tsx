import { useState } from 'react';
import type { FailureId, FailureTrigger, SimState } from '../core/bus';
import type { SimCommand } from '../worker/protocol';
import { FAILURE_LABELS, debriefCsv } from '../sim/instructor';

type Tab = 'FAIL' | 'LOG' | 'DEBRIEF';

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

export function InstructorStation({ state, send, onClose }: {
  state: SimState;
  send: (cmd: SimCommand) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>('FAIL');
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="efb-panel" onClick={(e) => e.stopPropagation()}>
        <header className="efb-head">
          <div>
            <h2>IOS — INSTRUCTOR STATION</h2>
            <p>Failures, event log and debrief</p>
          </div>
          <button type="button" className="overhead-close" onClick={onClose}>CLOSE (I)</button>
        </header>
        <div className="efb-tabs">
          {(['FAIL', 'LOG', 'DEBRIEF'] as const).map((t) => (
            <button key={t} type="button" className={tab === t ? 'is-on' : ''} onClick={() => setTab(t)}>
              {t === 'FAIL' ? 'FAILURES' : t}
            </button>
          ))}
        </div>
        {tab === 'FAIL' && <FailTab state={state} send={send} />}
        {tab === 'LOG' && <LogTab state={state} />}
        {tab === 'DEBRIEF' && <DebriefTab state={state} />}
      </div>
    </div>
  );
}
