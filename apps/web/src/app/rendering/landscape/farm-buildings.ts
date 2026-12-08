import { clump, trunk, vary } from './flora';
import { LandBuilder } from './land-builder';
import { Rgb, TreeRandom, scale } from './land-common';
import { Farms } from './land-placement';

// Farmstead buildings: houses, barns, saunas, fences and fruit trees.

export const House = {
  length: 9,
  lengthRange: 4,
  depth: 6.5,
  depthRange: 1.5,
  wallTop: 2.8,
  wallTopRange: 0.5,
  plinth: 0.45,
  roofPitch: 0.75,
  overhang: 0.45,
  windowPitch: 3,
  windowWidth: 0.95,
  windowHeight: 1.15,
  windowSill: 1.0,
  frameMargin: 0.1,
  frameDepth: 0.1,
  glassDepth: 0.16,
  doorWidth: 1,
  doorHeight: 2,
  stepDepth: 1,
  stepHeight: 0.3,
  chimneySize: 0.55,
  chimneyAboveRidge: 0.8,
  chimneyX: 0.2,
};
export const Barn = {
  length: 12,
  lengthRange: 6,
  depth: 7,
  depthRange: 2,
  wallTop: 3.3,
  plinth: 0.6,
  roofPitch: 0.65,
  doorWidth: 3,
  doorHeight: 2.8,
};
export const Sauna = {
  length: 4.2,
  depth: 3.6,
  wallTop: 2.3,
  plinth: 0.3,
  roofPitch: 0.55,
  pipeSize: 0.18,
  pipeAbove: 0.9,
};
export const FarmColors = {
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

// --- Buildings ---------------------------------------------------------------------------------

/** Walls with a pitched roof whose ridge runs along x, centred on the origin. Returns the ridge height. */
export function gabledBuilding(
  g: LandBuilder,
  length: number,
  depth: number,
  plinth: number,
  wallTop: number,
  pitch: number,
  overhang: number,
  walls: Rgb,
  roof: Rgb,
): number {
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
    g.face(
      [-ex, eaveY, ez],
      [ex, eaveY, ez],
      [ex, ridge, 0],
      [-ex, ridge, 0],
      [0, 1 / slope, (side * pitch) / slope],
      roof,
    );
    g.face(
      [-ex, eaveY - drop, ez],
      [ex, eaveY - drop, ez],
      [ex, eaveY, ez],
      [-ex, eaveY, ez],
      [0, 0, side],
      roof,
    );
    g.face(
      [-ex, eaveY - drop, ez],
      [-ex, ridge - drop, 0],
      [ex, ridge - drop, 0],
      [ex, eaveY - drop, ez],
      [0, -1, 0],
      scale(roof, 0.7),
    );
  }
  return ridge;
}

/** A window on a wall facing +z (side 1) or -z (side -1) at `wall` from the middle. */
export function houseWindow(
  g: LandBuilder,
  x: number,
  y: number,
  wall: number,
  side: number,
  alongZ = false,
): void {
  const frameW = House.windowWidth + 2 * House.frameMargin;
  const frameH = House.windowHeight + 2 * House.frameMargin;
  if (alongZ) {
    g.box([side * wall, y, x], [House.frameDepth, frameH, frameW], FarmColors.windowFrame);
    g.box(
      [side * wall, y, x],
      [House.glassDepth, House.windowHeight, House.windowWidth],
      FarmColors.glass,
    );
    return;
  }
  g.box([x, y, side * wall], [frameW, frameH, House.frameDepth], FarmColors.windowFrame);
  g.box(
    [x, y, side * wall],
    [House.windowWidth, House.windowHeight, House.glassDepth],
    FarmColors.glass,
  );
}

export const pick = <T>(list: readonly T[], random: TreeRandom): T =>
  list[Math.trunc(random.next() * list.length) % list.length];

/** A house with its door towards the yard (+z). */
export function house(g: LandBuilder, random: TreeRandom, simple: boolean): void {
  const length = random.range(House.length, House.length + House.lengthRange);
  const depth = random.range(House.depth, House.depth + House.depthRange);
  const wallTop = random.range(House.wallTop, House.wallTop + House.wallTopRange);
  const walls = pick(FarmColors.houseWalls, random);
  const roof = pick(FarmColors.roofs, random);
  const ridge = gabledBuilding(
    g,
    length,
    depth,
    House.plinth,
    wallTop,
    House.roofPitch,
    House.overhang,
    walls,
    roof,
  );
  g.box(
    [length * House.chimneyX, (ridge + House.chimneyAboveRidge + wallTop) / 2, 0],
    [House.chimneySize, ridge + House.chimneyAboveRidge - wallTop, House.chimneySize],
    FarmColors.chimney,
  );
  if (simple) return;
  const windowY = House.plinth + House.windowSill + House.windowHeight / 2;
  const windows = Math.max(2, Math.trunc(length / House.windowPitch));
  const doorX = -length / 2 + House.windowPitch / 2 + House.doorWidth / 2;
  for (let w = 0; w < windows; ++w) {
    const x = -length / 2 + (length * (w + 0.5)) / windows;
    houseWindow(g, x, windowY, depth / 2, -1);
    if (Math.abs(x - doorX) > House.doorWidth + House.windowWidth / 2)
      houseWindow(g, x, windowY, depth / 2, 1);
  }
  for (const side of [1, -1])
    houseWindow(g, 0, wallTop + (ridge - wallTop) * 0.3, length / 2, side, true);
  g.box(
    [doorX, House.plinth + House.doorHeight / 2, depth / 2],
    [House.doorWidth, House.doorHeight, House.glassDepth],
    FarmColors.door,
  );
  g.box(
    [doorX, House.stepHeight / 2, depth / 2 + House.stepDepth / 2],
    [House.doorWidth + 0.6, House.stepHeight, House.stepDepth],
    FarmColors.plinth,
  );
}

export function barn(g: LandBuilder, random: TreeRandom, simple: boolean): void {
  const length = random.range(Barn.length, Barn.length + Barn.lengthRange);
  const depth = random.range(Barn.depth, Barn.depth + Barn.depthRange);
  const walls = random.next() < 0.6 ? FarmColors.barnWalls[0] : FarmColors.barnWalls[1];
  gabledBuilding(
    g,
    length,
    depth,
    Barn.plinth,
    Barn.wallTop,
    Barn.roofPitch,
    House.overhang,
    walls,
    FarmColors.barnRoof,
  );
  if (!simple)
    g.box(
      [0, Barn.plinth + Barn.doorHeight / 2, -depth / 2],
      [Barn.doorWidth, Barn.doorHeight, House.glassDepth],
      FarmColors.barnDoor,
    );
}

export function sauna(g: LandBuilder, simple: boolean): void {
  const ridge = gabledBuilding(
    g,
    Sauna.length,
    Sauna.depth,
    Sauna.plinth,
    Sauna.wallTop,
    Sauna.roofPitch,
    0.3,
    FarmColors.saunaWalls,
    FarmColors.roofs[0],
  );
  g.box(
    [Sauna.length * 0.25, (ridge + Sauna.pipeAbove + Sauna.wallTop) / 2, 0],
    [Sauna.pipeSize, ridge + Sauna.pipeAbove - Sauna.wallTop, Sauna.pipeSize],
    FarmColors.pipe,
  );
  if (!simple) houseWindow(g, -Sauna.length * 0.2, Sauna.plinth + 1.2, Sauna.depth / 2, 1);
}

/** A post-and-rail fence along local x at local z, with a gate gap. */
export function fence(g: LandBuilder, from: number, to: number, z: number): void {
  for (let x = from; x <= to; x += Farms.fencePostPitch)
    if (x < Farms.gateFrom || x > Farms.gateTo)
      g.box(
        [x, Farms.fencePostHeight / 2, z],
        [Farms.fencePostSize, Farms.fencePostHeight, Farms.fencePostSize],
        FarmColors.fence,
      );
  for (const y of Farms.fenceRailHeights)
    for (const [a, b] of [
      [from, Math.min(to, Farms.gateFrom)],
      [Math.max(from, Farms.gateTo), to],
    ])
      if (b > a)
        g.box(
          [(a + b) / 2, y, z],
          [b - a, Farms.fenceRailSize, Farms.fenceRailSize / 2],
          FarmColors.fence,
        );
}

export function fruitTree(g: LandBuilder, random: TreeRandom, simple: boolean): void {
  const r = random.range(Farms.fruitCrownRadius, Farms.fruitCrownRadius + Farms.fruitCrownRange);
  trunk(
    g,
    0,
    Farms.fruitTrunkHeight + r / 2,
    Farms.fruitTrunkRadius,
    Farms.fruitTrunkRadius * 0.7,
    FarmColors.fruitBark,
    simple,
  );
  clump(
    g,
    [0, Farms.fruitTrunkHeight + r * 0.8, 0],
    [r, r * 0.85, r],
    vary(FarmColors.fruitLeaves, random),
    random,
    simple,
  );
}
