// Ported from the C++ tests (networkFollowsTurnouts, westboundWalking, deadEndsAreBufferStops,
// signalNamesFollowJuhend43, tracksideSigns*, turnoutGeometryIsConsistent).
import { describe, expect, it } from 'vitest';
import { LineSpeedKmh } from './constants';
import * as layout from './layout';
import { SignalType } from './signal';
import {
  Direction,
  Eastbound,
  NoId,
  SegmentId,
  SignKind,
  Track,
  TurnoutPositions,
  WalkEnd,
  WalkPiece,
  Westbound,
} from './track';
import { TurnoutDimensions, turnoutGeometry } from './turnout-geometry';

const turnouts = (t1 = false, t2 = false, t3 = false, t4 = false): TurnoutPositions => [t1, t2, t3, t4];

const walkSegments = (
  track: Track,
  from: SegmentId,
  x: number,
  positions: TurnoutPositions,
  direction: Direction,
): { visited: SegmentId[]; end: WalkEnd } => {
  const visited: SegmentId[] = [];
  const end = track.walk(from, x, positions, (piece) => (visited.push(piece.segment), true), 1e9, direction);
  return { visited, end };
};

const track = new Track();
const pea = track.segmentNamed('pea');
const one = track.segmentNamed('1');
const two = track.segmentNamed('2');
const throat = track.segmentNamed('idapea');
const line = track.segmentNamed('liin');
const branch = track.segmentNamed('haru');
const m1 = track.segmentNamed('M1');
const m2 = track.segmentNamed('M2');

describe('Track', () => {
  it('follows the turnouts eastbound', () => {
    expect(track.turnouts.length).toBe(4);
    expect(track.following(pea, turnouts())).toBe(one);
    expect(track.following(pea, turnouts(true))).toBe(two);
    expect(track.following(throat, turnouts())).toBe(line);
    expect(track.following(throat, turnouts(false, false, true))).toBe(branch);
    expect(track.following(line, turnouts())).toBe(m1);
    expect(track.following(line, turnouts(false, false, false, true))).toBe(m2);
    expect(track.following(branch, turnouts())).toBe(NoId); // buffer stop
    expect(track.following(m1, turnouts())).toBe(NoId);
    expect(track.following(m2, turnouts())).toBe(NoId);
    expect(track.lengthMeters).toBeCloseTo(layout.TerminusEndMeters, 2);

    // Trailing turnout 2 must be set for the track a train comes from.
    expect(track.canLeave(one, turnouts())).toBe(true);
    expect(track.canLeave(two, turnouts())).toBe(false);
    expect(track.canLeave(two, turnouts(false, true))).toBe(true);
    expect(track.canLeave(one, turnouts(false, true))).toBe(false);

    // Walking from the start over the loop and onto the branch ends at the buffer stop.
    let walked = walkSegments(track, pea, 0, turnouts(true, true, true), Eastbound);
    expect(walked.end.closed).toBe(true);
    expect(walked.end.x).toBeCloseTo(2200, 2);
    expect(walked.visited).toEqual([pea, two, throat, branch]);
    // ... along the line into Metsaküla track 2 it ends at the terminus buffers.
    walked = walkSegments(track, line, 3500, turnouts(false, false, false, true), Eastbound);
    expect(walked.end.closed).toBe(true);
    expect(walked.end.x).toBeCloseTo(10350, 2);
    expect(walked.visited).toEqual([line, m2]);
    // ... and a loop exit with turnout 2 set for track 1 stops at the turnout.
    const blocked = track.walk(two, 700, turnouts(), () => true);
    expect(blocked.trailingAgainst).toBe(true);
    expect(blocked.x).toBeCloseTo(1020, 2);

    // The loop lies 9 m to the far side between its turnout curves; paths pick the right track.
    expect(track.segments[two].lateralAt(700)).toBeCloseTo(-9, 2);
    expect(track.segments[two].lateralAt(400)).toBeCloseTo(0, 2);
    expect(track.lateralAt([pea, two], 700)).toBeCloseTo(-9, 2);
    expect(track.lateralAt([pea, one], 700)).toBeCloseTo(0, 2);
    expect(track.segments[m2].lateralAt(9900)).toBeCloseTo(9, 2);
    expect(track.segmentAt([pea, one], 400)).toBe(one); // the later segment at a joint
  });

  it('walks westbound', () => {
    // Out of Metsaküla: turnout 4 trails westbound and must be set for the track left.
    expect(track.next(m1, turnouts(), Westbound)).toBe(line);
    expect(track.next(m2, turnouts(false, false, false, true), Westbound)).toBe(line);
    expect(track.canLeave(m1, turnouts(), Westbound)).toBe(true);
    expect(track.canLeave(m1, turnouts(false, false, false, true), Westbound)).toBe(false);
    expect(track.canLeave(m2, turnouts(), Westbound)).toBe(false);
    expect(track.canLeave(m2, turnouts(false, false, false, true), Westbound)).toBe(true);
    // Line and branch both join at turnout 3.
    expect(track.next(line, turnouts(), Westbound)).toBe(throat);
    expect(track.next(branch, turnouts(false, false, true), Westbound)).toBe(throat);
    expect(track.canLeave(branch, turnouts(), Westbound)).toBe(false);
    expect(track.canLeave(branch, turnouts(false, false, true), Westbound)).toBe(true);
    expect(track.canLeave(line, turnouts(false, false, true), Westbound)).toBe(false);
    // Turnout 2 faces westbound: its position picks the station track.
    expect(track.next(throat, turnouts(), Westbound)).toBe(one);
    expect(track.next(throat, turnouts(false, true), Westbound)).toBe(two);
    expect(track.canLeave(throat, turnouts(), Westbound)).toBe(true);
    // Turnout 1 trails westbound.
    expect(track.next(one, turnouts(), Westbound)).toBe(pea);
    expect(track.next(two, turnouts(true), Westbound)).toBe(pea);
    expect(track.canLeave(two, turnouts(), Westbound)).toBe(false);
    expect(track.canLeave(two, turnouts(true), Westbound)).toBe(true);
    expect(track.next(pea, turnouts(), Westbound)).toBe(NoId); // western buffer stop

    // From Metsaküla track 1 all the way to the western buffer stop.
    const pieces: WalkPiece[] = [];
    const end = track.walk(m1, 10150, turnouts(), (p) => (pieces.push(p), true), 1e9, Westbound);
    expect(end.closed).toBe(true);
    expect(end.x).toBeCloseTo(0, 2);
    for (const p of pieces) {
      expect(p.direction).toBe(Westbound);
      expect(p.toX).toBeLessThan(p.fromX);
    }
    expect(pieces.map((p) => p.segment)).toEqual([m1, line, throat, one, pea]);
    expect(pieces[0].fromX).toBeCloseTo(10150, 2);
    expect(pieces[0].toX).toBeCloseTo(9600, 2);

    // From M2 with turnout 4 normal: stopped at the trailing turnout.
    const blocked = walkSegments(track, m2, 10150, turnouts(), Westbound).end;
    expect(blocked.trailingAgainst).toBe(true);
    expect(blocked.closed).toBe(false);
    expect(blocked.x).toBeCloseTo(9600, 2);

    // A westbound path lists M1 first and liin last: at the joint the later (liin) counts.
    expect(track.segmentAt([m1, line], 9600)).toBe(line);
    expect(track.segmentAt([m1, line], 9800)).toBe(m1);
  });

  it('ends at buffer stops', () => {
    const cases: [string, number, TurnoutPositions, Direction, number][] = [
      ['1', 700, turnouts(), Westbound, 0],
      ['liin', 1500, turnouts(), Eastbound, 10350],
      ['liin', 1500, turnouts(false, false, false, true), Eastbound, 10350],
      ['idapea', 1030, turnouts(false, false, true), Eastbound, 2200],
    ];
    for (const [segment, x, positions, direction, endX] of cases) {
      const { end } = walkSegments(track, track.segmentNamed(segment), x, positions, direction);
      expect(end.closed).toBe(true);
      expect(end.trailingAgainst).toBe(false);
      expect(end.x).toBeCloseTo(endX, 2);
    }
  });

  it('names signals as in juhend 4.3', () => {
    const isNumber = (name: string) => /^\d+$/.test(name);
    for (const s of track.signals) {
      expect(s.name).not.toBe('');
      if (isNumber(s.name)) {
        expect(s.type).toBe(SignalType.Block);
        expect(Number(s.name) % 2).toBe(s.direction === Eastbound ? 1 : 0);
      } else {
        expect(s.type).not.toBe(SignalType.Block);
        expect(s.name[0]).toBe(s.direction === Eastbound ? 'A' : 'B');
      }
    }
    for (const direction of [Eastbound, Westbound]) {
      // Block signals in travel order.
      const blocks = track.signals
        .filter((s) => s.type === SignalType.Block && s.direction === direction)
        .sort((l, r) => (l.positionMeters - r.positionMeters) * direction);
      expect(blocks.length).toBe(layout.EastboundBlockSignals.length);
      for (let k = 0; k + 1 < blocks.length; ++k) {
        expect(Number(blocks[k].name)).toBe(Number(blocks[k + 1].name) + 2);
        expect(blocks[k].beforeEntry).toBe(false);
        expect(Math.abs(blocks[k + 1].positionMeters - blocks[k].positionMeters)).toBeCloseTo(layout.BlockLengthMeters, 2);
      }
      const last = blocks[blocks.length - 1];
      expect(last.beforeEntry).toBe(true);
      expect(last.name).toBe(direction === Eastbound ? '1' : '2');
    }
    // Route names are unique even though signal names repeat between the stations.
    const names = track.routes.map((r) => r.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('keeps the trackside signs consistent', () => {
    let previous = -1;
    let speedSigns = 0;
    for (const sign of track.signs) {
      expect(sign.positionMeters).toBeGreaterThanOrEqual(previous);
      expect(sign.positionMeters).toBeLessThanOrEqual(track.lengthMeters);
      expect(sign.text).not.toBe('');
      previous = sign.positionMeters;
      if (sign.kind === SignKind.SpeedLimit) {
        ++speedSigns;
        expect(Number(sign.text)).toBe(LineSpeedKmh);
      }
    }
    expect(speedSigns).toBeGreaterThan(0);
  });

  it('stands the trackside signs clear of the tracks', () => {
    let foulingPosts = 0;
    for (const sign of track.signs) {
      if (sign.kind === SignKind.StationName || sign.kind === SignKind.CatenaryEnd) continue;
      const z = track.signLateral(sign);
      let required = layout.SignClearanceMeters;
      if (sign.kind === SignKind.FoulingPost) required = 2;
      else if (sign.kind === SignKind.FirstCarStop) required = layout.PlatformSignClearanceMeters;
      const tracks = track.segments
        .filter((s) => sign.positionMeters >= s.startX && sign.positionMeters <= s.endX)
        .map((s) => s.lateralAt(sign.positionMeters));
      for (const trackZ of tracks) expect(Math.abs(z - trackZ)).toBeGreaterThanOrEqual(required);
      if (sign.kind === SignKind.FoulingPost) {
        ++foulingPosts;
        expect(tracks.length).toBeGreaterThanOrEqual(2);
      }
    }
    expect(foulingPosts).toBe(4);
  });

  it('builds consistent turnout geometry', () => {
    const T = TurnoutDimensions;
    const geometry = turnoutGeometry(track);
    expect(geometry.length).toBe(track.turnouts.length);
    for (const g of geometry) {
      expect(g.bladeEnd).toBeLessThan(g.throat);
      expect(g.throat).toBeLessThan(g.nose);
      expect(g.nose).toBeLessThan(g.zoneEnd);
      // A real 1/11 turnout has its frog some 25-35 m from the points.
      expect(g.nose).toBeGreaterThan(20);
      expect(g.nose).toBeLessThan(45);
      const gap = (d: number) => g.side * (g.divergingInnerRail(track, d) - g.straightInnerRail(track, d));
      expect(gap(0)).toBeLessThan(0); // each inner rail lies against the opposite stock rail
      expect(Math.abs(gap(g.throat) + T.FlangewayPitchMeters)).toBeLessThan(0.001);
      expect(Math.abs(gap(g.nose) - T.NoseWidthMeters)).toBeLessThan(0.001);
      expect(Math.abs(g.divergingAxis(track, g.zoneEnd) - g.straightAxis(track, g.zoneEnd))).toBeGreaterThanOrEqual(
        T.OwnSleepersSeparationMeters - 0.001,
      );
    }
    expect(geometry.map((g) => g.direction)).toEqual([1, -1, 1, 1]); // facing, trailing, facing, facing
  });
});
