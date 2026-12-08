import { BlockSignalling, SignalClearance, SignalState } from './block-signalling';
import {
  BufferStopImpactKmh,
  CallOnRequestDistanceMeters,
  ChainageToleranceMeters,
  ClosedEndSearchMarginMeters,
  CollisionResetDistanceMeters,
  DispatcherDelayMaxSeconds,
  DispatcherDelayMinSeconds,
  EmergencyBrakeNotch,
  FrostFullSparkingKmh,
  FrostSparksPerSecond,
  LineSpeedKmh,
  MaxStepSeconds,
  MaxTractionNotch,
  MovingSpeedKmh,
  NeedlessEmergencyKmh,
  RestrictionChance,
  RestrictionSpeedsKmh,
  RunFinishHoldSeconds,
  RunMinimumMeters,
  ServiceBrakeNotch,
  SparkMinSpeedKmh,
  SparksPerSecondAtLineSpeed,
  StandstillSpeedKmh,
  StatusMessageSeconds,
  StopMarginMeters,
  TractionSparkFactor,
  TrafficBrakeMarginKmh,
  TrafficDwellDistanceMeters,
  TrafficDwellMaxSeconds,
  TrafficDwellMinSeconds,
  TrafficDwellSeconds,
  TrafficElectricChance,
  TrafficEndLookaheadMeters,
  TrafficEndToleranceMeters,
  TrafficMaxSpeedKmh,
  TrafficNeutralSectionCoastMeters,
  TrafficRespawnDelaySeconds,
  TrafficRespawnMaxSeconds,
  TrafficRespawnMinSeconds,
  TrafficTractionMarginKmh,
  TrainLengthMeters,
  WarningMessageSeconds,
} from './constants';
import { DriverDuties, inNeutralSection } from './driver-duties';
import { DriverRecord, emptyDriverRecord } from './driver-score';
import { Interlocking, RouteRequest, routeRequestText } from './interlocking';
import * as layout from './layout';
import { CrossingPhase, CrossingTrain, LevelCrossing } from './level-crossing';
import { LinesideDisplay } from './lineside-display';
import { Random } from './random';
import { SignalAspect, SignalType } from './signal';
import {
  Direction,
  Eastbound,
  NoId,
  SegmentId,
  SignKind,
  Track,
  TrackPath,
  TrackSection,
  TrackSign,
  Westbound,
} from './track';
import { clockText, delayText, StopEvent, Timetable } from './timetable';
import { Train } from './train';
import { TrainControls } from './train-controls';
import {
  brakingCurveSpeedKmh,
  CabAspect,
  ProtectionStatus,
  restrictionSpeedKmh,
  SpeedRestriction,
  StopPoint,
  stopPointSpeedKmh,
  TrainProtection,
} from './train-protection';

/** Where the player's train starts. */
export enum Scenario {
  NaidisjaamTrack1 = 0, // eastbound from Näidisjaam track 1
  NaidisjaamTrack2 = 1, // eastbound from Näidisjaam track 2
  MetsakulaTrack1 = 2, // westbound from Metsaküla track 1
  MetsakulaTrack2 = 3, // westbound from Metsaküla track 2
}
export const ScenarioCount = 4;

export function scenarioName(scenario: Scenario): string {
  switch (scenario) {
    case Scenario.NaidisjaamTrack1:
      return 'Näidisjaam tee 1 → Metsaküla';
    case Scenario.NaidisjaamTrack2:
      return 'Näidisjaam tee 2 → Metsaküla';
    case Scenario.MetsakulaTrack1:
      return 'Metsaküla tee 1 → Näidisjaam';
    case Scenario.MetsakulaTrack2:
      return 'Metsaküla tee 2 → Näidisjaam';
  }
}

export enum Weather {
  Clear = 'clear',
  Hazy = 'hazy',
  Overcast = 'overcast',
  Fog = 'fog',
  /** A cold clear morning: hoarfrost on the contact wire makes the pantograph spark. */
  Frost = 'frost',
}

export function weatherName(weather: Weather): string {
  switch (weather) {
    case Weather.Clear:
      return 'selge';
    case Weather.Hazy:
      return 'vine';
    case Weather.Overcast:
      return 'pilves';
    case Weather.Fog:
      return 'udu';
    case Weather.Frost:
      return 'härmatis';
  }
}

/** Picks the start scenario from the seed. */
export const RandomScenario = -1;

export interface SimulationOptions {
  seed?: number;
  /** A Scenario, or RandomScenario to draw one from the seed. */
  scenario?: number;
  /**
   * Everything that varies from run to run (weather, speed restriction, traffic, a car stalling
   * on the crossing) is drawn from the seed; off, the run is the plain demo (used by tests).
   */
  randomize?: boolean;
}

/** How far x lies ahead of the train's front in its travel direction (negative: behind). */
export const distanceAhead = (train: Train, x: number): number => (x - train.frontPositionMeters) * train.direction;

/** The choice-th route (0 = straight on, 1 = diverging) starting at a signal, or NoId. */
function routeFrom(track: Track, signal: number, choice: number): number {
  let found = 0;
  for (let i = 0; i < track.routes.length; ++i) if (track.routes[i].fromSignal === signal && found++ === choice) return i;
  return NoId;
}

/** Does the train (on its path) cover any part of the section? */
function covers(track: Track, train: Train, path: TrackPath, section: TrackSection): boolean {
  const low = Math.min(train.rearPositionMeters, train.frontPositionMeters);
  const high = Math.max(train.rearPositionMeters, train.frontPositionMeters);
  return section.ranges.some((range) => {
    if (!path.includes(range.segment)) return false;
    const s = track.segments[range.segment];
    return Math.min(high, s.endX, range.toX) > Math.max(low, s.startX, range.fromX);
  });
}

/**
 * One run on the line, after the C++ RailwaySimulation: the player's train and the traffic train
 * ("Eesolev rong") on the network, the track circuits, the interlocking and the signals, the
 * train protection, the station dispatcher, the level crossing and the driver's duties at the
 * lineside signs. Framework-free, so a backend can run (or replay) the same run from its seed.
 */
export class RailwaySimulation {
  readonly track = new Track();
  readonly signalling = new BlockSignalling(this.track);
  readonly lineside = new LinesideDisplay();
  readonly interlocking = new Interlocking(this.track);
  readonly levelCrossing = new LevelCrossing(
    layout.LevelCrossingMeters,
    layout.BarrierSignalBeforeCrossingMeters,
    layout.BarrierWarningSignalMeters,
  );
  readonly turnouts: boolean[] = this.track.turnouts.map(() => false);
  readonly sectionOccupancy: boolean[] = this.track.sections.map(() => false);
  readonly playerTrain = new Train('Elron FLIRT', layout.PlayerStartFrontMeters, TrainLengthMeters, LineSpeedKmh);
  readonly trafficTrain = new Train('Eesolev rong', layout.TrafficStartFrontMeters, TrainLengthMeters, TrafficMaxSpeedKmh);
  readonly duties = new DriverDuties();
  readonly scenario: Scenario;
  readonly speedRestrictions: SpeedRestriction[] = [];
  /** All lineside signs: the fixed ones of the track and the temporary ones of this run. */
  readonly signs: TrackSign[];

  private readonly protection = new TrainProtection();
  private readonly rng: Random;
  /** Its own, so sparks do not change the rest of a run. */
  private readonly sparkRng: Random;
  private readonly randomize: boolean;
  private weatherValue = Weather.Clear;
  private playerPathValue: SegmentId[];
  private trafficPathValue: SegmentId[] = [];
  private automaticDispatcherValue = true;
  private playerDispatchWait = 0;
  private playerDispatchDelay = 0;
  // The traffic train's trip: which way it goes and how long it stops.
  private trafficViaLoop = true;
  private trafficToBranch = true;
  private trafficDwellSeconds = 0;
  private trafficWaitSeconds = 0;
  private trafficEndWaitSeconds = 0;
  private trafficHaltServed = false;
  private trafficHaltWaitSeconds = 0;
  private trafficRespawnDelay = 0;
  private trafficActive = true;
  private trafficRespawnTimer = 0;
  private collidedValue = false;
  private timeSeconds = 0;
  private controlsInUse: TrainControls = { tractionNotch: 0, brakeNotch: 0 };
  private message = '';
  private messageUntil = 0;
  private sparkCountValue = 0;
  private lastSparkTime = -1e6;
  private pantographWasOnWire = true;
  private record: DriverRecord = emptyDriverRecord();
  private readonly timetableValue: Timetable;
  private runFinishedValue = false;
  private standingAtDestinationSeconds = 0;
  private lastBrakeNotch = 0;

  constructor(options: SimulationOptions = {}) {
    const seed = options.seed ?? 1;
    this.rng = new Random(seed);
    this.sparkRng = new Random(Math.imul(seed, 7919) + 17);
    this.randomize = options.randomize ?? false;
    let scenario = options.scenario ?? Scenario.NaidisjaamTrack1;
    if (scenario < 0 || scenario >= ScenarioCount) scenario = this.rng.integer(0, ScenarioCount - 1);
    this.scenario = scenario as Scenario;
    if (this.randomize) this.randomizeRun();
    this.playerPathValue = [];
    this.placePlayer(this.scenario);
    this.timetableValue = new Timetable(this.track, this.playerTrain.direction);
    this.spawnTraffic();

    const signs = [...this.track.signs];
    for (const r of this.speedRestrictions) {
      const text = String(Math.trunc(r.speedKmh));
      const board = layout.SlowDownBoardDistanceMeters;
      signs.push({ kind: SignKind.SlowDownBoard, positionMeters: r.fromX - board, text, direction: Eastbound });
      signs.push({ kind: SignKind.SlowDownBoard, positionMeters: r.toX + board, text, direction: Westbound });
      signs.push({ kind: SignKind.DangerStart, positionMeters: r.fromX, text, direction: Eastbound });
      signs.push({ kind: SignKind.DangerStart, positionMeters: r.toX, text, direction: Westbound });
    }
    this.signs = signs.sort((l, r) => l.positionMeters - r.positionMeters); // stable
    this.protection.setRestrictions(this.speedRestrictions);

    // Occupancy first, then let the dispatcher set the opening routes, so signals are right from
    // the very first frame.
    this.refreshSignals();
    this.dispatch(0);
    this.refreshSignals();
    this.lineside.reset(this.signalling.states, this.turnouts);

    // The run's setup and the written warning (hoiatus) for the restriction.
    let brief = `${scenarioName(this.scenario)}, ilm: ${weatherName(this.weatherValue)}`;
    const departure = this.timetableValue.stops[0]?.departureSeconds ?? null;
    if (departure !== null) brief += `, väljumine ${clockText(departure)}`;
    for (const r of this.speedRestrictions)
      brief += `\nHOIATUS: km ${(r.fromX / 1000).toFixed(1)}-${(r.toX / 1000).toFixed(1)} kiirus ${Math.trunc(r.speedKmh)} km/h`;
    this.say(brief, WarningMessageSeconds);
  }

  // --- State -------------------------------------------------------------------------------

  /** Track segments the player's train covers, rear to front. */
  get playerPath(): TrackPath {
    return this.playerPathValue;
  }
  get trafficPath(): TrackPath {
    return this.trafficPathValue;
  }
  get trafficTrainActive(): boolean {
    return this.trafficActive;
  }
  get collided(): boolean {
    return this.collidedValue;
  }
  get simulationTimeSeconds(): number {
    return this.timeSeconds;
  }
  get protectionStatus(): Readonly<ProtectionStatus> {
    return this.protection.status;
  }
  get signalStates(): readonly SignalState[] {
    return this.signalling.states;
  }
  get weather(): Weather {
    return this.weatherValue;
  }
  /** Tests and debug captures. */
  setWeather(weather: Weather): void {
    this.weatherValue = weather;
  }
  /** The driver's lever positions of the last update. */
  get driverControls(): TrainControls {
    return this.controlsInUse;
  }
  /** Short-lived feedback text for the driver (empty when none). */
  get statusMessage(): string {
    return this.timeSeconds < this.messageUntil ? this.message : '';
  }
  /** Small sparks where the pantograph rides the wire. */
  get sparkCount(): number {
    return this.sparkCountValue;
  }
  get secondsSinceSpark(): number {
    return this.timeSeconds - this.lastSparkTime;
  }
  /** The driver's mistakes so far. */
  get driverRecord(): Readonly<DriverRecord> {
    return this.record;
  }
  /** The player's timetable. */
  get timetable(): Timetable {
    return this.timetableValue;
  }
  /** How late the train runs now (negative: early). */
  get delaySeconds(): number {
    return this.timetableValue.delaySeconds(this.timeSeconds);
  }
  /**
   * The run is over: the train has stopped at the destination platform (Metsaküla eastbound,
   * Näidisjaam westbound).
   */
  get runFinished(): boolean {
    return this.runFinishedValue;
  }
  /** Debug captures: show the score sheet for this record. */
  finishRun(record: DriverRecord): void {
    this.record = { ...record };
    this.runFinishedValue = true;
  }
  get secondsSinceArc(): number {
    return this.duties.secondsSinceArc(this.timeSeconds);
  }

  /** First signal ahead of the player's front on its way, or null before a closed end. */
  get nextSignalForPlayer(): SignalState | null {
    return this.signalling.states[this.nextSignalIndexFor(this.playerPathValue, this.playerTrain)] ?? null;
  }

  /** Route set from the station signal ahead of the player, or NoId. */
  get playerRoute(): number {
    const signal = this.nextSignalIndexFor(this.playerPathValue, this.playerTrain);
    return signal < this.track.signals.length ? this.interlocking.activeRouteFrom(signal) : NoId;
  }

  get automaticDispatcher(): boolean {
    return this.automaticDispatcherValue;
  }

  // --- The driver's controls -----------------------------------------------------------------

  setVigilanceEnabled(enabled: boolean): void {
    this.protection.setVigilanceEnabled(enabled);
  }
  confirmVigilance(): void {
    this.protection.confirmVigilance();
  }
  /** The driver's horn, set every frame (whistle boards must be answered with it). */
  setHorn(on: boolean): void {
    this.duties.setHorn(on);
  }
  /** The "vooluvõtturi allalaskmine" indicator before the air gap (random runs, tests). */
  get airGapIndicatorLit(): boolean {
    return this.duties.airGapLit;
  }
  setAirGapIndicatorLit(lit: boolean): void {
    this.duties.airGapLit = lit;
  }
  /** A road vehicle stalls on the level crossing (in random runs this happens by chance). */
  blockLevelCrossing(seconds: number): void {
    this.levelCrossing.blockFor(seconds);
  }

  setPantographRaised(raised: boolean): void {
    if (!this.playerTrain.electric) return;
    this.playerTrain.setPantographRaised(raised);
    this.say(raised ? 'Vooluvõttur tõuseb.' : 'Vooluvõttur langeb.');
  }

  /**
   * The driver asks the station dispatcher for the call-on signal (juhend 6.1-6.2): only while
   * standing at a red signal that has a call-on lamp.
   */
  requestCallOn(): boolean {
    const index = this.nextSignalIndexFor(this.playerPathValue, this.playerTrain);
    const next = this.signalling.states[index] as SignalState | undefined;
    if (!next || distanceAhead(this.playerTrain, next.signal.positionMeters) > CallOnRequestDistanceMeters)
      this.say('Kutsesignaal: pole foori ees.');
    else if (this.playerTrain.speedKmh > MovingSpeedKmh) this.say('Kutsesignaal: peatu enne foori.');
    else if (next.aspect !== SignalAspect.Red) this.say(`Kutsesignaal: foor ${next.signal.name} on juba avatud.`);
    else if (!this.signalling.requestCallOn(index)) this.say(`Kutsesignaal: fooril ${next.signal.name} puudub kutsesignaal.`);
    else {
      this.say(`Kutsesignaal antud fooril ${next.signal.name}.`);
      return true;
    }
    return false;
  }

  /** Drive from the other end of the train: only at a standstill with the traction off. */
  changeCab(): boolean {
    const train = this.playerTrain;
    if (train.speedKmh > 0) {
      this.say('Kabiini vahetus: peatu enne.');
      return false;
    }
    if (this.controlsInUse.tractionNotch > 0) {
      this.say('Kabiini vahetus: vii jõuveokang OFF asendisse.');
      return false;
    }
    train.changeCab();
    this.duties.resetWhistle();
    this.playerPathValue.reverse();
    this.protection.reset();
    // Turning back on the open line turns the line's direction of traffic round with it (the
    // dispatchers agree on it), unless the traffic train is out there too.
    const line = this.track.lineSections;
    const onLine = line.some((s) => covers(this.track, train, this.playerPathValue, this.track.sections[s]));
    if (onLine && !this.trafficOn(line)) this.interlocking.setLineDirection(train.direction);
    this.refreshSignals();
    this.say(`Kabiin vahetatud: sõidusuund ${train.direction > 0 ? 'ida' : 'lääs'}.`);
    return true;
  }

  /**
   * Station dispatcher. Automatic: sets the player's routes (straight on where possible) a few
   * seconds after the train comes up to a station signal. Manual: the player's routes are set
   * with requestPlayerRoute(). The traffic train is always handled automatically.
   */
  setAutomaticDispatcher(automatic: boolean): void {
    this.automaticDispatcherValue = automatic;
    this.playerDispatchWait = 0;
    this.say(automatic ? 'Dispetšer: automaatne' : 'Dispetšer: käsitsi (1 = otse, 2 = kõrvale, 0 = tühista)');
  }

  /** A route from the station signal ahead: 0 = straight on, 1 = diverging. Manual mode only. */
  requestPlayerRoute(choice: number): boolean {
    if (this.automaticDispatcherValue) {
      this.say('Dispetšer on automaatne - vajuta M, et marsruute ise seada.');
      return false;
    }
    const signalIndex = this.nextSignalIndexFor(this.playerPathValue, this.playerTrain);
    const ahead = this.track.signals[signalIndex];
    if (!ahead || ahead.type === SignalType.Block) {
      this.say('Marsruut: ees pole jaamafoori.');
      return false;
    }
    const route = routeFrom(this.track, signalIndex, choice);
    if (route === NoId) {
      this.say(`Marsruut: fooril ${ahead.name} sellist marsruuti pole.`);
      return false;
    }
    const result = this.interlocking.request(route, this.turnouts, this.sectionOccupancy);
    this.say(`${this.track.routes[route].name}: ${routeRequestText(result)}`);
    this.refreshSignals();
    return result === RouteRequest.Set;
  }

  /** Cancels the player's route if the train has not entered it yet. Manual mode only. */
  cancelPlayerRoute(): boolean {
    if (this.automaticDispatcherValue) {
      this.say('Dispetšer on automaatne - vajuta M, et marsruute ise seada.');
      return false;
    }
    const route = this.playerRoute;
    if (route === NoId) {
      this.say('Marsruut: tühistada pole midagi.');
      return false;
    }
    const cancelled = this.interlocking.cancel(route);
    this.say(`${this.track.routes[route].name}${cancelled ? ': tühistatud' : ': rong on juba marsruudil'}`);
    this.refreshSignals();
    return cancelled;
  }

  /** Debug aid: puts the player's train with its front at x on the main line, eastbound. */
  placePlayerAt(x: number): void {
    const train = this.playerTrain;
    const front = Math.min(Math.max(x, train.lengthMeters), this.track.lengthMeters - 1);
    this.turnouts.fill(false);
    const path: SegmentId[] = [];
    this.track.walk(this.track.segmentNamed('pea'), 0, this.turnouts, (piece) => {
      if (piece.highX >= front - train.lengthMeters) path.push(piece.segment);
      return piece.highX < front;
    });
    this.playerPathValue = path;
    train.setDirection(Eastbound);
    train.setPositionMeters(front);
    train.stop();
    this.protection.reset();
    // The traffic train would be in the way of the stretch the player skipped.
    this.trafficActive = false;
    this.trafficRespawnTimer = this.trafficRespawnDelay;
    this.refreshSignals();
    this.dispatch(0);
    this.refreshSignals();
    this.lineside.reset(this.signalling.states, this.turnouts);
  }

  // --- The frame -----------------------------------------------------------------------------

  /** Advances the run (long frames run in slow motion). The train always moves physically. */
  update(deltaSeconds: number, controls: TrainControls): void {
    const delta = Math.min(Math.max(deltaSeconds, 0), MaxStepSeconds);
    this.timeSeconds += delta;
    this.controlsInUse = { ...controls };
    const collidedBefore = this.collidedValue;
    const statusBefore: ProtectionStatus = { ...this.protection.status };
    let crashed = false;

    this.dispatch(delta);
    this.updateLevelCrossing(delta);
    this.updateTrafficTrain(delta);
    this.refreshSignals();

    const train = this.playerTrain;
    const direction = train.direction;
    const d = direction;
    const applied = this.protection.supervise(train, this.playerPathValue, this.turnouts, this.signalling, this.track, controls);
    if (train.electric && inNeutralSection(train.pantographPositionMeters)) applied.tractionNotch = 0; // no power in the dead section
    const oldPosition = train.frontPositionMeters;
    const speedBefore = train.speedKmh;
    const wanted = train.update(delta, applied);
    let nextPosition = this.limitToClosedEnd(this.playerPathValue, oldPosition, wanted, direction);
    if (wanted - (nextPosition - oldPosition) * d > ChainageToleranceMeters) {
      train.stop(); // buffer stop
      if (speedBefore > BufferStopImpactKmh) {
        this.say('PUHVERPIIRDESSE SÕIDETUD!');
        this.protection.forceEmergencyBrake();
        if (!this.runFinishedValue) ++this.record.bufferStopImpacts;
        crashed = true;
      }
    }

    // Collision with the traffic train on the same track, from either side: both stop.
    if (this.trafficActive) {
      const traffic = this.trafficTrain;
      // The end of the traffic train facing the player.
      const trafficNear =
        (traffic.frontPositionMeters - traffic.rearPositionMeters) * d > 0 ? traffic.rearPositionMeters : traffic.frontPositionMeters;
      const trafficSegment = this.track.segmentAt(this.trafficPathValue, trafficNear);
      const reach = [...this.playerPathValue];
      this.advancePath(reach, nextPosition, train.rearPositionMeters, direction);
      const sameTrack = reach.includes(trafficSegment);
      if (!sameTrack || (trafficNear - oldPosition) * d > CollisionResetDistanceMeters) this.collidedValue = false;
      if (sameTrack && (nextPosition - trafficNear) * d > 0 && (oldPosition - trafficNear) * d <= ChainageToleranceMeters) {
        nextPosition = trafficNear;
        if (train.speedKmh > MovingSpeedKmh) {
          this.collidedValue = true;
          this.say('KOKKUPÕRGE EESOLEVA RONGIGA!');
        }
        train.stop();
        traffic.stop();
        this.protection.forceEmergencyBrake();
        crashed = true;
      }
    } else this.collidedValue = false;

    // Level crossing: passing its red barrier signal is a SPAD; reaching the road while a vehicle
    // stands on it is a collision.
    const crossing = this.levelCrossing;
    const reaches = (x: number) => (x - oldPosition) * d > 0 && (x - nextPosition) * d <= 0;
    for (const point of crossing.stopPoints())
      if (point.direction === direction && reaches(point.x)) {
        this.protection.signalPassedAtDanger();
        this.say('TÕKKEFOORI PUNASE TULE MÖÖDASÕIT!');
      }
    if (crossing.obstacle && reaches(crossing.x)) {
      nextPosition = crossing.x;
      this.collidedValue = train.speedKmh > MovingSpeedKmh;
      train.stop();
      this.protection.forceEmergencyBrake();
      crossing.clearObstacle();
      crashed = true;
      this.say('KOKKUPÕRGE AUTOGA ÜLESÕIDUL!');
    }

    for (const message of this.duties.update(oldPosition, nextPosition, train, this.signs, controls.tractionNotch, this.timeSeconds))
      this.say(message.text, message.seconds || StatusMessageSeconds);
    train.setPositionMeters(nextPosition);
    this.updateSparks(delta);
    this.advancePath(this.playerPathValue, nextPosition, train.rearPositionMeters, direction);
    this.protection.trainMoved(oldPosition, nextPosition, this.playerPathValue, this.track, this.signalling, direction);
    const brakedBefore = this.protection.status.vigilanceBrake;
    this.protection.updateVigilance(delta, train.speedKmh);
    if (this.protection.status.vigilanceBrake && !brakedBefore)
      this.say('Valvsust ei kinnitatud: ohutusseade rakendas hädapiduri!');
    this.refreshSignals();
    this.lineside.update(delta, this.timeSeconds, this.track, this.interlocking, this.signalling.states, this.turnouts);
    if (this.collidedValue && !collidedBefore && !this.runFinishedValue) ++this.record.collisions;
    this.recordDriving(statusBefore, crashed, delta, Math.abs(nextPosition - oldPosition));
  }

  /** Counts the mistakes that showed this frame (state before the frame given) and ends the run. */
  private recordDriving(before: ProtectionStatus, crashed: boolean, delta: number, movedMeters: number): void {
    if (this.runFinishedValue) return;
    const record = this.record;
    const now = this.protection.status;
    const train = this.playerTrain;
    const spadNow = now.spad && !before.spad;
    if (spadNow) ++record.spads;
    if (now.vigilanceBrake && !before.vigilanceBrake) ++record.vigilanceBrakes;
    // An emergency brake that came from none of those (nor a crash) is an overspeed intervention.
    if (now.emergencyBrake && !before.emergencyBrake && !spadNow && !now.vigilanceBrake && !crashed) ++record.protectionInterventions;
    if (now.overspeedWarning && !before.overspeedWarning) ++record.overspeedWarnings;
    // The driver's own emergency brake at speed with a clear road ahead.
    const brake = this.controlsInUse.brakeNotch;
    if (
      brake === EmergencyBrakeNotch &&
      this.lastBrakeNotch < EmergencyBrakeNotch &&
      train.speedKmh > NeedlessEmergencyKmh &&
      now.cabAspect === CabAspect.Green &&
      !now.emergencyBrake &&
      !this.levelCrossing.obstacle
    )
      ++record.needlessEmergencyBrakes;
    this.lastBrakeNotch = brake;
    record.missedWhistles = this.duties.missedWhistles;
    record.airGapArcs = this.duties.airGapViolations;
    record.neutralSectionArcs = this.duties.neutralSectionViolations;
    record.seconds += delta;
    record.distanceMeters += movedMeters;

    // The timetable: arrivals, departures and stops run through.
    const timetable = this.timetableValue;
    const stop = timetable.stops[timetable.currentStop];
    switch (timetable.update(this.timeSeconds, train.frontPositionMeters, train.speedKmh)) {
      case StopEvent.DepartedEarly:
        this.say(`Väljumine enne graafikut (${clockText(stop.departureSeconds ?? 0)})!`);
        break;
      case StopEvent.Missed:
        this.say(`Peatus ${stop.name} vahele jäetud!`, WarningMessageSeconds);
        break;
      case StopEvent.Arrived:
        if (stop.departureSeconds !== null)
          this.say(
            `${stop.name}: väljumine ${clockText(stop.departureSeconds)}, hilinemine ${delayText(timetable.delaySeconds(this.timeSeconds))}`,
          );
        break;
      default:
        break;
    }
    record.earlyDepartures = timetable.earlyDepartures;
    record.missedStops = timetable.missedStops;

    // The end of the run: standing at the destination platform after a real journey.
    const east = train.direction === Eastbound;
    const front = train.frontPositionMeters;
    const stopBoard = east ? layout.TerminusFirstCarStopMeters : layout.WestFirstCarStopMeters;
    const platformFrom = east ? layout.TerminusPlatformStartMeters : layout.PlatformStartMeters;
    const platformTo = east ? layout.TerminusPlatformEndMeters : layout.PlatformEndMeters;
    const atDestination =
      front >= platformFrom && front <= platformTo && train.speedKmh < MovingSpeedKmh && record.distanceMeters >= RunMinimumMeters;
    this.standingAtDestinationSeconds = atDestination ? this.standingAtDestinationSeconds + delta : 0;
    if (this.standingAtDestinationSeconds >= RunFinishHoldSeconds) {
      this.runFinishedValue = true;
      record.stopErrorMeters = (front - stopBoard) * train.direction;
      record.arrivalDelaySeconds = timetable.destinationDelaySeconds;
      this.say('Sõit lõppenud. Uus sõit: N.', WarningMessageSeconds);
    }
  }

  // --- Setup ---------------------------------------------------------------------------------

  private randomizeRun(): void {
    // Weather: mostly fair.
    const w = this.rng.next();
    if (w < 0.35) this.weatherValue = Weather.Clear;
    else if (w < 0.58) this.weatherValue = Weather.Hazy;
    else if (w < 0.76) this.weatherValue = Weather.Overcast;
    else if (w < 0.88) this.weatherValue = Weather.Fog;
    else this.weatherValue = Weather.Frost;

    if (this.rng.next() < RestrictionChance) {
      const length = this.rng.uniform(layout.RestrictionMinLengthMeters, layout.RestrictionMaxLengthMeters);
      const from = this.rng.uniform(layout.RestrictionAreaStartMeters, layout.RestrictionAreaEndMeters - length);
      const speed = RestrictionSpeedsKmh[this.rng.integer(0, RestrictionSpeedsKmh.length - 1)];
      this.speedRestrictions.push({ fromX: from, toX: from + length, speedKmh: speed });
    }
    this.duties.airGapLit = this.rng.next() < layout.AirGapIndicatorLitChance;
  }

  private placePlayer(scenario: Scenario): void {
    const west = scenario === Scenario.MetsakulaTrack1 || scenario === Scenario.MetsakulaTrack2;
    const track2 = scenario === Scenario.NaidisjaamTrack2 || scenario === Scenario.MetsakulaTrack2;
    let segment = track2 ? '2' : '1';
    if (west) segment = track2 ? 'M2' : 'M1';
    this.playerTrain.setDirection(west ? Westbound : Eastbound);
    this.playerTrain.setPositionMeters(west ? layout.TerminusStartFrontMeters : layout.PlayerStartFrontMeters);
    this.playerTrain.stop();
    this.playerPathValue = [this.track.segmentNamed(segment)];
  }

  private spawnTraffic(): void {
    const traffic = this.trafficTrain;
    traffic.setDirection(Eastbound);
    traffic.setPositionMeters(layout.TrafficStartFrontMeters);
    traffic.stop();
    this.trafficPathValue = [this.track.segmentNamed('pea')];
    this.trafficWaitSeconds = 0;
    this.trafficEndWaitSeconds = 0;
    this.trafficHaltServed = false;
    this.trafficHaltWaitSeconds = 0;
    this.trafficActive = true;
    if (this.randomize) {
      traffic.setElectric(this.rng.next() < TrafficElectricChance);
      this.trafficViaLoop = this.rng.next() < 0.5;
      this.trafficToBranch = this.rng.next() < 0.5;
      this.trafficDwellSeconds = this.rng.uniform(TrafficDwellMinSeconds, TrafficDwellMaxSeconds);
      this.trafficRespawnDelay = this.rng.uniform(TrafficRespawnMinSeconds, TrafficRespawnMaxSeconds);
    } else {
      traffic.setElectric(false);
      this.trafficViaLoop = true;
      this.trafficToBranch = true;
      this.trafficDwellSeconds = TrafficDwellSeconds;
      this.trafficRespawnDelay = TrafficRespawnDelaySeconds;
    }
    traffic.setPantographRaised(true);
  }

  // --- Each frame ----------------------------------------------------------------------------

  private updateLevelCrossing(delta: number): void {
    const crossing = this.levelCrossing;
    const trains: CrossingTrain[] = [this.playerTrain, ...(this.trafficActive ? [this.trafficTrain] : [])].map((t) => ({
      front: t.frontPositionMeters,
      rear: t.rearPositionMeters,
      direction: t.direction,
    }));
    const phaseBefore: CrossingPhase = crossing.phase;
    const wasRed = crossing.barrierSignalRed;
    crossing.update(delta, trains);
    const phase: CrossingPhase = crossing.phase; // (the getter, read again after the update)
    // In random runs a car sometimes stalls on the crossing just as it starts to close.
    const closing = phaseBefore === CrossingPhase.Open && phase === CrossingPhase.Warning;
    if (this.randomize && closing && this.rng.next() < layout.CrossingStallChance)
      crossing.blockFor(this.rng.uniform(layout.CrossingStallMinSeconds, layout.CrossingStallMaxSeconds));
    // Tell the driver why the speed drops (as the dispatcher would over the radio).
    if (crossing.barrierSignalRed && !wasRed) this.say('Ülesõidu tõkkefoorid punased: takistus ülesõidul!', layout.CrossingMessageSeconds);
    else if (!crossing.barrierSignalRed && wasRed) this.say('Ülesõit vaba, tõkkefoorid kustunud.');
    this.protection.setStopPoints(crossing.stopPoints());
  }

  private updateTrafficTrain(delta: number): void {
    if (!this.trafficActive) {
      this.trafficRespawnTimer -= delta;
      if (this.trafficRespawnTimer <= 0 && this.canRespawnTraffic()) this.spawnTraffic();
      return;
    }

    // A simple automatic driver that follows the same braking curve as the player's ALS, and
    // stops once at the halt's stop board (its trips are eastbound).
    const traffic = this.trafficTrain;
    const speed = traffic.speedKmh;
    const stops: StopPoint[] = this.levelCrossing.stopPoints();
    if (!this.trafficHaltServed) stops.push({ x: layout.HaltFirstCarStopMeters, direction: Eastbound });
    const permitted = Math.min(
      brakingCurveSpeedKmh(
        traffic.frontPositionMeters,
        this.trafficPathValue,
        this.turnouts,
        this.signalling,
        this.track,
        TrafficMaxSpeedKmh,
        traffic.direction,
      ),
      stopPointSpeedKmh(traffic, stops, TrafficMaxSpeedKmh),
      restrictionSpeedKmh(traffic, this.speedRestrictions, TrafficMaxSpeedKmh),
    );
    const drive: TrainControls = { tractionNotch: 0, brakeNotch: 0 };
    if (speed > permitted - TrafficBrakeMarginKmh || permitted < TrafficBrakeMarginKmh) drive.brakeNotch = ServiceBrakeNotch;
    else if (speed < permitted - TrafficTractionMarginKmh) drive.tractionNotch = MaxTractionNotch;
    // Its driver lowers the pantograph for a lit air gap and coasts through the neutral section.
    if (traffic.electric) {
      const front = traffic.frontPositionMeters;
      const lowerFrom = layout.AirGapStartMeters - layout.AirGapIndicatorBeforeMeters;
      const raiseAt = layout.AirGapEndMeters + layout.PantographUpAfterMeters;
      traffic.setPantographRaised(!(this.duties.airGapLit && front >= lowerFrom && front < raiseAt));
      const coastFrom = layout.NeutralSectionStartMeters - TrafficNeutralSectionCoastMeters;
      if (front >= coastFrom && traffic.rearPositionMeters <= layout.NeutralSectionEndMeters) drive.tractionNotch = 0;
    }

    const direction = traffic.direction;
    const oldFront = traffic.frontPositionMeters;
    const wanted = traffic.update(delta, drive);
    const front = this.limitToClosedEnd(this.trafficPathValue, oldFront, wanted, direction);
    if (wanted - (front - oldFront) * direction > ChainageToleranceMeters) traffic.stop();
    traffic.setPositionMeters(front);
    this.advancePath(this.trafficPathValue, front, traffic.rearPositionMeters, direction);

    // Standing at the halt: leave after half the station dwell.
    if (
      !this.trafficHaltServed &&
      traffic.speedKmh < StandstillSpeedKmh &&
      Math.abs(layout.HaltFirstCarStopMeters - front) < TrafficDwellDistanceMeters
    ) {
      this.trafficHaltWaitSeconds += delta;
      if (this.trafficHaltWaitSeconds >= this.trafficDwellSeconds * 0.5) this.trafficHaltServed = true;
    }

    // Standing at a closed end (a buffer stop): leave the scene and come back later.
    const closedEnd = this.limitToClosedEnd(this.trafficPathValue, front, TrafficEndLookaheadMeters, direction);
    if (traffic.speedKmh < StandstillSpeedKmh && (closedEnd - front) * direction < StopMarginMeters + TrafficEndToleranceMeters) {
      this.trafficEndWaitSeconds += delta;
      if (!this.randomize || this.trafficEndWaitSeconds >= this.trafficDwellSeconds * 0.5) {
        this.trafficActive = false;
        this.trafficRespawnTimer = this.trafficRespawnDelay;
      }
    }
  }

  private trafficOn(sections: readonly number[]): boolean {
    if (!this.trafficActive) return false;
    return sections.some((s) => covers(this.track, this.trafficTrain, this.trafficPathValue, this.track.sections[s]));
  }

  /**
   * The traffic train reappears on the western approach: only if that stretch and the western
   * throat are free and no route is set into them.
   */
  private canRespawnTraffic(): boolean {
    const west: number[] = [];
    const sections = this.track.sections;
    for (let i = 0; i < sections.length; ++i)
      if (sections[i].name === 'pea' || sections[i].name === '1SP') {
        if (this.sectionOccupancy[i]) return false;
        west.push(i);
      }
    for (const active of this.interlocking.activeRoutes)
      if (this.interlocking.routeSections(active.route).some((s) => west.includes(s))) return false;
    return !this.track.signals.some(
      (signal, i) =>
        signal.type === SignalType.Entry &&
        signal.direction === Eastbound &&
        signal.positionMeters < layout.ExitSignalsMeters &&
        this.interlocking.activeRouteFrom(i) !== NoId,
    );
  }

  private nextSignalIndexFor(path: TrackPath, train: Train): number {
    return this.signalling.nextSignalAhead(path, train.frontPositionMeters, this.turnouts, train.direction);
  }

  /** Sets the first route that can be set from `signal`, trying the choices in order. */
  private requestFirst(signal: number, choices: readonly number[]): boolean {
    return choices.some((choice) => {
      const route = routeFrom(this.track, signal, choice);
      return route !== NoId && this.interlocking.request(route, this.turnouts, this.sectionOccupancy) === RouteRequest.Set;
    });
  }

  private dispatch(delta: number): void {
    const signals = this.track.signals;
    const isStation = (i: number) => i < signals.length && signals[i].type !== SignalType.Block;
    // Traffic train (always eastbound): onto track 1 or 2 at the entry signal, a stop at the
    // platform, then out onto the branch or the line to Metsaküla, whichever is free. Requests
    // are simply repeated until the interlocking accepts one.
    if (this.trafficActive) {
      const traffic = this.trafficTrain;
      const signal = this.nextSignalIndexFor(this.trafficPathValue, traffic);
      if (isStation(signal) && this.interlocking.activeRouteFrom(signal) === NoId) {
        if (signals[signal].type === SignalType.Entry) this.requestFirst(signal, this.trafficViaLoop ? [1, 0] : [0, 1]);
        else {
          const distance = distanceAhead(traffic, signals[signal].positionMeters);
          if (traffic.speedKmh < StandstillSpeedKmh && distance < TrafficDwellDistanceMeters) this.trafficWaitSeconds += delta;
          const left =
            this.trafficWaitSeconds >= this.trafficDwellSeconds &&
            this.requestFirst(signal, this.trafficToBranch ? [1, 0] : [0, 1]);
          if (left) this.trafficWaitSeconds = 0;
        }
      }
    }

    // Player: in automatic mode straight on (track 1 / the main line) from every station signal,
    // into the other station track when track 1 is taken, a few seconds after the previous route.
    if (this.automaticDispatcherValue) {
      const signal = this.nextSignalIndexFor(this.playerPathValue, this.playerTrain);
      if (isStation(signal) && this.interlocking.activeRouteFrom(signal) === NoId) {
        this.playerDispatchWait += delta;
        const set =
          this.playerDispatchWait >= this.playerDispatchDelay &&
          this.requestFirst(signal, signals[signal].type === SignalType.Entry ? [0, 1] : [0]);
        if (set) {
          this.playerDispatchWait = 0;
          this.playerDispatchDelay = this.randomize ? this.rng.uniform(DispatcherDelayMinSeconds, DispatcherDelayMaxSeconds) : 0;
        }
      }
    }
  }

  /** Track circuits from both trains, then the interlocking, then the signals. */
  private refreshSignals(): void {
    this.track.sections.forEach(
      (section, i) =>
        (this.sectionOccupancy[i] =
          covers(this.track, this.playerTrain, this.playerPathValue, section) ||
          (this.trafficActive && covers(this.track, this.trafficTrain, this.trafficPathValue, section))),
    );
    // The interlocking follows trains through their routes first, so a route a train has just
    // entered no longer clears its signal.
    this.interlocking.update(this.sectionOccupancy);
    const clearance: SignalClearance[] = this.track.signals.map((_, i) => {
      const route = this.interlocking.clearedRouteFrom(i);
      if (route === NoId) return { cleared: false, diverging: false, reducedSpeedEndX: 0 };
      const reducedSpeedEndX = this.track.routes[route].reducedSpeedEndX;
      return { cleared: true, diverging: reducedSpeedEndX > 0, reducedSpeedEndX };
    });
    this.signalling.update(this.sectionOccupancy, this.turnouts, clearance);
    this.signalling.setLineDirection(this.interlocking.lineDirection);
  }

  /**
   * Small sparks where the pantograph rides the wire: now and then at speed, more under traction,
   * many more on a frosty wire, and one as it touches the wire. Only where the wire is live.
   */
  private updateSparks(delta: number): void {
    const train = this.playerTrain;
    const live = train.electric && train.pantographOnWire && !inNeutralSection(train.pantographPositionMeters);
    if (live && !this.pantographWasOnWire) this.strikeSpark(); // the head touching the wire
    this.pantographWasOnWire = live;
    const speed = train.speedKmh;
    if (!live || speed < SparkMinSpeedKmh) return;
    const pace = speed / LineSpeedKmh;
    let rate = SparksPerSecondAtLineSpeed * pace * pace;
    if (this.weatherValue === Weather.Frost) rate += FrostSparksPerSecond * Math.min(1, speed / FrostFullSparkingKmh);
    if (this.controlsInUse.tractionNotch > 0) rate *= TractionSparkFactor;
    if (this.sparkRng.next() < rate * delta) this.strikeSpark();
  }

  private strikeSpark(): void {
    ++this.sparkCountValue;
    this.lastSparkTime = this.timeSeconds;
  }

  private say(text: string, seconds = StatusMessageSeconds): void {
    this.message = text;
    this.messageUntil = this.timeSeconds + seconds;
  }

  /** Extends a path through the turnouts up to frontX and drops segments behind rearX. */
  private advancePath(path: SegmentId[], frontX: number, rearX: number, direction: Direction): void {
    if (path.length === 0) return;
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

  /**
   * Furthest a train at frontX may move before a closed end (a buffer stop, or a trailing turnout
   * set against it), looking at most `distance` ahead.
   */
  private limitToClosedEnd(path: TrackPath, frontX: number, distance: number, direction: Direction): number {
    const end = this.track.walk(
      this.track.segmentAt(path, frontX),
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
}
