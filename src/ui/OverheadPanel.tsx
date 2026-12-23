import type { SimState } from '../core/bus';
import type { SimCommand } from '../worker/protocol';
import type { SystemControl } from '../systems';
import { overheadLights } from './overheadLights';

interface OverheadProps {
  state: SimState;
  send: (cmd: SimCommand) => void;
  onClose: () => void;
}

interface OhControl {
  id: SystemControl;
  label: string;
  /** Korry pushbutton by default. */
  variant?: 'switch' | 'knob' | 'fire' | 'guard' | 'push';
  /** Engraved position (switch, knob) or reading: never a light. */
  note?: string;
  knobAngle?: number;
}

interface OhGroup {
  title: string;
  controls: OhControl[];
  columns?: number;
}

/** Overhead laid out as on the aircraft: three columns, systems flow downwards. */
function overheadColumns(s: SimState): [OhGroup[], OhGroup[], OhGroup[]] {
  const { electrical: e, air, press, lights } = s.systems;
  const pb = (id: SystemControl, label: string): OhControl => ({ id, label });
  const sw = (id: SystemControl, label: string, on: boolean): OhControl => ({ id, label, variant: 'switch', note: on ? 'ON' : 'OFF' });
  const push = (id: SystemControl, label: string, note?: string): OhControl => ({ id, label, note, variant: 'push' });
  const guard = (id: SystemControl, label: string): OhControl => ({ id, label, variant: 'guard' });
  const temp = (zone: 'Cockpit' | 'Fwd' | 'Aft', label: string, c: number) => [
    push(`temp${zone}Down`, `${label} −`, `${Math.round(c)}°`),
    push(`temp${zone}Up`, `${label} +`, `${Math.round(c)}°`),
  ];
  const fireUnit = (n: 1 | 2): OhControl[] => {
    const parts: OhControl[] = [
      { id: `eng${n}FireHandle`, label: `ENG ${n} FIRE`, variant: 'fire' },
      pb(`eng${n}Agent1`, 'AGENT 1'),
      pb(`eng${n}Agent2`, 'AGENT 2'),
    ];
    return parts;
  };

  return [
    [
      {
        title: 'ADIRS',
        columns: 3,
        controls: [
          ...[1, 2, 3].map((i) => pb(`ir${i}` as SystemControl, `IR ${i}`)),
          ...s.systems.adirs.map((u, i): OhControl => ({
            id: `adirs${i + 1}` as SystemControl,
            label: `IR ${i + 1} MODE`,
            variant: 'knob',
            note: u.mode,
            knobAngle: u.mode === 'OFF' ? -55 : 0,
          })),
          ...[1, 2, 3].map((i) => pb(`adr${i}` as SystemControl, `ADR ${i}`)),
        ],
      },
      { title: 'F/CTL', columns: 3, controls: [pb('elac1', 'ELAC 1'), pb('sec1', 'SEC 1'), pb('fac1', 'FAC 1')] },
      { title: 'EVAC', columns: 2, controls: [guard('evac', 'COMMAND')] },
      { title: 'EMER ELEC PWR', columns: 2, controls: [guard('rat', 'RAT & EMER GEN')] },
    ],
    [
      { title: 'FIRE', columns: 9, controls: [...fireUnit(1), { id: 'apuFireHandle', label: 'APU FIRE', variant: 'fire' }, pb('apuAgent', 'AGENT'), push('fireTest', 'TEST'), ...fireUnit(2)] },
      {
        title: 'HYD',
        columns: 6,
        controls: [
          pb('hydGreen', 'GREEN ENG 1'),
          guard('rat', 'RAT MAN ON'),
          pb('hydBlue', 'BLUE ELEC'),
          pb('ptu', 'PTU'),
          pb('hydYellow', 'YELLOW ENG 2'),
          pb('yellowElecPump', 'YELLOW ELEC'),
        ],
      },
      {
        title: 'FUEL',
        columns: 7,
        controls: [
          pb('fuelL1', 'L TK 1'),
          pb('fuelL2', 'L TK 2'),
          pb('fuelC1', 'CTR TK 1'),
          pb('xFeed', 'X FEED'),
          pb('fuelC2', 'CTR TK 2'),
          pb('fuelR1', 'R TK 1'),
          pb('fuelR2', 'R TK 2'),
        ],
      },
      {
        title: `ELEC · BAT ${e.batteryVoltage.toFixed(1)} V`,
        columns: 9,
        controls: [
          pb('bat1', 'BAT 1'),
          pb('bat2', 'BAT 2'),
          guard('idg1', 'IDG 1'),
          pb('gen1', 'GEN 1'),
          pb('apuGen', 'APU GEN'),
          pb('busTie', 'BUS TIE'),
          pb('extPwr', 'EXT PWR'),
          pb('gen2', 'GEN 2'),
          guard('idg2', 'IDG 2'),
        ],
      },
      {
        title: 'AIR COND',
        columns: 9,
        controls: [
          { id: 'packFlow', label: 'PACK FLOW', variant: 'knob', note: air.packFlow, knobAngle: air.packFlow === 'LO' ? -55 : air.packFlow === 'HI' ? 55 : 0 },
          pb('pack1', 'PACK 1'),
          pb('bleed1', 'ENG 1 BLEED'),
          pb('apuBleed', 'APU BLEED'),
          pb('hotAir', 'HOT AIR'),
          { id: 'xBleed', label: 'X BLEED', variant: 'knob', note: air.xBleedSel, knobAngle: air.xBleedSel === 'SHUT' ? -55 : air.xBleedSel === 'OPEN' ? 55 : 0 },
          pb('bleed2', 'ENG 2 BLEED'),
          pb('pack2', 'PACK 2'),
          guard('ramAir', 'RAM AIR'),
        ],
      },
      { title: 'ZONE TEMPERATURE', columns: 6, controls: [...temp('Cockpit', 'CKPT', air.targetCockpitC), ...temp('Fwd', 'FWD', air.targetCabinFwdC), ...temp('Aft', 'AFT', air.targetCabinAftC)] },
      {
        title: 'ANTI ICE · CABIN PRESS',
        columns: 10,
        controls: [
          pb('wingAntiIce', 'WING'),
          pb('engAntiIce1', 'ENG 1'),
          pb('engAntiIce2', 'ENG 2'),
          pb('probeHeat', 'PROBE/WDO'),
          push('ldgElevDown', 'LDG ELEV −', `${Math.round(press.ldgElevFt)} FT`),
          pb('ldgElevAuto', 'LDG ELEV'),
          push('ldgElevUp', 'LDG ELEV +', `${Math.round(press.ldgElevFt)} FT`),
          pb('pressMode', 'MODE SEL'),
          push('outflowUp', 'MAN V/S UP'),
          push('outflowDown', 'MAN V/S DN'),
        ],
      },
      {
        title: 'EXT LT · APU · SIGNS',
        columns: 10,
        controls: [
          sw('strobeLight', 'STROBE', lights.strobe),
          sw('beaconLight', 'BEACON', lights.beacon),
          sw('wingLight', 'WING', lights.wing),
          sw('navLight', 'NAV', lights.nav),
          sw('landingLight', 'LAND', lights.landing),
          sw('taxiLight', 'NOSE', lights.taxi),
          pb('apuMaster', 'APU MASTER'),
          pb('apuStart', 'APU START'),
          sw('signsBelts', 'SEAT BELTS', lights.seatBelts),
          sw('signsNoSmoking', 'NO SMOKING', lights.noSmoking),
        ],
      },
    ],
    [
      { title: 'F/CTL', columns: 2, controls: [pb('elac2', 'ELAC 2'), pb('sec2', 'SEC 2'), pb('sec3', 'SEC 3'), pb('fac2', 'FAC 2')] },
      { title: 'CARGO SMOKE', columns: 2, controls: [guard('cargoFwdDisch', 'FWD AGENT'), guard('cargoAftDisch', 'AFT AGENT')] },
      { title: 'VENTILATION', columns: 2, controls: [pb('blowerOvrd', 'BLOWER'), pb('extractOvrd', 'EXTRACT')] },
      { title: 'MAINTENANCE', columns: 2, controls: [guard('blueOvrd', 'BLUE PUMP OVRD')] },
    ],
  ];
}

export function OverheadPanel({ state, send, onClose }: OverheadProps) {
  const lights = overheadLights(state);

  const renderControl = (control: OhControl) => {
    const variant = control.variant ?? 'pb';
    const lit = lights[control.id] ?? [];
    const status = lit.map((l) => l.text).join(' ') || control.note || 'normal';
    const className = `oh-control ${variant}${control.note === 'ON' ? ' is-up' : ''}${lit.some((l) => l.color === 'red') ? ' is-red' : ''}`;
    return (
      <button
        key={`${control.id}-${control.label}`}
        type="button"
        className={className}
        onClick={() => send({ type: 'system', control: control.id })}
        title={`${control.label}: ${status}`}
        aria-label={`${control.label}: ${status}`}
      >
        <span className="oh-label">{control.label}</span>
        {variant === 'knob' && (
          <span className="oh-knob">
            <span className="oh-knob-pointer" style={{ transform: `rotate(${control.knobAngle ?? 0}deg)` }} />
          </span>
        )}
        {variant === 'switch' && <span className="oh-toggle" />}
        {(variant === 'pb' || variant === 'guard' || variant === 'fire') && (
          <span className="oh-korry">
            {lit.map((l) => (
              <b key={l.text} className={`lit-${l.color}`}>{l.text}</b>
            ))}
          </span>
        )}
        {control.note && <small>{control.note}</small>}
      </button>
    );
  };

  return (
    <div className="overhead-overlay">
      <div className="overhead-panel">
        <span className="oh-screw tl" />
        <span className="oh-screw tr" />
        <span className="oh-screw bl" />
        <span className="oh-screw br" />

        <header className="overhead-head">
          <div>
            <h2>OVERHEAD PANEL</h2>
            <p>Dark cockpit: no light means normal</p>
          </div>
          <button type="button" className="overhead-close" onClick={onClose}>CLOSE (O)</button>
        </header>

        <div className="oh-columns">
          {overheadColumns(state).map((groups, column) => (
            <div className="oh-column" key={column}>
              {groups.map((group) => (
                <section className="oh-group" key={group.title}>
                  <h3>{group.title}</h3>
                  <div className="oh-controls" style={{ gridTemplateColumns: `repeat(${group.columns ?? 3}, minmax(0, 1fr))` }}>
                    {group.controls.map(renderControl)}
                  </div>
                </section>
              ))}
            </div>
          ))}
        </div>

        <footer className="overhead-foot">
          <span>BAT → EXT PWR or APU GEN for the displays. APU BLEED + pumps + ENG MODE START + ENG MASTER to start.</span>
          <span>Doors, slides, failures and FAST ALIGN: instructor station (I).</span>
        </footer>
      </div>
    </div>
  );
}
