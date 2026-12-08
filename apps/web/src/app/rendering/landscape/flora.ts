import { LandBuilder } from './land-builder';
import { Rgb, TreeRandom, TwoPi, V3, mix, normalize, scale } from './land-common';

// Trees (spruce, pine, birch, alder), bushes, junipers and grass tufts of the Estonian forest.

export const Trees = {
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
export const Spruce = {
  tiers: 5,
  simpleTiers: 1,
  segments: 8,
  simpleSegments: 6,
  firstTierY: 0.07,
  tiersSpan: 0.8,
  tierHeight: 0.3,
  baseRadius: 0.21,
  topRadius: 0.05,
  undersideRise: 0.08,
  notchRadius: 0.8,
  edgeJitter: 0.18,
  undersideShade: 0.7,
};
export const Pine = {
  crownStart: 0.62,
  greyPart: 0.6,
  minClumps: 3,
  clumpRange: 3,
  clumpLowY: 0.7,
  clumpHighY: 0.93,
  clumpSpread: 0.1,
  clumpRadius: 0.11,
  clumpRadiusRange: 0.06,
  clumpFlatness: 0.6,
};
export const Birch = {
  radiusPerHeight: 0.011,
  marks: 6,
  marksUpTo: 0.6,
  markHalfAngle: 0.7,
  markHeight: 0.06,
  markLift: 1.03,
  minClumps: 3,
  clumpRange: 2,
  clumpLowY: 0.5,
  clumpHighY: 0.82,
  clumpSpread: 0.08,
  clumpRadius: 0.14,
  clumpRadiusRange: 0.06,
  clumpTallness: 1.4,
};
export const Alder = {
  minClumps: 4,
  clumpRange: 3,
  clumpLowY: 0.45,
  clumpHighY: 0.78,
  clumpSpread: 0.12,
  clumpRadius: 0.15,
  clumpRadiusRange: 0.07,
  clumpFlatness: 0.85,
};
export const TreeColors = {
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

export const Bushes = {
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
export const BushColors = {
  juniper: [52, 78, 62] as Rgb,
  shrub: [66, 112, 44] as Rgb,
  willow: [86, 128, 60] as Rgb,
  grass: [124, 146, 68] as Rgb,
  dryGrass: [172, 162, 98] as Rgb,
};

// --- Trees, bushes and tufts ------------------------------------------------------------------

export enum Kind {
  Spruce,
  Pine,
  Birch,
  Alder,
}

export const CrownFraction: Record<Kind, number> = {
  [Kind.Spruce]: 0.21,
  [Kind.Pine]: 0.2,
  [Kind.Birch]: 0.22,
  [Kind.Alder]: 0.27,
};

/** A tapered trunk from y0 to y1 at the origin. */
export function trunk(
  g: LandBuilder,
  y0: number,
  y1: number,
  r0: number,
  r1: number,
  color: Rgb,
  simple: boolean,
): void {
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
export function clump(
  g: LandBuilder,
  c: V3,
  radii: V3,
  color: Rgb,
  random: TreeRandom,
  simple: boolean,
): void {
  const rings = simple ? Trees.simpleClumpRings : Trees.clumpRings;
  const segments = simple ? Trees.simpleClumpSegments : Trees.clumpSegments;
  const turn = random.range(0, TwoPi);
  const jitter = Array.from(
    { length: (rings + 1) * segments },
    () => 1 + random.range(-Trees.clumpJitter, Trees.clumpJitter),
  );
  const vertex = (ring: number, segment: number) => {
    const polar = (Math.PI * ring) / rings;
    const azimuth = turn + (TwoPi * (segment % segments)) / segments;
    // The poles stay whole so the clump has no holes.
    const k = ring === 0 || ring === rings ? 1 : jitter[ring * segments + (segment % segments)];
    const n: V3 = [
      Math.sin(polar) * Math.cos(azimuth),
      Math.cos(polar),
      Math.sin(polar) * Math.sin(azimuth),
    ];
    const under = n[1] < 0 ? 1 + (Trees.clumpUnderShade - 1) * -n[1] : 1;
    g.shaded(
      [c[0] + n[0] * radii[0] * k, c[1] + n[1] * radii[1] * k, c[2] + n[2] * radii[2] * k],
      n,
      color,
      under,
    );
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
export function spruceTier(
  g: LandBuilder,
  baseY: number,
  tipY: number,
  radius: number,
  color: Rgb,
  random: TreeRandom,
  simple: boolean,
): void {
  const segments = simple ? Spruce.simpleSegments : Spruce.segments;
  const turn = random.range(0, TwoPi);
  const edge: V3[] = [];
  for (let s = 0; s < segments; ++s) {
    const a = turn + (TwoPi * s) / segments;
    const r =
      radius *
      (s % 2 === 0 ? 1 : Spruce.notchRadius) *
      (1 + random.range(-Spruce.edgeJitter, Spruce.edgeJitter));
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
export const vary = (base: Rgb, random: TreeRandom): Rgb =>
  scale(
    mix(base, TreeColors.yellowing, random.range(0, Trees.maxYellowing)),
    Trees.minBrightness + random.range(0, Trees.brightnessRange),
  );

export function spruce(g: LandBuilder, h: number, random: TreeRandom, simple: boolean): void {
  const trunkR = h * Trees.trunkRadiusPerHeight;
  trunk(
    g,
    0,
    h * Spruce.firstTierY + h * Spruce.tierHeight * 0.3,
    trunkR,
    trunkR * 0.8,
    TreeColors.spruceBark,
    simple,
  );
  const needles = vary(TreeColors.spruceNeedles, random);
  const tiers = simple ? Spruce.simpleTiers : Spruce.tiers;
  for (let t = 0; t < tiers; ++t) {
    const f = tiers > 1 ? t / (tiers - 1) : 0;
    const baseY = h * (Spruce.firstTierY + (Spruce.tiersSpan - Spruce.firstTierY) * f);
    // A single tier (distant trees) reaches from the lowest branches to the top.
    const tipY = t === tiers - 1 ? h : baseY + h * Spruce.tierHeight;
    const radius = h * (Spruce.baseRadius + (Spruce.topRadius - Spruce.baseRadius) * f);
    // Lower tiers are a little darker, deeper in the shade of those above.
    spruceTier(
      g,
      baseY,
      Math.min(tipY, h),
      radius,
      scale(needles, 0.88 + 0.12 * f),
      random,
      simple,
    );
  }
}

export function pine(g: LandBuilder, h: number, random: TreeRandom, simple: boolean): void {
  const trunkR = h * Trees.trunkRadiusPerHeight;
  const greyTop = h * Pine.crownStart * Pine.greyPart;
  const midR = trunkR + (trunkR * Trees.trunkTopTaper - trunkR) * Pine.greyPart;
  trunk(g, 0, greyTop, trunkR, midR, TreeColors.pineBarkLow, simple);
  trunk(
    g,
    greyTop,
    h * Pine.clumpHighY,
    midR,
    trunkR * Trees.trunkTopTaper,
    TreeColors.pineBarkHigh,
    simple,
  );
  const needles = vary(TreeColors.pineNeedles, random);
  // Distant trees get one larger clump for the whole crown.
  const clumps = simple ? 1 : Pine.minClumps + Math.trunc(random.next() * Pine.clumpRange);
  const clumpScale = simple ? Trees.simpleCrownScale : 1;
  for (let i = 0; i < clumps; ++i) {
    const y = h * random.range(Pine.clumpLowY, Pine.clumpHighY);
    const r =
      h * random.range(Pine.clumpRadius, Pine.clumpRadius + Pine.clumpRadiusRange) * clumpScale;
    // Lower clumps sit further out, as on an old pine.
    const spread = h * Pine.clumpSpread * (1 + ((Pine.clumpHighY * h - y) / h) * 2);
    const a = random.range(0, TwoPi);
    const cx = Math.cos(a) * spread * random.next();
    const cz = Math.sin(a) * spread * random.next();
    clump(g, [cx, y, cz], [r, r * Pine.clumpFlatness, r], needles, random, simple);
  }
}

export function birch(g: LandBuilder, h: number, random: TreeRandom, simple: boolean): void {
  const trunkR = h * Birch.radiusPerHeight;
  trunk(
    g,
    0,
    h * Birch.clumpHighY,
    trunkR,
    trunkR * Trees.trunkTopTaper,
    TreeColors.birchBark,
    simple,
  );
  if (!simple)
    for (let m = 0; m < Birch.marks; ++m) {
      const y = h * Birch.marksUpTo * random.next();
      const a = random.range(0, TwoPi);
      const r =
        trunkR * (1 - ((1 - Trees.trunkTopTaper) * y) / (h * Birch.clumpHighY)) * Birch.markLift;
      // A dark band just outside the bark, over part of the trunk's girth.
      const half = Birch.markHalfAngle * random.range(0.6, 1.4);
      const y1 = y + Birch.markHeight * random.range(0.6, 1.4);
      const p0: V3 = [Math.cos(a - half) * r, y, Math.sin(a - half) * r];
      const p1: V3 = [Math.cos(a + half) * r, y, Math.sin(a + half) * r];
      g.face(
        p0,
        p1,
        [p1[0], y1, p1[2]],
        [p0[0], y1, p0[2]],
        [Math.cos(a), 0, Math.sin(a)],
        TreeColors.birchMark,
      );
    }
  const leaves = vary(TreeColors.birchLeaves, random);
  const clumps = simple ? 1 : Birch.minClumps + Math.trunc(random.next() * Birch.clumpRange);
  const clumpScale = simple ? Trees.simpleCrownScale : 1;
  for (let i = 0; i < clumps; ++i) {
    const y = h * random.range(Birch.clumpLowY, Birch.clumpHighY);
    const r =
      h * random.range(Birch.clumpRadius, Birch.clumpRadius + Birch.clumpRadiusRange) * clumpScale;
    const a = random.range(0, TwoPi);
    const spread = h * Birch.clumpSpread * random.next();
    clump(
      g,
      [Math.cos(a) * spread, y, Math.sin(a) * spread],
      [r, r * Birch.clumpTallness, r],
      leaves,
      random,
      simple,
    );
  }
}

export function alder(g: LandBuilder, h: number, random: TreeRandom, simple: boolean): void {
  const trunkR = h * Trees.trunkRadiusPerHeight * 1.2;
  trunk(
    g,
    0,
    h * Alder.clumpHighY,
    trunkR,
    trunkR * Trees.trunkTopTaper,
    TreeColors.alderBark,
    simple,
  );
  const leaves = vary(TreeColors.alderLeaves, random);
  const clumps = simple ? 1 : Alder.minClumps + Math.trunc(random.next() * Alder.clumpRange);
  const clumpScale = simple ? Trees.simpleCrownScale : 1;
  for (let i = 0; i < clumps; ++i) {
    const y = h * random.range(Alder.clumpLowY, Alder.clumpHighY);
    const r =
      h * random.range(Alder.clumpRadius, Alder.clumpRadius + Alder.clumpRadiusRange) * clumpScale;
    const a = random.range(0, TwoPi);
    const spread = h * Alder.clumpSpread * random.next();
    clump(
      g,
      [Math.cos(a) * spread, y, Math.sin(a) * spread],
      [r, r * Alder.clumpFlatness, r],
      leaves,
      random,
      simple,
    );
  }
}

/** Spruce stands, pine stands and mixed broadleaf woods by region; more broadleaf on the edge. */
export function chooseKind(mixValue: number, edge: boolean, random: TreeRandom): Kind {
  const r = random.next();
  if (edge && random.next() < Trees.edgeBroadleafChance) return r < 0.6 ? Kind.Birch : Kind.Alder;
  if (mixValue < 0.4)
    return r < 0.65 ? Kind.Spruce : r < 0.8 ? Kind.Pine : r < 0.95 ? Kind.Birch : Kind.Alder;
  if (mixValue < 0.65) return r < 0.6 ? Kind.Pine : r < 0.8 ? Kind.Spruce : Kind.Birch;
  return r < 0.4 ? Kind.Birch : r < 0.7 ? Kind.Alder : r < 0.9 ? Kind.Spruce : Kind.Pine;
}

export function chooseHeight(kind: Kind, random: TreeRandom): number {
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

export function juniper(g: LandBuilder, h: number, random: TreeRandom, simple: boolean): void {
  const needles = vary(BushColors.juniper, random);
  const radius = h * Bushes.juniperRadiusPerHeight + Bushes.juniperRadiusBase;
  // A narrow ragged column; near ones get a second, wider lower part.
  spruceTier(g, h * Bushes.juniperFoot, h, radius, needles, random, simple);
  if (!simple)
    spruceTier(
      g,
      h * Bushes.juniperFoot * 0.5,
      h * 0.6,
      radius * 1.25,
      scale(needles, 0.9),
      random,
      simple,
    );
}

export function shrub(g: LandBuilder, radius: number, random: TreeRandom, simple: boolean): void {
  const leaves = vary(random.next() < 0.5 ? BushColors.shrub : BushColors.willow, random);
  const clumps = simple
    ? 1
    : Bushes.shrubMinClumps + Math.trunc(random.next() * Bushes.shrubClumpRange);
  for (let i = 0; i < clumps; ++i) {
    const r = radius * random.range(0.6, 1) * (simple ? 1.3 : 1);
    const a = random.range(0, TwoPi);
    const spread = radius * Bushes.shrubSpread * random.next();
    clump(
      g,
      [Math.cos(a) * spread, r * Bushes.shrubFlatness * 0.7, Math.sin(a) * spread],
      [r, r * Bushes.shrubFlatness, r],
      leaves,
      random,
      simple,
    );
  }
}

export function tuft(g: LandBuilder, h: number, random: TreeRandom): void {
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
