import type { SimState } from '../core/bus';
import type { SimCommand } from '../worker/protocol';

interface QuickButtonProps {
  label: string;
  on?: boolean;
  control: string;
  disabled?: boolean;
  send: (cmd: SimCommand) => void;
}

function QuickButton({ label, on, control, disabled, send }: QuickButtonProps) {
  return (
    <button
      type="button"
      className={`quick-btn ${on ? 'is-on' : ''}`}
      onClick={() => send({ type: 'system', control: control as never })}
      disabled={disabled}
      aria-pressed={!!on}
      title={label}
    >
      <i />
      {label}
    </button>
  );
}

export function QuickOverhead({ state, send, onOverhead }: {
  state: SimState;
  send: (cmd: SimCommand) => void;
  onOverhead: () => void;
}) {
  const e = state.systems.electrical;
  const apu = state.systems.apu;
  const air = state.systems.air;
  const hyd = state.systems.hyd;
  const lights = state.systems.lights;

  return (
    <div className="quick-overhead">
      <span className="quick-title">OVERHEAD</span>
      <QuickButton label="BAT 1" on={e.bat1} control="bat1" send={send} />
      <QuickButton label="BAT 2" on={e.bat2} control="bat2" send={send} />
      <QuickButton label="EXT PWR" on={e.extPwr} control="extPwr" disabled={!e.extPwrAvailable} send={send} />
      <QuickButton label="APU" on={apu.masterOn} control="apuMaster" send={send} />
      <QuickButton label="APU START" control="apuStart" on={apu.starting} send={send} />
      <QuickButton label="APU GEN" on={apu.genOn} control="apuGen" send={send} />
      <QuickButton label="APU BLEED" on={apu.bleedOn} control="apuBleed" send={send} />
      <QuickButton label="PACK 1" on={air.pack1} control="pack1" send={send} />
      <QuickButton label="PACK 2" on={air.pack2} control="pack2" send={send} />
      <QuickButton label="X BLEED" on={air.xBleed} control="xBleed" send={send} />
      <QuickButton label="HYD G" on={hyd.green.pumpOn} control="hydGreen" send={send} />
      <QuickButton label="HYD B" on={hyd.blue.pumpOn} control="hydBlue" send={send} />
      <QuickButton label="HYD Y" on={hyd.yellow.pumpOn} control="hydYellow" send={send} />
      <QuickButton label="BEACON" on={lights.beacon} control="beaconLight" send={send} />
      <span className="quick-sep" />
      <button type="button" className="quick-btn quick-action" onClick={onOverhead}>OVERHEAD (O)</button>
      <button
        type="button"
        className="quick-btn quick-action"
        onClick={() => send({ type: 'system', control: 'fireTest' })}
      >
        FIRE TEST
      </button>
    </div>
  );
}
