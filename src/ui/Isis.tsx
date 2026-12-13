import type { SimState } from '../core/bus';

/** ISIS standby instrument: standby probe (shared with ADR 3), own inertial unit, DC ESS / HOT BUS power. */
export function Isis({ state }: { state: SimState }) {
  const e = state.systems.electrical;
  const powered = e.dcEssPowered || e.dcBatPowered;
  if (!powered) return <div className="isis is-off">ISIS</div>;
  const pitch = Math.max(-20, Math.min(20, state.pitchDeg));
  return (
    <div className="isis" title="ISIS — integrated standby instrument">
      <svg viewBox="0 0 60 40" className="isis-att" aria-hidden="true">
        <g transform={`rotate(${-state.bankDeg} 30 20) translate(0 ${pitch * 0.8})`}>
          <rect x={-30} y={-60} width={120} height={80} fill="#2a7fd4" />
          <rect x={-30} y={20} width={120} height={80} fill="#8a5a2b" />
        </g>
        <path d="M18 20 h8 M34 20 h8 M30 18 v4" stroke="#ffd23f" strokeWidth={2} />
      </svg>
      <span>
        <b>{Math.round(state.airData.isisIasKt)}</b> KT
      </span>
      <span>
        <b>{Math.round(state.airData.isisAltFt)}</b> FT
      </span>
      <span>{state.mach > 0.4 ? `M .${Math.round(state.mach * 100)}` : ''}</span>
    </div>
  );
}
