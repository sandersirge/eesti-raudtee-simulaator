import { Injectable, signal } from '@angular/core';
import {
  EmergencyBrakeNotch,
  layout,
  LineSpeedKmh,
  MaxStepSeconds,
  MaxTractionNotch,
  NoId,
  SegmentId,
  Track,
  Train,
  TrainLengthMeters,
  TurnoutPositions,
} from '@raudtee/simulation';

/** A snapshot of the run for the view and the panels. */
export interface RunState {
  frontMeters: number;
  speedKmh: number;
  pantographHeight: number;
  timeSeconds: number;
}

/**
 * Runs the simulation for the app: owns the line and the player's train with the driver's
 * levers, steps the train along its path each frame and publishes the state as signals.
 * (Signalling, the interlocking and the rest of the C++ RailwaySimulation follow in later parts;
 * until then the turnouts stay in their normal position.)
 */
@Injectable({ providedIn: 'root' })
export class SimulationService {
  readonly track = new Track();
  readonly tractionNotch = signal(0);
  readonly brakeNotch = signal(0);
  readonly state = signal<RunState>({
    frontMeters: layout.PlayerStartFrontMeters,
    speedKmh: 0,
    pantographHeight: 1,
    timeSeconds: 0,
  });

  readonly turnouts: TurnoutPositions = this.track.turnouts.map(() => false);
  private train = this.newTrain();
  /** Segments the player's train covers, in travel order; the last one holds the front. */
  private pathValue: SegmentId[] = [];
  private timeSeconds = 0;

  constructor() {
    this.newRun();
  }

  get player(): Train {
    return this.train;
  }

  get path(): readonly SegmentId[] {
    return this.pathValue;
  }

  newRun(): void {
    this.train = this.newTrain();
    this.pathValue = [this.track.segmentNamed('pea'), this.track.segmentNamed('1')];
    this.timeSeconds = 0;
    this.tractionNotch.set(0);
    this.brakeNotch.set(0);
    this.publish();
  }

  /** Debug aid: puts the train with its front at x on the main line (turnouts normal). */
  placeAt(x: number): void {
    const length = this.train.lengthMeters;
    const front = Math.min(Math.max(x, length), this.track.lengthMeters - 1);
    this.pathValue = [];
    this.track.walk(this.track.segmentNamed('pea'), 0, this.turnouts, (piece) => {
      if (piece.highX >= front - length) this.pathValue.push(piece.segment);
      return piece.highX < front;
    });
    this.train.setPositionMeters(front);
    this.train.stop();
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
  }

  /** Advances the run by one frame (long frames run in slow motion, as in the C++ simulator). */
  step(deltaSeconds: number): void {
    const delta = Math.min(Math.max(deltaSeconds, 0), MaxStepSeconds);
    this.timeSeconds += delta;
    const moved = this.train.update(delta, { tractionNotch: this.tractionNotch(), brakeNotch: this.brakeNotch() });
    const direction = this.train.direction;
    const front = this.train.frontPositionMeters;
    const head = this.pathValue[this.pathValue.length - 1];

    // Walk ahead along the turnouts: at a buffer stop (or a turnout set against the train) the
    // train stops there. A proper buffer stop impact comes with the rest of the simulation.
    let reached = front;
    const end = this.track.walk(
      head,
      front,
      this.turnouts,
      (piece) => {
        if (piece.segment !== this.pathValue[this.pathValue.length - 1]) this.pathValue.push(piece.segment);
        reached = piece.toX;
        return true;
      },
      moved,
      direction,
    );
    if ((end.closed || end.trailingAgainst) && Math.abs(reached - front) < moved) this.train.stop();
    this.train.setPositionMeters(reached);
    this.trimPath();
    this.publish();
  }

  private newTrain(): Train {
    return new Train('FLIRT', layout.PlayerStartFrontMeters, TrainLengthMeters, LineSpeedKmh);
  }

  /** Drops segments the whole train has left behind. */
  private trimPath(): void {
    const rear = this.train.rearPositionMeters;
    while (this.pathValue.length > 1) {
      const first = this.track.segments[this.pathValue[0]];
      const behind = this.train.direction > 0 ? first.endX < rear : first.startX > rear;
      if (!behind) break;
      this.pathValue.shift();
    }
    if (this.pathValue.length === 0) this.pathValue.push(NoId);
  }

  private publish(): void {
    this.state.set({
      frontMeters: this.train.frontPositionMeters,
      speedKmh: this.train.speedKmh,
      pantographHeight: this.train.pantographHeight,
      timeSeconds: this.timeSeconds,
    });
  }
}
