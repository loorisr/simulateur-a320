/** ADIRS simplifié : grandeurs affichées, vent, température, alarmes de vitesse. */

import type { SimState } from '../core/bus';
import { clamp, norm360 } from '../core/units';
import { isaAtAltitude } from './atmosphere';
import { windAt, type Weather } from './weather';
import { vlsKt, vmoKt } from '../fmgc/performance';
import { magneticVariationDeg } from '../core/geo';

export function updateAdirs(s: SimState, weather: Weather): void {
  s.magVarDeg = magneticVariationDeg(s.lat, s.lon);
  s.hdgMagDeg = norm360(s.hdgTrueDeg - s.magVarDeg);
  s.trackMagDeg = norm360(s.trackTrueDeg - s.magVarDeg);

  const wind = windAt(Math.max(0, s.altFt), weather);
  s.windDirDeg = wind.directionDeg;
  s.windKt = wind.speedKt;

  const atmo = isaAtAltitude(s.altFt);
  s.oatC = atmo.temperatureK - 273.15 + s.isaDevC;
  s.baroAltFt = s.altFt;
  s.aglFt = Math.max(0, s.altFt - s.groundElevFt);

  const qnhCorrection = s.baroStd ? 0 : (s.qnhHpa - 1013.25) * 27;
  s.baroAltFt = s.altFt + qnhCorrection;

  // Radio-sonde : au-dessus de la piste quand un ILS est suivi, sinon relief local.
  const nearIls =
    s.radio.runwayElevFt != null &&
    s.radio.dmeNm != null &&
    s.radio.dmeNm < 30 &&
    (s.radio.locValid || s.radio.gsValid || s.phase === 'APPROACH');
  s.radioAltFt = s.onGround
    ? 0
    : nearIls
      ? Math.max(0, s.altFt - (s.radio.runwayElevFt ?? s.groundElevFt))
      : s.aglFt;

  const vls = vlsKt(s);
  s.alerts.speedLow = !s.onGround && s.iasKt < vls && s.iasKt > 20;
  s.alerts.stall = !s.onGround && s.iasKt < vls * 0.85;
  s.alerts.overspeed = !s.onGround && (s.iasKt > vmoKt(s.altFt) + 4 || s.mach > 0.82);
  clamp(s.vsFpm, -7000, 6000);
}
