import { layout, Track } from '@raudtee/simulation';
import { barn, fence, fruitTree, house, sauna } from './farm-buildings';
import {
  Birch,
  Bushes,
  CrownFraction,
  Kind,
  Pine,
  Spruce,
  Trees,
  alder,
  birch,
  chooseHeight,
  chooseKind,
  juniper,
  pine,
  shrub,
  spruce,
  tuft,
} from './flora';
import { LandBuilder } from './land-builder';
import {
  HalfPi,
  Rgb,
  TreeRandom,
  V3,
  mix,
  noise,
  normalize,
  scale,
  smoothstep,
  unit,
} from './land-common';
import { Farms, Farmstead, forestCover, inYard, landClear, standMix } from './land-placement';

// One chunk of land along the line: its trees, bushes, tufts, farmyards and the distant treeline.

export const Horizon = {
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


/** The land is built in chunks of this length along the line. */
export const ChunkMeters = 100;

// --- A chunk ---------------------------------------------------------------------------------

export interface Range {
  from: number;
  to: number;
}
export const contains = (range: Range, x: number) => x >= range.from && x < range.to;

export function trees(
  g: LandBuilder,
  range: Range,
  track: Track,
  farms: readonly Farmstead[],
  simple: boolean,
): void {
  // A tree stands only outside the open corridor along the line (which closes past the line
  // end) and where its crown keeps clear of the tracks, stations and the crossing road.
  const clear = (x: number, z: number, lateral: number, crown: number) => {
    const pastEnd = x > layout.TerminusEndMeters + Trees.pastEndMeters;
    if (
      !pastEnd &&
      (lateral < 0 ? -lateral < Trees.minLateralFarSide : lateral < Trees.minLateralCameraSide)
    )
      return false;
    return (
      !inYard(farms, x, lateral, crown) &&
      landClear(track, x, z, lateral, crown, Trees.trackClearanceMeters)
    );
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
      let density =
        Trees.loneTreeDensity +
        (Trees.fullDensity - Trees.loneTreeDensity) * forestCover(x, lateral);
      if (edge) density *= Trees.edgeDensity;
      if (random.next() > density) continue;
      const kind = chooseKind(standMix(x, lateral), edge, random);
      const height =
        chooseHeight(kind, random) * (edge ? Trees.edgeScale + 0.35 * random.next() : 1);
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

export function bushes(
  g: LandBuilder,
  range: Range,
  track: Track,
  farms: readonly Farmstead[],
  simple: boolean,
): void {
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
      if (Math.abs(lateral) > Bushes.vergeFrom && Math.abs(lateral) < Bushes.vergeTo)
        density += Bushes.vergeDensity;
      if (random.next() > density) continue;
      const mixValue = standMix(x, lateral);
      const isJuniper =
        random.next() <
        (mixValue > 0.4 && mixValue < 0.65 ? Bushes.pineStandJuniperChance : Bushes.juniperChance);
      const height = random.range(
        Bushes.juniperHeight,
        Bushes.juniperHeight + Bushes.juniperHeightRange,
      );
      const radius = isJuniper
        ? height * Bushes.juniperRadiusPerHeight + Bushes.juniperRadiusBase
        : random.range(Bushes.shrubRadius, Bushes.shrubRadius + Bushes.shrubRadiusRange);
      const z = track.mainLineLateralAt(x) + lateral;
      if (
        inYard(farms, x, lateral, radius) ||
        !landClear(track, x, z, lateral, radius, Bushes.trackClearanceMeters)
      )
        continue;
      const plain = simple || Math.abs(lateral) > Trees.detailLateralMeters;
      g.setPlace(x, z);
      if (isJuniper) juniper(g, height, random, plain);
      else shrub(g, radius, random, plain);
    }
}

export function tufts(
  g: LandBuilder,
  range: Range,
  track: Track,
  farms: readonly Farmstead[],
): void {
  const cell = Bushes.tuftCellMeters;
  const lastJ = Math.trunc(Bushes.tuftTo / cell);
  for (let i = Math.floor(range.from / cell); i * cell < range.to; ++i)
    for (let j = -lastJ; j < lastJ; ++j) {
      const random = new TreeRandom(i - 4243, j + 4253);
      const x = (i + random.next()) * cell;
      const lateral = (j + random.next()) * cell;
      const off = Math.abs(lateral);
      if (!contains(range, x) || x < 0 || off < Bushes.tuftFrom || off > Bushes.tuftTo) continue;
      if (
        random.next() > (off < Bushes.tuftNearTo ? Bushes.tuftNearDensity : Bushes.tuftFarDensity)
      )
        continue;
      const z = track.mainLineLateralAt(x) + lateral;
      if (
        inYard(farms, x, lateral, 0) ||
        !landClear(track, x, z, lateral, 0, Bushes.tuftTrackClearance)
      )
        continue;
      g.setPlace(x, z);
      tuft(g, random.range(Bushes.tuftHeight, Bushes.tuftHeight + Bushes.tuftHeightRange), random);
    }
}

export function farmyards(
  g: LandBuilder,
  range: Range,
  track: Track,
  farms: readonly Farmstead[],
  simple: boolean,
): void {
  for (const farm of farms) {
    if (!contains(range, farm.x)) continue;
    const random = new TreeRandom(farm.seed, 991);
    const baseZ = track.mainLineLateralAt(farm.x) + farm.lateral;
    const plain = simple || Math.abs(farm.lateral) > Trees.detailLateralMeters * 2;
    const fc = Math.cos(farm.yaw);
    const fs = Math.sin(farm.yaw);
    const building = (localX: number, localZ: number, yaw: number) =>
      g.setPlace(
        farm.x + localX * fc - localZ * fs,
        baseZ + localX * fs + localZ * fc,
        0,
        0,
        farm.yaw + yaw,
      );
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
export function treelineHeight(i: number, along: number, salt: number): number {
  const canopy =
    Horizon.height +
    Horizon.heightRange * noise(along, salt * 500, Horizon.heightNoiseMeters, 10 + salt);
  const tip = unit(i, salt, 13) < Horizon.tipChance ? Horizon.tipRise * unit(i, salt, 14) : 0;
  return canopy + tip + Horizon.tipJitter * unit(i, salt, 11);
}

export const treelineColor = (along: number, salt: number): Rgb =>
  mix(Horizon.front, Horizon.light, smoothstep((noise(along, salt * 300, 120, 12) - 0.55) / 0.2));

/** One step of the treeline: a front face with the ragged top, the canopy sloping back and a back face. */
export function treelineStep(
  g: LandBuilder,
  a: V3,
  b: V3,
  ha: number,
  hb: number,
  out: V3,
  color: Rgb,
): void {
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

export function horizon(g: LandBuilder, range: Range, track: Track): void {
  g.setPlace(0, 0);
  const step = Horizon.stepMeters;
  for (const side of [1, -1]) {
    const salt = side > 0 ? 1 : 2;
    const frontAt = (x: number): V3 => {
      const lateral =
        side *
        (Horizon.nearLateral +
          Horizon.lateralRange * noise(x, salt * 1000, Horizon.wanderNoiseMeters, 9));
      return [x, 0, track.mainLineLateralAt(x) + lateral];
    };
    for (let i = Math.floor(range.from / step); i * step < range.to; ++i) {
      const x0 = i * step;
      const x1 = x0 + step;
      treelineStep(
        g,
        frontAt(x0),
        frontAt(x1),
        treelineHeight(i, x0, salt),
        treelineHeight(i + 1, x1, salt),
        [0, 0, side],
        treelineColor(x0, salt),
      );
    }
  }
  // Behind the start of the line, across it.
  if (contains(range, 0)) {
    const lineZ = track.mainLineLateralAt(0);
    const steps = Math.trunc((2 * Horizon.startWallHalfWidth) / step);
    for (let i = 0; i < steps; ++i) {
      const z0 = lineZ - Horizon.startWallHalfWidth + i * step;
      const z1 = z0 + step;
      treelineStep(
        g,
        [Horizon.startWallX, 0, z0],
        [Horizon.startWallX, 0, z1],
        treelineHeight(i, z0, 3),
        treelineHeight(i + 1, z1, 3),
        [-1, 0, 0],
        treelineColor(z0, 3),
      );
    }
  }
}
