/** ECAM alerts and MASTER WARN / MASTER CAUT logic. */

import type { EcamWarning, SimState } from '../core/bus';
import { mcduMessage } from '../core/bus';
import { AGENT_1_DELAY_S, AGENT_2_DELAY_S, APU_LOOP } from './fire';
import { adirsAligning } from './adirs';
import { openDoorLabels } from './doors';
import { IDG_OVHT_C } from './electrical';
import { HYD_LO_PSI } from './hydraulic';
import { EXCESS_CAB_ALT_FT } from './pressurization';
import { fuelLeakDiscrepancyKg, OUTER_XFER_KG } from './fuel';
import { thsForTakeoff } from '../sim/pitchTrim';
import { EGT_REDLINE_C, N1_REDLINE } from '../sim/engines';
import { indicated, rejectedAdrs, sideSources } from './airData';

/** FWC phases where cautions are inhibited (takeoff run / initial climb, landing). */
const INHIBITED_PHASES = new Set([4, 5, 7, 8]);

/**
 * FWC flight phase (FCOM): 1 power on, 2 first engine started, 3 T.O power,
 * 4 above 80 kt, 5 liftoff to 1500 ft, 6 flight, 7 below 800 ft, 8 touchdown
 * to 80 kt, 9 below 80 kt, 10 after the second engine shutdown.
 */
export function computeFwcPhase(s: SimState): number {
  const prev = s.systems.warnings.fwcPhase;
  const engines = s.engines.some((e) => e.running);
  const toThrust = s.thrustRating === 'FLX' || s.thrustRating === 'TOGA';
  const landing = prev >= 6 && prev <= 9;
  if (s.onGround) {
    if (!engines) return prev === 9 || prev === 10 ? 10 : 1;
    if (landing) return s.iasKt >= 80 ? 8 : 9;
    if (toThrust) return s.iasKt >= 80 ? 4 : 3;
    return s.iasKt >= 80 && prev === 4 ? 4 : 2;
  }
  if ((prev <= 5 || prev === 10) && s.radioAltFt < 1500) return 5;
  // Approach below 800 ft RA (gear down: guards against an unset RA).
  if (s.radioAltFt < 800 && s.gearDown && (prev === 6 || prev === 7)) return 7;
  return 6;
}

/** Takeoff configuration checks (T.O CONFIG pushbutton and T.O power). */
export function takeoffConfigFaults(s: SimState): string[] {
  const faults: string[] = [];
  if (s.flaps < 1 || s.flaps > 3) faults.push('CONFIG FLAPS NOT IN T.O CONFIG');
  if (s.spoilers > 0.05) faults.push('CONFIG SPD BRK NOT RETRACTED');
  if (Math.abs(s.thsDeg - thsForTakeoff(s.perf.cgPct)) > 1.5) faults.push('CONFIG PITCH TRIM NOT IN T.O RANGE');
  if (s.parkingBrake) faults.push('CONFIG PARK BRK ON');
  if (s.systems.hyd.brakeTempsC.some((t) => t > 300)) faults.push('BRAKES HOT');
  if (Object.values(s.systems.doors).some(Boolean)) faults.push('DOOR NOT CLOSED');
  return faults;
}

export interface MemoLine {
  text: string;
  done: boolean;
}

/** T.O / LDG memos (cyan when to do, green when done). */
export function memoLines(s: SimState): { title: 'T.O' | 'LDG'; lines: MemoLine[] } | null {
  const phase = s.systems.warnings.fwcPhase;
  const signs = s.systems.lights.seatBelts && s.systems.lights.noSmoking;
  const cabinReady = !Object.values(s.systems.doors).some(Boolean) && s.systems.emergency.slidesArmed.every(Boolean);
  const bothEngines = s.engines.every((e) => e.running);
  // shortcut: shown as soon as both engines run (FCOM: 2 min after the 2nd start) or after T.O CONFIG.
  if (phase === 2 && (bothEngines || s.systems.warnings.toConfigOk !== null)) {
    return {
      title: 'T.O',
      lines: [
        { text: 'AUTO BRK MAX', done: s.autobrake === 'MAX' },
        { text: 'SIGNS ON', done: signs },
        { text: 'CABIN READY', done: cabinReady },
        { text: 'SPLRS ARM', done: s.spoilerArmed },
        { text: 'FLAPS T.O', done: s.flaps >= 1 && s.flaps <= 3 },
        { text: 'T.O CONFIG NORMAL', done: s.systems.warnings.toConfigOk === true },
      ],
    };
  }
  if (phase === 7 || phase === 8 || (phase === 6 && s.gearDown && s.radioAltFt < 2000)) {
    return {
      title: 'LDG',
      lines: [
        { text: 'LDG GEAR DN', done: s.gearDown },
        { text: 'SIGNS ON', done: signs },
        { text: 'CABIN READY', done: cabinReady },
        { text: 'SPLRS ARM', done: s.spoilerArmed || s.spoilers > 0.5 },
        { text: s.flaps === 3 ? 'FLAPS CONF 3' : 'FLAPS FULL', done: s.flaps >= 3 },
      ],
    };
  }
  return null;
}

/**
 * Failures that are only the consequence of another one: [cause, effects].
 * The E/WD shows them as affected systems (*HYD...) next to the cause.
 */
const SECONDARY: Array<[RegExp, RegExp]> = [
  [/^ELEC EMER CONFIG$/, /^(ELEC (STATIC|DC)|FUEL (LO PR|[LRC]\S* TK PUMP)|HYD (BLUE|YELLOW) (LO|PUMP)|AIR |PACK|F\/CTL|NAV (ADR|IR) \d|ANTI ICE (CAPT|F\/O|STBY))/],
  [/^ELEC AC BUS 1 FAULT$/, /^(HYD BLUE (LO|PUMP)|PACK 1 |AIR PACK|FUEL (LO PR|\S+ TK PUMP 1)|F\/CTL|NAV ADR 3)/],
  [/^ELEC AC BUS 2 FAULT$/, /^(PACK 2 |AIR PACK|FUEL (LO PR|\S+ TK PUMP 2)|F\/CTL|NAV ADR 2)/],
  [/^ENG 1 (FAIL|SHUT DOWN|FIRE)$/, /^(HYD GREEN (LO|PUMP)|PACK 1 |FUEL LO PR)/],
  [/^ENG 2 (FAIL|SHUT DOWN|FIRE)$/, /^(HYD YELLOW (LO|PUMP)|PACK 2 |FUEL LO PR)/],
  [/^HYD \S+ SYS LO PR$/, /^(HYD \S+ (LO|PUMP)$|F\/CTL|BRAKES A\/SKID|BRAKE ACCU)/],
  [/^ANTI SKID OFF$/, /^BRAKES A\/SKID/],
  [/^HYD GREEN (RSVR LO|PUMP)$/, /^HYD GREEN (LO|PUMP)$/],
  [/^HYD BLUE (RSVR LO|PUMP)$/, /^HYD BLUE (LO|PUMP)$/],
  [/^HYD YELLOW (RSVR LO|PUMP)$/, /^HYD YELLOW (LO|PUMP)$/],
];

function linkSecondary(items: EcamWarning[]): void {
  for (const [cause, effect] of SECONDARY) {
    const primary = items.find((i) => cause.test(i.text) && !i.primary);
    if (!primary) continue;
    for (const i of items) {
      if (i !== primary && !i.primary && i.severity !== 'warning' && effect.test(i.text)) i.primary = primary.text;
    }
  }
}

/** Alerts handled by the PFD / ND, not by the ECAM procedures. */
const NOT_ECAM = new Set(['TAWS', 'TCAS']);

/** Independent and primary failures on the E/WD: warnings first, then cautions. */
export function ecamFailures(s: SimState): EcamWarning[] {
  return s.systems.warnings.items
    .filter((i) => i.severity !== 'advisory' && !i.primary && !NOT_ECAM.has(i.system))
    .sort((a, b) => Number(b.severity === 'warning') - Number(a.severity === 'warning'));
}

/** Systems affected by the primary failures (*SYS on the E/WD). */
export function affectedSystems(s: SimState): string[] {
  return [...new Set(s.systems.warnings.items.filter((i) => i.primary).map((i) => i.system))];
}

export function collectWarnings(s: SimState): EcamWarning[] {
  const items: EcamWarning[] = [];
  const add = (text: string, severity: EcamWarning['severity'], system: string, actions?: string[]) =>
    items.push(actions && actions.length ? { text, severity, system, actions } : { text, severity, system });
  const e = s.systems.electrical;
  const hyd = s.systems.hyd;
  const air = s.systems.air;
  const press = s.systems.press;
  const fctl = s.systems.fctl;
  const airborne = !s.onGround;
  const engineRunning = s.engines.some((x) => x.running);
  // Action lines disappear once done.
  const leverIdle = (n: number) => (s.throttleLevers[n - 1] < 0.05 ? [] : [`THR LEVER ${n}..............IDLE`]);
  const drill = s.systems.failures.fireDrill;

  if (s.time < s.systems.warnings.fireTestUntil) add('FIRE TEST', 'warning', 'FIRE');

  // ELEC
  if (airborne && !e.ac1Powered && !e.ac2Powered) {
    add('ELEC EMER CONFIG', 'warning', 'ELEC', [
      ...(e.ratDeployed ? [] : ['EMER ELEC PWR......MAN ON']),
      ...(e.gen1 && e.gen2 ? ['GEN 1+2.........OFF THEN ON'] : []),
      'FAC 1.............OFF THEN ON',
    ]);
  } else if (!e.acBusPowered && !e.acEssPowered) {
    add('AC BUS OFF', 'warning', 'ELEC');
  }
  if (e.acBusPowered && !e.ac1Powered) add('ELEC AC BUS 1 FAULT', 'caution', 'ELEC', e.busTie ? [] : ['BUS TIE.................AUTO']);
  if (e.acBusPowered && !e.ac2Powered) add('ELEC AC BUS 2 FAULT', 'caution', 'ELEC', e.busTie ? [] : ['BUS TIE.................AUTO']);
  if (!e.dcBusPowered && !e.dcEssPowered) add('DC BUS OFF', 'warning', 'ELEC');
  if (!e.dcEssPowered && e.dcBusPowered) add('ELEC DC ESS BUS FAULT', 'caution', 'ELEC');
  if (e.staticInverterOn) add('ELEC STATIC INV ON', 'caution', 'ELEC');
  s.engines.forEach((eng, i) => {
    const gen = i === 0 ? e.gen1 : e.gen2;
    if (eng.running && !gen && !e.idgDisc[i]) add(`GEN ${i + 1} OFF`, 'caution', 'ELEC', [`GEN ${i + 1}......................ON`]);
    if (eng.running && e.idgDisc[i]) add(`ELEC GEN ${i + 1} FAULT`, 'caution', 'ELEC', airborne ? ['APU (IF AVAIL)........START'] : []);
    if (!e.idgDisc[i] && e.idgOilC[i] > IDG_OVHT_C) {
      add(`ELEC IDG ${i + 1} OIL OVHT`, 'caution', 'ELEC', [`IDG ${i + 1}......................DISC`]);
    }
  });
  if (e.galyShed) add('ELEC GALY & CAB SHED', 'advisory', 'ELEC');

  // CAB PR
  if (press.cabinAltFt > EXCESS_CAB_ALT_FT && airborne) {
    add('CAB PR EXCESS CAB ALT', 'warning', 'PRESS', [
      'CREW OXY MASKS.........USE',
      'SIGNS......................ON',
      ...(s.altFt > 10000 ? ['DESCENT.................INITIATE', 'MAX FL......100/MEA'] : []),
      ...(press.paxOxy ? [] : ['PAX OXY MASKS......MAN ON']),
    ]);
  }
  if (press.safetyValve && press.deltaPsi > 0) add('CAB PR SAFETY VALVE OPEN', 'caution', 'PRESS', ['MODE SEL.................MAN', 'MAN V/S CTL......AS RQRD']);
  if (s.onGround && press.deltaPsi > 0.5 && !s.engines.some((x) => x.running)) add('CAB PR EXCESS RESIDUAL PR', 'warning', 'PRESS');
  if (press.mode === 'AUTO' && !press.ldgElevAuto && airborne) add('CAB PR LDG ELEV MAN', 'advisory', 'PRESS');

  // F/CTL
  if (airborne && fctl.law === 'ALTN') add('F/CTL ALTN LAW', 'caution', 'F/CTL', ['MAX SPEED..........320/.77']);
  if (airborne && fctl.law === 'DIRECT') add('F/CTL DIRECT LAW', 'caution', 'F/CTL', ['MAX SPEED..........320/.77', 'MAN PITCH TRIM.........USE', 'SPD BRK........DO NOT USE']);
  if (fctl.law === 'MECH') add('F/CTL MECH BACKUP', 'warning', 'F/CTL', ['MAN PITCH TRIM.........USE']);
  // Computer faults are reported once the aircraft has AC power (ECAM alive).
  const fctlMonitored = airborne || e.acBusPowered;
  fctl.elacOk.forEach((ok, i) => {
    if (!ok && fctlMonitored) add(`F/CTL ELAC ${i + 1} FAULT`, 'caution', 'F/CTL', fctl.elac[i] ? [] : [`ELAC ${i + 1}.......OFF THEN ON`]);
  });
  fctl.secOk.forEach((ok, i) => {
    if (!ok && fctlMonitored) add(`F/CTL SEC ${i + 1} FAULT`, 'caution', 'F/CTL', fctl.sec[i] ? [] : [`SEC ${i + 1}........OFF THEN ON`]);
  });
  if (!fctlMonitored) {
    // ECAM not powered: nothing to report.
  } else if (!fctl.facOk[0] && !fctl.facOk[1]) add('F/CTL FAC 1+2 FAULT', 'caution', 'F/CTL', ['FAC 1+2.....OFF THEN ON']);
  else fctl.facOk.forEach((ok, i) => {
    if (!ok) add(`F/CTL FAC ${i + 1} FAULT`, 'caution', 'F/CTL', fctl.fac[i] ? [] : [`FAC ${i + 1}........OFF THEN ON`]);
  });
  if (fctl.alphaFloor) add('A.FLOOR', 'advisory', 'AUTO FLT');

  // NAV / air data
  const ad = s.airData;
  const unreliable = [
    'AP.......................OFF',
    'A/THR....................OFF',
    'FD.......................OFF',
    s.altFt < 10000 ? 'PITCH/THR..........15°/TOGA' : 'PITCH/THR...........5°/CLB',
    'UNRELIABLE SPD PROC....APPLY',
  ];
  if (ad.disagree) add('NAV ADR DISAGREE', 'caution', 'NAV', unreliable);
  const capt = sideSources(s, 'CAPT').adr;
  const fo = sideSources(s, 'FO').adr;
  if (
    !ad.disagree &&
    airborne &&
    ad.adr[capt].valid &&
    ad.adr[fo].valid &&
    Math.abs(indicated(s, ad.adr[capt]) - indicated(s, ad.adr[fo])) > 16
  ) {
    add('NAV IAS DISCREPANCY', 'caution', 'NAV', ['AIR SPD..........CROSS CHECK', ...unreliable.slice(0, 2)]);
  }
  for (const i of rejectedAdrs(s)) add(`NAV ADR ${i + 1} FAULT`, 'caution', 'NAV', [`AIR DATA SWTG.......AS RQRD`]);
  ad.adr.forEach((a, i) => {
    if (a.on && a.fault) add(`NAV ADR ${i + 1} FAULT`, 'caution', 'NAV', [`ADR ${i + 1} P/B..............OFF`]);
    if (a.heatFault && ad.probeHeatActive) add(`ANTI ICE ${['CAPT', 'F/O', 'STBY'][i]} PITOT`, 'caution', 'ANTI ICE');
  });
  ad.ir.forEach((r, i) => {
    if (r.on && r.fault) add(`NAV IR ${i + 1} FAULT`, 'caution', 'NAV', [`ATT HDG SWTG........AS RQRD`]);
  });
  if (s.icingConditions && !s.onGround && !s.systems.air.engAntiIce1 && !s.systems.air.engAntiIce2) {
    add('ANTI ICE ICING DETECTED', 'caution', 'ANTI ICE', ['ENG ANTI ICE..............ON', 'WING ANTI ICE.............ON']);
  }

  if (s.autolandWarning) add('AUTOLAND', 'warning', 'AUTO FLT');
  if (s.alerts.stall) add('STALL', 'warning', 'F/CTL');
  if (s.tawsAlert) add(s.tawsAlert, 'warning', 'TAWS');
  if (s.tcasAlert) add(s.tcasAlert, s.tcasAlert.startsWith('RA') ? 'warning' : 'caution', 'TCAS');

  // HYD
  const lo = (c: { pressurePsi: number }) => c.pressurePsi < HYD_LO_PSI;
  // Unpressurized circuits are normal on ground with both engines stopped.
  const parked = s.onGround && s.engines.every((e) => !e.running);
  const loCount = [hyd.green, hyd.blue, hyd.yellow].filter(lo).length;
  if (loCount >= 2 && s.engines.some((x) => x.running)) {
    const pair = ([['B', hyd.blue], ['G', hyd.green], ['Y', hyd.yellow]] as const)
      .filter(([, c]) => lo(c))
      .map(([n]) => n)
      .join('+');
    add(`HYD ${pair} SYS LO PR`, 'warning', 'HYD', [
      ...(hyd.ptuOn && lo(hyd.green) !== lo(hyd.yellow) ? [] : ['PTU......................OFF']),
      ...(lo(hyd.blue) && !e.ratDeployed ? ['RAT......................MAN ON'] : []),
      'MAX SPEED..........320/.77',
      'GRVTY GEAR EXTN.......USE',
    ]);
  }
  for (const [name, circuit] of [
    ['GREEN', hyd.green],
    ['BLUE', hyd.blue],
    ['YELLOW', hyd.yellow],
  ] as const) {
    if (circuit.leak) add(`HYD ${name} LEAK`, 'caution', 'HYD');
    if (circuit.pressurePsi < 1000 && !parked) add(`HYD ${name} LO`, 'caution', 'HYD');
    if (circuit.pumpOn && circuit.pressurePsi < 1000 && !parked) {
      const pump = name === 'BLUE' ? 'ELEC PUMP' : `ENG ${name === 'GREEN' ? 1 : 2} PUMP`;
      add(`HYD ${name} PUMP`, 'caution', 'HYD', [`${name.charAt(0)} ${pump}.........OFF`]);
    }
    if (circuit.reservoirPct < 30) add(`HYD ${name} RSVR LO`, 'caution', 'HYD', [`${name.charAt(0)} PUMPS..............OFF`]);
  }
  if (hyd.brakeAccuPsi < 800) add('BRAKE ACCU LO', 'caution', 'BRK');
  if (hyd.brakeHot) add('BRAKES HOT', 'caution', 'BRK', s.onGround ? (hyd.brakeFans ? [] : ['BRK FAN.................ON']) : ['L/G........DN FOR COOLG']);
  if (!hyd.antiSkid) add('ANTI SKID OFF', 'caution', 'BRK');
  if (hyd.brakeMode === 'ALTN_NO_ASKID' || hyd.brakeMode === 'ACCU') add('BRAKES A/SKID NWS FAULT', 'caution', 'BRK', ['BRK PR...........1000 PSI MAX']);
  if (s.systems.apu.fault) add('APU FAULT', 'caution', 'APU');

  // AIR
  if (air.bleedLeakA) add('BLEED A LEAK', 'warning', 'AIR', ['ENG 1 BLEED..............OFF', 'X BLEED.................SHUT']);
  if (air.bleedLeakB) add('BLEED B LEAK', 'warning', 'AIR', ['ENG 2 BLEED..............OFF', 'X BLEED.................SHUT']);
  if (air.ductOverheat) add('DUCT OVERHEAT', 'caution', 'AIR');
  if (s.engines[0].running && !air.bleed1) add('AIR ENG 1 BLEED OFF', 'advisory', 'AIR');
  if (s.engines[1].running && !air.bleed2) add('AIR ENG 2 BLEED OFF', 'advisory', 'AIR');
  if (s.engines[0].running && air.pack1 && airborne && !air.pack1Open) {
    add('PACK 1 FAULT', 'caution', 'AIR', ['PACK 1...................OFF']);
  }
  if (s.engines[1].running && air.pack2 && airborne && !air.pack2Open) {
    add('PACK 2 FAULT', 'caution', 'AIR', ['PACK 2...................OFF']);
  }
  if (airborne && !air.pack1Open && !air.pack2Open && s.altFt > 10000) {
    add('AIR PACK 1+2 FAULT', 'caution', 'AIR', ['DESCENT.................INITIATE', 'RAM AIR (<FL100)..........ON']);
  }

  // AVIONICS
  if (s.systems.avncs.smoke) {
    add('AVIONICS SMOKE', 'warning', 'VENT', [
      ...(s.systems.avncs.blowerOvrd ? [] : ['BLOWER..................OVRD']),
      ...(s.systems.avncs.extractOvrd ? [] : ['EXTRACT.................OVRD']),
      'CAB FANS.................OFF',
    ]);
  }

  // FUEL
  if (s.fuelKg < 1500) add('FUEL LOW', 'caution', 'FUEL');
  if (s.systems.fuel.fuelTempC < -35) add('FUEL TEMP LOW', 'caution', 'FUEL');
  if (Math.abs(s.systems.fuel.innerLeftKg - s.systems.fuel.innerRightKg) > 1500) {
    add('FUEL IMBALANCE', 'caution', 'FUEL', ['FUEL X FEED..............OPEN', 'LOW SIDE PUMPS...........OFF']);
  }
  if (s.systems.fuel.innerLeftKg < OUTER_XFER_KG && s.systems.fuel.outerLeftKg <= 0 && s.engines.some((x) => x.running)) {
    add('FUEL L WING TK LO LVL', 'caution', 'FUEL');
  }
  if (s.systems.fuel.innerRightKg < OUTER_XFER_KG && s.systems.fuel.outerRightKg <= 0 && s.engines.some((x) => x.running)) {
    add('FUEL R WING TK LO LVL', 'caution', 'FUEL');
  }
  if (engineRunning) {
    const f = s.systems.fuel;
    for (const [tank, pb] of [['L', f.pumpLeft], ['R', f.pumpRight], ['CTR', f.pumpCenter]] as const) {
      [e.ac1Powered, e.ac2Powered].forEach((bus, i) => {
        if (pb[i] && !bus) add(`FUEL ${tank} TK PUMP ${i + 1} LO PR`, 'caution', 'FUEL', [`${tank} TK PUMP ${i + 1}..............OFF`]);
      });
    }
  }
  if (s.systems.fuel.lowPressure && engineRunning) {
    add('FUEL LO PR', 'caution', 'FUEL', s.altFt > 15000 ? ['GRVTY FEED CEILING...FL300'] : []);
  }
  if (s.systems.hyd.tirePsi.some((p) => p < 150)) add('WHEEL TYRE LO PR', 'caution', 'WHEEL', ['GEAR LEVER.......DOWN (FLT)']);
  if (fuelLeakDiscrepancyKg(s) > 500) {
    add('FUEL LEAK', 'caution', 'FUEL', ['FOB + FU......CHECK INIT FOB', 'X FEED............AS RQRD', 'LEAK ENG.........SHUT DOWN']);
  }
  if (s.alerts.speedLow) add('SPEED LOW', 'caution', 'F/CTL');
  s.engines.forEach((eng, i) => {
    if (eng.masterOn && !eng.running && !eng.startValveOpen && !s.onGround) {
      const n = i + 1;
      add(
        `ENG ${n} FAIL`,
        'caution',
        'ENG',
        eng.failure === 'SEIZURE' || eng.failure === 'DAMAGE'
          ? [...leverIdle(n), `ENG MASTER ${n}.............OFF`, ...(drill[i].handle ? [] : [`ENG ${n} FIRE P/B..........PUSH`])]
          : [
              ...(s.systems.engineMode === 'START' ? [] : ['ENG MODE SEL..............IGN']),
              ...leverIdle(n),
              `ENG MASTER ${n}.....OFF THEN ON`,
            ],
      );
    }
    if (!eng.masterOn && !eng.running && airborne) {
      add(`ENG ${i + 1} SHUT DOWN`, 'caution', 'ENG', [
        ...leverIdle(i + 1),
        ...(air.xBleedSel === 'OPEN' || air.wingAntiIce ? [] : ['X BLEED.................OPEN']),
        ...(s.systems.apu.available ? [] : ['APU (IF AVAIL)........START']),
      ]);
    }
    if (eng.running && eng.oilPressurePsi < 20) {
      add(`ENG ${i + 1} OIL LO PR`, 'caution', 'ENG', leverIdle(i + 1));
    }
    if (eng.running && eng.egtC > EGT_REDLINE_C) {
      add(`ENG ${i + 1} EGT OVER LIMIT`, 'caution', 'ENG', [`THR LEVER ${i + 1}..........RETARD`]);
    }
    if (eng.running && eng.n1 > N1_REDLINE) add(`ENG ${i + 1} N1 OVER LIMIT`, 'caution', 'ENG', [`THR LEVER ${i + 1}..........RETARD`]);
    if (eng.startFault) add(`ENG ${i + 1} ${eng.startFault}`, 'warning', 'ENG', [`ENG MASTER ${i + 1}...........OFF`]);
    if (eng.running && eng.oilTempC > 150) add(`ENG ${i + 1} OIL HOT`, 'caution', 'ENG');
    if (eng.running && eng.oilQtyL < 10) add(`ENG ${i + 1} OIL LOW`, 'caution', 'ENG');
    if (eng.running && eng.vibration > 0.8) add(`ENG ${i + 1} VIB HIGH`, 'caution', 'ENG');
  });
  if (adirsAligning(s)) add('ADIRS ALIGN', 'advisory', 'NAV');
  s.systems.failures.engineFire.forEach((fire, i) => {
    if (fire) {
      const d = drill[i];
      const wait = Math.ceil(d.handleAt + AGENT_1_DELAY_S - s.time);
      const second = Math.ceil(d.agentAt + AGENT_2_DELAY_S - s.time);
      // On the ground both agents are discharged at once.
      const agent2 = airborne && second > 0 && d.agents[0] ? `IF FIRE AFTER ${second} S:AGENT 2` : 'AGENT 2..................DISCH';
      add(`ENG ${i + 1} FIRE`, 'warning', 'ENG', [
        ...leverIdle(i + 1),
        ...(s.engines[i].masterOn ? [`ENG MASTER ${i + 1}..............OFF`] : []),
        ...(d.handle ? [] : [`ENG ${i + 1} FIRE P/B..........PUSH`]),
        ...(d.agents[0] ? [] : [d.handle && airborne && wait > 0 ? `AGENT 1 AFTER ${wait} S.....DISCH` : 'AGENT 1..................DISCH']),
        ...(d.agents[1] || (airborne && !d.agents[0]) ? [] : [agent2]),
      ]);
    }
  });
  if (s.systems.failures.apuFire) {
    const d = drill[APU_LOOP];
    add('APU FIRE', 'warning', 'APU', [
      ...(d.handle ? [] : ['APU FIRE P/B............PUSH']),
      ...(d.agents[0] ? [] : ['AGENT..................DISCH']),
    ]);
  }
  if (s.systems.failures.cargoSmokeFwd) add('CARGO FWD SMOKE', 'warning', 'CARGO', s.systems.failures.cargoDischargeFwd ? [] : ['AGENT..................DISCH']);
  if (s.systems.failures.cargoSmokeAft) add('CARGO AFT SMOKE', 'warning', 'CARGO', s.systems.failures.cargoDischargeAft ? [] : ['AGENT..................DISCH']);
  const openDoors = openDoorLabels(s.systems.doors);
  if (openDoors.length > 0 && (s.engines.some((x) => x.running) || airborne)) {
    add('DOOR OPEN', 'caution', 'DOOR');
  }
  // T.O power with a wrong configuration: red CONFIG warnings.
  const w = s.systems.warnings;
  if (w.fwcPhase === 3 || w.fwcPhase === 4) {
    for (const fault of takeoffConfigFaults(s)) {
      if (fault.startsWith('CONFIG')) add(fault, 'warning', 'CONFIG');
    }
  }
  linkSecondary(items);
  return items;
}

export interface StatusInfo {
  limitations: string[];
  inop: string[];
}

/** ECAM STATUS page: limitations and inoperative systems. */
export function statusInfo(s: SimState): StatusInfo {
  const e = s.systems.electrical;
  const hyd = s.systems.hyd;
  const fctl = s.systems.fctl;
  const press = s.systems.press;
  const limitations: string[] = [];
  const inop: string[] = [];
  const lo = (c: { pressurePsi: number }) => c.pressurePsi < HYD_LO_PSI;

  if (fctl.law !== 'NORMAL') {
    limitations.push('MAX SPEED : 320 KT / M .77');
    limitations.push('APPR PROC : DIRECT LAW AT L/G DN');
    inop.push('F/CTL PROT', 'AP 1+2');
  }
  if (fctl.law === 'DIRECT' || fctl.law === 'MECH') limitations.push('MAN PITCH TRIM : USE');
  fctl.elacOk.forEach((ok, i) => !ok && inop.push(`ELAC ${i + 1}`));
  fctl.secOk.forEach((ok, i) => !ok && inop.push(`SEC ${i + 1}`));
  fctl.facOk.forEach((ok, i) => !ok && inop.push(`FAC ${i + 1}`));

  if (lo(hyd.green)) inop.push('G HYD', 'NORM BRK', 'L/G RETRACT');
  if (lo(hyd.yellow)) inop.push('Y HYD', 'NW STEER', 'ALTN BRK');
  if (lo(hyd.blue)) inop.push('B HYD');
  if (lo(hyd.green) && lo(hyd.yellow)) inop.push('FLAPS');
  if (lo(hyd.green) || hyd.brakeMode !== 'NORM') limitations.push('LDG DIST PROC : APPLY');
  if (lo(hyd.green)) limitations.push('L/G : GRVTY EXTN');
  if (!hyd.antiSkid || hyd.brakeMode === 'ACCU') inop.push('ANTI SKID');

  const oneBus = e.ac1Powered || e.ac2Powered;
  if (!e.ac1Powered) inop.push('AC BUS 1', ...(oneBus ? ['BLUE PUMP', 'FUEL PUMPS 1', 'PACK 1'] : []));
  if (!e.ac2Powered) inop.push('AC BUS 2', ...(oneBus ? ['Y ELEC PUMP', 'FUEL PUMPS 2', 'PACK 2'] : []));
  s.systems.failures.fireDrill.slice(0, APU_LOOP).forEach((d, i) => {
    if (d.handle) inop.push(`ENG ${i + 1}`, `GEN ${i + 1}`, `ENG ${i + 1} BLEED`, i === 0 ? 'G ENG PUMP' : 'Y ENG PUMP');
  });
  e.idgDisc.forEach((disc, i) => disc && inop.push(`GEN ${i + 1}`));
  if (e.galyShed) inop.push('MAIN GALLEY');
  if (e.emergencyGenOnline || e.staticInverterOn) {
    limitations.push('ELEC EMER CONFIG : LAND ASAP');
    inop.push('PACK 1+2', 'FUEL PUMPS (GRVTY FEED)');
  }
  if (e.ratDeployed && s.onGround) limitations.push('RAT : STOW (MAINT)');

  if (press.mode === 'MAN') inop.push(`CAB PR SYS ${press.activeSys}`, `CAB PR SYS ${press.activeSys === 1 ? 2 : 1}`);
  if (press.cabinAltFt > EXCESS_CAB_ALT_FT || (!s.systems.air.pack1Open && !s.systems.air.pack2Open && !s.onGround)) {
    limitations.push('MAX FL : 100 / MEA');
  }
  if (press.paxOxy) limitations.push('PAX OXY : DEPLOYED');

  if (!s.systems.air.bleed1Open && s.engines[0].running) inop.push('ENG 1 BLEED');
  if (!s.systems.air.bleed2Open && s.engines[1].running) inop.push('ENG 2 BLEED');
  if (s.systems.fuel.lowPressure && s.engines.some((x) => x.running)) limitations.push('FUEL GRVTY FEED : FL300 MAX');
  return { limitations, inop: [...new Set(inop)] };
}

export function updateWarnings(s: SimState): void {
  const w = s.systems.warnings;
  w.fwcPhase = computeFwcPhase(s);
  const active = collectWarnings(s);
  // A cleared failure comes back if it disappears then happens again.
  w.cleared = w.cleared.filter((text) => active.some((i) => i.text === text));
  // FWC inhibition during the takeoff run / initial climb and the landing.
  const inhibited = INHIBITED_PHASES.has(w.fwcPhase);
  const items = active.filter((i) => (!inhibited || i.severity === 'warning') && !w.cleared.includes(i.text));
  // Only a new failure sounds again: not a clear, a recovery or an affected system.
  const known = new Set(w.lastKey.split('|'));
  const fresh = items.filter((i) => !i.primary && !known.has(`${i.severity}:${i.text}`));
  if (fresh.some((i) => i.severity === 'warning')) w.warnAck = false;
  if (fresh.some((i) => i.severity === 'caution')) w.cautAck = false;
  if (fresh.some((i) => i.severity !== 'advisory')) w.ecamStatus = false;
  w.lastKey = items.map((i) => `${i.severity}:${i.text}`).join('|');
  w.items = items;
  const hasWarning = items.some((i) => i.severity === 'warning');
  const hasCaution = items.some((i) => i.severity === 'caution');
  w.masterWarning = hasWarning && !w.warnAck;
  w.masterCaution = hasCaution && !w.cautAck;
  if (!hasWarning) w.warnAck = false;
  if (!hasCaution) w.cautAck = false;
}

export function ackMasterWarning(s: SimState): void {
  s.systems.warnings.warnAck = true;
  s.systems.warnings.masterWarning = false;
}

export function ackMasterCaution(s: SimState): void {
  s.systems.warnings.cautAck = true;
  s.systems.warnings.masterCaution = false;
}

export function triggerFireTest(s: SimState): void {
  s.systems.warnings.fireTestUntil = s.time + 6;
}

/**
 * CLR: removes the first failure, then the affected systems one by one, then
 * calls STATUS (if it has something to say); the next CLR closes it.
 */
export function ecamClear(s: SimState): void {
  const w = s.systems.warnings;
  const failure = ecamFailures(s)[0];
  const affected = affectedSystems(s)[0];
  if (failure) {
    w.cleared.push(failure.text);
  } else if (affected) {
    w.cleared.push(...w.items.filter((i) => i.primary && i.system === affected).map((i) => i.text));
  } else {
    w.ecamStatus = false;
    return;
  }
  updateWarnings(s);
  if (ecamFailures(s).length || affectedSystems(s).length) return;
  const { limitations, inop } = statusInfo(s);
  w.ecamStatus = limitations.length + inop.length > 0;
}

export function ecamRecall(s: SimState): void {
  const w = s.systems.warnings;
  const count = w.cleared.length;
  w.cleared = [];
  w.ecamStatus = false;
  mcduMessage(s, count ? 'ECAM RCL — WARNINGS RECALLED' : 'ECAM RCL — NORMAL');
}

export function emerCanc(s: SimState): void {
  s.systems.warnings.emerCancActive = !s.systems.warnings.emerCancActive;
  mcduMessage(s, s.systems.warnings.emerCancActive ? 'EMER CANC — AUDIO CANCELLED' : 'EMER CANC — RESET');
}

export function toConfigTest(s: SimState): void {
  const faults = s.onGround ? takeoffConfigFaults(s) : ['NOT ON GROUND'];
  const ok = faults.length === 0;
  s.systems.warnings.toConfigOk = ok;
  s.systems.warnings.toConfigMsg = ok ? 'T.O CONFIG NORMAL' : faults[0];
  mcduMessage(s, s.systems.warnings.toConfigMsg);
}
