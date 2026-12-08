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

/** Anti-slip and wheel slide protection keep the wheels at this share of the grip. */
const SlideProtectionShare = 0.85;
/** The magnetic track brakes, applied with the emergency brake. */
const TrackBrakeMetersPerSecondSquared = 0.6;
/**
 * Sand blown in front of the leading wheels gives grip back on poor rail (wet, leaves, ice), up
 * to about what fair rail gives; the sandboxes hold this many seconds of sanding. The emergency
 * brake sands by itself.
 */
const SandGainMetersPerSecondSquared = 0.8;
const SandedGripCap = 2.2;
export const SandCapacitySeconds = 120;

const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), high);

/** A train on the line: its position (by the front), speed and pantograph. */
export class Train {
  private speedKmhValue = 0;
  private electricValue = true;
  private pantographRaisedValue = true;
  private pantographHeightValue = 1;
  /** The most the wheels can pass to the rail (m/s^2); beyond it they slip or slide. */
  private adhesionLimitValue = Infinity;
  private wheelSlipValue = false;
  private sandRequested = false;
  private sandingValue = false;
  private sandLeftSeconds = SandCapacitySeconds;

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
    const traction = this.electricValue && !this.pantographOnWire ? 0 : clamp(Math.trunc(controls.tractionNotch), 0, MaxTractionNotch);
    const brake = clamp(Math.trunc(controls.brakeNotch), 0, EmergencyBrakeNotch);
    let speed = this.speedKmhValue / KmhPerMeterPerSecond;
    this.sandingValue =
      (this.sandRequested || brake === EmergencyBrakeNotch) && this.sandLeftSeconds > 0 && (speed > 0 || traction > 0);
    if (this.sandingValue) this.sandLeftSeconds = Math.max(0, this.sandLeftSeconds - delta);
    const grip = this.adhesionLimitValue;
    const limit = this.sandingValue ? Math.max(grip, Math.min(grip + SandGainMetersPerSecondSquared, SandedGripCap)) : grip;
    this.wheelSlipValue = false;
    if (brake > 0) {
      // Past the grip the wheels slide; the wheel slide protection keeps them turning, at a little
      // below the limit. The emergency brake adds the magnetic track brakes, which need no grip.
      let rate = BrakeRatesMetersPerSecondSquared[brake];
      if (rate > limit) {
        this.wheelSlipValue = speed > 0;
        rate = limit * SlideProtectionShare;
        if (brake === EmergencyBrakeNotch)
          rate = Math.min(BrakeRatesMetersPerSecondSquared[brake], rate + TrackBrakeMetersPerSecondSquared);
      }
      speed = Math.max(0, speed - rate * delta);
    } else if (traction > 0) {
      // Past the grip the wheels spin; the anti-slip control takes the power back.
      let acceleration = MaximumAccelerationMetersPerSecondSquared * (traction / MaxTractionNotch);
      if (acceleration > limit) {
        this.wheelSlipValue = true;
        acceleration = limit * SlideProtectionShare;
      }
      speed = Math.min(this.maxSpeedKmh / KmhPerMeterPerSecond, speed + acceleration * delta);
    } else {
      speed = Math.max(0, speed - CoastingDecelerationMetersPerSecondSquared * delta);
    }

    this.speedKmhValue = speed * KmhPerMeterPerSecond;
    return speed * delta;
  }

  /** The grip of the rail under the train (m/s^2 the wheels can pass); Infinity: no limit. */
  setAdhesionLimit(limit: number): void {
    this.adhesionLimitValue = limit;
  }
  /** The driver holds the sanding button. */
  setSanding(on: boolean): void {
    this.sandRequested = on;
  }
  /** Sand went onto the rail this step (by the button or with the emergency brake). */
  get sanding(): boolean {
    return this.sandingValue;
  }
  /** How full the sandboxes are (0-1). */
  get sandLeft(): number {
    return this.sandLeftSeconds / SandCapacitySeconds;
  }
  /** The wheels slipped (under power) or slid (braking) this step. */
  get wheelSlip(): boolean {
    return this.wheelSlipValue;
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
