import type { SimState } from '../core/bus';
import type { SystemControl } from '../systems';
import type { SimCommand } from '../worker/protocol';
import { overheadLights } from './overheadLights';

const SHORTCUTS: Array<[SystemControl, string]> = [
  ['bat1', 'BAT 1'],
  ['bat2', 'BAT 2'],
  ['extPwr', 'EXT PWR'],
  ['apuMaster', 'APU MASTER'],
  ['apuStart', 'APU START'],
  ['apuGen', 'APU GEN'],
  ['apuBleed', 'APU BLEED'],
  ['pack1', 'PACK 1'],
  ['pack2', 'PACK 2'],
  ['hydGreen', 'HYD G'],
  ['hydBlue', 'HYD B'],
  ['hydYellow', 'HYD Y'],
];

/** Most used overhead pushbuttons, with the same lights as the panel. */
export function QuickOverhead({ state, send, onOverhead }: {
  state: SimState;
  send: (cmd: SimCommand) => void;
  onOverhead: () => void;
}) {
  const lights = overheadLights(state);
  return (
    <div className="quick-overhead">
      <span className="quick-title">OVERHEAD</span>
      {SHORTCUTS.map(([control, label]) => {
        const lit = lights[control] ?? [];
        return (
          <button
            key={control}
            type="button"
            className="quick-btn"
            onClick={() => send({ type: 'system', control })}
            aria-label={`${label}: ${lit.map((l) => l.text).join(' ') || 'normal'}`}
          >
            {label}
            <span className="oh-korry">
              {lit.map((l) => <b key={l.text} className={`lit-${l.color}`}>{l.text}</b>)}
            </span>
          </button>
        );
      })}
      <span className="quick-sep" />
      <button type="button" className="quick-btn quick-action" onClick={onOverhead}>OVERHEAD (O)</button>
    </div>
  );
}
