import { memo, useRef, useState } from 'react';
import type { SimState } from '../core/bus';
import { flapLabel } from '../core/bus';
import type { SimCommand } from '../worker/protocol';

interface BottomBarProps {
  state: SimState;
  send: (cmd: SimCommand) => void;
  onHelp: () => void;
}

function StickPad({ send, stick }: { send: (cmd: SimCommand) => void; stick: SimState['stick'] }) {
  const ref = useRef<HTMLDivElement>(null);
  const activePointer = useRef<number | null>(null);

  const update = (clientX: number, clientY: number) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * 2 - 1;
    const y = ((clientY - r.top) / r.height) * 2 - 1;
    send({
      type: 'axis',
      pitch: Math.max(-1, Math.min(1, -y)),
      roll: Math.max(-1, Math.min(1, x)),
    });
  };

  const release = () => {
    activePointer.current = null;
    send({ type: 'axis', pitch: 0, roll: 0 });
  };

  return (
    <div className="stick-wrap">
      <span className="control-title">SIDESTICK</span>
      <div
        ref={ref}
        className="stick-pad"
        onPointerDown={(e) => {
          activePointer.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          update(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (activePointer.current === e.pointerId) update(e.clientX, e.clientY);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={() => {
          if (activePointer.current != null) release();
        }}
      >
        <div className="stick-cross-h" />
        <div className="stick-cross-v" />
        <div
          className="stick-knob"
          style={{ left: `${50 + stick.roll * 42}%`, top: `${50 - stick.pitch * 42}%` }}
        />
        <span className="stick-hint">drag</span>
      </div>
    </div>
  );
}

function BottomBarComponent({ state, send, onHelp }: BottomBarProps) {
  const brakeHeld = useRef(false);
  // Levers move together unless split (single engine handling).
  const [split, setSplit] = useState(false);
  const setBrake = (value: number) => {
    brakeHeld.current = value > 0;
    send({ type: 'brake', value });
  };

  const throttleDetents: Array<{ label: string; value: number }> = [
    { label: 'IDLE', value: 0 },
    { label: 'CL', value: 0.72 },
    { label: 'FLX', value: 0.86 },
    { label: 'TOGA', value: 1 },
  ];

  return (
    <section className="bottom-bar">
      <div className="control-block throttle-block">
        <div className="control-head">
          <span className="control-title">THROTTLE</span>
          <span className="control-readout">
            N1 {Math.round(state.engines[0].n1)} / {Math.round(state.engines[1].n1)}% · {state.thrustRating}
          </span>
          <button type="button" className={`lever-split ${split ? 'is-on' : ''}`} aria-pressed={split} onClick={() => setSplit((v) => !v)} title="Move each thrust lever separately">
            SPLIT
          </button>
        </div>
        {([0, 1] as const).map((i) => (
          <label className="lever-row" key={i}>
            {i + 1}
            <input
              className="throttle-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(state.throttleLevers[i] * 100)}
              onChange={(e) => send({ type: 'throttle', value: Number(e.target.value) / 100, engine: split ? i : undefined })}
              aria-label={`Thrust lever ${i + 1}`}
            />
          </label>
        ))}
        <div className="detent-row">
          {throttleDetents.map((d) => (
            <button
              key={d.label}
              type="button"
              className={state.throttleLevers.every((l) => Math.abs(l - d.value) < 0.03) ? 'is-on' : ''}
              onClick={() => send({ type: 'throttle', value: d.value })}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <div className="control-block config-block">
        <span className="control-title">CONFIGURATION</span>
        <div className="config-buttons">
          <div className="flap-control">
            <button type="button" onClick={() => send({ type: 'config', action: 'flapsUp' })}>−</button>
            <span>FLAPS {flapLabel(state.flaps)}</span>
            <button type="button" onClick={() => send({ type: 'config', action: 'flapsDown' })}>+</button>
          </div>
          <button type="button" className={state.gearDown ? 'config-on' : ''} onClick={() => send({ type: 'config', action: 'gear' })}>
            GEAR {state.gearDown ? 'DOWN' : 'UP'}
          </button>
          <button type="button" className={state.spoilers > 0 ? 'config-on' : ''} onClick={() => send({ type: 'config', action: 'spoilers' })}>
            SPD BRK {Math.round(state.spoilers * 100)}%
          </button>
          <button type="button" className={state.spoilerArmed ? 'config-on' : ''} onClick={() => send({ type: 'config', action: 'spoilersArm' })}>
            ARM
          </button>
          <button
            type="button"
            className={state.reverserDeployed ? 'config-on rev-on' : ''}
            onClick={() => send({ type: 'config', action: 'reversers' })}
            disabled={!state.onGround || !state.engines.some((e) => e.running)}
            title="Thrust reversers (on ground)"
          >
            REV {state.reverserDeployed ? 'DEPLOYED' : 'STOW'}
          </button>
          <button type="button" className={state.parkingBrake ? 'config-on' : ''} onClick={() => send({ type: 'config', action: 'parkingBrake' })}>
            PARK BRK
          </button>
        </div>
        <div className="engine-start-row">
          <span className="autobrake-label">ENGINES</span>
          <button
            type="button"
            className={state.systems.engineMode === 'START' ? 'is-on' : ''}
            onClick={() => send({ type: 'system', control: 'engMode' })}
          >
            ENG MODE {state.systems.engineMode === 'START' ? 'START' : 'NORM'}
          </button>
          <button
            type="button"
            className={state.engines[0].masterOn ? 'is-on' : ''}
            onClick={() => send({ type: 'system', control: 'engMaster1' })}
          >
            MASTER 1
          </button>
          <button
            type="button"
            className={state.engines[1].masterOn ? 'is-on' : ''}
            onClick={() => send({ type: 'system', control: 'engMaster2' })}
          >
            MASTER 2
          </button>
        </div>
        <div className="autobrake-row">
          <span className="autobrake-label">AUTOBRAKE</span>
          {(['OFF', 'LO', 'MED', 'MAX'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className={state.autobrake === mode ? 'is-on' : ''}
              onClick={() => send({ type: 'config', action: 'autobrake', autobrake: mode })}
            >
              {mode}
            </button>
          ))}
          {state.autobrakeActive && <span className="autobrake-active">ACTIVE</span>}
          <button
            type="button"
            className={state.systems.hyd.brakeFans ? 'is-on' : ''}
            onClick={() => send({ type: 'system', control: 'brakeFans' })}
          >
            BRK FAN{state.systems.hyd.brakeHot ? ' HOT' : ''}
          </button>
          <button
            type="button"
            className={state.systems.hyd.antiSkid ? '' : 'is-off'}
            onClick={() => send({ type: 'system', control: 'antiSkid' })}
          >
            A/SKID {state.systems.hyd.antiSkid ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      <div className="control-block stick-block">
        <StickPad send={send} stick={state.stick} />
      </div>

      <div className="control-block action-block">
        <span className="control-title">ACTIONS</span>
        <div className="action-buttons">
          <button
            type="button"
            className="brake-button"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setBrake(1); }}
            onPointerUp={() => setBrake(0)}
            onPointerCancel={() => setBrake(0)}
            onPointerLeave={() => { if (brakeHeld.current) setBrake(0); }}
          >
            BRAKE (B)
          </button>
          <button type="button" className="danger" onClick={() => send({ type: 'ap', button: 'disconnect' })}>
            AP DISCONNECT (Z)
          </button>
          <button type="button" className="toga" onClick={() => send({ type: 'ap', button: 'toga' })}>
            TOGA (SPACE)
          </button>
          <button type="button" onClick={onHelp}>HELP (H)</button>
        </div>
      </div>

      <div className="control-block status-block">
        <span className="control-title">STATUS</span>
        <div className="status-lines">
          <span>PHASE <b>{state.phase}</b></span>
          <span>NEXT <b>{state.nextWpIdent ?? '----'}</b></span>
          <span>T/D <b>{state.tdDistNm != null ? `${Math.round(state.tdDistNm)} NM` : '---'}</b></span>
          <span>AGL <b>{Math.round(state.aglFt)} FT</b></span>
        </div>
      </div>
    </section>
  );
}


const bottomSignature = (s: SimState): string =>
  [
    ...s.engines.map((e) => e.n1.toFixed(0)),
    s.systems.hyd.brakeFans,
    s.systems.hyd.brakeHot,
    s.systems.hyd.antiSkid,
    s.stick.pitch.toFixed(2),
    s.stick.roll.toFixed(2),
    s.n1Cmd.toFixed(0),
    ...s.throttleLevers.map((l) => l.toFixed(2)),
    s.thrustRating,
    s.flaps,
    s.gearDown,
    s.spoilers,
    s.spoilerArmed,
    s.parkingBrake,
    s.autobrake,
    s.autobrakeActive,
    s.systems.engineMode,
    s.engines[0].masterOn,
    s.engines[1].masterOn,
    s.phase,
    s.nextWpIdent,
    s.tdDistNm == null ? '' : Math.round(s.tdDistNm),
    Math.round(s.aglFt),
    s.onGround,
  ].join('|');

export const BottomBar = memo(
  BottomBarComponent,
  (a, b) =>
    a.send === b.send &&
    a.onHelp === b.onHelp &&
    bottomSignature(a.state) === bottomSignature(b.state),
);
