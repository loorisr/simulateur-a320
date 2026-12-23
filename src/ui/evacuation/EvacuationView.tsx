import type { SimState } from '../../core/bus';
import { evacuationSummary } from './evacuationVisuals';

export function EvacuationView({
  state,
  onClose,
  onToggleEvac,
}: {
  state: SimState;
  onClose: () => void;
  onToggleEvac: () => void;
}) {
  const summary = evacuationSummary(state);

  return (
    <div className="evac-overlay" role="dialog" aria-modal="true" aria-label="Evacuation view">
      <div className="evac-panel">
        <header className="evac-head">
          <div>
            <h2>EVACUATION</h2>
            <p>Cabin view · slides and doors</p>
          </div>
          <div className={`evac-banner ${summary.active ? 'is-active' : summary.deployed > 0 ? 'is-deployed' : ''}`}>
            {summary.active ? 'EVAC HORN ACTIVE' : summary.deployed > 0 ? 'SLIDES DEPLOYED' : 'READY'}
          </div>
          <button type="button" className="evac-close" onClick={onClose}>CLOSE</button>
        </header>

        <div className="evac-body">
          <svg className="evac-svg" viewBox="0 0 900 520" role="img" aria-label="Slide deployment">
            <defs>
              <linearGradient id="evacFuselage" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#314149" />
                <stop offset="0.5" stopColor="#1b272d" />
                <stop offset="1" stopColor="#10181c" />
              </linearGradient>
              <linearGradient id="evacSlide" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#ffd15c" />
                <stop offset="1" stopColor="#e88920" />
              </linearGradient>
              <linearGradient id="evacWing" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#3a4a52" />
                <stop offset="1" stopColor="#1b262b" />
              </linearGradient>
            </defs>

            <rect className="evac-bg" x="0" y="0" width="900" height="520" rx="14" />
            <g className="evac-aircraft">
              <polygon className="evac-wing" points="400,240 155,305 155,338 400,286" />
              <polygon className="evac-wing" points="500,240 745,305 745,338 500,286" />
              <polygon className="evac-tail" points="400,440 310,478 310,492 400,468" />
              <polygon className="evac-tail" points="500,440 590,478 590,492 500,468" />
              <rect className="evac-fuselage" x="400" y="42" width="100" height="438" rx="48" />
              <path className="evac-cockpit" d="M428 42 Q450 12 472 42" />
              <path className="evac-cabin-line" d="M450 55 L450 468" />
              <text className="evac-label" x="450" y="28" textAnchor="middle">A320 · CABIN</text>

              {summary.doors.map((door) => {
                const x = door.side === 'L' ? 400 : 500;
                const dir = door.side === 'L' ? -1 : 1;
                const slidePath = door.side === 'L'
                  ? `M400 ${door.y} L250 ${door.y + 34} L250 ${door.y + 64} L400 ${door.y + 32} Z`
                  : `M500 ${door.y} L650 ${door.y + 34} L650 ${door.y + 64} L500 ${door.y + 32} Z`;
                return (
                  <g key={door.label}>
                    {door.armed || door.deployed ? (
                      <g
                        className={`evac-slide ${door.deployed ? 'is-deployed' : 'is-armed'}`}
                        style={{ transformOrigin: `${x}px ${door.y}px` }}
                      >
                        <path d={slidePath} fill="url(#evacSlide)" stroke="#ffe6a1" strokeWidth="2" />
                        <path
                          d={door.side === 'L'
                            ? `M385 ${door.y + 18} L270 ${door.y + 45}`
                            : `M515 ${door.y + 18} L630 ${door.y + 45}`}
                          className="evac-slide-line"
                        />
                        {door.deployed && [0, 1, 2].map((n) => (
                          <circle
                            key={n}
                            className={`evac-person ${door.side === 'L' ? 'to-left' : 'to-right'}`}
                            cx={x + dir * 18}
                            cy={door.y + 20}
                            r="4"
                            style={{ animationDelay: `${n * 0.35}s` }}
                          />
                        ))}
                      </g>
                    ) : (
                      <rect className="evac-slide-pack" x={door.side === 'L' ? 384 : 500} y={door.y + 5} width="16" height="22" rx="3" />
                    )}
                    <rect
                      className={`evac-door ${door.open ? 'is-open' : ''}`}
                      x={door.side === 'L' ? 392 : 500}
                      y={door.y}
                      width="8"
                      height="32"
                      rx="2"
                    />
                    <text className="evac-door-label" x={x + dir * 96} y={door.y + 14} textAnchor="middle">{door.label}</text>
                    <text className="evac-door-state" x={x + dir * 96} y={door.y + 36} textAnchor="middle">
                      {door.deployed ? 'DEPLOYED' : door.armed ? 'ARMED' : door.open ? 'OPEN' : 'CLOSED'}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>

          <aside className="evac-side">
            <div className="evac-metric"><span>DOORS OPEN</span><b>{summary.open} / 4</b></div>
            <div className="evac-metric"><span>SLIDES ARMED</span><b>{summary.armed} / 4</b></div>
            <div className="evac-metric"><span>SLIDES DEPLOYED</span><b>{summary.deployed} / 4</b></div>
            <div className="evac-metric"><span>EVAC COMMAND</span><b className={summary.active ? 'is-active' : ''}>{summary.active ? 'ACTIVE' : 'OFF'}</b></div>
            <button
              type="button"
              className={`evac-command ${summary.active ? 'is-active' : ''}`}
              onClick={onToggleEvac}
            >
              {summary.active ? 'STOP EVACUATION' : 'COMMAND EVAC'}
            </button>
            <div className="evac-note">
              {summary.active
                ? summary.deployed > 0
                  ? 'Evacuation horn and lights active. Armed doors were opened and slides deployed.'
                  : 'Horn active. No slide armed: arm the slides in IOS / GROUND to deploy the slides.'
                : summary.armed > 0
                  ? 'Slides armed. Command EVAC to open the doors and deploy the slides.'
                  : 'Arm the slides in IOS / GROUND then command EVAC.'}
            </div>
          </aside>
        </div>

        <footer className="evac-foot">
          <span>EVAC · slides 1L / 1R / 2L / 2R</span>
          <span>This view updates in real time with the simulation.</span>
        </footer>
      </div>
    </div>
  );
}
