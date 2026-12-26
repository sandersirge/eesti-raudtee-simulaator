import { DoorClosingSeconds } from '@raudtee/simulation';
import { clamp } from './audio-nodes';
import { BeepRecording } from './recordings';
import { HornSample, ToneDecaySeconds } from './voices';

// The sounds made in code (after the C++ SoundEffects). Those with a recording in public/sounds
// are heard only until it has loaded. Frequencies are in hertz.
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
const HornValveDelaySeconds = 0.12;
const HornAttackSeconds = 0.08;
const ClickSeconds = 0.035;
const ClickHz = 2400;
const ClickDecayPerSecond = 160;
const ClickLevel = 0.45;
// The level crossing bell: about two strokes a second while the crossing warns, louder nearer.
const BellStrokeSeconds = 0.5;
const BellHz = 1180;
const BellDecayPerSecond = 9;
// The safety system's beep: a high tone with its harmonics.
const BeepHz = 2438;
const BeepHarmonics = [1, 0.24, 0.53, 0.15];
export const GeneratedBeepLoopSeconds = 1; // 2438 whole cycles
// Air rushing out of the brake pipe when the emergency brake is applied.
// One long hiss for each application (the driver's HÄDA or the protection's): loud at once,
// holding a moment, then dying away smoothly to nothing.
const HissSeconds = 7;
const HissHoldSeconds = 1.2;
const HissDecaySeconds = 1.5;
// An arc at the pantograph: a hard crack, then crackling with a 100 Hz buzz, dying away.
const ArcSeconds = 1.1;
const ArcBuzzHz = 100;
const ArcDecayPerSecond = 3.2;
const ArcPopsPerSecond = 70;
// A pantograph spark.
const SparkSeconds = 0.09;
// The pantograph's air, and the clunk at either end of its movement.
const PantographAirSeconds = 1.4;
const ClunkSeconds = 0.25;
const ClunkHz = 85;
// Turnout clacks, one to a slot.
export const ClackSlots = 6;
export const ClackSlotSeconds = 0.5;
export const ClackSeconds = 0.35;
// The doors: the warning tone as they open, fast beeping as they close.
const DoorOpenHz = 1500;
const DoorCloseHz = 1894.5;
const DoorBeepSeconds = 0.151;
const DoorBeepOnSeconds = 0.1;
/** The announcement chime. */
const ChimeHighHz = 784; // G5
const ChimeLowHz = 622; // D#5
const ChimeGapSeconds = 0.55;
const ChimeSeconds = 1.9;
/** The sanders blowing. */
const SandLoopSeconds = 3;
const SandBlendSeconds = 0.3;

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

export const generatedHorns = (context: BaseAudioContext) => ({
  high: generatedHorn(context, HornHighHz, HornHighOvertones, HornHighLevel),
  low: generatedHorn(context, HornLowHz, HornLowOvertones, HornLowLevel),
});

/** The sounds as generated in code (C++ SoundEffects constructor). */
export function generateBuffers(context: BaseAudioContext) {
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
export type BufferName = keyof Buffers;
