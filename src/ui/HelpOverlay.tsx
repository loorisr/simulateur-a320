interface HelpProps {
  open: boolean;
  onClose: () => void;
}

const KEYS = [
  ['↑ / ↓ or W / S', 'Pitch (attitude / vertical speed)'],
  ['← / → or A / D', 'Roll (bank), ground steering'],
  ['Page ↑ / +', 'Increase thrust'],
  ['Page ↓ / −', 'Reduce thrust'],
  ['F / Shift+F', 'Extend / retract one flap step'],
  ['G', 'Landing gear'],
  ['X', 'Speed brakes'],
  ['R', 'Thrust reversers (on ground)'],
  ['B (held)', 'Brakes'],
  ['Space', 'TOGA (takeoff / go-around)'],
  ['Z', 'Disconnect the AP'],
  ['T', 'A/THR on/off'],
  ['L', 'Show/hide ILS on the ND'],
  ['V', 'Full-screen map (Leaflet)'],
  ['O', 'Overhead panel / systems'],
  ['K', 'Interactive full-flight checklist'],
  ['C', 'Electronic flight bag (perf + QRH)'],
  ['I', 'Instructor station: failures, log, debrief'],
  ['Y', 'Captain / first officer displays (PFD 2 / ND 2)'],
  ['[ / ]', 'Pitch trim nose down / up (DIRECT law, held)'],
  ['Q / E', 'Nosewheel tiller (on ground)'],
  ['P', 'Pause'],
  ['1 / 2 / 4 / 8', 'Simulation speed ×1, ×2, ×4, ×8'],
  ['Ctrl+S', 'Save progress to a file'],
  ['H', 'This help'],
];

export function HelpOverlay({ open, onClose }: HelpProps) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="help-modal" onClick={(e) => e.stopPropagation()}>
        <div className="help-head">
          <div>
            <h2>A320 IFR Trainer</h2>
            <p>A procedural cockpit simulator in the browser.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="help-grid">
          <div>
            <h3>First flight (Takeoff scenario)</h3>
            <ol>
              <li>Push the thrust levers to <b>TOGA</b> (button or Space): the parking brake releases.</li>
              <li>At <b>VR</b>, pull the sidestick gently (↑ or W) to lift off.</li>
              <li>Above 500 ft, engage <b>AP1</b>, then push the ALT knob for a managed climb. Push HDG to switch to <b>NAV</b>.</li>
              <li>Engage <b>A/THR</b> to hold managed speed.</li>
              <li>Set the descent altitude on the FCU, then let the FMGC start the descent at T/D.</li>
              <li>For the approach: set the runway on the MCDU (INIT / ARR RWY) or use the ILS scenario, then <b>APPR</b>.</li>
            </ol>
          </div>
          <div>
            <h3>FCU: push / pull</h3>
            <p>
              Click a window = <b>push</b> (managed mode). Right-click = <b>pull</b> (selected mode).
              The wheel or the −/+ buttons adjust the value. The buttons below each window do the same.
            </p>
            <h3>MCDU</h3>
            <p>
              Type in the scratchpad (or use the on-screen keypad), then click an LSK ‹ / ›.
              F-PLN: type an ident then left LSK to insert it, or right LSK for a DIRECT TO.
              Type <b>DEL</b> then left LSK to delete a waypoint.
              Type <b>FL180</b>, <b>220</b> or <b>FL180/220</b> then left LSK to set an altitude/speed
              constraint on the waypoint (<b>-</b> clears it).
              <b>← →</b> turn the pages of a key, <b>↑ ↓</b> scroll the flight plan: INIT A/B,
              PERF takeoff (V1/VR/V2), perf and approach, F-PLN then DEP/ARR and HOLD.
              ATC COMM shows the METAR/ATIS and weather presets.
              DEP/ARR offers SID/STAR transition fixes to insert.
            </p>
            <h3>Overhead and ECAM</h3>
            <p>
              Dark cockpit: a pushbutton without light is normal; OFF, FAULT or ON show what is not.
              <b> CLR</b> clears one failure, then each affected system, then the STATUS page; <b>RCL</b> recalls them.
              Failures, doors, slides and <b>FAST ALIGN</b> are on the instructor station (I).
            </p>
            <h3>Progress file</h3>
            <p>
              <b>SAVE</b> downloads the whole flight as a JSON file (or press <b>Ctrl+S</b>).
              <b> LOAD</b> reads it back and restores the simulation.
            </p>
            <h3>Scenarios</h3>
            <p>
              The <b>Cruise</b> scenario demonstrates NAV/ALT guidance and automatically starts the
              managed descent at T/D. The <b>ILS Approach</b> scenario starts 10 NM from Roissy 26L with APPR coupled.
            </p>
          </div>
        </div>

        <h3>Controls</h3>
        <div className="keys-grid">
          {KEYS.map(([k, v]) => (
            <div className="key-row" key={k}>
              <kbd>{k}</kbd>
              <span>{v}</span>
            </div>
          ))}
        </div>

        <div className="help-foot">
          <span>Navigation data: OurAirports (public domain). Published ILS frequencies, not NOTAM-maintained.</span>
          <button type="button" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
