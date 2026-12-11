/** Typed variable bus: shared state between the simulation and the interface. */

import { createFlightPlan, type FlightPlan } from '../fmgc/flightPlan';

export type FlightPhase =
  | 'PREFLIGHT'
  | 'TAKEOFF'
  | 'CLIMB'
  | 'CRUISE'
  | 'DESCENT'
  | 'APPROACH'
  | 'GO_AROUND'
  | 'DONE';

export type LatMode = 'HDG' | 'TRK' | 'NAV' | 'LOC' | 'RWY' | 'GA_TRK';
export type LatArmed = 'NAV' | 'LOC';
export type VertMode =
  | 'ALT'
  | 'ALT_CPT'
  | 'VS'
  | 'OP_CLB'
  | 'OP_DES'
  | 'CLB'
  | 'DES'
  | 'GS'
  | 'GS_CPT'
  | 'SRS'
  | 'LAND'
  | 'FLARE'
  | 'ROLL_OUT';
export type VertArmed = 'ALT' | 'GS' | 'CLB' | 'DES';
export type AthrMode =
  | 'SPEED'
  | 'MACH'
  | 'THR_CLB'
  | 'THR_IDLE'
  | 'THR_LVR'
  | 'MAN_TOGA'
  | 'MAN_FLX';

export type ApStatus = 'OFF' | 'AP1' | 'AP2' | 'AP1+2';

export type AutolandPhase = 'OFF' | 'ARMED' | 'LAND' | 'ALIGN' | 'FLARE' | 'ROLL_OUT';
export type AutobrakeMode = 'OFF' | 'LO' | 'MED' | 'MAX';

export interface ElectricalSystem {
  bat1: boolean;
  bat2: boolean;
  extPwr: boolean;
  extPwrAvailable: boolean;
  gen1: boolean;
  gen2: boolean;
  acBusPowered: boolean;
  dcBusPowered: boolean;
  batteryVoltage: number;
  acVoltage: number;
  frequency: number;
  apuGenPowered: boolean;
  gen1Powered: boolean;
  gen2Powered: boolean;
  ratDeployed: boolean;
  ratPowered: boolean;
  emergencyGenOnline: boolean;
  acEssPowered: boolean;
  dcEssPowered: boolean;
  bat1Ah: number;
  bat2Ah: number;
  loadShedActive: boolean;
  staticInverterOn: boolean;
}

export interface ApuSystem {
  masterOn: boolean;
  starting: boolean;
  running: boolean;
  available: boolean;
  startTimer: number;
  rpm: number;
  egtC: number;
  bleedOn: boolean;
  genOn: boolean;
  fuelFlowKgH: number;
  fault: boolean;
}

export interface AdirsUnit {
  mode: 'OFF' | 'NAV' | 'ATT';
  aligned: boolean;
  alignRemaining: number;
}

export interface FuelSystemState {
  centerKg: number;
  innerLeftKg: number;
  innerRightKg: number;
  outerLeftKg: number;
  outerRightKg: number;
  pumpLeft: boolean;
  pumpRight: boolean;
  pumpCenter: boolean;
  xFeed: boolean;
  centerMode: 'AUTO' | 'MAN';
  feedPressureLeft: boolean;
  feedPressureRight: boolean;
  lowPressure: boolean;
  fuelTempC: number;
}

export interface HydraulicCircuit {
  pumpOn: boolean;
  pressurePsi: number;
  reservoirPct: number;
  leak: boolean;
}

export type RunwayCond = 'DRY' | 'WET' | 'CONTAMINATED';

export interface HydraulicSystemState {
  green: HydraulicCircuit;
  blue: HydraulicCircuit;
  yellow: HydraulicCircuit;
  ptuOn: boolean;
  ptuActive: boolean;
  brakePressurePsi: number;
  brakeTempC: number;
  brakeHot: boolean;
  brakeAccuPsi: number;
  antiSkid: boolean;
}

export interface LightsState {
  nav: boolean;
  beacon: boolean;
  strobe: boolean;
  landing: boolean;
  taxi: boolean;
  wing: boolean;
}

export interface DoorsState {
  door1L: boolean;
  door1R: boolean;
  door2L: boolean;
  door2R: boolean;
  cargoFwd: boolean;
  cargoAft: boolean;
}

export interface FailuresState {
  engineFire: [boolean, boolean];
  apuFire: boolean;
  cargoSmokeFwd: boolean;
  cargoSmokeAft: boolean;
  cargoDischargeFwd: boolean;
  cargoDischargeAft: boolean;
  cargoSuppressTimerFwd: number;
  cargoSuppressTimerAft: number;
}

export interface EmergencyState {
  slidesArmed: [boolean, boolean, boolean, boolean];
  slidesDeployed: [boolean, boolean, boolean, boolean];
  evacuationActive: boolean;
}

export type WarningSeverity = 'warning' | 'caution' | 'advisory';
export interface EcamWarning {
  text: string;
  severity: WarningSeverity;
  system: string;
}

export interface WarningsState {
  items: EcamWarning[];
  masterWarning: boolean;
  masterCaution: boolean;
  warnAck: boolean;
  cautAck: boolean;
  fireTestUntil: number;
  lastKey: string;
  ecamClrUntil: number;
  ecamRecalled: boolean;
  emerCancActive: boolean;
  toConfigOk: boolean | null;
  toConfigMsg: string;
}

export interface AirSystemState {
  pack1: boolean;
  pack2: boolean;
  packFlow: 'LO' | 'NORM' | 'HI';
  hotAir1: boolean;
  hotAir2: boolean;
  xBleed: boolean;
  supply: boolean;
  ductTempC: number;
  pack1OutC: number;
  pack2OutC: number;
  cockpitC: number;
  cabinFwdC: number;
  cabinAftC: number;
  targetCockpitC: number;
  targetCabinFwdC: number;
  targetCabinAftC: number;
  wingAntiIce: boolean;
  engAntiIce1: boolean;
  engAntiIce2: boolean;
  bleedLeakA: boolean;
  bleedLeakB: boolean;
  ductOverheat: boolean;
}

export interface PressurizationState {
  mode: 'AUTO' | 'MAN';
  cabinAltFt: number;
  deltaPsi: number;
  outflow: number;
  targetCabinAltFt: number;
  warning: boolean;
}

export interface SystemsState {
  electrical: ElectricalSystem;
  apu: ApuSystem;
  adirs: [AdirsUnit, AdirsUnit, AdirsUnit];
  fuel: FuelSystemState;
  air: AirSystemState;
  press: PressurizationState;
  hyd: HydraulicSystemState;
  lights: LightsState;
  doors: DoorsState;
  failures: FailuresState;
  emergency: EmergencyState;
  warnings: WarningsState;
  engineMode: 'NORM' | 'START';
}

export interface EngineState {
  n1: number;
  n2: number;
  egtC: number;
  fuelFlowKgH: number;
  thrustN: number;
  running: boolean;
  masterOn: boolean;
  startValveOpen: boolean;
  ignition: boolean;
  startTimer: number;
  oilPressurePsi: number;
  oilTempC: number;
  vibration: number;
  startFault: string | null;
  oilQtyL: number;
}

export interface FcuState {
  spd: number;
  spdManaged: boolean;
  spdIsMach: boolean;
  hdg: number;
  hdgManaged: boolean;
  hdgIsTrk: boolean;
  alt: number;
  altManaged: boolean;
  vs: number;
  vsManaged: boolean;
  vsIsFpa: boolean;
}

export interface PerfData {
  v1: number;
  vr: number;
  v2: number;
  flexC: number;
  vapp: number;
  transAltFt: number;
  costIndex: number;
  paxCount: number;
  cargoKg: number;
  cgPct: number;
}

export interface FmaAlerts {
  apOffAt: number;
  athrOffAt: number;
  speedLow: boolean;
  stall: boolean;
  overspeed: boolean;
  hardLandingAt: number;
  message: string | null;
  messageAt: number;
}

export interface RadioNavState {
  nav1Freq: number;
  nav2Freq: number;
  ilsFreq: number;
  nav1Ident: string | null;
  nav2Ident: string | null;
  nav1DistNm: number | null;
  nav2DistNm: number | null;
  nav1RadialDeg: number | null;
  nav1BearingDeg: number | null;
  nav1ToFrom: 'TO' | 'FROM' | null;
  nav2RadialDeg: number | null;
  nav2BearingDeg: number | null;
  nav2ToFrom: 'TO' | 'FROM' | null;
  ilsIdent: string | null;
  ilsAirport: string | null;
  ilsRunway: string | null;
  ilsCourseTrue: number | null;
  ilsGsAngle: number | null;
  ilsCat: string | null;
  locDots: number;
  gsDots: number;
  locValid: boolean;
  gsValid: boolean;
  dmeNm: number | null;
  runwayCourseTrue: number | null;
  runwayThresholdLat: number | null;
  runwayThresholdLon: number | null;
  runwayFarLat: number | null;
  runwayFarLon: number | null;
  runwayLengthFt: number | null;
  runwayElevFt: number | null;
  runwayXtkNm: number;
  runwayTrackErrorDeg: number;
}

export interface TrafficIntruder {
  ident: string;
  lat: number;
  lon: number;
  altFt: number;
  vsFpm: number;
  distNm: number;
  ta: boolean;
  ra: boolean;
  raCmd: 'CLIMB' | 'DESCEND' | null;
}

export interface SimState {
  // Time and scenario
  time: number;
  paused: boolean;
  timeScale: number;
  scenarioId: string;
  phase: FlightPhase;
  startedAt: number;

  // Position and trajectory
  lat: number;
  lon: number;
  altFt: number;
  baroAltFt: number;
  groundElevFt: number;
  aglFt: number;
  radioAltFt: number;
  pitchDeg: number;
  bankDeg: number;
  hdgTrueDeg: number;
  hdgMagDeg: number;
  trackTrueDeg: number;
  trackMagDeg: number;
  iasKt: number;
  tasKt: number;
  gsKt: number;
  mach: number;
  vsFpm: number;
  aoaDeg: number;
  gLoad: number;
  speedTrendKt: number;

  // Environment
  windDirDeg: number;
  windKt: number;
  oatC: number;
  isaDevC: number;
  qnhHpa: number;
  baroStd: boolean;
  magVarDeg: number;
  weatherPreset: string;
  metar: string;
  atis: string;
  tawsAlert: string | null;
  tcasAlert: string | null;
  tcasRaCmd: 'CLIMB' | 'DESCEND' | null;
  traffic: TrafficIntruder[];

  // Engines and configuration
  n1: number;
  n1Cmd: number;
  thrustLb: number;
  engines: [EngineState, EngineState];
  fuelKg: number;
  zeroFuelKg: number;
  fuelUsedKg: number;
  grossWeightKg: number;
  systems: SystemsState;
  throttleLever: number;
  thrustRating: 'IDLE' | 'CL' | 'FLX' | 'TOGA';
  onGround: boolean;
  flaps: number; // 0, 1, 2, 3, 4 (FULL)
  gearDown: boolean;
  spoilers: number; // 0..1
  spoilerArmed: boolean;
  reverserDeployed: boolean;
  brake: number; // 0..1
  parkingBrake: boolean;
  tiller: number; // nosewheel tiller -1..1 (Q/E keys)
  runwayCond: RunwayCond;

  // Autopilot / flight director
  fd: boolean;
  ap1: boolean;
  ap2: boolean;
  athr: boolean;
  apStatus: ApStatus;
  autolandPhase: AutolandPhase;
  autolandWarning: boolean;
  autobrake: AutobrakeMode;
  autobrakeActive: boolean;
  latMode: LatMode | null;
  latArmed: LatArmed | null;
  vertMode: VertMode | null;
  vertArmed: VertArmed | null;
  athrMode: AthrMode;
  fdBankCmdDeg: number;
  fdVsCmdFpm: number;
  fcu: FcuState;

  // Radio navigation
  radio: RadioNavState;

  // FMGC
  flightPlan: FlightPlan;
  secFlightPlan: FlightPlan | null;
  holdIdent: string | null;
  holdActive: boolean;
  perf: PerfData;
  nextWpIdent: string | null;
  nextWpDistNm: number;
  nextWpCourseTrue: number | null;
  nextWpAltCstrFt: number | null;
  nextWpSpdCstrKt: number | null;
  distToDestNm: number;
  eteMin: number;
  tdDistNm: number | null;
  tdLat: number | null;
  tdLon: number | null;
  managedSpeedKt: number;
  managedMach: number;
  targetSpeedKt: number;
  targetMach: number;
  targetIsMach: boolean;
  efobKg: number;
  efobTimeMin: number;

  // Voice callouts (the text is read by the UI)
  callout: { text: string; at: number; seq: number };

  // Messages and alerts
  mcduMessage: string;
  mcduMessageAt: number;
  alerts: FmaAlerts;
}

export interface ScenarioInfo {
  id: string;
  label: string;
  description: string;
}

export const SCENARIOS: ScenarioInfo[] = [
  {
    id: 'cold',
    label: 'Cold aircraft — LFBO apron',
    description: 'Batteries off, APU stopped, screens dark: use the overhead panel.',
  },
  {
    id: 'full',
    label: 'Full flight LFBO → LFPG',
    description: 'From cold on the apron to a full flight with interactive checklist.',
  },
  {
    id: 'takeoff',
    label: 'Takeoff LFBO 32L',
    description: 'At the holding point, flight plan LFBO → LFPG, ready for takeoff.',
  },
  {
    id: 'cruise',
    label: 'Cruise FL350',
    description: 'En route to Paris, AP1 and NAV engaged, A/THR in SPEED.',
  },
  {
    id: 'ils',
    label: 'ILS approach LFPG 26L',
    description: 'Final at 10 NM, APPR armed, landing configuration.',
  },
];

export function createInitialState(): SimState {
  const flightPlan = createFlightPlan('LFBO', 'LFPG', 35000, '26L');
  return {
    time: 0,
    paused: false,
    timeScale: 1,
    scenarioId: 'takeoff',
    phase: 'PREFLIGHT',
    startedAt: Date.now(),

    lat: 43.618999,
    lon: 1.3721,
    altFt: 497,
    baroAltFt: 497,
    groundElevFt: 497,
    aglFt: 0,
    radioAltFt: 0,
    pitchDeg: 0,
    bankDeg: 0,
    hdgTrueDeg: 323,
    hdgMagDeg: 323,
    trackTrueDeg: 323,
    trackMagDeg: 323,
    iasKt: 0,
    tasKt: 0,
    gsKt: 0,
    mach: 0,
    vsFpm: 0,
    aoaDeg: 0,
    gLoad: 1,
    speedTrendKt: 0,

    windDirDeg: 260,
    windKt: 6,
    oatC: 18,
    isaDevC: 3,
    qnhHpa: 1013,
    baroStd: false,
    magVarDeg: 1.3,

    n1: 20,
    n1Cmd: 20,
    thrustLb: 0,
    engines: [
      {
        n1: 20,
        n2: 59,
        egtC: 450,
        fuelFlowKgH: 300,
        thrustN: 0,
        running: true,
        masterOn: true,
        startValveOpen: false,
        ignition: false,
        startTimer: 0,
        oilPressurePsi: 45,
        oilTempC: 70,
        vibration: 0.2,
        startFault: null,
        oilQtyL: 18,
      },
      {
        n1: 20,
        n2: 59,
        egtC: 450,
        fuelFlowKgH: 300,
        thrustN: 0,
        running: true,
        masterOn: true,
        startValveOpen: false,
        ignition: false,
        startTimer: 0,
        oilPressurePsi: 45,
        oilTempC: 70,
        vibration: 0.2,
        startFault: null,
        oilQtyL: 18,
      },
    ],
    fuelKg: 6500,
    zeroFuelKg: 57500,
    fuelUsedKg: 0,
    grossWeightKg: 64000,
    systems: {
      electrical: {
        bat1: true,
        bat2: true,
        extPwr: false,
        extPwrAvailable: true,
        gen1: true,
        gen2: true,
        acBusPowered: true,
        dcBusPowered: true,
        batteryVoltage: 28,
        acVoltage: 115,
        frequency: 400,
        apuGenPowered: false,
        gen1Powered: true,
        gen2Powered: true,
        ratDeployed: false,
        ratPowered: false,
        emergencyGenOnline: false,
        acEssPowered: true,
        dcEssPowered: true,
        bat1Ah: 23,
        bat2Ah: 23,
        loadShedActive: false,
        staticInverterOn: true,
      },
      apu: {
        masterOn: false,
        starting: false,
        running: false,
        available: false,
        startTimer: 0,
        rpm: 0,
        egtC: 15,
        bleedOn: false,
        genOn: false,
        fuelFlowKgH: 0,
        fault: false,
      },
      adirs: [
        { mode: 'NAV', aligned: true, alignRemaining: 0 },
        { mode: 'NAV', aligned: true, alignRemaining: 0 },
        { mode: 'NAV', aligned: true, alignRemaining: 0 },
      ],
      fuel: {
        centerKg: 1000,
        innerLeftKg: 2750,
        innerRightKg: 2750,
        outerLeftKg: 0,
        outerRightKg: 0,
        pumpLeft: true,
        pumpRight: true,
        pumpCenter: true,
        xFeed: false,
        centerMode: 'AUTO',
        feedPressureLeft: true,
        feedPressureRight: true,
        lowPressure: false,
        fuelTempC: 12,
      },
      air: {
        pack1: true,
        pack2: true,
        packFlow: 'NORM',
        hotAir1: false,
        hotAir2: false,
        xBleed: false,
        supply: false,
        ductTempC: 19,
        pack1OutC: 19,
        pack2OutC: 19,
        cockpitC: 22,
        cabinFwdC: 22,
        cabinAftC: 22,
        targetCockpitC: 22,
        targetCabinFwdC: 22,
        targetCabinAftC: 22,
        wingAntiIce: false,
        engAntiIce1: false,
        engAntiIce2: false,
        bleedLeakA: false,
        bleedLeakB: false,
        ductOverheat: false,
      },
      press: {
        mode: 'AUTO',
        cabinAltFt: 0,
        deltaPsi: 0,
        outflow: 0.2,
        targetCabinAltFt: 0,
        warning: false,
      },
      hyd: {
        green: { pumpOn: true, pressurePsi: 3000, reservoirPct: 100, leak: false },
        blue: { pumpOn: true, pressurePsi: 3000, reservoirPct: 100, leak: false },
        yellow: { pumpOn: true, pressurePsi: 3000, reservoirPct: 100, leak: false },
        ptuOn: true,
        ptuActive: false,
        brakePressurePsi: 3000,
        brakeTempC: 20,
        brakeHot: false,
        brakeAccuPsi: 3000,
        antiSkid: true,
      },
      lights: {
        nav: false,
        beacon: false,
        strobe: false,
        landing: false,
        taxi: false,
        wing: false,
      },
      doors: {
        door1L: false,
        door1R: false,
        door2L: false,
        door2R: false,
        cargoFwd: false,
        cargoAft: false,
      },
      failures: {
        engineFire: [false, false],
        apuFire: false,
        cargoSmokeFwd: false,
        cargoSmokeAft: false,
        cargoDischargeFwd: false,
        cargoDischargeAft: false,
        cargoSuppressTimerFwd: 0,
        cargoSuppressTimerAft: 0,
      },
      emergency: {
        slidesArmed: [false, false, false, false],
        slidesDeployed: [false, false, false, false],
        evacuationActive: false,
      },
      warnings: {
        items: [],
        masterWarning: false,
        masterCaution: false,
        warnAck: false,
        cautAck: false,
        fireTestUntil: 0,
        lastKey: '',
        ecamClrUntil: 0,
        ecamRecalled: false,
        emerCancActive: false,
        toConfigOk: null,
        toConfigMsg: '',
      },
      engineMode: 'NORM',
    },
    throttleLever: 0,
    thrustRating: 'IDLE',
    onGround: true,
    flaps: 1,
    gearDown: true,
    spoilers: 0,
    spoilerArmed: false,
    reverserDeployed: false,
    brake: 0,
    parkingBrake: true,
    tiller: 0,
    runwayCond: 'DRY',

    fd: true,
    ap1: false,
    ap2: false,
    athr: false,
    apStatus: 'OFF',
    autolandPhase: 'OFF',
    autolandWarning: false,
    autobrake: 'OFF',
    autobrakeActive: false,
    latMode: null,
    latArmed: null,
    vertMode: null,
    vertArmed: null,
    athrMode: 'THR_LVR',
    fdBankCmdDeg: 0,
    fdVsCmdFpm: 0,
    fcu: {
      spd: 250,
      spdManaged: true,
      spdIsMach: false,
      hdg: 323,
      hdgManaged: false,
      hdgIsTrk: false,
      alt: 35000,
      altManaged: false,
      vs: 0,
      vsManaged: false,
      vsIsFpa: false,
    },

    radio: {
      nav1Freq: 117.7,
      nav2Freq: 114.5,
      ilsFreq: 108.35,
      nav1Ident: null,
      nav2Ident: null,
      nav1DistNm: null,
      nav2DistNm: null,
      nav1RadialDeg: null,
      nav1BearingDeg: null,
      nav1ToFrom: null,
      nav2RadialDeg: null,
      nav2BearingDeg: null,
      nav2ToFrom: null,
      ilsIdent: null,
      ilsAirport: null,
      ilsRunway: null,
      ilsCourseTrue: null,
      ilsGsAngle: null,
      ilsCat: null,
      locDots: 0,
      gsDots: 0,
      locValid: false,
      gsValid: false,
      dmeNm: null,
      runwayCourseTrue: null,
      runwayThresholdLat: null,
      runwayThresholdLon: null,
      runwayFarLat: null,
      runwayFarLon: null,
      runwayLengthFt: null,
      runwayElevFt: null,
      runwayXtkNm: 0,
      runwayTrackErrorDeg: 0,
    },

    flightPlan,
    secFlightPlan: null,
    holdIdent: null,
    holdActive: false,
    perf: {
      v1: 145,
      vr: 150,
      v2: 155,
      flexC: 55,
      vapp: 140,
      transAltFt: 5000,
      costIndex: 30,
      paxCount: 150,
      cargoKg: 2000,
      cgPct: 25,
    },
    nextWpIdent: null,
    nextWpDistNm: 0,
    nextWpCourseTrue: null,
    nextWpAltCstrFt: null,
    nextWpSpdCstrKt: null,
    distToDestNm: 0,
    eteMin: 0,
    tdDistNm: null,
    tdLat: null,
    tdLon: null,
    managedSpeedKt: 250,
    managedMach: 0.78,
    targetSpeedKt: 250,
    targetMach: 0.78,
    targetIsMach: false,
    efobKg: 6500,
    efobTimeMin: 0,
    weatherPreset: 'CAVOK',
    metar: '',
    atis: '',
    tawsAlert: null,
    tcasAlert: null,
    tcasRaCmd: null,
    traffic: [],

    callout: { text: '', at: 0, seq: 0 },

    mcduMessage: '',
    mcduMessageAt: 0,
    alerts: {
      apOffAt: 0,
      athrOffAt: 0,
      speedLow: false,
      stall: false,
      overspeed: false,
      hardLandingAt: 0,
      message: null,
      messageAt: 0,
    },
  };
}

export const FLAPS_LABELS = ['UP', '1', '2', '3', 'FULL'] as const;

export function flapLabel(flaps: number): string {
  return FLAPS_LABELS[Math.max(0, Math.min(FLAPS_LABELS.length - 1, flaps))];
}

export function athrModeLabel(mode: AthrMode): string {
  switch (mode) {
    case 'SPEED':
      return 'SPEED';
    case 'MACH':
      return 'MACH';
    case 'THR_CLB':
      return 'THR CLB';
    case 'THR_IDLE':
      return 'THR IDLE';
    case 'THR_LVR':
      return 'THR LVR';
    case 'MAN_TOGA':
      return 'MAN TOGA';
    case 'MAN_FLX':
      return 'MAN FLX';
  }
}
