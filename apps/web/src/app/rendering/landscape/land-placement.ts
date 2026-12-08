import { layout, Track } from '@raudtee/simulation';
import { Trees } from './flora';
import { Rgb, TreeRandom, mix, noise, smoothstep } from './land-common';

// Where things may stand along the line: the forest cover, the station areas kept clear, the
// farmsteads and the tint of the ground.

// The crossing road (C++ render::crossing).
export const RoadHalfWidth = 3.25;
export const RoadHalfLength = 60;

export const Ground = {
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

export const Farms = {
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
// --- Where things may stand -----------------------------------------------------------------

/** How wooded the land is here, 0 (open) to 1 (full forest). */
export const forestCover = (x: number, lateral: number) =>
  smoothstep(
    (noise(x, lateral, Trees.forestNoiseMeters, 1) - Trees.clearingBelow) /
      (Trees.forestAbove - Trees.clearingBelow),
  );

/** Which kinds dominate here (spruce, pine or broadleaf stands). */
export const standMix = (x: number, lateral: number) => noise(x, lateral, Trees.mixNoiseMeters, 2);

export function inStationArea(track: Track, x: number, lateral: number, radius: number): boolean {
  for (const station of track.stations)
    if (
      x > station.startMeters - Trees.stationMarginMeters &&
      x < station.endMeters + Trees.stationMarginMeters &&
      Math.abs(lateral) < Trees.stationClearLateral + radius
    )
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
export function landClear(
  track: Track,
  x: number,
  z: number,
  lateral: number,
  radius: number,
  trackClearance: number,
): boolean {
  for (const segment of track.segments)
    if (
      x >= segment.startX - radius &&
      x <= segment.endX + radius &&
      Math.abs(z - segment.lateralAt(Math.min(Math.max(x, segment.startX), segment.endX))) <
        radius + trackClearance
    )
      return false;
  if (inStationArea(track, x, lateral, radius)) return false;
  const crossingZ = track.mainLineLateralAt(layout.LevelCrossingMeters);
  return (
    Math.abs(x - layout.LevelCrossingMeters) > RoadHalfWidth + radius + Trees.roadClearanceMeters ||
    Math.abs(z - crossingZ) > RoadHalfLength + radius
  );
}

// --- Farmsteads -----------------------------------------------------------------------------

export interface Farmstead {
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
export function farmsteads(track: Track): Farmstead[] {
  const result: Farmstead[] = [];
  const facing = (lateral: number, jitter: number) => (lateral > 0 ? 0 : Math.PI) + jitter;
  // Two farms at the ends of the crossing road, which leads into their yards.
  for (const side of [1, -1]) {
    const lateral = side * Farms.crossingFarmLateral;
    result.push({
      x: layout.LevelCrossingMeters,
      lateral,
      radius: Farms.farmRadius,
      yaw: facing(lateral, 0),
      village: false,
      seed: side > 0 ? 1 : 2,
    });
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
    result.push({
      x,
      lateral,
      radius: Farms.farmRadius,
      yaw: facing(lateral, random.range(-Farms.yawJitter, Farms.yawJitter)),
      village: false,
      seed: 100 + k,
    });
  }
  return result;
}

/** Whether something of this radius at (x, lateral) reaches into a yard. */
export function inYard(
  farms: readonly Farmstead[],
  x: number,
  lateral: number,
  radius: number,
): boolean {
  return farms.some((farm) => {
    const reach = farm.radius + radius;
    return (x - farm.x) ** 2 + (lateral - farm.lateral) ** 2 < reach * reach;
  });
}

/** How much of a mown yard the ground at (x, lateral) is: 1 inside, fading out at the edge. */
export function yardShare(farms: readonly Farmstead[], x: number, lateral: number): number {
  let share = 0;
  for (const farm of farms)
    share = Math.max(
      share,
      smoothstep(
        (farm.radius + Ground.vergeFade - Math.hypot(x - farm.x, lateral - farm.lateral)) /
          Ground.vergeFade,
      ),
    );
  return share;
}

export function groundTint(
  track: Track,
  farms: readonly Farmstead[],
  x: number,
  lateral: number,
): Rgb {
  let tint = mix(
    Ground.lush,
    Ground.dry,
    smoothstep(noise(x, lateral, Ground.meadowNoiseMeters, 5)),
  );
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
  tint = mix(
    tint,
    Ground.forestFloor,
    forestCover(x, lateral) * inBand * station * (1 - yard) * Ground.forestFloorStrength,
  );
  return mix(tint, Ground.verge, yard * Ground.vergeStrength);
}
