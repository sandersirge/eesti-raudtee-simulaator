import {
  ChainageToleranceMeters,
  MaxTractionNotch,
  ServiceBrakeNotch,
  StandstillSpeedKmh,
  StopMarginMeters,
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
} from './constants';
import { Dispatcher } from './dispatcher';
import * as layout from './layout';
import { advancePath, covers, distanceAhead, limitToClosedEnd, nextSignalIndex, RailNetwork } from './rail-network';
import { Random } from './random';
import { SignalType } from './signal';
import { Eastbound, NoId, SegmentId, TrackPath } from './track';
import { Train } from './train';
import { TrainControls } from './train-controls';
import { brakingCurveSpeedKmh, restrictionSpeedKmh, SpeedRestriction, StopPoint, stopPointSpeedKmh } from './train-protection';

/** What the traffic train's driver sees of the run besides the network. */
export interface TrafficSurroundings {
  /** Stop points ahead (the level crossing's barrier signals when red). */
  readonly stopPoints: StopPoint[];
  readonly restrictions: readonly SpeedRestriction[];
  readonly airGapLit: boolean;
}

/**
 * The traffic train ("Eesolev rong") and its automatic driver: always eastbound from the western
 * approach, onto track 1 or 2, a stop at the halt and the station platform, then out onto the
 * branch or the line to Metsaküla. It follows the same braking curves as the player's ALS. At a
 * buffer stop it leaves the scene and comes back later, once the western approach is free.
 */
export class TrafficDriver {
  private pathValue: SegmentId[] = [];
  private activeValue = true;
  private respawnTimer = 0;
  // The trip: which way it goes and how long it stops.
  private viaLoop = true;
  private toBranch = true;
  private dwellSeconds = 0;
  private platformWaitSeconds = 0;
  private endWaitSeconds = 0;
  private haltServed = false;
  private haltWaitSeconds = 0;
  private respawnDelay = 0;

  constructor(
    readonly train: Train,
    private readonly network: RailNetwork,
    private readonly rng: Random,
    private readonly randomize: boolean,
  ) {}

  get path(): TrackPath {
    return this.pathValue;
  }
  get active(): boolean {
    return this.activeValue;
  }

  /** Does the train stand on any of these sections? */
  on(sections: readonly number[]): boolean {
    if (!this.activeValue) return false;
    const track = this.network.track;
    return sections.some((s) => covers(track, this.train, this.pathValue, track.sections[s]));
  }

  /** Takes the train off the line until it may come back (e.g. when the player skips ahead). */
  withdraw(): void {
    this.activeValue = false;
    this.respawnTimer = this.respawnDelay;
  }

  spawn(): void {
    const train = this.train;
    train.setDirection(Eastbound);
    train.setPositionMeters(layout.TrafficStartFrontMeters);
    train.stop();
    this.pathValue = [this.network.track.segmentNamed('pea')];
    this.platformWaitSeconds = 0;
    this.endWaitSeconds = 0;
    this.haltServed = false;
    this.haltWaitSeconds = 0;
    this.activeValue = true;
    if (this.randomize) {
      train.setElectric(this.rng.next() < TrafficElectricChance);
      this.viaLoop = this.rng.next() < 0.5;
      this.toBranch = this.rng.next() < 0.5;
      this.dwellSeconds = this.rng.uniform(TrafficDwellMinSeconds, TrafficDwellMaxSeconds);
      this.respawnDelay = this.rng.uniform(TrafficRespawnMinSeconds, TrafficRespawnMaxSeconds);
    } else {
      train.setElectric(false);
      this.viaLoop = true;
      this.toBranch = true;
      this.dwellSeconds = TrafficDwellSeconds;
      this.respawnDelay = TrafficRespawnDelaySeconds;
    }
    train.setPantographRaised(true);
  }

  /**
   * Asks the dispatcher for its routes: onto track 1 or 2 at the entry signal, and out after the
   * dwell at the platform. Requests are simply repeated until the interlocking accepts one.
   */
  requestRoutes(delta: number, dispatcher: Dispatcher): void {
    if (!this.activeValue) return;
    const train = this.train;
    const signal = nextSignalIndex(this.network, this.pathValue, train);
    if (!dispatcher.awaitsRoute(signal)) return;
    const ahead = this.network.track.signals[signal];
    if (ahead.type === SignalType.Entry) {
      dispatcher.requestFirst(signal, this.viaLoop ? [1, 0] : [0, 1]);
      return;
    }
    if (train.speedKmh < StandstillSpeedKmh && distanceAhead(train, ahead.positionMeters) < TrafficDwellDistanceMeters)
      this.platformWaitSeconds += delta;
    if (this.platformWaitSeconds >= this.dwellSeconds && dispatcher.requestFirst(signal, this.toBranch ? [1, 0] : [0, 1]))
      this.platformWaitSeconds = 0;
  }

  update(delta: number, surroundings: TrafficSurroundings): void {
    if (!this.activeValue) {
      this.respawnTimer -= delta;
      if (this.respawnTimer <= 0 && this.canRespawn()) this.spawn();
      return;
    }
    const network = this.network;
    const traffic = this.train;
    const speed = traffic.speedKmh;
    const stops = [...surroundings.stopPoints];
    if (!this.haltServed) stops.push({ x: layout.HaltFirstCarStopMeters, direction: Eastbound });
    const permitted = Math.min(
      brakingCurveSpeedKmh(
        traffic.frontPositionMeters,
        this.pathValue,
        network.turnouts,
        network.signalling,
        network.track,
        TrafficMaxSpeedKmh,
        traffic.direction,
      ),
      stopPointSpeedKmh(traffic, stops, TrafficMaxSpeedKmh),
      restrictionSpeedKmh(traffic, surroundings.restrictions, TrafficMaxSpeedKmh),
    );
    const drive: TrainControls = { tractionNotch: 0, brakeNotch: 0 };
    if (speed > permitted - TrafficBrakeMarginKmh || permitted < TrafficBrakeMarginKmh) drive.brakeNotch = ServiceBrakeNotch;
    else if (speed < permitted - TrafficTractionMarginKmh) drive.tractionNotch = MaxTractionNotch;
    // Its driver lowers the pantograph for a lit air gap and coasts through the neutral section.
    if (traffic.electric) {
      const front = traffic.frontPositionMeters;
      const lowerFrom = layout.AirGapStartMeters - layout.AirGapIndicatorBeforeMeters;
      const raiseAt = layout.AirGapEndMeters + layout.PantographUpAfterMeters;
      traffic.setPantographRaised(!(surroundings.airGapLit && front >= lowerFrom && front < raiseAt));
      const coastFrom = layout.NeutralSectionStartMeters - TrafficNeutralSectionCoastMeters;
      if (front >= coastFrom && traffic.rearPositionMeters <= layout.NeutralSectionEndMeters) drive.tractionNotch = 0;
    }

    const direction = traffic.direction;
    const oldFront = traffic.frontPositionMeters;
    const wanted = traffic.update(delta, drive);
    const front = limitToClosedEnd(network, this.pathValue, oldFront, wanted, direction);
    if (wanted - (front - oldFront) * direction > ChainageToleranceMeters) traffic.stop();
    traffic.setPositionMeters(front);
    advancePath(network, this.pathValue, front, traffic.rearPositionMeters, direction);

    // Standing at the halt: leave after half the station dwell.
    if (
      !this.haltServed &&
      traffic.speedKmh < StandstillSpeedKmh &&
      Math.abs(layout.HaltFirstCarStopMeters - front) < TrafficDwellDistanceMeters
    ) {
      this.haltWaitSeconds += delta;
      if (this.haltWaitSeconds >= this.dwellSeconds * 0.5) this.haltServed = true;
    }

    // Standing at a closed end (a buffer stop): leave the scene and come back later.
    const closedEnd = limitToClosedEnd(network, this.pathValue, front, TrafficEndLookaheadMeters, direction);
    if (traffic.speedKmh < StandstillSpeedKmh && (closedEnd - front) * direction < StopMarginMeters + TrafficEndToleranceMeters) {
      this.endWaitSeconds += delta;
      if (!this.randomize || this.endWaitSeconds >= this.dwellSeconds * 0.5) this.withdraw();
    }
  }

  /**
   * The train reappears on the western approach: only if that stretch and the western throat are
   * free and no route is set into them.
   */
  private canRespawn(): boolean {
    const { track, sectionOccupancy, interlocking } = this.network;
    const west: number[] = [];
    const sections = track.sections;
    for (let i = 0; i < sections.length; ++i)
      if (sections[i].name === 'pea' || sections[i].name === '1SP') {
        if (sectionOccupancy[i]) return false;
        west.push(i);
      }
    for (const active of interlocking.activeRoutes)
      if (interlocking.routeSections(active.route).some((s) => west.includes(s))) return false;
    return !track.signals.some(
      (signal, i) =>
        signal.type === SignalType.Entry &&
        signal.direction === Eastbound &&
        signal.positionMeters < layout.ExitSignalsMeters &&
        interlocking.activeRouteFrom(i) !== NoId,
    );
  }
}
