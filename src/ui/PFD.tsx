import type { SimState } from '../core/bus';
import { clamp, formatHdg, norm360 } from '../core/units';
import { fSpeedKt, sSpeedKt, vlsKt } from '../fmgc/performance';
import { indicated, sideSources } from '../systems/airData';

const C = {
  green: '#62ff7a',
  magenta: '#ff4df0',
  cyan: '#46d8ff',
  amber: '#ffb020',
  white: '#f2f6f7',
  red: '#ff4a4a',
  dim: '#6f7d86',
  tape: '#0d1216',
  tapeBorder: '#2b3741',
};

const CX = 320;
const CY = 325;
const PX_PER_DEG = 7.2;
const PX_PER_KT = 4.9;
const PX_PER_FT = 0.49;
const HORIZON = { x: 110, y: 60, w: 420, h: 530 };

function polar(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const a = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) };
}

function SpeedTape({ s }: { s: SimState }) {
  const ias = s.iasKt;
  const ticks: number[] = [];
  const start = Math.max(0, Math.floor((ias - 70) / 10) * 10);
  for (let v = start; v <= ias + 70; v += 10) ticks.push(v);
  const yFor = (v: number) => CY - (v - ias) * PX_PER_KT;
  const target = s.fcu.spdManaged
    ? s.managedSpeedKt
    : s.fcu.spdIsMach
      ? null
      : s.fcu.spd;
  const targetColor = s.fcu.spdManaged ? C.magenta : C.cyan;
  const trendY = yFor(ias + clamp(s.speedTrendKt, -30, 30));
  const vls = vlsKt(s);
  const f = fSpeedKt(s);
  const spdS = sSpeedKt(s);

  return (
    <g>
      <rect x={10} y={60} width={92} height={530} rx={7} fill={C.tape} stroke={C.tapeBorder} />
      <clipPath id="speedClip">
        <rect x={16} y={72} width={80} height={506} />
      </clipPath>
      <text x={20} y={50} className="pfd-label">
        SPD
      </text>
      <text x={93} y={50} className="pfd-unit" textAnchor="end">
        KT
      </text>
      <g clipPath="url(#speedClip)">
        {ticks.map((v) => {
          const y = yFor(v);
          const major = v % 20 === 0;
          return (
            <g key={v}>
              <line
                x1={major ? 74 : 82}
                x2={94}
                y1={y}
                y2={y}
                stroke={major ? C.white : C.dim}
                strokeWidth={major ? 1.4 : 0.8}
              />
              {major && (
                <text x={70} y={y + 4} textAnchor="end" className="tape-num">
                  {v}
                </text>
              )}
            </g>
          );
        })}
        {target != null && target > ias - 70 && target < ias + 70 && (
          <path
            d={`M14 ${yFor(target) - 7} L26 ${yFor(target)} L14 ${yFor(target) + 7} Z`}
            fill={targetColor}
          />
        )}
        <g>
          <line x1={17} x2={94} y1={yFor(vls)} y2={yFor(vls)} stroke={C.amber} strokeWidth={1.6} />
          <text x={22} y={yFor(vls) - 4} className="tape-small" fill={C.amber}>
            VLS
          </text>
        </g>
        <g>
          <line x1={17} x2={94} y1={yFor(f)} y2={yFor(f)} stroke={C.green} strokeWidth={1} opacity={0.8} />
          <text x={22} y={yFor(f) - 3} className="tape-small" fill={C.green}>
            F
          </text>
          <line x1={17} x2={94} y1={yFor(spdS)} y2={yFor(spdS)} stroke={C.green} strokeWidth={1} opacity={0.8} />
          <text x={22} y={yFor(spdS) - 3} className="tape-small" fill={C.green}>
            S
          </text>
        </g>
        <line
          x1={46}
          x2={46}
          y1={CY}
          y2={trendY}
          stroke={s.speedTrendKt >= 0 ? C.green : C.amber}
          strokeWidth={2}
        />
        <path
          d={`M40 ${trendY + (s.speedTrendKt >= 0 ? 10 : -10)} L46 ${trendY} L52 ${trendY + (s.speedTrendKt >= 0 ? 10 : -10)}`}
          fill="none"
          stroke={s.speedTrendKt >= 0 ? C.green : C.amber}
          strokeWidth={2}
        />
      </g>
      <rect x={18} y={CY - 17} width={76} height={34} rx={3} fill="#000" stroke={C.white} strokeWidth={1.2} />
      <text x={56} y={CY + 8} textAnchor="middle" className="pfd-value" fill={C.white}>
        {Math.round(ias)}
      </text>
      {s.fcu.spdIsMach && (
        <text x={56} y={CY + 45} textAnchor="middle" className="tape-small" fill={C.green}>
          M {s.mach.toFixed(2)}
        </text>
      )}
    </g>
  );
}

function AltTape({ s }: { s: SimState }) {
  const alt = s.baroAltFt;
  const ticks: number[] = [];
  const start = Math.max(0, Math.floor((alt - 600) / 100) * 100);
  for (let v = start; v <= alt + 600; v += 100) ticks.push(v);
  const yFor = (v: number) => CY - (v - alt) * PX_PER_FT;
  const target = s.fcu.alt;
  const selectedColor = C.cyan;

  return (
    <g>
      <rect x={545} y={60} width={88} height={530} rx={7} fill={C.tape} stroke={C.tapeBorder} />
      <clipPath id="altClip">
        <rect x={552} y={72} width={74} height={506} />
      </clipPath>
      <text x={552} y={50} className="pfd-label">
        ALT
      </text>
      <text x={626} y={50} className="pfd-unit" textAnchor="end">
        FT
      </text>
      <g clipPath="url(#altClip)">
        {ticks.map((v) => {
          const y = yFor(v);
          const major = v % 200 === 0;
          return (
            <g key={v}>
              <line
                x1={552}
                x2={major ? 575 : 564}
                y1={y}
                y2={y}
                stroke={major ? C.white : C.dim}
                strokeWidth={major ? 1.4 : 0.8}
              />
              {major && (
                <text x={580} y={y + 4} className="tape-num">
                  {v}
                </text>
              )}
            </g>
          );
        })}
        {target > alt - 600 && target < alt + 600 && (
          <path
            d={`M632 ${yFor(target) - 7} L620 ${yFor(target)} L632 ${yFor(target) + 7} Z`}
            fill={selectedColor}
          />
        )}
      </g>
      <rect x={552} y={CY - 17} width={74} height={34} rx={3} fill="#000" stroke={C.white} strokeWidth={1.2} />
      <text x={589} y={CY + 8} textAnchor="middle" className="pfd-value" fill={C.white}>
        {Math.round(alt)}
      </text>
      <text x={589} y={602} textAnchor="middle" className="tape-small" fill={C.cyan}>
        {s.baroStd ? 'STD' : `QNH ${s.qnhHpa}`}
      </text>
      <text x={589} y={620} textAnchor="middle" className="tape-tiny" fill={C.dim}>
        {s.fcu.alt >= 10000
          ? `FL${Math.round(s.fcu.alt / 100)}`
          : `${Math.round(s.fcu.alt)} FT`}
      </text>
    </g>
  );
}

function Vsi({ s }: { s: SimState }) {
  const vs = clamp(s.vsFpm, -2200, 2200);
  const y = CY - (vs / 2200) * 150;
  const ticks = [-2000, -1500, -1000, -500, 0, 500, 1000, 1500, 2000];
  return (
    <g>
      <rect x={642} y={110} width={66} height={430} rx={6} fill={C.tape} stroke={C.tapeBorder} />
      <text x={675} y={100} textAnchor="middle" className="pfd-label">
        V/S
      </text>
      {ticks.map((t) => {
        const yy = CY - (t / 2200) * 150;
        return (
          <g key={t}>
            <line
              x1={642}
              x2={t % 1000 === 0 ? 666 : 654}
              y1={yy}
              y2={yy}
              stroke={t === 0 ? C.white : C.dim}
              strokeWidth={t === 0 ? 1.4 : 0.8}
            />
            {t % 1000 === 0 && t !== 0 && (
              <text x={672} y={yy + 3} className="tape-tiny">
                {Math.abs(t) / 1000}
              </text>
            )}
          </g>
        );
      })}
      <line x1={650} x2={686} y1={y} y2={y} stroke={C.white} strokeWidth={2.5} />
      <rect x={655} y={y - 7} width={26} height={14} rx={2} fill="#000" stroke={C.white} strokeWidth={1} />
      <text x={668} y={y + 4} textAnchor="middle" className="tape-tiny" fill={C.white}>
        {Math.abs(Math.round(vs / 100))}
      </text>
    </g>
  );
}

function HeadingTape({ s }: { s: SimState }) {
  const hdg = s.hdgMagDeg;
  const y = 612;
  const h = 62;
  const pxPerDeg = 3.6;
  const ticks: number[] = [];
  for (let d = Math.floor((hdg - 65) / 5) * 5; d <= hdg + 65; d += 5) ticks.push(d);

  return (
    <g>
      <rect x={HORIZON.x} y={y} width={HORIZON.w} height={h} rx={5} fill={C.tape} stroke={C.tapeBorder} />
      <clipPath id="hdgClip">
        <rect x={HORIZON.x + 1} y={y + 1} width={HORIZON.w - 2} height={h - 2} />
      </clipPath>
      <g clipPath="url(#hdgClip)">
        {ticks.map((d) => {
          const x = CX + ((d - hdg + 540) % 360 - 180) * pxPerDeg;
          const major = d % 10 === 0;
          const normalized = norm360(d);
          return (
            <g key={d}>
              <line
                x1={x}
                x2={x}
                y1={y + 2}
                y2={y + (major ? 16 : 10)}
                stroke={major ? C.white : C.dim}
                strokeWidth={major ? 1.3 : 0.8}
              />
              {major && (
                <text x={x} y={y + 32} textAnchor="middle" className="tape-num">
                  {formatHdg(normalized).slice(0, 2) === '00'
                    ? formatHdg(normalized)
                    : String(Math.round(normalized / 10) * 10).padStart(3, '0').slice(0, 3)}
                </text>
              )}
            </g>
          );
        })}
        {!s.fcu.hdgManaged && (
          <path
            d={`M${CX + ((s.fcu.hdg - hdg + 540) % 360 - 180) * pxPerDeg - 6} ${y + 48} l6 8 l6 -8 z`}
            fill={C.cyan}
          />
        )}
      </g>
      <rect x={CX - 28} y={y + 36} width={56} height={22} rx={2} fill="#000" stroke={C.white} strokeWidth={1} />
      <text x={CX} y={y + 52} textAnchor="middle" className="hdg-value">
        {formatHdg(hdg)}
      </text>
      <path d={`M${CX - 6} ${y - 2} L${CX} ${y + 5} L${CX + 6} ${y - 2} Z`} fill={C.amber} />
    </g>
  );
}

function Horizon({ s }: { s: SimState }) {
  const pitch = clamp(s.pitchDeg, -45, 45);
  const bank = clamp(s.bankDeg, -75, 75);
  const ladder: number[] = [];
  for (let a = -35; a <= 35; a += 5) ladder.push(a);

  const rollMarks = [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60];
  const fdBank = clamp((s.fdBankCmdDeg - s.bankDeg) / 16, -1, 1);
  const fdVs = clamp((s.fdVsCmdFpm - s.vsFpm) / 900, -1, 1);

  return (
    <g>
      <rect
        x={HORIZON.x}
        y={HORIZON.y}
        width={HORIZON.w}
        height={HORIZON.h}
        rx={9}
        fill="#081018"
        stroke={C.tapeBorder}
      />
      <clipPath id="horizonClip">
        <rect
          x={HORIZON.x + 1}
          y={HORIZON.y + 1}
          width={HORIZON.w - 2}
          height={HORIZON.h - 2}
          rx={8}
        />
      </clipPath>
      <g clipPath="url(#horizonClip)">
        <g transform={`translate(${CX} ${CY}) rotate(${-bank}) translate(0 ${pitch * PX_PER_DEG})`}>
          <rect x={-1500} y={-2200} width={3000} height={2200} fill="#0e4c79" />
          <rect x={-1500} y={0} width={3000} height={2200} fill="#5a3a1f" />
          <line x1={-1500} x2={1500} y1={0} y2={0} stroke={C.white} strokeWidth={2.2} />
          {ladder.map((a) => {
            if (Math.abs(a) < 0.1) return null;
            const yy = -a * PX_PER_DEG;
            const major = a % 10 === 0;
            const half = major ? 90 : 42;
            return (
              <g key={a} opacity={0.9}>
                <line
                  x1={-half}
                  x2={half}
                  y1={yy}
                  y2={yy}
                  stroke={C.white}
                  strokeWidth={major ? 1.8 : 1}
                />
                {major && (
                  <>
                    <text x={-half - 14} y={yy + 5} textAnchor="end" className="ladder-num">
                      {Math.abs(a)}
                    </text>
                    <text x={half + 14} y={yy + 5} className="ladder-num">
                      {Math.abs(a)}
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </g>

        {/* Roll scale */}
        <path
          d={`M ${polar(CX, CY, 238, -60).x} ${polar(CX, CY, 238, -60).y} A 238 238 0 0 1 ${polar(CX, CY, 238, 60).x} ${polar(CX, CY, 238, 60).y}`}
          fill="none"
          stroke={C.white}
          strokeWidth={1.6}
        />
        {rollMarks.map((a) => {
          const p1 = polar(CX, CY, 238, a);
          const p2 = polar(CX, CY, a === 0 ? 252 : a % 30 === 0 ? 248 : 244, a);
          return (
            <g key={a}>
              <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={C.white} strokeWidth={a % 30 === 0 ? 2 : 1.2} />
              {(a === 30 || a === 45 || a === 60 || a === -30 || a === -45 || a === -60) && (
                <text
                  x={polar(CX, CY, 265, a).x}
                  y={polar(CX, CY, 265, a).y + 4}
                  textAnchor="middle"
                  className="roll-num"
                >
                  {Math.abs(a)}
                </text>
              )}
            </g>
          );
        })}
        <path d={`M${CX - 8} ${CY - 248} L${CX} ${CY - 236} L${CX + 8} ${CY - 248} Z`} fill={C.white} />
        <g transform={`rotate(${bank} ${CX} ${CY})`}>
          <path
            d={`M${CX - 9} ${CY - 224} L${CX} ${CY - 238} L${CX + 9} ${CY - 224} Z`}
            fill="none"
            stroke={C.amber}
            strokeWidth={2.2}
          />
        </g>
        {/* Bank limits: green = in normal law, amber X when protections are lost */}
        {[-67, 67].map((a) => {
          const r = 246;
          const x = CX + r * Math.sin((a * Math.PI) / 180);
          const y = CY - r * Math.cos((a * Math.PI) / 180);
          return s.systems.fctl.law === 'NORMAL' ? (
            <text key={a} x={x} y={y + 4} textAnchor="middle" className="pfd-small" fill={C.green}>=</text>
          ) : (
            <text key={a} x={x} y={y + 4} textAnchor="middle" className="pfd-small" fill={C.amber}>X</text>
          );
        })}
        {(s.systems.fctl.law === 'DIRECT' || s.systems.fctl.law === 'MECH') && (
          <text x={CX} y={CY + 150} textAnchor="middle" className="pfd-small" fill={C.amber}>
            {s.systems.fctl.law === 'MECH' ? 'MAN PITCH TRIM ONLY' : 'USE MAN PITCH TRIM'}
          </text>
        )}

        {/* Flight director bars */}
        {s.fd && (
          <g stroke={C.green} strokeWidth={2.4} fill="none">
            <line
              x1={CX + fdBank * 62}
              x2={CX + fdBank * 62}
              y1={CY - 82}
              y2={CY - 22}
            />
            <line
              x1={CX + fdBank * 62}
              x2={CX + fdBank * 62}
              y1={CY + 22}
              y2={CY + 82}
            />
            <line
              x1={CX - 82}
              x2={CX - 22}
              y1={CY - fdVs * 58}
              y2={CY - fdVs * 58}
            />
            <line
              x1={CX + 22}
              x2={CX + 82}
              y1={CY - fdVs * 58}
              y2={CY - fdVs * 58}
            />
          </g>
        )}

        {/* Aircraft symbol */}
        <g>
          <path d={`M${CX - 115} ${CY} L${CX - 38} ${CY} L${CX - 24} ${CY + 9} L${CX - 18} ${CY + 9}`} fill="none" stroke="#000" strokeWidth={9} />
          <path d={`M${CX + 115} ${CY} L${CX + 38} ${CY} L${CX + 24} ${CY + 9} L${CX + 18} ${CY + 9}`} fill="none" stroke="#000" strokeWidth={9} />
          <path d={`M${CX - 115} ${CY} L${CX - 38} ${CY} L${CX - 24} ${CY + 9}`} fill="none" stroke="#ffd400" strokeWidth={4} />
          <path d={`M${CX + 115} ${CY} L${CX + 38} ${CY} L${CX + 24} ${CY + 9}`} fill="none" stroke="#ffd400" strokeWidth={4} />
          <circle cx={CX} cy={CY} r={6} fill="#000" stroke="#ffd400" strokeWidth={2} />
          <line x1={CX} x2={CX} y1={CY - 10} y2={CY - 22} stroke="#ffd400" strokeWidth={3} />
        </g>

        {/* Localizer */}
        <g opacity={s.radio.locValid ? 1 : 0.35}>
          <line x1={CX - 84} x2={CX + 84} y1={CY + 230} y2={CY + 230} stroke={C.white} strokeWidth={1} />
          {[-2, -1, 1, 2].map((d) => (
            <circle key={d} cx={CX + d * 42} cy={CY + 230} r={2.2} fill={C.white} />
          ))}
          <path
            d={`M${CX + clamp(s.radio.locDots, -2, 2) * 42} ${CY + 230} l-8 -6 l0 12 z`}
            fill={C.magenta}
          />
        </g>

        {/* Glide */}
        <g opacity={s.radio.gsValid ? 1 : 0.35}>
          <line x1={516} x2={516} y1={CY - 84} y2={CY + 84} stroke={C.white} strokeWidth={1} />
          {[-2, -1, 1, 2].map((d) => (
            <circle key={d} cx={516} cy={CY + d * 42} r={2.2} fill={C.white} />
          ))}
          <path
            d={`M516 ${CY - clamp(s.radio.gsDots, -2, 2) * 42} l-6 -8 l12 0 z`}
            fill={C.magenta}
          />
        </g>

        {/* Wind and ground speed */}
        <g transform={`translate(${HORIZON.x + 18} ${HORIZON.y + HORIZON.h - 24})`}>
          <g transform={`rotate(${s.windDirDeg + 180})`}>
            <line x1={0} y1={-12} x2={0} y2={10} stroke={C.white} strokeWidth={1.6} />
            <path d="M0 -16 L-4 -8 L4 -8 Z" fill={C.white} />
          </g>
          <text x={16} y={4} className="pfd-small" fill={C.white}>
            {Math.round(s.windDirDeg)}°/{Math.round(s.windKt)}
          </text>
        </g>
        <text x={HORIZON.x + HORIZON.w - 16} y={HORIZON.y + HORIZON.h - 22} textAnchor="end" className="pfd-small" fill={C.white}>
          GS {Math.round(s.gsKt)} · TAS {Math.round(s.tasKt)}
        </text>
        <text x={HORIZON.x + 10} y={HORIZON.y + 17} className="pfd-small" fill={C.white}>
          {s.radio.ilsIdent ? `${s.radio.ilsIdent} · ${s.radio.ilsFreq.toFixed(2)}` : 'ILS ---'}
        </text>
        {s.radioAltFt < 2500 && !s.onGround && (
          <text x={CX} y={HORIZON.y + HORIZON.h - 24} textAnchor="middle" className="pfd-small" fill={C.white}>
            RA {Math.round(s.radioAltFt / 10) * 10}
          </text>
        )}
      </g>
    </g>
  );
}

export function PFD({ state: raw, side = 'CAPT' }: { state: SimState; side?: 'CAPT' | 'FO' }) {
  // Each side shows its own ADR / IR (after the AIR DATA / ATT HDG switching).
  const src = sideSources(raw, side);
  const adr = raw.airData.adr[src.adr];
  const adrOk = adr.valid;
  const irOk = raw.airData.ir[src.ir].valid;
  const state: SimState = adrOk ? { ...raw, iasKt: indicated(raw, adr) } : raw;
  const ws = raw.windshear.alert;
  return (
    <div className="pfd-wrap">
      <svg className="pfd-svg" viewBox="0 0 720 780" role="img" aria-label="Primary Flight Display">
        <rect x={0} y={0} width={720} height={780} rx={14} fill="#05080b" />
        <text x={22} y={22} className="pfd-top-label">
          PFD {side === 'CAPT' ? 1 : 2} · ADR {src.adr + 1} · IR {src.ir + 1}
        </text>
        <text x={698} y={22} textAnchor="end" className="pfd-top-label">
          {state.fd ? 'FD' : 'FD OFF'} · {state.apStatus === 'OFF' ? 'AP OFF' : state.apStatus}
        </text>
        <SpeedTape s={state} />
        <Horizon s={state} />
        <AltTape s={state} />
        <Vsi s={state} />
        <HeadingTape s={state} />
        {!adrOk && (
          <g>
            <rect x={10} y={60} width={92} height={530} rx={7} fill="#05080b" />
            <text x={56} y={CY} textAnchor="middle" className="pfd-info" fill={C.red}>SPD</text>
            <rect x={545} y={60} width={88} height={530} rx={7} fill="#05080b" />
            <text x={589} y={CY} textAnchor="middle" className="pfd-info" fill={C.red}>ALT</text>
          </g>
        )}
        {!irOk && (
          <g>
            <rect x={HORIZON.x} y={HORIZON.y} width={HORIZON.w} height={HORIZON.h} fill="#05080b" />
            <text x={CX} y={CY} textAnchor="middle" className="pfd-info" fill={C.red}>ATT</text>
          </g>
        )}
        {ws !== 'NONE' && (
          <text x={CX} y={CY + 190} textAnchor="middle" className="pfd-info" fill={ws === 'WINDSHEAR' ? C.red : C.amber}>
            {ws === 'WINDSHEAR' ? 'WINDSHEAR' : 'W/S AHEAD'}
          </text>
        )}
        {raw.flareMode && raw.systems.fctl.law === 'NORMAL' && (
          <text x={CX} y={HORIZON.y + 20} textAnchor="middle" className="pfd-small" fill={C.green}>FLARE</text>
        )}
        <g>
          <text x={22} y={704} className="pfd-small" fill={C.dim}>
            PHASE
          </text>
          <text x={22} y={722} className="pfd-info" fill={C.white}>
            {state.phase}
          </text>
          <text x={22} y={748} className="pfd-small" fill={C.dim}>
            VLS {Math.round(vlsKt(state))} · TGT {state.targetSpeedKt} KT
          </text>
          <text x={360} y={704} textAnchor="middle" className="pfd-small" fill={C.dim}>
            FLAPS {state.flaps} · GEAR {state.gearDown ? 'DOWN' : 'UP'} · SPD BRK {Math.round(state.spoilers * 100)}%
          </text>
          <text x={360} y={724} textAnchor="middle" className="pfd-info" fill={state.onGround ? C.green : C.dim}>
            {state.onGround ? 'WOW · ON GROUND' : `RA ${Math.round(state.radioAltFt)} FT`}
          </text>
          <text x={698} y={704} textAnchor="end" className="pfd-small" fill={C.dim}>
            OAT {Math.round(state.oatC)}°C
          </text>
          <text x={698} y={724} textAnchor="end" className="pfd-info" fill={C.white}>
            M {state.mach.toFixed(2)}
          </text>
        </g>
      </svg>
    </div>
  );
}
