/** Feux extérieurs et panneaux lumineux (logique seule, sans vue extérieure). */

import type { SimState } from '../core/bus';

export type LightControl = 'navLight' | 'beaconLight' | 'strobeLight' | 'landingLight' | 'taxiLight' | 'wingLight';

export function handleLightControl(s: SimState, control: LightControl): void {
  const l = s.systems.lights;
  if (control === 'navLight') l.nav = !l.nav;
  else if (control === 'beaconLight') l.beacon = !l.beacon;
  else if (control === 'strobeLight') l.strobe = !l.strobe;
  else if (control === 'landingLight') l.landing = !l.landing;
  else if (control === 'taxiLight') l.taxi = !l.taxi;
  else l.wing = !l.wing;
}
