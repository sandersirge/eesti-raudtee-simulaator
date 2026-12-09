import { SegmentId, Track, turnoutGeometry } from '@raudtee/simulation';
import { AxleOffset, CarCount, EndBogieInset } from '../rendering/flirt/flirt-dimensions';

/** A wheelset running over a gap in a turnout: the switch points or the frog's nose. */
export interface TurnoutHit {
  /** How far behind the cab the wheelset is. */
  fromCabMeters: number;
  frog: boolean;
  /** Whether the route takes the turnout's diverging leg (where the flanges may scrape). */
  diverging: boolean;
}

/** Ground covered in one frame beyond this is a jump (a new run, a reversal), not running. */
const MaxStepMeters = 30;

/**
 * The axles of a FLIRT `lengthMeters` long, as distances from its front: an end bogie under
 * each cab and Jacobs bogies at the joints between the cars, each with two axles.
 */
export function flirtAxles(lengthMeters: number): number[] {
  const carLength = lengthMeters / CarCount;
  const bogies = [EndBogieInset, lengthMeters - EndBogieInset];
  for (let car = 1; car < CarCount; ++car) bogies.push(car * carLength);
  return bogies.flatMap((b) => [b - AxleOffset, b + AxleOffset]).sort((a, b) => a - b);
}

/**
 * Follows the player's wheelsets over the turnouts of its route: each wheelset clatters over the
 * switch points and the gap at the frog's nose.
 */
export class TurnoutPasses {
  private readonly turnouts: { points: number; nose: number; straight: SegmentId; diverging: SegmentId }[];
  private last: number[] | null = null;

  constructor(track: Track) {
    this.turnouts = turnoutGeometry(track).map((g) => ({
      points: g.pointsX,
      nose: g.xAt(g.nose),
      straight: g.straightLeg,
      diverging: g.divergingLeg,
    }));
  }

  /** Forget where the wheels were (a new run), so nothing fires on the next update. */
  reset(): void {
    this.last = null;
  }

  /** The wheelsets that ran over points or a frog since the last update. */
  update(train: { frontPositionMeters: number; direction: number; lengthMeters: number }, path: readonly SegmentId[]): TurnoutHit[] {
    const axles = flirtAxles(train.lengthMeters);
    const now = axles.map((offset) => train.frontPositionMeters - train.direction * offset);
    const before = this.last;
    this.last = now;
    const hits: TurnoutHit[] = [];
    for (const t of this.turnouts) {
      const straight = path.includes(t.straight);
      const diverging = path.includes(t.diverging);
      if (!straight && !diverging) continue;
      axles.forEach((offset, i) => {
        const x = now[i];
        const was = before?.[i];
        if (was === undefined || Math.abs(x - was) > MaxStepMeters || x === was) return;
        for (const [at, frog] of [
          [t.points, false],
          [t.nose, true],
        ] as const)
          if ((was - at) * (x - at) < 0 || x === at) hits.push({ fromCabMeters: offset, frog, diverging });
      });
    }
    return hits;
  }
}
