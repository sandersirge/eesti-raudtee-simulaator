import * as THREE from 'three';
import { Track } from '@raudtee/simulation';
import { Palette } from './palette';

/** Track cross-section (metres): ballast bed, sleepers and rails of 1520 mm gauge. */
const Ballast = { topWidth: 3.4, bottomWidth: 4.6, height: 0.35 };
const Sleeper = { length: 2.7, width: 0.26, height: 0.16, spacing: 0.6 };
const Rail = { halfGauge: 0.7975, headWidth: 0.075, height: 0.15 };
const RailBase = Ballast.height + Sleeper.height;
/** Chainage step of the track ribbons. */
const SampleStepMeters = 2;

/** A line in plan along the chainage, like a track segment's axis. */
interface Axis {
  startX: number;
  endX: number;
  lateralAt(x: number): number;
  lateralSlopeAt(x: number): number;
}

/** Points (x, z) along an axis with the unit normal (to the right) at each. */
function samples(segment: Axis): { x: number; z: number; nx: number; nz: number }[] {
  const result = [];
  const count = Math.max(1, Math.ceil((segment.endX - segment.startX) / SampleStepMeters));
  for (let i = 0; i <= count; ++i) {
    const x = segment.startX + ((segment.endX - segment.startX) * i) / count;
    const slope = segment.lateralSlopeAt(x);
    const length = Math.hypot(1, slope);
    result.push({ x, z: segment.lateralAt(x), nx: -slope / length, nz: 1 / length });
  }
  return result;
}

/**
 * A strip along the segment: for each profile point (offset to the right, height) a row of
 * vertices; consecutive profile points are joined by quads.
 */
function strip(segment: Axis, profile: readonly [number, number][]): THREE.BufferGeometry {
  const points = samples(segment);
  const positions: number[] = [];
  const indices: number[] = [];
  for (const p of points) {
    for (const [offset, height] of profile) positions.push(p.x + p.nx * offset, height, p.z + p.nz * offset);
  }
  const width = profile.length;
  for (let i = 0; i + 1 < points.length; ++i) {
    for (let j = 0; j + 1 < width; ++j) {
      const a = i * width + j;
      const b = a + width;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Ballast, sleepers and rails of every segment of the network. */
export function buildTrack(track: Track): THREE.Group {
  const group = new THREE.Group();
  const ballast = new THREE.MeshLambertMaterial({ color: Palette.ballast, side: THREE.DoubleSide });
  const railHead = new THREE.MeshStandardMaterial({ color: Palette.rail, metalness: 0.7, roughness: 0.35 });
  const railSide = new THREE.MeshLambertMaterial({ color: Palette.railSide, side: THREE.DoubleSide });
  const hb = Ballast.bottomWidth / 2;
  const ht = Ballast.topWidth / 2;
  for (const segment of track.segments) {
    group.add(new THREE.Mesh(strip(segment, [[-hb, 0.01], [-ht, Ballast.height], [ht, Ballast.height], [hb, 0.01]]), ballast));
    for (const side of [-1, 1]) {
      const c = side * Rail.halfGauge;
      const w = Rail.headWidth / 2;
      const top = RailBase + Rail.height;
      group.add(new THREE.Mesh(strip(segment, [[c - w, top], [c + w, top]]), railHead));
      group.add(new THREE.Mesh(strip(segment, [[c - w, RailBase], [c - w, top]]), railSide));
      group.add(new THREE.Mesh(strip(segment, [[c + w, top], [c + w, RailBase]]), railSide));
    }
  }

  // Sleepers, turned with the track on curves.
  const placements: THREE.Matrix4[] = [];
  const rotation = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (const segment of track.segments) {
    for (let x = segment.startX + Sleeper.spacing / 2; x < segment.endX; x += Sleeper.spacing) {
      rotation.setFromAxisAngle(up, -Math.atan(segment.lateralSlopeAt(x)));
      placements.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, Ballast.height + Sleeper.height / 2, segment.lateralAt(x)),
          rotation,
          new THREE.Vector3(1, 1, 1),
        ),
      );
    }
  }
  const sleepers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(Sleeper.width, Sleeper.height, Sleeper.length),
    new THREE.MeshLambertMaterial({ color: Palette.sleeper }),
    placements.length,
  );
  placements.forEach((m, i) => sleepers.setMatrixAt(i, m));
  group.add(sleepers);

  // Buffer stops at every dead end.
  const buffer = new THREE.MeshLambertMaterial({ color: Palette.bufferStop });
  track.segments.forEach((segment, id) => {
    const ends: number[] = [];
    if (segment.next === -1) ends.push(segment.endX);
    if (!track.segments.some((s) => s.next === id || s.nextReverse === id)) ends.push(segment.startX);
    for (const x of ends) {
      const stop = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 2.4), buffer);
      stop.position.set(x, RailBase + 0.6, segment.lateralAt(x));
      group.add(stop);
    }
  });
  return group;
}

/** Height of the rail tops above the ground, where the wheels run. */
export const RailTopHeight = RailBase + Rail.height;

/** Platform edge distance from the axis of the track it serves (1520 mm gauge). */
const PlatformEdgeMeters = 1.75;
/** Platform top above the ground. */
export const PlatformHeight = 1.1;
const SidePlatformWidth = 4;
const EdgeLineInset = 0.8;

/**
 * A platform between chainages, beside a track whose axis is at lateral(x): from `near` to `far`
 * metres off that axis (negative = to the left), with a yellow safety line along each track edge.
 */
function platform(
  from: number,
  to: number,
  lateral: (x: number) => number,
  near: number,
  far: number,
  edges: readonly number[],
): THREE.Group {
  const group = new THREE.Group();
  const segment: Axis = {
    startX: from,
    endX: to,
    lateralAt: lateral,
    lateralSlopeAt: (x) => lateral(x + 0.5) - lateral(x - 0.5),
  };
  const material = new THREE.MeshLambertMaterial({ color: Palette.platform, side: THREE.DoubleSide });
  const lo = Math.min(near, far);
  const hi = Math.max(near, far);
  group.add(new THREE.Mesh(strip(segment, [[lo, 0], [lo, PlatformHeight], [hi, PlatformHeight], [hi, 0]]), material));
  const line = new THREE.MeshBasicMaterial({ color: Palette.platformEdge, side: THREE.DoubleSide });
  for (const edge of edges) {
    const inner = edge + Math.sign(near + far - 2 * edge || 1) * EdgeLineInset;
    group.add(new THREE.Mesh(strip(segment, [[inner - 0.05, PlatformHeight + 0.01], [inner + 0.05, PlatformHeight + 0.01]]), line));
  }
  // Ends of the platform.
  for (const x of [from, to]) {
    const z = lateral(x) + (lo + hi) / 2;
    const end = new THREE.Mesh(new THREE.BoxGeometry(0.05, PlatformHeight, hi - lo), material);
    end.position.set(x, PlatformHeight / 2, z);
    group.add(end);
  }
  return group;
}

/** The island platforms of both stations and the side platform of the halt. */
export function buildPlatforms(track: Track): THREE.Group {
  const group = new THREE.Group();
  for (const station of track.stations) {
    // Between track 1 (on the main axis) and the station's second track, 9 m to station.side.
    const s = station.side;
    const second = track.segments.find(
      (seg) => seg !== track.segments[0] && seg.lateralAt((station.startMeters + station.endMeters) / 2) * s > 4,
    );
    const spacing = second ? Math.abs(second.lateralAt((station.startMeters + station.endMeters) / 2)) : 9;
    group.add(
      platform(station.startMeters, station.endMeters, (x) => track.mainLineLateralAt(x), s * PlatformEdgeMeters,
        s * (spacing - PlatformEdgeMeters), [s * PlatformEdgeMeters, s * (spacing - PlatformEdgeMeters)]),
    );
  }
  for (const halt of track.halts) {
    const s = halt.side;
    group.add(
      platform(halt.startMeters, halt.endMeters, (x) => track.mainLineLateralAt(x), s * PlatformEdgeMeters,
        s * (PlatformEdgeMeters + SidePlatformWidth), [s * PlatformEdgeMeters]),
    );
  }
  return group;
}
