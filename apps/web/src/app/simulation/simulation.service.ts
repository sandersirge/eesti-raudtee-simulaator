import { Injectable, signal } from '@angular/core';
import {
  BlockSignalling,
  BufferStopImpactKmh,
  CallOnRequestDistanceMeters,
  ChainageToleranceMeters,
  ClosedEndSearchMarginMeters,
  Direction,
  DispatcherDelayMaxSeconds,
  DispatcherDelayMinSeconds,
  DriverDuties,
  EmergencyBrakeNotch,
  inNeutralSection,
  Interlocking,
  layout,
  LevelCrossing,
  LineSpeedKmh,
  LinesideDisplay,
  MaxStepSeconds,
  MaxTractionNotch,
  MovingSpeedKmh,
  NoId,
  ProtectionStatus,
  routeRequestText,
  RouteRequest,
  SegmentId,
  SignalAspect,
  SignalClearance,
  SignalState,
  SignalType,
  StatusMessageSeconds,
  Track,
  TrackSection,
  Train,
  TrainLengthMeters,
  TrainProtection,
} from '@raudtee/simulation';

/** The signal the player's train runs to next. */
export interface NextSignal {
  name: string;
  aspect: SignalAspect;
  callOn: boolean;
  distanceMeters: number;
}

/** The level crossing as the view and the panels need it. */
export interface CrossingState {
  /** 0 = barriers up, 1 = down. */
  barrierLowered: number;
  /** Road lights flashing and the bell ringing. */
  warningActive: boolean;
  barrierSignalRed: boolean;
  /** A car stands on the road. */
  obstacle: boolean;
}

/** A snapshot of the run for the view and the panels. */
export interface RunState {
  frontMeters: number;
  speedKmh: number;
  pantographHeight: number;
  timeSeconds: number;
  protection: ProtectionStatus;
  nextSignal: NextSignal | null;
  /** Route set from the station signal ahead, e.g. "A1 → liin". */
  route: string | null;
  automaticDispatcher: boolean;
  message: string;
  crossing: CrossingState;
  horn: boolean;
  airGapLit: boolean;
  missedWhistles: number;
  airGapViolations: number;
  neutralSectionViolations: number;
  /** The train ran into something (a buffer stop at speed, the car on the crossing). */
  collided: boolean;
}

/**
 * Runs the simulation for the app, as the C++ RailwaySimulation does for the player's train: the
 * track circuits, the interlocking and the colour-light signals, the train protection (ALS, cab
 * signal, vigilance device) supervising the driver's levers, and a dispatcher that sets the
 * routes - automatically, or on the driver's request in manual mode. The state is published as
 * signals each frame.
 */
@Injectable({ providedIn: 'root' })
export class SimulationService {
  readonly track = new Track();
  readonly tractionNotch = signal(0);
  readonly brakeNotch = signal(0);
  readonly state = signal<RunState>(this.snapshotPlaceholder());

  readonly turnouts: boolean[] = this.track.turnouts.map(() => false);
  readonly signalling = new BlockSignalling(this.track);
  readonly lineside = new LinesideDisplay();
  private interlockingValue = new Interlocking(this.track);
  private readonly protection = new TrainProtection();
  private crossingValue = this.newCrossing();
  private duties = new DriverDuties();
  private collided = false;
  private readonly sectionOccupied: boolean[] = this.track.sections.map(() => false);
  private train = this.newTrain();
  /** Segments the player's train covers, in travel order; the last one holds the front. */
  private pathValue: SegmentId[] = [];
  private timeSeconds = 0;
  private automaticDispatcher = true;
  private dispatchWait = 0;
  private dispatchDelay = 0;
  private message = '';
  private messageUntil = 0;

  constructor() {
    this.newRun();
  }

  get player(): Train {
    return this.train;
  }

  get path(): readonly SegmentId[] {
    return this.pathValue;
  }

  get interlocking(): Interlocking {
    return this.interlockingValue;
  }

  get levelCrossing(): LevelCrossing {
    return this.crossingValue;
  }

  get driverDuties(): DriverDuties {
    return this.duties;
  }

  newRun(): void {
    this.train = this.newTrain();
    this.turnouts.fill(false);
    this.pathValue = [this.track.segmentNamed('1')];
    this.timeSeconds = 0;
    this.messageUntil = 0;
    this.tractionNotch.set(0);
    this.brakeNotch.set(0);
    this.crossingValue = this.newCrossing();
    this.duties = new DriverDuties();
    this.collided = false;
    this.restartSignalling();
    this.say('Näidisjaam tee 1 → Metsaküla');
    this.publish();
  }

  /** Debug aid: puts the train with its front at x on the main line (turnouts normal). */
  placeAt(x: number): void {
    const length = this.train.lengthMeters;
    const front = Math.min(Math.max(x, length), this.track.lengthMeters - 1);
    this.turnouts.fill(false);
    this.pathValue = [];
    this.track.walk(this.track.segmentNamed('pea'), 0, this.turnouts, (piece) => {
      if (piece.highX >= front - length) this.pathValue.push(piece.segment);
      return piece.highX < front;
    });
    this.train.setPositionMeters(front);
    this.train.stop();
    this.restartSignalling();
    this.publish();
  }

  setTraction(notch: number): void {
    this.tractionNotch.set(Math.min(Math.max(notch, 0), MaxTractionNotch));
  }

  setBrake(notch: number): void {
    this.brakeNotch.set(Math.min(Math.max(notch, 0), EmergencyBrakeNotch));
  }

  togglePantograph(): void {
    this.train.setPantographRaised(!this.train.pantographRaised);
    this.say(this.train.pantographRaised ? 'Vooluvõttur tõuseb.' : 'Vooluvõttur langeb.');
  }

  /** The horn, held down (whistle boards must be answered with it). */
  setHorn(on: boolean): void {
    this.duties.setHorn(on);
  }

  /** Debug aid: switches the air gap indicator ("vooluvõtturi allalaskmine") on or off. */
  setAirGapLit(lit: boolean): void {
    this.duties.airGapLit = lit;
  }

  /** Debug aid: a car stalls on the level crossing for `seconds`. */
  blockLevelCrossing(seconds: number): void {
    this.crossingValue.blockFor(seconds);
  }

  /** The vigilance button (valvsusnupp). */
  confirmVigilance(): void {
    this.protection.confirmVigilance();
  }

  /**
   * The driver asks the station dispatcher for the call-on signal (juhend 6.1-6.2): only while
   * standing at a red signal that has a call-on lamp.
   */
  requestCallOn(): boolean {
    const index = this.nextSignalIndex();
    const next = this.signalling.states[index] as SignalState | undefined;
    let reply: string;
    let given = false;
    if (!next || this.distanceAhead(next.signal.positionMeters) > CallOnRequestDistanceMeters)
      reply = 'Kutsesignaal: pole foori ees.';
    else if (this.train.speedKmh > MovingSpeedKmh) reply = 'Kutsesignaal: peatu enne foori.';
    else if (next.aspect !== SignalAspect.Red) reply = `Kutsesignaal: foor ${next.signal.name} on juba avatud.`;
    else if (!this.signalling.requestCallOn(index)) reply = `Kutsesignaal: fooril ${next.signal.name} puudub kutsesignaal.`;
    else {
      reply = `Kutsesignaal antud fooril ${next.signal.name}.`;
      given = true;
    }
    this.say(reply);
    this.publish();
    return given;
  }

  toggleAutomaticDispatcher(): void {
    this.automaticDispatcher = !this.automaticDispatcher;
    this.say(
      this.automaticDispatcher ? 'Dispetšer: automaatne' : 'Dispetšer: käsitsi (1 = otse, 2 = kõrvale, 0 = tühista)',
    );
    this.publish();
  }

  /** Manual dispatcher: the choice-th route (0 = straight on, 1 = diverging) from the station signal ahead. */
  requestRoute(choice: number): boolean {
    if (this.automaticDispatcher) {
      this.say('Dispetšer on automaatne - vajuta M, et marsruute ise seada.');
      return false;
    }
    const signalIndex = this.nextSignalIndex();
    const ahead = this.track.signals[signalIndex];
    if (!ahead || ahead.type === SignalType.Block) {
      this.say('Marsruut: ees pole jaamafoori.');
      return false;
    }
    const route = this.routeFrom(signalIndex, choice);
    if (route === NoId) {
      this.say(`Marsruut: fooril ${ahead.name} sellist marsruuti pole.`);
      return false;
    }
    const result = this.interlockingValue.request(route, this.turnouts, this.sectionOccupied);
    this.say(`${this.track.routes[route].name}: ${routeRequestText(result)}`);
    this.refreshSignals();
    this.publish();
    return result === RouteRequest.Set;
  }

  cancelRoute(): boolean {
    if (this.automaticDispatcher) {
      this.say('Dispetšer on automaatne - vajuta M, et marsruute ise seada.');
      return false;
    }
    const route = this.playerRoute();
    if (route === NoId) {
      this.say('Marsruut: tühistada pole midagi.');
      return false;
    }
    const cancelled = this.interlockingValue.cancel(route);
    this.say(`${this.track.routes[route].name}${cancelled ? ': tühistatud' : ': rong on juba marsruudil'}`);
    this.refreshSignals();
    this.publish();
    return cancelled;
  }

  /**
   * Advances the run by one frame (long frames run in slow motion, as in the C++ simulator). The
   * train always moves physically; the protection only takes over the brake.
   */
  step(deltaSeconds: number): void {
    const delta = Math.min(Math.max(deltaSeconds, 0), MaxStepSeconds);
    this.timeSeconds += delta;
    this.dispatch(delta);
    this.updateLevelCrossing(delta);
    this.refreshSignals();

    const train = this.train;
    const direction = train.direction;
    const applied = this.protection.supervise(train, this.pathValue, this.turnouts, this.signalling, this.track, {
      tractionNotch: this.tractionNotch(),
      brakeNotch: this.brakeNotch(),
    });
    if (train.electric && inNeutralSection(train.pantographPositionMeters)) applied.tractionNotch = 0; // no power in the dead section
    const oldPosition = train.frontPositionMeters;
    const speedBefore = train.speedKmh;
    const wanted = train.update(delta, applied);
    let nextPosition = this.limitToClosedEnd(oldPosition, wanted, direction);
    if (wanted - (nextPosition - oldPosition) * direction > ChainageToleranceMeters) {
      train.stop(); // buffer stop
      if (speedBefore > BufferStopImpactKmh) {
        this.say('PUHVERPIIRDESSE SÕIDETUD!');
        this.protection.forceEmergencyBrake();
        this.collided = true;
      }
    }

    // Level crossing: passing its red barrier signal is a SPAD; reaching the road while a car
    // stands on it is a collision.
    const crossing = this.crossingValue;
    const reaches = (x: number) => (x - oldPosition) * direction > 0 && (x - nextPosition) * direction <= 0;
    for (const point of crossing.stopPoints())
      if (point.direction === direction && reaches(point.x)) {
        this.protection.signalPassedAtDanger();
        this.say('TÕKKEFOORI PUNASE TULE MÖÖDASÕIT!');
      }
    if (crossing.obstacle && reaches(crossing.x)) {
      nextPosition = crossing.x;
      this.collided = train.speedKmh > MovingSpeedKmh;
      train.stop();
      this.protection.forceEmergencyBrake();
      crossing.clearObstacle();
      this.say('KOKKUPÕRE AUTOGA ÜLESÕIDUL!');
    }

    for (const message of this.duties.update(
      oldPosition,
      nextPosition,
      train,
      this.track.signs,
      this.tractionNotch(),
      this.timeSeconds,
    ))
      this.say(message.text, message.seconds || StatusMessageSeconds);
    train.setPositionMeters(nextPosition);
    this.advancePath(nextPosition, train.rearPositionMeters, direction);
    this.protection.trainMoved(oldPosition, nextPosition, this.pathValue, this.track, this.signalling, direction);
    const brakedBefore = this.protection.status.vigilanceBrake;
    this.protection.updateVigilance(delta, train.speedKmh);
    if (this.protection.status.vigilanceBrake && !brakedBefore)
      this.say('Valvsust ei kinnitatud: ohutusseade rakendas hädapiduri!');
    this.refreshSignals();
    this.lineside.update(delta, this.timeSeconds, this.track, this.interlockingValue, this.signalling.states, this.turnouts);
    this.publish();
  }

  private newCrossing(): LevelCrossing {
    return new LevelCrossing(
      layout.LevelCrossingMeters,
      layout.BarrierSignalBeforeCrossingMeters,
      layout.BarrierWarningSignalMeters,
    );
  }

  private updateLevelCrossing(delta: number): void {
    const train = this.train;
    const crossing = this.crossingValue;
    const wasRed = crossing.barrierSignalRed;
    crossing.update(delta, [
      { front: train.frontPositionMeters, rear: train.rearPositionMeters, direction: train.direction },
    ]);
    // Tell the driver why the speed drops (as the dispatcher would over the radio).
    if (crossing.barrierSignalRed && !wasRed)
      this.say('Ülesõidu tõkkefoorid punased: takistus ülesõidul!', layout.CrossingMessageSeconds);
    else if (!crossing.barrierSignalRed && wasRed) this.say('Ülesõit vaba, tõkkefoorid kustunud.');
    this.protection.setStopPoints(crossing.stopPoints());
  }

  private newTrain(): Train {
    return new Train('Elron FLIRT', layout.PlayerStartFrontMeters, TrainLengthMeters, LineSpeedKmh);
  }

  /** Fresh interlocking and protection for the train where it stands; signals right from the first frame. */
  private restartSignalling(): void {
    this.interlockingValue = new Interlocking(this.track);
    this.protection.reset();
    this.protection.setVigilanceEnabled(true);
    this.dispatchWait = 0;
    this.dispatchDelay = 0;
    this.refreshSignals();
    this.dispatch(0);
    this.refreshSignals();
    this.lineside.reset(this.signalling.states, this.turnouts);
  }

  private say(text: string, seconds = StatusMessageSeconds): void {
    this.message = text;
    this.messageUntil = this.timeSeconds + seconds;
  }

  private distanceAhead(x: number): number {
    return (x - this.train.frontPositionMeters) * this.train.direction;
  }

  private nextSignalIndex(): number {
    return this.signalling.nextSignalAhead(
      this.pathValue,
      this.train.frontPositionMeters,
      this.turnouts,
      this.train.direction,
    );
  }

  /** Route set from the station signal ahead, or NoId. */
  private playerRoute(): number {
    const signalIndex = this.nextSignalIndex();
    return signalIndex < this.track.signals.length ? this.interlockingValue.activeRouteFrom(signalIndex) : NoId;
  }

  /** The choice-th route (0 = straight on, 1 = diverging) starting at a signal, or NoId. */
  private routeFrom(signalIndex: number, choice: number): number {
    let found = 0;
    for (let i = 0; i < this.track.routes.length; ++i)
      if (this.track.routes[i].fromSignal === signalIndex && found++ === choice) return i;
    return NoId;
  }

  private requestFirst(signalIndex: number, choices: readonly number[]): boolean {
    return choices.some((choice) => {
      const route = this.routeFrom(signalIndex, choice);
      return (
        route !== NoId &&
        this.interlockingValue.request(route, this.turnouts, this.sectionOccupied) === RouteRequest.Set
      );
    });
  }

  /**
   * Automatic dispatcher: straight on (track 1 / the main line) from every station signal, into
   * the other station track when track 1 is taken, a few seconds after the previous route.
   */
  private dispatch(delta: number): void {
    if (!this.automaticDispatcher) return;
    const signalIndex = this.nextSignalIndex();
    const ahead = this.track.signals[signalIndex];
    if (!ahead || ahead.type === SignalType.Block || this.interlockingValue.activeRouteFrom(signalIndex) !== NoId)
      return;
    this.dispatchWait += delta;
    if (this.dispatchWait < this.dispatchDelay) return;
    const set =
      ahead.type === SignalType.Entry ? this.requestFirst(signalIndex, [0, 1]) : this.requestFirst(signalIndex, [0]);
    if (set) {
      this.dispatchWait = 0;
      this.dispatchDelay =
        DispatcherDelayMinSeconds + Math.random() * (DispatcherDelayMaxSeconds - DispatcherDelayMinSeconds);
    }
  }

  /** Track circuits from the train, then the interlocking, then the signals. */
  private refreshSignals(): void {
    this.track.sections.forEach((section, i) => (this.sectionOccupied[i] = this.covers(section)));
    // The interlocking follows the train through its routes first, so a route the train has just
    // entered no longer clears its signal.
    this.interlockingValue.update(this.sectionOccupied);
    const clearance: SignalClearance[] = this.track.signals.map((_, i) => {
      const route = this.interlockingValue.clearedRouteFrom(i);
      if (route === NoId) return { cleared: false, diverging: false, reducedSpeedEndX: 0 };
      const reducedSpeedEndX = this.track.routes[route].reducedSpeedEndX;
      return { cleared: true, diverging: reducedSpeedEndX > 0, reducedSpeedEndX };
    });
    this.signalling.update(this.sectionOccupied, this.turnouts, clearance);
    this.signalling.setLineDirection(this.interlockingValue.lineDirection);
  }

  /** Does the player's train (on its path) cover any part of the section? */
  private covers(section: TrackSection): boolean {
    const low = Math.min(this.train.rearPositionMeters, this.train.frontPositionMeters);
    const high = Math.max(this.train.rearPositionMeters, this.train.frontPositionMeters);
    return section.ranges.some((range) => {
      if (!this.pathValue.includes(range.segment)) return false;
      const s = this.track.segments[range.segment];
      return Math.min(high, s.endX, range.toX) > Math.max(low, s.startX, range.fromX);
    });
  }

  /** Extends the path past the front along the turnouts and drops segments behind the rear. */
  private advancePath(frontX: number, rearX: number, direction: Direction): void {
    const path = this.pathValue;
    const segments = this.track.segments;
    const beyondFront = (s: SegmentId) => (direction > 0 ? frontX > segments[s].endX : frontX < segments[s].startX);
    const behindRear = (s: SegmentId) => (direction > 0 ? segments[s].endX <= rearX : segments[s].startX >= rearX);
    while (beyondFront(path[path.length - 1])) {
      const next = this.track.next(path[path.length - 1], this.turnouts, direction);
      if (next === NoId) break;
      path.push(next);
    }
    while (path.length > 1 && behindRear(path[0])) path.shift();
  }

  /** Where the front gets to moving `distance` ahead: a buffer stop or a turnout set against it stops it. */
  private limitToClosedEnd(frontX: number, distance: number, direction: Direction): number {
    const end = this.track.walk(
      this.track.segmentAt(this.pathValue, frontX),
      frontX,
      this.turnouts,
      () => true,
      distance + ClosedEndSearchMarginMeters,
      direction,
    );
    const limit = frontX + direction * distance;
    if ((end.closed || end.trailingAgainst) && (limit - end.x) * direction > 0) return end.x;
    return limit;
  }

  private publish(): void {
    const index = this.nextSignalIndex();
    const next = this.signalling.states[index] as SignalState | undefined;
    const route = this.playerRoute();
    this.state.set({
      frontMeters: this.train.frontPositionMeters,
      speedKmh: this.train.speedKmh,
      pantographHeight: this.train.pantographHeight,
      timeSeconds: this.timeSeconds,
      protection: { ...this.protection.status },
      nextSignal: next
        ? {
            name: next.signal.name,
            aspect: next.aspect,
            callOn: next.callOn,
            distanceMeters: this.distanceAhead(next.signal.positionMeters),
          }
        : null,
      route: route === NoId ? null : this.track.routes[route].name,
      automaticDispatcher: this.automaticDispatcher,
      message: this.timeSeconds < this.messageUntil ? this.message : '',
      crossing: this.crossingState(),
      horn: this.duties.horn,
      airGapLit: this.duties.airGapLit,
      missedWhistles: this.duties.missedWhistles,
      airGapViolations: this.duties.airGapViolations,
      neutralSectionViolations: this.duties.neutralSectionViolations,
      collided: this.collided,
    });
  }

  private crossingState(): CrossingState {
    const crossing = this.crossingValue;
    return {
      barrierLowered: crossing.barrierLowered,
      warningActive: crossing.warningActive,
      barrierSignalRed: crossing.barrierSignalRed,
      obstacle: crossing.obstacle,
    };
  }

  private snapshotPlaceholder(): RunState {
    return {
      frontMeters: layout.PlayerStartFrontMeters,
      speedKmh: 0,
      pantographHeight: 1,
      timeSeconds: 0,
      protection: { ...new TrainProtection().status },
      nextSignal: null,
      route: null,
      automaticDispatcher: true,
      message: '',
      crossing: { barrierLowered: 0, warningActive: false, barrierSignalRed: false, obstacle: false },
      horn: false,
      airGapLit: false,
      missedWhistles: 0,
      airGapViolations: 0,
      neutralSectionViolations: 0,
      collided: false,
    };
  }
}
