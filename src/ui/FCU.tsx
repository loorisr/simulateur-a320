import { memo } from 'react';
import type { SimState } from '../core/bus';
import type { SimCommand } from '../worker/protocol';
import type { NdMode } from './ND';

interface FCUProps {
  state: SimState;
  send: (cmd: SimCommand) => void;
  ndMode: NdMode;
  setNdMode: (m: NdMode) => void;
  ndRange: number;
  setNdRange: (n: number) => void;
  lsVisible: boolean;
  setLsVisible: (v: boolean) => void;
}

interface WindowProps {
  label: string;
  value: string;
  sub?: string;
  managed: boolean;
  color?: string;
  onPush: () => void;
  onPull: () => void;
  onUp: () => void;
  onDown: () => void;
  onWheel?: (dir: number) => void;
  modeToggle?: { text: string; active: boolean; onClick: () => void };
}

function FcuWindow({
  label,
  value,
  sub,
  managed,
  color = '#ffb020',
  onPush,
  onPull,
  onUp,
  onDown,
  onWheel,
  modeToggle,
}: WindowProps) {
  return (
    <div className="fcu-window">
      <div className="fcu-window-head">
        <span>{label}</span>
        {modeToggle && (
          <button
            type="button"
            className={`fcu-mini-toggle ${modeToggle.active ? 'is-on' : ''}`}
            onClick={modeToggle.onClick}
            title="Changer d’unité"
          >
            {modeToggle.text}
          </button>
        )}
      </div>
      <div className="fcu-display" onClick={onPush} onContextMenu={(e) => { e.preventDefault(); onPull(); }} onWheel={(e) => { e.preventDefault(); onWheel?.(e.deltaY > 0 ? -1 : 1); }} title="Clic : pousser (managé) · clic droit : tirer (sélecté) · molette : régler">
        <button type="button" className="fcu-step" onClick={(e) => { e.stopPropagation(); onDown(); }} aria-label={`Diminuer ${label}`}>
          −
        </button>
        <div className="fcu-value-wrap">
          <span className={`fcu-value ${managed ? 'is-managed' : ''}`} style={{ color: managed ? '#ffffff' : color }}>
            {managed ? '---' : value}
          </span>
          {sub && <span className="fcu-sub">{sub}</span>}
        </div>
        <button type="button" className="fcu-step" onClick={(e) => { e.stopPropagation(); onUp(); }} aria-label={`Augmenter ${label}`}>
          +
        </button>
      </div>
      <div className="fcu-window-foot">
        <button type="button" onClick={onPush}>PUSH</button>
        <button type="button" onClick={onPull}>PULL</button>
      </div>
    </div>
  );
}

function FcuComponent({
  state,
  send,
  ndMode,
  setNdMode,
  ndRange,
  setNdRange,
  lsVisible,
  setLsVisible,
}: FCUProps) {
  const fcu = state.fcu;
  const spdTarget = fcu.spdIsMach
    ? `M ${state.targetMach.toFixed(2)}`
    : `${state.targetSpeedKt} KT`;
  const spdValue = fcu.spdIsMach ? `M ${fcu.spd.toFixed(2)}` : String(Math.round(fcu.spd));
  const altValue = String(Math.round(fcu.alt));
  const vsValue = fcu.vsIsFpa
    ? `${fcu.vs > 0 ? '+' : ''}${fcu.vs.toFixed(1)}°`
    : `${fcu.vs > 0 ? '+' : ''}${Math.round(fcu.vs)}`;
  const locLit = state.latMode === 'LOC' || state.latArmed === 'LOC';
  const apprLit = state.vertMode === 'GS' || state.vertArmed === 'GS';
  const ranges = [10, 20, 40, 80, 160, 320];

  const cycleRange = (dir = 1) => {
    const idx = ranges.indexOf(ndRange);
    const next = ranges[(idx + dir + ranges.length) % ranges.length];
    setNdRange(next);
  };

  return (
    <section className="fcu">
      <div className="panel-title">
        <span>FCU</span>
        <span className="panel-sub">FLIGHT CONTROL UNIT</span>
      </div>
      <div className="fcu-windows">
        <FcuWindow
          label={fcu.spdIsMach ? 'MACH' : 'SPD'}
          value={spdValue}
          sub={fcu.spdManaged ? spdTarget : undefined}
          managed={fcu.spdManaged}
          color="#46d8ff"
          onPush={() => send({ type: 'fcu', control: 'spd', action: 'push' })}
          onPull={() => send({ type: 'fcu', control: 'spd', action: 'pull' })}
          onUp={() => send({ type: 'fcu', control: 'spd', action: 'up' })}
          onDown={() => send({ type: 'fcu', control: 'spd', action: 'down' })}
          onWheel={(dir) => send({ type: 'fcu', control: 'spd', action: dir > 0 ? 'up' : 'down' })}
          modeToggle={{
            text: fcu.spdIsMach ? 'MACH' : 'SPD',
            active: fcu.spdIsMach,
            onClick: () => send({ type: 'toggle', what: 'spdMach' }),
          }}
        />
        <FcuWindow
          label={fcu.hdgIsTrk ? 'TRK' : 'HDG'}
          value={String(Math.round(fcu.hdg)).padStart(3, '0')}
          sub={fcu.hdgManaged ? 'NAV' : undefined}
          managed={fcu.hdgManaged}
          color="#46d8ff"
          onPush={() => send({ type: 'fcu', control: 'hdg', action: 'push' })}
          onPull={() => send({ type: 'fcu', control: 'hdg', action: 'pull' })}
          onUp={() => send({ type: 'fcu', control: 'hdg', action: 'up' })}
          onDown={() => send({ type: 'fcu', control: 'hdg', action: 'down' })}
          onWheel={(dir) => send({ type: 'fcu', control: 'hdg', action: dir > 0 ? 'up' : 'down' })}
          modeToggle={{
            text: fcu.hdgIsTrk ? 'TRK' : 'HDG',
            active: fcu.hdgIsTrk,
            onClick: () => send({ type: 'toggle', what: 'hdgTrk' }),
          }}
        />
        <FcuWindow
          label="ALT"
          value={altValue}
          sub={fcu.altManaged ? 'MANAGED' : 'SEL'}
          managed={false}
          color="#46d8ff"
          onPush={() => send({ type: 'fcu', control: 'alt', action: 'push' })}
          onPull={() => send({ type: 'fcu', control: 'alt', action: 'pull' })}
          onUp={() => send({ type: 'fcu', control: 'alt', action: 'up' })}
          onDown={() => send({ type: 'fcu', control: 'alt', action: 'down' })}
          onWheel={(dir) => send({ type: 'fcu', control: 'alt', action: dir > 0 ? 'up' : 'down' })}
        />
        <FcuWindow
          label={fcu.vsIsFpa ? 'FPA' : 'V/S'}
          value={vsValue}
          sub={fcu.vsManaged ? 'MANAGED' : 'FPM'}
          managed={fcu.vsManaged}
          color="#46d8ff"
          onPush={() => send({ type: 'fcu', control: 'vs', action: 'push' })}
          onPull={() => send({ type: 'fcu', control: 'vs', action: 'pull' })}
          onUp={() => send({ type: 'fcu', control: 'vs', action: 'up' })}
          onDown={() => send({ type: 'fcu', control: 'vs', action: 'down' })}
          onWheel={(dir) => send({ type: 'fcu', control: 'vs', action: dir > 0 ? 'up' : 'down' })}
          modeToggle={{
            text: fcu.vsIsFpa ? 'FPA' : 'V/S',
            active: fcu.vsIsFpa,
            onClick: () => send({ type: 'toggle', what: 'vsFpa' }),
          }}
        />
      </div>

      <div className="fcu-buttons">
        <button type="button" className={state.ap1 ? 'lit green' : ''} onClick={() => send({ type: 'ap', button: 'ap1' })}>AP1</button>
        <button type="button" className={state.ap2 ? 'lit green' : ''} onClick={() => send({ type: 'ap', button: 'ap2' })}>AP2</button>
        <button type="button" className={state.athr ? 'lit green' : ''} onClick={() => send({ type: 'ap', button: 'athr' })}>A/THR</button>
        <button type="button" className={locLit ? 'lit green' : ''} onClick={() => send({ type: 'ap', button: 'loc' })}>LOC</button>
        <button type="button" className={apprLit ? 'lit green' : ''} onClick={() => send({ type: 'ap', button: 'appr' })}>APPR</button>
        <button type="button" onClick={() => send({ type: 'ap', button: 'exped' })}>EXPED</button>
      </div>

      <div className="efis">
        <div className="efis-title">EFIS</div>
        <div className="efis-row">
          <span className="efis-label">BARO</span>
          <button type="button" className="efis-value" onClick={() => send({ type: 'fcu', control: 'baro', action: 'std' })} title="Basculer STD/QNH">
            {state.baroStd ? 'STD' : state.qnhHpa}
          </button>
          <button type="button" className="efis-knob" onClick={() => send({ type: 'fcu', control: 'baro', action: 'down' })}>−</button>
          <button type="button" className="efis-knob" onClick={() => send({ type: 'fcu', control: 'baro', action: 'up' })}>+</button>
          <button type="button" className={`efis-toggle ${state.baroStd ? 'is-on' : ''}`} onClick={() => send({ type: 'fcu', control: 'baro', action: 'std' })}>STD</button>
        </div>
        <div className="efis-row">
          <span className="efis-label">ND</span>
          <div className="efis-segment">
            {(['ROSE', 'ARC', 'PLAN'] as NdMode[]).map((m) => (
              <button key={m} type="button" className={ndMode === m ? 'is-on' : ''} onClick={() => setNdMode(m)}>{m}</button>
            ))}
          </div>
        </div>
        <div className="efis-row">
          <span className="efis-label">RNG</span>
          <button type="button" className="efis-value" onClick={() => cycleRange(1)} onContextMenu={(e) => { e.preventDefault(); cycleRange(-1); }} title="Clic : + · clic droit : −">
            {ndRange} NM
          </button>
          <button type="button" className={`efis-toggle ${state.fd ? 'is-on' : ''}`} onClick={() => send({ type: 'toggle', what: 'fd' })}>FD</button>
          <button type="button" className={`efis-toggle ${lsVisible ? 'is-on' : ''}`} onClick={() => setLsVisible(!lsVisible)}>LS</button>
        </div>
      </div>
    </section>
  );
}


const fcuSignature = (s: SimState): string =>
  [
    s.fcu.spd,
    s.fcu.spdManaged,
    s.fcu.spdIsMach,
    s.fcu.hdg,
    s.fcu.hdgManaged,
    s.fcu.hdgIsTrk,
    s.fcu.alt,
    s.fcu.altManaged,
    s.fcu.vs,
    s.fcu.vsManaged,
    s.fcu.vsIsFpa,
    s.ap1,
    s.ap2,
    s.athr,
    s.apStatus,
    s.latMode,
    s.latArmed,
    s.vertMode,
    s.vertArmed,
    s.athrMode,
    s.autolandPhase,
    s.targetSpeedKt,
    s.targetMach,
    s.radio.ilsIdent,
    s.radio.locValid,
    s.radio.gsValid,
    s.qnhHpa,
    s.baroStd,
    s.fd,
    s.autobrake,
  ].join('|');

export const FCU = memo(
  FcuComponent,
  (a, b) =>
    a.send === b.send &&
    a.ndMode === b.ndMode &&
    a.ndRange === b.ndRange &&
    a.lsVisible === b.lsVisible &&
    a.setNdMode === b.setNdMode &&
    a.setNdRange === b.setNdRange &&
    a.setLsVisible === b.setLsVisible &&
    fcuSignature(a.state) === fcuSignature(b.state),
);
