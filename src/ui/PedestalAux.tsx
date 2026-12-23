import type { SimState } from '../core/bus';
import type { SimCommand } from '../worker/protocol';
import { formatFreqMhz } from '../navdata/database';
import { thsForTakeoff } from '../sim/pitchTrim';

/** Pedestal radio panels and pitch trim, below the MCDU. */
export function PedestalAux({ state, send }: { state: SimState; send: (cmd: SimCommand) => void }) {
  const units = [
    {
      title: 'RMP 1',
      sub: 'VHF 1',
      freq: formatFreqMhz(state.radio.nav1Freq),
      ident: state.radio.nav1Ident ?? '-----',
    },
    {
      title: 'RMP 2',
      sub: 'VHF 2',
      freq: formatFreqMhz(state.radio.nav2Freq),
      ident: state.radio.nav2Ident ?? '-----',
    },
  ];

  return (
    <div className="pedestal-aux">
      {units.map((u) => (
        <div className="aux-unit" key={u.title}>
          <div className="aux-head">
            <span>{u.title}</span>
            <small>{u.sub}</small>
          </div>
          <div className="aux-display">{u.freq}</div>
          <div className="aux-sub">ACTIVE · {u.ident}</div>
        </div>
      ))}
      <div className="aux-unit">
        <div className="aux-head">
          <span>SWITCHING</span>
        </div>
        {([['attHdgSel', 'ATT HDG'], ['airDataSel', 'AIR DATA']] as const).map(([control, label]) => (
          <button key={control} type="button" className="aux-switch" onClick={() => send({ type: 'system', control })}>
            {label} <b>{state.airData[control].replace('_', ' ON ')}</b>
          </button>
        ))}
      </div>
      <div className="aux-unit" title="Pitch trim wheel: [ nose down, ] nose up">
        <div className="aux-head">
          <span>PITCH TRIM</span>
          <small>{state.systems.fctl.law === 'NORMAL' || state.systems.fctl.law === 'ALTN' ? 'AUTO' : 'MAN'}</small>
        </div>
        <div className="aux-display">
          {Math.abs(state.thsDeg).toFixed(1)}° {state.thsDeg >= 0 ? 'UP' : 'DN'}
        </div>
        <div className="aux-sub">T.O {thsForTakeoff(state.perf.cgPct).toFixed(1)}° · CG {state.perf.cgPct.toFixed(1)} %</div>
      </div>
    </div>
  );
}
