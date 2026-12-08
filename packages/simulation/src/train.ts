import {
  BrakeRatesMetersPerSecondSquared,
  CoastingDecelerationMetersPerSecondSquared,
  EmergencyBrakeNotch,
  KmhPerMeterPerSecond,
  MaxTractionNotch,
  MaximumAccelerationMetersPerSecondSquared,
  PantographLowerSeconds,
  PantographRaiseSeconds,
} from './constants';
import { Direction, Eastbound, Westbound } from './track';
import { NoControls, TrainControls } from './train-controls';

const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), high);

/** A train on the line: its position (by the front), speed and pantograph. */
export class Train {
  private speedKmhValue = 0;
  private electricValue = true;
  private pantographRaisedValue = true;
  private pantographHeightValue = 1;

  constructor(
    readonly name: string,
    private frontPosition: number,
    readonly lengthMeters: number,
    private readonly maxSpeedKmh: number,
    private directionValue: Direction = Eastbound,
  ) {}

  /** Updates speed and returns the distance travelled during this step in metres. */
  update(deltaSeconds: number, controls: TrainControls = NoControls): number {
    const delta = Math.max(deltaSeconds, 0);
    this.pantographHeightValue = this.pantographRaisedValue
      ? Math.min(1, this.pantographHeightValue + delta / PantographRaiseSeconds)
      : Math.max(0, this.pantographHeightValue - delta / PantographLowerSeconds);
    const traction =
      this.electricValue && !this.pantographOnWire ? 0 : clamp(Math.trunc(controls.tractionNotch), 0, MaxTractionNotch);
    const brake = clamp(Math.trunc(controls.brakeNotch), 0, EmergencyBrakeNotch);
    let speed = this.speedKmhValue / KmhPerMeterPerSecond;

    if (brake > 0) {
      speed = Math.max(0, speed - BrakeRatesMetersPerSecondSquared[brake] * delta);
    } else if (traction > 0) {
      speed = Math.min(
        this.maxSpeedKmh / KmhPerMeterPerSecond,
        speed + MaximumAccelerationMetersPerSecondSquared * (traction / MaxTractionNotch) * delta,
      );
    } else {
      speed = Math.max(0, speed - CoastingDecelerationMetersPerSecondSquared * delta);
    }

    this.speedKmhValue = speed * KmhPerMeterPerSecond;
    return speed * delta;
  }

  setPositionMeters(position: number): void {
    this.frontPosition = position;
  }

  stop(): void {
    this.speedKmhValue = 0;
  }

  /** Driving from the other cab: the rear becomes the front. Only at a standstill. */
  changeCab(): boolean {
    if (this.speedKmhValue > 0) return false;
    this.frontPosition = this.rearPositionMeters;
    this.directionValue = this.directionValue === Eastbound ? Westbound : Eastbound;
    return true;
  }

  setDirection(direction: Direction): void {
    this.directionValue = direction;
  }

  /** Electric multiple unit (pantograph) or diesel. */
  get electric(): boolean {
    return this.electricValue;
  }
  setElectric(electric: boolean): void {
    this.electricValue = electric;
  }

  /**
   * The pantograph (on the middle car): raised it presses against the contact wire, which takes
   * some seconds either way. An electric train has traction only with it on the wire.
   */
  setPantographRaised(raised: boolean): void {
    this.pantographRaisedValue = raised;
  }
  get pantographRaised(): boolean {
    return this.pantographRaisedValue;
  }
  /** 0 = down on the roof, 1 = on the wire. */
  get pantographHeight(): number {
    return this.pantographHeightValue;
  }
  get pantographOnWire(): boolean {
    return this.pantographHeightValue >= 1;
  }
  get pantographPositionMeters(): number {
    return this.frontPosition - this.directionValue * this.lengthMeters * 0.5;
  }

  get frontPositionMeters(): number {
    return this.frontPosition;
  }
  get rearPositionMeters(): number {
    return this.frontPosition - this.directionValue * this.lengthMeters;
  }
  get direction(): Direction {
    return this.directionValue;
  }
  /** Front position after moving `distance` metres ahead. */
  positionAhead(distance: number): number {
    return this.frontPosition + this.directionValue * distance;
  }
  get speedKmh(): number {
    return this.speedKmhValue;
  }
}
