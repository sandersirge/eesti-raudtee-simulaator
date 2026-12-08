import * as THREE from 'three';
import { layout, Track } from '@raudtee/simulation';

// The land along the line (C++ LandscapeModel and constants/Landscape.hpp): tinted ground, the
// forest (spruces, pines, birches and alders in stands with clearings, each varied in size,
// colour and lean), bushes, grass tufts, farmsteads and the distant treeline. Placement depends
// only on the world position, so the land is the same on every run. Heights are from the
// ground, which is at y = 0 in the web scene.

type Rgb = [number, number, number];
type V3 = [number, number, number];

const TwoPi = Math.PI * 2;
const HalfPi = Math.PI / 2;

const Trees = {
  cellMeters: 8,
  maxLateralMeters: 130,
  detailLateralMeters: 50,
  jitter: 0.8,
  minLateralFarSide: 12,
  minLateralCameraSide: 20,
  trackClearanceMeters: 4.5,
  roadClearanceMeters: 2,
  stationMarginMeters: 40,
  stationClearLateral: 40,
  haltMarginMeters: 15,
  haltClearLateral: 14,
  pastEndMeters: 25,
  forestNoiseMeters: 90,
  mixNoiseMeters: 260,
  clearingBelow: 0.33,
  forestAbove: 0.6,
  fullDensity: 0.85,
  loneTreeDensity: 0.04,
  edgeLateral: 32,
  edgeDensity: 0.7,
  edgeScale: 0.65,
  edgeBroadleafChance: 0.4,
  maxLeanDegrees: 3,
  minBrightness: 0.86,
  brightnessRange: 0.26,
  maxYellowing: 0.18,
  trunkSides: 6,
  simpleTrunkSides: 3,
  trunkRadiusPerHeight: 0.014,
  trunkTopTaper: 0.45,
  clumpRings: 4,
  simpleClumpRings: 3,
  clumpSegments: 7,
  simpleClumpSegments: 5,
  clumpJitter: 0.22,
  clumpUnderShade: 0.72,
  simpleCrownScale: 1.35,
};
const Spruce = { tiers: 5, simpleTiers: 1, segments: 8, simpleSegments: 6, firstTierY: 0.07, tiersSpan: 0.8, tierHeight: 0.3, baseRadius: 0.21, topRadius: 0.05, undersideRise: 0.08, notchRadius: 0.8, edgeJitter: 0.18, undersideShade: 0.7 };
const Pine = { crownStart: 0.62, greyPart: 0.6, minClumps: 3, clumpRange: 3, clumpLowY: 0.7, clumpHighY: 0.93, clumpSpread: 0.1, clumpRadius: 0.11, clumpRadiusRange: 0.06, clumpFlatness: 0.6 };
const Birch = { radiusPerHeight: 0.011, marks: 6, marksUpTo: 0.6, markHalfAngle: 0.7, markHeight: 0.06, markLift: 1.03, minClumps: 3, clumpRange: 2, clumpLowY: 0.5, clumpHighY: 0.82, clumpSpread: 0.08, clumpRadius: 0.14, clumpRadiusRange: 0.06, clumpTallness: 1.4 };
const Alder = { minClumps: 4, clumpRange: 3, clumpLowY: 0.45, clumpHighY: 0.78, clumpSpread: 0.12, clumpRadius: 0.15, clumpRadiusRange: 0.07, clumpFlatness: 0.85 };
const TreeColors = {
  spruceNeedles: [36, 72, 44] as Rgb,
  pineNeedles: [58, 94, 50] as Rgb,
  birchLeaves: [108, 150, 62] as Rgb,
  alderLeaves: [64, 104, 50] as Rgb,
  yellowing: [150, 150, 70] as Rgb,
  spruceBark: [74, 58, 46] as Rgb,
  pineBarkLow: [96, 82, 70] as Rgb,
  pineBarkHigh: [150, 98, 68] as Rgb,
  birchBark: [228, 226, 216] as Rgb,
  birchMark: [34, 32, 30] as Rgb,
  alderBark: [96, 92, 84] as Rgb,
};

const Bushes = {
  cellMeters: 5,
  maxLateralMeters: 70,
  minLateralMeters: 7,
  trackClearanceMeters: 5,
  undergrowthDensity: 0.05,
  edgeDensity: 0.4,
  vergeDensity: 0.1,
  vergeFrom: 8,
  vergeTo: 25,
  juniperChance: 0.25,
  pineStandJuniperChance: 0.6,
  juniperHeight: 1.2,
  juniperHeightRange: 2.3,
  juniperRadiusPerHeight: 0.17,
  juniperRadiusBase: 0.2,
  juniperFoot: 0.12,
  shrubRadius: 0.6,
  shrubRadiusRange: 0.7,
  shrubMinClumps: 3,
  shrubClumpRange: 3,
  shrubSpread: 0.9,
  shrubFlatness: 1.0,
  tuftCellMeters: 2,
  tuftFrom: 3.8,
  tuftTo: 22,
  tuftTrackClearance: 3.3,
  tuftNearDensity: 0.45,
  tuftNearTo: 9,
  tuftFarDensity: 0.12,
  tuftBlades: 5,
  tuftHeight: 0.35,
  tuftHeightRange: 0.45,
  bladeWidth: 0.06,
  bladeSpread: 0.25,
};
const BushColors = {
  juniper: [52, 78, 62] as Rgb,
  shrub: [66, 112, 44] as Rgb,
  willow: [86, 128, 60] as Rgb,
  grass: [124, 146, 68] as Rgb,
  dryGrass: [172, 162, 98] as Rgb,
};

const Ground = {
  meadowNoiseMeters: 45,
  vergeLateral: 10,
  vergeFade: 8,
  vergeStrength: 0.55,
  forestFloorStrength: 0.8,
  forestFloorFade: 12,
  lush: [208, 232, 200] as Rgb,
  dry: [255, 238, 168] as Rgb,
  verge: [255, 250, 214] as Rgb,
  forestFloor: [140, 132, 96] as Rgb,
  cellMeters: 20,
  halfWidthMeters: 720,
  /** How far past both ends of the line the tinted ground reaches. */
  beyondEndsMeters: 1000,
};

const Farms = {
  sectionMeters: 500,
  firstSection: 300,
  sectionSpread: 400,
  farmChance: 0.5,
  minLateral: 60,
  lateralRange: 45,
  farmRadius: 22,
  villageRadius: 15,
  stationMargin: 60,
  crossingMargin: 120,
  crossingFarmLateral: 78,
  yawJitter: 0.15,
  villageX: [40, 170, 300, 110, 240],
  villageLateral: [58, 60, 57, 90, 92],
  houseX: -6,
  houseZ: -5,
  barnX: 10,
  barnZ: 5,
  saunaX: -13,
  saunaZ: 12,
  fenceInset: 0.88,
  fenceLength: 1.4,
  gateFrom: -3.6,
  gateTo: 3.6,
  fencePostPitch: 2.5,
  fencePostHeight: 1.1,
  fencePostSize: 0.1,
  fenceRailHeights: [0.45, 0.9],
  fenceRailSize: 0.06,
  minFruitTrees: 2,
  fruitTreeRange: 3,
  fruitTrunkHeight: 1.5,
  fruitTrunkRadius: 0.1,
  fruitCrownRadius: 1.7,
  fruitCrownRange: 0.6,
};
const House = { length: 9, lengthRange: 4, depth: 6.5, depthRange: 1.5, wallTop: 2.8, wallTopRange: 0.5, plinth: 0.45, roofPitch: 0.75, overhang: 0.45, windowPitch: 3, windowWidth: 0.95, windowHeight: 1.15, windowSill: 1.0, frameMargin: 0.1, frameDepth: 0.1, glassDepth: 0.16, doorWidth: 1, doorHeight: 2, stepDepth: 1, stepHeight: 0.3, chimneySize: 0.55, chimneyAboveRidge: 0.8, chimneyX: 0.2 };
const Barn = { length: 12, lengthRange: 6, depth: 7, depthRange: 2, wallTop: 3.3, plinth: 0.6, roofPitch: 0.65, doorWidth: 3, doorHeight: 2.8 };
const Sauna = { length: 4.2, depth: 3.6, wallTop: 2.3, plinth: 0.3, roofPitch: 0.55, pipeSize: 0.18, pipeAbove: 0.9 };
const FarmColors = {
  houseWalls: [
    [150, 62, 46],
    [212, 178, 92],
    [124, 138, 116],
    [150, 164, 174],
    [196, 188, 168],
  ] as Rgb[],
  roofs: [
    [78, 80, 84],
    [136, 54, 42],
    [92, 74, 60],
  ] as Rgb[],
  plinth: [150, 148, 142] as Rgb,
  windowFrame: [236, 234, 226] as Rgb,
  glass: [38, 44, 52] as Rgb,
  door: [92, 64, 44] as Rgb,
  chimney: [150, 72, 56] as Rgb,
  barnWalls: [
    [112, 104, 94],
    [122, 52, 40],
  ] as Rgb[],
  barnRoof: [122, 126, 128] as Rgb,
  barnDoor: [70, 60, 50] as Rgb,
  saunaWalls: [96, 70, 50] as Rgb,
  pipe: [40, 40, 42] as Rgb,
  fence: [150, 140, 120] as Rgb,
  fruitBark: [90, 76, 62] as Rgb,
  fruitLeaves: [82, 124, 56] as Rgb,
};

const Horizon = {
  stepMeters: 3,
  nearLateral: 145,
  lateralRange: 90,
  wanderNoiseMeters: 260,
  height: 14,
  heightRange: 9,
  heightNoiseMeters: 40,
  tipRise: 6,
  tipChance: 0.55,
  tipJitter: 2,
  depth: 45,
  backHeight: 0.7,
  startWallX: -110,
  startWallHalfWidth: 330,
  front: [40, 68, 46] as Rgb,
  light: [70, 98, 56] as Rgb,
  top: [48, 80, 52] as Rgb,
};

// The crossing road (C++ render::crossing).
const RoadHalfWidth = 3.25;
const RoadHalfLength = 60;

/** The land is built in chunks of this length along the line. */
export const ChunkMeters = 100;

// --- Deterministic random numbers -----------------------------------------------------------

/** A hash of a grid position and a purpose (salt), as unsigned 32-bit arithmetic in C++. */
function hash(a: number, b: number, salt: number): number {
  let h = (Math.imul(a, 0x8da6b343) ^ Math.imul(b, 0xd8163841) ^ Math.imul(salt + 1, 0xcb1ab31f)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 0x5bd1e995) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x27d4eb2d) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h;
}

const unit = (a: number, b: number, salt: number): number => (hash(a, b, salt) & 0xffffff) / 16777216;

/** Smooth value noise in [0, 1] with features about `size` metres across. */
function noise(x: number, z: number, size: number, salt: number): number {
  const gx = x / size;
  const gz = z / size;
  const fx = Math.floor(gx);
  const fz = Math.floor(gz);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const tx = smooth(gx - fx);
  const tz = smooth(gz - fz);
  const a = unit(fx, fz, salt);
  const b = unit(fx + 1, fz, salt);
  const c = unit(fx, fz + 1, salt);
  const d = unit(fx + 1, fz + 1, salt);
  const top = a + (b - a) * tx;
  return top + (c + (d - c) * tx - top) * tz;
}

/** A stream of random numbers for one tree. */
class TreeRandom {
  private salt = 100;
  constructor(
    private readonly i: number,
    private readonly j: number,
  ) {}
  next(): number {
    return unit(this.i, this.j, this.salt++);
  }
  range(low: number, high: number): number {
    return low + (high - low) * this.next();
  }
}

const smoothstep = (t: number) => {
  const c = Math.min(Math.max(t, 0), 1);
  return c * c * (3 - 2 * c);
};

const scale = (c: Rgb, k: number): Rgb => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => {
  const k = Math.min(Math.max(t, 0), 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};
const normalize = (v: V3): V3 => {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
};

/** sRGB 0-255 to linear, for vertex colours. */
const Linear = Array.from({ length: 256 }, (_, i) => new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r);
const linear = (channel: number) => Linear[Math.min(255, Math.max(0, Math.round(channel)))];

// --- Where things may stand -----------------------------------------------------------------

/** How wooded the land is here, 0 (open) to 1 (full forest). */
const forestCover = (x: number, lateral: number) =>
  smoothstep((noise(x, lateral, Trees.forestNoiseMeters, 1) - Trees.clearingBelow) / (Trees.forestAbove - Trees.clearingBelow));

/** Which kinds dominate here (spruce, pine or broadleaf stands). */
const standMix = (x: number, lateral: number) => noise(x, lateral, Trees.mixNoiseMeters, 2);

function inStationArea(track: Track, x: number, lateral: number, radius: number): boolean {
  for (const station of track.stations)
    if (x > station.startMeters - Trees.stationMarginMeters && x < station.endMeters + Trees.stationMarginMeters && Math.abs(lateral) < Trees.stationClearLateral + radius)
      return true;
  // Halts: the platform side is kept open a little way past the platform.
  for (const halt of track.halts)
    if (
      x > halt.startMeters - Trees.haltMarginMeters &&
      x < halt.endMeters + Trees.haltMarginMeters &&
      lateral * halt.side > -radius &&
      Math.abs(lateral) < Trees.haltClearLateral + radius
    )
      return true;
  return false;
}

/**
 * Whether something of this radius at (x, z) keeps clear of every track (by trackClearance from
 * the axis), the open ground round the stations and the crossing road.
 */
function landClear(track: Track, x: number, z: number, lateral: number, radius: number, trackClearance: number): boolean {
  for (const segment of track.segments)
    if (
      x >= segment.startX - radius &&
      x <= segment.endX + radius &&
      Math.abs(z - segment.lateralAt(Math.min(Math.max(x, segment.startX), segment.endX))) < radius + trackClearance
    )
      return false;
  if (inStationArea(track, x, lateral, radius)) return false;
  const crossingZ = track.mainLineLateralAt(layout.LevelCrossingMeters);
  return (
    Math.abs(x - layout.LevelCrossingMeters) > RoadHalfWidth + radius + Trees.roadClearanceMeters || Math.abs(z - crossingZ) > RoadHalfLength + radius
  );
}

// --- Farmsteads -----------------------------------------------------------------------------

interface Farmstead {
  /** Chainage and offset from the main line of the yard middle. */
  x: number;
  lateral: number;
  radius: number;
  /** Of the yard layout; local +z points away from the line. */
  yaw: number;
  /** A single house instead of a whole farm. */
  village: boolean;
  seed: number;
}

/** Every farm and village house of the line, from the world position alone. */
function farmsteads(track: Track): Farmstead[] {
  const result: Farmstead[] = [];
  const facing = (lateral: number, jitter: number) => (lateral > 0 ? 0 : Math.PI) + jitter;
  // Two farms at the ends of the crossing road, which leads into their yards.
  for (const side of [1, -1]) {
    const lateral = side * Farms.crossingFarmLateral;
    result.push({ x: layout.LevelCrossingMeters, lateral, radius: Farms.farmRadius, yaw: facing(lateral, 0), village: false, seed: side > 0 ? 1 : 2 });
  }
  // The village behind Metsaküla station, across from the loop.
  for (const station of track.stations)
    if (station.side > 0)
      Farms.villageX.forEach((vx, h) => {
        const lateral = -station.side * Farms.villageLateral[h];
        const random = new TreeRandom(h, 77);
        result.push({
          x: station.startMeters + vx,
          lateral,
          radius: Farms.villageRadius,
          yaw: facing(lateral, random.range(-Farms.yawJitter, Farms.yawJitter)),
          village: true,
          seed: 10 + h,
        });
      });
  // Farms scattered along the line, at most one per section, in the open land off the line.
  for (let k = 0; Farms.firstSection + k * Farms.sectionMeters < layout.TerminusEndMeters; ++k) {
    const random = new TreeRandom(k, 31);
    if (random.next() > Farms.farmChance) continue;
    const x = Farms.firstSection + k * Farms.sectionMeters + random.next() * Farms.sectionSpread;
    const side = random.next() < 0.5 ? -1 : 1;
    const lateral = side * (Farms.minLateral + random.next() * Farms.lateralRange);
    const z = track.mainLineLateralAt(x) + lateral;
    if (
      inStationArea(track, x, lateral, Farms.farmRadius + Farms.stationMargin) ||
      Math.abs(x - layout.LevelCrossingMeters) < Farms.crossingMargin ||
      !landClear(track, x, z, lateral, Farms.farmRadius, Trees.trackClearanceMeters)
    )
      continue;
    result.push({ x, lateral, radius: Farms.farmRadius, yaw: facing(lateral, random.range(-Farms.yawJitter, Farms.yawJitter)), village: false, seed: 100 + k });
  }
  return result;
}

/** Whether something of this radius at (x, lateral) reaches into a yard. */
function inYard(farms: readonly Farmstead[], x: number, lateral: number, radius: number): boolean {
  return farms.some((farm) => {
    const reach = farm.radius + radius;
    return (x - farm.x) ** 2 + (lateral - farm.lateral) ** 2 < reach * reach;
  });
}

/** How much of a mown yard the ground at (x, lateral) is: 1 inside, fading out at the edge. */
function yardShare(farms: readonly Farmstead[], x: number, lateral: number): number {
  let share = 0;
  for (const farm of farms) share = Math.max(share, smoothstep((farm.radius + Ground.vergeFade - Math.hypot(x - farm.x, lateral - farm.lateral)) / Ground.vergeFade));
  return share;
}

function groundTint(track: Track, farms: readonly Farmstead[], x: number, lateral: number): Rgb {
  let tint = mix(Ground.lush, Ground.dry, smoothstep(noise(x, lateral, Ground.meadowNoiseMeters, 5)));
  const verge = smoothstep(1 - (Math.abs(lateral) - Ground.vergeLateral) / Ground.vergeFade);
  tint = mix(tint, Ground.verge, verge * Ground.vergeStrength);
  // The forest floor, only where trees can stand: outside the open corridor along the line,
  // inside the forest band and away from the stations.
  const minLateral = lateral < 0 ? Trees.minLateralFarSide : Trees.minLateralCameraSide;
  const pastEnd = x > layout.TerminusEndMeters + Trees.pastEndMeters ? 1 : 0;
  const inBand = Math.min(
    Math.max(pastEnd, smoothstep((Math.abs(lateral) - minLateral) / Ground.forestFloorFade)),
    smoothstep((Trees.maxLateralMeters - Math.abs(lateral)) / Ground.forestFloorFade),
  );
  const station = inStationArea(track, x, lateral, Ground.forestFloorFade) ? 0 : 1;
  // Yards are mown and have no forest floor.
  const yard = yardShare(farms, x, lateral);
  tint = mix(tint, Ground.forestFloor, forestCover(x, lateral) * inBand * station * (1 - yard) * Ground.forestFloorStrength);
  return mix(tint, Ground.verge, yard * Ground.vergeStrength);
}

// --- The builder ------------------------------------------------------------------------------

/** Where the next model goes: its place, its lean (a shear growing with height) and its yaw. */
interface Placement {
  x: number;
  y: number;
  z: number;
  leanX: number;
  leanZ: number;
  cosYaw: number;
  sinYaw: number;
}

/**
 * Collects the triangles of a chunk, each model moved to its place as it is written (as the C++
 * does with glVertex instead of matrix changes), with a normal and colour per vertex.
 */
class LandBuilder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly colors: number[] = [];
  place: Placement = { x: 0, y: 0, z: 0, leanX: 0, leanZ: 0, cosYaw: 1, sinYaw: 0 };
  private r = 0;
  private g = 0;
  private b = 0;
  private nx = 0;
  private ny = 1;
  private nz = 0;

  setPlace(x: number, z: number, leanX = 0, leanZ = 0, yaw = 0): void {
    this.place = { x, y: 0, z, leanX, leanZ, cosYaw: Math.cos(yaw), sinYaw: Math.sin(yaw) };
  }

  setColor(c: Rgb): void {
    this.r = linear(c[0]);
    this.g = linear(c[1]);
    this.b = linear(c[2]);
  }

  /** The normal for the next vertices, in the model's own frame. */
  setNormal(n: V3): void {
    const p = this.place;
    this.nx = n[0] * p.cosYaw - n[2] * p.sinYaw;
    this.ny = n[1];
    this.nz = n[0] * p.sinYaw + n[2] * p.cosYaw;
  }

  put(local: V3): void {
    const p = this.place;
    const x = local[0] * p.cosYaw - local[2] * p.sinYaw;
    const z = local[0] * p.sinYaw + local[2] * p.cosYaw;
    const y = local[1];
    this.positions.push(p.x + x + y * p.leanX, p.y + y, p.z + z + y * p.leanZ);
    this.normals.push(this.nx, this.ny, this.nz);
    this.colors.push(this.r, this.g, this.b);
  }

  /** A vertex with its own normal and colour. */
  shaded(p: V3, normal: V3, color: Rgb, extra = 1): void {
    this.setNormal(normal);
    this.setColor(extra === 1 ? color : scale(color, extra));
    this.put(p);
  }

  /** One flat face of four corners: two triangles. */
  face(a: V3, b: V3, c: V3, d: V3, normal: V3, color: Rgb): void {
    this.setNormal(normal);
    this.setColor(color);
    for (const p of [a, b, c, a, c, d]) this.put(p);
  }

  box(c: V3, size: V3, color: Rgb): void {
    const [x0, x1] = [c[0] - size[0] / 2, c[0] + size[0] / 2];
    const [y0, y1] = [c[1] - size[1] / 2, c[1] + size[1] / 2];
    const [z0, z1] = [c[2] - size[2] / 2, c[2] + size[2] / 2];
    this.face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], color);
    this.face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], color);
    this.face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], color);
    this.face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], color);
    this.face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], color);
  }

  get empty(): boolean {
    return this.positions.length === 0;
  }

  build(material: THREE.Material): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeBoundingSphere();
    return new THREE.Mesh(geometry, material);
  }
}

// --- Trees, bushes and tufts ------------------------------------------------------------------

enum Kind {
  Spruce,
  Pine,
  Birch,
  Alder,
}

const CrownFraction: Record<Kind, number> = { [Kind.Spruce]: 0.21, [Kind.Pine]: 0.2, [Kind.Birch]: 0.22, [Kind.Alder]: 0.27 };

/** A tapered trunk from y0 to y1 at the origin. */
function trunk(g: LandBuilder, y0: number, y1: number, r0: number, r1: number, color: Rgb, simple: boolean): void {
  const sides = simple ? Trees.simpleTrunkSides : Trees.trunkSides;
  g.setColor(color);
  for (let s = 0; s < sides; ++s) {
    const a0 = (TwoPi * s) / sides;
    const a1 = (TwoPi * (s + 1)) / sides;
    const mid = (a0 + a1) / 2;
    g.setNormal([Math.cos(mid), 0, Math.sin(mid)]);
    const a: V3 = [Math.cos(a0) * r0, y0, Math.sin(a0) * r0];
    const b: V3 = [Math.cos(a1) * r0, y0, Math.sin(a1) * r0];
    const c: V3 = [Math.cos(a1) * r1, y1, Math.sin(a1) * r1];
    const d: V3 = [Math.cos(a0) * r1, y1, Math.sin(a0) * r1];
    for (const p of [a, b, c, a, c, d]) g.put(p);
  }
}

/** A jittered ellipsoid of leaves or needles, darker underneath. */
function clump(g: LandBuilder, c: V3, radii: V3, color: Rgb, random: TreeRandom, simple: boolean): void {
  const rings = simple ? Trees.simpleClumpRings : Trees.clumpRings;
  const segments = simple ? Trees.simpleClumpSegments : Trees.clumpSegments;
  const turn = random.range(0, TwoPi);
  const jitter = Array.from({ length: (rings + 1) * segments }, () => 1 + random.range(-Trees.clumpJitter, Trees.clumpJitter));
  const vertex = (ring: number, segment: number) => {
    const polar = (Math.PI * ring) / rings;
    const azimuth = turn + (TwoPi * (segment % segments)) / segments;
    // The poles stay whole so the clump has no holes.
    const k = ring === 0 || ring === rings ? 1 : jitter[ring * segments + (segment % segments)];
    const n: V3 = [Math.sin(polar) * Math.cos(azimuth), Math.cos(polar), Math.sin(polar) * Math.sin(azimuth)];
    const under = n[1] < 0 ? 1 + (Trees.clumpUnderShade - 1) * -n[1] : 1;
    g.shaded([c[0] + n[0] * radii[0] * k, c[1] + n[1] * radii[1] * k, c[2] + n[2] * radii[2] * k], n, color, under);
  };
  for (let ring = 0; ring < rings; ++ring)
    for (let s = 0; s < segments; ++s) {
      vertex(ring, s);
      vertex(ring, s + 1);
      vertex(ring + 1, s + 1);
      vertex(ring, s);
      vertex(ring + 1, s + 1);
      vertex(ring + 1, s);
    }
}

/** One drooping tier of a spruce: a ragged cone and a shallow underside back to the trunk. */
function spruceTier(g: LandBuilder, baseY: number, tipY: number, radius: number, color: Rgb, random: TreeRandom, simple: boolean): void {
  const segments = simple ? Spruce.simpleSegments : Spruce.segments;
  const turn = random.range(0, TwoPi);
  const edge: V3[] = [];
  for (let s = 0; s < segments; ++s) {
    const a = turn + (TwoPi * s) / segments;
    const r = radius * (s % 2 === 0 ? 1 : Spruce.notchRadius) * (1 + random.range(-Spruce.edgeJitter, Spruce.edgeJitter));
    edge.push([Math.cos(a) * r, baseY + random.range(-0.1, 0.1) * radius, Math.sin(a) * r]);
  }
  const slope = radius / Math.max(0.1, tipY - baseY);
  const undersideY = baseY + (tipY - baseY) * Spruce.undersideRise;
  const underColor = scale(color, Spruce.undersideShade);
  for (let s = 0; s < segments; ++s) {
    const a = edge[s];
    const b = edge[(s + 1) % segments];
    const mid = normalize([a[0] + b[0], 0, a[2] + b[2]]);
    const n = normalize([mid[0], slope, mid[2]]);
    g.shaded([0, tipY, 0], [0, 1, 0], color);
    g.shaded(a, n, color);
    g.shaded(b, n, color);
    if (simple) continue;
    g.setNormal(normalize([mid[0], -0.3, mid[2]]));
    g.setColor(underColor);
    g.put(a);
    g.put([0, undersideY, 0]);
    g.put(b);
  }
}

/** Leaf colour varied per tree: brightness and a touch of yellow. */
const vary = (base: Rgb, random: TreeRandom): Rgb =>
  scale(mix(base, TreeColors.yellowing, random.range(0, Trees.maxYellowing)), Trees.minBrightness + random.range(0, Trees.brightnessRange));

function spruce(g: LandBuilder, h: number, random: TreeRandom, simple: boolean): void {
  const trunkR = h * Trees.trunkRadiusPerHeight;
  trunk(g, 0, h * Spruce.firstTierY + h * Spruce.tierHeight * 0.3, trunkR, trunkR * 0.8, TreeColors.spruceBark, simple);
  const needles = vary(TreeColors.spruceNeedles, random);
  const tiers = simple ? Spruce.simpleTiers : Spruce.tiers;
  for (let t = 0; t < tiers; ++t) {
    const f = tiers > 1 ? t / (tiers - 1) : 0;
    const baseY = h * (Spruce.firstTierY + (Spruce.tiersSpan - Spruce.firstTierY) * f);
    // A single tier (distant trees) reaches from the lowest branches to the top.
    const tipY = t === tiers - 1 ? h : baseY + h * Spruce.tierHeight;
    const radius = h * (Spruce.baseRadius + (Spruce.topRadius - Spruce.baseRadius) * f);
    // Lower tiers are a little darker, deeper in the shade of those above.
    spruceTier(g, baseY, Math.min(tipY, h), radius, scale(needles, 0.88 + 0.12 * f), random, simple);
  }
}

function pine(g: LandBuilder, h: number, random: TreeRandom, simple: boolean): void {
  const trunkR = h * Trees.trunkRadiusPerHeight;
  const greyTop = h * Pine.crownStart * Pine.greyPart;
  const midR = trunkR + (trunkR * Trees.trunkTopTaper - trunkR) * Pine.greyPart;
  trunk(g, 0, greyTop, trunkR, midR, TreeColors.pineBarkLow, simple);
  trunk(g, greyTop, h * Pine.clumpHighY, midR, trunkR * Trees.trunkTopTaper, TreeColors.pineBarkHigh, simple);
  const needles = vary(TreeColors.pineNeedles, random);
  // Distant trees get one larger clump for the whole crown.
  const clumps = simple ? 1 : Pine.minClumps + Math.trunc(random.next() * Pine.clumpRange);
  const clumpScale = simple ? Trees.simpleCrownScale : 1;
  for (let i = 0; i < clumps; ++i) {
    const y = h * random.range(Pine.clumpLowY, Pine.clumpHighY);
    const r = h * random.range(Pine.clumpRadius, Pine.clumpRadius + Pine.clumpRadiusRange) * clumpScale;
    // Lower clumps sit further out, as on an old pine.
    const spread = h * Pine.clumpSpread * (1 + ((Pine.clumpHighY * h - y) / h) * 2);
    const a = random.range(0, TwoPi);
    const cx = Math.cos(a) * spread * random.next();
    const cz = Math.sin(a) * spread * random.next();
    clump(g, [cx, y, cz], [r, r * Pine.clumpFlatness, r], needles, random, simple);
  }
}

function birch(g: LandBuilder, h: number, random: TreeRandom, simple: boolean): void {
  const trunkR = h * Birch.radiusPerHeight;
  trunk(g, 0, h * Birch.clumpHighY, trunkR, trunkR * Trees.trunkTopTaper, TreeColors.birchBark, simple);
  if (!simple)
    for (let m = 0; m < Birch.marks; ++m) {
      const y = h * Birch.marksUpTo * random.next();
      const a = random.range(0, TwoPi);
      const r = trunkR * (1 - ((1 - Trees.trunkTopTaper) * y) / (h * Birch.clumpHighY)) * Birch.markLift;
      // A dark band just outside the bark, over part of the trunk's girth.
      const half = Birch.markHalfAngle * random.range(0.6, 1.4);
      const y1 = y + Birch.markHeight * random.range(0.6, 1.4);
      const p0: V3 = [Math.cos(a - half) * r, y, Math.sin(a - half) * r];
      const p1: V3 = [Math.cos(a + half) * r, y, Math.sin(a + half) * r];
      g.face(p0, p1, [p1[0], y1, p1[2]], [p0[0], y1, p0[2]], [Math.cos(a), 0, Math.sin(a)], TreeColors.birchMark);
    }
  const leaves = vary(TreeColors.birchLeaves, random);
  const clumps = simple ? 1 : Birch.minClumps + Math.trunc(random.next() * Birch.clumpRange);
  const clumpScale = simple ? Trees.simpleCrownScale : 1;
  for (let i = 0; i < clumps; ++i) {
    const y = h * random.range(Birch.clumpLowY, Birch.clumpHighY);
    const r = h * random.range(Birch.clumpRadius, Birch.clumpRadius + Birch.clumpRadiusRange) * clumpScale;
    const a = random.range(0, TwoPi);
    const spread = h * Birch.clumpSpread * random.next();
    clump(g, [Math.cos(a) * spread, y, Math.sin(a) * spread], [r, r * Birch.clumpTallness, r], leaves, random, simple);
  }
}

function alder(g: LandBuilder, h: number, random: TreeRandom, simple: boolean): void {
  const trunkR = h * Trees.trunkRadiusPerHeight * 1.2;
  trunk(g, 0, h * Alder.clumpHighY, trunkR, trunkR * Trees.trunkTopTaper, TreeColors.alderBark, simple);
  const leaves = vary(TreeColors.alderLeaves, random);
  const clumps = simple ? 1 : Alder.minClumps + Math.trunc(random.next() * Alder.clumpRange);
  const clumpScale = simple ? Trees.simpleCrownScale : 1;
  for (let i = 0; i < clumps; ++i) {
    const y = h * random.range(Alder.clumpLowY, Alder.clumpHighY);
    const r = h * random.range(Alder.clumpRadius, Alder.clumpRadius + Alder.clumpRadiusRange) * clumpScale;
    const a = random.range(0, TwoPi);
    const spread = h * Alder.clumpSpread * random.next();
    clump(g, [Math.cos(a) * spread, y, Math.sin(a) * spread], [r, r * Alder.clumpFlatness, r], leaves, random, simple);
  }
}

/** Spruce stands, pine stands and mixed broadleaf woods by region; more broadleaf on the edge. */
function chooseKind(mixValue: number, edge: boolean, random: TreeRandom): Kind {
  const r = random.next();
  if (edge && random.next() < Trees.edgeBroadleafChance) return r < 0.6 ? Kind.Birch : Kind.Alder;
  if (mixValue < 0.4) return r < 0.65 ? Kind.Spruce : r < 0.8 ? Kind.Pine : r < 0.95 ? Kind.Birch : Kind.Alder;
  if (mixValue < 0.65) return r < 0.6 ? Kind.Pine : r < 0.8 ? Kind.Spruce : Kind.Birch;
  return r < 0.4 ? Kind.Birch : r < 0.7 ? Kind.Alder : r < 0.9 ? Kind.Spruce : Kind.Pine;
}

function chooseHeight(kind: Kind, random: TreeRandom): number {
  switch (kind) {
    case Kind.Spruce:
      return random.range(12, 24);
    case Kind.Pine:
      return random.range(16, 26);
    case Kind.Birch:
      return random.range(10, 20);
    case Kind.Alder:
      return random.range(8, 16);
  }
}

function juniper(g: LandBuilder, h: number, random: TreeRandom, simple: boolean): void {
  const needles = vary(BushColors.juniper, random);
  const radius = h * Bushes.juniperRadiusPerHeight + Bushes.juniperRadiusBase;
  // A narrow ragged column; near ones get a second, wider lower part.
  spruceTier(g, h * Bushes.juniperFoot, h, radius, needles, random, simple);
  if (!simple) spruceTier(g, h * Bushes.juniperFoot * 0.5, h * 0.6, radius * 1.25, scale(needles, 0.9), random, simple);
}

function shrub(g: LandBuilder, radius: number, random: TreeRandom, simple: boolean): void {
  const leaves = vary(random.next() < 0.5 ? BushColors.shrub : BushColors.willow, random);
  const clumps = simple ? 1 : Bushes.shrubMinClumps + Math.trunc(random.next() * Bushes.shrubClumpRange);
  for (let i = 0; i < clumps; ++i) {
    const r = radius * random.range(0.6, 1) * (simple ? 1.3 : 1);
    const a = random.range(0, TwoPi);
    const spread = radius * Bushes.shrubSpread * random.next();
    clump(g, [Math.cos(a) * spread, r * Bushes.shrubFlatness * 0.7, Math.sin(a) * spread], [r, r * Bushes.shrubFlatness, r], leaves, random, simple);
  }
}

function tuft(g: LandBuilder, h: number, random: TreeRandom): void {
  const green = mix(BushColors.grass, BushColors.dryGrass, random.next());
  const turn = random.range(0, TwoPi);
  g.setNormal([0, 1, 0]);
  for (let b = 0; b < Bushes.tuftBlades; ++b) {
    const a = turn + (TwoPi * b) / Bushes.tuftBlades;
    const bh = h * random.range(0.7, 1);
    const out = bh * Bushes.bladeSpread;
    const side = Bushes.bladeWidth / 2;
    // Each blade a thin triangle, lighter at the tip.
    g.setColor(scale(green, 0.8));
    g.put([-Math.sin(a) * side, 0, Math.cos(a) * side]);
    g.put([Math.sin(a) * side, 0, -Math.cos(a) * side]);
    g.setColor(scale(green, 1.1));
    g.put([Math.cos(a) * out, bh, Math.sin(a) * out]);
  }
}

// --- Buildings ---------------------------------------------------------------------------------

/** Walls with a pitched roof whose ridge runs along x, centred on the origin. Returns the ridge height. */
function gabledBuilding(g: LandBuilder, length: number, depth: number, plinth: number, wallTop: number, pitch: number, overhang: number, walls: Rgb, roof: Rgb): number {
  const hl = length / 2;
  const hd = depth / 2;
  g.box([0, plinth / 2, 0], [length + 0.1, plinth, depth + 0.1], FarmColors.plinth);
  g.box([0, (plinth + wallTop) / 2, 0], [length, wallTop - plinth, depth], walls);
  const ridge = wallTop + hd * pitch;
  // Gables.
  g.setColor(walls);
  for (const side of [1, -1]) {
    g.setNormal([side, 0, 0]);
    g.put([side * hl, wallTop, -hd]);
    g.put([side * hl, wallTop, hd]);
    g.put([side * hl, ridge, 0]);
  }
  // Roof slopes, out past the walls; slightly thick so they read from below.
  const eaveY = wallTop - overhang * pitch;
  const slope = Math.sqrt(1 + pitch * pitch);
  const drop = 0.12;
  for (const side of [1, -1]) {
    const ex = hl + overhang;
    const ez = side * (hd + overhang);
    g.face([-ex, eaveY, ez], [ex, eaveY, ez], [ex, ridge, 0], [-ex, ridge, 0], [0, 1 / slope, (side * pitch) / slope], roof);
    g.face([-ex, eaveY - drop, ez], [ex, eaveY - drop, ez], [ex, eaveY, ez], [-ex, eaveY, ez], [0, 0, side], roof);
    g.face([-ex, eaveY - drop, ez], [-ex, ridge - drop, 0], [ex, ridge - drop, 0], [ex, eaveY - drop, ez], [0, -1, 0], scale(roof, 0.7));
  }
  return ridge;
}

/** A window on a wall facing +z (side 1) or -z (side -1) at `wall` from the middle. */
function houseWindow(g: LandBuilder, x: number, y: number, wall: number, side: number, alongZ = false): void {
  const frameW = House.windowWidth + 2 * House.frameMargin;
  const frameH = House.windowHeight + 2 * House.frameMargin;
  if (alongZ) {
    g.box([side * wall, y, x], [House.frameDepth, frameH, frameW], FarmColors.windowFrame);
    g.box([side * wall, y, x], [House.glassDepth, House.windowHeight, House.windowWidth], FarmColors.glass);
    return;
  }
  g.box([x, y, side * wall], [frameW, frameH, House.frameDepth], FarmColors.windowFrame);
  g.box([x, y, side * wall], [House.windowWidth, House.windowHeight, House.glassDepth], FarmColors.glass);
}

const pick = <T>(list: readonly T[], random: TreeRandom): T => list[Math.trunc(random.next() * list.length) % list.length];

/** A house with its door towards the yard (+z). */
function house(g: LandBuilder, random: TreeRandom, simple: boolean): void {
  const length = random.range(House.length, House.length + House.lengthRange);
  const depth = random.range(House.depth, House.depth + House.depthRange);
  const wallTop = random.range(House.wallTop, House.wallTop + House.wallTopRange);
  const walls = pick(FarmColors.houseWalls, random);
  const roof = pick(FarmColors.roofs, random);
  const ridge = gabledBuilding(g, length, depth, House.plinth, wallTop, House.roofPitch, House.overhang, walls, roof);
  g.box([length * House.chimneyX, (ridge + House.chimneyAboveRidge + wallTop) / 2, 0], [House.chimneySize, ridge + House.chimneyAboveRidge - wallTop, House.chimneySize], FarmColors.chimney);
  if (simple) return;
  const windowY = House.plinth + House.windowSill + House.windowHeight / 2;
  const windows = Math.max(2, Math.trunc(length / House.windowPitch));
  const doorX = -length / 2 + House.windowPitch / 2 + House.doorWidth / 2;
  for (let w = 0; w < windows; ++w) {
    const x = -length / 2 + (length * (w + 0.5)) / windows;
    houseWindow(g, x, windowY, depth / 2, -1);
    if (Math.abs(x - doorX) > House.doorWidth + House.windowWidth / 2) houseWindow(g, x, windowY, depth / 2, 1);
  }
  for (const side of [1, -1]) houseWindow(g, 0, wallTop + (ridge - wallTop) * 0.3, length / 2, side, true);
  g.box([doorX, House.plinth + House.doorHeight / 2, depth / 2], [House.doorWidth, House.doorHeight, House.glassDepth], FarmColors.door);
  g.box([doorX, House.stepHeight / 2, depth / 2 + House.stepDepth / 2], [House.doorWidth + 0.6, House.stepHeight, House.stepDepth], FarmColors.plinth);
}

function barn(g: LandBuilder, random: TreeRandom, simple: boolean): void {
  const length = random.range(Barn.length, Barn.length + Barn.lengthRange);
  const depth = random.range(Barn.depth, Barn.depth + Barn.depthRange);
  const walls = random.next() < 0.6 ? FarmColors.barnWalls[0] : FarmColors.barnWalls[1];
  gabledBuilding(g, length, depth, Barn.plinth, Barn.wallTop, Barn.roofPitch, House.overhang, walls, FarmColors.barnRoof);
  if (!simple) g.box([0, Barn.plinth + Barn.doorHeight / 2, -depth / 2], [Barn.doorWidth, Barn.doorHeight, House.glassDepth], FarmColors.barnDoor);
}

function sauna(g: LandBuilder, simple: boolean): void {
  const ridge = gabledBuilding(g, Sauna.length, Sauna.depth, Sauna.plinth, Sauna.wallTop, Sauna.roofPitch, 0.3, FarmColors.saunaWalls, FarmColors.roofs[0]);
  g.box([Sauna.length * 0.25, (ridge + Sauna.pipeAbove + Sauna.wallTop) / 2, 0], [Sauna.pipeSize, ridge + Sauna.pipeAbove - Sauna.wallTop, Sauna.pipeSize], FarmColors.pipe);
  if (!simple) houseWindow(g, -Sauna.length * 0.2, Sauna.plinth + 1.2, Sauna.depth / 2, 1);
}

/** A post-and-rail fence along local x at local z, with a gate gap. */
function fence(g: LandBuilder, from: number, to: number, z: number): void {
  for (let x = from; x <= to; x += Farms.fencePostPitch)
    if (x < Farms.gateFrom || x > Farms.gateTo) g.box([x, Farms.fencePostHeight / 2, z], [Farms.fencePostSize, Farms.fencePostHeight, Farms.fencePostSize], FarmColors.fence);
  for (const y of Farms.fenceRailHeights)
    for (const [a, b] of [
      [from, Math.min(to, Farms.gateFrom)],
      [Math.max(from, Farms.gateTo), to],
    ])
      if (b > a) g.box([(a + b) / 2, y, z], [b - a, Farms.fenceRailSize, Farms.fenceRailSize / 2], FarmColors.fence);
}

function fruitTree(g: LandBuilder, random: TreeRandom, simple: boolean): void {
  const r = random.range(Farms.fruitCrownRadius, Farms.fruitCrownRadius + Farms.fruitCrownRange);
  trunk(g, 0, Farms.fruitTrunkHeight + r / 2, Farms.fruitTrunkRadius, Farms.fruitTrunkRadius * 0.7, FarmColors.fruitBark, simple);
  clump(g, [0, Farms.fruitTrunkHeight + r * 0.8, 0], [r, r * 0.85, r], vary(FarmColors.fruitLeaves, random), random, simple);
}

// --- A chunk ---------------------------------------------------------------------------------

interface Range {
  from: number;
  to: number;
}
const contains = (range: Range, x: number) => x >= range.from && x < range.to;

function trees(g: LandBuilder, range: Range, track: Track, farms: readonly Farmstead[], simple: boolean): void {
  // A tree stands only outside the open corridor along the line (which closes past the line
  // end) and where its crown keeps clear of the tracks, stations and the crossing road.
  const clear = (x: number, z: number, lateral: number, crown: number) => {
    const pastEnd = x > layout.TerminusEndMeters + Trees.pastEndMeters;
    if (!pastEnd && (lateral < 0 ? -lateral < Trees.minLateralFarSide : lateral < Trees.minLateralCameraSide)) return false;
    return !inYard(farms, x, lateral, crown) && landClear(track, x, z, lateral, crown, Trees.trackClearanceMeters);
  };
  const cell = Trees.cellMeters;
  const lastJ = Math.trunc(Trees.maxLateralMeters / cell);
  const maxLean = Math.tan((Trees.maxLeanDegrees * Math.PI) / 180);
  for (let i = Math.floor(range.from / cell); i * cell < range.to; ++i)
    for (let j = -lastJ; j < lastJ; ++j) {
      const random = new TreeRandom(i, j);
      const x = (i + 0.5 + random.range(-0.5, 0.5) * Trees.jitter) * cell;
      const lateral = (j + 0.5 + random.range(-0.5, 0.5) * Trees.jitter) * cell;
      if (!contains(range, x) || x < 0) continue;
      const edge = Math.abs(lateral) < Trees.edgeLateral;
      let density = Trees.loneTreeDensity + (Trees.fullDensity - Trees.loneTreeDensity) * forestCover(x, lateral);
      if (edge) density *= Trees.edgeDensity;
      if (random.next() > density) continue;
      const kind = chooseKind(standMix(x, lateral), edge, random);
      const height = chooseHeight(kind, random) * (edge ? Trees.edgeScale + 0.35 * random.next() : 1);
      const z = track.mainLineLateralAt(x) + lateral;
      if (!clear(x, z, lateral, height * CrownFraction[kind])) continue;
      const plain = simple || Math.abs(lateral) > Trees.detailLateralMeters;
      g.setPlace(x, z, random.range(-maxLean, maxLean), random.range(-maxLean, maxLean));
      if (kind === Kind.Spruce) spruce(g, height, random, plain);
      else if (kind === Kind.Pine) pine(g, height, random, plain);
      else if (kind === Kind.Birch) birch(g, height, random, plain);
      else alder(g, height, random, plain);
    }
}

function bushes(g: LandBuilder, range: Range, track: Track, farms: readonly Farmstead[], simple: boolean): void {
  const cell = Bushes.cellMeters;
  const lastJ = Math.trunc(Bushes.maxLateralMeters / cell);
  for (let i = Math.floor(range.from / cell); i * cell < range.to; ++i)
    for (let j = -lastJ; j < lastJ; ++j) {
      // Salted apart from the trees' grid so bushes do not line up with them.
      const random = new TreeRandom(i + 7919, j - 7907);
      const x = (i + random.next()) * cell;
      const lateral = (j + random.next()) * cell;
      if (!contains(range, x) || x < 0 || Math.abs(lateral) < Bushes.minLateralMeters) continue;
      // Most bushes grow where the forest thins out, some under the trees and on the verge.
      const cover = forestCover(x, lateral);
      const edge = 1 - Math.abs(cover - 0.5) * 2;
      let density = Bushes.undergrowthDensity * cover + Bushes.edgeDensity * edge;
      if (Math.abs(lateral) > Bushes.vergeFrom && Math.abs(lateral) < Bushes.vergeTo) density += Bushes.vergeDensity;
      if (random.next() > density) continue;
      const mixValue = standMix(x, lateral);
      const isJuniper = random.next() < (mixValue > 0.4 && mixValue < 0.65 ? Bushes.pineStandJuniperChance : Bushes.juniperChance);
      const height = random.range(Bushes.juniperHeight, Bushes.juniperHeight + Bushes.juniperHeightRange);
      const radius = isJuniper ? height * Bushes.juniperRadiusPerHeight + Bushes.juniperRadiusBase : random.range(Bushes.shrubRadius, Bushes.shrubRadius + Bushes.shrubRadiusRange);
      const z = track.mainLineLateralAt(x) + lateral;
      if (inYard(farms, x, lateral, radius) || !landClear(track, x, z, lateral, radius, Bushes.trackClearanceMeters)) continue;
      const plain = simple || Math.abs(lateral) > Trees.detailLateralMeters;
      g.setPlace(x, z);
      if (isJuniper) juniper(g, height, random, plain);
      else shrub(g, radius, random, plain);
    }
}

function tufts(g: LandBuilder, range: Range, track: Track, farms: readonly Farmstead[]): void {
  const cell = Bushes.tuftCellMeters;
  const lastJ = Math.trunc(Bushes.tuftTo / cell);
  for (let i = Math.floor(range.from / cell); i * cell < range.to; ++i)
    for (let j = -lastJ; j < lastJ; ++j) {
      const random = new TreeRandom(i - 4243, j + 4253);
      const x = (i + random.next()) * cell;
      const lateral = (j + random.next()) * cell;
      const off = Math.abs(lateral);
      if (!contains(range, x) || x < 0 || off < Bushes.tuftFrom || off > Bushes.tuftTo) continue;
      if (random.next() > (off < Bushes.tuftNearTo ? Bushes.tuftNearDensity : Bushes.tuftFarDensity)) continue;
      const z = track.mainLineLateralAt(x) + lateral;
      if (inYard(farms, x, lateral, 0) || !landClear(track, x, z, lateral, 0, Bushes.tuftTrackClearance)) continue;
      g.setPlace(x, z);
      tuft(g, random.range(Bushes.tuftHeight, Bushes.tuftHeight + Bushes.tuftHeightRange), random);
    }
}

function farmyards(g: LandBuilder, range: Range, track: Track, farms: readonly Farmstead[], simple: boolean): void {
  for (const farm of farms) {
    if (!contains(range, farm.x)) continue;
    const random = new TreeRandom(farm.seed, 991);
    const baseZ = track.mainLineLateralAt(farm.x) + farm.lateral;
    const plain = simple || Math.abs(farm.lateral) > Trees.detailLateralMeters * 2;
    const fc = Math.cos(farm.yaw);
    const fs = Math.sin(farm.yaw);
    const building = (localX: number, localZ: number, yaw: number) => g.setPlace(farm.x + localX * fc - localZ * fs, baseZ + localX * fs + localZ * fc, 0, 0, farm.yaw + yaw);
    if (farm.village) {
      building(0, -farm.radius * 0.3, 0);
      house(g, random, plain);
    } else {
      building(Farms.houseX, Farms.houseZ, 0);
      house(g, random, plain);
      building(Farms.barnX, Farms.barnZ, HalfPi);
      barn(g, random, plain);
      building(Farms.saunaX, Farms.saunaZ, 0);
      sauna(g, plain);
    }
    if (!plain) {
      building(0, 0, 0);
      const half = farm.radius * Farms.fenceLength * 0.5;
      fence(g, -half, half, -farm.radius * Farms.fenceInset);
    }
    // Apple trees on the far side of the yard.
    const fruitTrees = Farms.minFruitTrees + Math.trunc(random.next() * Farms.fruitTreeRange);
    for (let t = 0; t < fruitTrees; ++t) {
      const lx = random.range(-farm.radius * 0.6, farm.radius * 0.3);
      const lz = random.range(farm.radius * 0.35, farm.radius * 0.8);
      building(farm.village ? lx * 0.6 : lx - 4, lz, 0);
      fruitTree(g, random, plain);
    }
  }
}

/** The treeline's height at step i of a run (salt tells the runs apart), tree tips above it. */
function treelineHeight(i: number, along: number, salt: number): number {
  const canopy = Horizon.height + Horizon.heightRange * noise(along, salt * 500, Horizon.heightNoiseMeters, 10 + salt);
  const tip = unit(i, salt, 13) < Horizon.tipChance ? Horizon.tipRise * unit(i, salt, 14) : 0;
  return canopy + tip + Horizon.tipJitter * unit(i, salt, 11);
}

const treelineColor = (along: number, salt: number): Rgb =>
  mix(Horizon.front, Horizon.light, smoothstep((noise(along, salt * 300, 120, 12) - 0.55) / 0.2));

/** One step of the treeline: a front face with the ragged top, the canopy sloping back and a back face. */
function treelineStep(g: LandBuilder, a: V3, b: V3, ha: number, hb: number, out: V3, color: Rgb): void {
  const at: V3 = [a[0], a[1] + ha, a[2]];
  const bt: V3 = [b[0], b[1] + hb, b[2]];
  const sx = out[0] * Horizon.depth;
  const sz = out[2] * Horizon.depth;
  const ab: V3 = [a[0] + sx, a[1] + ha * Horizon.backHeight, a[2] + sz];
  const bb: V3 = [b[0] + sx, b[1] + hb * Horizon.backHeight, b[2] + sz];
  const inward: V3 = [-out[0], 0, -out[2]];
  g.face(a, b, bt, at, inward, color);
  g.face(at, bt, bb, ab, normalize([inward[0] * 0.3, 1, inward[2] * 0.3]), Horizon.top);
  g.face([ab[0], a[1], ab[2]], [bb[0], b[1], bb[2]], bb, ab, out, scale(color, 0.8));
}

function horizon(g: LandBuilder, range: Range, track: Track): void {
  g.setPlace(0, 0);
  const step = Horizon.stepMeters;
  for (const side of [1, -1]) {
    const salt = side > 0 ? 1 : 2;
    const frontAt = (x: number): V3 => {
      const lateral = side * (Horizon.nearLateral + Horizon.lateralRange * noise(x, salt * 1000, Horizon.wanderNoiseMeters, 9));
      return [x, 0, track.mainLineLateralAt(x) + lateral];
    };
    for (let i = Math.floor(range.from / step); i * step < range.to; ++i) {
      const x0 = i * step;
      const x1 = x0 + step;
      treelineStep(g, frontAt(x0), frontAt(x1), treelineHeight(i, x0, salt), treelineHeight(i + 1, x1, salt), [0, 0, side], treelineColor(x0, salt));
    }
  }
  // Behind the start of the line, across it.
  if (contains(range, 0)) {
    const lineZ = track.mainLineLateralAt(0);
    const steps = Math.trunc((2 * Horizon.startWallHalfWidth) / step);
    for (let i = 0; i < steps; ++i) {
      const z0 = lineZ - Horizon.startWallHalfWidth + i * step;
      const z1 = z0 + step;
      treelineStep(g, [Horizon.startWallX, 0, z0], [Horizon.startWallX, 0, z1], treelineHeight(i, z0, 3), treelineHeight(i + 1, z1, 3), [-1, 0, 0], treelineColor(z0, 3));
    }
  }
}

// --- The landscape -----------------------------------------------------------------------------

/** Chunks nearer than this to the camera get the detailed trees. */
const FarDetailMeters = 300;
/** Chunks are built until about this much time has gone in a frame. */
const BuildBudgetMilliseconds = 6;

interface Chunk {
  detailed?: THREE.Mesh;
  simple?: THREE.Mesh;
}

/**
 * The land along the whole line: the tinted ground is built at once, the vegetation, farms and
 * treeline chunk by chunk as the camera comes near, in a detailed and a simple version (the
 * change happens in the haze), and kept once built.
 */
export class Landscape {
  readonly group = new THREE.Group();
  private readonly material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  private readonly groundMaterial: THREE.MeshLambertMaterial;
  private readonly farms: Farmstead[];
  private readonly chunks = new Map<number, Chunk>();
  private readonly firstChunk: number;
  private readonly lastChunk: number;

  constructor(
    private readonly track: Track,
    grassColor: number,
  ) {
    this.farms = farmsteads(track);
    this.groundMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, color: grassColor });
    this.group.add(this.buildGround());
    this.firstChunk = Math.floor(-Ground.beyondEndsMeters / 2 / ChunkMeters);
    this.lastChunk = Math.floor((track.lengthMeters + Ground.beyondEndsMeters / 2) / ChunkMeters);
  }

  /** Shows the chunks within `viewMeters` of the camera, building the missing ones nearest first. */
  update(cameraX: number, viewMeters: number): void {
    const wanted: { index: number; detailed: boolean; distance: number }[] = [];
    for (const chunk of this.chunks.values()) {
      if (chunk.detailed) chunk.detailed.visible = false;
      if (chunk.simple) chunk.simple.visible = false;
    }
    const from = Math.max(this.firstChunk, Math.floor((cameraX - viewMeters) / ChunkMeters));
    const to = Math.min(this.lastChunk, Math.floor((cameraX + viewMeters) / ChunkMeters));
    for (let index = from; index <= to; ++index) {
      const distance = Math.max(0, Math.abs((index + 0.5) * ChunkMeters - cameraX) - ChunkMeters / 2);
      wanted.push({ index, detailed: distance < FarDetailMeters, distance });
    }
    wanted.sort((a, b) => a.distance - b.distance);
    const start = performance.now();
    for (const { index, detailed } of wanted) {
      let chunk = this.chunks.get(index);
      if (!chunk) this.chunks.set(index, (chunk = {}));
      let mesh = detailed ? chunk.detailed : chunk.simple;
      if (!mesh) {
        // Over the budget: show the other version if it is there, else leave the chunk for later.
        if (performance.now() - start > BuildBudgetMilliseconds) {
          const other = detailed ? chunk.simple : chunk.detailed;
          if (other) other.visible = true;
          continue;
        }
        mesh = this.buildChunk(index, !detailed);
        this.group.add(mesh);
        if (detailed) chunk.detailed = mesh;
        else chunk.simple = mesh;
      }
      mesh.visible = true;
    }
  }

  /** Builds every chunk the camera may see from x within `viewMeters` (for tests and checks). */
  buildAround(cameraX: number, viewMeters: number): void {
    for (let i = 0; i < 1000; ++i) {
      const before = this.chunkCount();
      this.update(cameraX, viewMeters);
      if (this.chunkCount() === before) return;
    }
  }

  dispose(): void {
    this.group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    this.material.dispose();
    this.groundMaterial.dispose();
  }

  private chunkCount(): number {
    let count = 0;
    for (const chunk of this.chunks.values()) count += (chunk.detailed ? 1 : 0) + (chunk.simple ? 1 : 0);
    return count;
  }

  private buildChunk(index: number, simple: boolean): THREE.Mesh {
    const range = { from: index * ChunkMeters, to: (index + 1) * ChunkMeters };
    const g = new LandBuilder();
    trees(g, range, this.track, this.farms, simple);
    bushes(g, range, this.track, this.farms, simple);
    farmyards(g, range, this.track, this.farms, simple);
    horizon(g, range, this.track);
    if (!simple) tufts(g, range, this.track, this.farms);
    return g.build(this.material);
  }

  /**
   * The ground as a grid of cells, each corner tinted: lush and dry meadow patches, a lighter
   * mown verge along the line and yards, a darker, browner floor under the forest.
   */
  private buildGround(): THREE.Mesh {
    const cell = Ground.cellMeters;
    const fromX = -Ground.beyondEndsMeters;
    const columns = Math.ceil((this.track.lengthMeters + 2 * Ground.beyondEndsMeters) / cell);
    const rows = Math.ceil((2 * Ground.halfWidthMeters) / cell);
    const positions: number[] = [];
    const colors: number[] = [];
    for (let i = 0; i <= columns; ++i) {
      const x = fromX + i * cell;
      const lineZ = this.track.mainLineLateralAt(Math.min(Math.max(x, 0), this.track.lengthMeters));
      for (let j = 0; j <= rows; ++j) {
        const z = -Ground.halfWidthMeters + j * cell;
        const tint = groundTint(this.track, this.farms, x, z - lineZ);
        positions.push(x, 0, z);
        colors.push(linear(tint[0]), linear(tint[1]), linear(tint[2]));
      }
    }
    const indices: number[] = [];
    const at = (i: number, j: number) => i * (rows + 1) + j;
    for (let i = 0; i < columns; ++i)
      for (let j = 0; j < rows; ++j) indices.push(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i + 1, j));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return new THREE.Mesh(geometry, this.groundMaterial);
  }
}
