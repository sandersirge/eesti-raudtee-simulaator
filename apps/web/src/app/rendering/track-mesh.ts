import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Track, TurnoutDimensions, TurnoutGeometry, turnoutGeometry } from '@raudtee/simulation';
import { ChunkedInstances } from './chunked-instances';
import { Palette } from './palette';
import { ballastTexture, concreteTexture, railSteelTexture } from './track-textures';

/** Height of the rail tops above the ground, where the wheels run. */
export const RailTopHeight = 0.66;

// Broad gauge (1520 mm) on concrete sleepers, after the C++ render::track; heights in metres
// from the rail top.
const Dims = {
  ballastTopY: -0.24,
  ballastTopHalfWidth: 1.85,
  ballastToeHalfWidth: 2.95,
  ballastToeLift: 0.02,
  ballastTileMeters: 2.2,
  sleeperSpacing: 0.55, // ~1840 sleepers per km
  sleeperCenterY: -0.27,
  sleeperAlong: 0.28,
  sleeperHeight: 0.2,
  sleeperAcross: 2.75,
  railCenter: TurnoutDimensions.RailCenterOffsetMeters,
  railTileMeters: 0.6,
  headWidth: 0.075,
  webWidth: 0.018,
} as const;
const GroundY = -RailTopHeight;
/** A curved rail or ballast edge may leave its chord by this much between samples. */
const CurveTolerance = 0.003;
const MaxPieceMeters = 40;
/** How far from the camera sleepers and their fastenings are drawn (beyond, the ballast texture reads as track). */
const SleeperViewMeters = 1000;
const FasteningViewMeters = 150;
/** Length of the pieces the ballast and rails are cut into for culling. */
const SurfacePieceMeters = 250;

// Turnout details (C++ render::turnout_parts and turnout_indicator).
const Parts = {
  sampleMeters: 0.5,
  bladeTipInset: 0.075,
  bladeTipWidth: 0.012,
  bladePlaningLength: 5.5,
  pointMachineAt: 0.6,
  pointMachineFromAxis: 2.2,
  pointMachineSize: new THREE.Vector3(0.6, 0.42, 0.9),
  pointMachineY: -0.06,
  rodY: -0.17,
  rodSize: 0.045,
  stretcherAt: [0.25, 2.2],
} as const;
const Indicator = {
  beforePoints: 1.2,
  fromAxis: 2.9,
  postTop: 0.85,
  postSize: 0.07,
  lanternY: 1.0,
  lanternLength: 0.3,
  lanternNarrow: 0.13,
  lanternHeight: 0.3,
  yellowGlassRadius: 0.08,
} as const;

type RailPart = 'head' | 'web' | 'foot';
/**
 * The R65 rail section from the left foot edge over the head to the right foot edge: offset
 * across the rail, height from the rail top. The segment between the two top corners is the
 * polished running surface.
 */
const RailProfile: readonly [number, number, RailPart][] = [
  [-0.075, -0.17, 'foot'],
  [-0.075, -0.158, 'foot'],
  [-0.02, -0.143, 'foot'],
  [-0.009, -0.128, 'web'],
  [-0.009, -0.07, 'web'],
  [-0.0375, -0.052, 'head'],
  [-0.0375, -0.009, 'head'],
  [-0.03, 0, 'head'],
  [0.03, 0, 'head'],
  [0.0375, -0.009, 'head'],
  [0.0375, -0.052, 'head'],
  [0.009, -0.07, 'web'],
  [0.009, -0.128, 'web'],
  [0.02, -0.143, 'foot'],
  [0.075, -0.158, 'foot'],
  [0.075, -0.17, 'foot'],
];
const RunningSurfaceEdge = 7;
const RailFootY = -0.17;

interface PlanPoint {
  x: number;
  z: number;
}

/** Points along x0..x1 of a course in plan, closer together where it curves. */
function course(lateral: (x: number) => number, x0: number, x1: number): PlanPoint[] {
  const points: PlanPoint[] = [{ x: x0, z: lateral(x0) }];
  const split = (a: number, b: number, za: number, zb: number) => {
    const m = (a + b) / 2;
    const zm = lateral(m);
    if (b - a > MaxPieceMeters || (b - a > 0.5 && Math.abs(zm - (za + zb) / 2) > CurveTolerance)) {
      split(a, m, za, zm);
      split(m, b, zm, zb);
    } else points.push({ x: b, z: zb });
  };
  if (x1 > x0) split(x0, x1, points[0].z, lateral(x1));
  return points;
}

/** Collects triangles with UVs for one material. */
class Surface {
  readonly positions: number[] = [];
  readonly uvs: number[] = [];
  readonly colors: number[] = [];
  /** Where along the line each quad is, to cut the surface into pieces. */
  private readonly quadX: number[] = [];

  quad(a: number[], b: number[], c: number[], d: number[], uv: number[][], shade = 1): void {
    this.quadX.push(a[0]);
    for (const [p, t] of [
      [a, uv[0]],
      [b, uv[1]],
      [c, uv[2]],
      [a, uv[0]],
      [c, uv[2]],
      [d, uv[3]],
    ] as const) {
      this.positions.push(p[0], p[1], p[2]);
      this.uvs.push(t[0], t[1]);
      this.colors.push(shade, shade, shade);
    }
  }

  /** `shared`: indexed (worth it for the fixed track; the blades are rebuilt while they move). */
  geometry(shared = true): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeVertexNormals();
    // Indexed after the flat normals are in: corners shared by faces of the same plane are stored
    // once, so the GPU shades them once.
    return shared ? mergeVertices(geometry) : geometry;
  }

  /**
   * The surface cut into pieces `pieceMeters` long, so each is culled on its own when out of view
   * (the whole network as one mesh would always be drawn whole).
   */
  pieces(material: THREE.Material, pieceMeters = SurfacePieceMeters): THREE.Mesh[] {
    const byPiece = new Map<number, Surface>();
    this.quadX.forEach((x, q) => {
      const key = Math.floor(x / pieceMeters);
      let piece = byPiece.get(key);
      if (!piece) byPiece.set(key, (piece = new Surface()));
      piece.positions.push(...this.positions.slice(q * 18, q * 18 + 18));
      piece.uvs.push(...this.uvs.slice(q * 12, q * 12 + 12));
      piece.colors.push(...this.colors.slice(q * 18, q * 18 + 18));
    });
    return [...byPiece.values()].map((piece) => new THREE.Mesh(piece.geometry(), material));
  }
}

/**
 * A rail along `line` (centre of the head), its section swept along it; `headWidths` makes a
 * planed switch blade (web and foot narrow with the head). Sides go to `steel`, the running
 * surface to `top`.
 */
function sweepRail(line: PlanPoint[], steel: Surface, top: Surface, headWidths?: number[]): void {
  if (line.length < 2) return;
  const frames = line.map((p, i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { nx: -(b.z - a.z) / length, nz: (b.x - a.x) / length };
  });
  let along = 0;
  const rows = line.map((p, i) => {
    if (i > 0) along += Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z);
    const k = headWidths ? headWidths[i] / Dims.headWidth : 1;
    const { nx, nz } = frames[i];
    return {
      along,
      points: RailProfile.map(([offset, y, part]) => {
        const o =
          part === 'web' ? Math.sign(offset) * Math.min(Math.abs(offset), (Dims.headWidth / 2) * k) : offset * k;
        return [p.x + nx * o, RailTopHeight + y, p.z + nz * o];
      }),
    };
  });
  const tile = Dims.railTileMeters;
  for (let i = 0; i + 1 < rows.length; ++i) {
    const r0 = rows[i];
    const r1 = rows[i + 1];
    let around = 0;
    for (let j = 0; j + 1 < RailProfile.length; ++j) {
      const step = Math.hypot(RailProfile[j + 1][0] - RailProfile[j][0], RailProfile[j + 1][1] - RailProfile[j][1]);
      const uv = [
        [r0.along / tile, around / tile],
        [r1.along / tile, around / tile],
        [r1.along / tile, (around + step) / tile],
        [r0.along / tile, (around + step) / tile],
      ];
      (j === RunningSurfaceEdge ? top : steel).quad(r0.points[j], r1.points[j], r1.points[j + 1], r0.points[j + 1], uv);
      around += step;
    }
  }
}

/** Points along a turnout part from d0 to d1 (distances from the switch points). */
function railLine(g: TurnoutGeometry, d0: number, d1: number, lateral: (d: number) => number): PlanPoint[] {
  const steps = Math.max(1, Math.ceil((d1 - d0) / Parts.sampleMeters));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const d = d0 + ((d1 - d0) * i) / steps;
    return { x: g.xAt(d), z: lateral(d) };
  });
}

/** 0 at the middle of a guard or wing rail, rising to `amount` over `length` at either end. */
function flare(d: number, from: number, to: number, length: number, amount: number): number {
  const t = Math.max(0, from + length - d, d - (to - length)) / length;
  return amount * Math.min(1, t);
}

/** A concrete sleeper: narrower at the top than at its foot. */
function sleeperGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(Dims.sleeperAlong + 0.04, Dims.sleeperHeight, Dims.sleeperAcross);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; ++i) {
    if (position.getY(i) > 0) {
      position.setX(i, position.getX(i) * 0.7);
      position.setZ(i, position.getZ(i) * 0.97);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Base plates and the two clips either side of each rail foot, around one sleeper's axis. */
function fasteningGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const topOfSleeper = Dims.sleeperCenterY + Dims.sleeperHeight / 2;
  for (const side of [-1, 1]) {
    const c = side * Dims.railCenter;
    parts.push(new THREE.BoxGeometry(0.17, 0.012, 0.36).translate(0, topOfSleeper - 0.006 + RailTopHeight, c));
    for (const edge of [-1, 1]) {
      parts.push(new THREE.BoxGeometry(0.09, 0.045, 0.06).translate(0, RailFootY + 0.012 + RailTopHeight, c + edge * 0.098));
      parts.push(new THREE.BoxGeometry(0.04, 0.03, 0.03).translate(0, RailFootY + 0.05 + RailTopHeight, c + edge * 0.11));
    }
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * The track of the whole network, ported from the C++ TrackModel: a ballast bed of crushed
 * granite, concrete sleepers with their fastenings, R65 rails swept along every track, and the
 * turnouts with planed switch blades that move with the points, closure and wing rails, check
 * rails, long sleepers under both legs, the point machine and the turnout indicator.
 */
export class TrackMeshes {
  readonly group = new THREE.Group();
  private readonly turnouts: {
    geometry: TurnoutGeometry;
    moving: THREE.Group;
    lantern: THREE.Object3D;
    shown: number;
  }[] = [];
  private readonly steel: THREE.Material;
  private readonly polished: THREE.Material;
  private readonly rod = new THREE.MeshLambertMaterial({ color: 0x404244 });
  private readonly textures: THREE.Texture[] = [];

  constructor(private readonly track: Track) {
    const steelMap = railSteelTexture();
    const concreteMap = concreteTexture();
    const ballastMap = ballastTexture();
    this.textures.push(steelMap, concreteMap, ballastMap);
    this.steel = new THREE.MeshLambertMaterial({ map: steelMap, side: THREE.DoubleSide });
    this.polished = new THREE.MeshStandardMaterial({ color: 0xc4c7cb, metalness: 0.75, roughness: 0.3, side: THREE.DoubleSide });
    const ballast = new THREE.MeshLambertMaterial({ map: ballastMap, vertexColors: true, side: THREE.DoubleSide });
    const concrete = new THREE.MeshLambertMaterial({ map: concreteMap, color: new THREE.Color().setRGB(232 / 255, 230 / 255, 224 / 255, THREE.SRGBColorSpace) });
    const fastening = new THREE.MeshLambertMaterial({ color: 0x2d2b29 });

    const geometries = turnoutGeometry(track);
    const ballastSurface = new Surface();
    const steel = new Surface();
    const top = new Surface();
    const sleepers: THREE.Matrix4[] = [];
    const plainSleepers: THREE.Matrix4[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    const turn = new THREE.Quaternion();

    track.segments.forEach((segment, id) => {
      const lateral = (x: number) => segment.lateralAt(x);
      // Where turnouts take over: no own sleepers on their legs (long sleepers carry both), and
      // no inner rails up to the frog nose (blades, closure rails and the frog replace them).
      const noSleepers: [number, number][] = [];
      const noRail: { from: number; to: number; side: number }[] = [];
      for (const g of geometries) {
        if (g.straightLeg !== id && g.divergingLeg !== id) continue;
        const span = (d: number): [number, number] => [Math.min(g.xAt(0), g.xAt(d)), Math.max(g.xAt(0), g.xAt(d))];
        noSleepers.push(span(g.zoneEnd));
        const [from, to] = span(g.nose);
        noRail.push({ from, to, side: g.straightLeg === id ? g.side : -g.side });
      }

      // Ballast: a flat top and sloping shoulders to the ground, a hair higher for later
      // segments so the legs of a turnout do not flicker where they overlap.
      const lift = id * 0.002;
      const T = Dims.ballastTileMeters;
      const profile: [number, number, number][] = [
        [-Dims.ballastToeHalfWidth, GroundY + Dims.ballastToeLift, 0.84],
        [-Dims.ballastTopHalfWidth, Dims.ballastTopY + lift, 1],
        [Dims.ballastTopHalfWidth, Dims.ballastTopY + lift, 1],
        [Dims.ballastToeHalfWidth, GroundY + Dims.ballastToeLift, 0.84],
      ];
      const points = course(lateral, segment.startX, segment.endX);
      for (let i = 0; i + 1 < points.length; ++i) {
        const [a, b] = [points[i], points[i + 1]];
        const na = normalAt(segment, a.x);
        const nb = normalAt(segment, b.x);
        for (let j = 0; j + 1 < profile.length; ++j) {
          const at = (p: PlanPoint, n: PlanPoint, k: number) => [p.x + n.x * profile[k][0], RailTopHeight + profile[k][1], p.z + n.z * profile[k][0]];
          const uv = [
            [profile[j][0] / T, a.x / T],
            [profile[j][0] / T, b.x / T],
            [profile[j + 1][0] / T, b.x / T],
            [profile[j + 1][0] / T, a.x / T],
          ];
          ballastSurface.quad(at(a, na, j), at(b, nb, j), at(b, nb, j + 1), at(a, na, j + 1), uv, profile[j][2] * profile[j + 1][2] < 1 ? 0.84 : 1);
        }
      }

      // Sleepers on a fixed grid along the line, turned with the track on curves.
      for (let x = Math.ceil(segment.startX / Dims.sleeperSpacing) * Dims.sleeperSpacing; x < segment.endX; x += Dims.sleeperSpacing) {
        if (noSleepers.some(([from, to]) => x > from && x < to)) continue;
        turn.setFromAxisAngle(up, -Math.atan(segment.lateralSlopeAt(x)));
        const at = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, segment.lateralAt(x)), turn, new THREE.Vector3(1, 1, 1));
        plainSleepers.push(at);
      }

      // Both rails, left out where a turnout's inner rails take over.
      for (const side of [-1, 1]) {
        const gaps = noRail.filter((r) => r.side === side).sort((p, q) => p.from - q.from);
        let from = segment.startX;
        const runs: [number, number][] = [];
        for (const gap of gaps) {
          if (gap.from > from) runs.push([from, Math.min(gap.from, segment.endX)]);
          from = Math.max(from, gap.to);
        }
        if (from < segment.endX) runs.push([from, segment.endX]);
        for (const [x0, x1] of runs) {
          const line = course(lateral, x0, x1).map((p) => {
            const n = normalAt(segment, p.x);
            return { x: p.x + n.x * side * Dims.railCenter, z: p.z + n.z * side * Dims.railCenter };
          });
          sweepRail(line, steel, top);
        }
      }
    });

    for (const g of geometries) {
      this.buildTurnout(g, steel, top, sleepers);
    }

    this.group.add(...ballastSurface.pieces(ballast), ...steel.pieces(this.steel), ...top.pieces(this.polished));

    const all = [...plainSleepers, ...sleepers];
    const lift = new THREE.Matrix4().makeTranslation(0, RailTopHeight + Dims.sleeperCenterY, 0);
    const sleeperMeshes = new ChunkedInstances(sleeperGeometry(), concrete, all.map((m) => m.clone().multiply(lift)), SleeperViewMeters);
    // The clips are a few centimetres across: drawn only near the camera.
    const fastenings = new ChunkedInstances(fasteningGeometry(), fastening, plainSleepers, FasteningViewMeters);
    this.group.add(sleeperMeshes, fastenings);
  }

  /** Moves the switch blades and turns the turnout indicators with the points. */
  update(lineside: { turnoutThrow(turnout: number): number }): void {
    for (const t of this.turnouts) {
      const thrown = lineside.turnoutThrow(t.geometry.turnout);
      if (Math.abs(thrown - t.shown) < 1e-3) continue;
      t.shown = thrown;
      t.moving.children.forEach((child) => (child as THREE.Mesh).geometry.dispose());
      t.moving.clear();
      this.buildBlades(t.geometry, thrown, t.moving);
      t.lantern.rotation.y = (thrown * Math.PI) / 2;
    }
  }

  dispose(): void {
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((m: THREE.Material) => m.dispose());
      }
    });
    this.textures.forEach((t) => t.dispose());
  }

  /** The fixed parts of a turnout, and its moving group (blades and rods) at throw 0. */
  private buildTurnout(g: TurnoutGeometry, steel: Surface, top: Surface, sleepers: THREE.Matrix4[]): void {
    const track = this.track;
    const T = TurnoutDimensions;
    const s = g.side;
    const straightInner = (d: number) => g.straightInnerRail(track, d);
    const divergingInner = (d: number) => g.divergingInnerRail(track, d);

    // Long sleepers under both legs, on the same grid as the plain track.
    const from = Math.min(g.xAt(0), g.xAt(g.zoneEnd));
    const to = Math.max(g.xAt(0), g.xAt(g.zoneEnd));
    const half = Dims.sleeperAcross / 2;
    for (let x = Math.ceil(from / Dims.sleeperSpacing) * Dims.sleeperSpacing; x < to; x += Dims.sleeperSpacing) {
      const d = (x - g.pointsX) * g.direction;
      const z1 = g.straightAxis(track, d) - s * half;
      const z2 = g.divergingAxis(track, d) + s * half;
      sleepers.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, (z1 + z2) / 2), new THREE.Quaternion(), new THREE.Vector3(1, 1, Math.abs(z2 - z1) / Dims.sleeperAcross)));
    }

    // Closure and wing rails: each inner rail runs on to the frog throat, then bends out and
    // runs alongside the opposite leg of the nose as a wing rail, flaring away at its end.
    const wingEnd = g.nose + T.WingPastNoseMeters + T.WingFlareLengthMeters;
    const wing = (d: number, along: number, away: number) => {
      const past = Math.max(0, d - (g.nose + T.WingPastNoseMeters));
      return along + away * T.WingFlareMeters * Math.min(1, past / T.WingFlareLengthMeters);
    };
    const straightClosure = (d: number) => (d < g.throat ? straightInner(d) : wing(d, divergingInner(d) + s * T.FlangewayPitchMeters, s));
    const divergingClosure = (d: number) => (d < g.throat ? divergingInner(d) : wing(d, straightInner(d) - s * T.FlangewayPitchMeters, -s));
    sweepRail(railLine(g, g.bladeEnd, wingEnd, straightClosure), steel, top);
    sweepRail(railLine(g, g.bladeEnd, wingEnd, divergingClosure), steel, top);

    // Check rails inside the outer rails opposite the frog keep the wheel sets in line.
    const checkFrom = g.nose - T.CheckRailBeforeNoseMeters;
    const checkTo = g.nose + T.CheckRailPastNoseMeters;
    const checkFlare = (d: number) => flare(d, checkFrom, checkTo, T.CheckRailFlareLengthMeters, T.CheckRailFlareMeters);
    const checkInset = T.RailCenterOffsetMeters - T.FlangewayPitchMeters;
    // The wheels do not run on the check rails: their tops stay rusty.
    sweepRail(railLine(g, checkFrom, checkTo, (d) => g.straightAxis(track, d) - s * checkInset + s * checkFlare(d)), steel, steel);
    sweepRail(railLine(g, checkFrom, checkTo, (d) => g.divergingAxis(track, d) + s * checkInset - s * checkFlare(d)), steel, steel);

    // Point machine beside the points.
    const z0 = g.straightAxis(track, 0);
    const machine = new THREE.Mesh(
      new THREE.BoxGeometry(Parts.pointMachineSize.x, Parts.pointMachineSize.y, Parts.pointMachineSize.z),
      new THREE.MeshLambertMaterial({ color: new THREE.Color().setRGB(88 / 255, 102 / 255, 92 / 255, THREE.SRGBColorSpace) }),
    );
    machine.position.set(g.xAt(Parts.pointMachineAt), RailTopHeight + Parts.pointMachineY, z0 - s * Parts.pointMachineFromAxis);
    this.group.add(machine);

    // Turnout indicator (pöörmenäidik, joonised 72-73): a lantern on a short post that turns
    // with the points: narrow sides with white glass along the track when set straight, the
    // square sides with a round yellow glass when set to the side track.
    const ix = g.xAt(-Indicator.beforePoints);
    const iz = z0 - s * Indicator.fromAxis;
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(Indicator.postSize, Indicator.postTop - GroundY, Indicator.postSize),
      new THREE.MeshLambertMaterial({ color: new THREE.Color().setRGB(90 / 255, 94 / 255, 96 / 255, THREE.SRGBColorSpace) }),
    );
    post.position.set(ix, RailTopHeight + (GroundY + Indicator.postTop) / 2, iz);
    const lantern = new THREE.Group();
    const body = new THREE.MeshLambertMaterial({ color: 0x1c1c1e });
    const white = new THREE.MeshBasicMaterial({ color: 0xeeeee8 });
    const yellow = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(245 / 255, 190 / 255, 30 / 255, THREE.SRGBColorSpace) });
    lantern.add(new THREE.Mesh(new THREE.BoxGeometry(Indicator.lanternLength, Indicator.lanternHeight, Indicator.lanternNarrow), body));
    const cap = new THREE.Mesh(new THREE.BoxGeometry(Indicator.lanternLength * 0.7, 0.06, Indicator.lanternNarrow * 0.7), body);
    cap.position.y = Indicator.lanternHeight / 2 + 0.03;
    lantern.add(cap);
    for (const side of [-1, 1]) {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.003, Indicator.lanternHeight * 0.82, Indicator.lanternNarrow * 0.7), white);
      glass.position.x = side * (Indicator.lanternLength / 2 + 0.002);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(Indicator.yellowGlassRadius, 20), yellow);
      disc.position.z = side * (Indicator.lanternNarrow / 2 + 0.003);
      if (side < 0) disc.rotation.y = Math.PI;
      lantern.add(glass, disc);
    }
    lantern.position.set(ix, RailTopHeight + Indicator.lanternY, iz);
    this.group.add(post, lantern);

    const moving = new THREE.Group();
    this.group.add(moving);
    this.buildBlades(g, 0, moving);
    this.turnouts.push({ geometry: g, moving, lantern, shown: 0 });
  }

  /**
   * Switch blades: both move together. Thrown normal, the straight leg's blade lies against the
   * stock rail on its side and the diverging leg's blade stands open; thrown reverse the other
   * way round. Each blade bends from its tip back to its fixed heel and is planed: a sliver at
   * the tip, the full head after the planing length. The drive rod and stretcher bars move along.
   */
  private buildBlades(g: TurnoutGeometry, thrown: number, into: THREE.Group): void {
    const track = this.track;
    const T = TurnoutDimensions;
    const s = g.side;
    const z0 = g.straightAxis(track, 0);
    const closed = T.RailCenterOffsetMeters - Parts.bladeTipInset;
    const straightTip = z0 + s * closed - s * T.BladeOpeningMeters * thrown;
    const divergingTip = z0 - s * closed + s * T.BladeOpeningMeters * (1 - thrown);
    const blade = (natural: (d: number) => number, tip: number) => {
      const delta = tip - natural(0);
      return (d: number) => natural(d) + delta * (1 - d / g.bladeEnd);
    };
    const straightBlade = blade((d) => g.straightInnerRail(track, d), straightTip);
    const divergingBlade = blade((d) => g.divergingInnerRail(track, d), divergingTip);
    const width = (d: number) => {
      const t = Math.min(Math.max(d / Parts.bladePlaningLength, 0), 1);
      return Parts.bladeTipWidth + (Dims.headWidth - Parts.bladeTipWidth) * (1 - (1 - t) * (1 - t));
    };
    // The back face (towards the stock rail it closes against) stays put; the gauge side recedes.
    const planed = (centre: (d: number) => number, back: number) => (d: number) => centre(d) + (back * (Dims.headWidth - width(d))) / 2;
    const steel = new Surface();
    const top = new Surface();
    for (const [centre, back] of [
      [straightBlade, s],
      [divergingBlade, -s],
    ] as const) {
      const line = railLine(g, 0, g.bladeEnd, planed(centre, back));
      sweepRail(line, steel, top, line.map((p) => width((p.x - g.pointsX) * g.direction)));
    }
    into.add(new THREE.Mesh(steel.geometry(false), this.steel), new THREE.Mesh(top.geometry(false), this.polished));

    const rods: THREE.BufferGeometry[] = [];
    const rodBetween = (x: number, za: number, zb: number) =>
      rods.push(new THREE.BoxGeometry(Parts.rodSize, Parts.rodSize, Math.abs(zb - za)).translate(x, RailTopHeight + Parts.rodY, (za + zb) / 2));
    const machineZ = z0 - s * Parts.pointMachineFromAxis;
    const mx = g.xAt(Parts.pointMachineAt);
    rodBetween(mx, machineZ + (s * Parts.pointMachineSize.z) / 2, straightBlade(Parts.pointMachineAt));
    for (const d of Parts.stretcherAt) rodBetween(g.xAt(d), divergingBlade(d), straightBlade(d));
    const merged = mergeGeometries(rods);
    rods.forEach((r) => r.dispose());
    if (merged) into.add(new THREE.Mesh(merged, this.rod));
  }
}

/** Unit normal to the right of a segment's axis at x, in plan. */
function normalAt(segment: { lateralSlopeAt(x: number): number }, x: number): PlanPoint {
  const slope = segment.lateralSlopeAt(x);
  const length = Math.hypot(1, slope);
  return { x: -slope / length, z: 1 / length };
}

/** Chainage step of the platform ribbons. */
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
