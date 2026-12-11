import type { SimState } from '../core/bus';
import { destinationPoint, distanceNm, localOffsetNm } from '../core/geo';
import { clamp, norm360 } from '../core/units';
import {
  airportsWithin,
  findIls,
  findIlsByFreq,
  navaidsWithin,
  type NavAirport,
  type NavNavaid,
} from '../navdata/database';

const C = {
  green: '#62ff7a',
  magenta: '#ff4df0',
  cyan: '#46d8ff',
  amber: '#ffb020',
  white: '#e8f0f4',
  dim: '#6f7d86',
  ring: '#35505f',
};

const CX = 300;
const CY = 300;
const RADIUS = 262;

export type NdMode = 'ROSE' | 'ARC' | 'PLAN';

interface NdProps {
  state: SimState;
  mode: NdMode;
  rangeNm: number;
  lsVisible: boolean;
}

export function ND({ state, mode, rangeNm, lsVisible }: NdProps) {
  const hdg = state.hdgMagDeg;
  const trueHeading = state.hdgTrueDeg;
  const scale = (RADIUS - 18) / rangeNm;
  const plan = state.flightPlan;

  const project = (lat: number, lon: number): { x: number; y: number } => {
    const { east, north } = localOffsetNm(state.lat, state.lon, lat, lon);
    let x: number;
    let y: number;
    if (mode === 'PLAN') {
      x = east * scale;
      y = -north * scale;
    } else {
      const rad = (trueHeading * Math.PI) / 180;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      x = (east * c - north * s) * scale;
      y = -(east * s + north * c) * scale;
    }
    return { x: CX + x, y: CY + y };
  };

  const relAngle = (bearingTrue: number): number => {
    if (mode === 'PLAN') return bearingTrue;
    return bearingTrue - trueHeading;
  };

  const roseMarks: number[] = [];
  for (let d = 0; d < 360; d += 10) roseMarks.push(d);

  const airports: Array<{ a: NavAirport; d: number }> = airportsWithin(
    state.lat,
    state.lon,
    rangeNm * 1.15,
  )
    .map((a) => ({ a, d: distanceNm(state.lat, state.lon, a.lat, a.lon) }))
    .sort((x, y) => x.d - y.d)
    .slice(0, 14);

  const navaids: Array<{ n: NavNavaid; d: number }> = navaidsWithin(
    state.lat,
    state.lon,
    rangeNm * 1.15,
  )
    .map((n) => ({ n, d: distanceNm(state.lat, state.lon, n.lat, n.lon) }))
    .sort((x, y) => x.d - y.d)
    .slice(0, 18);

  const plannedIls = state.flightPlan.arrivalRunway
    ? findIls(state.flightPlan.destination, state.flightPlan.arrivalRunway)
    : undefined;
  const ils =
    lsVisible && plannedIls && Math.abs(plannedIls.freqMhz - state.radio.ilsFreq) < 0.006
      ? plannedIls
      : lsVisible
        ? findIlsByFreq(state.radio.ilsFreq, state.lat, state.lon)
        : undefined;
  const routePoints = plan.legs.map((leg) => ({ leg, p: project(leg.lat, leg.lon) }));

  const clipId = `ndClip-${mode}`;
  const arcHalf = 55;
  const clipR = 800;
  const clipLeft = {
    x: CX + clipR * Math.sin((-arcHalf * Math.PI) / 180),
    y: CY - clipR * Math.cos((-arcHalf * Math.PI) / 180),
  };
  const clipRight = {
    x: CX + clipR * Math.sin((arcHalf * Math.PI) / 180),
    y: CY - clipR * Math.cos((arcHalf * Math.PI) / 180),
  };

  const displayRange =
    rangeNm >= 10 ? `${rangeNm}` : `${rangeNm.toFixed(0)}`;

  const hdgForCompass = mode === 'PLAN' ? 0 : hdg;

  return (
    <div className="nd-wrap">
      <svg className="nd-svg" viewBox="0 0 600 620" role="img" aria-label="Navigation Display">
        <rect x={0} y={0} width={600} height={620} rx={14} fill="#04090d" />
        {mode !== 'ARC' && (
          <circle cx={CX} cy={CY} r={RADIUS + 13} fill="#06121a" stroke="#253946" strokeWidth={1.5} />
        )}
        <clipPath id={clipId}>
          {mode === 'ARC' ? (
            <path
              d={`M${CX} ${CY} L${clipLeft.x} ${clipLeft.y} A ${clipR} ${clipR} 0 0 1 ${clipRight.x} ${clipRight.y} Z`}
            />
          ) : (
            <circle cx={CX} cy={CY} r={RADIUS} />
          )}
        </clipPath>

        <g clipPath={`url(#${clipId})`}>
          <circle cx={CX} cy={CY} r={RADIUS} fill="#06131b" />
          {/* Anneaux de portée */}
          {[0.25, 0.5, 0.75, 1].map((f) => (
            <circle
              key={f}
              cx={CX}
              cy={CY}
              r={(RADIUS - 8) * f}
              fill="none"
              stroke={C.ring}
              strokeWidth={0.8}
              strokeDasharray={f === 1 ? undefined : '3 5'}
            />
          ))}
          {[0.5, 1].map((f) => {
            const y = CY - (RADIUS - 8) * f;
            return (
              <text key={f} x={CX + 8} y={y + 12} className="nd-range-label">
                {Math.round(rangeNm * f)}
              </text>
            );
          })}

          {/* Rose des caps */}
          {roseMarks.map((deg) => {
            const absolute = mode === 'ARC' && Math.abs(((deg - hdgForCompass + 540) % 360) - 180) > arcHalf + 12;
            if (absolute) return null;
            const angle = deg - hdgForCompass;
            const rad = (angle * Math.PI) / 180;
            const major = deg % 30 === 0;
            const r1 = RADIUS - (major ? 15 : 8);
            const r2 = RADIUS;
            const x1 = CX + r1 * Math.sin(rad);
            const y1 = CY - r1 * Math.cos(rad);
            const x2 = CX + r2 * Math.sin(rad);
            const y2 = CY - r2 * Math.cos(rad);
            const labelR = RADIUS - 28;
            const lx = CX + labelR * Math.sin(rad);
            const ly = CY - labelR * Math.cos(rad);
            const label =
              deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10);
            return (
              <g key={deg}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={major ? C.white : C.dim} strokeWidth={major ? 1.4 : 0.7} />
                {major && (
                  <text x={lx} y={ly + 4} textAnchor="middle" className={deg % 90 === 0 ? 'nd-cardinal' : 'nd-rose-num'}>
                    {label}
                  </text>
                )}
              </g>
            );
          })}

          {/* Aéroports */}
          {airports.map(({ a, d }) => {
            const p = project(a.lat, a.lon);
            if (Math.hypot(p.x - CX, p.y - CY) > RADIUS - 12) return null;
            return (
              <g key={a.ident}>
                <circle cx={p.x} cy={p.y} r={3.2} fill="none" stroke={C.cyan} strokeWidth={1.2} />
                <text x={p.x + 7} y={p.y + 3} className="nd-label nd-label-apt">
                  {a.ident}
                </text>
                <text x={p.x + 7} y={p.y + 14} className="nd-label-sub">
                  {Math.round(d)} NM
                </text>
              </g>
            );
          })}

          {/* Aides radio VOR */}
          {navaids.map(({ n, d }) => {
            const p = project(n.lat, n.lon);
            if (Math.hypot(p.x - CX, p.y - CY) > RADIUS - 10) return null;
            const hex = `${p.x - 5},${p.y} ${p.x - 2.5},${p.y - 4.5} ${p.x + 2.5},${p.y - 4.5} ${p.x + 5},${p.y} ${p.x + 2.5},${p.y + 4.5} ${p.x - 2.5},${p.y + 4.5}`;
            return (
              <g key={`${n.ident}-${n.freqKhz}`}>
                <polygon points={hex} fill="none" stroke={C.green} strokeWidth={1.1} opacity={0.85} />
                <text x={p.x + 7} y={p.y + 3} className="nd-label nd-label-nav">
                  {n.ident}
                </text>
                <text x={p.x + 7} y={p.y + 13} className="nd-label-sub">
                  {Math.round(d)} NM
                </text>
              </g>
            );
          })}

          {/* ILS / axe de piste */}
          {ils &&
            (() => {
              const threshold = { lat: ils.lat, lon: ils.lon };
              const before = destinationPoint(ils.lat, ils.lon, ils.courseTrue + 180, 14);
              const p1 = project(before.lat, before.lon);
              const p2 = project(threshold.lat, threshold.lon);
              const after = destinationPoint(ils.lat, ils.lon, ils.courseTrue, 2.2);
              const p3 = project(after.lat, after.lon);
              return (
                <g opacity={0.95}>
                  <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={C.cyan} strokeWidth={1.2} strokeDasharray="6 4" />
                  <line x1={p2.x} y1={p2.y} x2={p3.x} y2={p3.y} stroke={C.white} strokeWidth={3} />
                  <text x={p1.x} y={p1.y - 6} className="nd-label nd-label-ils">
                    ILS {ils.runway}
                  </text>
                </g>
              );
            })()}

          {/* Plan de vol */}
          {routePoints.map(({ leg, p }, i) => {
            const next = routePoints[i + 1];
            const activeLeg = i === plan.activeLeg - 1;
            const future = i >= plan.activeLeg - 1;
            if (!next) return null;
            return (
              <line
                key={`leg-${leg.ident}-${i}`}
                x1={p.x}
                y1={p.y}
                x2={next.p.x}
                y2={next.p.y}
                stroke={future ? C.magenta : C.dim}
                strokeWidth={activeLeg ? 2.6 : 1.4}
                strokeDasharray={future ? undefined : '4 5'}
                opacity={future ? 0.95 : 0.6}
              />
            );
          })}
          {routePoints.map(({ leg, p }, i) => {
            const active = i === plan.activeLeg;
            const passed = i < plan.activeLeg;
            const outside = Math.hypot(p.x - CX, p.y - CY) > RADIUS - 8;
            if (outside) return null;
            const isAirport = leg.kind === 'airport';
            return (
              <g key={`wp-${leg.ident}-${i}`} opacity={passed ? 0.45 : 1}>
                {isAirport ? (
                  <rect x={p.x - 4.5} y={p.y - 4.5} width={9} height={9} fill="none" stroke={C.magenta} strokeWidth={1.2} />
                ) : (
                  <path d={`M${p.x} ${p.y - 5} L${p.x + 5} ${p.y} L${p.x} ${p.y + 5} L${p.x - 5} ${p.y} Z`} fill={active ? C.magenta : 'none'} stroke={C.magenta} strokeWidth={1.3} />
                )}
                <text
                  x={p.x + 8}
                  y={p.y + 3}
                  className={active ? 'nd-wp nd-wp-active' : 'nd-wp'}
                >
                  {leg.ident}
                </text>
              </g>
            );
          })}

          {/* T/D */}
          {state.tdLat != null && state.tdLon != null &&
            (() => {
              const p = project(state.tdLat, state.tdLon);
              if (Math.hypot(p.x - CX, p.y - CY) > RADIUS - 10) return null;
              return (
                <g>
                  <path d={`M${p.x} ${p.y - 6} L${p.x + 6} ${p.y + 4} L${p.x - 6} ${p.y + 4} Z`} fill={C.magenta} />
                  <text x={p.x + 9} y={p.y + 3} className="nd-label nd-label-td">
                    T/D
                  </text>
                </g>
              );
            })()}

          {/* Cap sélecté */}
          {!state.fcu.hdgManaged && (() => {
            const angle = relAngle((state.fcu.hdg + state.magVarDeg) % 360);
            const rad = (angle * Math.PI) / 180;
            const r = RADIUS - 1;
            const x = CX + r * Math.sin(rad);
            const y = CY - r * Math.cos(rad);
            return <path d={`M${x} ${y} l-5 -9 l10 0 z`} fill={C.cyan} />;
          })()}

          {/* Aiguilles VOR 1 / 2 */}
          {state.radio.nav1BearingDeg != null && (() => {
            const angle = mode === 'PLAN'
              ? state.radio.nav1BearingDeg
              : state.radio.nav1BearingDeg - trueHeading;
            const rad = (angle * Math.PI) / 180;
            const len = 152;
            const x = CX + len * Math.sin(rad);
            const y = CY - len * Math.cos(rad);
            return (
              <g opacity={0.8}>
                <line x1={CX} y1={CY} x2={x} y2={y} stroke={C.green} strokeWidth={1.1} strokeDasharray="4 4" />
                <g transform={`translate(${x} ${y}) rotate(${angle})`}>
                  <path d="M0 0 L-4 9 L4 9 Z" fill={C.green} />
                </g>
                <text x={x + 7} y={y + 3} className="nd-bearing">
                  {state.radio.nav1Ident ?? 'VOR1'}
                  {state.radio.nav1DistNm != null ? ` ${Math.round(state.radio.nav1DistNm)}` : ''}
                </text>
              </g>
            );
          })()}
          {state.radio.nav2BearingDeg != null && (() => {
            const angle = mode === 'PLAN'
              ? state.radio.nav2BearingDeg
              : state.radio.nav2BearingDeg - trueHeading;
            const rad = (angle * Math.PI) / 180;
            const len = 132;
            const x = CX + len * Math.sin(rad);
            const y = CY - len * Math.cos(rad);
            return (
              <g opacity={0.65}>
                <line x1={CX} y1={CY} x2={x} y2={y} stroke={C.cyan} strokeWidth={1} strokeDasharray="2 5" />
                <g transform={`translate(${x} ${y}) rotate(${angle})`}>
                  <path d="M0 0 L-3 7 L3 7 Z" fill={C.cyan} />
                </g>
                <text x={x + 6} y={y + 3} className="nd-bearing nd-bearing-2">
                  {state.radio.nav2Ident ?? 'VOR2'}
                  {state.radio.nav2DistNm != null ? ` ${Math.round(state.radio.nav2DistNm)}` : ''}
                </text>
              </g>
            );
          })()}

          {/* Ligne de route / piste */}
          {(() => {
            const rel = state.trackTrueDeg - trueHeading;
            const rad = (rel * Math.PI) / 180;
            const x = CX + 38 * Math.sin(rad);
            const y = CY - 38 * Math.cos(rad);
            return <line x1={CX} y1={CY} x2={x} y2={y} stroke={C.green} strokeWidth={1.4} strokeDasharray="6 4" opacity={0.7} />;
          })()}
        </g>

        {/* Bord ARC */}
        {mode === 'ARC' && (
          <path
            d={`M ${CX - RADIUS * Math.sin((arcHalf * Math.PI) / 180)} ${CY - RADIUS * Math.cos((arcHalf * Math.PI) / 180)} A ${RADIUS} ${RADIUS} 0 0 1 ${CX + RADIUS * Math.sin((arcHalf * Math.PI) / 180)} ${CY - RADIUS * Math.cos((arcHalf * Math.PI) / 180)}`}
            fill="none"
            stroke="#253946"
            strokeWidth={1.5}
          />
        )}

        {/* Avion */}
        <g transform={mode === 'PLAN' ? `rotate(${state.hdgMagDeg} ${CX} ${CY})` : undefined}>
          <path d={`M${CX} ${CY - 15} L${CX + 4} ${CY - 4} L${CX + 15} ${CY} L${CX + 4} ${CY + 3} L${CX + 2} ${CY + 14} L${CX - 2} ${CY + 14} L${CX - 4} ${CY + 3} L${CX - 15} ${CY} L${CX - 4} ${CY - 4} Z`} fill="#ffd400" stroke="#000" strokeWidth={1.4} />
        </g>

        {/* Bandeau haut */}
        <text x={20} y={26} className="nd-mode-label">
          {mode === 'ARC' ? 'ARC' : mode === 'PLAN' ? 'PLAN' : 'ROSE'}
        </text>
        <text x={20} y={45} className="nd-top-sub">
          {state.latMode ?? (state.fcu.hdgManaged ? 'NAV' : state.fcu.hdgIsTrk ? 'TRK' : 'HDG')} · {displayRange} NM
        </text>
        <text x={580} y={26} textAnchor="end" className="nd-top-sub">
          GS {Math.round(state.gsKt)} · TAS {Math.round(state.tasKt)}
        </text>
        <text x={580} y={45} textAnchor="end" className="nd-top-sub">
          {Math.round(state.windDirDeg)}° / {Math.round(state.windKt)} KT
        </text>

        {/* Bandeau bas */}
        <text x={20} y={588} className="nd-bottom-label">
          NEXT
        </text>
        <text x={20} y={607} className="nd-bottom-value">
          {state.nextWpIdent ?? '---'} · {Math.round(state.nextWpDistNm)} NM
        </text>
        <text x={580} y={588} textAnchor="end" className="nd-bottom-label">
          DEST
        </text>
        <text x={580} y={607} textAnchor="end" className="nd-bottom-value">
          {state.flightPlan.destination} · {Math.round(state.distToDestNm)} NM · {Math.round(state.eteMin)} MIN
        </text>
      </svg>
    </div>
  );
}
