// Automatic level crossing, ported from LevelCrossing.hpp / .cpp.
import { Direction, Eastbound, Westbound } from './track';
import { StopPoint } from './train-protection';

/** Timing and distances of the automatic level crossing. */
export const CrossingTiming = {
  /**
   * A train this close (or nearer, heading towards the crossing) closes it: about 35 s of
   * warning at the line speed before the train arrives.
   */
  approachMeters: 1200,
  /** Trains within this distance of the road count as being on the crossing. */
  zoneHalfMeters: 6,
  /** Lights and bell before the barriers move. */
  warningSeconds: 7,
  lowerSeconds: 8,
  raiseSeconds: 8,
} as const;

export enum CrossingPhase {
  Open = 'open', // barriers up, lights dark
  Warning = 'warning', // road lights flashing and bell ringing, barriers still up
  Lowering = 'lowering',
  Closed = 'closed', // barriers down
  Raising = 'raising',
}

export interface CrossingTrain {
  front: number;
  rear: number;
  direction: Direction;
}

/**
 * Automatic level crossing (raudteeülesõidukoht) with flashing road lights, a bell and half
 * barriers, closed by approaching trains and opened once they have passed.
 *
 * Barrier signals (tõkkefoorid, juhend 4.1.6, 11.2) stand before the crossing in both
 * directions. They are normally dark (11.5) and show one red light when the obstacle detection
 * finds a vehicle on the closed crossing; each has a warning signal (11.3) further out that then
 * shows one yellow light ("prepared to stop, the barrier signal is closed").
 */
export class LevelCrossing {
  private phaseValue = CrossingPhase.Open;
  private phaseSeconds = 0;
  private barrier = 0;
  private obstacleSeconds = 0;
  private demandedValue = false;

  constructor(
    readonly x: number,
    private readonly barrierSignalDistance: number,
    private readonly warningSignalDistance: number,
  ) {}

  update(deltaSeconds: number, trains: readonly CrossingTrain[]): void {
    const T = CrossingTiming;
    // Wanted closed while a train is on the crossing or heading towards it within the approach.
    this.demandedValue = trains.some((train) => {
      const low = Math.min(train.front, train.rear);
      const high = Math.max(train.front, train.rear);
      if (low <= this.x + T.zoneHalfMeters && high >= this.x - T.zoneHalfMeters) return true;
      const ahead = (this.x - train.front) * train.direction;
      return ahead > 0 && ahead <= T.approachMeters;
    });

    this.phaseSeconds += deltaSeconds;
    switch (this.phaseValue) {
      case CrossingPhase.Open:
        if (this.demandedValue) {
          this.phaseValue = CrossingPhase.Warning;
          this.phaseSeconds = 0;
        }
        break;
      case CrossingPhase.Warning:
        if (this.phaseSeconds >= T.warningSeconds) this.phaseValue = CrossingPhase.Lowering;
        break;
      case CrossingPhase.Lowering:
        this.barrier = Math.min(1, this.barrier + deltaSeconds / T.lowerSeconds);
        if (this.barrier >= 1) this.phaseValue = CrossingPhase.Closed;
        break;
      case CrossingPhase.Closed:
        if (!this.demandedValue) this.phaseValue = CrossingPhase.Raising;
        break;
      case CrossingPhase.Raising:
        if (this.demandedValue) {
          this.phaseValue = CrossingPhase.Lowering; // another train: close again straight away
          break;
        }
        this.barrier = Math.max(0, this.barrier - deltaSeconds / T.raiseSeconds);
        if (this.barrier <= 0) this.phaseValue = CrossingPhase.Open;
        break;
    }

    if (this.obstacleSeconds > 0) this.obstacleSeconds = Math.max(0, this.obstacleSeconds - deltaSeconds);
  }

  /** A road vehicle stalls on the crossing for `seconds`. */
  blockFor(seconds: number): void {
    this.obstacleSeconds = Math.max(this.obstacleSeconds, seconds);
  }

  /** The vehicle on the crossing is gone (pushed off, or hit by a train). */
  clearObstacle(): void {
    this.obstacleSeconds = 0;
  }

  get phase(): CrossingPhase {
    return this.phaseValue;
  }

  /** 0 = barriers up, 1 = barriers down. */
  get barrierLowered(): number {
    return this.barrier;
  }

  /** Road lights flashing and the bell ringing. */
  get warningActive(): boolean {
    return this.phaseValue !== CrossingPhase.Open;
  }

  get obstacle(): boolean {
    return this.obstacleSeconds > 0;
  }

  /** A train is approaching or on the crossing. */
  get demanded(): boolean {
    return this.demandedValue;
  }

  /** Barrier signal for trains in `direction`. */
  barrierSignalX(direction: Direction): number {
    return this.x - direction * this.barrierSignalDistance;
  }

  /** The warning signal before the barrier signal for trains in `direction`. */
  warningSignalX(direction: Direction): number {
    return this.barrierSignalX(direction) - direction * this.warningSignalDistance;
  }

  /** The obstacle detection only works while the crossing is closing or closed. */
  get barrierSignalRed(): boolean {
    return this.obstacle && this.phaseValue !== CrossingPhase.Open && this.phaseValue !== CrossingPhase.Raising;
  }

  get warningSignalYellow(): boolean {
    return this.barrierSignalRed;
  }

  /** Red barrier signals as stop points for the train protection. */
  stopPoints(): StopPoint[] {
    if (!this.barrierSignalRed) return [];
    return [
      { x: this.barrierSignalX(Eastbound), direction: Eastbound },
      { x: this.barrierSignalX(Westbound), direction: Westbound },
    ];
  }
}
