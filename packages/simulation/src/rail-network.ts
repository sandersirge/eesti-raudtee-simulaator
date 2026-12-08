import { BlockSignalling } from './block-signalling';
import { ClosedEndSearchMarginMeters } from './constants';
import { Interlocking } from './interlocking';
import { Direction, NoId, SegmentId, Track, TrackPath, TrackSection } from './track';
import { Train } from './train';

/**
 * The fixed plant every part of a run works on: the track, the turnouts' positions, the track
 * circuits, the interlocking and the signals. RailwaySimulation owns it; the dispatcher and the
 * traffic train's driver only see this.
 */
export interface RailNetwork {
  readonly track: Track;
  readonly turnouts: boolean[];
  readonly sectionOccupancy: boolean[];
  readonly interlocking: Interlocking;
  readonly signalling: BlockSignalling;
}

/** How far x lies ahead of the train's front in its travel direction (negative: behind). */
export const distanceAhead = (train: Train, x: number): number => (x - train.frontPositionMeters) * train.direction;

/** The choice-th route (0 = straight on, 1 = diverging) starting at a signal, or NoId. */
export function routeFrom(track: Track, signal: number, choice: number): number {
  let found = 0;
  for (let i = 0; i < track.routes.length; ++i) if (track.routes[i].fromSignal === signal && found++ === choice) return i;
  return NoId;
}

/** Does the train (on its path) cover any part of the section? */
export function covers(track: Track, train: Train, path: TrackPath, section: TrackSection): boolean {
  const low = Math.min(train.rearPositionMeters, train.frontPositionMeters);
  const high = Math.max(train.rearPositionMeters, train.frontPositionMeters);
  return section.ranges.some((range) => {
    if (!path.includes(range.segment)) return false;
    const s = track.segments[range.segment];
    return Math.min(high, s.endX, range.toX) > Math.max(low, s.startX, range.fromX);
  });
}

/** The first signal ahead of the train's front on its path (signals.length before a closed end). */
export function nextSignalIndex(network: RailNetwork, path: TrackPath, train: Train): number {
  return network.signalling.nextSignalAhead(path, train.frontPositionMeters, network.turnouts, train.direction);
}

/** Extends a path through the turnouts up to frontX and drops segments behind rearX. */
export function advancePath(network: RailNetwork, path: SegmentId[], frontX: number, rearX: number, direction: Direction): void {
  if (path.length === 0) return;
  const { track, turnouts } = network;
  const segments = track.segments;
  const beyondFront = (s: SegmentId) => (direction > 0 ? frontX > segments[s].endX : frontX < segments[s].startX);
  const behindRear = (s: SegmentId) => (direction > 0 ? segments[s].endX <= rearX : segments[s].startX >= rearX);
  while (beyondFront(path[path.length - 1])) {
    const next = track.next(path[path.length - 1], turnouts, direction);
    if (next === NoId) break;
    path.push(next);
  }
  while (path.length > 1 && behindRear(path[0])) path.shift();
}

/**
 * Furthest a train at frontX may move before a closed end (a buffer stop, or a trailing turnout
 * set against it), looking at most `distance` ahead.
 */
export function limitToClosedEnd(network: RailNetwork, path: TrackPath, frontX: number, distance: number, direction: Direction): number {
  const { track, turnouts } = network;
  const end = track.walk(track.segmentAt(path, frontX), frontX, turnouts, () => true, distance + ClosedEndSearchMarginMeters, direction);
  const limit = frontX + direction * distance;
  if ((end.closed || end.trailingAgainst) && (limit - end.x) * direction > 0) return end.x;
  return limit;
}
