/** Protocole de messages entre l'interface et le Web Worker. */

import type { AutobrakeMode, SimState } from '../core/bus';
import type { SystemControl } from '../systems';

export type FcuControl = 'spd' | 'hdg' | 'alt' | 'vs' | 'baro';
export type FcuAction = 'push' | 'pull' | 'up' | 'down' | 'std';
export type ApButton =
  | 'ap1'
  | 'ap2'
  | 'athr'
  | 'loc'
  | 'appr'
  | 'exped'
  | 'disconnect'
  | 'toga';

export type SimCommand =
  | { type: 'axis'; pitch: number; roll: number }
  | { type: 'brake'; value: number }
  | { type: 'throttle'; value: number }
  | { type: 'fcu'; control: FcuControl; action: FcuAction; value?: number }
  | { type: 'toggle'; what: 'spdMach' | 'hdgTrk' | 'vsFpa' | 'fd' | 'ls' }
  | { type: 'ap'; button: ApButton }
  | {
      type: 'config';
      action:
        | 'flapsUp'
        | 'flapsDown'
        | 'gear'
        | 'spoilers'
        | 'spoilersArm'
        | 'parkingBrake'
        | 'spoilersDisarm'
        | 'reversers'
        | 'autobrake';
      autobrake?: AutobrakeMode;
    }
  | {
      type: 'mcdu';
      action:
        | 'init'
        | 'setCruiseAlt'
        | 'insertWaypoint'
        | 'directTo'
        | 'deleteLeg'
        | 'setArrival'
        | 'setSid'
        | 'setStar'
        | 'setPerf'
        | 'setQnh'
        | 'setRadio'
        | 'directToPoint';
      origin?: string;
      destination?: string;
      value?: number;
      ident?: string;
      index?: number;
      runway?: string | null;
      field?: 'v1' | 'vr' | 'v2' | 'flex' | 'vapp' | 'transAlt';
      radio?: 'nav1' | 'nav2' | 'ils';
      lat?: number;
      lon?: number;
    }
  | { type: 'system'; control: SystemControl }
  | {
      type: 'sim';
      action: 'pause' | 'resume' | 'timeScale' | 'reset';
      value?: number;
      scenarioId?: string;
    }
  | { type: 'requestState' };

export type WorkerMessage = { type: 'state'; state: SimState };
