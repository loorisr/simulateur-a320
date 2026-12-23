import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { utcClock, type SimState } from './core/bus';
import { SCENARIOS } from './core/bus';
import { phaseLabel } from './fmgc/flightPhase';
import type { SimCommand } from './worker/protocol';
import { useSimulation } from './ui/useSimulation';
import { useAlarms } from './ui/useAlarms';
import { useCallouts } from './ui/useCallouts';
import { PFD } from './ui/PFD';
import { ND, type NdMode } from './ui/ND';
import { FMA } from './ui/FMA';
import { FCU } from './ui/FCU';
import { MCDU } from './ui/MCDU';
const FlightMap = lazy(() =>
  import('./ui/map/FlightMap').then((m) => ({ default: m.FlightMap })),
);
import { BottomBar } from './ui/BottomBar';
import { HelpOverlay } from './ui/HelpOverlay';
import { OverheadPanel } from './ui/OverheadPanel';
import { ECAM } from './ui/ecam/ECAM';
import { ScreenPower } from './ui/ScreenPower';
import { MasterWarnings } from './ui/MasterWarnings';
import { ChecklistPanel } from './ui/ChecklistPanel';
import { QuickOverhead } from './ui/QuickOverhead';
import { PedestalAux } from './ui/PedestalAux';
import { EvacuationView } from './ui/evacuation/EvacuationView';
import { EfbOverlay } from './ui/Efb';
import { InstructorStation } from './ui/InstructorStation';
import { TutorPanel } from './ui/Tutor';
import { Isis } from './ui/Isis';
import { createSnapshot, describeProgress, downloadSnapshot, readSnapshotFile } from './ui/progressSave';

function Warnings({ state }: { state: SimState }) {
  const items: Array<{ text: string; tone: string }> = [];
  if (state.time - state.alerts.apOffAt < 6 && state.alerts.apOffAt > 0) {
    items.push({ text: 'AP OFF', tone: 'danger' });
  }
  if (state.time - state.alerts.athrOffAt < 4 && state.alerts.athrOffAt > 0) {
    items.push({ text: 'A/THR OFF', tone: 'warn' });
  }
  if (state.alerts.message && Date.now() - state.alerts.messageAt < 6000) {
    items.push({ text: state.alerts.message, tone: 'warn' });
  }
  if (state.autolandWarning) items.push({ text: 'AUTOLAND', tone: 'danger' });
  if (state.callout.text && state.time - state.callout.at < 2.5) {
    items.push({ text: state.callout.text, tone: 'callout' });
  }
  if (state.alerts.stall) items.push({ text: 'STALL', tone: 'danger' });
  else if (state.alerts.speedLow) items.push({ text: 'SPEED LOW', tone: 'warn' });
  if (state.alerts.overspeed) items.push({ text: 'OVERSPEED', tone: 'warn' });
  if (state.onGround && state.parkingBrake && state.phase === 'PREFLIGHT') {
    items.push({ text: 'PARKING BRAKE — TOGA AT STANDSTILL', tone: 'warn' });
  }
  if (state.phase === 'DONE' && state.iasKt < 5) {
    items.push({ text: 'ARRIVAL — BRAKE TO STOP', tone: 'ok' });
  }
  if (!state.systems.electrical.dcBusPowered) {
    items.push({ text: 'BATTERIES OFF', tone: 'warn' });
  } else if (!state.systems.electrical.acBusPowered && !state.systems.electrical.acEssPowered) {
    items.push({ text: 'AC BUS OFF', tone: 'warn' });
  } else if (!state.systems.electrical.acBusPowered && state.systems.electrical.ratPowered) {
    items.push({ text: 'RAT — EMERGENCY POWER', tone: 'ok' });
  }
  if (state.systems.apu.fault) items.push({ text: 'APU FAULT', tone: 'danger' });
  if (state.systems.adirs.some((u) => u.mode !== 'OFF' && !u.aligned)) {
    items.push({ text: 'ADIRS ALIGN', tone: 'warn' });
  }
  const persistent =
    items.length > 0
      ? items
      : [
          {
            text:
              state.mcduMessage ||
              `${phaseLabel(state.phase)} · ${state.flightPlan.origin} → ${state.flightPlan.destination} · ${state.tasKt.toFixed(0)} KT`,
            tone: 'info',
          },
        ];

  return (
    <div className="warning-strip">
      {persistent.map((w, i) => (
        <span key={`${w.text}-${i}`} className={`warning-pill ${w.tone}`}>
          {w.text}
        </span>
      ))}
    </div>
  );
}

function FlightData({ state }: { state: SimState }) {
  const tiles = [
    { label: 'PHASE', value: phaseLabel(state.phase), sub: state.scenarioId.toUpperCase() },
    { label: 'NEXT', value: state.nextWpIdent ?? '----', sub: `${Math.round(state.nextWpDistNm)} NM` },
    { label: 'DEST', value: state.flightPlan.destination, sub: `${Math.round(state.distToDestNm)} NM · ${Math.round(state.eteMin)} MIN` },
    { label: 'T/D', value: state.tdDistNm != null ? `${Math.round(state.tdDistNm)} NM` : '---', sub: '3° DESCENT' },
    { label: 'WIND', value: `${Math.round(state.windDirDeg)}°/${Math.round(state.windKt)}`, sub: `OAT ${Math.round(state.oatC)}°C` },
    { label: 'WEIGHT', value: `${(state.grossWeightKg / 1000).toFixed(1)} T`, sub: `N1 ${Math.round(state.n1)}%` },
  ];
  return (
    <div className="flight-data">
      {tiles.map((t) => (
        <div className="data-tile" key={t.label}>
          <span className="data-label">{t.label}</span>
          <span className="data-value">{t.value}</span>
          <span className="data-sub">{t.sub}</span>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const { state, send, error } = useSimulation();
  const [helpOpen, setHelpOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [ndMode, setNdMode] = useState<NdMode>('ROSE');
  const [ndRange, setNdRange] = useState(40);
  const [lsVisible, setLsVisible] = useState(true);
  const [mapOpen, setMapOpen] = useState(false);
  const [miniMapVisible, setMiniMapVisible] = useState(false);
  const [overheadOpen, setOverheadOpen] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [evacViewOpen, setEvacViewOpen] = useState(false);
  const [efbOpen, setEfbOpen] = useState(false);
  const [iosOpen, setIosOpen] = useState(false);
  const [tutorOn, setTutorOn] = useState(false);
  const [side, setSide] = useState<'CAPT' | 'FO'>('CAPT');
  const [saveInfo, setSaveInfo] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const openHelp = useCallback(() => setHelpOpen(true), []);
  useAlarms(state, muted);
  useCallouts(state, muted);

  const stateRef = useRef<SimState | null>(null);
  const keys = useRef(new Set<string>());
  const axesRef = useRef({ pitch: 0, roll: 0, tiller: 0 });
  const helpRef = useRef(helpOpen);
  helpRef.current = helpOpen;
  const mapRef = useRef(mapOpen);
  mapRef.current = mapOpen;
  const overheadRef = useRef(overheadOpen);
  overheadRef.current = overheadOpen;
  const evacRef = useRef(evacViewOpen);
  evacRef.current = evacViewOpen;
  const efbRef = useRef(efbOpen);
  efbRef.current = efbOpen;
  const iosRef = useRef(iosOpen);
  iosRef.current = iosOpen;

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const evacActive = !!state?.systems.emergency.evacuationActive;
  const slidesDeployed = !!state?.systems.emergency.slidesDeployed.some(Boolean);

  useEffect(() => {
    if (evacActive) {
      setEvacViewOpen(true);
      setOverheadOpen(false);
    } else if (slidesDeployed) {
      setEvacViewOpen(true);
    }
  }, [evacActive, slidesDeployed]);

  const flushAxes = useCallback(() => {
    const k = keys.current;
    const up = k.has('ArrowUp') || k.has('KeyW');
    const down = k.has('ArrowDown') || k.has('KeyS');
    const left = k.has('ArrowLeft') || k.has('KeyA');
    const right = k.has('ArrowRight') || k.has('KeyD');
    const pitch = (up ? 1 : 0) - (down ? 1 : 0);
    const roll = (right ? 1 : 0) - (left ? 1 : 0);
    const tiller = (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
    if (
      pitch !== axesRef.current.pitch ||
      roll !== axesRef.current.roll ||
      tiller !== axesRef.current.tiller
    ) {
      axesRef.current = { pitch, roll, tiller };
      send({ type: 'axis', pitch, roll, tiller });
    }
  }, [send]);

  useEffect(() => {
    // Gamepad API: sidestick + throttle lever.
    let raf = 0;
    let lastAxes = { pitch: 0, roll: 0 };
    let lastThrottle: number | null = null;
    let lastButtons: boolean[] = [];
    const dead = (v: number) => (Math.abs(v) < 0.09 ? 0 : v);
    const poll = () => {
      const pads = navigator.getGamepads?.() ?? [];
      const gp = Array.from(pads).find((p): p is Gamepad => !!p && p.connected);
      if (gp) {
        const roll = dead(gp.axes[0] ?? 0);
        const pitch = -dead(gp.axes[1] ?? 0);
        if (Math.abs(pitch - lastAxes.pitch) > 0.03 || Math.abs(roll - lastAxes.roll) > 0.03) {
          lastAxes = { pitch, roll };
          send({ type: 'axis', pitch, roll });
        }
        // A "standard" gamepad (Xbox/PS) has no throttle: axis 3 is the right stick.
        const throttleAxis =
          gp.mapping === 'standard' ? undefined : gp.axes.length > 3 ? gp.axes[3] : gp.axes[2];
        // Throttle levers read -1 fully forward: forward = TOGA.
        const throttleRaw = throttleAxis != null ? (1 - throttleAxis) / 2 : null;
        if (throttleRaw != null) {
          if (lastThrottle == null) lastThrottle = throttleRaw;
          if (Math.abs(throttleRaw - lastThrottle) > 0.03) {
            lastThrottle = throttleRaw;
            send({ type: 'throttle', value: Math.max(0, Math.min(1, throttleRaw)) });
          }
        }
        const buttons = gp.buttons.map((b) => b.pressed);
        const pressed = (i: number) => buttons[i] && !lastButtons[i];
        if (pressed(0)) send({ type: 'ap', button: 'toga' });
        if (buttons[1] !== !!lastButtons[1]) send({ type: 'brake', value: buttons[1] ? 1 : 0 });
        if (pressed(2)) send({ type: 'ap', button: 'athr' });
        if (pressed(3)) send({ type: 'ap', button: 'disconnect' });
        if (pressed(4)) send({ type: 'config', action: 'flapsDown' });
        if (pressed(5)) send({ type: 'config', action: 'flapsUp' });
        if (pressed(9)) send({ type: 'config', action: 'gear' });
        lastButtons = buttons;
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [send]);

  const handleSave = useCallback(() => {
    const s = stateRef.current;
    if (!s) return;
    try {
      const snapshot = createSnapshot(s);
      const fileName = downloadSnapshot(snapshot);
      setSaveInfo(`Saved to ${fileName}`);
    } catch {
      setSaveInfo('Save failed in this browser');
    }
  }, []);

  const handleLoadClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleLoadFile = useCallback(
    async (file: File) => {
      try {
        const snapshot = await readSnapshotFile(file);
        send({ type: 'sim', action: 'loadState', state: snapshot.state, weather: snapshot.weather });
        setSaveInfo(`Loaded ${describeProgress(snapshot)}`);
      } catch (e) {
        setSaveInfo(e instanceof Error ? `Load failed: ${e.message}` : 'Load failed');
      }
    },
    [send],
  );

  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
    };

    const throttleStep = (delta: number) => {
      const s = stateRef.current;
      if (!s) return;
      const next = Math.max(0, Math.min(1, Math.round((Math.max(...s.throttleLevers) + delta) * 100) / 100));
      send({ type: 'throttle', value: next });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (helpRef.current) {
        if (e.code === 'Escape' || e.code === 'KeyH') setHelpOpen(false);
        return;
      }
      const code = e.code;
      if ((e.ctrlKey || e.metaKey) && code === 'KeyS') {
        e.preventDefault();
        handleSave();
        return;
      }
      if (efbRef.current) {
        if (code === 'Escape' || code === 'KeyC') setEfbOpen(false);
        return;
      }
      if (iosRef.current) {
        if (code === 'Escape' || code === 'KeyI') setIosOpen(false);
        return;
      }
      if (evacRef.current) {
        if (code === 'Escape') setEvacViewOpen(false);
        return;
      }
      if (overheadRef.current) {
        if (code === 'Escape' || code === 'KeyO') setOverheadOpen(false);
        return;
      }
      if (checklistOpen && (code === 'Escape' || code === 'KeyK')) {
        setChecklistOpen(false);
        return;
      }
      if (mapRef.current) {
        if (code === 'Escape' || code === 'KeyV') setMapOpen(false);
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'PageUp', 'PageDown'].includes(code)) {
        e.preventDefault();
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE'].includes(code)) {
        keys.current.add(code);
        flushAxes();
        return;
      }

      if (code === 'BracketLeft' || code === 'BracketRight') {
        // Pitch trim wheel: [ nose down, ] nose up (held).
        if (!e.repeat) send({ type: 'trim', direction: code === 'BracketRight' ? 1 : -1 });
        return;
      }

      if (e.repeat) return;

      switch (code) {
        case 'KeyI':
          setIosOpen(true);
          break;
        case 'KeyY':
          setSide((v) => (v === 'CAPT' ? 'FO' : 'CAPT'));
          break;
        case 'Space':
          send({ type: 'ap', button: 'toga' });
          break;
        case 'PageUp':
        case 'Equal':
        case 'NumpadAdd':
          throttleStep(0.08);
          break;
        case 'PageDown':
        case 'Minus':
        case 'NumpadSubtract':
          throttleStep(-0.08);
          break;
        case 'KeyF':
          send({ type: 'config', action: e.shiftKey ? 'flapsUp' : 'flapsDown' });
          break;
        case 'KeyG':
          send({ type: 'config', action: 'gear' });
          break;
        case 'KeyB':
          send({ type: 'brake', value: 1 });
          break;
        case 'KeyX':
          send({ type: 'config', action: 'spoilers' });
          break;
        case 'KeyR':
          send({ type: 'config', action: 'reversers' });
          break;
        case 'KeyP': {
          const s = stateRef.current;
          if (s) send({ type: 'sim', action: s.paused ? 'resume' : 'pause' });
          break;
        }
        case 'KeyZ':
          send({ type: 'ap', button: 'disconnect' });
          break;
        case 'KeyT':
          send({ type: 'ap', button: 'athr' });
          break;
        case 'KeyL':
          setLsVisible((v) => !v);
          break;
        case 'KeyV':
          setMapOpen(true);
          break;
        case 'KeyO':
          setOverheadOpen(true);
          setMapOpen(false);
          break;
        case 'KeyK':
          setChecklistOpen((v) => !v);
          break;
        case 'KeyH':
          setHelpOpen(true);
          break;
        case 'KeyM':
          setMuted((m) => !m);
          break;
        case 'KeyC':
          setEfbOpen((v) => !v);
          break;
        case 'Digit1':
          send({ type: 'sim', action: 'timeScale', value: 1 });
          break;
        case 'Digit2':
          send({ type: 'sim', action: 'timeScale', value: 2 });
          break;
        case 'Digit4':
          send({ type: 'sim', action: 'timeScale', value: 4 });
          break;
        case 'Digit8':
          send({ type: 'sim', action: 'timeScale', value: 8 });
          break;
        default:
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE'].includes(e.code)) {
        keys.current.delete(e.code);
        flushAxes();
      }
      if (e.code === 'KeyB') send({ type: 'brake', value: 0 });
      if (e.code === 'BracketLeft' || e.code === 'BracketRight') send({ type: 'trim', direction: 0 });
    };

    const onBlur = () => {
      keys.current.clear();
      axesRef.current = { pitch: 0, roll: 0, tiller: 0 };
      send({ type: 'axis', pitch: 0, roll: 0, tiller: 0 });
      send({ type: 'brake', value: 0 });
      send({ type: 'trim', direction: 0 });
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [flushAxes, send, mapOpen, overheadOpen, checklistOpen, evacViewOpen, handleSave]);


  if (error) {
    return (
      <div className="boot-error">
        <h1>Simulator unavailable</h1>
        <p>{error}</p>
        <p>Make sure the browser allows Web Workers, then reload the page.</p>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="boot-screen">
        <div className="boot-logo">A320</div>
        <div className="boot-text">Initializing FMGC and ADIRS…</div>
      </div>
    );
  }

  // CAPT displays on AC ESS (ND 1 and MCDU 1 shed on batteries), F/O on AC BUS 2.
  const elec = state.systems.electrical;
  const acEss = elec.acEssPowered;
  const pfdPower = side === 'CAPT' ? acEss : elec.ac2Powered;
  const ndPower = side === 'CAPT' ? acEss && !elec.staticInverterOn : elec.ac2Powered;

  const selectScenario = (scenarioId: string) => {
    send({ type: 'sim', action: 'reset', scenarioId });
    if (scenarioId === 'full') {
      setOverheadOpen(false);
      setChecklistOpen(true);
    }
  };

  return (
    <div className={`app ${state.paused ? 'is-paused' : ''}`}>
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <span>A320</span>
            <small>IFR</small>
          </div>
          <div className="brand-text">
            <strong>FLIGHT DECK</strong>
            <span>procedural simulator</span>
          </div>
        </div>

        <div className="topflight">
          <span className="callsign">SIM 320</span>
          <span className="top-sep" />
          <span>{phaseLabel(state.phase)}</span>
          <span className="top-sep" />
          <span>{utcClock(state)} UTC</span>
          <span className="top-sep" />
          <span>{state.flightPlan.origin} → {state.flightPlan.destination}</span>
          <span className="top-sep" />
          <span className="top-muted">{Math.round(state.altFt)} FT · {Math.round(state.gsKt)} KT</span>
        </div>

        <div className="top-actions">
          <div className="scenario-switch">
            {SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                className={state.scenarioId === sc.id ? 'is-on' : ''}
                onClick={() => selectScenario(sc.id)}
                title={sc.description}
              >
                {sc.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`top-button ${state.paused ? 'is-on' : ''}`}
            onClick={() => send({ type: 'sim', action: state.paused ? 'resume' : 'pause' })}
            title="Pause (P)"
          >
            {state.paused ? 'RESUME' : 'PAUSE'}
          </button>
          <div className="timescale">
            {[1, 2, 4, 8].map((v) => (
              <button
                key={v}
                type="button"
                className={state.timeScale === v ? 'is-on' : ''}
                onClick={() => send({ type: 'sim', action: 'timeScale', value: v })}
              >
                ×{v}
              </button>
            ))}
          </div>
          <button type="button" className={`top-button ${muted ? 'is-on' : ''}`} onClick={() => setMuted((m) => !m)} title="Alarms (M)">
            {muted ? 'MUTED' : 'SOUND'}
          </button>
          <button
            type="button"
            className={`top-button ${mapOpen ? 'is-on' : ''}`}
            onClick={() => { setMapOpen(true); setOverheadOpen(false); }}
            title="Full-screen map (V)"
          >
            MAP
          </button>
          <button
            type="button"
            className={`top-button ${overheadOpen ? 'is-on' : ''}`}
            onClick={() => { setOverheadOpen(true); setMapOpen(false); }}
            title="Overhead panel (O)"
          >
            OVHD
          </button>
          <button
            type="button"
            className={`top-button ${evacViewOpen ? 'is-on' : ''}`}
            onClick={() => setEvacViewOpen(true)}
            title="Evacuation view and control"
          >
            EVAC
          </button>
          <button
            type="button"
            className={`top-button ${checklistOpen ? 'is-on' : ''}`}
            onClick={() => setChecklistOpen((v) => !v)}
            title="Flight checklist (K)"
          >
            CHK
          </button>
          <button
            type="button"
            className={`top-button ${efbOpen ? 'is-on' : ''}`}
            onClick={() => setEfbOpen((v) => !v)}
            title="Electronic flight bag (C)"
          >
            EFB
          </button>
          <button
            type="button"
            className={`top-button ${iosOpen ? 'is-on' : ''}`}
            onClick={() => setIosOpen((v) => !v)}
            title="Instructor station: failures, log, debrief (I)"
          >
            IOS
          </button>
          <button
            type="button"
            className={`top-button ${side === 'FO' ? 'is-on' : ''}`}
            onClick={() => setSide((v) => (v === 'CAPT' ? 'FO' : 'CAPT'))}
            title="Captain / First officer displays (Y)"
          >
            {side === 'CAPT' ? 'CAPT' : 'F/O'}
          </button>
          <button type="button" className="top-button" onClick={handleSave} title="Save progress to a file (Ctrl+S)">
            SAVE
          </button>
          <button
            type="button"
            className="top-button"
            onClick={handleLoadClick}
            title="Load progress from a JSON file"
          >
            LOAD
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void handleLoadFile(file);
            }}
          />
          {saveInfo && (
            <span className="top-muted" title={saveInfo}>
              {saveInfo}
            </span>
          )}
          <button type="button" className="top-button" onClick={() => setHelpOpen(true)} title="Help (H)">
            HELP
          </button>
        </div>
      </header>

      {state.crashed && (
        <div className="crash-banner" role="alert">
          CRASH — {state.crashed} · Choose a scenario or load a save to restart
        </div>
      )}

      <QuickOverhead
        state={state}
        send={send}
        onOverhead={() => { setOverheadOpen(true); setMapOpen(false); }}
      />

      <div className="flight-deck">
        <section className="glareshield">
          <div className="glareshield-wing">
            <span className="glareshield-engraving">MASTER WARNINGS · CAPT</span>
            <MasterWarnings state={state} send={send} />
          </div>

          <div className="glareshield-center">
            <span className="glareshield-engraving">GLARESHIELD · FCU / EFIS</span>
            <ScreenPower on={acEss} label="FCU — NO POWER">
              <FCU
                state={state}
                send={send}
                ndMode={ndMode}
                setNdMode={setNdMode}
                ndRange={ndRange}
                setNdRange={setNdRange}
                lsVisible={lsVisible}
                setLsVisible={setLsVisible}
              />
            </ScreenPower>
          </div>

          <div className="glareshield-wing right">
            <span className="glareshield-engraving">AIRBUS A320 · SIM</span>
            {tutorOn ? (
              <TutorPanel state={state} />
            ) : (
              <div className="glareshield-plaque">
                <strong>A320</strong>
                <span>FLIGHT DECK</span>
                <small>PROCEDURAL TRAINER</small>
              </div>
            )}
          </div>
        </section>

        <main className="cockpit">
          <section className="pfd-column instrument-bay">
            <div className="display-label">
              <span>PFD {side === 'CAPT' ? 1 : 2}</span>
              <small>{side === 'CAPT' ? 'CAPT' : 'F/O'}</small>
            </div>
            <ScreenPower on={pfdPower} label={side === 'CAPT' ? 'AC ESS OFF' : 'AC BUS 2 OFF'}>
              <FMA state={state} />
              <Warnings state={state} />
              <PFD state={state} side={side} ls={lsVisible} />
            </ScreenPower>
            <Isis state={state} />
          </section>

          <section className="nd-column instrument-bay">
            <div className="display-label">
              <span>ND {side === 'CAPT' ? 1 : 2}</span>
              <small>{side === 'CAPT' ? 'CAPT' : 'F/O'} · {ndMode} {ndRange}</small>
            </div>
            <ScreenPower on={ndPower} label={side === 'CAPT' ? 'ND 1 — AC ESS SHED' : 'ND 2 — AC BUS 2 OFF'}>
              <ND state={state} mode={ndMode} rangeNm={ndRange} lsVisible={lsVisible} />
            </ScreenPower>
            <div className="map-tools">
              <button type="button" onClick={() => setMapOpen(true)}>MAP (V)</button>
              <button
                type="button"
                className={miniMapVisible ? 'is-on' : ''}
                onClick={() => setMiniMapVisible((v) => !v)}
              >
                MINI MAP
              </button>
            </div>
            {miniMapVisible && !mapOpen && (
              <Suspense fallback={<div className="map-loading">LOADING MAP…</div>}>
                <FlightMap
                  state={state}
                  send={send}
                  variant="mini"
                  onExpand={() => setMapOpen(true)}
                />
              </Suspense>
            )}
            <FlightData state={state} />
          </section>

          <section className="ecam-column instrument-bay">
            <div className="display-label">
              <span>ECAM</span>
              <small>E/WD · SD</small>
            </div>
            <ECAM state={state} send={send} />
          </section>

          <aside className="side-column instrument-bay">
            {checklistOpen ? (
              <ChecklistPanel
                state={state}
                onClose={() => setChecklistOpen(false)}
                inline
              />
            ) : (
              <>
                <div className="display-label">
                  <span>MCDU</span>
                  <small>FMS 1</small>
                </div>
                <ScreenPower on={acEss && !elec.staticInverterOn} label="MCDU 1 — AC ESS SHED">
                  <MCDU state={state} send={send} />
                </ScreenPower>
                <PedestalAux state={state} send={send} />
              </>
            )}
          </aside>
        </main>

        <div className="pedestal-console">
          <span className="pedestal-mark">PEDESTAL · THRUST · FLAPS · SPEED BRAKE</span>
          <BottomBar state={state} send={send} onHelp={openHelp} />
        </div>
      </div>
      {mapOpen && (
        <div className="map-overlay">
          <Suspense fallback={<div className="map-loading">LOADING MAP…</div>}>
            <FlightMap
              state={state}
              send={send}
              variant="full"
              onClose={() => setMapOpen(false)}
            />
          </Suspense>
        </div>
      )}
      {overheadOpen && (
        <OverheadPanel
          state={state}
          send={send}
          onClose={() => setOverheadOpen(false)}
        />
      )}
      {evacViewOpen && (
        <EvacuationView
          state={state}
          onClose={() => setEvacViewOpen(false)}
          onToggleEvac={() => send({ type: 'system', control: 'evac' })}
        />
      )}
      {efbOpen && (
        <EfbOverlay
          state={state}
          send={send}
          onClose={() => setEfbOpen(false)}
        />
      )}
      {iosOpen && (
        <InstructorStation
          state={state}
          send={send}
          onClose={() => setIosOpen(false)}
          tutorOn={tutorOn}
          onTutorToggle={() => setTutorOn((v) => !v)}
        />
      )}
      <HelpOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
