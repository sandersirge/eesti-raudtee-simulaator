export const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/**
 * Where every sound goes: a limiter before the speakers, so loud moments together (the horn over
 * the clatter) are evened out rather than clipped.
 */
const outputs = new WeakMap<BaseAudioContext, AudioNode>();
export function output(context: BaseAudioContext): AudioNode {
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

/** 0..1, different every time (a small linear congruential generator). */
export function randomSource(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return (state >>> 8) / (1 << 24);
  };
}

/** A buffer playing through its own gain. */
export interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export interface VoiceOptions {
  /** 0..100, more to boost a quiet recording. */
  volume: number;
  pitch?: number;
  /** Where in the buffer to start, and how much of it to play (all of it by default). */
  offset?: number;
  seconds?: number;
  /** The part to repeat until the voice is stopped. */
  loop?: { loopStart: number; loopEnd: number };
  /** Where it goes: by default straight to the output. */
  through?: AudioNode;
}

/** Starts a buffer playing now; the voice clears itself away when it ends. */
export function startVoice(context: AudioContext, buffer: AudioBuffer, options: VoiceOptions): Voice {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = options.pitch ?? 1;
  if (options.loop) {
    source.loop = true;
    source.loopStart = options.loop.loopStart;
    source.loopEnd = options.loop.loopEnd;
  }
  const gain = context.createGain();
  gain.gain.setValueAtTime(options.volume / 100, context.currentTime);
  source.connect(gain).connect(options.through ?? output(context));
  source.addEventListener('ended', () => gain.disconnect());
  source.start(0, options.offset ?? 0, options.seconds);
  return { source, gain };
}

/** A low-pass that muffles what is played into it, on its way to the output. */
export function muffler(context: AudioContext, hz: number, q: number, destination: AudioNode = output(context)): AudioNode {
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = hz;
  filter.Q.value = q;
  filter.connect(destination);
  return filter;
}
