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
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Electrical synoptic">
      <Box action="bat1" x={16} y={10} label="BAT 1" value={`${Math.round(e.batteryVoltage)} V`} tone={e.bat1 ? 'ok' : 'off'} />
      <Box action="extPwr" x={112} y={10} label="EXT PWR" value={e.extPwr ? 'ON' : 'OFF'} tone={e.extPwr ? 'ok' : 'off'} />
      <Box action="apuGen" x={208} y={10} label="APU GEN" value={e.apuGenPowered ? 'ON' : 'OFF'} tone={e.apuGenPowered ? 'ok' : 'off'} />
      <Box action="bat2" x={304} y={10} label="BAT 2" value={`${Math.round(e.batteryVoltage)} V`} tone={e.bat2 ? 'ok' : 'off'} />

      <Box action="gen1" x={16} y={62} label="GEN 1" value={e.gen1Powered ? 'ONLINE' : 'OFF'} tone={e.gen1Powered ? 'ok' : 'off'} />
      <Box action="gen2" x={304} y={62} label="GEN 2" value={e.gen2Powered ? 'ONLINE' : 'OFF'} tone={e.gen2Powered ? 'ok' : 'off'} />

      <Box x={92} y={110} w={92} label="AC BUS 1" value={e.acBusPowered ? '115 V' : 'OFF'} tone={e.acBusPowered ? 'ok' : 'off'} />
      <Box x={216} y={110} w={92} label="AC BUS 2" value={e.acBusPowered ? '400 Hz' : 'OFF'} tone={e.acBusPowered ? 'ok' : 'off'} />
      <Box x={92} y={158} w={92} label="DC BUS 1" value={e.dcBusPowered ? '28 V' : 'OFF'} tone={e.dcBusPowered ? 'ok' : 'off'} />
      <Box x={216} y={158} w={92} label="DC BUS 2" value={e.dcBusPowered ? '28 V' : 'OFF'} tone={e.dcBusPowered ? 'ok' : 'off'} />

      <Line x1={57} y1={44} x2={57} y2={172} on={e.bat1} />
      <Line x1={57} y1={172} x2={92} y2={172} on={e.bat1} />
      <Line x1={345} y1={44} x2={345} y2={172} on={e.bat2} />
      <Line x1={308} y1={172} x2={345} y2={172} on={e.bat2} />
      <Line x1={153} y1={44} x2={153} y2={110} on={e.extPwr} />
      <Line x1={248} y1={44} x2={248} y2={110} on={e.apuGenPowered} />
      <Line x1={57} y1={96} x2={92} y2={96} on={e.gen1Powered} />
      <Line x1={345} y1={96} x2={308} y2={96} on={e.gen2Powered} />
      <Line x1={92} y1={96} x2={92} y2={110} on={e.gen1Powered} />
      <Line x1={308} y1={96} x2={308} y2={110} on={e.gen2Powered} />
      <Line x1={138} y1={140} x2={138} y2={158} on={e.acBusPowered} />
      <Line x1={262} y1={140} x2={262} y2={158} on={e.acBusPowered} />
      <Line x1={184} y1={125} x2={216} y2={125} on={e.acBusPowered} />
      <Line x1={184} y1={173} x2={216} y2={173} on={e.dcBusPowered} />
      <text className="syn-tiny" x={200} y={104} textAnchor="middle">AC ESS</text>
      <text className={`syn-tiny ${e.acEssPowered ? 'syn-ok' : ''}`} x={70} y={198} textAnchor="middle">AC ESS {e.acEssPowered ? 'ON' : 'OFF'}</text>
      <text className={`syn-tiny ${e.dcEssPowered ? 'syn-ok' : ''}`} x={200} y={198} textAnchor="middle">DC ESS {e.dcEssPowered ? 'ON' : 'OFF'}</text>
      <text
        className={`syn-tiny syn-clickable-text ${e.ratPowered ? 'syn-ok' : ''}`}
        data-syn-action="rat"
        role="button"
        tabIndex={0}
        x={330}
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
  const circuits = [
    { name: 'GREEN', c: hyd.green, y: 18 },
    { name: 'BLUE', c: hyd.blue, y: 82 },
    { name: 'YELLOW', c: hyd.yellow, y: 146 },
  ];
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Hydraulic synoptic">
      {circuits.map(({ name, c, y }) => (
        <g key={name}>
          <Box action={name === 'GREEN' ? 'hydGreen' : name === 'BLUE' ? 'hydBlue' : 'hydYellow'} x={10} y={y} w={84} label={name} value={c.pumpOn ? 'PUMP ON' : 'OFF'} tone={c.pumpOn ? 'ok' : 'off'} />
          <rect className="syn-gauge" x={108} y={y + 8} width={210} height={16} rx={3} />
          <rect
            className={`syn-gauge-fill ${c.pressurePsi > 1000 ? 'ok' : 'warn'}`}
            x={110}
            y={y + 10}
            width={Math.max(2, Math.min(206, (c.pressurePsi / 3000) * 206))}
            height={12}
            rx={2}
          />
          <text className="syn-value" x={330} y={y + 21}>{Math.round(c.pressurePsi)} PSI</text>
          <text className="syn-tiny" x={108} y={y + 2}>RES {Math.round(c.reservoirPct)} %</text>
        </g>
      ))}
      <Line x1={200} y1={50} x2={200} y2={82} on={hyd.ptuActive} />
      <Line x1={200} y1={114} x2={200} y2={146} on={hyd.ptuActive} />
      <Dot action="ptu" x={200} y={82} on={hyd.ptuActive} label={hyd.ptuActive ? 'PTU ACTIVE' : 'PTU'} />
      <text className="syn-value" x={200} y={192} textAnchor="middle">BRAKES {Math.round(hyd.brakePressurePsi)} PSI · {Math.round(hyd.brakeTempC)} °C</text>
    </svg>
  );
}

function Press({ s }: { s: SimState }) {
  const p = s.systems.press;
  const alt = Math.min(10000, Math.max(0, p.cabinAltFt));
  const y = 170 - (alt / 10000) * 130;
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Pressurization synoptic">
      <rect className="syn-box" x={70} y={20} width={90} height={160} rx={8} />
      {[0, 2000, 4000, 6000, 8000, 10000].map((v) => (
        <g key={v}>
          <line className="syn-line off" x1={162} y1={170 - (v / 10000) * 130} x2={176} y2={170 - (v / 10000) * 130} />
          <text className="syn-tiny" x={180} y={173 - (v / 10000) * 130}>{v}</text>
        </g>
      ))}
      <line className="syn-line on" x1={92} y1={y} x2={138} y2={y} />
      <text className="syn-value" x={115} y={y - 7} textAnchor="middle">{Math.round(p.cabinAltFt)} FT</text>
      <Box x={255} y={34} w={120} label="DELTA P" value={`${p.deltaPsi.toFixed(1)} PSI`} tone={p.deltaPsi > 9 ? 'warn' : 'ok'} />
      <Box action="outflowUp" x={255} y={90} w={120} label="OUTFLOW" value={`${Math.round(p.outflow * 100)} %`} tone={p.outflow > 0.8 ? 'warn' : 'ok'} />
      <Box action="pressMode" x={255} y={146} w={120} label="MODE" value={p.mode} tone={p.mode === 'AUTO' ? 'ok' : 'warn'} />
      <text className="syn-tiny" x={70} y={195}>CABIN ALT</text>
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
      <text className="syn-value" x={200} y={192} textAnchor="middle">
        BRAKES {Math.round(hyd.brakePressurePsi)} PSI · {Math.round(hyd.brakeTempC)} °C
      </text>
    </svg>
  );
}

function Fctl({ s }: { s: SimState }) {
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Flight controls synoptic">
      <path className="syn-fuselage" d="M200 12 L200 186 M200 70 L120 104 L120 116 L200 96 L280 116 L280 104 Z M200 164 L170 184 L230 184 Z" />
      <rect className={`syn-surface syn-clickable ${s.flaps > 0 ? 'on' : 'off'}`} data-syn-action="flapsDown" role="button" tabIndex={0} x={132} y={110} width={40} height={7} rx={2} />
      <rect className={`syn-surface syn-clickable ${s.flaps > 0 ? 'on' : 'off'}`} data-syn-action="flapsDown" role="button" tabIndex={0} x={228} y={110} width={40} height={7} rx={2} />
      <rect className={`syn-surface syn-clickable ${s.spoilers > 0 ? 'on' : 'warn'}`} data-syn-action="spoilers" role="button" tabIndex={0} x={142} y={98} width={26} height={5} rx={2} />
      <rect className={`syn-surface syn-clickable ${s.spoilers > 0 ? 'on' : 'warn'}`} data-syn-action="spoilers" role="button" tabIndex={0} x={232} y={98} width={26} height={5} rx={2} />
      <text className="syn-value" x={200} y={190} textAnchor="middle">FLAPS {s.flaps} · SPD BRK {Math.round(s.spoilers * 100)} %{s.spoilerArmed ? ' ARMED' : ''}</text>
      <Box x={10} y={20} w={100} label="AP" value={s.apStatus} tone={s.apStatus === 'OFF' ? 'off' : 'ok'} />
      <Box x={10} y={70} w={100} label="LAT" value={s.latMode ?? '---'} tone={s.latMode ? 'ok' : 'off'} />
      <Box x={10} y={120} w={100} label="VERT" value={s.vertMode ?? '---'} tone={s.vertMode ? 'ok' : 'off'} />
      <Box x={290} y={20} w={100} label="HYD G" value={`${Math.round(s.systems.hyd.green.pressurePsi)}`} tone={s.systems.hyd.green.pressurePsi > 1000 ? 'ok' : 'warn'} />
      <Box x={290} y={70} w={100} label="HYD B" value={`${Math.round(s.systems.hyd.blue.pressurePsi)}`} tone={s.systems.hyd.blue.pressurePsi > 1000 ? 'ok' : 'warn'} />
      <Box x={290} y={120} w={100} label="HYD Y" value={`${Math.round(s.systems.hyd.yellow.pressurePsi)}`} tone={s.systems.hyd.yellow.pressurePsi > 1000 ? 'ok' : 'warn'} />
    </svg>
  );
}

function Eng({ s }: { s: SimState }) {
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Engines synoptic">
      {[0, 1].map((i) => {
        const eng = s.engines[i];
        const x = i === 0 ? 10 : 210;
        const tone = eng.running ? 'ok' : 'off';
        return (
          <g key={i}>
            <rect className={`syn-box ${tone}`} x={x} y={8} width={180} height={180} rx={5} />
            <text className="syn-label syn-clickable-text" data-syn-action={`engMaster${i + 1}`} role="button" tabIndex={0} x={x + 8} y={24}>ENG {i + 1} · MASTER</text>
            <text className={`syn-value ${tone}`} x={x + 172} y={24} textAnchor="end">
              {eng.running ? 'RUN' : eng.startValveOpen ? 'START' : 'OFF'}
            </text>
            <text className="syn-tiny" x={x + 8} y={44}>N1</text>
            <text className="syn-value" x={x + 172} y={44} textAnchor="end">{Math.round(eng.n1)} %</text>
            <rect className="syn-gauge" x={x + 8} y={50} width={164} height={10} rx={2} />
            <rect className="syn-gauge-fill ok" x={x + 10} y={52} width={Math.max(2, Math.min(160, eng.n1 * 1.6))} height={6} rx={1} />
            <text className="syn-tiny" x={x + 8} y={78}>EGT</text>
            <text className="syn-value" x={x + 172} y={78} textAnchor="end">{Math.round(eng.egtC)} °C</text>
            <text className="syn-tiny" x={x + 8} y={98}>N2</text>
            <text className="syn-value" x={x + 172} y={98} textAnchor="end">{Math.round(eng.n2)} %</text>
            <text className="syn-tiny" x={x + 8} y={118}>FF</text>
            <text className="syn-value" x={x + 172} y={118} textAnchor="end">{Math.round(eng.fuelFlowKgH)} kg/h</text>
            <text className="syn-tiny" x={x + 8} y={138}>OIL</text>
            <text className="syn-value" x={x + 172} y={138} textAnchor="end">{Math.round(eng.oilPressurePsi)} PSI · {Math.round(eng.oilTempC)} °C</text>
            <text className="syn-tiny" x={x + 8} y={158}>VIB</text>
            <text className="syn-value" x={x + 172} y={158} textAnchor="end">{eng.vibration.toFixed(2)}</text>
            <text className="syn-tiny" x={x + 8} y={178}>START VALVE</text>
            <text className="syn-value" x={x + 172} y={178} textAnchor="end">{eng.startValveOpen ? 'OPEN' : 'CLOSED'}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Bleed({ s }: { s: SimState }) {
  const air = s.systems.air;
  const apu = s.systems.apu;
  const eng1 = s.engines[0].running;
  const eng2 = s.engines[1].running;
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 200" role="img" aria-label="Bleed synoptic">
      <Box x={10} y={8} w={120} label="ENG 1 BLEED" value={eng1 ? 'OPEN' : 'CLOSED'} tone={eng1 ? 'ok' : 'off'} />
      <Box x={270} y={8} w={120} label="ENG 2 BLEED" value={eng2 ? 'OPEN' : 'CLOSED'} tone={eng2 ? 'ok' : 'off'} />
      <Box action="apuBleed" x={145} y={76} w={110} label="APU BLEED" value={apu.bleedOn ? 'OPEN' : 'CLOSED'} tone={apu.bleedOn ? 'ok' : 'off'} />
      <Box action="pack1" x={22} y={146} w={110} label="PACK 1" value={air.pack1 ? 'ON' : 'OFF'} tone={air.pack1 ? 'ok' : 'off'} />
      <Box action="pack2" x={268} y={146} w={110} label="PACK 2" value={air.pack2 ? 'ON' : 'OFF'} tone={air.pack2 ? 'ok' : 'off'} />
      <Line x1={70} y1={40} x2={70} y2={146} on={eng1} />
      <Line x1={330} y1={40} x2={330} y2={146} on={eng2} />
      <Line x1={200} y1={108} x2={200} y2={128} on={apu.bleedOn} />
      <Line x1={70} y1={128} x2={330} y2={128} on={air.xBleed} />
      <Line x1={200} y1={128} x2={70} y2={128} on={air.xBleed} />
      <Line x1={200} y1={128} x2={330} y2={128} on={air.xBleed} />
      <Dot action="xBleed" x={200} y={128} on={air.xBleed} label={air.xBleed ? 'X BLEED OPEN' : 'X BLEED'} />
      <text className="syn-value" x={200} y={192} textAnchor="middle">
        SUPPLY {air.supply ? 'OK' : 'LOW'} · DUCT {Math.round(air.ductTempC)} °C · {air.packFlow}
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
  ];
  const warnings = s.systems.warnings.items.length;
  return (
    <svg className="ecam-syn-svg" viewBox="0 0 400 220" role="img" aria-label="Status synoptic">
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
      <text className="syn-value" x={200} y={202} textAnchor="middle">
        {warnings === 0 ? 'STATUS NORMAL' : `${warnings} ECAM ALERT(S)`}
      </text>
      <text className="syn-tiny" x={200} y={216} textAnchor="middle">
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
