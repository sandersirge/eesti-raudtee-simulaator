/**
 * The FLIRT's running sounds from a cab recording (public/sounds/flirt_*.ogg, see the README
 * there): starting and speeding up, braking electrically, and running along.
 *
 * The start-up and braking recordings are laid out by speed: each moment of them was recorded
 * at a known speed (read from the motor tones, which rise with it). The game plays short,
 * overlapping slices ("grains") from wherever the recording was at the train's speed now, so the
 * sound follows the train however it speeds up, slows down or holds a speed, with the real
 * drive's tones at the right pitch. Running along without power is the recorded steady running,
 * looped, its pitch and loudness following the speed.
 */

/** Seconds into a recording against the speed there (km/h), in order of time. */
export type SpeedTable = readonly (readonly [seconds: number, kmh: number])[];

export const PowerTable: SpeedTable = [
  [0, 19],
  [4.17, 30],
  [8.29, 42.5],
  [15.29, 62],
];
/** Braking: 68-55 km/h from the first cab video, 52-7 km/h from the second; then dying away. */
export const BrakeTable: SpeedTable = [
  [0, 68],
  [5.67, 55],
  [5.68, 52],
  [29.47, 7],
  [31.97, 0],
];
/** Coasting: its loop, and the speed it was recorded at. */
export const RunningLoopSeconds = 5.3;
const RunningKmh = 52;

const GrainSeconds = 0.18;
/** A grain starts every half grain: their (Hann) windows add up to a steady level. */
const GrainHopSeconds = GrainSeconds / 2;
/** Each grain is taken a little before or after its place, so repeats do not ring. */
const GrainJitterSeconds = 0.12;
/** How far ahead grains are scheduled. */
const LookAheadSeconds = 0.12;
/** Kept clear of the ends of a recording (the browser may trim an ogg's last samples). */
const EndMarginSeconds = 0.15;
/**
 * Out of a recording's speed range, grains come from this much of it next to the nearest end (so
 * holding such a speed does not repeat one spot), played faster or slower, this far.
 */
const EdgeSpreadSeconds = 1.0;
const MinRate = 0.75;
const MaxRate = 1.5;
/** How quickly the start-up and braking sounds come and go with the power or brake. */
const SwellPerSecond = 6;
/** The running loop: pitch and loudness against the speed. */
const RunningMinRate = 0.8;
const RunningMaxRate = 1.3;
const RunningMaxLevel = 1.9;
/** While the drive works, the steady running is partly in its recording already. */
const RunningUnderDrive = 0.45;

/**
 * Where in a recording the speed was `kmh`, how much faster to play it there, and how far into
 * the recording from there grains may be taken (forward if positive, back if negative; at the
 * ends of the speed range only).
 */
export function placeForSpeed(table: SpeedTable, kmh: number, duration: number): { seconds: number; rate: number; spread?: number } {
  const first = table[0];
  const last = table[table.length - 1];
  const rising = last[1] > first[1];
  const [slow, fast] = rising ? [first, last] : [last, first];
  const clampTime = (s: number) => Math.min(Math.max(s, EndMarginSeconds), duration - EndMarginSeconds - GrainSeconds);
  const inward = (end: number) => (end === 0 ? EdgeSpreadSeconds : -EdgeSpreadSeconds);
  if (kmh <= slow[1])
    return { seconds: clampTime(slow[0]), rate: slow[1] > 0 ? Math.max(kmh / slow[1], MinRate) : 1, spread: inward(slow[0]) };
  if (kmh >= fast[1]) return { seconds: clampTime(fast[0]), rate: Math.min(kmh / fast[1], MaxRate), spread: inward(fast[0]) };
  for (let i = 1; i < table.length; ++i) {
    const [t0, v0] = table[i - 1];
    const [t1, v1] = table[i];
    if ((kmh - v0) * (kmh - v1) <= 0 && v0 !== v1) return { seconds: clampTime(t0 + ((kmh - v0) / (v1 - v0)) * (t1 - t0)), rate: 1 };
  }
  return { seconds: clampTime(slow[0]), rate: 1 };
}

/** A recording played as grains from the place for the current speed. */
class GrainBank {
  buffer: AudioBuffer | null = null;
  level = 0;
  private next = 0;
  private variation = 7;

  constructor(
    private readonly context: AudioContext,
    private readonly destination: AudioNode,
    private readonly table: SpeedTable,
    private readonly window: Float32Array,
  ) {}

  play(kmh: number): void {
    const buffer = this.buffer;
    const now = this.context.currentTime;
    if (!buffer || this.level < 0.003) {
      this.next = now;
      return;
    }
    if (this.next < now) this.next = now;
    while (this.next < now + LookAheadSeconds) {
      const { seconds, rate, spread } = placeForSpeed(this.table, kmh, buffer.duration);
      this.variation = (Math.imul(this.variation, 1103515245) + 12345) >>> 0;
      const u = (this.variation >>> 8) / (1 << 24);
      const jitter = spread === undefined ? (u - 0.5) * 2 * GrainJitterSeconds : u * spread;
      const offset = Math.min(Math.max(seconds + jitter, 0), buffer.duration - GrainSeconds * rate - 0.01);
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      const gain = this.context.createGain();
      gain.gain.value = 0;
      const curve = this.window.map((w) => w * this.level);
      gain.gain.setValueCurveAtTime(curve, this.next, GrainSeconds);
      source.connect(gain).connect(this.destination);
      source.onended = () => gain.disconnect();
      source.start(this.next, offset, GrainSeconds * rate + 0.01);
      this.next += GrainHopSeconds;
    }
  }
}

export class RecordedDrive {
  private readonly power: GrainBank;
  private readonly brake: GrainBank;
  private running: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private runningBuffer: AudioBuffer | null = null;
  private lastTime: number | null = null;

  constructor(
    private readonly context: AudioContext,
    private readonly destination: AudioNode,
  ) {
    const n = 128;
    const window = new Float32Array(n);
    for (let i = 0; i < n; ++i) window[i] = Math.sin((Math.PI * i) / (n - 1)) ** 2;
    this.power = new GrainBank(context, destination, PowerTable, window);
    this.brake = new GrainBank(context, destination, BrakeTable, window);
  }

  /** All three recordings are in. */
  get ready(): boolean {
    return !!(this.power.buffer && this.brake.buffer && this.runningBuffer);
  }

  load(name: 'flirt_power' | 'flirt_brake' | 'flirt_running', buffer: AudioBuffer): void {
    if (name === 'flirt_power') this.power.buffer = buffer;
    if (name === 'flirt_brake') this.brake.buffer = buffer;
    if (name === 'flirt_running') this.runningBuffer = buffer;
  }

  /**
   * Follows the train: `kmh`, `power` 0..1 (the traction), `braking` 0..1 (the electric
   * brake), `volume` 0..100.
   */
  update(kmh: number, power: number, braking: number, volume: number): void {
    if (!this.ready) return;
    const now = this.context.currentTime;
    const step = this.lastTime === null ? 1 : Math.min(Math.max(now - this.lastTime, 0), 0.25);
    this.lastTime = now;
    const moving = Math.min(kmh / 3, 1);
    const approach = (from: number, to: number) => from + (to - from) * Math.min(step * SwellPerSecond, 1);
    const scale = volume / 100;
    this.power.level = approach(this.power.level, scale * moving * Math.sqrt(power));
    this.brake.level = approach(this.brake.level, scale * moving * Math.sqrt(braking));
    this.power.play(kmh);
    this.brake.play(kmh);

    // The steady running, quieter where the drive's own recordings carry it.
    const drive = Math.min((this.power.level + this.brake.level) / Math.max(scale, 1e-6), 1);
    const level = scale * Math.min((kmh / RunningKmh) ** 0.9, RunningMaxLevel) * (1 - RunningUnderDrive * drive);
    if (kmh > 0.3 && !this.running && this.runningBuffer) {
      const source = this.context.createBufferSource();
      source.buffer = this.runningBuffer;
      source.loop = true;
      source.loopStart = 0;
      source.loopEnd = RunningLoopSeconds;
      const gain = this.context.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(this.destination);
      source.start(0, (now * 7.3) % RunningLoopSeconds);
      this.running = { source, gain };
    }
    if (this.running) {
      const rate = Math.min(Math.max(RunningMinRate + (1 - RunningMinRate) * (kmh / RunningKmh), RunningMinRate), RunningMaxRate);
      this.running.source.playbackRate.setTargetAtTime(rate, now, 0.1);
      this.running.gain.gain.setTargetAtTime(level, now, 0.1);
      if (kmh <= 0.3 && this.running.gain.gain.value < 0.002) this.stopRunning();
    }
  }

  /** Silences everything at once (a new run). */
  silence(): void {
    this.power.level = 0;
    this.brake.level = 0;
    this.stopRunning();
  }

  private stopRunning(): void {
    this.running?.source.stop();
    this.running = null;
  }
}
