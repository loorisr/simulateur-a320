/** Message protocol between the UI and the Web Worker. */

import type { AutobrakeMode, FailureId, FailureTrigger, RunwayCond, SimState } from '../core/bus';
import type { SystemControl } from '../systems';
import type { Weather } from '../sim/weather';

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
  | { type: 'axis'; pitch: number; roll: number; tiller?: number }
  | { type: 'brake'; value: number }
  | { type: 'trim'; direction: number }
  | {
      type: 'instructor';
      action: 'schedule' | 'cancel' | 'clear' | 'icing' | 'fastAlign' | 'weather';
      failure?: FailureId;
      weather?: Partial<Weather>;
      trigger?: FailureTrigger;
      value?: number;
      id?: number;
    }
  /** Both thrust levers, or only the one of `engine`. */
  | { type: 'throttle'; value: number; engine?: 0 | 1 }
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
        | 'directToPoint'
        | 'hold'
        | 'holdClear'
        | 'secCopy'
        | 'secSwap'
        | 'secErase'
        | 'setConstraint'
        | 'missedApproach'
        | 'takeoffCalc'
        | 'setCostIndex'
        | 'setLoad'
        | 'setWeatherPreset'
        | 'setFuelTotal'
        | 'setRunwayCond';
      origin?: string;
      destination?: string;
      value?: number;
      ident?: string;
      index?: number;
      altFt?: number | null;
      spdKt?: number | null;
      cond?: RunwayCond;
      runway?: string | null;
      field?: 'v1' | 'vr' | 'v2' | 'flex' | 'vapp' | 'transAlt' | 'costIndex' | 'pax' | 'cargo' | 'cg';
      radio?: 'nav1' | 'nav2' | 'ils';
      lat?: number;
      lon?: number;
    }
  | { type: 'system'; control: SystemControl }
  | {
      type: 'sim';
      action: 'pause' | 'resume' | 'timeScale' | 'reset' | 'loadState';
      value?: number;
      scenarioId?: string;
      state?: SimState;
      weather?: Weather;
    }
  | { type: 'requestState' };

/** `samplesUnchanged`: debrief samples were left out, keep the previous ones. */
export type WorkerMessage = { type: 'state'; state: SimState; samplesUnchanged?: boolean };
