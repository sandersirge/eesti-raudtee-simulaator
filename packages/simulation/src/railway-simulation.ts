import { BlockSignalling, SignalClearance, SignalState } from './block-signalling';
import {
  BufferStopImpactKmh,
  CallOnRequestDistanceMeters,
  ChainageToleranceMeters,
  CollisionResetDistanceMeters,
  EmergencyBrakeNotch,
  LineSpeedKmh,
  MaxStepSeconds,
  MovingSpeedKmh,
  NeedlessEmergencyKmh,
  PlatformOverhangMeters,
  RestrictionChance,
  RestrictionSpeedsKmh,
  RunFinishHoldSeconds,
  RunMinimumMeters,
  StartClockSeconds,
  StatusMessageSeconds,
  TrafficMaxSpeedKmh,
  TrainLengthMeters,
  WarningMessageSeconds,
} from './constants';
import { Dispatcher } from './dispatcher';
import { DoorState, Passengers, TrainDoors } from './doors';
import { DriverDuties, inNeutralSection } from './driver-duties';
import { DriverRecord, emptyDriverRecord } from './driver-score';
import { Interlocking, RouteRequest, routeRequestText } from './interlocking';
import * as layout from './layout';
import { CrossingPhase, CrossingTrain, LevelCrossing } from './level-crossing';
import { LinesideDisplay } from './lineside-display';
import { PantographSparks } from './pantograph-sparks';
import { advancePath, covers, distanceAhead, limitToClosedEnd, nextSignalIndex, routeFrom } from './rail-network';
import { PassengerInfo } from './passenger-info';
import { drawLeafPatches, LeafGripShare, LeafPatch, leafShare } from './rail-leaves';
import { Random } from './random';
import { SignalAspect, SignalType } from './signal';
import { Eastbound, isDivergingRoute, NoId, SegmentId, SignKind, Track, TrackPath, TrackSign, Westbound } from './track';
import { clockText, delayText, StopEvent, Timetable } from './timetable';
import { TrafficDriver } from './traffic-driver';
import { Train } from './train';
import { adhesionLimit, Weather, weatherName } from './weather';
import { TrainControls } from './train-controls';
import { CabAspect, ProtectionStatus, SpeedRestriction, TrainProtection } from './train-protection';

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

/** The middle of an island platform from track 1, of a side platform from its track. */
const StationPlatformMiddleMeters = 4.5;
const HaltPlatformMiddleMeters = 4;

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

export { distanceAhead } from './rail-network';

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
  /** The passenger doors of the player's train. */
  readonly doors = new TrainDoors();
  readonly passengers: Passengers;
  /** The train's automatic announcements to the passengers. */
  readonly passengerInfo: PassengerInfo;
  readonly scenario: Scenario;
  readonly speedRestrictions: SpeedRestriction[] = [];
  /** Stretches with autumn leaves on the rail (random runs in the leaf-fall season). */
  private leafPatchesValue: LeafPatch[] = [];
  /** All lineside signs: the fixed ones of the track and the temporary ones of this run. */
  readonly signs: TrackSign[];

  private readonly protection = new TrainProtection();
  private readonly rng: Random;
  private readonly sparks: PantographSparks;
  private readonly dispatcher: Dispatcher;
  private readonly traffic: TrafficDriver;
  private readonly randomize: boolean;
  private weatherValue = Weather.Clear;
  private startClockValue = StartClockSeconds;
  private playerPathValue: SegmentId[];
  private collidedValue = false;
  private timeSeconds = 0;
  private controlsInUse: TrainControls = { tractionNotch: 0, brakeNotch: 0 };
  private message = '';
  private messageUntil = 0;
  private record: DriverRecord = emptyDriverRecord();
  private readonly timetableValue: Timetable;
  private runFinishedValue = false;
  private standingAtDestinationSeconds = 0;
  private lastBrakeNotch = 0;
  private highBeamValue = false;
  /** Traction was asked for with the doors open (counted once per opening). */
  private tractionAgainstDoors = false;

  constructor(options: SimulationOptions = {}) {
    const seed = options.seed ?? 1;
    this.rng = new Random(seed);
    this.sparks = new PantographSparks(seed);
    this.randomize = options.randomize ?? false;
    this.dispatcher = new Dispatcher(this, this.rng, this.randomize);
    this.traffic = new TrafficDriver(this.trafficTrain, this, this.rng, this.randomize);
    let scenario = options.scenario ?? Scenario.NaidisjaamTrack1;
    if (scenario < 0 || scenario >= ScenarioCount) scenario = this.rng.integer(0, ScenarioCount - 1);
    this.scenario = scenario as Scenario;
    if (this.randomize) {
      this.randomizeRun();
      this.leafPatchesValue = drawLeafPatches(seed, this.weatherValue, layout.RestrictionAreaStartMeters, layout.RestrictionAreaEndMeters);
    }
    this.playerPathValue = [];
    this.placePlayer(this.scenario);
    this.timetableValue = new Timetable(this.track, this.playerTrain.direction);
    this.passengers = new Passengers(this.timetableValue.stops, seed);
    this.passengers.arriveAt(0); // the train starts at the origin's platform
    this.passengerInfo = new PassengerInfo(this.timetableValue.stops);
    this.traffic.spawn();

    const signs = [...this.track.signs];
    for (const r of this.speedRestrictions) {
      const text = String(Math.trunc(r.speedKmh));
      const board = layout.SlowDownBoardDistanceMeters;
      signs.push({
        kind: SignKind.SlowDownBoard,
        positionMeters: r.fromX - board,
        text,
        direction: Eastbound,
      });
      signs.push({
        kind: SignKind.SlowDownBoard,
        positionMeters: r.toX + board,
        text,
        direction: Westbound,
      });
      signs.push({
        kind: SignKind.DangerStart,
        positionMeters: r.fromX,
        text,
        direction: Eastbound,
      });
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

    this.announceRun();
  }

  // --- State -------------------------------------------------------------------------------

  /** Track segments the player's train covers, rear to front. */
  get playerPath(): TrackPath {
    return this.playerPathValue;
  }
  get trafficPath(): TrackPath {
    return this.traffic.path;
  }
  get trafficTrainActive(): boolean {
    return this.traffic.active;
  }
  /**
   * The traffic train is on the player's line: on the scene and not out on the branch (the only
   * track that leaves the line between the timetable's stops; the station tracks run beside it).
   */
  get trafficOnLine(): boolean {
    const train = this.trafficTrain;
    return this.traffic.active && this.track.segmentAt(this.traffic.path, train.frontPositionMeters) !== this.track.segmentNamed('haru');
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
    if (this.timeSeconds === 0) this.announceRun();
  }

  /** The run's setup and the written warning (hoiatus) for the restriction. */
  private announceRun(): void {
    let brief = `${scenarioName(this.scenario)}, ilm: ${weatherName(this.weatherValue)}`;
    const departure = this.timetableValue.stops[0]?.departureSeconds ?? null;
    if (departure !== null) brief += `, väljumine ${clockText(departure, false, this.startClockValue)}`;
    for (const r of this.speedRestrictions)
      brief += `\nHOIATUS: km ${(r.fromX / 1000).toFixed(1)}-${(r.toX / 1000).toFixed(1)} kiirus ${Math.trunc(r.speedKmh)} km/h`;
    if (this.leafPatchesValue.length > 0) {
      const km = (x: number) => (x / 1000).toFixed(1);
      brief += `\nHOIATUS: lehed rööbastel, libe km ${this.leafPatchesValue.map((p) => `${km(p.fromX)}-${km(p.toX)}`).join(', ')}`;
    }
    this.say(brief, WarningMessageSeconds);
  }
  /** The clock time (seconds after midnight) at the start of the run; the timetable runs from it. */
  get startClockSeconds(): number {
    return this.startClockValue;
  }
  /** The time of day now, in hours (0-24). */
  get hourOfDay(): number {
    return ((((this.startClockValue + this.timeSeconds) / 3600) % 24) + 24) % 24;
  }
  /** Debug captures: the run starts at this hour. */
  setStartHour(hour: number): void {
    this.startClockValue = Math.round((((hour % 24) + 24) % 24) * 3600);
    if (this.timeSeconds === 0 && this.timetableValue) this.announceRun();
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
    return this.sparks.count;
  }
  get secondsSinceSpark(): number {
    return this.sparks.secondsSince(this.timeSeconds);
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
    return this.signalling.states[nextSignalIndex(this, this.playerPathValue, this.playerTrain)] ?? null;
  }

  /** Route set from the station signal ahead of the player, or NoId. */
  get playerRoute(): number {
    const signal = nextSignalIndex(this, this.playerPathValue, this.playerTrain);
    return signal < this.track.signals.length ? this.interlocking.activeRouteFrom(signal) : NoId;
  }

  get automaticDispatcher(): boolean {
    return this.dispatcher.automatic;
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

  /** The announcement to the passengers being made now, if any. */
  get announcement(): string | null {
    return this.passengerInfo.text(this.timeSeconds);
  }

  get leafPatches(): readonly LeafPatch[] {
    return this.leafPatchesValue;
  }
  /** Tests and debug captures: leaves on these stretches. */
  setLeafPatches(patches: readonly LeafPatch[]): void {
    this.leafPatchesValue = [...patches].sort((a, b) => a.fromX - b.fromX);
    if (this.timeSeconds === 0) this.announceRun();
  }
  /** The driver holds the sanding button. */
  setSanding(on: boolean): void {
    this.playerTrain.setSanding(on);
  }
  get sanding(): boolean {
    return this.playerTrain.sanding;
  }
  /** How full the sandboxes are (0-1). */
  get sandLeft(): number {
    return this.playerTrain.sandLeft;
  }

  /** The headlights on full beam (dipped otherwise; full beam dazzles at stations and crossings). */
  get highBeam(): boolean {
    return this.highBeamValue;
  }
  setHighBeam(on: boolean): void {
    this.highBeamValue = on;
  }

  /** The wheels slipped or slid in the last frame (poor grip on wet, frosty or snowy rail). */
  get wheelSlip(): boolean {
    return this.playerTrain.wheelSlip;
  }

  /**
   * The door button: opens the doors on the platform's side, standing alongside a platform;
   * closes them when open (the closing warning sounds and they lock).
   */
  toggleDoors(): boolean {
    if (!this.doors.closed && this.doors.state !== DoorState.Closing) {
      this.doors.close();
      this.say('Uksed sulguvad.');
      return true;
    }
    const train = this.playerTrain;
    if (train.speedKmh > MovingSpeedKmh) {
      this.say('Uksed: peatu enne.');
      return false;
    }
    const side = this.platformSide();
    if (side === 0) {
      this.say('Uksed: rong ei seisa perrooni ääres.');
      return false;
    }
    this.doors.openOn(side);
    this.say(side > 0 ? 'Uksed avanevad paremal.' : 'Uksed avanevad vasakul.');
    return true;
  }

  /**
   * The side of the platform the whole train stands alongside (+1 right of the travel direction,
   * -1 left), or 0 when it is not alongside one.
   */
  private platformSide(): number {
    const train = this.playerTrain;
    const low = Math.min(train.frontPositionMeters, train.rearPositionMeters);
    const high = Math.max(train.frontPositionMeters, train.rearPositionMeters);
    const middle = (low + high) / 2;
    const places = [
      ...this.track.stations.map((s) => ({
        from: s.startMeters,
        to: s.endMeters,
        side: s.side,
        offset: StationPlatformMiddleMeters,
      })),
      ...this.track.halts.map((h) => ({
        from: h.startMeters,
        to: h.endMeters,
        side: h.side,
        offset: HaltPlatformMiddleMeters,
      })),
    ];
    const place = places.find((p) => low >= p.from - PlatformOverhangMeters && high <= p.to + PlatformOverhangMeters);
    if (!place) return 0;
    const platform = this.track.mainLineLateralAt(middle) + place.side * place.offset;
    const trainLateral = this.track.lateralAt(this.playerPathValue, middle);
    return Math.sign(platform - trainLateral) * train.direction;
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
    const index = nextSignalIndex(this, this.playerPathValue, this.playerTrain);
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
    this.doors.turnRound();
    this.duties.resetWhistle();
    this.playerPathValue.reverse();
    this.protection.reset();
    // Turning back on the open line turns the line's direction of traffic round with it (the
    // dispatchers agree on it), unless the traffic train is out there too.
    const line = this.track.lineSections;
    const onLine = line.some((s) => covers(this.track, train, this.playerPathValue, this.track.sections[s]));
    if (onLine && !this.traffic.on(line)) this.interlocking.setLineDirection(train.direction);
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
    this.dispatcher.setAutomatic(automatic);
    this.say(automatic ? 'Dispetšer: automaatne' : 'Dispetšer: käsitsi (1 = otse, 2 = kõrvale, 0 = tühista)');
  }

  /** A route from the station signal ahead: 0 = straight on, 1 = diverging. Manual mode only. */
  requestPlayerRoute(choice: number): boolean {
    if (this.dispatcher.automatic) {
      this.say('Dispetšer on automaatne - vajuta M, et marsruute ise seada.');
      return false;
    }
    const signalIndex = nextSignalIndex(this, this.playerPathValue, this.playerTrain);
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
    if (this.dispatcher.automatic) {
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
    this.interlocking.reset(Eastbound);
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
    this.traffic.withdraw();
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
    const trafficBefore = this.traffic.active ? this.trafficEndFacingPlayer() : null;
    this.traffic.update(delta, {
      stopPoints: this.levelCrossing.stopPoints(),
      restrictions: this.speedRestrictions,
      airGapLit: this.duties.airGapLit,
    });
    this.refreshSignals();

    const train = this.playerTrain;
    const direction = train.direction;
    const d = direction;
    const applied = this.protection.supervise(train, this.playerPathValue, this.turnouts, this.signalling, this.track, controls);
    if (train.electric && inNeutralSection(train.pantographPositionMeters)) applied.tractionNotch = 0; // no power in the dead section
    this.updateDoors(delta, applied);
    // On leaves only the axles standing on them lose grip: the train's share on the patch counts.
    const leaves = leafShare(this.leafPatchesValue, train.frontPositionMeters, train.rearPositionMeters);
    train.setAdhesionLimit(adhesionLimit(this.weatherValue, train.frontPositionMeters) * (1 - leaves * (1 - LeafGripShare)));
    const oldPosition = train.frontPositionMeters;
    const speedBefore = train.speedKmh;
    const wanted = train.update(delta, applied);
    let nextPosition = limitToClosedEnd(this, this.playerPathValue, oldPosition, wanted, direction);
    if (wanted - (nextPosition - oldPosition) * d > ChainageToleranceMeters) {
      train.stop(); // buffer stop
      if (speedBefore > BufferStopImpactKmh) {
        this.say('PUHVERPIIRDESSE SÕIDETUD!');
        this.protection.forceEmergencyBrake();
        if (!this.runFinishedValue) ++this.record.bufferStopImpacts;
        crashed = true;
      }
    }

    const contact = this.collideWithTraffic(trafficBefore, oldPosition, nextPosition);
    if (contact !== null) {
      nextPosition = contact;
      crashed = true;
    }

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
    this.sparks.update(delta, this.timeSeconds, train, this.weatherValue === Weather.Frost, this.controlsInUse.tractionNotch > 0);
    advancePath(this, this.playerPathValue, nextPosition, train.rearPositionMeters, direction);
    this.protection.trainMoved(oldPosition, nextPosition, this.playerPathValue, this.track, this.signalling, direction);
    const brakedBefore = this.protection.status.vigilanceBrake;
    this.protection.updateVigilance(delta, train.speedKmh);
    if (this.protection.status.vigilanceBrake && !brakedBefore) this.say('Valvsust ei kinnitatud: ohutusseade rakendas hädapiduri!');
    this.refreshSignals();
    this.lineside.update(delta, this.timeSeconds, this.track, this.interlocking, this.signalling.states, this.turnouts);
    if (this.collidedValue && !collidedBefore && !this.runFinishedValue) ++this.record.collisions;
    this.recordDriving(statusBefore, crashed, delta, Math.abs(nextPosition - oldPosition));
  }

  /** The doors and the passengers; traction only with all the doors closed and locked. */
  private updateDoors(delta: number, applied: TrainControls): void {
    this.doors.update(delta);
    this.passengers.update(delta, this.doors.open);
    if (this.doors.closed) {
      this.tractionAgainstDoors = false;
      return;
    }
    if (applied.tractionNotch > 0 && !this.tractionAgainstDoors) {
      this.tractionAgainstDoors = true;
      if (!this.runFinishedValue) ++this.record.tractionWithDoorsOpen;
      this.say('Uksed on lahti: veojõud blokeeritud!');
    }
    applied.tractionNotch = 0;
  }

  /** The end of the traffic train that the player's train would run into. */
  private trafficEndFacingPlayer(): number {
    const traffic = this.trafficTrain;
    return traffic.direction === this.playerTrain.direction ? traffic.rearPositionMeters : traffic.frontPositionMeters;
  }

  /**
   * A collision with the traffic train on the same track, whichever of them moved: both stop
   * where they met. `endBefore` is where the facing end of the traffic train was before this
   * frame (null: it was not on the line). Returns the player's front then, or null for none.
   */
  private collideWithTraffic(endBefore: number | null, oldPosition: number, nextPosition: number): number | null {
    if (!this.traffic.active) {
      this.collidedValue = false;
      return null;
    }
    const { playerTrain: train, trafficTrain: traffic } = this;
    const d = train.direction;
    const end = this.trafficEndFacingPlayer();
    const reach = [...this.playerPathValue];
    advancePath(this, reach, nextPosition, train.rearPositionMeters, d);
    const sameTrack = reach.includes(this.track.segmentAt(this.traffic.path, end));
    if (!sameTrack || (end - oldPosition) * d > CollisionResetDistanceMeters) this.collidedValue = false;
    const wasAhead = ((endBefore ?? end) - oldPosition) * d >= -ChainageToleranceMeters;
    if (!sameTrack || !wasAhead || (nextPosition - end) * d <= 0) return null;

    // Neither train is pushed back: the traffic train stops short of a player it ran into.
    const contact = (end - oldPosition) * d > 0 ? end : oldPosition;
    traffic.setPositionMeters(traffic.frontPositionMeters + contact - end);
    const closingKmh = train.speedKmh - traffic.speedKmh * traffic.direction * d;
    if (Math.max(train.speedKmh, closingKmh) > MovingSpeedKmh) {
      this.collidedValue = true;
      this.say('KOKKUPÕRGE EESOLEVA RONGIGA!');
    }
    train.stop();
    traffic.stop();
    this.protection.forceEmergencyBrake();
    return contact;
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

    this.followTimetable();
    this.checkRunFinished(delta);
  }

  /** The timetable: arrivals, departures and stops run through. */
  private followTimetable(): void {
    const train = this.playerTrain;
    const timetable = this.timetableValue;
    const stopIndex = timetable.currentStop;
    const stop = timetable.stops[stopIndex];
    const alongside = train.speedKmh < MovingSpeedKmh && this.platformSide() !== 0;
    const event = timetable.update(this.timeSeconds, train.frontPositionMeters, train.speedKmh, alongside);
    switch (event) {
      case StopEvent.Departed:
      case StopEvent.DepartedEarly: {
        const mistake = this.leaveStop();
        this.passengerInfo.departed(stopIndex, this.timeSeconds);
        const early =
          event === StopEvent.DepartedEarly
            ? `Väljumine enne graafikut (${clockText(stop.departureSeconds ?? 0, false, this.startClockValue)})!`
            : null;
        const text = [early, mistake].filter((line) => line !== null).join('\n');
        if (text) this.say(text, mistake ? WarningMessageSeconds : StatusMessageSeconds);
        break;
      }
      case StopEvent.Missed:
        this.say(`Peatus ${stop.name} vahele jäetud!`, WarningMessageSeconds);
        break;
      case StopEvent.Arrived:
        this.passengers.arriveAt(stopIndex);
        this.passengerInfo.arrived(stopIndex, this.timeSeconds);
        if (stop.departureSeconds !== null)
          this.say(
            `${stop.name}: väljumine ${clockText(stop.departureSeconds, false, this.startClockValue)}, hilinemine ${delayText(timetable.delaySeconds(this.timeSeconds))}`,
          );
        break;
      case StopEvent.None:
        break;
    }
    this.record.earlyDepartures = timetable.earlyDepartures;
    this.record.missedStops = timetable.missedStops;
  }

  /**
   * The end of the run: standing at the destination after a real journey with everyone off the
   * train, or standing beyond its platform (between it and the buffer stop), the stop missed.
   */
  private checkRunFinished(delta: number): void {
    const record = this.record;
    const train = this.playerTrain;
    const timetable = this.timetableValue;
    const destination = timetable.stops[timetable.stops.length - 1];
    // The end of the train towards the destination, whichever cab the driver is in now.
    const east = timetable.direction === Eastbound;
    const ends = [train.frontPositionMeters, train.rearPositionMeters];
    const leading = east ? Math.max(...ends) : Math.min(...ends);
    const atPlatform =
      leading >= destination.platformFromMeters - PlatformOverhangMeters && leading <= destination.platformToMeters + PlatformOverhangMeters;
    const served = atPlatform && this.passengers.stopIndex === timetable.stops.length - 1 && this.passengers.exchangeDone;
    const finished = train.speedKmh < MovingSpeedKmh && record.distanceMeters >= RunMinimumMeters && (served || destination.missed);
    this.standingAtDestinationSeconds = finished ? this.standingAtDestinationSeconds + delta : 0;
    if (this.standingAtDestinationSeconds < RunFinishHoldSeconds) return;
    this.runFinishedValue = true;
    record.stopErrorMeters = (leading - destination.stopBoardMeters) * timetable.direction;
    record.arrivalDelaySeconds = timetable.destinationDelaySeconds;
    this.say('Sõit lõppenud. Uus sõit: N.', WarningMessageSeconds);
  }

  /** The train has left a stop: were the doors opened, did everyone get on? What went wrong, if anything. */
  private leaveStop(): string | null {
    const served = this.passengers.served;
    const left = this.passengers.depart();
    if (!served) {
      ++this.record.doorsNotOpened;
      return 'Uksed jäid avamata: reisijad ei saanud peale ega maha!';
    }
    if (left > 0) {
      ++this.record.passengersLeftBehind;
      return `Perroonile jäi ${left} reisijat!`;
    }
    return null;
  }

  // --- Setup ---------------------------------------------------------------------------------

  private randomizeRun(): void {
    // Weather: mostly fair.
    const w = this.rng.next();
    if (w < 0.3) this.weatherValue = Weather.Clear;
    else if (w < 0.47) this.weatherValue = Weather.Hazy;
    else if (w < 0.62) this.weatherValue = Weather.Overcast;
    else if (w < 0.72) this.weatherValue = Weather.Fog;
    else if (w < 0.8) this.weatherValue = Weather.Frost;
    else if (w < 0.93) this.weatherValue = Weather.Rain;
    else this.weatherValue = Weather.Snow;

    if (this.rng.next() < RestrictionChance) {
      const length = this.rng.uniform(layout.RestrictionMinLengthMeters, layout.RestrictionMaxLengthMeters);
      const from = this.rng.uniform(layout.RestrictionAreaStartMeters, layout.RestrictionAreaEndMeters - length);
      const speed = RestrictionSpeedsKmh[this.rng.integer(0, RestrictionSpeedsKmh.length - 1)];
      this.speedRestrictions.push({ fromX: from, toX: from + length, speedKmh: speed });
    }
    this.duties.airGapLit = this.rng.next() < layout.AirGapIndicatorLitChance;
    // Mostly by day; now and then at dusk, dawn or in the dark.
    const h = this.rng.next();
    let hour = this.rng.uniform(8, 16);
    if (h > 0.62 && h <= 0.8) hour = this.rng.next() < 0.5 ? this.rng.uniform(5, 7.5) : this.rng.uniform(17, 20);
    else if (h > 0.8) hour = this.rng.uniform(21, 28) % 24;
    this.setStartHour(Math.round(hour * 4) / 4);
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

  // --- Each frame ----------------------------------------------------------------------------

  private updateLevelCrossing(delta: number): void {
    const crossing = this.levelCrossing;
    const trains: CrossingTrain[] = [this.playerTrain, ...(this.traffic.active ? [this.trafficTrain] : [])].map((t) => ({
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

  /** The traffic train's driver asks for its routes first, then the player's are set. */
  private dispatch(delta: number): void {
    this.traffic.requestRoutes(delta, this.dispatcher);
    this.dispatcher.updatePlayer(delta, nextSignalIndex(this, this.playerPathValue, this.playerTrain));
  }

  /** Track circuits from both trains, then the interlocking, then the signals. */
  private refreshSignals(): void {
    this.track.sections.forEach(
      (section, i) =>
        (this.sectionOccupancy[i] =
          covers(this.track, this.playerTrain, this.playerPathValue, section) ||
          (this.traffic.active && covers(this.track, this.trafficTrain, this.traffic.path, section))),
    );
    // The interlocking follows trains through their routes first, so a route a train has just
    // entered no longer clears its signal.
    this.interlocking.update(this.sectionOccupancy);
    const clearance: SignalClearance[] = this.track.signals.map((_, i) => {
      const route = this.interlocking.clearedRouteFrom(i);
      if (route === NoId) return { cleared: false, diverging: false, reducedSpeedEndX: 0 };
      const reducedSpeedEndX = this.track.routes[route].reducedSpeedEndX;
      return { cleared: true, diverging: isDivergingRoute(this.track.routes[route]), reducedSpeedEndX };
    });
    this.signalling.update(this.sectionOccupancy, this.turnouts, clearance);
    this.signalling.setLineDirection(this.interlocking.lineDirection);
  }

  private say(text: string, seconds = StatusMessageSeconds): void {
    this.message = text;
    this.messageUntil = this.timeSeconds + seconds;
  }
}
