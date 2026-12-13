/** Computation of the FMA (Flight Mode Annunciator) texts. */

import type { SimState } from '../core/bus';
import { athrModeLabel } from '../core/bus';
import { autolandCapability } from './autoland';

export interface FmaDisplay {
  athr: string;
  vertActive: string;
  vertArmed: string;
  latActive: string;
  latArmed: string;
  capability: string;
  status: string;
}

export function computeFma(s: SimState): FmaDisplay {
  const athr = s.athr || s.athrMode === 'A_FLOOR' ? athrModeLabel(s.athrMode) : s.athrMode === 'MAN_TOGA'
    ? 'MAN TOGA'
    : s.athrMode === 'MAN_FLX'
      ? 'MAN FLX'
      : '---';

  let vertActive = '';
  switch (s.vertMode) {
    case 'ALT':
      vertActive = 'ALT';
      break;
    case 'ALT_CPT':
      vertActive = 'ALT*';
      break;
    case 'VS':
      vertActive = 'V/S';
      break;
    case 'OP_CLB':
      vertActive = 'OP CLB';
      break;
    case 'OP_DES':
      vertActive = 'OP DES';
      break;
    case 'CLB':
      vertActive = 'CLB';
      break;
    case 'DES':
      vertActive = 'DES';
      break;
    case 'GS':
      vertActive = 'G/S';
      break;
    case 'GS_CPT':
      vertActive = 'G/S*';
      break;
    case 'SRS':
      vertActive = 'SRS';
      break;
    case 'LAND':
      vertActive = 'LAND';
      break;
    case 'FLARE':
      vertActive = 'FLARE';
      break;
    case 'ROLL_OUT':
      vertActive = 'ROLL OUT';
      break;
    default:
      vertActive = '---';
  }

  let latActive = '';
  switch (s.latMode) {
    case 'HDG':
      latActive = 'HDG';
      break;
    case 'TRK':
      latActive = 'TRK';
      break;
    case 'NAV':
      latActive = 'NAV';
      break;
    case 'LOC':
      latActive = 'LOC';
      break;
    case 'RWY':
      latActive = 'RWY';
      break;
    case 'GA_TRK':
      latActive = 'GA TRK';
      break;
    default:
      latActive = '---';
  }

  let vertArmed = '';
  if (s.vertArmed === 'ALT') vertArmed = 'ALT';
  else if (s.vertArmed === 'GS') vertArmed = 'G/S';
  else if (s.vertArmed === 'CLB') vertArmed = 'CLB';
  else if (s.vertArmed === 'DES') vertArmed = 'DES';

  let latArmed = '';
  if (s.latArmed === 'NAV') latArmed = 'NAV';
  else if (s.latArmed === 'LOC') latArmed = 'LOC';

  const approachActive =
    s.latArmed === 'LOC' ||
    s.vertArmed === 'GS' ||
    s.latMode === 'LOC' ||
    s.vertMode === 'GS' ||
    s.vertMode === 'GS_CPT' ||
    s.vertMode === 'LAND' ||
    s.vertMode === 'FLARE' ||
    s.vertMode === 'ROLL_OUT';
  let capability = '---';
  if (approachActive) {
    const cap = autolandCapability(s);
    if (cap !== 'NONE') capability = cap;
  }

  let status: string;
  if (s.ap1 && s.ap2) status = 'AP1+2';
  else if (s.ap1) status = 'AP1';
  else if (s.ap2) status = 'AP2';
  else if (s.fd) status = s.fd ? 'FD 1' : '---';
  else status = '---';

  return {
    athr,
    vertActive,
    vertArmed,
    latActive,
    latArmed,
    capability,
    status,
  };
}
