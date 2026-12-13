import type { SimState } from '../../core/bus';
import type { SdPage } from './ECAM';
import { flapLabel } from '../../core/bus';
import { routeDistanceNm } from '../../fmgc/flightPlan';

function Box({
  x,
  y,
  w = 82,
  h = 32,
  label,
  value,
  tone = 'off',
  action,
}: {
  x: number;
  y: number;
  w?: number;
  h?: number;
  label: string;
  value?: string;
  tone?: 'ok' | 'warn' | 'off';
  action?: string;
}) {
  return (
    <g
      className={action ? 'syn-clickable' : undefined}
      data-syn-action={action}
      role={action ? 'button' : undefined}
      tabIndex={action ? 0 : undefined}
      aria-label={action ? `${label} — control` : undefined}
    >
      <rect className={`syn-box ${tone}`} x={x} y={y} width={w} height={h} rx={3} />
      <text className="syn-label" x={x + 5} y={y + 12}>{label}</text>
      {value && <text className={`syn-value ${tone}`} x={x + w - 5} y={y + 25} textAnchor="end">{value}</text>}
    </g>
  );
}

function Line({
  x1,
  y1,
  x2,
  y2,
  on,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  on?: boolean;
}) {
  return <line className={`syn-line ${on ? 'on' : 'off'}`} x1={x1} y1={y1} x2={x2} y2={y2} />;
}

function Dot({
  x,
  y,
  on,
  label,
  action,
}: {
  x: number;
  y: number;
  on: boolean;
  label?: string;
  action?: string;
}) {
  return (
    <g
      className={action ? 'syn-clickable' : undefined}
      data-syn-action={action}
      role={action ? 'button' : undefined}
      tabIndex={action ? 0 : undefined}
      aria-label={action ? `${label ?? 'Control'} — control` : undefined}
    >
      <circle className={`syn-dot ${on ? 'on' : 'off'}`} cx={x} cy={y} r={4} />
      {label && <text className="syn-tiny" x={x + 7} y={y + 3}>{label}</text>}
    </g>
  );
}

function Elec({ s }: { s: SimState }) {
  const e = s.systems.electrical;
  const ext = e.extPwr || e.apuGenPowered;
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Electrical synoptic">
      <Box action="bat1" x={16} y={10} label="BAT 1" value={e.bat1 ? `${e.batteryVoltage.toFixed(1)} V` : 'OFF'} tone={e.bat1 ? 'ok' : 'off'} />
      <Box action="extPwr" x={112} y={10} label="EXT PWR" value={e.extPwr ? 'ON' : 'OFF'} tone={e.extPwr ? 'ok' : 'off'} />
      <Box action="apuGen" x={208} y={10} label="APU GEN" value={e.apuGenPowered ? 'ON' : 'OFF'} tone={e.apuGenPowered ? 'ok' : 'off'} />
      <Box action="bat2" x={304} y={10} label="BAT 2" value={e.bat2 ? `${e.batteryVoltage.toFixed(1)} V` : 'OFF'} tone={e.bat2 ? 'ok' : 'off'} />

      <Box action="gen1" x={16} y={62} label="GEN 1" value={e.idgDisc[0] ? 'IDG DISC' : e.gen1Powered ? 'ONLINE' : 'OFF'} tone={e.idgDisc[0] ? 'warn' : e.gen1Powered ? 'ok' : 'off'} />
      <Box action="gen2" x={304} y={62} label="GEN 2" value={e.idgDisc[1] ? 'IDG DISC' : e.gen2Powered ? 'ONLINE' : 'OFF'} tone={e.idgDisc[1] ? 'warn' : e.gen2Powered ? 'ok' : 'off'} />

      <Box x={92} y={110} w={92} label="AC BUS 1" value={e.ac1Powered ? '115 V' : 'OFF'} tone={e.ac1Powered ? 'ok' : 'warn'} />
      <Box x={216} y={110} w={92} label="AC BUS 2" value={e.ac2Powered ? '115 V' : 'OFF'} tone={e.ac2Powered ? 'ok' : 'warn'} />
      <Box x={92} y={158} w={92} label="DC BUS 1" value={e.dc1Powered ? '28 V' : 'OFF'} tone={e.dc1Powered ? 'ok' : 'warn'} />
      <Box x={216} y={158} w={92} label="DC BUS 2" value={e.dc2Powered ? '28 V' : 'OFF'} tone={e.dc2Powered ? 'ok' : 'warn'} />

      <Line x1={57} y1={44} x2={57} y2={172} on={e.bat1 && e.dcBatPowered} />
      <Line x1={57} y1={172} x2={92} y2={172} on={e.bat1 && e.dcBatPowered} />
      <Line x1={345} y1={44} x2={345} y2={172} on={e.bat2 && e.dcBatPowered} />
      <Line x1={308} y1={172} x2={345} y2={172} on={e.bat2 && e.dcBatPowered} />
      <Line x1={153} y1={44} x2={153} y2={102} on={e.extPwr} />
      <Line x1={248} y1={44} x2={248} y2={102} on={e.apuGenPowered} />
      <Line x1={153} y1={102} x2={248} y2={102} on={ext && e.busTieClosed} />
      <Line x1={57} y1={96} x2={92} y2={96} on={e.gen1Powered} />
      <Line x1={345} y1={96} x2={308} y2={96} on={e.gen2Powered} />
      <Line x1={92} y1={96} x2={92} y2={110} on={e.gen1Powered} />
      <Line x1={308} y1={96} x2={308} y2={110} on={e.gen2Powered} />
      {/* TR 1 / TR 2 */}
      <Line x1={138} y1={140} x2={138} y2={158} on={e.ac1Powered} />
      <Line x1={262} y1={140} x2={262} y2={158} on={e.ac2Powered} />
      <text className="syn-tiny" x={142} y={152}>TR1</text>
      <text className="syn-tiny" x={266} y={152}>TR2</text>
      {/* Bus tie and DC tie */}
      <Line x1={184} y1={125} x2={216} y2={125} on={e.busTieClosed} />
      <Line x1={184} y1={173} x2={216} y2={173} on={e.dc1Powered && e.dc2Powered} />
      <text
        className={`syn-tiny syn-clickable-text ${e.busTie ? '' : 'syn-warn'}`}
        data-syn-action="busTie"
        role="button"
        tabIndex={0}
        x={200}
        y={120}
        textAnchor="middle"
      >
        {e.busTie ? 'BTC' : 'BTC OFF'}
      </text>
      <text className={`syn-tiny ${e.acEssPowered ? 'syn-ok' : 'syn-warn'}`} x={60} y={198} textAnchor="middle">
        AC ESS {e.acEssPowered ? (e.staticInverterOn ? 'STAT INV' : e.emergencyGenOnline ? 'EMER GEN' : 'ON') : 'OFF'}
      </text>
      <text className={`syn-tiny ${e.dcEssPowered ? 'syn-ok' : 'syn-warn'}`} x={170} y={198} textAnchor="middle">
        DC ESS {e.dcEssPowered ? (e.essTrOn ? 'ESS TR' : 'ON') : 'OFF'}
      </text>
      {e.galyShed && <text className="syn-tiny syn-warn" x={252} y={198} textAnchor="middle">GALY SHED</text>}
      <text
        className={`syn-tiny syn-clickable-text ${e.ratPowered ? 'syn-ok' : ''}`}
        data-syn-action="rat"
        role="button"
        tabIndex={0}
        x={340}
        y={198}
        textAnchor="middle"
      >
        RAT {e.ratDeployed ? (e.ratPowered ? 'POWER' : 'DEPLOYED') : 'STOWED'}
      </text>
    </svg>
  );
}

function Fuel({ s }: { s: SimState }) {
  const f = s.systems.fuel;
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Fuel synoptic">
      <Box x={146} y={10} w={108} h={42} label="CENTER" value={`${Math.round(f.centerKg)} KG`} tone={f.centerKg > 0 ? 'ok' : 'off'} />
      <Box x={32} y={92} w={112} h={50} label="INNER L" value={`${Math.round(f.innerLeftKg)} KG`} tone={f.innerLeftKg > 0 ? 'ok' : 'off'} />
      <Box x={256} y={92} w={112} h={50} label="INNER R" value={`${Math.round(f.innerRightKg)} KG`} tone={f.innerRightKg > 0 ? 'ok' : 'off'} />
      <Box x={32} y={158} w={112} h={28} label="OUTER L" value={`${Math.round(f.outerLeftKg)} KG`} tone={f.outerLeftKg > 0 ? 'ok' : 'off'} />
      <Box x={256} y={158} w={112} h={28} label="OUTER R" value={`${Math.round(f.outerRightKg)} KG`} tone={f.outerRightKg > 0 ? 'ok' : 'off'} />

      <Line x1={200} y1={52} x2={200} y2={70} on={f.centerKg > 0} />
      <Line x1={200} y1={70} x2={144} y2={70} on={f.centerKg > 0} />
      <Line x1={200} y1={70} x2={256} y2={70} on={f.centerKg > 0} />
      <Line x1={144} y1={70} x2={144} y2={92} on={f.centerKg > 0} />
      <Line x1={256} y1={70} x2={256} y2={92} on={f.centerKg > 0} />
      <Line x1={88} y1={142} x2={88} y2={158} on={f.outerLeftKg > 0} />
      <Line x1={312} y1={142} x2={312} y2={158} on={f.outerRightKg > 0} />

      <Dot action="fuelLeft" x={88} y={82} on={f.pumpLeft} label="P1" />
      <Dot action="fuelRight" x={312} y={82} on={f.pumpRight} label="P2" />
      <Dot action="fuelCenter" x={200} y={78} on={f.pumpCenter} label="CTR" />
      <Line x1={144} y1={120} x2={256} y2={120} on={f.xFeed} />
      <text className="syn-tiny syn-clickable-text" data-syn-action="xFeed" role="button" tabIndex={0} x={200} y={134} textAnchor="middle">{f.xFeed ? 'X FEED OPEN' : 'X FEED CLOSED — CLICK'}</text>
      <Line x1={88} y1={60} x2={88} y2={82} on={f.feedPressureLeft} />
      <Line x1={312} y1={60} x2={312} y2={82} on={f.feedPressureRight} />
      <text className="syn-value" x={200} y={196} textAnchor="middle">FOB {Math.round(s.fuelKg)} KG</text>
    </svg>
  );
}

function Hyd({ s }: { s: SimState }) {
  const hyd = s.systems.hyd;
  const e = s.systems.electrical;
  const circuits = [
    { name: 'GREEN', c: hyd.green, y: 18, pump: 'ENG 1 PUMP', action: 'hydGreen' },
    { name: 'YELLOW', c: hyd.yellow, y: 82, pump: 'ENG 2 PUMP', action: 'hydYellow' },
    { name: 'BLUE', c: hyd.blue, y: 146, pump: 'ELEC PUMP', action: 'hydBlue' },
  ];
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Hydraulic synoptic">
      {circuits.map(({ name, c, y, pump, action }) => (
        <g key={name}>
          <Box
            action={action}
            x={10}
            y={y}
            w={92}
            label={name}
            value={!c.pumpOn ? `${pump.split(' ').pop()} OFF` : c.pumpRunning ? pump : `${pump.split(' ').pop()} LO`}
            tone={c.pumpRunning ? 'ok' : c.pumpOn ? 'warn' : 'off'}
          />
          <rect className="syn-gauge" x={112} y={y + 8} width={200} height={16} rx={3} />
          <rect
            className={`syn-gauge-fill ${c.pressurePsi > 1450 ? 'ok' : 'warn'}`}
            x={114}
            y={y + 10}
            width={Math.max(2, Math.min(196, (c.pressurePsi / 3000) * 196))}
            height={12}
            rx={2}
          />
          <text className="syn-value" x={322} y={y + 21}>{Math.round(c.pressurePsi)} PSI</text>
          <text className={`syn-tiny ${c.reservoirPct < 30 ? 'syn-warn' : ''}`} x={112} y={y + 2}>
            RSVR {Math.round(c.reservoirPct)} %{c.leak ? ' · LEAK' : ''}
          </text>
        </g>
      ))}
      {/* PTU between GREEN and YELLOW */}
      <Line x1={250} y1={42} x2={250} y2={90} on={hyd.ptuActive} />
      <Dot
        action="ptu"
        x={250}
        y={64}
        on={hyd.ptuActive}
        label={hyd.ptuActive ? 'PTU ⇄' : !hyd.ptuOn ? 'PTU OFF' : hyd.ptuInhibited ? 'PTU INHIB' : 'PTU AUTO'}
      />
      <text className={`syn-tiny syn-clickable-text ${hyd.yellowElecPump ? 'syn-ok' : ''}`} data-syn-action="yellowElecPump" role="button" tabIndex={0} x={330} y={78}>
        Y ELEC {hyd.yellowElecPump ? (e.ac2Powered ? 'ON' : 'NO PWR') : 'OFF'}
      </text>
      <text className={`syn-tiny ${e.ratPowered ? 'syn-ok' : ''}`} x={330} y={142}>
        RAT {e.ratDeployed ? (e.ratPowered ? 'ON' : 'DEPLOYED') : 'STOWED'}
      </text>
      <text className={`syn-tiny syn-clickable-text ${hyd.blueOvrd ? 'syn-ok' : ''}`} data-syn-action="blueOvrd" role="button" tabIndex={0} x={330} y={192}>
        B OVRD {hyd.blueOvrd ? 'ON' : 'OFF'}
      </text>
    </svg>
  );
}

function Press({ s }: { s: SimState }) {
  const p = s.systems.press;
  const alt = Math.min(10000, Math.max(0, p.cabinAltFt));
  const y = 170 - (alt / 10000) * 130;
  const vs = Math.max(-2000, Math.min(2000, p.cabinVsFpm));
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Pressurization synoptic">
      <text className="syn-label" x={10} y={14}>LDG ELEV</text>
      <text className={`syn-value ${p.ldgElevAuto ? 'ok' : 'warn'}`} x={10} y={30}>
        {p.ldgElevAuto ? 'AUTO' : 'MAN'} {Math.round(p.ldgElevFt / 50) * 50} FT
      </text>
      <rect className="syn-box" x={70} y={40} width={70} height={140} rx={8} />
      {[0, 2000, 4000, 6000, 8000, 10000].map((v) => (
        <g key={v}>
          <line className="syn-line off" x1={142} y1={170 - (v / 10000) * 130} x2={152} y2={170 - (v / 10000) * 130} />
          <text className="syn-tiny" x={155} y={173 - (v / 10000) * 130}>{v / 1000}k</text>
        </g>
      ))}
      <line className={`syn-line ${p.warning ? 'warn' : 'on'}`} x1={82} y1={y} x2={128} y2={y} />
      <text className={`syn-value ${p.warning ? 'warn' : ''}`} x={105} y={y - 6} textAnchor="middle">{Math.round(p.cabinAltFt / 50) * 50}</text>
      <text className="syn-tiny" x={70} y={195}>CAB ALT FT</text>
      <Box x={185} y={8} w={100} label="ΔP" value={`${p.deltaPsi.toFixed(1)} PSI`} tone={p.deltaPsi > 8.5 || p.deltaPsi < -0.4 ? 'warn' : 'ok'} />
      <Box x={290} y={8} w={100} label="V/S" value={`${vs > 0 ? '+' : ''}${Math.round(vs / 50) * 50}`} tone={Math.abs(p.cabinVsFpm) > 1800 ? 'warn' : 'ok'} />
      <Box action="outflowUp" x={185} y={60} w={100} label="OUTFLOW" value={`${Math.round(p.outflow * 100)} %`} tone={p.outflow > 0.95 && !s.onGround ? 'warn' : 'ok'} />
      <Box action="pressMode" x={290} y={60} w={100} label={p.mode === 'AUTO' ? `SYS ${p.activeSys}` : 'MAN'} value={p.mode === 'AUTO' ? p.schedule : 'MAN V/S'} tone={p.mode === 'AUTO' ? 'ok' : 'warn'} />
      <Box x={185} y={112} w={100} label="SAFETY" value={p.safetyValve ? 'OPEN' : 'CLOSED'} tone={p.safetyValve ? 'warn' : 'ok'} />
      <Box action="ramAir" x={290} y={112} w={100} label="RAM AIR" value={p.ramAir ? 'ON' : 'OFF'} tone={p.ramAir ? 'warn' : 'off'} />
      <text className={`syn-value ${s.systems.air.pack1Open ? 'syn-ok' : 'syn-warn'}`} x={210} y={170}>PACK 1</text>
      <text className={`syn-value ${s.systems.air.pack2Open ? 'syn-ok' : 'syn-warn'}`} x={320} y={170}>PACK 2</text>
      {p.paxOxy && <text className="syn-value syn-warn" x={290} y={192} textAnchor="middle">PAX OXY MASKS DEPLOYED</text>}
    </svg>
  );
}

function Doors({ s }: { s: SimState }) {
  const d = s.systems.doors;
  const color = (open: boolean) => (open ? 'warn' : 'ok');
  const door = (x: number, y: number, label: string, open: boolean) => (
    <g>
      <rect className={`syn-door syn-clickable ${color(open)}`} data-syn-action={`door${label}`} role="button" tabIndex={0} x={x} y={y} width={20} height={30} rx={3} />
      <text className="syn-tiny" x={x + 10} y={y + 47} textAnchor="middle">{label}</text>
    </g>
  );
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Doors synoptic">
      <path className="syn-fuselage" d="M120 18 Q200 2 280 18 Q300 100 280 182 Q200 198 120 182 Q100 100 120 18 Z" />
      {door(118, 42, '1L', d.door1L)}
      {door(262, 42, '1R', d.door1R)}
      {door(118, 100, '2L', d.door2L)}
      {door(262, 100, '2R', d.door2R)}
      <rect className={`syn-door syn-clickable ${color(d.cargoFwd)}`} data-syn-action="cargoFwd" role="button" tabIndex={0} x={160} y={56} width={18} height={20} rx={2} />
      <text className="syn-tiny" x={169} y={88} textAnchor="middle">CARGO FWD</text>
      <rect className={`syn-door syn-clickable ${color(d.cargoAft)}`} data-syn-action="cargoAft" role="button" tabIndex={0} x={222} y={132} width={18} height={20} rx={2} />
      <text className="syn-tiny" x={231} y={166} textAnchor="middle">CARGO AFT</text>
      <text className="syn-value" x={200} y={190} textAnchor="middle">
        {s.systems.press.deltaPsi > 0.5 ? 'CABIN PRESSURIZED' : 'CABIN DEPRESSURIZED'}
      </text>
      <text className="syn-tiny syn-clickable-text" data-syn-action="evac" role="button" tabIndex={0} x={200} y={198} textAnchor="middle">
        SLIDES {s.systems.emergency.slidesArmed.filter(Boolean).length} ARM / {s.systems.emergency.slidesDeployed.filter(Boolean).length} DEP · EVAC {s.systems.emergency.evacuationActive ? 'ACTIVE' : 'OFF'}
      </text>
    </svg>
  );
}

function Wheel({ s }: { s: SimState }) {
  const hyd = s.systems.hyd;
  const gear = s.gearDown;
  const leg = (x: number, y: number, label: string, main: boolean) => (
    <g>
      <line className={`syn-line ${gear ? 'on' : 'off'}`} x1={x} y1={60} x2={x} y2={y} />
      <circle className={`syn-wheel ${gear ? 'on' : 'off'}`} cx={x} cy={y} r={main ? 14 : 10} />
      <text className="syn-tiny" x={x} y={y + (main ? 28 : 24)} textAnchor="middle">{label}</text>
    </g>
  );
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Landing gear and brakes synoptic">
      <path className="syn-fuselage" d="M200 14 L200 72 M160 72 L240 72 M200 72 L200 130" />
      {leg(200, 142, 'NOSE', false)}
      {leg(130, 160, 'MAIN L', true)}
      {leg(270, 160, 'MAIN R', true)}
      <Box action="gear" x={10} y={16} w={112} label="TRAIN" value={gear ? 'DOWN' : 'UP'} tone={gear ? 'ok' : 'off'} />
      <Box action="autobrake" x={278} y={16} w={112} label="AUTOBRAKE" value={s.autobrake} tone={s.autobrake === 'OFF' ? 'off' : 'ok'} />
      <Box action="parkingBrake" x={10} y={70} w={112} label="PARK BRAKE" value={s.parkingBrake ? 'ON' : 'OFF'} tone={s.parkingBrake ? 'warn' : 'off'} />
      <Box action="reversers" x={278} y={70} w={112} label="REVERSERS" value={s.reverserDeployed ? 'DEPLOYED' : 'STOWED'} tone={s.reverserDeployed ? 'ok' : 'off'} />
      <text className={`syn-value ${hyd.brakeMode === 'NORM' ? '' : 'syn-warn'}`} x={200} y={186} textAnchor="middle">
        {hyd.brakeMode === 'NORM' ? 'NORM BRK' : hyd.brakeMode === 'ALTN' ? 'ALTN BRK · A/SKID' : hyd.brakeMode === 'ALTN_NO_ASKID' ? 'ALTN BRK · NO A/SKID' : hyd.brakeMode === 'ACCU' ? 'ACCU ONLY' : 'NO BRAKES'}
        {' · '}{Math.round(hyd.brakePressurePsi)} PSI · {Math.round(hyd.brakeTempC)} °C
      </text>
      <text className={`syn-tiny syn-clickable-text ${hyd.brakeFans ? 'syn-ok' : ''}`} data-syn-action="brakeFans" role="button" tabIndex={0} x={200} y={198} textAnchor="middle">
        BRK FAN {hyd.brakeFans ? 'ON' : 'OFF'} · ACCU {Math.round(hyd.brakeAccuPsi)} PSI
      </text>
    </svg>
  );
}

function Fctl({ s }: { s: SimState }) {
  const f = s.systems.fctl;
  const hyd = s.systems.hyd;
  const tone = (ok: boolean) => (ok ? 'ok' : 'warn');
  const lo = (psi: number) => (psi > 1450 ? '' : 'syn-warn');
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Flight controls synoptic">
      <path className="syn-fuselage" d="M200 40 L200 186 M200 90 L120 124 L120 136 L200 116 L280 136 L280 124 Z M200 164 L170 184 L230 184 Z" />
      <text className={`syn-value ${f.law === 'NORMAL' ? 'syn-ok' : 'syn-warn'}`} x={200} y={16} textAnchor="middle">
        {f.law === 'NORMAL' ? 'NORMAL LAW' : f.law === 'ALTN' ? 'ALTN LAW' : f.law === 'DIRECT' ? 'DIRECT LAW' : 'MECH BACKUP'}
      </text>
      <text className="syn-tiny" x={200} y={30} textAnchor="middle">
        <tspan className={lo(hyd.green.pressurePsi)}>G</tspan> <tspan className={lo(hyd.blue.pressurePsi)}>B</tspan> <tspan className={lo(hyd.yellow.pressurePsi)}>Y</tspan>
      </text>
      <rect className={`syn-surface syn-clickable ${s.flaps > 0 ? 'on' : 'off'}`} data-syn-action="flapsDown" role="button" tabIndex={0} x={132} y={130} width={40} height={7} rx={2} />
      <rect className={`syn-surface syn-clickable ${s.flaps > 0 ? 'on' : 'off'}`} data-syn-action="flapsDown" role="button" tabIndex={0} x={228} y={130} width={40} height={7} rx={2} />
      <rect className={`syn-surface syn-clickable ${s.spoilers > 0 ? 'on' : 'warn'}`} data-syn-action="spoilers" role="button" tabIndex={0} x={142} y={118} width={26} height={5} rx={2} />
      <rect className={`syn-surface syn-clickable ${s.spoilers > 0 ? 'on' : 'warn'}`} data-syn-action="spoilers" role="button" tabIndex={0} x={232} y={118} width={26} height={5} rx={2} />
      <Box action="elac1" x={10} y={40} w={56} h={28} label="ELAC 1" tone={tone(f.elacOk[0])} />
      <Box action="elac2" x={70} y={40} w={56} h={28} label="ELAC 2" tone={tone(f.elacOk[1])} />
      <Box action="sec1" x={10} y={74} w={36} h={28} label="SEC1" tone={tone(f.secOk[0])} />
      <Box action="sec2" x={50} y={74} w={36} h={28} label="SEC2" tone={tone(f.secOk[1])} />
      <Box action="sec3" x={90} y={74} w={36} h={28} label="SEC3" tone={tone(f.secOk[2])} />
      <Box action="fac1" x={274} y={40} w={56} h={28} label="FAC 1" tone={tone(f.facOk[0])} />
      <Box action="fac2" x={334} y={40} w={56} h={28} label="FAC 2" tone={tone(f.facOk[1])} />
      <Box x={274} y={74} w={116} h={28} label="ROLL / PITCH" value={`${Math.round(f.rollAuthority * 100)}/${Math.round(f.pitchAuthority * 100)} %`} tone={f.rollAuthority >= 1 && f.pitchAuthority >= 1 ? 'ok' : 'warn'} />
      <text className="syn-value" x={200} y={198} textAnchor="middle">FLAPS {s.flaps} · SPD BRK {Math.round(s.spoilers * 100)} %{s.spoilerArmed ? ' ARMED' : ''}{f.alphaFloor ? ' · A.FLOOR' : ''}</text>
    </svg>
  );
}

/** Small oil gauge arc (oil quantity, oil pressure) with needle and digital value. */
function OilGauge({ x, y, value, max, low, text }: { x: number; y: number; value: number; max: number; low: number; text: string }) {
  const r = 18;
  const pt = (v: number, rr: number) => {
    const a = ((-120 + (Math.max(0, Math.min(max, v)) / max) * 240) * Math.PI) / 180;
    return [x + rr * Math.sin(a), y - rr * Math.cos(a)] as const;
  };
  const [x1, y1] = pt(0, r);
  const [x2, y2] = pt(max, r);
  const [lx, ly] = pt(low, r);
  const [nx, ny] = pt(value, r - 2);
  const tone = value < low ? 'warn' : 'ok';
  return (
    <g>
      <path className="syn-line off" d={`M${lx} ${ly}A${r} ${r} 0 1 1 ${x2} ${y2}`} fill="none" />
      <path className="syn-line warn" d={`M${x1} ${y1}A${r} ${r} 0 0 1 ${lx} ${ly}`} fill="none" />
      <line className={`syn-line ${tone === 'ok' ? 'on' : 'warn'}`} x1={x} y1={y} x2={nx} y2={ny} />
      <text className={`syn-value ${tone}`} x={x} y={y + 16} textAnchor="middle">{text}</text>
    </g>
  );
}

/** ENG SD page (CFM56): F.USED, oil quantity / pressure / temperature, vibrations, start and ignition. */
function Eng({ s }: { s: SimState }) {
  const L_PER_QT = 0.946;
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Engines synoptic">
      <text className="syn-label" x={200} y={20} textAnchor="middle">F.USED</text>
      <text className="syn-tiny" x={200} y={30} textAnchor="middle">KG</text>
      <text className="syn-label" x={200} y={50} textAnchor="middle">OIL</text>
      <text className="syn-tiny" x={200} y={60} textAnchor="middle">QT</text>
      <text className="syn-tiny" x={200} y={102} textAnchor="middle">PSI</text>
      <text className="syn-tiny" x={200} y={140} textAnchor="middle">°C</text>
      <text className="syn-label" x={200} y={158} textAnchor="middle">VIB N1</text>
      <text className="syn-label" x={200} y={172} textAnchor="middle">N2</text>
      {[0, 1].map((i) => {
        const eng = s.engines[i];
        const x = i === 0 ? 110 : 290;
        // shortcut: the sim models one vibration value; N2 shown as 60 % of it until N1/N2 vib are modelled separately.
        const vibN2 = eng.vibration * 0.6;
        const vibTone = (v: number) => (v > 6 ? 'warn' : 'ok');
        const bleedPsi = i === 0 ? s.systems.air.bleed1Psi : s.systems.air.bleed2Psi;
        return (
          <g key={i}>
            <text className="syn-label syn-clickable-text" data-syn-action={`engMaster${i + 1}`} role="button" tabIndex={0} x={x} y={12} textAnchor="middle">
              ENG {i + 1}
            </text>
            <text className="syn-value ok" x={x} y={28} textAnchor="middle">{Math.round((eng.fuelUsedKg || 0) / 10) * 10}</text>
            <OilGauge x={x} y={60} value={eng.oilQtyL / L_PER_QT} max={25} low={4} text={(eng.oilQtyL / L_PER_QT).toFixed(1)} />
            <OilGauge x={x} y={102} value={eng.oilPressurePsi} max={100} low={13} text={String(Math.round(eng.oilPressurePsi))} />
            <text className={`syn-value ${eng.oilTempC > 140 ? 'warn' : 'ok'}`} x={x} y={140} textAnchor="middle">{Math.round(eng.oilTempC)}</text>
            <text className={`syn-value ${vibTone(eng.vibration)}`} x={x} y={158} textAnchor="middle">{eng.vibration.toFixed(1)}</text>
            <text className={`syn-value ${vibTone(vibN2)}`} x={x} y={172} textAnchor="middle">{vibN2.toFixed(1)}</text>
            {/* Start valve, bleed pressure and igniters only during a start. */}
            {(eng.startValveOpen || eng.ignition) && (
              <g>
                <circle className={`syn-dot ${eng.startValveOpen ? 'on' : 'off'}`} cx={x - 20} cy={188} r={4} />
                <text className="syn-value ok" x={x - 10} y={191}>{Math.round(bleedPsi)} PSI</text>
                {eng.ignition && <text className="syn-value ok" x={x + 42} y={191} textAnchor="end">IGN</text>}
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function Bleed({ s }: { s: SimState }) {
  const air = s.systems.air;
  const apu = s.systems.apu;
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Bleed synoptic">
      <Box action="bleed1" x={10} y={8} w={120} label="ENG 1 BLEED" value={air.bleed1Open ? `${Math.round(air.bleed1Psi)} PSI ${Math.round(air.bleed1TempC)}°` : 'SHUT'} tone={air.bleed1Open ? 'ok' : air.bleed1 ? 'off' : 'warn'} />
      <Box action="bleed2" x={270} y={8} w={120} label="ENG 2 BLEED" value={air.bleed2Open ? `${Math.round(air.bleed2Psi)} PSI ${Math.round(air.bleed2TempC)}°` : 'SHUT'} tone={air.bleed2Open ? 'ok' : air.bleed2 ? 'off' : 'warn'} />
      <Box action="apuBleed" x={145} y={60} w={110} label="APU BLEED" value={apu.bleedOn && apu.available ? 'OPEN' : 'SHUT'} tone={apu.bleedOn && apu.available ? 'ok' : 'off'} />
      <Box action="pack1" x={22} y={146} w={110} label="PACK 1" value={air.pack1Open ? `OPEN ${Math.round(air.pack1OutC)}°` : air.pack1 ? 'FAULT' : 'OFF'} tone={air.pack1Open ? 'ok' : air.pack1 ? 'warn' : 'off'} />
      <Box action="pack2" x={268} y={146} w={110} label="PACK 2" value={air.pack2Open ? `OPEN ${Math.round(air.pack2OutC)}°` : air.pack2 ? 'FAULT' : 'OFF'} tone={air.pack2Open ? 'ok' : air.pack2 ? 'warn' : 'off'} />
      <Line x1={70} y1={40} x2={70} y2={146} on={air.bleed1Open || (apu.bleedOn && apu.available)} />
      <Line x1={330} y1={40} x2={330} y2={146} on={air.bleed2Open || (air.xBleed && apu.bleedOn && apu.available)} />
      <Line x1={200} y1={92} x2={200} y2={128} on={apu.bleedOn && apu.available} />
      <Line x1={70} y1={128} x2={200} y2={128} on={apu.bleedOn && apu.available} />
      <Line x1={200} y1={128} x2={330} y2={128} on={air.xBleed} />
      <Dot action="xBleed" x={265} y={128} on={air.xBleed} label={`X BLEED ${air.xBleedSel}`} />
      <text className={`syn-tiny ${air.wingAntiIce ? 'syn-ok' : ''}`} x={70} y={58} textAnchor="middle">{air.wingAntiIce ? 'WING A.ICE' : ''}</text>
      <text className="syn-value" x={200} y={192} textAnchor="middle">
        {air.bleedLeakA || air.bleedLeakB ? 'BLEED LEAK · ' : ''}DUCT {Math.round(air.ductTempC)} °C · FLOW {air.packFlow}
      </text>
    </svg>
  );
}

function Apu({ s }: { s: SimState }) {
  const a = s.systems.apu;
  const e = s.systems.electrical;
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="APU synoptic">
      <g className="syn-clickable" data-syn-action="apuStart" role="button" tabIndex={0} aria-label="Start APU"><circle className="syn-box ok" cx={200} cy={92} r={66} /></g>
      <circle className="syn-gauge" cx={200} cy={92} r={48} />
      <text className="syn-label" x={200} y={72} textAnchor="middle">APU</text>
      <text className="syn-value" x={200} y={96} textAnchor="middle" style={{ fontSize: 18 }}>{Math.round(a.rpm)} %</text>
      <text className="syn-tiny" x={200} y={116} textAnchor="middle">EGT {Math.round(a.egtC)} °C</text>
      <Box action="apuMaster" x={10} y={16} w={100} label="MASTER" value={a.masterOn ? 'ON' : 'OFF'} tone={a.masterOn ? 'ok' : 'off'} />
      <Box x={290} y={16} w={100} label="AVAIL" value={a.available ? 'AVAIL' : a.starting ? 'START' : 'OFF'} tone={a.available ? 'ok' : a.starting ? 'warn' : 'off'} />
      <Box action="apuBleed" x={10} y={140} w={100} label="BLEED" value={a.bleedOn ? 'OPEN' : 'CLOSED'} tone={a.bleedOn ? 'ok' : 'off'} />
      <Box action="apuGen" x={290} y={140} w={100} label="GEN" value={a.genOn ? (e.apuGenPowered ? 'ONLINE' : 'ON') : 'OFF'} tone={e.apuGenPowered ? 'ok' : 'off'} />
      <text className="syn-tiny" x={200} y={194} textAnchor="middle">
        {s.systems.failures.apuFire ? 'APU FIRE — DISCH HANDLE' : `START ${Math.round(a.startTimer)} / 50 s · FF ${Math.round(a.fuelFlowKgH)} kg/h`}
      </text>
    </svg>
  );
}

function Cond({ s }: { s: SimState }) {
  const air = s.systems.air;
  const zones = [
    { label: 'COCKPIT', value: air.cockpitC, target: air.targetCockpitC, x: 10 },
    { label: 'CABIN FWD', value: air.cabinFwdC, target: air.targetCabinFwdC, x: 145 },
    { label: 'CABIN AFT', value: air.cabinAftC, target: air.targetCabinAftC, x: 280 },
  ];
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Air conditioning synoptic">
      <Box action="pack1" x={10} y={8} w={110} label="PACK 1" value={air.pack1 ? 'ON' : 'OFF'} tone={air.pack1 ? 'ok' : 'off'} />
      <Box action="pack2" x={280} y={8} w={110} label="PACK 2" value={air.pack2 ? 'ON' : 'OFF'} tone={air.pack2 ? 'ok' : 'off'} />
      <Box x={145} y={8} w={110} label="DUCT" value={`${Math.round(air.ductTempC)} °C`} tone={air.supply ? 'ok' : 'warn'} />
      {zones.map((z) => (
        <g key={z.label}>
          <rect className={`syn-box ${Math.abs(z.value - z.target) < 1 ? 'ok' : 'warn'}`} x={z.x} y={78} width={110} height={82} rx={4} />
          <text className="syn-label" x={z.x + 55} y={94} textAnchor="middle">{z.label}</text>
          <text className="syn-value" x={z.x + 55} y={122} textAnchor="middle" style={{ fontSize: 16 }}>{Math.round(z.value)} °C</text>
          <text className="syn-tiny" x={z.x + 55} y={144} textAnchor="middle">TARGET {Math.round(z.target)} °C</text>
        </g>
      ))}
      <Line x1={120} y1={40} x2={65} y2={78} on={air.pack1} />
      <Line x1={280} y1={40} x2={335} y2={78} on={air.pack2} />
      <Line x1={200} y1={40} x2={200} y2={78} on={air.supply} />
      <text className="syn-value" x={200} y={190} textAnchor="middle">
        {air.supply ? 'AIR SUPPLY OK' : 'NO BLEED'} · {air.packFlow} · HOT AIR {air.hotAir1 || air.hotAir2 ? 'ON' : 'OFF'}
      </text>
    </svg>
  );
}

function Cruise({ s }: { s: SimState }) {
  const total = Math.max(1, routeDistanceNm(s.flightPlan));
  const progress = Math.min(1, Math.max(0, 1 - s.distToDestNm / total));
  const x = 45 + progress * 310;
  const tdProgress = s.tdDistNm == null ? null : Math.min(1, Math.max(0, 1 - s.tdDistNm / total));
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Cruise synoptic">
      <Line x1={45} y1={92} x2={355} y2={92} on />
      <circle className="syn-dot on" cx={45} cy={92} r={5} />
      <circle className="syn-dot on" cx={355} cy={92} r={5} />
      <text className="syn-tiny" x={45} y={112} textAnchor="middle">{s.flightPlan.origin}</text>
      <text className="syn-tiny" x={355} y={112} textAnchor="middle">{s.flightPlan.destination}</text>
      <path className="syn-plane" d={`M ${x} 82 l 11 10 l -11 10 l 3 -10 z`} />
      <text className="syn-value" x={x} y={70} textAnchor="middle">{Math.round(s.altFt)} FT</text>
      {tdProgress != null && (
        <g>
          <Line x1={45 + tdProgress * 310} y1={82} x2={45 + tdProgress * 310} y2={102} on={false} />
          <text className="syn-tiny" x={45 + tdProgress * 310} y={76} textAnchor="middle">T/D</text>
        </g>
      )}
      <Box x={10} y={132} w={115} label="GS / MACH" value={`${Math.round(s.gsKt)} / ${s.mach.toFixed(2)}`} tone="ok" />
      <Box x={143} y={132} w={115} label="DEST" value={`${Math.round(s.distToDestNm)} NM`} tone="ok" />
      <Box x={276} y={132} w={114} label="ETE" value={`${Math.round(s.eteMin)} MIN`} tone="ok" />
      <text className="syn-value" x={200} y={188} textAnchor="middle">GW {Math.round(s.grossWeightKg / 1000)} T · FOB {Math.round(s.fuelKg)} KG · WIND {Math.round(s.windDirDeg)}°/{Math.round(s.windKt)}</text>
    </svg>
  );
}

function Status({ s }: { s: SimState }) {
  const sys: Array<{ label: string; ok: boolean; page?: SdPage }> = [
    { label: 'ELEC', ok: s.systems.electrical.acBusPowered || s.systems.electrical.acEssPowered || s.systems.electrical.dcEssPowered, page: 'ELEC' },
    { label: 'HYD', ok: s.systems.hyd.green.pressurePsi > 1000, page: 'HYD' },
    { label: 'FUEL', ok: s.fuelKg > 1500, page: 'FUEL' },
    { label: 'AIR', ok: s.systems.air.supply, page: 'COND' },
    { label: 'APU', ok: !s.systems.apu.fault, page: 'APU' },
    { label: 'ADIRS', ok: s.systems.adirs.every((u) => u.aligned) },
    { label: 'DOOR', ok: !s.onGround || (Object.values(s.systems.doors).every((v) => !v)), page: 'DOOR' },
    { label: 'ENG', ok: s.engines.every((e) => e.running), page: 'ENG' },
    { label: 'FIRE', ok: !s.systems.failures.engineFire.some(Boolean) && !s.systems.failures.apuFire, page: 'ENG' },
    { label: 'SMOKE', ok: !s.systems.failures.cargoSmokeFwd && !s.systems.failures.cargoSmokeAft, page: 'DOOR' },
    { label: 'EVAC', ok: !s.systems.emergency.evacuationActive, page: 'DOOR' },
    { label: 'F/CTL', ok: s.systems.fctl.law === 'NORMAL', page: 'FCTL' },
    { label: 'PRESS', ok: !s.systems.press.warning && !s.systems.press.safetyValve, page: 'PRESS' },
    { label: 'BLEED', ok: s.systems.air.pack1Open && s.systems.air.pack2Open, page: 'BLEED' },
    { label: 'AVNCS', ok: !s.systems.avncs.smoke },
  ];
  const warnings = s.systems.warnings.items.length;
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 280" role="img" aria-label="Status synoptic">
      {sys.map((item, i) => {
        const x = 10 + (i % 4) * 98;
        const y = 10 + Math.floor(i / 4) * 62;
        return (
          <g
            key={item.label}
            className={item.page ? 'syn-clickable' : undefined}
            data-syn-action={item.page ? `page:${item.page}` : undefined}
            role={item.page ? 'button' : undefined}
            tabIndex={item.page ? 0 : undefined}
            aria-label={item.page ? `Open ${item.page} page` : undefined}
          >
            <rect className={`syn-box ${item.ok ? 'ok' : 'warn'}`} x={x} y={y} width={88} height={50} rx={4} />
            <text className="syn-label" x={x + 8} y={y + 16}>{item.label}</text>
            <Dot x={x + 12} y={y + 32} on={item.ok} />
            <text className={`syn-tiny`} x={x + 22} y={y + 36}>{item.ok ? 'NORMAL' : 'CHECK'}</text>
          </g>
        );
      })}
      <text className="syn-value" x={200} y={262} textAnchor="middle">
        {warnings === 0 ? 'STATUS NORMAL' : `${warnings} ECAM ALERT(S)`}
      </text>
      <text className="syn-tiny" x={200} y={276} textAnchor="middle">
        PHASE {s.phase} · AP {s.apStatus} · SLIDES {s.systems.emergency.slidesArmed.filter(Boolean).length} ARM / {s.systems.emergency.slidesDeployed.filter(Boolean).length} DEP
      </text>
    </svg>
  );
}

export function EcamSynoptic({
  page,
  state,
  onAction,
}: {
  page: SdPage;
  state: SimState;
  onAction: (id: string) => void;
}) {
  const content = (() => {
    switch (page) {
      case 'ELEC':
        return <Elec s={state} />;
      case 'FUEL':
        return <Fuel s={state} />;
      case 'HYD':
        return <Hyd s={state} />;
      case 'PRESS':
        return <Press s={state} />;
      case 'DOOR':
        return <Doors s={state} />;
      case 'WHEEL':
        return <Wheel s={state} />;
      case 'FCTL':
        return <Fctl s={state} />;
      case 'ENG':
        return <Eng s={state} />;
      case 'BLEED':
        return <Bleed s={state} />;
      case 'APU':
        return <Apu s={state} />;
      case 'COND':
        return <Cond s={state} />;
      case 'CRUISE':
        return <Cruise s={state} />;
      case 'STATUS':
        return <Status s={state} />;
      default:
        return null;
    }
  })();

  const activate = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return;
    const action = target.closest('[data-syn-action]')?.getAttribute('data-syn-action');
    if (action) onAction(action);
  };

  return (
    <div
      className="ecam-syn-wrap"
      onClick={(event) => activate(event.target)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activate(event.target);
        }
      }}
    >
      {content}
    </div>
  );
}
