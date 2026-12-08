import { CabAspect, DoorState, RailwaySimulation } from '@raudtee/simulation';

// Sound settings (C++ app/SoundSettings.hpp). Volumes are SFML volumes (0-100), frequencies in
// hertz.
const SampleRate = 44100;
const TwoPi = Math.PI * 2;
/** Short fades at buffer ends against clicks. */
const EdgeFadeSeconds = 0.005;

// Two-tone horn, one button per tone as in an Estonian cab, tuned to a recording of a 2237 cab
// horn: the high tone (H) nearly pure at 693 Hz, the low tone (J) a buzzy 373 Hz, louder.
const HornHighHz = 693;
const HornHighOvertones = [1, 0.03, 0, 0.02];
const HornLowHz = 373;
const HornLowOvertones = [1, 0.4, 0.1, 0.045, 0.025, 0.05, 0.025, 0, 0.05];
const HornHighVolume = 30;
const HornLowVolume = 100;
// Like an air horn: the valve opens a moment after the button is pressed, the tone swells
// quickly and dies away more slowly when the button is let go.
const HornValveDelaySeconds = 0.12;
const HornAttackSeconds = 0.08;
const HornReleaseSeconds = 0.35;
const ClickSeconds = 0.035;
const ClickHz = 2400;
const ClickDecayPerSecond = 160;
const ClickVolume = 45;
// The level crossing bell: about two strokes a second while the crossing warns, louder nearer.
const BellStrokeSeconds = 0.5;
const BellHz = 1180;
const BellDecayPerSecond = 9;
const BellVolume = 70;
const BellRangeMeters = 600;
const BellHalfVolumeMeters = 60;
// The vigilance alarm: an interrupted tone while it waits for the button.
const AlarmHz = 1700;
const AlarmPeriodSeconds = 0.5;
const AlarmVolume = 55;
// A short two-note alert when the cab signal becomes more restrictive.
const AlertFirstHz = 1320;
const AlertSecondHz = 990;
const AlertNoteSeconds = 0.14;
const AlertVolume = 50;
// Air rushing out of the brake pipe when the emergency brake is applied.
const HissSeconds = 2.2;
const HissVolume = 60;
// An arc at the pantograph: a hard crack, then crackling with a 100 Hz buzz, dying away.
const ArcSeconds = 1.1;
const ArcBuzzHz = 100;
const ArcDecayPerSecond = 3.2;
const ArcPopsPerSecond = 70;
const ArcVolume = 85;
// A pantograph spark: a sharp snap, each a little different.
const SparkSeconds = 0.09;
const SparkVolume = 45;
const SparkPitchSpread = 0.25;
// The pantograph moving: air into or out of its cylinder, then a clunk at either end.
const PantographAirSeconds = 1.4;
const PantographAirVolume = 38;
const PantographLowerAirPitch = 1.35;
const ClunkSeconds = 0.25;
const ClunkHz = 85;
const ClunkVolume = 70;
// Traction motors: a whine whose pitch follows the speed, louder with more traction.
const MotorHz = 110;
const MotorPitchAtStandstill = 0.5;
const MotorPitchPerKmh = 0.022;
const MotorIdleVolume = 4;
const MotorVolumePerNotch = 9;
// Wheels on the (continuously welded) rails: a rumble rising with the speed.
const RumbleVolumeAtLineSpeed = 45;
const RumbleLineSpeedKmh = 120;
const RumblePitchAtStandstill = 0.6;
const RumblePitchPerKmh = 0.006;

/** Recordings in public/sounds that replace generated sounds (see public/sounds/README.md). */
const Recordings = ['crossing_bell'] as const;

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** 0 at both ends of [0, length], 1 in between, ramping over `fade` seconds. */
const edges = (t: number, length: number, fade = EdgeFadeSeconds) => clamp(Math.min(t, length - t) / fade, 0, 1);

/** A steady tone from its harmonics' amplitudes, scaled to peak at about `peak`. */
function harmonics(t: number, hz: number, amplitudes: readonly number[], peak: number): number {
  let value = 0;
  let total = 0;
  amplitudes.forEach((a, n) => {
    value += a * Math.sin(TwoPi * hz * (n + 1) * t);
    total += a;
  });
  return (peak * value) / total;
}

/** The C++ linear congruential noise: -1..1 from a 32-bit seed. */
function noiseSource(seed: number): { next(): number; unit(): number } {
  let state = seed >>> 0;
  const step = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 8) / (1 << 24);
  };
  return { next: () => step() * 2 - 1, unit: step };
}

/** A mono buffer of `seconds` from wave(t) in -1..1. */
function synthesise(context: BaseAudioContext, seconds: number, wave: (t: number) => number): AudioBuffer {
  const count = Math.floor(seconds * SampleRate);
  const buffer = context.createBuffer(1, count, SampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < count; ++i) data[i] = clamp(wave(i / SampleRate), -1, 1) * (32000 / 32768);
  return buffer;
}

/** The sounds as generated in code (C++ SoundEffects constructor). */
function generateBuffers(context: BaseAudioContext) {
  const hiss = noiseSource(12345);
  let hissFiltered = 0;
  const rumble = noiseSource(777);
  let rumbleLow = 0;
  const click = noiseSource(4242);
  const arc = noiseSource(9001);
  let pop = 0;
  const spark = noiseSource(31337);
  const air = noiseSource(2024);
  let airLow = 0;
  let airLower = 0;
  const clunk = noiseSource(555);
  const sand = noiseSource(8080);
  let sandLow = 0;
  return {
    // Horn tones: one second each, whole cycles, so they loop cleanly.
    horn: synthesise(context, 1, (t) => harmonics(t, HornHighHz, HornHighOvertones, 0.9)),
    hornLow: synthesise(context, 1, (t) => harmonics(t, HornLowHz, HornLowOvertones, 0.9)),
    // A bell stroke: a struck tone with its inharmonic overtones, dying away.
    bell: synthesise(context, BellStrokeSeconds, (t) => {
      const tone = Math.sin(TwoPi * BellHz * t) + 0.5 * Math.sin(TwoPi * BellHz * 2.76 * t) + 0.25 * Math.sin(TwoPi * BellHz * 5.4 * t);
      return 0.6 * Math.exp(-BellDecayPerSecond * t) * tone * edges(t, BellStrokeSeconds, 0.002);
    }),
    // The alarm: a tone for the first half of each period.
    alarm: synthesise(context, AlarmPeriodSeconds, (t) => {
      const half = AlarmPeriodSeconds / 2;
      return t >= half ? 0 : 0.7 * Math.sin(TwoPi * AlarmHz * t) * edges(t, half);
    }),
    // The alert: two short notes, high then low.
    alert: synthesise(context, 2 * AlertNoteSeconds, (t) => {
      const first = t < AlertNoteSeconds;
      const local = first ? t : t - AlertNoteSeconds;
      return 0.7 * Math.sin(TwoPi * (first ? AlertFirstHz : AlertSecondHz) * t) * edges(local, AlertNoteSeconds, 0.01);
    }),
    // The hiss: low-passed noise, loud at first and fading.
    hiss: synthesise(context, HissSeconds, (t) => {
      hissFiltered += 0.35 * (hiss.next() - hissFiltered);
      const envelope = Math.min(t / 0.05, 1) * Math.exp(-1.4 * t);
      return 1.6 * hissFiltered * envelope * edges(t, HissSeconds, 0.05);
    }),
    // The motor: a buzzing tone with a ripple, one second so it loops cleanly.
    motor: synthesise(context, 1, (t) => {
      const f = MotorHz;
      return 0.35 * (Math.sin(TwoPi * f * t) + 0.6 * Math.sin(TwoPi * 2 * f * t) + 0.3 * Math.sin(TwoPi * 6 * f * t)) * (0.8 + 0.2 * Math.sin(TwoPi * 6 * t));
    }),
    // The rumble: low-passed noise, two seconds, faded at the loop point.
    rumble: synthesise(context, 2, (t) => {
      rumbleLow += 0.06 * (rumble.next() - rumbleLow);
      return 3 * rumbleLow * edges(t, 2, 0.02);
    }),
    // The horn button: a short mechanical click, on press and on release.
    click: synthesise(context, ClickSeconds, (t) => Math.exp(-ClickDecayPerSecond * t) * (0.5 * click.next() + 0.6 * Math.sin(TwoPi * ClickHz * t))),
    // The arc: a loud crack, then random pops over a mains buzz, the whole dying away.
    arc: synthesise(context, ArcSeconds, (t) => {
      const decay = Math.exp(-ArcDecayPerSecond * t);
      if (arc.unit() < (ArcPopsPerSecond * decay) / SampleRate) pop = 0.6 + 0.4 * arc.unit();
      pop *= 0.9965;
      const crack = Math.exp(-60 * t);
      const buzz = Math.sin(TwoPi * ArcBuzzHz * t) + 0.5 * Math.sin(TwoPi * 3 * ArcBuzzHz * t);
      return (arc.next() * (pop + crack) + 0.25 * decay * buzz) * edges(t, ArcSeconds, 0.002);
    }),
    // The spark: a sharp snap of noise with a bright crack in it.
    spark: synthesise(
      context,
      SparkSeconds,
      (t) => (0.9 * spark.next() * Math.exp(-55 * t) + 0.4 * Math.sin(TwoPi * 3100 * t) * Math.exp(-90 * t)) * edges(t, SparkSeconds, 0.001),
    ),
    // Pantograph air: band-limited noise swelling and dying away.
    pantographAir: synthesise(context, PantographAirSeconds, (t) => {
      const n = air.next();
      airLow += 0.5 * (n - airLow);
      airLower += 0.08 * (n - airLower);
      const envelope = Math.min(t / 0.08, 1) * Math.exp(-2.2 * t);
      return 1.8 * (airLow - airLower) * envelope * edges(t, PantographAirSeconds, 0.05);
    }),
    // Sanding: the air blowing sand under the wheels, a soft high hiss (one second, looped).
    sand: synthesise(context, 1, (t) => {
      const n = sand.next();
      sandLow += 0.3 * (n - sandLow);
      return 0.8 * (n - sandLow) * (0.85 + 0.15 * Math.sin(TwoPi * 3 * t)) * edges(t, 1, 0.02);
    }),
    // The clunk: a dull knock, a low tone and a short click.
    clunk: synthesise(
      context,
      ClunkSeconds,
      (t) => (0.8 * Math.sin(TwoPi * ClunkHz * t) * Math.exp(-18 * t) + 0.5 * clunk.next() * Math.exp(-120 * t)) * edges(t, ClunkSeconds, 0.002),
    ),
  };
}

type Buffers = ReturnType<typeof generateBuffers>;
type BufferName = keyof Buffers;

/** A looping sound that can be started, stopped, turned up and down and re-pitched. */
class LoopingSound {
  private source: AudioBufferSourceNode | null = null;
  private readonly gain: GainNode;

  constructor(
    private readonly context: AudioContext,
    private readonly buffer: () => AudioBuffer,
  ) {
    this.gain = context.createGain();
    this.gain.connect(context.destination);
  }

  set(on: boolean, volume: number, pitch = 1): void {
    this.gain.gain.value = volume / 100;
    if (on && !this.source) {
      this.source = this.context.createBufferSource();
      this.source.buffer = this.buffer();
      this.source.loop = true;
      this.source.connect(this.gain);
      this.source.start();
    } else if (!on && this.source) {
      this.stop();
    }
    if (this.source) this.source.playbackRate.value = pitch;
  }

  stop(): void {
    this.source?.stop();
    this.source?.disconnect();
    this.source = null;
  }
}

/** The doors' sounds: the air of the plug doors, the closing warning and the lock. */
const DoorAirVolume = 45;
const DoorAirPitch = 1.5;
const DoorWarningVolume = 40;
const DoorWarningPitch = 1.35;
const DoorLockVolume = 35;
const DoorLockPitch = 1.6;
/** The sanders blowing. */
const SandVolume = 18;

/**
 * Cab and lineside sounds (after the C++ SoundEffects): the two-tone horn and its button, the
 * level crossing bell, the vigilance alarm, the cab signal alert, the emergency brake hiss, the
 * arc, sparks and movement of the pantograph, and the running train. The sounds are generated
 * in code; recordings in public/sounds replace some when present. Browsers start sound only
 * after the user has pressed a key or clicked, so `unlock` is called from those events.
 */
export class SoundEffects {
  private context: AudioContext | null = null;
  private buffers: Buffers | null = null;
  private loops: Record<'horn' | 'hornLow' | 'bell' | 'alarm' | 'motor' | 'rumble' | 'sand', LoopingSound> | null = null;
  private oneShots: Partial<Record<BufferName, AudioBufferSourceNode>> = {};

  private hornLevel = 0;
  private lowHornLevel = 0;
  private highHeldSeconds = 0;
  private lowHeldSeconds = 0;
  private lastCabAspect = CabAspect.White;
  private lastEmergency = false;
  private lastArcAge = Infinity;
  private lastSparkCount = 0;
  private lastPantographRaised = true;
  private lastPantographHeight = 1;
  private sparkVariation = 0;
  private lastHighHorn = false;
  private lastLowHorn = false;
  private lastDoors = DoorState.Closed;

  /** Starts the sound on the first key press or click (browsers allow no sound before one). */
  unlock(): void {
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume();
      return;
    }
    const context = new AudioContext({ sampleRate: SampleRate });
    this.context = context;
    const buffers = generateBuffers(context);
    this.buffers = buffers;
    this.loops = {
      horn: new LoopingSound(context, () => buffers.horn),
      hornLow: new LoopingSound(context, () => buffers.hornLow),
      bell: new LoopingSound(context, () => buffers.bell),
      alarm: new LoopingSound(context, () => buffers.alarm),
      motor: new LoopingSound(context, () => buffers.motor),
      rumble: new LoopingSound(context, () => buffers.rumble),
      sand: new LoopingSound(context, () => buffers.sand),
    };
    for (const name of Recordings) void this.loadRecording(name);
  }

  /** A new run: forget the previous run's state so nothing fires on the first frame. */
  newRun(run: RailwaySimulation): void {
    this.remember(run);
    this.loops?.bell.stop();
    this.loops?.alarm.stop();
    for (const source of Object.values(this.oneShots)) source?.stop();
    this.oneShots = {};
  }

  /** Once per frame, with the horn buttons the driver holds (high and low tone). */
  update(run: RailwaySimulation, highHorn: boolean, lowHorn: boolean, deltaSeconds: number): void {
    const loops = this.loops;
    if (!loops) {
      this.remember(run);
      return;
    }
    // Horn button clicks, then the horn tones, faded in and out.
    if (highHorn !== this.lastHighHorn || lowHorn !== this.lastLowHorn) this.play('click', ClickVolume);
    this.lastHighHorn = highHorn;
    this.lastLowHorn = lowHorn;
    // Each tone sounds once its button has been held for the valve delay.
    const envelope = (held: boolean, heldSeconds: number, level: number): [number, number] => {
      const seconds = held ? heldSeconds + deltaSeconds : 0;
      const next = seconds >= HornValveDelaySeconds ? Math.min(1, level + deltaSeconds / HornAttackSeconds) : Math.max(0, level - deltaSeconds / HornReleaseSeconds);
      return [seconds, next];
    };
    [this.highHeldSeconds, this.hornLevel] = envelope(highHorn, this.highHeldSeconds, this.hornLevel);
    [this.lowHeldSeconds, this.lowHornLevel] = envelope(lowHorn, this.lowHeldSeconds, this.lowHornLevel);
    loops.horn.set(this.hornLevel > 0, HornHighVolume * this.hornLevel);
    loops.hornLow.set(this.lowHornLevel > 0, HornLowVolume * this.lowHornLevel);

    // The crossing bell while the crossing warns, by distance from the cab.
    const train = run.playerTrain;
    const crossing = run.levelCrossing;
    const distance = Math.abs(crossing.x - train.frontPositionMeters);
    const ratio = distance / BellHalfVolumeMeters;
    loops.bell.set(crossing.warningActive && distance < BellRangeMeters, BellVolume / (1 + ratio * ratio));

    // The running sounds of the player's train; the protection cuts the traction on an
    // emergency brake application.
    const protection = run.protectionStatus;
    const speed = train.speedKmh;
    const notch = protection.emergencyBrake ? 0 : run.driverControls.tractionNotch;
    loops.motor.set(speed > 0.5 || notch > 0, notch > 0 ? MotorVolumePerNotch * notch : MotorIdleVolume, MotorPitchAtStandstill + MotorPitchPerKmh * speed);
    const pace = Math.min(speed / RumbleLineSpeedKmh, 1.2);
    loops.rumble.set(speed > 0.5, RumbleVolumeAtLineSpeed * pace, RumblePitchAtStandstill + RumblePitchPerKmh * speed);
    loops.alarm.set(protection.vigilanceAlarm, AlarmVolume);
    loops.sand.set(run.sanding, SandVolume);

    // One-shots on changes: a more restrictive cab signal, the emergency brake applied, an arc.
    if (protection.cabAspect > this.lastCabAspect && protection.cabAspect !== CabAspect.Green) this.play('alert', AlertVolume);
    if (protection.emergencyBrake && !this.lastEmergency) this.play('hiss', HissVolume);
    if (run.secondsSinceArc < this.lastArcAge) this.play('arc', ArcVolume);
    // Pantograph sparks, each snap at a slightly different pitch.
    if (run.sparkCount !== this.lastSparkCount) {
      this.sparkVariation = (Math.imul(this.sparkVariation, 1103515245) + 12345) >>> 0;
      const wobble = ((this.sparkVariation >>> 16) % 1000) / 1000 - 0.5;
      this.play('spark', SparkVolume, 1 + SparkPitchSpread * wobble);
    }
    // The pantograph moving: air when it is told to go up or down, a clunk at either end.
    if (train.electric && train.pantographRaised !== this.lastPantographRaised)
      this.play('pantographAir', PantographAirVolume, train.pantographRaised ? 1 : PantographLowerAirPitch);
    const height = train.pantographHeight;
    if ((height >= 1 && this.lastPantographHeight < 1) || (height <= 0 && this.lastPantographHeight > 0)) this.play('clunk', ClunkVolume);
    // The doors: air as they open, the warning tone as they start to close, a thud as they lock.
    const doors = run.doors.state;
    if (doors !== this.lastDoors) {
      if (doors === DoorState.Opening) this.play('pantographAir', DoorAirVolume, DoorAirPitch);
      if (doors === DoorState.Closing) this.play('alert', DoorWarningVolume, DoorWarningPitch);
      if (doors === DoorState.Closed) this.play('clunk', DoorLockVolume, DoorLockPitch);
    }
    this.remember(run);
  }

  dispose(): void {
    void this.context?.close();
    this.context = null;
  }

  private remember(run: RailwaySimulation): void {
    const protection = run.protectionStatus;
    this.lastCabAspect = protection.cabAspect;
    this.lastEmergency = protection.emergencyBrake;
    this.lastArcAge = run.secondsSinceArc;
    this.lastSparkCount = run.sparkCount;
    this.lastPantographRaised = run.playerTrain.pantographRaised;
    this.lastPantographHeight = run.playerTrain.pantographHeight;
    this.lastDoors = run.doors.state;
  }

  /** Plays a sound once; playing it again restarts it, as an SFML sound does. */
  private play(name: BufferName, volume: number, pitch = 1): void {
    const context = this.context;
    if (!context || !this.buffers) return;
    this.oneShots[name]?.stop();
    const source = context.createBufferSource();
    source.buffer = this.buffers[name];
    source.playbackRate.value = pitch;
    const gain = context.createGain();
    gain.gain.value = volume / 100;
    source.connect(gain).connect(context.destination);
    source.onended = () => {
      gain.disconnect();
      if (this.oneShots[name] === source) delete this.oneShots[name];
    };
    source.start();
    this.oneShots[name] = source;
  }

  /** Replaces a generated sound with a recording. */
  private async loadRecording(name: (typeof Recordings)[number]): Promise<void> {
    const context = this.context;
    if (!context || !this.buffers) return;
    try {
      const response = await fetch(`sounds/${name}.ogg`);
      if (!response.ok) return;
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      if (name === 'crossing_bell') {
        this.buffers.bell = buffer;
        // A bell already ringing picks the recording up at its next start.
        this.loops?.bell.stop();
      }
    } catch {
      // Keep the generated sound.
    }
  }
}
