import * as THREE from 'three';
import { layout, NoId, onCatenaryMast, Track } from '@raudtee/simulation';
import { beam, box, lambert, LocalGroundY, MeshBatch } from './geometry';
import { ChunkedInstances } from './chunked-instances';
import { RailTopHeight } from './track-mesh';

/** How far from the camera the lattice masts are drawn. */
const MastViewMeters = 2500;

// Dimensions in metres from the rail top, from the C++ render::catenary.
const SpanMeters = 55;
const CurvedSpanMeters = 27.5;
const CurvedSlope = 0.01;
const ObstacleClearanceMeters = 5;
const ObstacleShiftMeters = 6;
const CrossingClearanceMeters = 4;
const AirGapPlateGap = 0.02;
const AirGapPlateBottomY = 2.6;
const AirGapPlateHeight = 1.1;
const AirGapPlateWidth = 0.5;
const AirGapPlateThickness = 0.03;
const AirGapPlateBars = 5;
const AirGapWireOffset = 0.25;
const AirGapWireLift = 0.9;
const SectionInsulatorLength = 2.6;
const SectionInsulatorSize = 0.1;
const SectionSkidOffset = 0.15;
const SectionSkidSize = 0.045;
const SectionHornRise = 0.4;
const MessengerInsulatorLength = 1.8;
const MessengerInsulatorSheds = 10;
const MessengerShedSize = 0.22;
const MessengerRodSize = 0.06;
const SameTrackMeters = 0.05;
export const ContactWireY = 6.8;
const MessengerY = 8.3;
const MessengerSag = 0.35;
const Stagger = 0.25;
const DroppersPerSpan = 6;
const MastOffset = 3.5;
const MastTop = 9.8;
const MastHalfWidth = 0.2;
const ChordSize = 0.06;
const BattenSize = 0.035;
const DiagonalSize = 0.025;
const PanelHeight = 0.55;
const FoundationTopY = -0.35;
const FoundationSize = 0.7;
const CapThickness = 0.06;
const StayRise = 0.3;
const BracketLowY = 7;
const CantileverOverhang = 0.4;
const TubeSize = 0.06;
const InsulatorLength = 0.55;
const InsulatorSize = 0.11;
const ClampSize = 0.05;
const RegistrationY = 7.25;
const RegistrationSize = 0.045;
const SteadyArmReach = 0.8;
const SteadyArmSize = 0.03;
const FeederY = 9.5;
const FeederArmLength = 1.2;
const FeederArmSize = 0.07;

const Colors = {
  latticeSteel: 0x92989c,
  tube: 0xb0b4b6,
  insulator: 0x68422c,
  sectionInsulator: 0x3a3c3e,
  foundation: 0xaaa8a0,
  wire: 0x3d3f3e,
  plateBlack: 0x121212,
  plateWhite: 0xf0f0ec,
};

/**
 * Support positions along the whole line: a fixed grid, shorter spans where any track curves,
 * nudged clear of signals and signs. The air gap's masts and the masts carrying signs of the
 * overhead line are fixed points the spans lead up to; no mast stands in the neutral section.
 */
export function supportPositions(track: Track): number[] {
  const lineEnd = Math.max(...track.segments.map((s) => s.endX));
  const obstacles: number[] = [];
  const anchorSet = new Set<number>([layout.AirGapStartMeters, layout.AirGapEndMeters]);
  for (const signal of track.signals) obstacles.push(signal.positionMeters);
  for (const sign of track.signs) (onCatenaryMast(sign.kind) ? anchorSet.add(sign.positionMeters) : obstacles.push(sign.positionMeters));
  for (const signal of track.shuntingSignals) obstacles.push(signal.positionMeters);
  const anchors = [...anchorSet].sort((a, b) => a - b);
  for (const dx of [-CrossingClearanceMeters, 0, CrossingClearanceMeters]) obstacles.push(layout.LevelCrossingMeters + dx);
  for (const dx of [
    layout.BarrierSignalBeforeCrossingMeters,
    layout.BarrierSignalBeforeCrossingMeters + layout.BarrierWarningSignalMeters,
  ]) {
    obstacles.push(layout.LevelCrossingMeters - dx, layout.LevelCrossingMeters + dx);
  }
  for (let x = layout.NeutralSectionStartMeters; x < layout.NeutralSectionEndMeters; x += ObstacleClearanceMeters)
    obstacles.push(x);
  obstacles.push(layout.NeutralSectionEndMeters);
  const curved = (x: number) =>
    track.segments.some((segment) =>
      [x, x + SpanMeters * 0.5].some(
        (probe) =>
          probe >= segment.startX && probe <= segment.endX && Math.abs(segment.lateralSlopeAt(probe)) > CurvedSlope,
      ),
    );

  const positions: number[] = [];
  let nextAnchor = 0;
  for (let x = ObstacleShiftMeters; x < lineEnd; ) {
    const anchor = nextAnchor < anchors.length ? anchors[nextAnchor] : lineEnd + SpanMeters;
    if (x >= anchor - ObstacleClearanceMeters) x = anchor; // close enough: the fixed mast takes this one's place
    while (x !== anchor && obstacles.some((o) => Math.abs(o - x) < ObstacleClearanceMeters))
      x = Math.min(x + ObstacleShiftMeters, anchor);
    if (x >= lineEnd) break;
    positions.push(x);
    if (x === anchor) ++nextAnchor;
    const span = curved(x) ? CurvedSpanMeters : SpanMeters;
    const following = nextAnchor < anchors.length ? anchors[nextAnchor] : lineEnd + SpanMeters;
    const toAnchor = following - x;
    // Up to the next fixed mast in equal spans.
    if (toAnchor <= span * 2) x += toAnchor <= span + ObstacleClearanceMeters ? toAnchor : toAnchor * 0.5;
    else x += span;
  }
  return positions;
}

/**
 * Tracks at x (sorted, tracks at the same position merged) and the masts of a support there:
 * one on the left of single track, otherwise one outside each of the outermost tracks.
 */
interface SupportLayout {
  tracks: number[];
  leftMast: number;
  rightMast: number | null;
}

function supportLayout(track: Track, x: number): SupportLayout {
  const tracks = track.segments
    .filter((s) => x >= s.startX && x <= s.endX)
    .map((s) => s.lateralAt(x))
    .sort((a, b) => a - b)
    .filter((z, i, all) => i === 0 || Math.abs(z - all[i - 1]) >= SameTrackMeters);
  if (!tracks.length) return { tracks, leftMast: 0, rightMast: null };
  return {
    tracks,
    leftMast: tracks[0] - MastOffset,
    rightMast: tracks.length > 1 ? tracks[tracks.length - 1] + MastOffset : null,
  };
}

/** The mast a track hangs from: the nearer one. */
const mastFor = (support: SupportLayout, trackZ: number) =>
  support.rightMast !== null && Math.abs(trackZ - support.rightMast) < Math.abs(trackZ - support.leftMast)
    ? support.rightMast
    : support.leftMast;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Lattice mast at the origin: four corner chords, battens on every face, diagonals on two. */
export function latticeMast(steel: THREE.Material, foundation: THREE.Material): THREE.Group {
  const batch = new MeshBatch();
  const H = MastHalfWidth;
  batch.add(foundation, box(v(0, (FoundationTopY + LocalGroundY) / 2, 0), v(FoundationSize, FoundationTopY - LocalGroundY, FoundationSize)));
  for (const cx of [-H, H])
    for (const cz of [-H, H])
      batch.add(steel, box(v(cx, (FoundationTopY + MastTop) / 2, cz), v(ChordSize, MastTop - FoundationTopY, ChordSize)));
  const panels = Math.floor((MastTop - FoundationTopY) / PanelHeight);
  const panel = (MastTop - FoundationTopY) / panels;
  for (let i = 0; i <= panels; ++i) {
    const y = FoundationTopY + panel * i;
    for (const side of [-H, H]) {
      batch.add(steel, box(v(0, y, side), v(2 * H, BattenSize, BattenSize)));
      batch.add(steel, box(v(side, y, 0), v(BattenSize, BattenSize, 2 * H)));
    }
    if (i === panels) continue;
    const flip = i % 2 === 0 ? 1 : -1;
    for (const side of [-H, H]) batch.add(steel, beam(v(-H * flip, y, side), v(H * flip, y + panel, side), DiagonalSize));
  }
  batch.add(steel, box(v(0, MastTop + CapThickness / 2, 0), v(2 * H + ChordSize, CapThickness, 2 * H + ChordSize)));
  return batch.build();
}

/**
 * The overhead line after the C++ model: lattice masts with cantilevers, the feeder wire over
 * the mast tops, and per track the contact wire zig-zagging under the sagging messenger with
 * droppers. The air gap (joonis 85) has the two sections' wires side by side over one span, one
 * rising to its anchoring each way, and black and white plates on its masts (joonised 86-87);
 * the neutral section has section insulators in the contact wire and the messenger.
 */
export function buildCatenary(track: Track): THREE.Group {
  const group = new THREE.Group();
  group.position.y = RailTopHeight;
  const steel = lambert(Colors.latticeSteel);
  const foundationMaterial = lambert(Colors.foundation);
  const tube = lambert(Colors.tube);
  const insulator = lambert(Colors.insulator);
  const sectionInsulator = lambert(Colors.sectionInsulator);
  const plateBlack = lambert(Colors.plateBlack);
  const plateWhite = lambert(Colors.plateWhite);
  const batch = new MeshBatch();
  const wires: number[] = [];
  const line = (a: THREE.Vector3, b: THREE.Vector3) => wires.push(a.x, a.y, a.z, b.x, b.y, b.z);

  const supports = supportPositions(track);
  const masts: THREE.Vector2[] = [];

  const cantilever = (x: number, mastZ: number, trackZ: number, stagger: number) => {
    const s = trackZ >= mastZ ? 1 : -1; // towards the track
    const face = mastZ + s * MastHalfWidth;
    const tip = trackZ + s * CantileverOverhang;
    const stayY = MessengerY + StayRise;
    batch.add(tube, beam(v(x, stayY, face), v(x, stayY, tip), TubeSize));
    batch.add(tube, beam(v(x, BracketLowY, face), v(x, stayY, tip), TubeSize));
    batch.add(insulator, beam(v(x, stayY, face), v(x, stayY, face + s * InsulatorLength), InsulatorSize));
    const f = InsulatorLength / Math.hypot(tip - face, stayY - BracketLowY);
    batch.add(
      insulator,
      beam(v(x, BracketLowY, face), v(x, BracketLowY + (stayY - BracketLowY) * f, face + (tip - face) * f), InsulatorSize),
    );
    batch.add(tube, beam(v(x, stayY, trackZ), v(x, MessengerY, trackZ), ClampSize));
    const t = (RegistrationY - BracketLowY) / (stayY - BracketLowY);
    const startZ = face + (tip - face) * t;
    const wireZ = trackZ + stagger;
    const armZ = wireZ - s * SteadyArmReach;
    batch.add(tube, beam(v(x, RegistrationY, startZ), v(x, RegistrationY, armZ), RegistrationSize));
    batch.add(tube, beam(v(x, RegistrationY, armZ), v(x, ContactWireY, wireZ), SteadyArmSize));
  };

  // Black plate with white bars on the track side of a mast bounding the air gap: bars split
  // by a black upright on the face towards the gap's start, plain bars on the other.
  const airGapMarking = (x: number, z: number, splitTowardsWest: boolean) => {
    const cells = 2 * AirGapPlateBars + 1;
    const cell = AirGapPlateHeight / cells;
    batch.add(plateBlack, box(v(x, AirGapPlateBottomY + AirGapPlateHeight / 2, z), v(AirGapPlateThickness, AirGapPlateHeight, AirGapPlateWidth)));
    for (const faceSide of [-1, 1]) {
      const split = faceSide < 0 === splitTowardsWest;
      const fx = x + faceSide * (AirGapPlateThickness / 2 + 0.003);
      for (let i = 1; i < cells; i += 2) {
        const y = AirGapPlateBottomY + cell * (i + 0.5);
        if (split)
          for (const side of [-1, 1])
            batch.add(plateWhite, box(v(fx, y, z + side * AirGapPlateWidth * 0.22), v(0.002, cell, AirGapPlateWidth * 0.3)));
        else batch.add(plateWhite, box(v(fx, y, z), v(0.002, cell, AirGapPlateWidth * 0.76)));
      }
    }
  };

  // Masts, cantilevers and the feeder wire between mast tops.
  let previous: SupportLayout | null = null;
  let previousX = 0;
  supports.forEach((x, k) => {
    const support = supportLayout(track, x);
    if (support.tracks.length) {
      const stagger = k % 2 === 0 ? Stagger : -Stagger;
      const pairs: [number | null, number | null][] = [
        [support.leftMast, previous && previous.tracks.length ? previous.leftMast : null],
        [support.rightMast, previous ? previous.rightMast : null],
      ];
      for (const [mast, other] of pairs) {
        if (mast === null) continue;
        masts.push(new THREE.Vector2(x, mast));
        const s = mast === support.leftMast ? 1 : -1;
        if (x === layout.AirGapStartMeters || x === layout.AirGapEndMeters)
          airGapMarking(x, mast + s * (MastHalfWidth + AirGapPlateGap + AirGapPlateWidth / 2), x === layout.AirGapStartMeters);
        const armEnd = mast + s * FeederArmLength;
        batch.add(steel, beam(v(x, FeederY, mast), v(x, FeederY, armEnd), FeederArmSize));
        if (other !== null) line(v(previousX, FeederY, other + s * FeederArmLength), v(x, FeederY, armEnd));
      }
      const gapMast = x === layout.AirGapStartMeters || x === layout.AirGapEndMeters;
      for (const z of support.tracks)
        if (gapMast) for (const offset of [-AirGapWireOffset, AirGapWireOffset]) cantilever(x, mastFor(support, z), z, offset);
        else cantilever(x, mastFor(support, z), z, stagger);
    }
    previous = support;
    previousX = x;
  });

  // Wires per track segment, straight between supports.
  interface Point {
    x: number;
    z: number;
    offset: number; // stagger of the contact wire off the track axis
    lift: number; // above the normal wire heights
    messengerOffset: number;
  }
  const drawRun = (points: Point[]) => {
    for (let i = 0; i + 1 < points.length; ++i) {
      const a = points[i];
      const b = points[i + 1];
      const contact = (t: number) =>
        v(a.x + (b.x - a.x) * t, ContactWireY + a.lift + (b.lift - a.lift) * t, a.z + a.offset + (b.z + b.offset - a.z - a.offset) * t);
      const messenger = (t: number) =>
        v(
          a.x + (b.x - a.x) * t,
          MessengerY + a.lift + (b.lift - a.lift) * t - MessengerSag * 4 * t * (1 - t),
          a.z + a.messengerOffset + (b.z + b.messengerOffset - a.z - a.messengerOffset) * t,
        );
      line(contact(0), contact(1));
      for (let d = 0; d < DroppersPerSpan; ++d) {
        const t0 = d / DroppersPerSpan;
        const t1 = (d + 1) / DroppersPerSpan;
        line(messenger(t0), messenger(t1));
        if (d > 0) line(messenger(t0), contact(t0));
      }
      // Section insulators of the neutral section in this span.
      for (const at of [layout.NeutralSectionStartMeters, layout.NeutralSectionEndMeters]) {
        if (at < a.x || at >= b.x) continue;
        const t = (at - a.x) / (b.x - a.x);
        const dt = SectionInsulatorLength / (b.x - a.x);
        sectionInsulatorAt(contact(t - dt / 2), contact(t + dt / 2));
        const mt = MessengerInsulatorLength / (b.x - a.x);
        messengerInsulatorAt(messenger(t - mt / 2), messenger(t + mt / 2));
      }
    }
  };
  const sectionInsulatorAt = (from: THREE.Vector3, to: THREE.Vector3) => {
    batch.add(sectionInsulator, beam(from, to, SectionInsulatorSize));
    const run = to.x - from.x;
    for (const side of [-SectionSkidOffset, SectionSkidOffset]) {
      const a = v(from.x, from.y, from.z + side);
      const b = v(to.x, to.y, to.z + side);
      batch.add(tube, beam(a, b, SectionSkidSize));
      batch.add(tube, beam(a, v(a.x - run * 0.1, a.y + SectionHornRise * 0.4, a.z), SectionSkidSize));
      batch.add(tube, beam(b, v(b.x + run * 0.1, b.y + SectionHornRise * 0.4, b.z), SectionSkidSize));
    }
    for (const end of [from, to]) batch.add(tube, beam(end, v(end.x, end.y + SectionHornRise, end.z), SectionSkidSize));
  };
  const messengerInsulatorAt = (from: THREE.Vector3, to: THREE.Vector3) => {
    batch.add(sectionInsulator, beam(from, to, MessengerRodSize));
    for (let i = 0; i < MessengerInsulatorSheds; ++i) {
      const t = (i + 0.5) / MessengerInsulatorSheds;
      batch.add(sectionInsulator, box(from.clone().lerp(to, t), v(0.04, MessengerShedSize, MessengerShedSize)));
    }
  };
  // A wire run ending at a mast: its contact wire and messenger tied off to the mast top.
  const anchorAt = (last: Point) => {
    const mastZ = mastFor(supportLayout(track, last.x), last.z);
    const s = last.z >= mastZ ? 1 : -1;
    const mastFace = v(last.x, MessengerY + StayRise, mastZ + s * MastHalfWidth);
    line(v(last.x, ContactWireY + last.lift, last.z + last.offset), mastFace);
    line(v(last.x, MessengerY + last.lift, last.z + last.messengerOffset), mastFace);
    batch.add(insulator, beam(mastFace, v(last.x, mastFace.y, mastFace.z + s * InsulatorLength), InsulatorSize));
  };
  track.segments.forEach((segment) => {
    const deadEnd = segment.next === NoId && segment.nextReverse === NoId;
    const point = (x: number, offset: number): Point => ({ x, z: segment.lateralAt(x), offset, lift: 0, messengerOffset: 0 });
    const points: Point[] = [];
    if (segment.startX > 0) points.push(point(segment.startX, 0));
    supports.forEach((x, k) => {
      if (x > segment.startX && x < segment.endX) points.push(point(x, k % 2 === 0 ? Stagger : -Stagger));
    });
    if (!deadEnd) points.push(point(segment.endX, 0));

    const i = points.findIndex((p) => p.x === layout.AirGapStartMeters);
    if (i <= 0 || i + 2 >= points.length) {
      drawRun(points);
      return;
    }
    // The air gap: the western section's wire comes over the gap span beside the eastern one,
    // rises and is anchored at the next mast; the eastern section's wire starts at the mast
    // before the gap, comes down and runs on.
    const west = points.slice(0, i + 3).map((p) => ({ ...p }));
    const east = points.slice(i - 1).map((p) => ({ ...p }));
    for (let k = i; k < i + 3; ++k) west[k].offset = west[k].messengerOffset = AirGapWireOffset;
    west[i + 2].lift = AirGapWireLift;
    for (let k = 0; k < 3; ++k) east[k].offset = east[k].messengerOffset = -AirGapWireOffset;
    east[0].lift = AirGapWireLift;
    drawRun(west);
    drawRun(east);
    anchorAt(west[west.length - 1]);
    anchorAt(east[0]);
  });

  batch.build(group);
  const wireGeometry = new THREE.BufferGeometry();
  wireGeometry.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  group.add(new THREE.LineSegments(wireGeometry, new THREE.LineBasicMaterial({ color: Colors.wire })));

  // One lattice mast geometry, instanced at every mast.
  const mast = latticeMast(steel, foundationMaterial);
  const placed = masts.map((at) => new THREE.Matrix4().makeTranslation(at.x, 0, at.y));
  for (const child of mast.children as THREE.Mesh[])
    group.add(new ChunkedInstances(child.geometry, child.material as THREE.Material, placed, MastViewMeters, 500));
  return group;
}
