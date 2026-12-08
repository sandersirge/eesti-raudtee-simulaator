import { Injectable, signal } from '@angular/core';
import {
  EmergencyBrakeNotch,
  LineSpeedKmh,
  MaxStepSeconds,
  MaxTractionNotch,
  Train,
  TrainLengthMeters,
} from '@raudtee/simulation';

/** Where the player's train starts (front, metres) and where the demo line ends. */
const PlayerStartFrontMeters = 780;
const LineEndMeters = 10400;

/** A snapshot of the run for the view and the panels. */
export interface RunState {
  frontMeters: number;
  speedKmh: number;
  pantographHeight: number;
  timeSeconds: number;
}

/**
 * Runs the simulation for the app: owns the player's train and the driver's levers, steps the
 * train each frame and publishes the state as signals for the panels.
 */
@Injectable({ providedIn: 'root' })
export class SimulationService {
  readonly tractionNotch = signal(0);
  readonly brakeNotch = signal(0);
  readonly state = signal<RunState>({ frontMeters: PlayerStartFrontMeters, speedKmh: 0, pantographHeight: 1, timeSeconds: 0 });

  private train = new Train('FLIRT', PlayerStartFrontMeters, TrainLengthMeters, LineSpeedKmh);
  private timeSeconds = 0;

  get player(): Train {
    return this.train;
  }

  newRun(): void {
    this.train = new Train('FLIRT', PlayerStartFrontMeters, TrainLengthMeters, LineSpeedKmh);
    this.timeSeconds = 0;
    this.tractionNotch.set(0);
    this.brakeNotch.set(0);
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
    let front = this.train.positionAhead(moved);
    // The line ends at buffer stops: no driving off either end (for now without an impact).
    if (front > LineEndMeters || front - this.train.direction * this.train.lengthMeters < 0) {
      front = Math.min(Math.max(front, this.train.lengthMeters), LineEndMeters);
      this.train.stop();
    }
    this.train.setPositionMeters(front);
    this.publish();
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
