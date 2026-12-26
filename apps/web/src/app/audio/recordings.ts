/** Recordings in public/sounds that replace generated sounds (see public/sounds/README.md). */
export const Recordings = [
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
export type RecordingName = (typeof Recordings)[number];

/** Where the steady part of each recording loops, and where its recorded release begins. */
export const HornRecordings = {
  horn_high: { loopStart: 0.4850113, loopEnd: 0.8254195, releaseAt: 0.843 },
  horn_low: { loopStart: 0.4253741, loopEnd: 0.5644898, releaseAt: 0.5644898 },
} as const;
/** The steady part of the beep, looped while it sounds (whole cycles of every harmonic). */
export const BeepRecording = { loopStart: 0.04, loopEnd: 0.2536735 } as const;

/** Loads a recording; null when it is missing or cannot be decoded (the generated sound stays). */
export async function loadRecording(context: BaseAudioContext, name: RecordingName): Promise<AudioBuffer | null> {
  try {
    const response = await fetch(`sounds/${name}.ogg`);
    return response.ok ? await context.decodeAudioData(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
