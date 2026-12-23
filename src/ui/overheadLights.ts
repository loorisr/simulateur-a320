import type { SimState } from '../core/bus';
import type { SystemControl } from '../systems';
import { IDG_OVHT_C } from '../systems/electrical';
import { APU_LOOP, onFire } from '../systems/fire';
import { HYD_LO_PSI } from '../systems/hydraulic';

/** Lit legend of a pushbutton. An empty list is the normal, dark state. */
export interface Legend {
  text: string;
  color: 'amber' | 'white' | 'blue' | 'green' | 'red';
}

const amber = (text: string): Legend => ({ text, color: 'amber' });
const white = (text: string): Legend => ({ text, color: 'white' });
const blue = (text: string): Legend => ({ text, color: 'blue' });
const green = (text: string): Legend => ({ text, color: 'green' });
const red = (text: string): Legend => ({ text, color: 'red' });

/** Dark cockpit: only what is abnormal, selected off or temporarily used is lit. */
export function overheadLights(s: SimState): Partial<Record<SystemControl, Legend[]>> {
  const { electrical: e, apu, fuel, air, press, hyd, fctl, avncs, failures: f, emergency } = s.systems;
  const extPwr = e.extPwr ? [blue('ON')] : e.extPwrAvailable ? [green('AVAIL')] : [];
  // The ground power light is lit by the ground unit itself.
  if (!e.dcBusPowered && !e.dcEssPowered) return { extPwr };

  /** Normally ON pushbutton: FAULT above, OFF below. */
  const normOn = (on: boolean, ok: boolean): Legend[] => (!on ? [white('OFF')] : ok ? [] : [amber('FAULT')]);
  const whenOn = (on: boolean, legend = blue('ON')): Legend[] => (on ? [legend] : []);
  const pump = (on: boolean, bus: boolean) => normOn(on, bus);
  const agent = (loop: number, bottle: 0 | 1): Legend[] => {
    const d = f.fireDrill[loop];
    return [...(d.handle ? [white('SQUIB')] : []), ...(d.agents[bottle] ? [amber('DISCH')] : [])];
  };
  const fire = (loop: number): Legend[] => {
    const test = s.time < s.systems.warnings.fireTestUntil;
    return [
      ...(onFire(s, loop) || test ? [red('FIRE')] : []),
      ...(f.fireDrill[loop].handle ? [white('PUSHED')] : []),
    ];
  };
  const cargo = (smoke: boolean, discharged: boolean): Legend[] => [
    ...(smoke ? [red('SMOKE')] : []),
    ...(discharged ? [amber('DISCH')] : []),
  ];

  const lights: Partial<Record<SystemControl, Legend[]>> = {
    extPwr,
    bat1: normOn(e.bat1, true),
    bat2: normOn(e.bat2, true),
    gen1: normOn(e.gen1, e.gen1Powered),
    gen2: normOn(e.gen2, e.gen2Powered),
    apuGen: normOn(apu.genOn, !apu.available || e.apuGenPowered),
    busTie: normOn(e.busTie, true),
    idg1: e.idgOilC[0] > IDG_OVHT_C && !e.idgDisc[0] ? [amber('FAULT')] : [],
    idg2: e.idgOilC[1] > IDG_OVHT_C && !e.idgDisc[1] ? [amber('FAULT')] : [],
    rat: whenOn(e.ratDeployed),
    apuMaster: apu.fault ? [amber('FAULT')] : whenOn(apu.masterOn),
    apuStart: [...whenOn(apu.starting), ...whenOn(apu.available, green('AVAIL'))],
    apuBleed: whenOn(apu.bleedOn),
    hydGreen: normOn(hyd.green.pumpOn, hyd.green.pumpRunning),
    hydBlue: normOn(hyd.blue.pumpOn, hyd.blue.pressurePsi > HYD_LO_PSI),
    hydYellow: normOn(hyd.yellow.pumpOn, hyd.yellow.pumpRunning),
    yellowElecPump: whenOn(hyd.yellowElecPump),
    blueOvrd: whenOn(hyd.blueOvrd),
    ptu: normOn(hyd.ptuOn, true),
    fuelL1: pump(fuel.pumpLeft[0], e.ac1Powered),
    fuelL2: pump(fuel.pumpLeft[1], e.ac2Powered),
    fuelR1: pump(fuel.pumpRight[0], e.ac1Powered),
    fuelR2: pump(fuel.pumpRight[1], e.ac2Powered),
    fuelC1: pump(fuel.pumpCenter[0], e.ac1Powered),
    fuelC2: pump(fuel.pumpCenter[1], e.ac2Powered),
    xFeed: fuel.xFeed ? [white('ON'), green('OPEN')] : [],
    pack1: normOn(air.pack1, air.pack1Open),
    pack2: normOn(air.pack2, air.pack2Open),
    bleed1: normOn(air.bleed1, !air.bleedLeakA),
    bleed2: normOn(air.bleed2, !air.bleedLeakB),
    hotAir: normOn(air.hotAir, true),
    ramAir: whenOn(press.ramAir, white('ON')),
    wingAntiIce: whenOn(air.wingAntiIce),
    engAntiIce1: whenOn(air.engAntiIce1),
    engAntiIce2: whenOn(air.engAntiIce2),
    probeHeat: whenOn(s.airData.probeHeatOn),
    pressMode: whenOn(press.mode === 'MAN', white('MAN')),
    ldgElevAuto: whenOn(!press.ldgElevAuto, white('MAN')),
    blowerOvrd: avncs.smoke && !avncs.blowerOvrd ? [amber('SMOKE')] : whenOn(avncs.blowerOvrd, white('OVRD')),
    extractOvrd: avncs.smoke && !avncs.extractOvrd ? [amber('SMOKE')] : whenOn(avncs.extractOvrd, white('OVRD')),
    evac: whenOn(emergency.evacuationActive, red('EVAC')),
    eng1FireHandle: fire(0),
    eng2FireHandle: fire(1),
    apuFireHandle: fire(APU_LOOP),
    eng1Agent1: agent(0, 0),
    eng1Agent2: agent(0, 1),
    eng2Agent1: agent(1, 0),
    eng2Agent2: agent(1, 1),
    apuAgent: agent(APU_LOOP, 0),
    cargoFwdDisch: cargo(f.cargoSmokeFwd, f.cargoDischargeFwd),
    cargoAftDisch: cargo(f.cargoSmokeAft, f.cargoDischargeAft),
  };
  fctl.elac.forEach((on, i) => (lights[`elac${i + 1}` as SystemControl] = normOn(on, fctl.elacOk[i])));
  fctl.sec.forEach((on, i) => (lights[`sec${i + 1}` as SystemControl] = normOn(on, fctl.secOk[i])));
  fctl.fac.forEach((on, i) => (lights[`fac${i + 1}` as SystemControl] = normOn(on, fctl.facOk[i])));
  s.airData.adr.forEach((a, i) => (lights[`adr${i + 1}` as SystemControl] = normOn(a.on, !a.fault)));
  s.airData.ir.forEach((r, i) => (lights[`ir${i + 1}` as SystemControl] = normOn(r.on, !r.fault)));
  return lights;
}
