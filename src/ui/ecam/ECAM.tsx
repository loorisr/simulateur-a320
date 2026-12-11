import { useEffect, useRef, useState } from 'react';
import { flapLabel, type SimState } from '../../core/bus';
import type { SimCommand } from '../../worker/protocol';
import { adirsAligning } from '../../systems/adirs';
import { EcamSynoptic } from './EcamSynoptic';
import { synopticAction } from './synopticActions';

export type SdPage = 'ENG' | 'BLEED' | 'PRESS' | 'ELEC' | 'HYD' | 'FUEL' | 'APU' | 'COND' | 'DOOR' | 'WHEEL' | 'FCTL' | 'CRUISE' | 'STATUS';

const PAGE_LABEL: Record<SdPage, string> = {
  ENG: 'ENG',
  BLEED: 'BLEED',
  PRESS: 'PRESS',
  ELEC: 'ELEC',
  HYD: 'HYD',
  FUEL: 'FUEL',
  APU: 'APU',
  COND: 'COND',
  DOOR: 'DOOR',
  WHEEL: 'WHEEL',
  FCTL: 'F/CTL',
  CRUISE: 'CRUISE',
  STATUS: 'STATUS',
};

function Row({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'warn' | 'off' }) {
  return (
    <div className="ecam-row">
      <span>{label}</span>
      <b className={tone ?? ''}>{value}</b>
    </div>
  );
}

export function ECAM({ state, send }: { state: SimState; send: (cmd: SimCommand) => void }) {
  const [page, setPage] = useState<SdPage>('ELEC');
  const autoRef = useRef('');
  const e = state.systems.electrical;
  const apu = state.systems.apu;
  const fuel = state.systems.fuel;
  const air = state.systems.air;
  const press = state.systems.press;
  const failures = state.systems.failures;
  const emergency = state.systems.emergency;

  const handleSynoptic = (id: string) => {
    const action = synopticAction(id, state);
    if (!action) return;
    if (action.kind === 'page') setPage(action.page);
    else send(action.command);
  };

  useEffect(() => {
    const auto =
      press.warning
        ? 'PRESS'
        : state.engines.some((eng) => eng.masterOn && !eng.running) || state.systems.engineMode === 'START'
          ? 'ENG'
          : apu.starting
            ? 'APU'
            : !e.acBusPowered
              ? 'ELEC'
              : '';
    if (auto && auto !== autoRef.current) {
      autoRef.current = auto;
      setPage(auto as SdPage);
    }
  }, [apu.starting, e.acBusPowered, state.engines, state.systems.engineMode, press.warning]);

  if (!e.dcBusPowered && !e.dcEssPowered) {
    return (
      <section className="ecam ecam-off">
        <div className="ecam-off-title">ECAM</div>
        <div className="ecam-off-text">DC POWER LOST</div>
        <div className="ecam-off-sub">BATTERIES OFF — OVERHEAD (O)</div>
      </section>
    );
  }

  const memos: Array<{ text: string; tone: string }> = [];
  if (apu.starting) memos.push({ text: 'APU START', tone: 'warn' });
  else if (apu.available) memos.push({ text: 'APU AVAIL', tone: 'ok' });
  if (apu.fault) memos.push({ text: 'APU FAULT', tone: 'danger' });
  if (apu.bleedOn) memos.push({ text: 'APU BLEED', tone: 'ok' });
  if (adirsAligning(state)) memos.push({ text: 'ADIRS ALIGN', tone: 'warn' });
  if (state.parkingBrake) memos.push({ text: 'PARK BRK', tone: 'warn' });
  if (state.engines.some((eng) => eng.masterOn && !eng.running)) memos.push({ text: 'ENG START', tone: 'warn' });
  if (!fuel.pumpLeft) memos.push({ text: 'L TK PUMPS', tone: 'warn' });
  if (!fuel.pumpRight) memos.push({ text: 'R TK PUMPS', tone: 'warn' });
  if (state.spoilerArmed) memos.push({ text: 'GND SPLRS ARM', tone: 'ok' });
  if (e.extPwr) memos.push({ text: 'EXT PWR', tone: 'ok' });
  // Phase inhibit memos (simplified Airbus logic).
  if (state.phase === 'TAKEOFF' || state.phase === 'CLIMB') memos.push({ text: 'T.O INHIBIT', tone: 'off' });
  if (state.phase === 'APPROACH' || state.phase === 'DONE') memos.push({ text: 'LDG INHIBIT', tone: 'off' });
  if (air.wingAntiIce) memos.push({ text: 'WING A.ICE', tone: 'ok' });
  if (air.engAntiIce1 || air.engAntiIce2) memos.push({ text: 'ENG A.ICE', tone: 'ok' });
  if (e.loadShedActive) memos.push({ text: 'LOAD SHED', tone: 'warn' });
  if (state.systems.warnings.emerCancActive) memos.push({ text: 'EMER CANC', tone: 'warn' });
  if (state.holdActive && state.holdIdent) memos.push({ text: `HOLD ${state.holdIdent}`, tone: 'warn' });
  if (state.runwayCond === 'CONTAMINATED') memos.push({ text: 'RWY CONTAMINATED', tone: 'warn' });
  if (state.tawsAlert) memos.push({ text: state.tawsAlert, tone: 'danger' });
  if (state.tcasAlert) memos.push({ text: state.tcasAlert, tone: state.tcasRaCmd ? 'danger' : 'warn' });
  if (state.tcasRaCmd) memos.push({ text: state.tcasRaCmd === 'CLIMB' ? 'RA CLIMB' : 'RA DESCEND', tone: 'danger' });

  const alerts: Array<{ text: string; tone: string }> = state.systems.warnings.items
    .filter((item) => item.severity !== 'advisory')
    .map((item) => ({
      text: item.text,
      tone: item.severity === 'warning' ? 'danger' : 'warn',
    }));
  if (!air.pack1 && !air.pack2) memos.push({ text: 'PACKS OFF', tone: 'warn' });
  if (failures.apuFire) memos.push({ text: 'APU FIRE', tone: 'danger' });
  if (failures.cargoSmokeFwd || failures.cargoSmokeAft) {
    memos.push({ text: 'CARGO SMOKE', tone: 'danger' });
  }
  if (failures.cargoDischargeFwd) {
    memos.push({ text: `HALON FWD ${Math.ceil(failures.cargoSuppressTimerFwd)} s`, tone: 'ok' });
  }
  if (failures.cargoDischargeAft) {
    memos.push({ text: `HALON AFT ${Math.ceil(failures.cargoSuppressTimerAft)} s`, tone: 'ok' });
  }
  if (emergency.slidesDeployed.some(Boolean)) {
    memos.push({ text: `SLIDE ${emergency.slidesDeployed.filter(Boolean).length} DEP`, tone: 'warn' });
  }
  if (emergency.evacuationActive) memos.push({ text: 'EVAC', tone: 'danger' });
  if (state.systems.electrical.ratDeployed) {
    memos.push({
      text: state.systems.electrical.ratPowered ? 'RAT POWER' : 'RAT DEPLOYED',
      tone: state.systems.electrical.ratPowered ? 'ok' : 'warn',
    });
  }

  const n1 = (i: number) => Math.round(state.engines[i].n1);
  const egt = (i: number) => Math.round(state.engines[i].egtC);
  const ff = (i: number) => Math.round(state.engines[i].fuelFlowKgH);
  const n1Cmd = Math.round(state.n1Cmd);
  const gwT = (state.grossWeightKg / 1000).toFixed(1);
  const tatC = Math.round(state.oatC * (1 + 0.2 * state.mach * state.mach));
  const slatLabel =
    state.flaps === 0
      ? '0'
      : state.flaps === 1
        ? '1'
        : state.flaps === 2
          ? '2'
          : state.flaps === 3
            ? '3'
            : 'FULL';

  const sd = () => {
    switch (page) {
      case 'ELEC':
        return (
          <>
            <Row label="BAT 1" value={`${e.bat1 ? `${Math.round(e.batteryVoltage)} V ${e.bat1Ah.toFixed(1)} Ah` : 'OFF'}`} tone={e.bat1 ? 'ok' : 'off'} />
            <Row label="BAT 2" value={`${e.bat2 ? `${Math.round(e.batteryVoltage)} V ${e.bat2Ah.toFixed(1)} Ah` : 'OFF'}`} tone={e.bat2 ? 'ok' : 'off'} />
            <Row label="EXT PWR" value={!e.extPwrAvailable ? 'NA' : e.extPwr ? 'ON' : 'AVAIL'} tone={e.extPwr ? 'ok' : 'off'} />
            <Row label="GEN 1" value={e.gen1Powered ? 'ONLINE' : e.gen1 ? 'ON' : 'OFF'} tone={e.gen1Powered ? 'ok' : 'off'} />
            <Row label="GEN 2" value={e.gen2Powered ? 'ONLINE' : e.gen2 ? 'ON' : 'OFF'} tone={e.gen2Powered ? 'ok' : 'off'} />
            <Row label="APU GEN" value={e.apuGenPowered ? 'ONLINE' : apu.genOn ? 'ON' : 'OFF'} tone={e.apuGenPowered ? 'ok' : 'off'} />
            <Row label="AC BUS" value={e.acBusPowered ? '115 V · 400 Hz' : 'OFF'} tone={e.acBusPowered ? 'ok' : 'off'} />
            <Row label="DC BUS" value={e.dcBusPowered ? '28 V' : 'OFF'} tone={e.dcBusPowered ? 'ok' : 'off'} />
            <Row
              label="RAT / EMER GEN"
              value={e.ratDeployed ? (e.ratPowered ? 'DEPLOYED · ONLINE' : 'DEPLOYED') : 'STOWED'}
              tone={e.ratPowered ? 'ok' : e.ratDeployed ? 'warn' : 'off'}
            />
            <Row
              label="ESS BUSES"
              value={e.acEssPowered ? (e.dcEssPowered ? '115 V · 28 V' : '115 V · DC OFF') : e.dcEssPowered ? 'DC 28 V' : 'OFF'}
              tone={e.acEssPowered || e.dcEssPowered ? 'ok' : 'off'}
            />
            <Row label="LOAD SHED" value={e.loadShedActive ? 'ACTIVE' : 'NORMAL'} tone={e.loadShedActive ? 'warn' : 'ok'} />
            <Row label="STAT INV" value={e.staticInverterOn ? 'FEEDING AC ESS' : 'OFF'} tone={e.staticInverterOn ? 'warn' : 'off'} />
          </>
        );
      case 'APU':
        return (
          <>
            <Row label="MASTER" value={apu.masterOn ? 'ON' : 'OFF'} tone={apu.masterOn ? 'ok' : 'off'} />
            <Row label="APU FIRE" value={failures.apuFire ? 'FIRE' : 'CLEAR'} tone={failures.apuFire ? 'warn' : 'ok'} />
            <Row label="STATUS" value={apu.available ? 'AVAILABLE' : apu.starting ? 'STARTING' : 'OFF'} tone={apu.available ? 'ok' : apu.starting ? 'warn' : 'off'} />
            <Row label="N" value={`${Math.round(apu.rpm)} %`} />
            <Row label="EGT" value={`${Math.round(apu.egtC)} °C`} tone={apu.egtC > 600 ? 'warn' : undefined} />
            <Row label="FLOW" value={`${Math.round(apu.fuelFlowKgH)} kg/h`} />
            <Row label="BLEED" value={apu.bleedOn ? 'ON' : 'OFF'} tone={apu.bleedOn ? 'ok' : 'off'} />
            <Row label="GEN" value={apu.genOn ? 'ON' : 'OFF'} tone={apu.genOn ? 'ok' : 'off'} />
            <Row label="TIMER" value={`${Math.round(apu.startTimer)} / 50 s`} />
          </>
        );
      case 'ENG':
        return (
          <>
            <Row label="MODE" value={state.systems.engineMode} tone={state.systems.engineMode === 'START' ? 'warn' : 'ok'} />
            <Row label="MASTER 1 / 2" value={`${state.engines[0].masterOn ? 'ON' : 'OFF'} / ${state.engines[1].masterOn ? 'ON' : 'OFF'}`} />
            <Row label="ENG 1 N1 / N2" value={`${n1(0)} / ${Math.round(state.engines[0].n2)} %`} tone={state.engines[0].running ? 'ok' : 'off'} />
            <Row label="ENG 1 EGT / FF" value={`${egt(0)}°C / ${ff(0)}`} />
            <Row label="ENG 2 N1 / N2" value={`${n1(1)} / ${Math.round(state.engines[1].n2)} %`} tone={state.engines[1].running ? 'ok' : 'off'} />
            <Row label="ENG 2 EGT / FF" value={`${egt(1)}°C / ${ff(1)}`} />
            <Row
              label="OIL 1 PRESS / TEMP"
              value={`${Math.round(state.engines[0].oilPressurePsi)} PSI / ${Math.round(state.engines[0].oilTempC)} °C`}
              tone={state.engines[0].running && state.engines[0].oilPressurePsi < 20 ? 'warn' : 'ok'}
            />
            <Row
              label="OIL 2 PRESS / TEMP"
              value={`${Math.round(state.engines[1].oilPressurePsi)} PSI / ${Math.round(state.engines[1].oilTempC)} °C`}
              tone={state.engines[1].running && state.engines[1].oilPressurePsi < 20 ? 'warn' : 'ok'}
            />
            <Row
              label="VIBRATION 1 / 2"
              value={`${state.engines[0].vibration.toFixed(2)} / ${state.engines[1].vibration.toFixed(2)}`}
              tone={Math.max(state.engines[0].vibration, state.engines[1].vibration) > 0.8 ? 'warn' : 'ok'}
            />
            <Row
              label="ENG 1 / 2 FIRE"
              value={`${failures.engineFire[0] ? 'FIRE' : 'CLEAR'} / ${failures.engineFire[1] ? 'FIRE' : 'CLEAR'}`}
              tone={failures.engineFire.some(Boolean) ? 'warn' : 'ok'}
            />
            <Row label="START VALVE" value={`${state.engines[0].startValveOpen ? 'OPEN' : 'CLOSED'} / ${state.engines[1].startValveOpen ? 'OPEN' : 'CLOSED'}`} />
            <Row label="START TIMER" value={`${Math.round(state.engines[0].startTimer)} / ${Math.round(state.engines[1].startTimer)} s`} />
          </>
        );
      case 'COND': {
        return (
          <>
            <Row label="PACK 1 / 2" value={`${air.pack1 ? 'ON' : 'OFF'} / ${air.pack2 ? 'ON' : 'OFF'}`} tone={air.pack1 || air.pack2 ? 'ok' : 'off'} />
            <Row label="FLOW" value={air.packFlow} />
            <Row label="AIR SUPPLY" value={air.supply ? 'BLEED OK' : 'NO BLEED'} tone={air.supply ? 'ok' : 'warn'} />
            <Row label="DUCT" value={`${Math.round(air.ductTempC)} °C`} />
            <Row
              label="PACK 1 VALVE / OUT"
              value={`${state.systems.electrical.acBusPowered && air.supply && air.pack1 ? 'OPEN' : 'CLOSED'} / ${Math.round(air.pack1OutC)} °C`}
              tone={air.pack1 ? 'ok' : 'off'}
            />
            <Row
              label="PACK 2 VALVE / OUT"
              value={`${state.systems.electrical.acBusPowered && air.supply && air.pack2 ? 'OPEN' : 'CLOSED'} / ${Math.round(air.pack2OutC)} °C`}
              tone={air.pack2 ? 'ok' : 'off'}
            />
            <Row label="COCKPIT" value={`${Math.round(air.cockpitC)} → ${Math.round(air.targetCockpitC)} °C`} tone={Math.abs(air.cockpitC - air.targetCockpitC) < 1 ? 'ok' : 'warn'} />
            <Row label="CABIN FWD" value={`${Math.round(air.cabinFwdC)} → ${Math.round(air.targetCabinFwdC)} °C`} tone={Math.abs(air.cabinFwdC - air.targetCabinFwdC) < 1 ? 'ok' : 'warn'} />
            <Row label="CABIN AFT" value={`${Math.round(air.cabinAftC)} → ${Math.round(air.targetCabinAftC)} °C`} tone={Math.abs(air.cabinAftC - air.targetCabinAftC) < 1 ? 'ok' : 'warn'} />
            <Row label="HOT AIR 1 / 2" value={`${air.hotAir1 ? 'ON' : 'OFF'} / ${air.hotAir2 ? 'ON' : 'OFF'}`} />
          </>
        );
      }
      case 'PRESS':
        return (
          <>
            <Row label="MODE" value={press.mode} tone={press.mode === 'AUTO' ? 'ok' : 'warn'} />
            <Row label="CABIN ALT" value={`${Math.round(press.cabinAltFt)} ft`} tone={press.warning ? 'warn' : 'ok'} />
            <Row label="TARGET ALT" value={`${Math.round(press.targetCabinAltFt)} ft`} />
            <Row label="DELTA P" value={`${press.deltaPsi.toFixed(1)} PSI`} tone={press.warning ? 'warn' : 'ok'} />
            <Row label="OUTFLOW" value={`${Math.round(press.outflow * 100)} %`} />
            <Row label="X BLEED" value={air.xBleed ? 'OPEN' : 'CLOSED'} tone={air.xBleed ? 'ok' : 'off'} />
            <Row label="ALERT" value={press.warning ? 'CABIN ALT HIGH' : 'NORMAL'} tone={press.warning ? 'warn' : 'ok'} />
          </>
        );
      case 'HYD':
        return (
          <>
            <Row label="GREEN" value={`${Math.round(state.systems.hyd.green.pressurePsi)} PSI · ${state.systems.hyd.green.pumpOn ? 'PUMP ON' : 'OFF'}${state.systems.hyd.green.leak ? ' LEAK' : ''} ${Math.round(state.systems.hyd.green.reservoirPct)}%`} tone={state.systems.hyd.green.pressurePsi > 1000 ? 'ok' : 'warn'} />
            <Row label="BLUE" value={`${Math.round(state.systems.hyd.blue.pressurePsi)} PSI · ${state.systems.hyd.blue.pumpOn ? 'PUMP ON' : 'OFF'}${e.ratPowered ? ' RAT' : ''}${state.systems.hyd.blue.leak ? ' LEAK' : ''}`} tone={state.systems.hyd.blue.pressurePsi > 1000 ? 'ok' : 'warn'} />
            <Row label="YELLOW" value={`${Math.round(state.systems.hyd.yellow.pressurePsi)} PSI · ${state.systems.hyd.yellow.pumpOn ? 'PUMP ON' : 'OFF'}${state.systems.hyd.yellow.leak ? ' LEAK' : ''} ${Math.round(state.systems.hyd.yellow.reservoirPct)}%`} tone={state.systems.hyd.yellow.pressurePsi > 1000 ? 'ok' : 'warn'} />
            <Row label="PTU" value={state.systems.hyd.ptuActive ? 'ACTIVE' : state.systems.hyd.ptuOn ? 'ARMED' : 'OFF'} tone={state.systems.hyd.ptuActive ? 'ok' : 'off'} />
            <Row label="BRAKES" value={`${Math.round(state.systems.hyd.brakePressurePsi)} PSI ACCU ${Math.round(state.systems.hyd.brakeAccuPsi)}`} tone={state.systems.hyd.brakePressurePsi > 500 ? 'ok' : 'warn'} />
            <Row label="BRAKE TEMP" value={`${Math.round(state.systems.hyd.brakeTempC)} °C`} tone={state.systems.hyd.brakeHot ? 'warn' : 'ok'} />
          </>
        );
      case 'BLEED':
        return (
          <>
            <Row
              label="ENG 1"
              value={state.engines[0].running ? `OPEN · ${Math.round(state.engines[0].n1)} %` : 'CLOSED'}
              tone={state.engines[0].running ? 'ok' : 'off'}
            />
            <Row
              label="ENG 2"
              value={state.engines[1].running ? `OPEN · ${Math.round(state.engines[1].n1)} %` : 'CLOSED'}
              tone={state.engines[1].running ? 'ok' : 'off'}
            />
            <Row
              label="APU BLEED"
              value={apu.available ? (apu.bleedOn ? 'OPEN' : 'CLOSED') : 'N/S'}
              tone={apu.bleedOn ? 'ok' : 'off'}
            />
            <Row label="X BLEED" value={air.xBleed ? 'OPEN' : 'CLOSED'} tone={air.xBleed ? 'ok' : 'off'} />
            <Row label="PACK 1 / 2" value={`${air.pack1 ? 'ON' : 'OFF'} / ${air.pack2 ? 'ON' : 'OFF'}`} />
            <Row label="FLOW" value={air.packFlow} />
            <Row label="DUCT TEMP" value={`${Math.round(air.ductTempC)} °C`} />
            <Row label="PRESSURE" value={air.supply ? 'NORMAL' : 'LOW'} tone={air.supply ? 'ok' : 'warn'} />
          </>
        );
      case 'DOOR': {
        const doors = state.systems.doors;
        const openCount = [
          doors.door1L,
          doors.door1R,
          doors.door2L,
          doors.door2R,
          doors.cargoFwd,
          doors.cargoAft,
        ].filter(Boolean).length;
        const doorValue = (open: boolean) => (open ? 'OPEN' : 'CLOSED');
        const doorTone = (open: boolean) => (open ? 'warn' : 'ok');
        return (
          <>
            <Row
              label="DOOR 1L / 1R"
              value={`${doorValue(doors.door1L)} / ${doorValue(doors.door1R)}`}
              tone={doorTone(doors.door1L || doors.door1R)}
            />
            <Row
              label="DOOR 2L / 2R"
              value={`${doorValue(doors.door2L)} / ${doorValue(doors.door2R)}`}
              tone={doorTone(doors.door2L || doors.door2R)}
            />
            <Row
              label="CARGO FWD / AFT"
              value={`${doorValue(doors.cargoFwd)} / ${doorValue(doors.cargoAft)}`}
              tone={doorTone(doors.cargoFwd || doors.cargoAft)}
            />
            <Row
              label="DOORS OPEN"
              value={`${openCount} / 6`}
              tone={openCount > 0 ? 'warn' : 'ok'}
            />
            <Row
              label="LOCK STATUS"
              value={state.onGround ? 'GND — UNLOCKED' : 'FLT — LOCKED'}
              tone={state.onGround ? 'ok' : 'off'}
            />
            <Row
              label="SLIDES ARM / DEP"
              value={`${emergency.slidesArmed.filter(Boolean).length} / ${emergency.slidesDeployed.filter(Boolean).length}`}
              tone={emergency.slidesDeployed.some(Boolean) ? 'warn' : 'ok'}
            />
            <Row
              label="EVACUATION"
              value={emergency.evacuationActive ? 'ACTIVE' : 'OFF'}
              tone={emergency.evacuationActive ? 'warn' : 'off'}
            />
            <Row
              label="CABIN ΔP"
              value={`${state.systems.press.deltaPsi.toFixed(1)} PSI`}
              tone={state.systems.press.deltaPsi > 0.5 ? 'warn' : 'ok'}
            />
          </>
        );
      }
      case 'WHEEL':
        return (
          <>
            <Row label="TRAIN" value={state.gearDown ? 'DOWN' : 'UP'} tone={state.gearDown ? 'ok' : 'off'} />
            <Row label="AUTOBRAKE" value={state.autobrake} tone={state.autobrake === 'OFF' ? 'off' : 'ok'} />
            <Row label="PARK BRAKE" value={state.parkingBrake ? 'ON' : 'OFF'} tone={state.parkingBrake ? 'warn' : 'off'} />
            <Row label="BRAKE PRESS" value={`${Math.round(state.systems.hyd.brakePressurePsi)} PSI`} tone={state.systems.hyd.brakePressurePsi > 500 ? 'ok' : 'warn'} />
            <Row label="BRAKE TEMP" value={`${Math.round(state.systems.hyd.brakeTempC)} °C`} tone={state.systems.hyd.brakeHot ? 'warn' : 'ok'} />
            <Row
              label="REVERSERS"
              value={state.reverserDeployed ? 'DEPLOYED' : 'STOWED'}
              tone={state.reverserDeployed ? 'ok' : 'off'}
            />
          </>
        );
      case 'FCTL':
        return (
          <>
            <Row label="AP" value={state.apStatus} tone={state.apStatus === 'OFF' ? 'off' : 'ok'} />
            <Row label="LAT / VERT" value={`${state.latMode ?? '---'} / ${state.vertMode ?? '---'}`} />
            <Row label="FLAPS" value={`${state.flaps}`} />
            <Row label="SPOILERS" value={`${Math.round(state.spoilers * 100)} %${state.spoilerArmed ? ' · ARMED' : ''}`} />
            <Row label="SPD BRK" value={state.spoilerArmed ? 'ARMED' : 'OFF'} tone={state.spoilerArmed ? 'ok' : 'off'} />
            <Row label="HYD G / B / Y" value={`${Math.round(state.systems.hyd.green.pressurePsi)} / ${Math.round(state.systems.hyd.blue.pressurePsi)} / ${Math.round(state.systems.hyd.yellow.pressurePsi)} PSI`} tone={state.systems.hyd.green.pressurePsi > 1000 ? 'ok' : 'warn'} />
            <Row label="FLIGHT LAWS" value="SIMPLIFIED — SIM" tone="off" />
          </>
        );
      case 'CRUISE':
        return (
          <>
            <Row label="PHASE" value={state.phase} />
            <Row label="ALTITUDE" value={`${Math.round(state.altFt)} ft`} />
            <Row label="IAS / MACH" value={`${Math.round(state.iasKt)} kt / M ${state.mach.toFixed(2)}`} />
            <Row label="GS / TAS" value={`${Math.round(state.gsKt)} / ${Math.round(state.tasKt)} kt`} />
            <Row label="DEST" value={`${state.flightPlan.destination} · ${Math.round(state.distToDestNm)} NM`} />
            <Row label="ETE" value={`${Math.round(state.eteMin)} MIN`} />
            <Row label="T/D" value={state.tdDistNm == null ? '---' : `${Math.round(state.tdDistNm)} NM`} />
            <Row label="WIND" value={`${Math.round(state.windDirDeg)}° / ${Math.round(state.windKt)} kt`} />
            <Row label="SAT" value={`${Math.round(state.oatC)} °C`} />
            <Row label="GW / FOB" value={`${Math.round(state.grossWeightKg / 1000)} t / ${Math.round(state.fuelKg)} kg`} />
          </>
        );
      case 'FUEL':
        return (
          <>
            <Row label="CENTER" value={`${Math.round(fuel.centerKg)} kg`} />
            <Row label="INNER L / R" value={`${Math.round(fuel.innerLeftKg)} / ${Math.round(fuel.innerRightKg)} kg`} />
            <Row label="OUTER L / R" value={`${Math.round(fuel.outerLeftKg)} / ${Math.round(fuel.outerRightKg)} kg`} />
            <Row label="FOB" value={`${Math.round(state.fuelKg)} kg`} tone={state.fuelKg < 1500 ? 'warn' : 'ok'} />
            <Row label="USED" value={`${Math.round(state.fuelUsedKg)} kg`} />
            <Row label="PUMPS L / R / C" value={`${fuel.pumpLeft ? 'ON' : 'OFF'} / ${fuel.pumpRight ? 'ON' : 'OFF'} / ${fuel.pumpCenter ? 'ON' : 'OFF'}`} />
            <Row label="X FEED" value={fuel.xFeed ? 'OPEN' : 'CLOSED'} tone={fuel.xFeed ? 'ok' : 'off'} />
            <Row label="PRESS L / R" value={`${fuel.feedPressureLeft ? 'OK' : 'LOW'} / ${fuel.feedPressureRight ? 'OK' : 'LOW'}`} tone={fuel.feedPressureLeft && fuel.feedPressureRight ? 'ok' : 'warn'} />
            <Row label="FUEL TEMP" value={`${fuel.fuelTempC.toFixed(1)} °C`} tone={fuel.fuelTempC < -35 ? 'warn' : 'ok'} />
            <Row label="EFOB" value={`${Math.round(state.efobKg)} kg`} tone={state.efobKg < 1500 ? 'warn' : 'ok'} />
          </>
        );
      case 'STATUS':
        return (
          <>
            {state.systems.adirs.map((u, i) => (
              <Row
                key={i}
                label={`ADIRS ${i + 1}`}
                value={u.mode === 'OFF' ? 'OFF' : u.aligned ? 'NAV' : `ALIGN ${Math.ceil(u.alignRemaining)} s`}
                tone={u.aligned ? 'ok' : u.mode === 'OFF' ? 'off' : 'warn'}
              />
            ))}
            <Row
              label="ELEC"
              value={
                e.acBusPowered
                  ? 'AC 115 V · DC 28 V'
                  : e.ratPowered
                    ? 'RAT · AC ESS 115 V'
                    : e.acEssPowered
                      ? 'AC ESS 115 V'
                      : e.dcEssPowered
                        ? 'DC ESS 28 V'
                        : 'OFF'
              }
              tone={e.acBusPowered || e.ratPowered ? 'ok' : e.acEssPowered || e.dcEssPowered ? 'warn' : 'off'}
            />
            <Row
              label="HYD G / B / Y"
              value={`${Math.round(state.systems.hyd.green.pressurePsi)} / ${Math.round(state.systems.hyd.blue.pressurePsi)} / ${Math.round(state.systems.hyd.yellow.pressurePsi)} PSI`}
              tone={state.systems.hyd.green.pressurePsi > 1000 ? 'ok' : 'warn'}
            />
            <Row
              label="AIR"
              value={air.supply ? `${air.packFlow} · DUCT ${Math.round(air.ductTempC)} °C` : 'NO BLEED'}
              tone={air.supply ? 'ok' : 'warn'}
            />
            <Row
              label="APU"
              value={failures.apuFire ? 'FIRE' : apu.available ? 'AVAIL' : apu.starting ? 'START' : apu.fault ? 'FAULT' : 'OFF'}
              tone={failures.apuFire || apu.fault ? 'warn' : apu.available ? 'ok' : 'off'}
            />
            <Row
              label="DOORS / CARGO"
              value={Object.values(state.systems.doors).every((v) => !v) ? 'CLOSED' : 'OPEN'}
              tone={Object.values(state.systems.doors).every((v) => !v) ? 'ok' : 'warn'}
            />
            <Row
              label="ENGINES"
              value={state.engines.every((eng) => eng.running) ? '2 RUN' : `${state.engines.filter((eng) => eng.running).length} RUN`}
              tone={state.engines.every((eng) => eng.running) ? 'ok' : 'warn'}
            />
            <Row label="PHASE" value={state.phase} />
            <Row label="AP" value={state.apStatus} />
            <Row label="FUEL" value={`${Math.round(state.fuelKg)} kg`} />
            <Row
              label="ENG FIRE"
              value={failures.engineFire.some(Boolean) ? `ENG ${failures.engineFire[0] ? '1' : '2'}` : 'CLEAR'}
              tone={failures.engineFire.some(Boolean) ? 'warn' : 'ok'}
            />
            <Row
              label="CARGO SMOKE"
              value={
                failures.cargoSmokeFwd || failures.cargoSmokeAft
                  ? `${failures.cargoSmokeFwd ? 'FWD' : ''}${failures.cargoSmokeFwd && failures.cargoSmokeAft ? ' + ' : ''}${failures.cargoSmokeAft ? 'AFT' : ''}`
                  : 'CLEAR'
              }
              tone={failures.cargoSmokeFwd || failures.cargoSmokeAft ? 'warn' : 'ok'}
            />
            <Row
              label="HALON"
              value={
                failures.cargoDischargeFwd || failures.cargoDischargeAft
                  ? `${failures.cargoDischargeFwd ? `FWD ${Math.ceil(failures.cargoSuppressTimerFwd)} s` : ''}${failures.cargoDischargeFwd && failures.cargoDischargeAft ? ' · ' : ''}${failures.cargoDischargeAft ? `AFT ${Math.ceil(failures.cargoSuppressTimerAft)} s` : ''}`
                  : 'OFF'
              }
              tone={failures.cargoDischargeFwd || failures.cargoDischargeAft ? 'ok' : 'off'}
            />
            <Row
              label="SLIDES"
              value={`${emergency.slidesArmed.filter(Boolean).length} ARM / ${emergency.slidesDeployed.filter(Boolean).length} DEP`}
              tone={emergency.slidesDeployed.some(Boolean) ? 'warn' : 'ok'}
            />
            <Row
              label="EVACUATION"
              value={emergency.evacuationActive ? 'ACTIVE' : 'OFF'}
              tone={emergency.evacuationActive ? 'warn' : 'off'}
            />
            <Row label="ALERTS" value={`${state.systems.warnings.items.length} ACTIVE`} tone={state.systems.warnings.items.length ? 'warn' : 'ok'} />
          </>
        );
    }
  };

  return (
    <section className="ecam">
      <div className="ecam-head">
        <span>ECAM</span>
        <span className="ecam-page">E/WD</span>
        <span className="ecam-tat">
          TAT {tatC}°C · SAT {Math.round(state.oatC)}°C · ISA {state.isaDevC >= 0 ? '+' : ''}{state.isaDevC}°
        </span>
        <span className="ecam-fob">FOB {Math.round(state.fuelKg)} kg</span>
      </div>

      <div className="ecam-ewd">
        {[0, 1].map((i) => (
          <div className="ecam-engine" key={i}>
            <div className="ecam-engine-top">
              <span>ENG {i + 1}</span>
              <b className={state.engines[i].running ? 'ok' : 'off'}>
                {state.engines[i].running ? 'RUN' : state.engines[i].startValveOpen ? 'START' : 'OFF'}
              </b>
              {state.engines[i].running && (
                <em className="ecam-engine-state">
                  {state.onGround ? 'AVAIL' : n1(i) < 30 ? 'IDLE' : ''}
                </em>
              )}
              {failures.engineFire[i] && <em className="ecam-fire">FIRE</em>}
              {state.reverserDeployed && <em className="ecam-rev">REV</em>}
            </div>
            <div className="ecam-n1">
              <span>N1</span>
              <div className="ecam-bar">
                <i style={{ width: `${Math.min(100, n1(i))}%` }} />
                <u style={{ left: `${Math.min(100, n1Cmd)}%` }} title={`N1 command ${n1Cmd} %`} />
              </div>
              <b>{n1(i)}%</b>
            </div>
            <div className="ecam-eng-meta">
              <span>EGT {egt(i)}°</span>
              <span>N2 {Math.round(state.engines[i].n2)}%</span>
              <span>FF {ff(i)}</span>
            </div>
          </div>
        ))}
        <div className="ecam-memos">
          {memos.slice(0, 6).map((m) => (
            <span key={m.text} className={`ecam-memo ${m.tone}`}>{m.text}</span>
          ))}
          {alerts.slice(0, 3).map((a) => (
            <span key={a.text} className={`ecam-alert ${a.tone}`}>{a.text}</span>
          ))}
          {memos.length === 0 && alerts.length === 0 && (
            <span className="ecam-memo ok">NORMAL</span>
          )}
        </div>

        <div className="ecam-ewd-foot">
          <span className={`ecam-flap-box ${state.flaps > 0 ? 'is-out' : ''}`}>
            <i>F</i>{flapLabel(state.flaps)}
          </span>
          <span className={`ecam-flap-box ${state.flaps > 0 ? 'is-out' : ''}`}>
            <i>S</i>{slatLabel}
          </span>
          <span>SPD BRK <b>{state.spoilerArmed ? 'ARM' : `${Math.round(state.spoilers * 100)} %`}</b></span>
          <span>N1 CMD <b>{n1Cmd} %</b></span>
          <span>THR <b>{state.thrustRating}</b></span>
          <span>GW <b>{gwT} T</b></span>
        </div>
      </div>

      <div className="ecam-tabs">
        {(Object.keys(PAGE_LABEL) as SdPage[]).map((p) => (
          <button
            key={p}
            type="button"
            className={page === p ? 'is-on' : ''}
            onClick={() => setPage(p)}
          >
            {PAGE_LABEL[p]}
          </button>
        ))}
      </div>
      <div className="ecam-actions">
        <button type="button" title="Clear ECAM cautions for 60 s" onClick={() => send({ type: 'system', control: 'ecamClr' })}>CLR</button>
        <button type="button" title="Recall ECAM warnings" onClick={() => send({ type: 'system', control: 'ecamRcl' })}>RCL</button>
        <button type="button" className={page === 'STATUS' ? 'is-on' : ''} title="Show status page" onClick={() => setPage('STATUS')}>STS</button>
        <button
          type="button"
          className={state.systems.warnings.emerCancActive ? 'is-on danger' : 'danger'}
          title="Cancel emergency audio"
          onClick={() => send({ type: 'system', control: 'emerCanc' })}
        >
          EMER CANC
        </button>
        <button type="button" title="Takeoff configuration test" onClick={() => send({ type: 'system', control: 'toConfig' })}>T.O CONFIG</button>
        {state.systems.warnings.toConfigOk != null && (
          <span className={`ecam-toconfig ${state.systems.warnings.toConfigOk ? 'ok' : 'warn'}`}>
            {state.systems.warnings.toConfigMsg}
          </span>
        )}
      </div>
      <div className="ecam-limits">
        <span>N1 LIM <b className={n1(0) > 100 || n1(1) > 100 ? 'warn' : ''}>{n1(0) > 100 || n1(1) > 100 ? 'EXCEEDED' : '100.5 %'}</b></span>
        <span className="ecam-limits-sep">·</span>
        <span>EGT LIM <b className={egt(0) > 900 || egt(1) > 900 ? 'warn' : ''}>950 °C</b></span>
        <span className="ecam-limits-sep">·</span>
        <span>ILS {state.radio.ilsIdent ?? '--'}{state.radio.ilsCat ? ` CAT ${state.radio.ilsCat}` : ''}{state.radio.ilsGsAngle ? ` ${state.radio.ilsGsAngle.toFixed(1)}°` : ''}</span>
      </div>
      <div className="ecam-sd">
        <div className="ecam-sd-title">
          SD {PAGE_LABEL[page]}
          {page !== 'CRUISE' && <span className="ecam-sd-hint">· CLICKABLE</span>}
        </div>
        <EcamSynoptic page={page} state={state} onAction={handleSynoptic} />
        <div className={`ecam-sd-grid ${page === 'STATUS' || page === 'FUEL' || page === 'ENG' || page === 'COND' || page === 'PRESS' || page === 'HYD' || page === 'BLEED' || page === 'DOOR' || page === 'WHEEL' || page === 'FCTL' || page === 'CRUISE' ? 'is-status' : ''}`}>{sd()}</div>
      </div>
    </section>
  );
}
