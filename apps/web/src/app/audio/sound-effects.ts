import { CabAspect, DoorClosingSeconds, DoorState, EmergencyBrakeNotch, MaxTractionNotch, RailwaySimulation } from '@raudtee/simulation';
import { RecordedDrive } from './recorded-drive';
import { TractionMotorSound } from './traction-motor';
import { TurnoutPasses } from './turnout-passes';

// Sound settings (C++ app/SoundSettings.hpp). Volumes are SFML volumes (0-100), frequencies in
// hertz.
const SampleRate = 44100;
const TwoPi = Math.PI * 2;
/** Short fades at buffer ends against clicks. */
const EdgeFadeSeconds = 0.005;

// Two-tone horn, one button per tone as in an Estonian cab. The recordings horn_high and
// horn_low (public/sounds) are used; until they load, tones generated after them: the high tone
// (H) nearly pure at 693 Hz, the low tone (J) a buzzy 373 Hz and louder. Either way the button
// clicks, the valve opens a moment later, the tone swells and, when the button is let go, dies
// away.
const HornHighHz = 693;
const HornHighOvertones = [1, 0.03, 0, 0.02];
const HornHighLevel = 0.3;
const HornLowHz = 373;
const HornLowOvertones = [1, 0.4, 0.1, 0.045, 0.025, 0.05, 0.025, 0, 0.05];
const HornLowLevel = 0.9;
const HornVolume = 100;
/** The high tone is recorded quieter than the low one; in the cab both are about as loud. */
const HornHighVolume = 190;
const HornValveDelaySeconds = 0.12;
const HornAttackSeconds = 0.08;
/** Where the steady part of each recording loops, and where its recorded release begins. */
const HornRecordings = {
  horn_high: { loopStart: 0.4850113, loopEnd: 0.8254195, releaseAt: 0.843 },
  horn_low: { loopStart: 0.4253741, loopEnd: 0.5644898, releaseAt: 0.5644898 },
} as const;
/** Letting go: the held tone hands over to the release this fast. */
const HornHandOverSeconds = 0.015;
const ClickSeconds = 0.035;
const ClickHz = 2400;
const ClickDecayPerSecond = 160;
const ClickLevel = 0.45;
// The level crossing bell: about two strokes a second while the crossing warns, louder nearer.
const BellStrokeSeconds = 0.5;
const BellHz = 1180;
const BellDecayPerSecond = 9;
const BellVolume = 70;
const BellRangeMeters = 600;
const BellHalfVolumeMeters = 60;
// The safety system's beep (recording vigilance_beep): a high 2438 Hz tone with its harmonics.
// A short beep when the cab signal changes; while vigilance waits for the button it sounds
// without a break, and fades away once the button is pressed.
const BeepHz = 2438;
const BeepHarmonics = [1, 0.24, 0.53, 0.15];
const BeepSeconds = 0.23;
const BeepVolume = 55;
/** The steady part of the beep, looped while it sounds (whole cycles of every harmonic). */
const BeepRecording = { loopStart: 0.04, loopEnd: 0.2536735 } as const;
const GeneratedBeepLoopSeconds = 1; // 2438 whole cycles
/**
 * How fast a beep dies away when it stops (the time constant): as fast as the recorded horn
 * tones die away once their valve has closed, so every tone in the cab fades alike.
 */
const ToneDecaySeconds = 0.045;
/**
 * As the beep dies away its pitch slides down, smoothly and quickly: from 2438 Hz to about
 * 1500 Hz in 75 ms on the recording, then (inaudibly by then) on down while it fades out.
 */
const BeepDropRatio = 0.62;
const BeepDropSeconds = 0.075;
const BeepTailRatio = 0.45;
// Air rushing out of the brake pipe when the emergency brake is applied.
// One long hiss for each application (the driver's HÄDA or the protection's): loud at once,
// holding a moment, then dying away smoothly to nothing.
const HissSeconds = 7;
const HissHoldSeconds = 1.2;
const HissDecaySeconds = 1.5;
const HissVolume = 60;
// An arc at the pantograph: a hard crack, then crackling with a 100 Hz buzz, dying away.
const ArcSeconds = 1.1;
const ArcBuzzHz = 100;
const ArcDecayPerSecond = 3.2;
const ArcPopsPerSecond = 70;
const ArcVolume = 85;
// A pantograph spark: a sharp snap, each a little different.
const SparkSeconds = 0.09;
const SparkVolume = 70;
const SparkPitchSpread = 0.25;
// The pantograph moving: air into or out of its cylinder, then a clunk at either end.
const PantographAirSeconds = 1.4;
const PantographAirVolume = 38;
const PantographLowerAirPitch = 1.35;
const ClunkSeconds = 0.25;
const ClunkHz = 85;
const ClunkVolume = 70;
// The electric train's drive (traction-motor.ts), under power and under the electric brake.
const TractionVolume = 75;
/** The recorded drive and running (recorded-drive.ts), which replace the generated ones. */
const RecordedDriveVolume = 100;
// The diesel train's engine: a buzzing tone whose pitch follows the speed, louder with more power.
const MotorHz = 110;
const MotorPitchAtStandstill = 0.5;
const MotorPitchPerKmh = 0.022;
const MotorIdleVolume = 4;
const MotorVolumePerNotch = 9;
// Wheels on the (continuously welded) rails: a rumble rising with the speed.
const RumbleVolumeAtLineSpeed = 56;
const RumbleLineSpeedKmh = 120;
const RumblePitchAtStandstill = 0.6;
const RumblePitchPerKmh = 0.006;
/** Heard through the cab's floor and walls, the rumble is muffled: no hiss above this. */
const RumbleMuffleHz = 260;
/**
 * Sounds from outside the cab (the wheels on the turnouts, the pantograph on the roof) are heard
 * through its body: their highs fall away above this, the clatter's knock comes through.
 */
const OutsideMuffleHz = 1700;
// Turnouts (recordings turnout_clacks and turnout_scrape): each wheelset clatters over the switch
// points and the frog, quieter further back along the train. On a diverging route the flanges
// now and then scrape as a wheelset runs over the frog: the whole recorded scrape, played once.
const ClackSlots = 6;
const ClackSlotSeconds = 0.5;
const ClackSeconds = 0.35;
const ClackVolume = 190;
const PointsClackShare = 0.6;
const ClackHalfVolumeMeters = 15;
const ClackPitchSpread = 0.12;
const ScrapeVolume = 85;
const ScrapeFullSpeedKmh = 30;
/** How likely a wheelset's run over a diverging frog is to scrape. */
const ScrapeChance = 0.45;
/** A new scrape starts only once the last one has mostly died away. */
const ScrapeGapSeconds = 0.6;
const ScrapePitchSpread = 0.08;

/** Recordings in public/sounds that replace generated sounds (see public/sounds/README.md). */
const Recordings = [
  'crossing_bell',
  'horn_high',
  'horn_low',
  'vigilance_beep',
  'turnout_clacks',
  'turnout_scrape',
  'flirt_power',
  'flirt_brake',
  'flirt_running',
  'door_open',
  'door_close',
] as const;

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/**
 * Where every sound goes: a limiter before the speakers, so loud moments together (the horn over
 * the clatter) are evened out rather than clipped.
 */
const outputs = new WeakMap<BaseAudioContext, AudioNode>();
function output(context: BaseAudioContext): AudioNode {
  let node = outputs.get(context);
  if (!node) {
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 4;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.15;
    limiter.connect(context.destination);
    outputs.set(context, (node = limiter));
  }
  return node;
}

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

/**
 * A noise buffer made to loop without a seam: its last `blend` seconds are faded into its start
 * (at equal power, as the two are unrelated noise) and then left off.
 */
function seamless(context: BaseAudioContext, buffer: AudioBuffer, blend: number): AudioBuffer {
  const data = buffer.getChannelData(0);
  const fade = Math.floor(blend * buffer.sampleRate);
  const length = data.length - fade;
  const out = context.createBuffer(1, length, buffer.sampleRate);
  const loop = out.getChannelData(0);
  loop.set(data.subarray(0, length));
  for (let i = 0; i < fade; ++i) {
    const w = i / fade;
    loop[i] = data[i] * Math.sqrt(w) + data[length + i] * Math.sqrt(1 - w);
  }
  return out;
}

/** A mono buffer of `seconds` from wave(t) in -1..1. */
function synthesise(context: BaseAudioContext, seconds: number, wave: (t: number) => number): AudioBuffer {
  const count = Math.floor(seconds * SampleRate);
  const buffer = context.createBuffer(1, count, SampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < count; ++i) data[i] = clamp(wave(i / SampleRate), -1, 1) * (32000 / 32768);
  return buffer;
}

/** A horn tone ready to play: the button click and the tone, its steady part looped while held. */
interface HornSample {
  buffer: AudioBuffer;
  loopStart: number;
  loopEnd: number;
  /** Where the tone dies away (played when the button is let go). */
  releaseAt: number;
}

/** A horn tone generated in code, laid out as a recording is. */
function generatedHorn(context: BaseAudioContext, hz: number, overtones: readonly number[], level: number): HornSample {
  const click = noiseSource(4242);
  const loopStart = HornValveDelaySeconds + HornAttackSeconds;
  const loopEnd = loopStart + 1; // a whole number of cycles at these frequencies
  const seconds = loopEnd + 8 * ToneDecaySeconds;
  const buffer = synthesise(context, seconds, (t) => {
    const button = t < ClickSeconds ? ClickLevel * Math.exp(-ClickDecayPerSecond * t) * (0.5 * click.next() + 0.6 * Math.sin(TwoPi * ClickHz * t)) : 0;
    if (t < HornValveDelaySeconds) return button;
    const swell = Math.min((t - HornValveDelaySeconds) / HornAttackSeconds, 1);
    // Dies away as the recorded horns do once their valve closes.
    const fade = t > loopEnd ? Math.exp(-(t - loopEnd) / ToneDecaySeconds) * edges(t, seconds, 0.02) : 1;
    return button + level * swell * fade * harmonics(t, hz, overtones, 1);
  });
  return { buffer, loopStart, loopEnd, releaseAt: loopEnd };
}

/**
 * One horn tone: pressing its button plays the click and the tone and holds the steady part for
 * as long as the button is held; letting go hands over to the tone dying away.
 */
class HornVoice {
  private held: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private dying: { source: AudioBufferSourceNode; gain: GainNode } | null = null;

  constructor(
    private readonly context: AudioContext,
    public sample: HornSample,
    private readonly volume = HornVolume,
  ) {}

  press(): void {
    this.stop();
    this.held = this.start(0, 1);
    this.held.source.loop = true;
    this.held.source.loopStart = this.sample.loopStart;
    this.held.source.loopEnd = this.sample.loopEnd;
  }

  release(): void {
    const held = this.held;
    if (!held) return;
    this.held = null;
    const now = this.context.currentTime;
    held.gain.gain.setValueAtTime(held.gain.gain.value, now);
    held.gain.gain.linearRampToValueAtTime(0, now + HornHandOverSeconds);
    held.source.stop(now + HornHandOverSeconds);
    this.dying?.source.stop();
    this.dying = this.start(this.sample.releaseAt, 0);
    this.dying.gain.gain.linearRampToValueAtTime(this.volume / 100, now + HornHandOverSeconds);
  }

  stop(): void {
    for (const voice of [this.held, this.dying]) voice?.source.stop();
    this.held = this.dying = null;
  }

  private start(offset: number, level: number): { source: AudioBufferSourceNode; gain: GainNode } {
    const source = this.context.createBufferSource();
    source.buffer = this.sample.buffer;
    const gain = this.context.createGain();
    gain.gain.setValueAtTime((this.volume / 100) * level, this.context.currentTime);
    source.connect(gain).connect(output(this.context));
    source.onended = () => gain.disconnect();
    source.start(0, offset);
    return { source, gain };
  }
}

/** The sounds as generated in code (C++ SoundEffects constructor). */
function generateBuffers(context: BaseAudioContext) {
  const hiss = noiseSource(12345);
  let hissFiltered = 0;
  let hissLow = 0;
  const rumble = noiseSource(777);
  let rumbleLow = 0;
  const arc = noiseSource(9001);
  let pop = 0;
  const spark = noiseSource(31337);
  const door = noiseSource(2024);
  let doorLow = 0;
  const air = noiseSource(2024);
  let airLow = 0;
  let airLower = 0;
  const clunk = noiseSource(555);
  const sand = noiseSource(8080);
  let sandLow = 0;
  return {
    // A bell stroke: a struck tone with its inharmonic overtones, dying away.
    bell: synthesise(context, BellStrokeSeconds, (t) => {
      const tone = Math.sin(TwoPi * BellHz * t) + 0.5 * Math.sin(TwoPi * BellHz * 2.76 * t) + 0.25 * Math.sin(TwoPi * BellHz * 5.4 * t);
      return 0.6 * Math.exp(-BellDecayPerSecond * t) * tone * edges(t, BellStrokeSeconds, 0.002);
    }),
    // The beep: a short onset, then the steady tone (looped while it sounds).
    beep: synthesise(
      context,
      BeepRecording.loopStart + GeneratedBeepLoopSeconds,
      (t) => harmonics(t, BeepHz, BeepHarmonics, 0.7) * Math.min(t / 0.003, 1),
    ),
    // The hiss: band-limited noise, loud at once, then dying away smoothly to silence.
    hiss: synthesise(context, HissSeconds, (t) => {
      const n = hiss.next();
      hissFiltered += 0.35 * (n - hissFiltered);
      hissLow += 0.02 * (hissFiltered - hissLow);
      const decay = t < HissHoldSeconds ? 1 : Math.exp(-(t - HissHoldSeconds) / HissDecaySeconds);
      const end = t > HissSeconds - 1 ? 0.5 + 0.5 * Math.cos(Math.PI * (t - (HissSeconds - 1))) : 1;
      return 1.6 * (hissFiltered - hissLow) * Math.min(t / 0.03, 1) * decay * end;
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
    // Sanding: the air blowing sand under the wheels, a soft, steady high hiss (looped without
    // a seam: its end blends into its start).
    sand: seamless(
      context,
      synthesise(context, SandLoopSeconds + SandBlendSeconds, () => {
        const n = sand.next();
        sandLow += 0.3 * (n - sandLow);
        return 0.8 * (n - sandLow);
      }),
      SandBlendSeconds,
    ),
    // The chime before an announcement: two soft struck tones, high then low ("ding-dong").
    chime: synthesise(context, ChimeSeconds, (t) => {
      const note = (hz: number, start: number) => {
        const local = t - start;
        if (local < 0) return 0;
        const tone = Math.sin(TwoPi * hz * local) + 0.3 * Math.sin(TwoPi * 2 * hz * local) + 0.1 * Math.sin(TwoPi * 3 * hz * local);
        return Math.min(local / 0.004, 1) * Math.exp(-2.6 * local) * tone;
      };
      return 0.45 * (note(ChimeHighHz, 0) + note(ChimeLowHz, ChimeGapSeconds)) * edges(t, ChimeSeconds, 0.05);
    }),
    // Turnout clacks, laid out as the recording: a knock in each slot, each a little different.
    clacks: synthesise(context, ClackSlots * ClackSlotSeconds, (t) => {
      const slot = Math.floor(t / ClackSlotSeconds);
      const local = t - slot * ClackSlotSeconds;
      if (local > ClackSeconds) return 0;
      const hz = 140 + 25 * slot;
      return (0.7 * Math.sin(TwoPi * hz * local) * Math.exp(-30 * local) + 0.4 * clunk.next() * Math.exp(-90 * local)) * edges(local, ClackSeconds, 0.002);
    }),
    // The flanges scraping: high, rough noise, sharp at first and dying away.
    scrape: synthesise(context, 0.9, (t) => {
      const n = sand.next();
      sandLow += 0.6 * (n - sandLow);
      const envelope = Math.min(t / 0.005, 1) * (0.35 + 0.65 * Math.exp(-t / 0.08)) * Math.min((0.9 - t) / 0.2, 1);
      return 0.8 * (n - sandLow) * envelope;
    }),
    // The doors opening: the warning tone over the rush of the door drive (3 s, as the doors).
    doorOpen: synthesise(context, 3.2, (t) => {
      doorLow += 0.05 * (door.next() - doorLow);
      return (0.25 * harmonics(t, DoorOpenHz, [1, 0.4, 0.5, 0.3], 1) + 2.5 * doorLow) * edges(t, 3.2, 0.05);
    }),
    // The doors closing: fast beeping, and the door drive from a second in (as long as the doors).
    doorClose: synthesise(context, DoorClosingSeconds, (t) => {
      doorLow += 0.05 * (door.next() - doorLow);
      const beeping = t % DoorBeepSeconds < DoorBeepOnSeconds ? 0.3 * harmonics(t, DoorCloseHz, [1, 0.6, 0.3, 0.2], 1) : 0;
      return (beeping + (t > 1 ? 2.5 * doorLow : 0)) * edges(t, DoorClosingSeconds, 0.06);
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
    muffleHz?: number,
  ) {
    this.gain = context.createGain();
    if (muffleHz === undefined) {
      this.gain.connect(output(context));
    } else {
      // Two gentle low-passes in a row: the highs fall away steeply, without a resonant peak.
      let last: AudioNode = this.gain;
      for (let i = 0; i < 2; ++i) {
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = muffleHz;
        filter.Q.value = 0.5;
        last = last.connect(filter);
      }
      last.connect(output(context));
    }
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

/**
 * The safety system's beeper: a beep held for as long as it is wanted, or a short one, either
 * way fading away at the end rather than stopping dead.
 */
class Beeper {
  private sounding: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  /** When the last short beep has died away. */
  private quietAt = 0;

  constructor(
    private readonly context: AudioContext,
    public sample: { buffer: AudioBuffer; loopStart: number; loopEnd: number },
  ) {}

  /** Sounds while `on`, fading away once it is not. */
  hold(on: boolean, volume: number): void {
    if (on && !this.sounding) this.sounding = this.start(volume);
    else if (!on && this.sounding) this.fade(this.context.currentTime);
  }

  /** A short beep `seconds` long (unless one is already sounding). */
  once(seconds: number, volume: number): void {
    if (this.sounding || this.context.currentTime < this.quietAt) return;
    this.sounding = this.start(volume);
    this.fade(this.context.currentTime + seconds);
    this.quietAt = this.context.currentTime + seconds + 4 * ToneDecaySeconds;
  }

  stop(): void {
    this.sounding?.source.stop();
    this.sounding = null;
  }

  private start(volume: number): { source: AudioBufferSourceNode; gain: GainNode } {
    const source = this.context.createBufferSource();
    source.buffer = this.sample.buffer;
    source.loop = true;
    source.loopStart = this.sample.loopStart;
    source.loopEnd = this.sample.loopEnd;
    const gain = this.context.createGain();
    gain.gain.value = volume / 100;
    source.connect(gain).connect(output(this.context));
    source.onended = () => gain.disconnect();
    source.start();
    return { source, gain };
  }

  /** Dies away from `at` as the horn tones do, sliding down in pitch, and is gone after that. */
  private fade(at: number): void {
    const sounding = this.sounding;
    if (!sounding) return;
    this.sounding = null;
    const end = at + 8 * ToneDecaySeconds;
    sounding.gain.gain.setTargetAtTime(0, at, ToneDecaySeconds);
    const pitch = sounding.source.playbackRate;
    pitch.setValueAtTime(1, at);
    pitch.linearRampToValueAtTime(BeepDropRatio, at + BeepDropSeconds);
    pitch.exponentialRampToValueAtTime(BeepTailRatio, end);
    sounding.source.stop(end);
  }
}

/**
 * The doors' sounds (recordings door_open and door_close): opening, the 1500 Hz warning tone
 * over the door drive; closing, fast beeping at 1894 Hz (every 0.151 s) over the door drive, for
 * as long as the doors take, ending with the lock (the recording has it; the generated sound
 * gets a separate clunk).
 */
const DoorOpenVolume = 70;
const DoorCloseVolume = 70;
const DoorOpenHz = 1500;
const DoorCloseHz = 1894.5;
const DoorBeepSeconds = 0.151;
const DoorBeepOnSeconds = 0.1;
const DoorLockVolume = 35;
const DoorLockPitch = 1.6;
/** The announcement chime. */
const ChimeHighHz = 784; // G5
const ChimeLowHz = 622; // D#5
const ChimeGapSeconds = 0.55;
const ChimeSeconds = 1.9;
const ChimeVolume = 30;
/** The sanders blowing. */
const SandVolume = 18;
const SandLoopSeconds = 3;
const SandBlendSeconds = 0.3;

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
  private loops: Record<'bell' | 'motor' | 'rumble' | 'sand', LoopingSound> | null = null;
  private traction: TractionMotorSound | null = null;
  private drive: RecordedDrive | null = null;
  /** Where sounds from outside the cab go: muffled by its body. */
  private outside: AudioNode | null = null;
  private beeper: Beeper | null = null;
  private turnouts: TurnoutPasses | null = null;
  private variation = 1;
  private scrapeQuietAt = 0;
  private horns: { high: HornVoice; low: HornVoice } | null = null;
  private oneShots: Partial<Record<BufferName, AudioBufferSourceNode>> = {};

  private lastCabAspect = CabAspect.White;
  private lastEmergency = false;
  /** The closing recording ends with the doors locking: no separate clunk then. */
  private doorCloseRecorded = false;
  private lastArcAge = Infinity;
  private lastSparkCount = 0;
  private lastPantographRaised = true;
  private lastPantographHeight = 1;
  private sparkVariation = 0;
  private lastHighHorn = false;
  private lastLowHorn = false;
  private lastDoors = DoorState.Closed;
  private lastAnnouncements = 0;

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
    const muffle = context.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = OutsideMuffleHz;
    muffle.Q.value = 0.6;
    muffle.connect(output(context));
    this.outside = muffle;
    this.traction = new TractionMotorSound(context, output(context));
    this.drive = new RecordedDrive(context, output(context));
    this.loops = {
      bell: new LoopingSound(context, () => buffers.bell),
      motor: new LoopingSound(context, () => buffers.motor),
      rumble: new LoopingSound(context, () => buffers.rumble, RumbleMuffleHz),
      sand: new LoopingSound(context, () => buffers.sand),
    };
    this.beeper = new Beeper(context, { buffer: buffers.beep, loopStart: BeepRecording.loopStart, loopEnd: BeepRecording.loopStart + GeneratedBeepLoopSeconds });
    this.horns = {
      high: new HornVoice(context, generatedHorn(context, HornHighHz, HornHighOvertones, HornHighLevel), HornHighVolume),
      low: new HornVoice(context, generatedHorn(context, HornLowHz, HornLowOvertones, HornLowLevel)),
    };
    for (const name of Recordings) void this.loadRecording(name);
  }

  /** A new run: forget the previous run's state so nothing fires on the first frame. */
  newRun(run: RailwaySimulation): void {
    this.remember(run);
    this.turnouts = null;
    this.loops?.bell.stop();
    this.traction?.silence();
    this.drive?.silence();
    this.beeper?.stop();
    for (const source of Object.values(this.oneShots)) source?.stop();
    this.oneShots = {};
  }

  /** Once per frame, with the horn buttons the driver holds (high and low tone). */
  update(run: RailwaySimulation, highHorn: boolean, lowHorn: boolean): void {
    const loops = this.loops;
    if (!loops) {
      this.remember(run);
      return;
    }
    // The horn buttons: each press clicks and sounds its tone, held until the button is let go.
    const horns = this.horns;
    if (horns) {
      if (highHorn !== this.lastHighHorn) (highHorn ? horns.high.press() : horns.high.release());
      if (lowHorn !== this.lastLowHorn) (lowHorn ? horns.low.press() : horns.low.release());
    }
    this.lastHighHorn = highHorn;
    this.lastLowHorn = lowHorn;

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
    // Effort: power (an electric train only with the pantograph on the wire), or the electric
    // brake in the service brake notches (the emergency brake is the friction and track brakes).
    const brake = run.driverControls.brakeNotch;
    const power = brake > 0 || (train.electric && !train.pantographOnWire) ? 0 : notch / MaxTractionNotch;
    const braking = brake > 0 && brake < EmergencyBrakeNotch ? brake / (EmergencyBrakeNotch - 1) : 0;
    const recorded = this.drive?.ready ?? false;
    if (recorded) this.drive?.update(speed, power, braking, RecordedDriveVolume);
    if (train.electric) {
      this.traction?.update(speed, power - braking, recorded ? 0 : TractionVolume);
      loops.motor.set(false, 0);
    } else {
      this.traction?.update(speed, 0, TractionVolume);
      loops.motor.set(speed > 0.5 || notch > 0, notch > 0 ? MotorVolumePerNotch * notch : MotorIdleVolume, MotorPitchAtStandstill + MotorPitchPerKmh * speed);
    }
    const pace = Math.min(speed / RumbleLineSpeedKmh, 1.2);
    loops.rumble.set(speed > 0.5 && !recorded, RumbleVolumeAtLineSpeed * pace, RumblePitchAtStandstill + RumblePitchPerKmh * speed);
    this.beeper?.hold(protection.vigilanceAlarm, BeepVolume);
    loops.sand.set(run.sanding, SandVolume);

    // Turnouts on the route: the wheelsets clattering over the points and frogs, louder with
    // speed; on a diverging route a scrape now and then as a wheelset runs over the frog.
    this.turnouts ??= new TurnoutPasses(run.track);
    const hits = this.turnouts.update(train, run.playerPath);
    const clatter = clamp(0.25 + speed / 60, 0, 1.2);
    for (const hit of hits) {
      const near = 1 / (1 + (hit.fromCabMeters / ClackHalfVolumeMeters) ** 2);
      this.clack(ClackVolume * clatter * near * (hit.frog ? 1 : PointsClackShare));
      if (hit.frog && hit.diverging && this.random() < ScrapeChance)
        this.scrape(ScrapeVolume * near * clamp(speed / ScrapeFullSpeedKmh, 0.2, 1));
    }

    // One-shots on changes: the beep when the cab signal changes (unless the alarm already
    // beeps), the emergency brake applied, an arc.
    if (protection.cabAspect !== this.lastCabAspect && !protection.vigilanceAlarm) this.beeper?.once(BeepSeconds, BeepVolume);
    const emergency = protection.emergencyBrake || run.driverControls.brakeNotch >= EmergencyBrakeNotch;
    if (emergency && !this.lastEmergency) this.play('hiss', HissVolume);
    if (run.secondsSinceArc < this.lastArcAge) this.play('arc', ArcVolume, 1, this.outside);
    // Pantograph sparks, each snap at a slightly different pitch.
    if (run.sparkCount !== this.lastSparkCount) {
      this.sparkVariation = (Math.imul(this.sparkVariation, 1103515245) + 12345) >>> 0;
      const wobble = ((this.sparkVariation >>> 16) % 1000) / 1000 - 0.5;
      this.play('spark', SparkVolume, 1 + SparkPitchSpread * wobble, this.outside);
    }
    // The pantograph moving: air when it is told to go up or down, a clunk at either end.
    if (train.electric && train.pantographRaised !== this.lastPantographRaised)
      this.play('pantographAir', PantographAirVolume, train.pantographRaised ? 1 : PantographLowerAirPitch);
    const height = train.pantographHeight;
    if ((height >= 1 && this.lastPantographHeight < 1) || (height <= 0 && this.lastPantographHeight > 0)) this.play('clunk', ClunkVolume);
    // The doors: air as they open, the warning tone as they start to close, a thud as they lock.
    const doors = run.doors.state;
    if (doors !== this.lastDoors) {
      // Reopening cuts the closing short, and closing the opening.
      if (doors === DoorState.Opening) {
        this.oneShots.doorClose?.stop();
        this.play('doorOpen', DoorOpenVolume);
      }
      if (doors === DoorState.Closing) {
        this.oneShots.doorOpen?.stop();
        this.play('doorClose', DoorCloseVolume);
      }
      if (doors === DoorState.Closed && !this.doorCloseRecorded) this.play('clunk', DoorLockVolume, DoorLockPitch);
    }
    // The chime before the train's announcement to the passengers.
    if (run.passengerInfo.count !== this.lastAnnouncements) this.play('chime', ChimeVolume);
    this.remember(run);
  }

  dispose(): void {
    void this.context?.close();
    this.context = null;
  }

  private remember(run: RailwaySimulation): void {
    const protection = run.protectionStatus;
    this.lastCabAspect = protection.cabAspect;
    this.lastEmergency = protection.emergencyBrake || run.driverControls.brakeNotch >= EmergencyBrakeNotch;
    this.lastArcAge = run.secondsSinceArc;
    this.lastSparkCount = run.sparkCount;
    this.lastPantographRaised = run.playerTrain.pantographRaised;
    this.lastPantographHeight = run.playerTrain.pantographHeight;
    this.lastDoors = run.doors.state;
    this.lastAnnouncements = run.passengerInfo.count;
  }

  /** Plays a sound once; playing it again restarts it, as an SFML sound does. */
  private play(name: BufferName, volume: number, pitch = 1, through: AudioNode | null = null): void {
    const context = this.context;
    if (!context || !this.buffers) return;
    this.oneShots[name]?.stop();
    const source = context.createBufferSource();
    source.buffer = this.buffers[name];
    source.playbackRate.value = pitch;
    const gain = context.createGain();
    gain.gain.value = volume / 100;
    source.connect(gain).connect(through ?? output(context));
    source.onended = () => {
      gain.disconnect();
      if (this.oneShots[name] === source) delete this.oneShots[name];
    };
    source.start();
    this.oneShots[name] = source;
  }

  /** 0..1, different every time (a small linear congruential generator). */
  private random(): number {
    this.variation = (Math.imul(this.variation, 1103515245) + 12345) >>> 0;
    return (this.variation >>> 8) / (1 << 24);
  }

  /** One wheelset's clack: one of the recorded knocks at random, at a slightly varied pitch. */
  private clack(volume: number): void {
    if (!this.buffers) return;
    const pick = Math.floor(this.random() * ClackSlots);
    this.overlapping(this.buffers.clacks, volume, 1 + ClackPitchSpread * (this.random() - 0.5), pick * ClackSlotSeconds, ClackSeconds, this.outside);
  }

  /** The flanges scraping: the whole recording once, unless the last scrape still sounds. */
  private scrape(volume: number): void {
    const context = this.context;
    if (!context || !this.buffers || context.currentTime < this.scrapeQuietAt) return;
    this.scrapeQuietAt = context.currentTime + ScrapeGapSeconds;
    this.overlapping(this.buffers.scrape, volume, 1 + ScrapePitchSpread * (this.random() - 0.5), 0, undefined, this.outside);
  }

  /** Plays (part of) a buffer through its own gain, over whatever else is sounding. */
  private overlapping(buffer: AudioBuffer, volume: number, pitch: number, offset = 0, seconds?: number, through: AudioNode | null = null): void {
    const context = this.context;
    if (!context || volume < 0.5) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = pitch;
    const gain = context.createGain();
    gain.gain.value = volume / 100;
    source.connect(gain).connect(through ?? output(context));
    source.onended = () => gain.disconnect();
    source.start(0, offset, seconds);
  }

  /** Replaces a generated sound with a recording. */
  private async loadRecording(name: (typeof Recordings)[number]): Promise<void> {
    const context = this.context;
    if (!context || !this.buffers) return;
    try {
      const response = await fetch(`sounds/${name}.ogg`);
      if (!response.ok) return;
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      if ((name === 'horn_high' || name === 'horn_low') && this.horns) {
        const voice = name === 'horn_high' ? this.horns.high : this.horns.low;
        voice.sample = { buffer, ...HornRecordings[name] };
      }
      if (name === 'vigilance_beep') {
        this.buffers.beep = buffer;
        if (this.beeper) this.beeper.sample = { buffer, ...BeepRecording };
      }
      if (name === 'turnout_clacks') this.buffers.clacks = buffer;
      if (name === 'door_open') this.buffers.doorOpen = buffer;
      if (name === 'door_close') {
        this.buffers.doorClose = buffer;
        this.doorCloseRecorded = true;
      }
      if (name === 'flirt_power' || name === 'flirt_brake' || name === 'flirt_running') this.drive?.load(name, buffer);
      if (name === 'turnout_scrape') this.buffers.scrape = buffer;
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
