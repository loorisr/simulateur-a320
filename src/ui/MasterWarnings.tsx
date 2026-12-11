import type { SimState } from '../core/bus';
import type { SimCommand } from '../worker/protocol';

export function MasterWarnings({ state, send }: { state: SimState; send: (cmd: SimCommand) => void }) {
  const w = state.systems.warnings;
  const powered = state.systems.electrical.dcBusPowered;
  return (
    <div className={`master-strip ${powered ? '' : 'is-off'}`}>
      <button
        type="button"
        className={`master-button warn ${powered && w.masterWarning ? 'is-active' : ''}`}
        onClick={() => send({ type: 'system', control: 'masterWarnAck' })}
        disabled={!powered}
      >
        MASTER WARN
      </button>
      <button
        type="button"
        className={`master-button caut ${powered && w.masterCaution ? 'is-active' : ''}`}
        onClick={() => send({ type: 'system', control: 'masterCautAck' })}
        disabled={!powered}
      >
        MASTER CAUT
      </button>
      <div className="master-alerts">
        {powered ? (
          w.items.length > 0 ? (
            w.items.slice(0, 4).map((item) => (
              <span key={`${item.system}-${item.text}`} className={`master-alert ${item.severity}`}>
                {item.system} · {item.text}
              </span>
            ))
          ) : (
            <span className="master-normal">SYSTÈMES NORMAL</span>
          )
        ) : (
          <span className="master-normal">ANNONCIATEURS HORS TENSION</span>
        )}
      </div>
    </div>
  );
}
