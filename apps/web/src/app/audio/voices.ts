import { muffler, output, startVoice, Voice } from './audio-nodes';

/**
 * How fast a beep dies away when it stops (the time constant): as fast as the recorded horn
 * tones die away once their valve has closed, so every tone in the cab fades alike.
 */
export const ToneDecaySeconds = 0.045;
/**
 * As the beep dies away its pitch slides down, smoothly and quickly: from 2438 Hz to about
 * 1500 Hz in 75 ms on the recording, then (inaudibly by then) on down while it fades out.
 */
const BeepDropRatio = 0.62;
const BeepDropSeconds = 0.075;
const BeepTailRatio = 0.45;
/** Letting go: the held tone hands over to the release this fast. */
const HornHandOverSeconds = 0.015;

/** A horn tone ready to play: the button click and the tone, its steady part looped while held. */
export interface HornSample {
  buffer: AudioBuffer;
  loopStart: number;
  loopEnd: number;
  /** Where the tone dies away (played when the button is let go). */
  releaseAt: number;
}

/**
 * One horn tone: pressing its button plays the click and the tone and holds the steady part for
 * as long as the button is held; letting go hands over to the tone dying away.
 */
export class HornVoice {
  private held: Voice | null = null;
  private dying: Voice | null = null;

  constructor(
    private readonly context: AudioContext,
    public sample: HornSample,
    private readonly volume: number,
  ) {}

  press(): void {
    this.stop();
    this.held = this.start(0, 1, this.sample);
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

  private start(offset: number, share: number, loop?: HornSample): Voice {
    return startVoice(this.context, this.sample.buffer, { volume: this.volume * share, offset, loop });
  }
}

/** A looping sound that can be started, stopped, turned up and down and re-pitched. */
export class LoopingSound {
  private source: AudioBufferSourceNode | null = null;
  private readonly gain: GainNode;

  constructor(
    private readonly context: AudioContext,
    private readonly buffer: () => AudioBuffer,
    muffleHz?: number,
  ) {
    this.gain = context.createGain();
    // Two gentle low-passes in a row: the highs fall away steeply, without a resonant peak.
    this.gain.connect(muffleHz === undefined ? output(context) : muffler(context, muffleHz, 0.5, muffler(context, muffleHz, 0.5)));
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
export class Beeper {
  private sounding: Voice | null = null;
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

  private start(volume: number): Voice {
    return startVoice(this.context, this.sample.buffer, { volume, loop: this.sample });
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
