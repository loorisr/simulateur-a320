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
    <div className="evac-overlay" role="dialog" aria-modal="true" aria-label="Vue évacuation">
      <div className="evac-panel">
        <header className="evac-head">
          <div>
            <h2>ÉVACUATION</h2>
            <p>Vue cabine · toboggans et portes</p>
          </div>
          <div className={`evac-banner ${summary.active ? 'is-active' : summary.deployed > 0 ? 'is-deployed' : ''}`}>
            {summary.active ? 'SIRÈNE ÉVACUATION ACTIVE' : summary.deployed > 0 ? 'TOBOGGANS DÉPLOYÉS' : 'PRÊT'}
          </div>
          <button type="button" className="evac-close" onClick={onClose}>FERMER</button>
        </header>

        <div className="evac-body">
          <svg className="evac-svg" viewBox="0 0 900 520" role="img" aria-label="Déploiement des toboggans">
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
              <text className="evac-label" x="450" y="28" textAnchor="middle">A320 · CABINE</text>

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
                      {door.deployed ? 'DÉPLOYÉE' : door.armed ? 'ARMÉE' : door.open ? 'OUVERTE' : 'FERMÉE'}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>

          <aside className="evac-side">
            <div className="evac-metric"><span>PORTES OUVERTES</span><b>{summary.open} / 4</b></div>
            <div className="evac-metric"><span>GLISSIÈRES ARMÉES</span><b>{summary.armed} / 4</b></div>
            <div className="evac-metric"><span>TOBOGGANS DÉPLOYÉS</span><b>{summary.deployed} / 4</b></div>
            <div className="evac-metric"><span>COMMANDE EVAC</span><b className={summary.active ? 'is-active' : ''}>{summary.active ? 'ACTIVE' : 'OFF'}</b></div>
            <button
              type="button"
              className={`evac-command ${summary.active ? 'is-active' : ''}`}
              onClick={onToggleEvac}
            >
              {summary.active ? 'ARRÊTER L’ÉVACUATION' : 'COMMANDER EVAC'}
            </button>
            <div className="evac-note">
              {summary.active
                ? summary.deployed > 0
                  ? 'Sirène et éclairage d’évacuation actifs. Les portes armées ont été ouvertes et les toboggans déployés.'
                  : 'Sirène active. Aucune glissière armée : armer les glissières dans SLIDES/EVAC pour déployer les toboggans.'
                : summary.armed > 0
                  ? 'Glissières armées. Commander EVAC pour ouvrir les portes et déployer les toboggans.'
                  : 'Armer les glissières dans SLIDES/EVAC puis commander EVAC.'}
            </div>
          </aside>
        </div>

        <footer className="evac-foot">
          <span>EVAC · toboggans 1L / 1R / 2L / 2R</span>
          <span>La vue se met à jour en temps réel avec la simulation.</span>
        </footer>
      </div>
    </div>
  );
}
