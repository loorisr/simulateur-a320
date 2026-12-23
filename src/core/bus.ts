/** Typed variable bus: shared state between the simulation and the interface. */

import { createFlightPlan, type FlightPlan } from '../fmgc/flightPlan';
import { DEFAULT_WEATHER, type Weather } from '../sim/weather';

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
  | 'MAN_FLX'
  | 'A_FLOOR';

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
  /** Split distribution: AC BUS 1/2, DC BUS 1/2, DC BAT, TRs, bus tie. */
  ac1Powered: boolean;
  ac2Powered: boolean;
  dc1Powered: boolean;
  dc2Powered: boolean;
  dcBatPowered: boolean;
  busTie: boolean;
  busTieClosed: boolean;
  essTrOn: boolean;
  galyShed: boolean;
  idgDisc: [boolean, boolean];
  idgFault: [boolean, boolean];
  idgOilC: [number, number];
  /** Training failure: AC BUS 1 / 2 short circuit (no source can feed it). */
  busFault: [boolean, boolean];
}

export interface ApuSystem {
  masterOn: boolean;
  starting: boolean;
  running: boolean;
  available: boolean;
  startTimer: number;
  /** Air intake flap, 0 closed to 1 open: the start waits for it. */
  flap: number;
  /** Seconds the APU still runs after MASTER OFF (cooldown after bleed use). */
  coolTimer: number;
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
  /** Pushbuttons of pumps 1 and 2 of each tank (AC BUS 1 / AC BUS 2). */
  pumpLeft: [boolean, boolean];
  pumpRight: [boolean, boolean];
  pumpCenter: [boolean, boolean];
  xFeed: boolean;
  centerMode: 'AUTO' | 'MAN';
  feedPressureLeft: boolean;
  feedPressureRight: boolean;
  lowPressure: boolean;
  fuelTempC: number;
  /** Training failure: leak downstream of the inner tank, per side. */
  leak: [boolean, boolean];
  /** FOB at the first engine start, for the FOB + FU leak check. */
  initFobKg: number;
  /** Outer-to-inner transfer valves (open when inner tank < 750 kg). */
  outerXfer: [boolean, boolean];
}

export interface HydraulicCircuit {
  /** Pushbutton: ENG 1 PUMP (green), ELEC PUMP (blue), ENG 2 PUMP (yellow). */
  pumpOn: boolean;
  pressurePsi: number;
  reservoirPct: number;
  leak: boolean;
  /** True when the main pump of the circuit actually delivers pressure. */
  pumpRunning: boolean;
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
  /** Yellow electric pump (AC BUS 2). */
  yellowElecPump: boolean;
  /** BLUE PUMP OVRD: runs the blue pump on ground without engine. */
  blueOvrd: boolean;
  ptuInhibited: boolean;
  brakeMode: 'NORM' | 'ALTN' | 'ALTN_NO_ASKID' | 'ACCU' | 'NONE';
  brakeFans: boolean;
  /** Main wheels 1-4 (1-2 left, 3-4 right). */
  brakeTempsC: [number, number, number, number];
  tirePsi: [number, number, number, number];
}

export interface LightsState {
  nav: boolean;
  beacon: boolean;
  strobe: boolean;
  landing: boolean;
  taxi: boolean;
  wing: boolean;
  seatBelts: boolean;
  noSmoking: boolean;
}

export interface DoorsState {
  door1L: boolean;
  door1R: boolean;
  door2L: boolean;
  door2R: boolean;
  cargoFwd: boolean;
  cargoAft: boolean;
}

/** Fire pushbutton and extinguisher bottles of one engine or of the APU. */
export interface FireDrill {
  /** FIRE P/B released: squibs armed, fuel / hydraulics / bleed / generator isolated. */
  handle: boolean;
  handleAt: number;
  /** Bottles discharged (the APU only has the first one). */
  agents: [boolean, boolean];
  agentAt: number;
  /** Training: the first bottle is not enough. */
  persistent: boolean;
}

export interface FailuresState {
  /** ENG 1, ENG 2, APU. */
  fireDrill: [FireDrill, FireDrill, FireDrill];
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
  /** Cyan ECAM action lines still to perform. */
  actions?: string[];
  /** Failure that caused this one (shown as an affected system, *SYS). */
  primary?: string;
}

export interface WarningsState {
  items: EcamWarning[];
  masterWarning: boolean;
  masterCaution: boolean;
  warnAck: boolean;
  cautAck: boolean;
  fireTestUntil: number;
  lastKey: string;
  /** Failures removed from the E/WD with CLR, until they disappear or RCL. */
  cleared: string[];
  /** STATUS page called by the last CLR. */
  ecamStatus: boolean;
  emerCancActive: boolean;
  toConfigOk: boolean | null;
  toConfigMsg: string;
  /** FWC flight phase 1-10 (drives T.O / LDG inhibition and memos). */
  fwcPhase: number;
}

export interface AirSystemState {
  pack1: boolean;
  pack2: boolean;
  packFlow: 'LO' | 'NORM' | 'HI';
  hotAir: boolean;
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
  /** ENG BLEED pushbuttons and actual valve positions. */
  bleed1: boolean;
  bleed2: boolean;
  bleed1Open: boolean;
  bleed2Open: boolean;
  bleed1Psi: number;
  bleed2Psi: number;
  bleed1TempC: number;
  bleed2TempC: number;
  xBleedSel: 'AUTO' | 'OPEN' | 'SHUT';
  pack1Open: boolean;
  pack2Open: boolean;
}

export interface AvionicsVentState {
  blowerOvrd: boolean;
  extractOvrd: boolean;
  smoke: boolean;
  smokeTimer: number;
  skinValve: 'OPEN' | 'INTERM' | 'CLOSED';
}

export type ControlLaw = 'NORMAL' | 'ALTN' | 'DIRECT' | 'MECH';

export interface FlightControlsState {
  /** Overhead pushbuttons (true = ON). */
  elac: [boolean, boolean];
  sec: [boolean, boolean, boolean];
  fac: [boolean, boolean];
  /** Computers actually operating (pushbutton + power). */
  elacOk: [boolean, boolean];
  secOk: [boolean, boolean, boolean];
  facOk: [boolean, boolean];
  law: ControlLaw;
  alphaFloor: boolean;
  /** 0..1 authority of roll / pitch surfaces from the hydraulics. */
  rollAuthority: number;
  pitchAuthority: number;
}

export interface PressurizationState {
  mode: 'AUTO' | 'MAN';
  cabinAltFt: number;
  deltaPsi: number;
  outflow: number;
  targetCabinAltFt: number;
  warning: boolean;
  cabinVsFpm: number;
  /** Active cabin pressure controller (alternates at each landing). */
  activeSys: 1 | 2;
  ldgElevFt: number;
  ldgElevAuto: boolean;
  safetyValve: boolean;
  ramAir: boolean;
  paxOxy: boolean;
  schedule: 'GND' | 'TO' | 'CLB' | 'CRZ' | 'DES';
  /** Elevation of the departure field, used as the climb floor. */
  depElevFt: number;
}

export interface SystemsState {
  electrical: ElectricalSystem;
  apu: ApuSystem;
  adirs: [AdirsUnit, AdirsUnit, AdirsUnit];
  fuel: FuelSystemState;
  air: AirSystemState;
  press: PressurizationState;
  hyd: HydraulicSystemState;
  fctl: FlightControlsState;
  avncs: AvionicsVentState;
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
  failure: EngineFailure;
  /** Sim time the start completed (AVAIL shown for 10 s). */
  availAt: number;
  /** Fuel burnt by this engine (ENG SD F.USED). */
  fuelUsedKg: number;
}

export type EngineFailure = 'FLAMEOUT' | 'SEIZURE' | 'DAMAGE' | null;

export interface AdrState {
  on: boolean;
  fault: boolean;
  valid: boolean;
  iasKt: number;
  altFt: number;
  /** Iced pitot: the total pressure is trapped. */
  pitotBlocked: boolean;
  ptFrozenPa: number;
  heatFault: boolean;
}

export interface IrState {
  on: boolean;
  fault: boolean;
  valid: boolean;
}

export interface AirDataState {
  adr: [AdrState, AdrState, AdrState];
  ir: [IrState, IrState, IrState];
  airDataSel: 'NORM' | 'CAPT_3' | 'FO_3';
  attHdgSel: 'NORM' | 'CAPT_3' | 'FO_3';
  /** PROBE/WINDOW HEAT pushbutton ON (otherwise AUTO: engine running or airborne). */
  probeHeatOn: boolean;
  probeHeatActive: boolean;
  isisIasKt: number;
  isisAltFt: number;
  /** ADR airspeeds disagree by more than 16 kt. */
  disagree: boolean;
}

export type FailureId =
  | 'ENG1_FLAMEOUT'
  | 'ENG2_FLAMEOUT'
  | 'ENG1_SEIZURE'
  | 'ENG2_SEIZURE'
  | 'ENG1_DAMAGE'
  | 'ENG2_DAMAGE'
  | 'ENG1_FIRE'
  | 'ENG2_FIRE'
  | 'ENG1_FIRE_2'
  | 'ENG2_FIRE_2'
  | 'APU_FIRE'
  | 'PITOT1'
  | 'PITOT2'
  | 'PITOT3'
  | 'PITOT_ALL'
  | 'PROBE_HEAT'
  | 'ADR1'
  | 'ADR2'
  | 'ADR3'
  | 'IR1'
  | 'IR2'
  | 'IR3'
  | 'FUEL_LEAK_L'
  | 'FUEL_LEAK_R'
  | 'HYD_G_LEAK'
  | 'HYD_B_LEAK'
  | 'HYD_Y_LEAK'
  | 'IDG1'
  | 'IDG2'
  | 'ELAC1'
  | 'ELAC2'
  | 'AVNCS_SMOKE'
  | 'CARGO_SMOKE'
  | 'CARGO_AFT_SMOKE'
  | 'BLEED_LEAK_A'
  | 'BLEED_LEAK_B'
  | 'AC_BUS1'
  | 'AC_BUS2'
  | 'WINDSHEAR';

export type FailureTrigger = 'NOW' | 'ALT' | 'IAS' | 'TIME' | 'V1';

export interface PendingFailure {
  id: number;
  failure: FailureId;
  trigger: FailureTrigger;
  value: number;
}

export interface InstructorState {
  pending: PendingFailure[];
  nextId: number;
  log: Array<{ t: number; text: string }>;
  forceIcing: boolean;
  /** ADIRS alignment in 30 s instead of 7 min. */
  fastAlign: boolean;
}

export interface FlightSample {
  t: number;
  phase: string;
  lat: number;
  lon: number;
  alt: number;
  ias: number;
  vs: number;
  n1: number;
  g: number;
  bank: number;
}

export interface DebriefState {
  samples: FlightSample[];
  lastSampleT: number;
  maxG: number;
  minG: number;
  maxBankDeg: number;
  maxOverspeedKt: number;
  touchdownVsFpm: number | null;
  touchdownG: number | null;
  stallWarnings: number;
}

export interface WindshearState {
  /** Microburst ahead on the path (instructor or STORM approach). */
  active: boolean;
  /** Distance flown into the cell (NM); negative = ahead. */
  progressNm: number;
  headwindKt: number;
  downdraftFpm: number;
  alert: 'NONE' | 'AHEAD' | 'WINDSHEAR';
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
  /** Weather in force (mirrored from the simulation for the UI and save files). */
  weather: Weather;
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
  /** Thrust levers 1 and 2: 0 idle, 0.72 CL, 0.86 FLX/MCT, 1 TOGA. */
  throttleLevers: [number, number];
  thrustRating: 'IDLE' | 'CL' | 'FLX' | 'TOGA';
  onGround: boolean;
  /** Reason of the accident; the simulation is frozen until a new scenario or a load. */
  crashed: string | null;
  flaps: number; // 0, 1, 2, 3, 4 (FULL)
  gearDown: boolean;
  spoilers: number; // 0..1
  spoilerArmed: boolean;
  reverserDeployed: boolean;
  brake: number; // 0..1
  parkingBrake: boolean;
  tiller: number; // nosewheel tiller -1..1 (Q/E keys)
  /** Sidestick deflection -1..1 (pitch + = pull), for the display. */
  stick: { pitch: number; roll: number };
  runwayCond: RunwayCond;
  /** Trimmable horizontal stabilizer (deg, + = nose up), 13.5 UP / 4 DN. */
  thsDeg: number;
  /** Normal law flare mode (below 50 ft RA, manual). */
  flareMode: boolean;
  turbulence: number;
  icingConditions: boolean;
  /** Airframe ice accretion 0..1 (wing anti-ice off in icing). */
  iceAccretion: number;
  windshear: WindshearState;
  airData: AirDataState;
  instructor: InstructorState;
  debrief: DebriefState;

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
  /** Racetrack state: flying to the fix, or the outbound turn + leg. */
  holdPhase: 'INBOUND' | 'OUTBOUND';
  /** Inbound course (true), set at the first fix passage. */
  holdCourseTrue: number | null;
  /** Sim time when the outbound leg ends (0 while still turning outbound). */
  holdLegEndT: number;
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

export function newFireDrill(): FireDrill {
  return { handle: false, handleAt: 0, agents: [false, false], agentAt: 0, persistent: false };
}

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
        failure: null,
        availAt: -999,
        fuelUsedKg: 0,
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
        failure: null,
        availAt: -999,
        fuelUsedKg: 0,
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
        staticInverterOn: false,
        ac1Powered: true,
        ac2Powered: true,
        dc1Powered: true,
        dc2Powered: true,
        dcBatPowered: true,
        busTie: true,
        busTieClosed: false,
        essTrOn: false,
        galyShed: false,
        idgDisc: [false, false],
        idgFault: [false, false],
        idgOilC: [70, 70],
        busFault: [false, false],
      },
      apu: {
        masterOn: false,
        starting: false,
        running: false,
        available: false,
        startTimer: 0,
        flap: 0,
        coolTimer: 0,
        rpm: 0,
        egtC: 15,
        bleedOn: false,
        genOn: true,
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
        pumpLeft: [true, true],
        pumpRight: [true, true],
        pumpCenter: [true, true],
        xFeed: false,
        centerMode: 'AUTO',
        feedPressureLeft: true,
        feedPressureRight: true,
        lowPressure: false,
        fuelTempC: 12,
        leak: [false, false],
        initFobKg: 6500,
        outerXfer: [false, false],
      },
      air: {
        pack1: true,
        pack2: true,
        packFlow: 'NORM',
        hotAir: true,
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
        bleed1: true,
        bleed2: true,
        bleed1Open: true,
        bleed2Open: true,
        bleed1Psi: 40,
        bleed2Psi: 40,
        bleed1TempC: 160,
        bleed2TempC: 160,
        xBleedSel: 'AUTO',
        pack1Open: true,
        pack2Open: true,
      },
      press: {
        mode: 'AUTO',
        cabinAltFt: 0,
        deltaPsi: 0,
        outflow: 1,
        targetCabinAltFt: 497,
        warning: false,
        cabinVsFpm: 0,
        activeSys: 1,
        ldgElevFt: 392,
        ldgElevAuto: true,
        safetyValve: false,
        ramAir: false,
        paxOxy: false,
        schedule: 'GND',
        depElevFt: 497,
      },
      hyd: {
        green: { pumpOn: true, pressurePsi: 3000, reservoirPct: 100, leak: false, pumpRunning: true },
        blue: { pumpOn: true, pressurePsi: 3000, reservoirPct: 100, leak: false, pumpRunning: true },
        yellow: { pumpOn: true, pressurePsi: 3000, reservoirPct: 100, leak: false, pumpRunning: true },
        ptuOn: true,
        ptuActive: false,
        brakePressurePsi: 3000,
        brakeTempC: 20,
        brakeHot: false,
        brakeAccuPsi: 3000,
        antiSkid: true,
        yellowElecPump: false,
        blueOvrd: false,
        ptuInhibited: false,
        brakeMode: 'NORM',
        brakeFans: false,
        brakeTempsC: [20, 20, 20, 20],
        tirePsi: [200, 200, 200, 200],
      },
      fctl: {
        elac: [true, true],
        sec: [true, true, true],
        fac: [true, true],
        elacOk: [true, true],
        secOk: [true, true, true],
        facOk: [true, true],
        law: 'NORMAL',
        alphaFloor: false,
        rollAuthority: 1,
        pitchAuthority: 1,
      },
      avncs: {
        blowerOvrd: false,
        extractOvrd: false,
        smoke: false,
        smokeTimer: 0,
        skinValve: 'OPEN',
      },
      lights: {
        nav: true,
        beacon: true,
        strobe: true,
        landing: false,
        taxi: false,
        wing: false,
        seatBelts: false,
        noSmoking: true,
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
        fireDrill: [newFireDrill(), newFireDrill(), newFireDrill()],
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
        cleared: [],
        ecamStatus: false,
        emerCancActive: false,
        toConfigOk: null,
        toConfigMsg: '',
        fwcPhase: 2,
      },
      engineMode: 'NORM',
    },
    throttleLevers: [0, 0],
    thrustRating: 'IDLE',
    onGround: true,
    crashed: null,
    flaps: 1,
    gearDown: true,
    spoilers: 0,
    spoilerArmed: false,
    reverserDeployed: false,
    brake: 0,
    parkingBrake: true,
    tiller: 0,
    stick: { pitch: 0, roll: 0 },
    runwayCond: 'DRY',
    thsDeg: 1.2,
    flareMode: false,
    turbulence: 0,
    icingConditions: false,
    iceAccretion: 0,
    windshear: { active: false, progressNm: -10, headwindKt: 0, downdraftFpm: 0, alert: 'NONE' },
    airData: {
      adr: [0, 1, 2].map(() => ({
        on: true,
        fault: false,
        valid: true,
        iasKt: 0,
        altFt: 497,
        pitotBlocked: false,
        ptFrozenPa: 0,
        heatFault: false,
      })) as AirDataState['adr'],
      ir: [0, 1, 2].map(() => ({ on: true, fault: false, valid: true })) as AirDataState['ir'],
      airDataSel: 'NORM',
      attHdgSel: 'NORM',
      probeHeatOn: false,
      probeHeatActive: true,
      isisIasKt: 0,
      isisAltFt: 497,
      disagree: false,
    },
    instructor: { pending: [], nextId: 1, log: [], forceIcing: false, fastAlign: false },
    debrief: {
      samples: [],
      lastSampleT: -999,
      maxG: 1,
      minG: 1,
      maxBankDeg: 0,
      maxOverspeedKt: 0,
      touchdownVsFpm: null,
      touchdownG: null,
      stallWarnings: 0,
    },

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
    holdPhase: 'INBOUND',
    holdCourseTrue: null,
    holdLegEndT: 0,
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
    weather: { ...DEFAULT_WEATHER },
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

/** Fills the missing fields from the defaults; throws on a value of the wrong type. */
function fillFrom<T>(defaults: T, value: unknown, path: string): T {
  if (value === undefined) return defaults;
  if (defaults === null) return value as T;
  const bad = () => new Error(`Corrupted progress file (${path})`);
  if (Array.isArray(defaults)) {
    if (!Array.isArray(value) || value.length < defaults.length) throw bad();
    return value.map((v, i) => (i < defaults.length ? fillFrom(defaults[i], v, `${path}[${i}]`) : v)) as T;
  }
  if (typeof defaults === 'object') {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) throw bad();
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = { ...source };
    for (const [key, def] of Object.entries(defaults)) out[key] = fillFrom(def, source[key], `${path}.${key}`);
    return out as T;
  }
  // Labels, modes and nullable readings may legitimately be null; numbers and flags are checked by type.
  if (value !== null && typeof value !== typeof defaults) throw bad();
  if (typeof defaults === 'number' && !Number.isFinite(value)) throw bad();
  return value as T;
}

/** Saves from before the split levers and pump pushbuttons: one value for both. */
function upgradeSave(saved: unknown): unknown {
  const old = structuredClone(saved) as {
    throttleLever?: number;
    throttleLevers?: unknown;
    systems?: { fuel?: Record<string, unknown> };
  } | null;
  if (old && old.throttleLevers === undefined && old.throttleLever !== undefined) {
    old.throttleLevers = [old.throttleLever, old.throttleLever];
  }
  const fuel = old?.systems?.fuel;
  for (const key of ['pumpLeft', 'pumpRight', 'pumpCenter']) {
    if (fuel && typeof fuel[key] === 'boolean') fuel[key] = [fuel[key], fuel[key]];
  }
  return old;
}

/** Validates a saved state; fields added since an older save get their defaults. */
export function restoreState(input: unknown): SimState {
  const saved = upgradeSave(input);
  const defaults = createInitialState();
  // The route is variable-length: its legs are checked below, not against the default route.
  const s = fillFrom({ ...defaults, flightPlan: { ...defaults.flightPlan, legs: [] as FlightPlan['legs'] } }, saved, 'state');
  if (!(saved as SimState | null)?.flightPlan?.legs) s.flightPlan = defaults.flightPlan;
  for (const leg of [...s.flightPlan.legs, ...(s.secFlightPlan?.legs ?? [])]) {
    if (!leg || !Number.isFinite(leg.lat) || !Number.isFinite(leg.lon)) throw new Error('Corrupted progress file (flight plan)');
  }
  return s;
}

export const FLAPS_LABELS = ['UP', '1', '2', '3', 'FULL'] as const;

/** Sim clock as UTC hh:mm:ss (the session starts at 10:00 UTC). */
export function utcClock(state: SimState): string {
  const total = 10 * 3600 + state.time;
  const h = Math.floor(total / 3600) % 24;
  const m = Math.floor((total % 3600) / 60);
  const s = Math.floor(total % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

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
    case 'A_FLOOR':
      return 'A.FLOOR';
  }
}

/** Shows a message in the MCDU scratchpad (the UI keys on the timestamp). */
export function mcduMessage(s: SimState, text: string): void {
  s.mcduMessage = text;
  s.mcduMessageAt = Date.now();
}

/** Shows a 6-second banner alert. */
export function alertMessage(s: SimState, text: string): void {
  s.alerts.message = text;
  s.alerts.messageAt = Date.now();
}
