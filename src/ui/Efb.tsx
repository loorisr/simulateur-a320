import { useState } from 'react';
import type { SimState } from '../core/bus';
import type { SimCommand } from '../worker/protocol';
import { landingDistanceM } from '../fmgc/performance';
import { norm360 } from '../core/units';

type EfbTab = 'LDG' | 'WB' | 'QRH';

function headwindKt(state: SimState): number {
  const course = state.radio.runwayCourseTrue ?? state.hdgTrueDeg;
  const windFrom = state.windDirDeg;
  const diff = ((windFrom - course) * Math.PI) / 180;
  return state.windKt * Math.cos(diff);
}

function LdgTab({ state, send }: { state: SimState; send: (cmd: SimCommand) => void }) {
  const hw = headwindKt(state);
  const required = landingDistanceM(state.grossWeightKg, hw, state.flaps, state.runwayCond);
  const available = state.radio.runwayLengthFt;
  const margin = available != null ? available * 0.3048 - required : null;
  const go = margin == null ? null : margin > 0;
  const conds: Array<SimState['runwayCond']> = ['DRY', 'WET', 'CONTAMINATED'];
  return (
    <div className="efb-section">
      <div className="efb-grid">
        <span>GW</span>
        <b>{(state.grossWeightKg / 1000).toFixed(1)} T</b>
        <span>FLAPS</span>
        <b>{state.flaps === 0 ? 'UP' : state.flaps === 4 ? 'FULL' : String(state.flaps)}</b>
        <span>WIND</span>
        <b>{Math.round(state.windDirDeg)}°/{Math.round(state.windKt)} KT</b>
        <span>HEADWIND</span>
        <b>{hw >= 0 ? '+' : ''}{Math.round(hw)} KT</b>
        <span>RWY REQ</span>
        <b>{required} M</b>
        <span>RWY AVAIL</span>
        <b>{available != null ? `${Math.round(available * 0.3048)} M` : '----'}</b>
      </div>
      <div className="efb-row">
        {conds.map((c) => (
          <button
            key={c}
            type="button"
            className={state.runwayCond === c ? 'is-on' : ''}
            onClick={() => send({ type: 'mcdu', action: 'setRunwayCond', cond: c })}
          >
            {c === 'CONTAMINATED' ? 'CONTAM' : c}
          </button>
        ))}
      </div>
      {margin != null && (
        <div className={`efb-verdict ${go ? 'ok' : 'warn'}`}>
          {go ? `MARGIN +${Math.round(margin)} M — LANDING OK` : `SHORT BY ${Math.round(-margin)} M — GO AROUND / DIVERT`}
        </div>
      )}
      <p className="efb-note">Training estimate, not certified data. Includes 15 % operational margin.</p>
    </div>
  );
}

function WbTab({ state, send }: { state: SimState; send: (cmd: SimCommand) => void }) {
  const cg = state.perf.cgPct;
  const cgPos = Math.min(100, Math.max(0, ((cg - 15) / 25) * 100));
  const inEnvelope = cg >= 17 && cg <= 37;
  const step = (field: 'pax' | 'cargo', delta: number, cur: number) => {
    send({ type: 'mcdu', action: 'setPerf', field, value: Math.max(0, cur + delta) });
  };
  return (
    <div className="efb-section">
      <div className="efb-grid">
        <span>PAX</span>
        <b>{state.perf.paxCount}</b>
        <span>CARGO</span>
        <b>{state.perf.cargoKg} KG</b>
        <span>ZFW</span>
        <b>{(state.zeroFuelKg / 1000).toFixed(1)} T</b>
        <span>FOB</span>
        <b>{Math.round(state.fuelKg)} KG</b>
        <span>GW</span>
        <b>{(state.grossWeightKg / 1000).toFixed(1)} T</b>
        <span>CG</span>
        <b className={inEnvelope ? '' : 'warn'}>{cg.toFixed(1)} %</b>
      </div>
      <div className="efb-row">
        <button type="button" onClick={() => step('pax', -5, state.perf.paxCount)}>PAX −5</button>
        <button type="button" onClick={() => step('pax', 5, state.perf.paxCount)}>PAX +5</button>
        <button type="button" onClick={() => step('cargo', -500, state.perf.cargoKg)}>CGO −500</button>
        <button type="button" onClick={() => step('cargo', 500, state.perf.cargoKg)}>CGO +500</button>
      </div>
      <div className="efb-cg">
        <div className="efb-cg-scale">
          <i className="efb-cg-env" />
          <u className="efb-cg-pos" style={{ left: `${cgPos}%` }} />
        </div>
        <div className="efb-cg-labels">
          <span>15%</span>
          <span>CG ENVELOPE 17–37%</span>
          <span>40%</span>
        </div>
      </div>
      {!inEnvelope && <div className="efb-verdict warn">CG OUT OF ENVELOPE — RELOAD</div>}
    </div>
  );
}

interface QrhItem {
  title: string;
  steps: string[];
  live: (s: SimState) => string;
}

const QRH: QrhItem[] = [
  {
    title: 'ENG FIRE',
    steps: ['THR LEVER … IDLE', 'ENG MASTER … OFF', 'FIRE handle … PULL & DISCHARGE', 'LAND ASAP'],
    live: (s) =>
      `ENG 1 ${s.systems.failures.engineFire[0] ? 'FIRE' : s.engines[0].running ? 'RUN' : 'STOPPED'} · ENG 2 ${s.systems.failures.engineFire[1] ? 'FIRE' : s.engines[1].running ? 'RUN' : 'STOPPED'}`,
  },
  {
    title: 'CARGO SMOKE',
    steps: ['CARGO DISCH … PRESS', 'Halon suppresses for 12 s', 'LAND ASAP, pax oxygen if needed'],
    live: (s) =>
      `FWD ${s.systems.failures.cargoSmokeFwd ? 'SMOKE' : 'CLEAR'}${s.systems.failures.cargoDischargeFwd ? ` · HALON ${Math.ceil(s.systems.failures.cargoSuppressTimerFwd)} s` : ''} / AFT ${s.systems.failures.cargoSmokeAft ? 'SMOKE' : 'CLEAR'}${s.systems.failures.cargoDischargeAft ? ` · HALON ${Math.ceil(s.systems.failures.cargoSuppressTimerAft)} s` : ''}`,
  },
  {
    title: 'FUEL IMBALANCE',
    steps: ['X FEED … OPEN', 'Monitor inner tanks', 'X FEED … CLOSE when balanced'],
    live: (s) =>
      `L ${Math.round(s.systems.fuel.innerLeftKg)} / R ${Math.round(s.systems.fuel.innerRightKg)} KG · XFEED ${s.systems.fuel.xFeed ? 'OPEN' : 'CLOSED'}`,
  },
  {
    title: 'HYD LO PRESS',
    steps: ['Affected pump … OFF if leak', 'PTU … AUTO', 'Expect FLAPS/GEAR/BRAKES degraded'],
    live: (s) =>
      `G ${Math.round(s.systems.hyd.green.pressurePsi)} / B ${Math.round(s.systems.hyd.blue.pressurePsi)} / Y ${Math.round(s.systems.hyd.yellow.pressurePsi)} PSI · ANTISKID ${s.systems.hyd.antiSkid ? 'ON' : 'OFF'}`,
  },
  {
    title: 'EMER ELEC',
    steps: ['RAT … DEPLOYS AUTO > 100 KT', 'AC ESS / DC ESS only', 'LOAD SHED active, land ASAP'],
    live: (s) =>
      `RAT ${s.systems.electrical.ratDeployed ? (s.systems.electrical.ratPowered ? 'POWER' : 'DEPLOYED') : 'STOWED'} · ESS ${s.systems.electrical.acEssPowered ? 'ON' : 'OFF'}`,
  },
  {
    title: 'WINDSHEAR ESCAPE',
    steps: ['TOGA', 'Wings level, pitch 15°', 'Do not change configuration', 'A/THR … TOGA'],
    live: (s) => `WIND ${Math.round(s.windDirDeg)}°/${Math.round(s.windKt)} KT · GS ${Math.round(s.gsKt)} KT`,
  },
];

function QrhTab({ state }: { state: SimState }) {
  const [open, setOpen] = useState(0);
  return (
    <div className="efb-section">
      {QRH.map((item, i) => (
        <div key={item.title} className="efb-qrh">
          <button type="button" className={open === i ? 'is-on' : ''} onClick={() => setOpen(i)}>
            {item.title}
          </button>
          {open === i && (
            <div className="efb-qrh-body">
              <ol>
                {item.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <div className="efb-live">{item.live(state)} · HDG {norm360(state.hdgTrueDeg).toFixed(0)}°</div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function EfbOverlay({ state, send, onClose }: {
  state: SimState;
  send: (cmd: SimCommand) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<EfbTab>('LDG');
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="efb-panel" onClick={(e) => e.stopPropagation()}>
        <header className="efb-head">
          <div>
            <h2>EFB — ELECTRONIC FLIGHT BAG</h2>
            <p>Performance and quick reference (training estimates)</p>
          </div>
          <button type="button" className="overhead-close" onClick={onClose}>CLOSE (C)</button>
        </header>
        <div className="efb-tabs">
          {(['LDG', 'WB', 'QRH'] as const).map((t) => (
            <button key={t} type="button" className={tab === t ? 'is-on' : ''} onClick={() => setTab(t)}>
              {t === 'LDG' ? 'LAND PERF' : t === 'WB' ? 'WEIGHT & BAL' : 'QRH'}
            </button>
          ))}
        </div>
        {tab === 'LDG' && <LdgTab state={state} send={send} />}
        {tab === 'WB' && <WbTab state={state} send={send} />}
        {tab === 'QRH' && <QrhTab state={state} />}
      </div>
    </div>
  );
}
