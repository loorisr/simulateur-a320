/** Pedagogical monitor: next procedure step and deviations from a stabilized flight. */

import type { SimState } from '../core/bus';
import { vappKt, vlsKt, vmoKt } from '../fmgc/performance';
import { CHECKLIST_GROUPS } from './checklist';

export interface TutorAdvice {
  /** Next checklist step after the last completed one, or null at the end. */
  next: { group: string; label: string } | null;
  /** Deviations to correct now, most urgent first. */
  deviations: string[];
}

const STEPS = CHECKLIST_GROUPS.flatMap((g) =>
  g.items.filter((i) => i.auto).map((i) => ({ group: g.title, label: i.label, done: i.auto! })),
);

export function tutorAdvice(s: SimState): TutorAdvice {
  let last = -1;
  STEPS.forEach((step, i) => {
    if (step.done(s)) last = i;
  });
  const nextStep = STEPS.slice(last + 1).find((step) => !step.done(s));

  const d: string[] = [];
  const ias = s.iasKt;
  if (s.onGround) {
    if (s.gsKt > 30 && (s.phase === 'PREFLIGHT' || (s.phase === 'DONE' && s.gsKt < 60))) {
      d.push(`TAXI SPEED ${Math.round(s.gsKt)} KT — MAX 30`);
    }
  } else {
    const vmo = vmoKt(s.altFt);
    const vls = Math.round(vlsKt(s));
    if (ias > vmo) d.push(`OVERSPEED — REDUCE BELOW ${vmo} KT`);
    else if (s.altFt < 10000 && ias > 260 && s.phase !== 'APPROACH') d.push('SPEED LIMIT 250 KT BELOW FL100');
    if (s.aglFt > 50 && ias < vls - 5) d.push(`SPEED LOW — VLS ${vls} KT`);
    if (Math.abs(s.bankDeg) > 33) d.push(`BANK ${Math.round(Math.abs(s.bankDeg))}° — MAX 33°`);
    if (s.pitchDeg > 25) d.push('PITCH HIGH — LOWER THE NOSE');
    if (s.pitchDeg < -15) d.push('PITCH LOW — RAISE THE NOSE');

    // Stabilized approach criteria below 1000 ft.
    if (s.phase === 'APPROACH' && s.radioAltFt < 1000) {
      if (!s.gearDown) d.push('GEAR NOT DOWN');
      if (s.flaps < 3) d.push('NOT STABILIZED — FLAPS 3 / FULL');
      const vapp = Math.round(vappKt(s));
      if (ias > vapp + 10) d.push(`FAST — VAPP ${vapp} KT`);
      if (s.vsFpm < -1000) d.push(`SINK RATE ${Math.round(s.vsFpm)} FPM`);
      if (s.radio.locValid && Math.abs(s.radio.locDots) > 1) d.push(`LOCALIZER ${Math.abs(s.radio.locDots).toFixed(1)} DOT`);
      if (s.radio.gsValid && Math.abs(s.radio.gsDots) > 1) {
        d.push(s.radio.gsDots > 0 ? 'BELOW GLIDESLOPE' : 'ABOVE GLIDESLOPE');
      }
    }
  }
  return { next: nextStep ? { group: nextStep.group, label: nextStep.label } : null, deviations: d };
}

export function TutorPanel({ state }: { state: SimState }) {
  const { next, deviations } = tutorAdvice(state);
  return (
    <div className="glareshield-plaque tutor-panel">
      <span>INSTRUCTOR MONITOR</span>
      <div className="tutor-devs" aria-live="polite">
        {deviations.length === 0 ? (
          <p className="tutor-ok">ON PROFILE</p>
        ) : (
          deviations.slice(0, 3).map((text) => <p key={text} className="tutor-dev">{text}</p>)
        )}
      </div>
      {next && (
        <p className="tutor-next">
          NEXT · {next.group}
          <b>{next.label}</b>
        </p>
      )}
    </div>
  );
}
