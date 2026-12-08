import * as THREE from 'three';
import { Track } from '@raudtee/simulation';
import { GeometryBuilder, Rgb } from './geometry-builder';
import { PlatformHeight, RailTopHeight } from './track-mesh';

// The station houses and the halt's shelter and lamps (C++ StationModel and
// constants/Station.hpp). Heights in the C++ are from the rail top; here they are lifted by it.
const LoopOffset = 9;
const PlatformEdgeZ = 1.92;
const HouseLength = 28;
const HouseDepth = 9;
const HouseTop = 5.2;
const HouseOffsetX = -15; // from the platform centre
const HouseBehindLoop = 6.5; // clear of the catenary masts beyond the loop
const RoofSlabLift = 0.25;
const RoofRidgeLift = 0.75;
const RoofSlabThickness = 0.5;
const RoofOverhang = 0.8;
const RoofRidgeInsetLength = 2;
const RoofRidgeInsetDepth = 3;
const WallFrontInset = 0.06; // windows stand slightly proud of the wall
const WindowsStartInset = 2.5;
const WindowsEndInset = 2;
const WindowPitch = 3.5;
const DoorZoneHalfWidth = 1.5; // the window slot nearest the middle is the door
const DoorCenterY = 1.5;
const DoorWidth = 1.6;
const DoorHeight = 2.6;
const WindowCenterY = 2.4;
const WindowFrameWidth = 1.5;
const WindowFrameHeight = 1.7;
const WindowPaneWidth = 1.3;
const WindowPaneHeight = 1.5;
const WindowPaneInset = 0.02;
const WallFittingThickness = 0.1;

// The halt: a shelter (ootekoda) at the middle against the back edge, lamp posts along it.
const Halt = {
  platformWidth: 3.5,
  shelterLength: 6,
  shelterDepth: 1.6,
  shelterHeight: 2.5,
  shelterBackInset: 0.3,
  shelterPost: 0.08,
  shelterRoof: 0.12,
  shelterRoofOverhang: 0.3,
  shelterPanel: 0.03,
  shelterPanelGap: 0.15,
  benchLength: 4,
  benchDepth: 0.45,
  benchHeight: 0.45,
  benchSeat: 0.06,
  lampPitch: 40,
  lampFromEnd: 15,
  lampHeight: 4.5,
  lampPost: 0.1,
  lampArm: 0.7,
  lampHead: 0.25,
};

const Colors = {
  housePlaster: [236, 222, 190],
  houseRoof: [96, 64, 46],
  houseRoofRidge: [110, 74, 52],
  houseDoor: [72, 50, 36],
  windowFrame: [240, 240, 234],
  windowPane: [62, 88, 108],
  shelterFrame: [70, 74, 78],
  shelterGlass: [150, 176, 190],
  shelterRoof: [90, 94, 98],
  bench: [120, 86, 58],
  lampPost: [110, 114, 118],
  lampHead: [230, 228, 210],
} satisfies Record<string, Rgb>;

/** Height above the rail top in the scene. */
const up = (y: number) => RailTopHeight + y;

/** The station houses behind the loops and the halt's shelter, bench and lamps. */
export function buildStationBuildings(track: Track): THREE.Group {
  const g = new GeometryBuilder();
  for (const station of track.stations) {
    // Plastered walls, a two-step roof slab, windows and a door facing the platform.
    const s = station.side;
    const houseX = (station.startMeters + station.endMeters) / 2 + HouseOffsetX;
    const lineZ = track.mainLineLateralAt(houseX);
    const houseFrontZ = lineZ + s * (LoopOffset + HouseBehindLoop);
    const houseZ = houseFrontZ + (s * HouseDepth) / 2;
    g.box([houseX, up(HouseTop) / 2, houseZ], [HouseLength, up(HouseTop), HouseDepth], Colors.housePlaster);
    g.box([houseX, up(HouseTop + RoofSlabLift), houseZ], [HouseLength + RoofOverhang, RoofSlabThickness, HouseDepth + RoofOverhang], Colors.houseRoof);
    g.box([houseX, up(HouseTop + RoofRidgeLift), houseZ], [HouseLength - RoofRidgeInsetLength, RoofSlabThickness, HouseDepth - RoofRidgeInsetDepth], Colors.houseRoofRidge);
    const windowZ = houseFrontZ - s * WallFrontInset;
    for (let x = houseX - HouseLength / 2 + WindowsStartInset; x < houseX + HouseLength / 2 - WindowsEndInset; x += WindowPitch) {
      if (Math.abs(x - houseX) < DoorZoneHalfWidth) {
        g.box([x, up(DoorCenterY), windowZ], [DoorWidth, DoorHeight, WallFittingThickness], Colors.houseDoor);
      } else {
        g.box([x, up(WindowCenterY), windowZ], [WindowFrameWidth, WindowFrameHeight, WallFittingThickness], Colors.windowFrame);
        g.box([x, up(WindowCenterY), windowZ - s * WindowPaneInset], [WindowPaneWidth, WindowPaneHeight, WallFittingThickness], Colors.windowPane);
      }
    }
  }

  for (const halt of track.halts) {
    const s = halt.side;
    const backZ = PlatformEdgeZ + Halt.platformWidth;
    const top = PlatformHeight;
    // Lamp posts at the back edge, arms over the platform.
    for (let x = halt.startMeters + Halt.lampFromEnd; x <= halt.endMeters - Halt.lampFromEnd + 0.1; x += Halt.lampPitch) {
      const postZ = track.mainLineLateralAt(x) + s * (backZ - Halt.shelterBackInset);
      g.box([x, top + Halt.lampHeight / 2, postZ], [Halt.lampPost, Halt.lampHeight, Halt.lampPost], Colors.lampPost);
      g.box([x, top + Halt.lampHeight, postZ - (s * Halt.lampArm) / 2], [Halt.lampPost, Halt.lampPost, Halt.lampArm], Colors.lampPost);
      g.box([x, top + Halt.lampHeight - Halt.lampHead / 2, postZ - s * Halt.lampArm], [Halt.lampHead * 1.6, Halt.lampHead, Halt.lampHead], Colors.lampHead);
    }
    // The shelter: posts, a roof, glass back and side panels open at the bottom and top, a bench.
    const shelterX = (halt.startMeters + halt.endMeters) / 2;
    const back = track.mainLineLateralAt(shelterX) + s * (backZ - Halt.shelterBackInset);
    const front = back - s * Halt.shelterDepth;
    const midZ = (back + front) / 2;
    const roofY = top + Halt.shelterHeight;
    for (const dx of [-0.5, 0.5])
      for (const z of [back, front]) g.box([shelterX + dx * Halt.shelterLength, (top + roofY) / 2, z], [Halt.shelterPost, Halt.shelterHeight, Halt.shelterPost], Colors.shelterFrame);
    g.box(
      [shelterX, roofY + Halt.shelterRoof / 2, midZ - (s * Halt.shelterRoofOverhang) / 2],
      [Halt.shelterLength + 2 * Halt.shelterRoofOverhang, Halt.shelterRoof, Halt.shelterDepth + Halt.shelterRoofOverhang],
      Colors.shelterRoof,
    );
    const panelLow = top + Halt.shelterPanelGap;
    const panelHigh = roofY - Halt.shelterPanelGap;
    const panelY = (panelLow + panelHigh) / 2;
    const panelH = panelHigh - panelLow;
    g.box([shelterX, panelY, back], [Halt.shelterLength, panelH, Halt.shelterPanel], Colors.shelterGlass);
    for (const dx of [-0.5, 0.5]) g.box([shelterX + dx * Halt.shelterLength, panelY, midZ], [Halt.shelterPanel, panelH, Halt.shelterDepth], Colors.shelterGlass);
    const benchZ = back - s * (Halt.benchDepth / 2 + 0.1);
    g.box([shelterX, top + Halt.benchHeight, benchZ], [Halt.benchLength, Halt.benchSeat, Halt.benchDepth], Colors.bench);
    for (const dx of [-0.4, 0.4]) g.box([shelterX + dx * Halt.benchLength, top + Halt.benchHeight / 2, benchZ], [Halt.shelterPost, Halt.benchHeight, Halt.benchDepth * 0.8], Colors.shelterFrame);
  }
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  return g.build(lit, lit);
}
