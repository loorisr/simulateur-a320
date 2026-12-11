import { useRef } from 'react';
import type { SimState } from '../core/bus';
import { computeFma } from '../autoflight/fma';

export function FMA({ state }: { state: SimState }) {
  const fma = computeFma(state);
  const prev = useRef(fma);
  const changedAt = useRef({ athr: -99, vert: -99, lat: -99, cap: -99, status: -99 });

  if (prev.current.athr !== fma.athr) changedAt.current.athr = state.time;
  if (prev.current.vertActive !== fma.vertActive || prev.current.vertArmed !== fma.vertArmed) {
    changedAt.current.vert = state.time;
  }
  if (prev.current.latActive !== fma.latActive || prev.current.latArmed !== fma.latArmed) {
    changedAt.current.lat = state.time;
  }
  if (prev.current.capability !== fma.capability) changedAt.current.cap = state.time;
  if (prev.current.status !== fma.status) changedAt.current.status = state.time;
  prev.current = fma;

  const box = (t: number) => (state.time - t < 10 && t > 0 ? ' fma-changed' : '');

  return (
    <div className="fma">
      <div className="fma-col">
        <span className="fma-title">A/THR</span>
        <span className={`fma-active${box(changedAt.current.athr)} ${state.athr ? 'is-green' : 'is-dim'}`}>
          {fma.athr}
        </span>
      </div>
      <div className="fma-col wide">
        <span className="fma-title">VERTICAL</span>
        <span className={`fma-active${box(changedAt.current.vert)} ${fma.vertActive === '---' ? 'is-dim' : 'is-green'}`}>
          {fma.vertActive}
        </span>
        <span className="fma-armed">{fma.vertArmed}</span>
      </div>
      <div className="fma-col wide">
        <span className="fma-title">LATERAL</span>
        <span className={`fma-active${box(changedAt.current.lat)} ${fma.latActive === '---' ? 'is-dim' : 'is-green'}`}>
          {fma.latActive}
        </span>
        <span className="fma-armed">{fma.latArmed}</span>
      </div>
      <div className="fma-col">
        <span className="fma-title">APPROACH</span>
        <span className={`fma-active fma-capability${box(changedAt.current.cap)} ${fma.capability === '---' ? 'is-dim' : 'is-white'}`}>
          {fma.capability}
        </span>
      </div>
      <div className="fma-col">
        <span className="fma-title">AP / FD</span>
        <span className={`fma-active${box(changedAt.current.status)} ${fma.status === '---' ? 'is-dim' : fma.status.startsWith('AP') ? 'is-green' : 'is-white'}`}>
          {fma.status}
        </span>
      </div>
    </div>
  );
}
