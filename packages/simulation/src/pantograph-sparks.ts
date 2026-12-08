import {
  FrostFullSparkingKmh,
  FrostSparksPerSecond,
  LineSpeedKmh,
  SparkMinSpeedKmh,
  SparksPerSecondAtLineSpeed,
  TractionSparkFactor,
} from './constants';
import { inNeutralSection } from './driver-duties';
import { Random } from './random';
import { Train } from './train';

/**
 * Small sparks where the pantograph rides the wire: now and then at speed, more under traction,
 * many more on a frosty wire, and one as it touches the wire. Only where the wire is live. Has its
 * own random numbers, so sparks do not change the rest of a run.
 */
export class PantographSparks {
  private readonly rng: Random;
  private countValue = 0;
  private lastTime = -1e6;
  private wasOnWire = true;

  constructor(seed: number) {
    this.rng = new Random(Math.imul(seed, 7919) + 17);
  }

  /** Sparks so far (the view starts a flash for each new one). */
  get count(): number {
    return this.countValue;
  }

  secondsSince(timeSeconds: number): number {
    return timeSeconds - this.lastTime;
  }

  update(delta: number, timeSeconds: number, train: Train, frostyWire: boolean, underTraction: boolean): void {
    const live = train.electric && train.pantographOnWire && !inNeutralSection(train.pantographPositionMeters);
    if (live && !this.wasOnWire) this.strike(timeSeconds); // the head touching the wire
    this.wasOnWire = live;
    const speed = train.speedKmh;
    if (!live || speed < SparkMinSpeedKmh) return;
    const pace = speed / LineSpeedKmh;
    let rate = SparksPerSecondAtLineSpeed * pace * pace;
    if (frostyWire) rate += FrostSparksPerSecond * Math.min(1, speed / FrostFullSparkingKmh);
    if (underTraction) rate *= TractionSparkFactor;
    if (this.rng.next() < rate * delta) this.strike(timeSeconds);
  }

  private strike(timeSeconds: number): void {
    ++this.countValue;
    this.lastTime = timeSeconds;
  }
}
