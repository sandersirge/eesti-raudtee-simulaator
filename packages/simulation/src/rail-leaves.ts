import { Random } from './random';
import { Weather } from './weather';

/**
 * Autumn leaves on the rail: the wheels crush them into a slippery black film, and there the grip
 * is a fraction of what it is elsewhere, worst when wet. Railways publish these stretches as
 * low-adhesion sites; the driver brakes early for them and sands.
 */
export interface LeafPatch {
  fromX: number;
  toX: number;
}

/** The grip on the leaf film, as a share of the grip of the rail around it. */
export const LeafGripShare = 0.25;

/** How often a random run is in the leaf-fall season, and its patches. */
const LeafSeasonChance = 0.3;
const MinPatches = 2;
const MaxPatches = 5;
const MinPatchMeters = 40;
const MaxPatchMeters = 160;
/** Patches keep at least this far apart. */
const MinGapMeters = 300;

/** No leaves on snow (winter) and none in frost on bare trees. */
const leafSeason = (weather: Weather) => weather !== Weather.Snow && weather !== Weather.Frost;

/**
 * The leaf patches of a run, drawn from its seed (with their own random sequence, so the other
 * draws of the run do not change) between from and to. Often none at all.
 */
export function drawLeafPatches(seed: number, weather: Weather, fromX: number, toX: number): LeafPatch[] {
  const rng = new Random((seed ^ 0x5eaf1ea) >>> 0);
  if (!leafSeason(weather) || rng.next() >= LeafSeasonChance) return [];
  const patches: LeafPatch[] = [];
  const count = rng.integer(MinPatches, MaxPatches);
  for (let tries = 0; patches.length < count && tries < 40; ++tries) {
    const length = rng.uniform(MinPatchMeters, MaxPatchMeters);
    const from = rng.uniform(fromX, toX - length);
    const patch = { fromX: from, toX: from + length };
    if (patches.every((p) => patch.toX + MinGapMeters < p.fromX || p.toX + MinGapMeters < patch.fromX)) patches.push(patch);
  }
  return patches.sort((a, b) => a.fromX - b.fromX);
}

/** The share (0-1) of the stretch from..to that lies on leaves. */
export function leafShare(patches: readonly LeafPatch[], fromX: number, toX: number): number {
  const low = Math.min(fromX, toX);
  const high = Math.max(fromX, toX);
  if (high <= low) return 0;
  let covered = 0;
  for (const p of patches) covered += Math.max(0, Math.min(high, p.toX) - Math.max(low, p.fromX));
  return Math.min(1, covered / (high - low));
}
