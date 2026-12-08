// Rail-level layout of a turnout, as built for 1520 mm gauge (e.g. type P65 1/11), ported from
// TurnoutGeometry.hpp / .cpp. Distances d are measured along the legs from the switch points.
// With "side" the side the diverging leg lies on: stock rails are the outer rails of both legs;
// switch blades run 0..BladeLength; closure rails lead to the frog throat, where the two inner
// rails come within a flangeway of each other; then the V-shaped nose with wing rails, and check
// rails inside both outer rails opposite the frog. Long sleepers carry both legs up to zoneEnd.
import { NoId, SegmentId, Track, TurnoutId } from './track';

export const TurnoutDimensions = {
  RailCenterOffsetMeters: 0.7975, // gauge 1520 mm + half head width
  BladeLengthMeters: 8.3,
  BladeOpeningMeters: 0.13,
  /** Rail head width plus flangeway: running rail to wing / check rail, centre to centre. */
  FlangewayPitchMeters: 0.12,
  NoseWidthMeters: 0.03, // blunt tip of the V
  WingPastNoseMeters: 1.6,
  WingFlareLengthMeters: 0.6,
  WingFlareMeters: 0.12,
  CheckRailBeforeNoseMeters: 3.0,
  CheckRailPastNoseMeters: 2.0,
  CheckRailFlareLengthMeters: 0.5,
  CheckRailFlareMeters: 0.06,
  /** Tracks this far apart (axis to axis) can have sleepers of their own. */
  OwnSleepersSeparationMeters: 2.9,
} as const;

export class TurnoutGeometry {
  turnout: TurnoutId = NoId;
  pointsX = 0;
  /** +1: legs run towards larger x (facing), -1: trailing. */
  direction = 1;
  straightLeg: SegmentId = NoId;
  divergingLeg: SegmentId = NoId;
  /** Lateral side the diverging leg lies on. */
  side = 1;
  // Distances from the points along the legs.
  bladeEnd: number = TurnoutDimensions.BladeLengthMeters;
  throat = 0; // frog throat: the inner rails a flangeway apart
  nose = 0; // nose of the frog
  zoneEnd = 0; // end of the long sleepers

  xAt(d: number): number {
    return this.pointsX + this.direction * d;
  }
  straightAxis(track: Track, d: number): number {
    return track.segments[this.straightLeg].lateralAt(this.xAt(d));
  }
  divergingAxis(track: Track, d: number): number {
    return track.segments[this.divergingLeg].lateralAt(this.xAt(d));
  }
  /** Inner (frog-side) rails of both legs. */
  straightInnerRail(track: Track, d: number): number {
    return this.straightAxis(track, d) + this.side * TurnoutDimensions.RailCenterOffsetMeters;
  }
  divergingInnerRail(track: Track, d: number): number {
    return this.divergingAxis(track, d) - this.side * TurnoutDimensions.RailCenterOffsetMeters;
  }
}

/** Geometry of every turnout of the track, in turnout order. */
export function turnoutGeometry(track: Track): TurnoutGeometry[] {
  const T = TurnoutDimensions;
  const segments = track.segments;
  return track.turnouts.map((turnout, t) => {
    const g = new TurnoutGeometry();
    g.turnout = t;
    g.pointsX = turnout.x;
    for (const segment of segments) {
      if (segment.facingTurnout === t) {
        g.direction = 1;
        g.straightLeg = segment.next;
        g.divergingLeg = segment.nextReverse;
      }
    }
    if (g.straightLeg === NoId) {
      g.direction = -1;
      segments.forEach((segment, s) => {
        if (segment.trailingTurnout !== t) return;
        if (segment.trailingNeedsReverse) g.divergingLeg = s;
        else g.straightLeg = s;
      });
    }
    if (g.straightLeg === NoId || g.divergingLeg === NoId) throw new Error(`Turnout ${turnout.name} has no legs`);

    // How far the legs run side by side away from the points.
    const a = segments[g.straightLeg];
    const b = segments[g.divergingLeg];
    const legLength = g.direction > 0 ? Math.min(a.endX, b.endX) - g.pointsX : g.pointsX - Math.max(a.startX, b.startX);
    const separation = (d: number) => Math.abs(g.divergingAxis(track, d) - g.straightAxis(track, d));
    // Near the points the legs move apart steadily (further on they may run parallel or come
    // together again, like the station loop): search only up to where they are well apart.
    let searchEnd = 0;
    while (searchEnd < legLength && separation(searchEnd) < 2 * T.OwnSleepersSeparationMeters) {
      searchEnd = Math.min(legLength, searchEnd + 1);
    }
    g.side = g.divergingAxis(track, searchEnd) >= g.straightAxis(track, searchEnd) ? 1 : -1;
    const distanceAt = (wanted: number) => {
      let lo = 0;
      let hi = searchEnd;
      for (let i = 0; i < 50; ++i) {
        const mid = (lo + hi) * 0.5;
        if (separation(mid) < wanted) lo = mid;
        else hi = mid;
      }
      return (lo + hi) * 0.5;
    };
    const crossing = 2 * T.RailCenterOffsetMeters; // inner rails meet here
    g.throat = distanceAt(crossing - T.FlangewayPitchMeters);
    g.nose = distanceAt(crossing + T.NoseWidthMeters);
    g.zoneEnd = distanceAt(T.OwnSleepersSeparationMeters);
    return g;
  });
}
