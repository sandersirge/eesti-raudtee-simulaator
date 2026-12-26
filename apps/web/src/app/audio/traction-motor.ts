/**
 * The FLIRT's traction drive as heard in the cab: induction motors fed by IGBT inverters.
 *
 * What makes the sound, and so how it is built here (all tones follow the motors' electrical
 * frequency, which rises with the speed):
 * - the inverter's switching: while starting, a steady carrier whine with two side tones that
 *   spread apart as the train speeds up (carrier ± twice the motor frequency), fading out as the
 *   inverter changes over to switching in step with the motor;
 * - the motors' magnetic noise: a whine at a fixed multiple of the motor frequency, rising
 *   from a low hum when starting to well over a kilohertz at line speed, with a fainter upper
 *   tone;
 * - the gears: a quiet mesh whine (the pinion's teeth) that is there whenever the wheels turn.
 * The electrical parts are as loud as the drive works: under power, and under the electric
 * (regenerative) brake, when the motors work as generators; coasting, the drive is quiet.
 * Heard through the floor, the whole is a little muffled.
 */

/** Motor electrical frequency per km/h: wheel 0.86 m, gear ratio 5.9, two pole pairs. */
export const MotorHzPerKmh = (1 / 3.6 / (Math.PI * 0.86)) * 5.9 * 2;
/** The slip: the stator runs a little ahead of the rotor under power, behind when braking. */
const SlipHz = 1.8;
/** The inverter's carrier while it switches on its own clock (at low speed). */
const CarrierHz = 1250;
/** Up to here the carrier whine is heard; it fades out over the next few km/h. */
const CarrierFadeFromKmh = 32;
const CarrierFadeOverKmh = 10;
/** The motors' magnetic whine and its upper tone, as multiples of the motor frequency. */
const MagneticOrder = 6;
const MagneticUpperOrder = 12;
/** Gear mesh: the pinion's 17 teeth per motor turn (a turn is two electrical cycles). */
const GearOrder = 17 / 2;
/** How the motor's tones are set to move: quick, but without jumps. */
const GlideSeconds = 0.04;
/** How fast the drive's sound swells and dies when the power is taken up or off. */
const SwellSeconds = 0.12;
/** Cab muffling. */
const MuffleHz = 1900;
/** Loudness of each part at full effort (gain). */
const CarrierLevel = 0.05;
const SideToneLevel = 0.06;
const MagneticLevel = 0.11;
const MagneticUpperLevel = 0.035;
const GearLevel = 0.025;
/** The electric brake works down to about this speed; below it the friction brakes take over. */
const ElectricBrakeDownToKmh = 6;

interface Tone {
  oscillator: OscillatorNode;
  gain: GainNode;
}

export class TractionMotorSound {
  private readonly bus: GainNode;
  private readonly carrier: Tone;
  private readonly sideLow: Tone;
  private readonly sideHigh: Tone;
  private readonly magnetic: Tone;
  private readonly magneticUpper: Tone;
  private readonly gear: Tone;

  constructor(
    private readonly context: AudioContext,
    destination: AudioNode,
  ) {
    const muffle = context.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = MuffleHz;
    muffle.Q.value = 0.6;
    muffle.connect(destination);
    this.bus = context.createGain();
    this.bus.connect(muffle);
    // A slightly rough wave (a few odd harmonics) for the magnetic whine, pure tones elsewhere.
    const rough = context.createPeriodicWave(new Float32Array([0, 0, 0, 0, 0, 0]), new Float32Array([0, 1, 0, 0.18, 0, 0.07]));
    const tone = (wave?: PeriodicWave): Tone => {
      const oscillator = context.createOscillator();
      if (wave) oscillator.setPeriodicWave(wave);
      const gain = context.createGain();
      gain.gain.value = 0;
      oscillator.connect(gain).connect(this.bus);
      oscillator.start();
      return { oscillator, gain };
    };
    this.carrier = tone();
    this.sideLow = tone();
    this.sideHigh = tone();
    this.magnetic = tone(rough);
    this.magneticUpper = tone();
    this.gear = tone();
    this.carrier.oscillator.frequency.value = CarrierHz;
  }

  /**
   * Follows the train: `speedKmh`, and `effort` from -1 (full electric brake) through 0
   * (coasting) to 1 (full power); `volume` 0..100.
   */
  update(speedKmh: number, effort: number, volume: number): void {
    const now = this.context.currentTime;
    const set = (param: AudioParam, value: number, seconds = GlideSeconds) => param.setTargetAtTime(value, now, seconds);
    const braking = effort < 0 && speedKmh < ElectricBrakeDownToKmh ? 0 : effort;
    const work = Math.abs(braking);
    const motorHz = Math.max(speedKmh * MotorHzPerKmh + Math.sign(braking) * SlipHz * work, 0.5);
    const carrierShare = 1 - Math.min(Math.max((speedKmh - CarrierFadeFromKmh) / CarrierFadeOverKmh, 0), 1);
    // The drive is loudest at low speed under full torque, a little softer as it gets going.
    const drive = work * (0.75 + 0.25 * Math.min(speedKmh / 40, 1));
    const level = (volume / 100) * (work > 0 ? 1 : 0);

    set(this.sideLow.oscillator.frequency, Math.max(CarrierHz - 2 * motorHz, 20));
    set(this.sideHigh.oscillator.frequency, CarrierHz + 2 * motorHz);
    set(this.magnetic.oscillator.frequency, MagneticOrder * motorHz);
    set(this.magneticUpper.oscillator.frequency, MagneticUpperOrder * motorHz);
    set(this.gear.oscillator.frequency, GearOrder * Math.max(speedKmh * MotorHzPerKmh, 0.5));

    set(this.carrier.gain.gain, level * drive * carrierShare * CarrierLevel, SwellSeconds);
    set(this.sideLow.gain.gain, level * drive * carrierShare * SideToneLevel, SwellSeconds);
    set(this.sideHigh.gain.gain, level * drive * carrierShare * SideToneLevel, SwellSeconds);
    // The magnetic whine is a low hum at first, coming up as its pitch does.
    const magneticRise = Math.min(speedKmh / 15, 1);
    set(this.magnetic.gain.gain, level * drive * (0.35 + 0.65 * magneticRise) * MagneticLevel, SwellSeconds);
    set(this.magneticUpper.gain.gain, level * drive * magneticRise * MagneticUpperLevel, SwellSeconds);
    // The gears whine whenever the wheels turn, more under load.
    const turning = Math.min(speedKmh / 20, 1);
    set(this.gear.gain.gain, (volume / 100) * turning * (0.5 + 0.5 * work) * GearLevel, SwellSeconds);
  }

  /** Silences the drive at once (a new run). */
  silence(): void {
    const now = this.context.currentTime;
    for (const t of [this.carrier, this.sideLow, this.sideHigh, this.magnetic, this.magneticUpper, this.gear]) {
      t.gain.gain.cancelScheduledValues(now);
      t.gain.gain.setValueAtTime(0, now);
    }
  }
}
