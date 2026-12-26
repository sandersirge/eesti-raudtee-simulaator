// Automatic train protection (veduriautomaatsignalisatsioon, ALS) with the cab signal and the
// vigilance device, ported from TrainProtection.hpp / .cpp.
import { BlockSignalling } from './block-signalling';
import * as C from './constants';
import { isReducedSpeedAspect, SignalAspect } from './signal';
import { Direction, Eastbound, NoId, Track, TrackPath, TurnoutPositions, WalkPiece } from './track';
import { Train } from './train';
import { TrainControls } from './train-controls';

/** Vedurifoor (cab signal) indications, juhend 13.1, ordered from least to most restrictive. */
export enum CabAspect {
  White = 0, // ALS on, no code from the wayside (e.g. running on a call-on signal)
  Green = 1, // signal ahead shows green
  Yellow = 2, // signal ahead shows yellow
  YellowRed = 3, // signal ahead shows red: proceed prepared to stop
  Red = 4, // a red signal was passed
}

export function cabAspectName(aspect: CabAspect): string {
  switch (aspect) {
    case CabAspect.White:
      return 'VALGE';
    case CabAspect.Green:
      return 'ROHELINE';
    case CabAspect.Yellow:
      return 'KOLLANE';
    case CabAspect.YellowRed:
      return 'KOLLANE + PUNANE';
    case CabAspect.Red:
      return 'PUNANE';
  }
}

/**
 * A temporary speed restriction (ajutine kiiruse vähendamine, juhend 15.2.2 and 16.10-16.11): the
 * stretch between the "ohtliku koha algus" signs must be run at speedKmh by the whole train.
 */
export interface SpeedRestriction {
  fromX: number;
  toX: number;
  speedKmh: number;
}

/** A point a train must stop before, in its direction (a red barrier signal). */
export interface StopPoint {
  x: number;
  direction: Direction;
}

export interface ProtectionStatus {
  cabAspect: CabAspect;
  permittedSpeedKmh: number;
  overspeedWarning: boolean;
  /** Latched until standstill + acknowledgement. */
  emergencyBrake: boolean;
  /** Signal passed at danger. */
  spad: boolean;
  /** Running past a call-on signal, max 20 km/h. */
  callOnMode: boolean;
  /** Passing diverging turnouts after two yellows, max 40 km/h. */
  reducedSpeed: boolean;
  /** Set by a two-yellow signal: the rear must be past this chainage to lift the reduced speed. */
  reducedSpeedPending: boolean;
  reducedSpeedUntilX: number;
  /** Vigilance device: the alarm sounds and the driver has vigilanceSecondsLeft to confirm. */
  vigilanceAlarm: boolean;
  vigilanceSecondsLeft: number;
  /** The emergency brake came from a missed vigilance check. */
  vigilanceBrake: boolean;
}

const initialStatus = (): ProtectionStatus => ({
  cabAspect: CabAspect.White,
  permittedSpeedKmh: 0,
  overspeedWarning: false,
  emergencyBrake: false,
  spad: false,
  callOnMode: false,
  reducedSpeed: false,
  reducedSpeedPending: false,
  reducedSpeedUntilX: 0,
  vigilanceAlarm: false,
  vigilanceSecondsLeft: 0,
  vigilanceBrake: false,
});

/** Speed (km/h) allowed at `distance` metres before a point that must be reached at targetKmh. */
export function curveSpeedKmh(distanceMeters: number, targetKmh: number): number {
  const target = targetKmh * C.MetersPerSecondPerKmh;
  const v = Math.sqrt(target * target + 2 * C.SupervisionDecelerationMetersPerSecondSquared * Math.max(0, distanceMeters));
  return v * C.KmhPerMeterPerSecond;
}

/**
 * Highest speed allowed now by the restrictions: the restricted speed while any part of the train
 * is within one, and a braking curve down to it before the next one ahead.
 */
export function restrictionSpeedKmh(train: Train, restrictions: readonly SpeedRestriction[], lineSpeedKmh: number): number {
  const front = train.frontPositionMeters;
  const rear = train.rearPositionMeters;
  const d = train.direction;
  let permitted = lineSpeedKmh;
  for (const r of restrictions) {
    if (Math.max(front, rear) >= r.fromX && Math.min(front, rear) <= r.toX) {
      permitted = Math.min(permitted, r.speedKmh);
    } else {
      const distance = ((d > 0 ? r.fromX : r.toX) - front) * d;
      if (distance > 0 && distance < C.SupervisionLookaheadMeters) {
        permitted = Math.min(permitted, curveSpeedKmh(distance, r.speedKmh));
      }
    }
  }
  return permitted;
}

/**
 * Highest speed from which a train at frontMeters can still stop for every closed signal on its
 * way (following its path and the set turnouts) and for a closed end, using the supervision
 * braking curve. A red signal with an active call-on is a 20 km/h target instead of a stop.
 */
export function brakingCurveSpeedKmh(
  frontMeters: number,
  path: TrackPath,
  turnouts: TurnoutPositions,
  signalling: BlockSignalling,
  track: Track,
  lineSpeedKmh: number,
  direction: Direction = Eastbound,
): number {
  const d = direction;
  const ahead = (x: number) => (x - frontMeters) * d;
  if (path.length === 0) return lineSpeedKmh;
  let permitted = lineSpeedKmh;
  let stopFound = false;
  const states = signalling.states;
  // Walk ahead along the set turnouts; every red signal on the way is a target.
  const end = track.walk(
    track.segmentAt(path, frontMeters),
    frontMeters,
    turnouts,
    (piece) => {
      let rest = piece;
      for (let i = signalling.signalOn(rest); i !== NoId; i = signalling.signalOn(rest)) {
        const state = states[i];
        rest = new WalkPiece(rest.segment, state.signal.positionMeters, rest.toX, rest.direction);
        if (isReducedSpeedAspect(state.aspect)) {
          // Two yellows: be down to the reduced speed when passing the signal.
          permitted = Math.min(permitted, curveSpeedKmh(ahead(state.signal.positionMeters), C.DivergingSpeedKmh));
          continue;
        }
        if (state.aspect !== SignalAspect.Red) continue;
        // A call-on signal must be approached at no more than 20 km/h from the stop line on.
        const stopDistance = ahead(state.signal.positionMeters) - C.StopMarginMeters;
        if (state.callOn) {
          permitted = Math.min(permitted, curveSpeedKmh(stopDistance, C.CallOnSpeedKmh));
          continue;
        }
        permitted = Math.min(permitted, curveSpeedKmh(stopDistance, 0));
        stopFound = true;
        return false;
      }
      return true;
    },
    C.SupervisionLookaheadMeters,
    direction,
  );
  // A buffer stop / line end, or a trailing turnout set against us, closes the way.
  if (!stopFound && (end.closed || end.trailingAgainst)) {
    permitted = Math.min(permitted, curveSpeedKmh(ahead(end.x) - C.StopMarginMeters, 0));
  }
  return permitted;
}

/** Highest speed from which the train can still stop before each stop point ahead of it. */
export function stopPointSpeedKmh(train: Train, points: readonly StopPoint[], lineSpeedKmh: number): number {
  let permitted = lineSpeedKmh;
  const d = train.direction;
  for (const point of points) {
    if (point.direction !== train.direction) continue;
    const ahead = (point.x - train.frontPositionMeters) * d;
    if (ahead > 0) permitted = Math.min(permitted, curveSpeedKmh(ahead - C.StopMarginMeters, 0));
  }
  return permitted;
}

/** Automatic train protection for one train. */
export class TrainProtection {
  private statusValue = initialStatus();
  private restrictions: SpeedRestriction[] = [];
  private stopPoints: StopPoint[] = [];
  private vigilanceEnabled = false;
  private sinceConfirmSeconds = 0;
  private lastCabAspect = CabAspect.White;

  get status(): Readonly<ProtectionStatus> {
    return this.statusValue;
  }

  /** Supervises the driver's controls and returns what is actually applied to the train. */
  supervise(
    train: Train,
    path: TrackPath,
    turnouts: TurnoutPositions,
    signalling: BlockSignalling,
    track: Track,
    driver: TrainControls,
  ): TrainControls {
    const status = this.statusValue;
    const front = train.frontPositionMeters;
    const speed = train.speedKmh;
    const direction = train.direction;

    let permitted = brakingCurveSpeedKmh(front, path, turnouts, signalling, track, C.LineSpeedKmh, direction);
    if (status.callOnMode) permitted = Math.min(permitted, C.CallOnSpeedKmh);
    permitted = Math.min(permitted, restrictionSpeedKmh(train, this.restrictions, C.LineSpeedKmh));
    permitted = Math.min(permitted, stopPointSpeedKmh(train, this.stopPoints, C.LineSpeedKmh));
    // Reduced speed over diverging turnouts until the whole train is past them.
    status.reducedSpeed = status.reducedSpeedPending && (status.reducedSpeedUntilX - front) * direction + train.lengthMeters > 0;
    if (status.reducedSpeedPending && !status.reducedSpeed) status.reducedSpeedPending = false;
    if (status.reducedSpeed) permitted = Math.min(permitted, C.DivergingSpeedKmh);
    status.permittedSpeedKmh = permitted;

    status.overspeedWarning = speed > permitted + C.OverspeedWarningKmh;
    // At a stop target (a red signal just ahead) the margin is small: no rolling up to it.
    const interventionMargin = permitted < C.TractionCutoffKmh ? C.StopTargetInterventionKmh : C.OverspeedInterventionKmh;
    if (speed > permitted + interventionMargin) status.emergencyBrake = true;

    // Release: only at standstill, after the driver acknowledges with the brake lever in HÄDA.
    if (status.emergencyBrake && speed < C.StandstillSpeedKmh && driver.brakeNotch >= C.EmergencyBrakeNotch) {
      status.emergencyBrake = false;
      status.spad = false;
      status.vigilanceBrake = false;
    }

    // Cab signal from the next wayside signal.
    const index = signalling.nextSignalAhead(path, front, turnouts, direction);
    if (status.spad) status.cabAspect = CabAspect.Red;
    else if (status.callOnMode) status.cabAspect = CabAspect.White;
    else if (index >= signalling.states.length) status.cabAspect = CabAspect.YellowRed; // a closed end is ahead
    else {
      // Juhend 13.1-13.2: green for green and flashing yellow; yellow for yellow and every
      // side-track (two-yellow) aspect; yellow with red when the signal ahead is red.
      switch (signalling.states[index].aspect) {
        case SignalAspect.Green:
        case SignalAspect.YellowFlashing:
          status.cabAspect = CabAspect.Green;
          break;
        case SignalAspect.Yellow:
        case SignalAspect.TwoYellows:
        case SignalAspect.TwoYellowsUpperFlashing:
          status.cabAspect = CabAspect.Yellow;
          break;
        case SignalAspect.Red:
          status.cabAspect = CabAspect.YellowRed;
          break;
      }
    }

    if (status.emergencyBrake) return { tractionNotch: 0, brakeNotch: C.EmergencyBrakeNotch };
    // At a stop target the ALS cuts the traction power, so the train cannot creep past it below
    // the intervention margin.
    if (permitted < C.TractionCutoffKmh) return { ...driver, tractionNotch: 0 };
    return { ...driver };
  }

  /**
   * Call after the train moved but before signals are refreshed, so passed signals are judged by
   * the aspect they showed when the train reached them.
   */
  trainMoved(
    oldFrontMeters: number,
    newFrontMeters: number,
    path: TrackPath,
    track: Track,
    signalling: BlockSignalling,
    direction: Direction = Eastbound,
  ): void {
    const status = this.statusValue;
    const d = direction;
    signalling.states.forEach((state, i) => {
      const position = state.signal.positionMeters;
      if (state.signal.direction !== direction || (position - oldFrontMeters) * d <= 0 || (position - newFrontMeters) * d > 0) {
        return;
      }
      if (track.segmentAt(path, position) !== state.signal.segment) return; // a signal on a parallel track

      if (state.aspect !== SignalAspect.Red) {
        status.callOnMode = false; // an open signal takes over again
        if (isReducedSpeedAspect(state.aspect)) {
          status.reducedSpeedPending = true;
          status.reducedSpeedUntilX = state.reducedSpeedEndX;
        }
      } else if (state.callOn) {
        status.callOnMode = true;
        signalling.clearCallOn(i);
      } else {
        status.spad = true;
        status.emergencyBrake = true;
        status.callOnMode = false;
      }
    });
  }

  /** A new cab takes over: the ALS starts afresh (no code until the next signal is read). */
  reset(): void {
    this.statusValue = initialStatus();
    this.sinceConfirmSeconds = 0;
    this.lastCabAspect = CabAspect.White;
  }

  /** Temporary speed restrictions on the line (from the written warning given to the driver). */
  setRestrictions(restrictions: readonly SpeedRestriction[]): void {
    this.restrictions = [...restrictions];
  }

  /** Red barrier signals at level crossings, updated every frame. */
  setStopPoints(points: readonly StopPoint[]): void {
    this.stopPoints = [...points];
  }

  /** The train ran past a red signal the protection does not read itself (a barrier signal). */
  signalPassedAtDanger(): void {
    this.statusValue.spad = true;
    this.statusValue.emergencyBrake = true;
    this.statusValue.callOnMode = false;
  }

  /**
   * Vigilance device: counts down while the train moves under a restrictive cab signal (anything
   * but green) and brakes when an alarm goes unanswered. Off by default.
   */
  setVigilanceEnabled(enabled: boolean): void {
    this.vigilanceEnabled = enabled;
    this.statusValue.vigilanceAlarm = false;
    this.sinceConfirmSeconds = 0;
  }

  updateVigilance(deltaSeconds: number, speedKmh: number): void {
    const status = this.statusValue;
    const aspect = status.cabAspect;
    const restrictive = aspect !== CabAspect.Green;
    // A change to a more restrictive cab signal asks for a confirmation at once.
    const moreRestrictive = aspect > this.lastCabAspect;
    this.lastCabAspect = aspect;
    if (!this.vigilanceEnabled || status.emergencyBrake || speedKmh < C.StandstillSpeedKmh || !restrictive) {
      status.vigilanceAlarm = false;
      this.sinceConfirmSeconds = 0;
      return;
    }
    this.sinceConfirmSeconds += deltaSeconds;
    const period =
      aspect === CabAspect.Yellow || aspect === CabAspect.White ? C.VigilancePeriodSeconds : C.VigilanceRedPeriodSeconds;
    if (!status.vigilanceAlarm && (moreRestrictive || this.sinceConfirmSeconds >= period)) {
      status.vigilanceAlarm = true;
      status.vigilanceSecondsLeft = C.VigilanceResponseSeconds;
    }
    if (status.vigilanceAlarm) {
      status.vigilanceSecondsLeft -= deltaSeconds;
      if (status.vigilanceSecondsLeft <= 0) {
        status.vigilanceAlarm = false;
        status.vigilanceBrake = true;
        status.emergencyBrake = true;
      }
    }
  }

  /** The driver's vigilance button (RB): silences the alarm and restarts the period. */
  confirmVigilance(): void {
    this.statusValue.vigilanceAlarm = false;
    this.sinceConfirmSeconds = 0;
  }

  /** Latches the emergency brake (e.g. after a collision). */
  forceEmergencyBrake(): void {
    this.statusValue.emergencyBrake = true;
  }
}
