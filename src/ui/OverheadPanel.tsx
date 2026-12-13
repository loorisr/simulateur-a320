import type { SimState } from '../core/bus';
import type { SimCommand } from '../worker/protocol';
import type { SystemControl } from '../systems';

interface OverheadProps {
  state: SimState;
  send: (cmd: SimCommand) => void;
  onClose: () => void;
}

interface OhControl {
  id?: SystemControl;
  label: string;
  on?: boolean;
  available?: boolean;
  note?: string;
  variant?: 'button' | 'push' | 'knob' | 'fire';
  tone?: 'green' | 'amber' | 'red';
  knobAngle?: number;
}

interface OhGroup {
  title: string;
  sub?: string;
  controls: OhControl[];
}

export function OverheadPanel({ state, send, onClose }: OverheadProps) {
  const e = state.systems.electrical;
  const apu = state.systems.apu;
  const adirs = state.systems.adirs;
  const fuel = state.systems.fuel;
  const air = state.systems.air;
  const pressSys = state.systems.press;
  const hyd = state.systems.hyd;
  const lights = state.systems.lights;
  const doors = state.systems.doors;
  const failures = state.systems.failures;
  const emergency = state.systems.emergency;
  const fctl = state.systems.fctl;
  const avncs = state.systems.avncs;
  const doorAvailable = state.onGround && state.systems.press.deltaPsi < 0.5;

  const groups: OhGroup[] = [
    {
      title: 'ADIRS',
      sub: 'AIR DATA / INERTIAL',
      controls: adirs.map((unit, i) => ({
        id: `adirs${i + 1}` as SystemControl,
        label: `ADIRS ${i + 1}`,
        on: unit.mode !== 'OFF',
        note:
          unit.mode === 'OFF'
            ? 'OFF'
            : unit.aligned
              ? 'NAV'
              : `ALIGN ${Math.ceil(unit.alignRemaining)} s`,
        variant: 'knob',
        knobAngle: unit.mode === 'OFF' ? -55 : 0,
      })),
    },
    {
      title: 'ADR / IR',
      sub: 'PUSHBUTTONS · SWITCHING · PROBE HEAT',
      controls: [
        ...state.airData.adr.map((a, i) => ({
          id: `adr${i + 1}` as SystemControl,
          label: `ADR ${i + 1}`,
          on: a.on,
          note: !a.on ? 'OFF' : a.fault ? 'FAULT' : a.valid ? 'ON' : 'NO PWR',
          tone: a.fault ? ('amber' as const) : undefined,
        })),
        ...state.airData.ir.map((r, i) => ({
          id: `ir${i + 1}` as SystemControl,
          label: `IR ${i + 1}`,
          on: r.on,
          note: !r.on ? 'OFF' : r.fault ? 'FAULT' : r.valid ? 'ON' : 'NOT ALIGNED',
          tone: r.fault ? ('amber' as const) : undefined,
        })),
        { id: 'airDataSel', label: 'AIR DATA', on: state.airData.airDataSel !== 'NORM', note: state.airData.airDataSel.replace('_', ' ON '), variant: 'knob', knobAngle: state.airData.airDataSel === 'CAPT_3' ? -55 : state.airData.airDataSel === 'FO_3' ? 55 : 0 },
        { id: 'attHdgSel', label: 'ATT HDG', on: state.airData.attHdgSel !== 'NORM', note: state.airData.attHdgSel.replace('_', ' ON '), variant: 'knob', knobAngle: state.airData.attHdgSel === 'CAPT_3' ? -55 : state.airData.attHdgSel === 'FO_3' ? 55 : 0 },
        { id: 'probeHeat', label: 'PROBE/WINDOW HEAT', on: state.airData.probeHeatOn, note: state.airData.probeHeatOn ? 'ON' : state.airData.probeHeatActive ? 'AUTO · HEATING' : 'AUTO' },
      ],
    },
    {
      title: 'APU / FIRE',
      sub: 'AUXILIARY POWER UNIT',
      controls: [
        { id: 'apuMaster', label: 'APU MASTER', on: apu.masterOn },
        { id: 'apuStart', label: 'APU START', on: apu.starting, note: apu.starting ? 'START' : 'PUSH', variant: 'push', tone: 'amber' },
        { id: 'apuGen', label: 'APU GEN', on: apu.genOn },
        { id: 'apuBleed', label: 'APU BLEED', on: apu.bleedOn },
        {
          id: 'fireTest',
          label: 'FIRE TEST',
          on: state.time < state.systems.warnings.fireTestUntil,
          note: 'TEST',
          variant: 'fire',
          tone: 'red',
        },
        {
          id: 'apuFireHandle',
          label: 'APU FIRE',
          on: failures.apuFire,
          available: failures.apuFire,
          note: failures.apuFire ? 'DISCH' : 'NO FIRE',
          variant: 'fire',
          tone: 'red',
        },
        {
          id: 'eng1FireHandle',
          label: 'ENG 1 FIRE',
          on: failures.engineFire[0],
          available: failures.engineFire[0],
          note: failures.engineFire[0] ? 'DISCH' : 'NO FIRE',
          variant: 'fire',
          tone: 'red',
        },
        {
          id: 'eng2FireHandle',
          label: 'ENG 2 FIRE',
          on: failures.engineFire[1],
          available: failures.engineFire[1],
          note: failures.engineFire[1] ? 'DISCH' : 'NO FIRE',
          variant: 'fire',
          tone: 'red',
        },
      ],
    },
    {
      title: 'ELEC',
      sub: 'ELECTRICAL POWER',
      controls: [
        { id: 'bat1', label: 'BAT 1', on: e.bat1, note: `${Math.round(e.batteryVoltage)} V ${e.bat1Ah.toFixed(1)} Ah` },
        { id: 'bat2', label: 'BAT 2', on: e.bat2, note: `${Math.round(e.batteryVoltage)} V ${e.bat2Ah.toFixed(1)} Ah` },
        { id: 'extPwr', label: 'EXT PWR', on: e.extPwr, available: e.extPwrAvailable, note: e.extPwrAvailable ? 'AVAIL' : 'N/A' },
        { id: 'gen1', label: 'GEN 1', on: e.gen1, note: e.gen1Powered ? 'ONLINE' : 'OFF' },
        { id: 'gen2', label: 'GEN 2', on: e.gen2, note: e.gen2Powered ? 'ONLINE' : 'OFF' },
        { id: 'busTie', label: 'BUS TIE', on: e.busTie, note: e.busTie ? (e.busTieClosed ? 'AUTO · CLOSED' : 'AUTO') : 'OFF', tone: e.busTie ? undefined : 'amber' },
        { id: 'idg1', label: 'IDG 1', on: e.idgDisc[0], note: e.idgDisc[0] ? 'DISC' : `${Math.round(e.idgOilC[0])} °C`, variant: 'fire', tone: e.idgOilC[0] > 185 ? 'amber' : 'red' },
        { id: 'idg2', label: 'IDG 2', on: e.idgDisc[1], note: e.idgDisc[1] ? 'DISC' : `${Math.round(e.idgOilC[1])} °C`, variant: 'fire', tone: e.idgOilC[1] > 185 ? 'amber' : 'red' },
        { id: 'rat', label: 'RAT', on: e.ratDeployed, note: e.ratPowered ? 'POWER' : e.ratDeployed ? 'DEPLOYED' : 'STOWED', tone: e.ratPowered ? 'green' : e.ratDeployed ? 'amber' : undefined },
      ],
    },
    {
      title: 'HYD',
      sub: 'HYDRAULIC POWER',
      controls: [
        { id: 'hydGreen', label: 'ENG 1 PUMP', on: hyd.green.pumpOn, note: `G ${Math.round(hyd.green.pressurePsi)} PSI${hyd.green.pumpOn && !hyd.green.pumpRunning ? ' FAULT' : ''}` },
        { id: 'hydBlue', label: 'BLUE ELEC PUMP', on: hyd.blue.pumpOn, note: `B ${Math.round(hyd.blue.pressurePsi)} PSI${e.ratPowered ? ' RAT' : ''}` },
        { id: 'blueOvrd', label: 'BLUE PUMP OVRD', on: hyd.blueOvrd, note: hyd.blueOvrd ? 'ON' : 'OFF', tone: 'amber' },
        { id: 'hydYellow', label: 'ENG 2 PUMP', on: hyd.yellow.pumpOn, note: `Y ${Math.round(hyd.yellow.pressurePsi)} PSI${hyd.yellow.pumpOn && !hyd.yellow.pumpRunning ? ' FAULT' : ''}` },
        { id: 'yellowElecPump', label: 'Y ELEC PUMP', on: hyd.yellowElecPump, note: hyd.yellowElecPump ? 'ON' : 'OFF' },
        { id: 'ptu', label: 'PTU', on: hyd.ptuOn, note: hyd.ptuActive ? 'ACTIVE' : !hyd.ptuOn ? 'OFF' : hyd.ptuInhibited ? 'INHIBITED' : 'AUTO', tone: 'amber' },
        { id: 'brakeFans', label: 'BRK FAN', on: hyd.brakeFans, note: `${Math.round(hyd.brakeTempC)} °C` },
        { id: 'antiSkid', label: 'ANTI SKID', on: hyd.antiSkid, note: hyd.antiSkid ? 'ON' : 'OFF — DEGRADE', tone: hyd.antiSkid ? undefined : 'amber' },
        { id: 'hydLeakGreen', label: 'LEAK G', on: hyd.green.leak, note: hyd.green.leak ? `LEAK ${Math.round(hyd.green.reservoirPct)}%` : 'SEALED', tone: 'amber' },
        { id: 'hydLeakBlue', label: 'LEAK B', on: hyd.blue.leak, note: hyd.blue.leak ? `LEAK ${Math.round(hyd.blue.reservoirPct)}%` : 'SEALED', tone: 'amber' },
        { id: 'hydLeakYellow', label: 'LEAK Y', on: hyd.yellow.leak, note: hyd.yellow.leak ? `LEAK ${Math.round(hyd.yellow.reservoirPct)}%` : 'SEALED', tone: 'amber' },
      ],
    },
    {
      title: 'F/CTL',
      sub: 'FLIGHT CONTROL COMPUTERS',
      controls: [
        ...([0, 1] as const).map((i) => ({ id: `elac${i + 1}` as SystemControl, label: `ELAC ${i + 1}`, on: fctl.elac[i], note: fctl.elacOk[i] ? 'ON' : 'FAULT', tone: fctl.elacOk[i] ? undefined : ('amber' as const) })),
        ...([0, 1, 2] as const).map((i) => ({ id: `sec${i + 1}` as SystemControl, label: `SEC ${i + 1}`, on: fctl.sec[i], note: fctl.secOk[i] ? 'ON' : 'FAULT', tone: fctl.secOk[i] ? undefined : ('amber' as const) })),
        ...([0, 1] as const).map((i) => ({ id: `fac${i + 1}` as SystemControl, label: `FAC ${i + 1}`, on: fctl.fac[i], note: fctl.facOk[i] ? 'ON' : 'FAULT', tone: fctl.facOk[i] ? undefined : ('amber' as const) })),
      ],
    },
    {
      title: 'VENT / FAULTS',
      sub: 'AVIONICS VENTILATION · TRAINING FAILURES',
      controls: [
        { id: 'blowerOvrd', label: 'BLOWER', on: avncs.blowerOvrd, note: avncs.blowerOvrd ? 'OVRD' : 'AUTO', tone: 'amber' },
        { id: 'extractOvrd', label: 'EXTRACT', on: avncs.extractOvrd, note: avncs.extractOvrd ? 'OVRD' : 'AUTO', tone: 'amber' },
        { id: 'avionicsSmoke', label: 'AVNCS SMOKE', on: avncs.smoke, note: avncs.smoke ? 'SMOKE' : 'CLEAR', tone: 'amber' },
        { id: 'idg1Fault', label: 'IDG 1 FAULT', on: e.idgFault[0], note: e.idgFault[0] ? 'INJECTED' : 'OFF', tone: 'amber' },
        { id: 'idg2Fault', label: 'IDG 2 FAULT', on: e.idgFault[1], note: e.idgFault[1] ? 'INJECTED' : 'OFF', tone: 'amber' },
      ],
    },
    {
      title: 'FUEL',
      sub: 'FUEL PUMPS',
      controls: [
        { id: 'fuelLeft', label: 'L TK PUMPS', on: fuel.pumpLeft, note: fuel.feedPressureLeft ? 'PRESS OK' : 'LO PR' },
        { id: 'fuelRight', label: 'R TK PUMPS', on: fuel.pumpRight, note: fuel.feedPressureRight ? 'PRESS OK' : 'LO PR' },
        { id: 'fuelCenter', label: 'CTR TK PUMPS', on: fuel.pumpCenter, note: `${Math.round(fuel.centerKg)} KG` },
        { id: 'xFeed', label: 'X FEED', on: fuel.xFeed, note: fuel.xFeed ? 'OPEN' : 'CLOSED' },
      ],
    },
    {
      title: 'ANTI ICE',
      sub: 'WING / ENGINE ANTI ICE',
      controls: [
        { id: 'wingAntiIce', label: 'WING A.ICE', on: air.wingAntiIce, note: air.wingAntiIce ? 'ON +3% FF' : 'OFF', tone: 'amber' },
        { id: 'engAntiIce1', label: 'ENG 1 A.ICE', on: air.engAntiIce1, note: air.engAntiIce1 ? 'ON' : 'OFF' },
        { id: 'engAntiIce2', label: 'ENG 2 A.ICE', on: air.engAntiIce2, note: air.engAntiIce2 ? 'ON' : 'OFF' },
        { id: 'bleedLeakA', label: 'LEAK A', on: air.bleedLeakA, note: air.bleedLeakA ? 'LEAK' : 'SEALED', tone: 'amber' },
        { id: 'bleedLeakB', label: 'LEAK B', on: air.bleedLeakB, note: air.bleedLeakB ? 'LEAK' : 'SEALED', tone: 'amber' },
      ],
    },
    {
      title: 'AIR COND',
      sub: 'PACKS / BLEED',
      controls: [
        { id: 'pack1', label: 'PACK 1', on: air.pack1 },
        { id: 'pack2', label: 'PACK 2', on: air.pack2 },
        { id: 'packFlow', label: 'PACK FLOW', on: air.packFlow !== 'LO', note: air.packFlow },
        { id: 'hotAir1', label: 'HOT AIR 1', on: air.hotAir1 },
        { id: 'hotAir2', label: 'HOT AIR 2', on: air.hotAir2 },
        { id: 'bleed1', label: 'ENG 1 BLEED', on: air.bleed1, note: air.bleed1Open ? 'OPEN' : air.bleed1 ? 'SHUT' : 'OFF' },
        { id: 'bleed2', label: 'ENG 2 BLEED', on: air.bleed2, note: air.bleed2Open ? 'OPEN' : air.bleed2 ? 'SHUT' : 'OFF' },
        { id: 'xBleed', label: 'X BLEED', on: air.xBleedSel !== 'SHUT', note: `${air.xBleedSel} · ${air.xBleed ? 'OPEN' : 'SHUT'}`, variant: 'knob', knobAngle: air.xBleedSel === 'SHUT' ? -55 : air.xBleedSel === 'OPEN' ? 55 : 0 },
        { id: 'ramAir', label: 'RAM AIR', on: pressSys.ramAir, note: pressSys.ramAir ? 'ON' : 'OFF', tone: 'amber' },
      ],
    },
    {
      title: 'EXT LT',
      sub: 'EXTERIOR LIGHTS',
      controls: [
        { id: 'navLight', label: 'NAV', on: lights.nav },
        { id: 'beaconLight', label: 'BEACON', on: lights.beacon },
        { id: 'strobeLight', label: 'STROBE', on: lights.strobe },
        { id: 'landingLight', label: 'LAND', on: lights.landing },
        { id: 'taxiLight', label: 'TAXI', on: lights.taxi },
        { id: 'wingLight', label: 'WING', on: lights.wing },
        { id: 'signsBelts', label: 'SEAT BELTS', on: lights.seatBelts },
        { id: 'signsNoSmoking', label: 'NO SMOKING', on: lights.noSmoking },
      ],
    },
    {
      title: 'PRESS / TEMP',
      sub: 'CABIN PRESSURE / TEMPERATURE',
      controls: [
        { id: 'pressMode', label: 'PRESS MODE', on: pressSys.mode === 'MAN', note: pressSys.mode },
        { id: 'outflowUp', label: 'OUTFLOW +', note: `${Math.round(pressSys.outflow * 100)} %`, variant: 'push' },
        { id: 'outflowDown', label: 'OUTFLOW −', variant: 'push' },
        { id: 'ldgElevDown', label: 'LDG ELEV −', note: `${pressSys.ldgElevAuto ? 'AUTO' : 'MAN'} ${Math.round(pressSys.ldgElevFt)}`, variant: 'push' },
        { id: 'ldgElevUp', label: 'LDG ELEV +', note: `${Math.round(pressSys.ldgElevFt)} FT`, variant: 'push' },
        { id: 'ldgElevAuto', label: 'LDG ELEV AUTO', on: pressSys.ldgElevAuto, note: pressSys.ldgElevAuto ? 'AUTO' : 'MAN' },
        { id: 'tempCockpitDown', label: 'CKPT −', note: `${Math.round(air.targetCockpitC)}°`, variant: 'push' },
        { id: 'tempCockpitUp', label: 'CKPT +', note: `${Math.round(air.targetCockpitC)}°`, variant: 'push' },
        { id: 'tempFwdDown', label: 'FWD −', note: `${Math.round(air.targetCabinFwdC)}°`, variant: 'push' },
        { id: 'tempFwdUp', label: 'FWD +', note: `${Math.round(air.targetCabinFwdC)}°`, variant: 'push' },
        { id: 'tempAftDown', label: 'AFT −', note: `${Math.round(air.targetCabinAftC)}°`, variant: 'push' },
        { id: 'tempAftUp', label: 'AFT +', note: `${Math.round(air.targetCabinAftC)}°`, variant: 'push' },
      ],
    },
    {
      title: 'DOOR / SIGNS',
      sub: 'PASSENGER DOORS / CARGO',
      controls: [
        { id: 'door1L', label: 'PAX 1L', on: doors.door1L, available: doorAvailable, note: doors.door1L ? 'OPEN' : 'CLOSED' },
        { id: 'door1R', label: 'PAX 1R', on: doors.door1R, available: doorAvailable, note: doors.door1R ? 'OPEN' : 'CLOSED' },
        { id: 'door2L', label: 'PAX 2L', on: doors.door2L, available: doorAvailable, note: doors.door2L ? 'OPEN' : 'CLOSED' },
        { id: 'door2R', label: 'PAX 2R', on: doors.door2R, available: doorAvailable, note: doors.door2R ? 'OPEN' : 'CLOSED' },
        { id: 'cargoFwd', label: 'CARGO FWD', on: doors.cargoFwd, available: doorAvailable, note: doors.cargoFwd ? 'OPEN' : 'CLOSED' },
        { id: 'cargoAft', label: 'CARGO AFT', on: doors.cargoAft, available: doorAvailable, note: doors.cargoAft ? 'OPEN' : 'CLOSED' },
        {
          id: 'cargoFwdDisch',
          label: 'CARGO FWD DISCH',
          on: failures.cargoDischargeFwd,
          available: failures.cargoSmokeFwd && !failures.cargoDischargeFwd,
          note: failures.cargoDischargeFwd
            ? `HALON ${Math.ceil(failures.cargoSuppressTimerFwd)} s`
            : failures.cargoSmokeFwd
              ? 'DISCH'
              : 'NO SMOKE',
          variant: 'fire',
          tone: 'red',
        },
        {
          id: 'cargoAftDisch',
          label: 'CARGO AFT DISCH',
          on: failures.cargoDischargeAft,
          available: failures.cargoSmokeAft && !failures.cargoDischargeAft,
          note: failures.cargoDischargeAft
            ? `HALON ${Math.ceil(failures.cargoSuppressTimerAft)} s`
            : failures.cargoSmokeAft
              ? 'DISCH'
              : 'NO SMOKE',
          variant: 'fire',
          tone: 'red',
        },
        { label: 'SEAT BELTS', note: 'N/S', available: false },
        { label: 'NO SMOKING', note: 'N/S', available: false },
      ],
    },
    {
      title: 'SLIDES / EVAC',
      sub: 'PASSENGER SLIDES / EVACUATION',
      controls: [
        {
          id: 'slide1L',
          label: 'SLIDE 1L',
          on: emergency.slidesArmed[0] || emergency.slidesDeployed[0],
          available: state.onGround && !doors.door1L && !emergency.slidesDeployed[0],
          note: emergency.slidesDeployed[0] ? 'DEPLOYED' : emergency.slidesArmed[0] ? 'ARMED' : 'DISARMED',
        },
        {
          id: 'slide1R',
          label: 'SLIDE 1R',
          on: emergency.slidesArmed[1] || emergency.slidesDeployed[1],
          available: state.onGround && !doors.door1R && !emergency.slidesDeployed[1],
          note: emergency.slidesDeployed[1] ? 'DEPLOYED' : emergency.slidesArmed[1] ? 'ARMED' : 'DISARMED',
        },
        {
          id: 'slide2L',
          label: 'SLIDE 2L',
          on: emergency.slidesArmed[2] || emergency.slidesDeployed[2],
          available: state.onGround && !doors.door2L && !emergency.slidesDeployed[2],
          note: emergency.slidesDeployed[2] ? 'DEPLOYED' : emergency.slidesArmed[2] ? 'ARMED' : 'DISARMED',
        },
        {
          id: 'slide2R',
          label: 'SLIDE 2R',
          on: emergency.slidesArmed[3] || emergency.slidesDeployed[3],
          available: state.onGround && !doors.door2R && !emergency.slidesDeployed[3],
          note: emergency.slidesDeployed[3] ? 'DEPLOYED' : emergency.slidesArmed[3] ? 'ARMED' : 'DISARMED',
        },
        {
          id: 'evac',
          label: 'EVAC',
          on: emergency.evacuationActive,
          available: state.onGround,
          note: emergency.evacuationActive ? 'ACTIVE' : 'ARM',
          variant: 'fire',
          tone: 'red',
        },
      ],
    },
  ];

  const press = (control: OhControl) => {
    if (!control.id || control.available === false) return;
    send({ type: 'system', control: control.id });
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
            <p>A320 · overhead panel — live-connected controls</p>
          </div>
          <div className="oh-status-strip">
            <span className={e.acBusPowered ? 'ok' : 'off'}>AC {e.acBusPowered ? '115 V · 400 Hz' : 'OFF'}</span>
            <span className={e.dcBusPowered ? 'ok' : 'off'}>DC {e.dcBusPowered ? '28 V' : 'OFF'}</span>
            <span className={e.batteryVoltage > 20 ? 'ok' : 'off'}>BAT {e.batteryVoltage.toFixed(0)} V</span>
            <span className={apu.available ? 'ok' : apu.starting ? 'warn' : 'off'}>
              APU {apu.available ? 'AVAIL' : apu.starting ? 'START' : 'OFF'}
            </span>
          </div>
          <button type="button" className="overhead-close" onClick={onClose}>CLOSE (O)</button>
        </header>

        <div className="overhead-grid">
          {groups.map((group) => (
            <section className={`oh-group ${group.title === 'SLIDES / EVAC' ? 'is-wide' : ''}`} key={group.title}>
              <h3>
                <span>{group.title}</span>
                {group.sub && <small>{group.sub}</small>}
              </h3>
              <div className={`oh-controls ${group.title === 'PRESS / TEMP' ? 'is-dense' : ''}`}>
                {group.controls.map((control, idx) => {
                  const disabled = !control.id || control.available === false;
                  const variant = control.variant ?? 'button';
                  const tone = control.tone ?? (control.on ? 'green' : 'off');
                  const className = `oh-control ${variant} ${control.on ? 'is-on' : ''} ${disabled ? 'is-disabled' : ''} tone-${tone}`;

                  if (variant === 'knob') {
                    return (
                      <button
                        key={`${group.title}-${control.label}-${idx}`}
                        type="button"
                        className={className}
                        onClick={() => press(control)}
                        disabled={disabled}
                        title={disabled ? 'Not simulated in this phase' : control.label}
                      >
                        <span className="oh-knob">
                          <span className="oh-knob-pointer" style={{ transform: `rotate(${control.knobAngle ?? 0}deg)` }} />
                        </span>
                        <span className="oh-knob-label">{control.label}</span>
                        <small>{control.note ?? (control.on ? 'ON' : 'OFF')}</small>
                      </button>
                    );
                  }

                  return (
                    <button
                      key={`${group.title}-${control.label}-${idx}`}
                      type="button"
                      className={className}
                      onClick={() => press(control)}
                      disabled={disabled}
                      title={disabled ? 'Not simulated in this phase' : control.label}
                    >
                      <span className="oh-lamp" />
                      <span className="oh-label">{control.label}</span>
                      <small>{control.note ?? (control.on ? 'ON' : 'OFF')}</small>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        <div className="oh-fault-strip">
          <span className="oh-fault-title">SIM FAULTS</span>
          {([
            { control: 'apuFire' as SystemControl, label: 'APU FIRE', on: failures.apuFire },
            { control: 'eng1Fire' as SystemControl, label: 'ENG 1 FIRE', on: failures.engineFire[0] },
            { control: 'eng2Fire' as SystemControl, label: 'ENG 2 FIRE', on: failures.engineFire[1] },
            { control: 'cargoFwdSmoke' as SystemControl, label: 'CARGO FWD SMOKE', on: failures.cargoSmokeFwd },
            { control: 'cargoAftSmoke' as SystemControl, label: 'CARGO AFT SMOKE', on: failures.cargoSmokeAft },
          ]).map((fault) => (
            <button
              key={fault.control}
              type="button"
              className={`oh-fault-btn ${fault.on ? 'is-on' : ''} ${fault.control.startsWith('eng') ? 'fire' : 'smoke'}`}
              onClick={() => send({ type: 'system', control: fault.control })}
            >
              <span className="oh-lamp" />
              {fault.label}
            </button>
          ))}
          <small>Fault injection for training · red handles discharge</small>
        </div>

        <footer className="overhead-foot">
          <span>BAT → EXT PWR or APU GEN for the displays. APU BLEED + pumps + ENG MODE START + ENG MASTER to start.</span>
          <span>Doors/cargo: on ground, cabin depressurized only.</span>
        </footer>
      </div>
    </div>
  );
}
