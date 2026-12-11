import type { SimState } from '../core/bus';
import type { SimCommand } from '../worker/protocol';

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

  const B = ({ label, on, control, disabled }: { label: string; on?: boolean; control: string; disabled?: boolean }) => (
    <button
      type="button"
      className={`quick-btn ${on ? 'is-on' : ''}`}
      onClick={() => send({ type: 'system', control: control as never })}
      disabled={disabled}
      title={label}
    >
      <i />
      {label}
    </button>
  );

  return (
    <div className="quick-overhead">
      <span className="quick-title">OVERHEAD</span>
      <B label="BAT 1" on={e.bat1} control="bat1" />
      <B label="BAT 2" on={e.bat2} control="bat2" />
      <B label="EXT PWR" on={e.extPwr} control="extPwr" disabled={!e.extPwrAvailable} />
      <B label="APU" on={apu.masterOn} control="apuMaster" />
      <B label="APU START" control="apuStart" on={apu.starting} />
      <B label="APU GEN" on={apu.genOn} control="apuGen" />
      <B label="APU BLEED" on={apu.bleedOn} control="apuBleed" />
      <B label="PACK 1" on={air.pack1} control="pack1" />
      <B label="PACK 2" on={air.pack2} control="pack2" />
      <B label="X BLEED" on={air.xBleed} control="xBleed" />
      <B label="HYD G" on={hyd.green.pumpOn} control="hydGreen" />
      <B label="HYD B" on={hyd.blue.pumpOn} control="hydBlue" />
      <B label="HYD Y" on={hyd.yellow.pumpOn} control="hydYellow" />
      <B label="BEACON" on={lights.beacon} control="beaconLight" />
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
