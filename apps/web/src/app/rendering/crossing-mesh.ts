import * as THREE from 'three';
import { Direction, Eastbound, layout, LevelCrossing, Track, Westbound } from '@raudtee/simulation';
import { box, canvas2d, canvasTexture, faceX, lambert, lineside, LocalGroundY, MeshBatch, post } from './geometry';
import { crossingPlateFace, spiralTexture } from './sign-faces';
import { concreteTexture } from './track-textures';

// The level crossing as in the C++ CrossingModel and drawCrossingSignals, with its dimensions
// (render::crossing) and colours (palette::crossing). Metres from the rail top; x runs along the
// line, z across it (the road runs along z). Each approach is one side of the track: `approach`
// is +1 for the road on the +z side, -1 for the -z side.

// Road: two lanes, square to the track, ramping from the ground up to rail level.
const RoadHalfWidth = 3.25;
const RoadHalfLength = 60;
const DeckHalfLength = 2.6; // crossing panels at rail level
const RampEnd = 14; // the road meets the ground here
const RoadPieceMeters = 2;
const RoadTileMeters = 3;
const DeckY = -0.008; // just below the rail tops
const RoadAboveGround = 0.03;
// Crossing panels leave a flangeway inside each rail.
const RailOuterFace = 0.835;
const FlangewayInner = 0.69;
const MarkingWidth = 0.15;
const MarkingLift = 0.005;
const EdgeLineInset = 0.25;
const StopLineFromTrack = 11;
const StopLineWidth = 0.4;

// Half barriers on the right of each approach (traffic keeps right), after the Nõmme crossing: a
// plain grey drive cabinet on a concrete base, and the drive's lever plates on both faces of it,
// turning on one axle through the cabinet near its top. Towards the road they hold the boom in a
// clamp between them, away from it they carry the counterweight.
const BarrierFromTrack = 8;
const BarrierPostFromRoadAxis = 3.95;
const BarrierBaseLength = 0.6;
const BarrierBaseDepth = 0.5;
const BarrierBaseHeight = 0.1;
const BarrierCabinetWidth = 0.4;
const BarrierCabinetDepth = 0.34;
const BarrierCabinetHeight = 1.25;
const PivotBelowTop = 0.17;
const PivotTowardsRoad = 0.08;
const AxleRadius = 0.035;
const AxleCapRadius = 0.06;
// Lever plates, in the boom's frame: d along the boom from the axle, h up from its axis.
const LeverGap = 0.012;
const LeverThickness = 0.02;
const LeverRootD = -0.09;
const LeverRootHalfHeight = 0.1;
const LeverReach = 0.62;
const LeverTipHalfHeight = 0.065;
const ClampFrom = 0.4;
const ClampHalfHeight = 0.075;
const CounterweightLinkD = -0.16;
const CounterweightLinkLow = -0.15;
const CounterweightFrom = -0.13;
const CounterweightTo = -0.62;
const CounterweightTop = -0.05;
const CounterweightBottom = -0.2;
// The boom: flat, in equal red and white sections (red at both ends), with round red lamps in
// the middle of the white ones.
const BoomStart = 0.45;
const BoomLength = 4.2;
const BoomHeight = 0.1;
const BoomThickness = 0.06;
const BoomSections = 9;
const BoomRaisedDegrees = 85;
const BoomLampRadius = 0.034;
const BoomLampRimRadius = 0.046;

// Road lights beside the barrier (after the Klooga-Rand crossing): a grey pole with the light
// unit on top, two lamps under long visors on large round black backplates either side of a black
// box, flashing alternately, and the crossing's name plate below.
const LightPostFromTrack = 8.35;
const LightPostFromRoadAxis = 4.75;
const LightPostHeight = 3;
const LightPostRadius = 0.055;
const LampY = 3.05;
const LampSpacing = 0.78;
const LampBackRadius = 0.29;
const LampRadius = 0.13;
// The lamp housing stands out of the backplate's back, towards the track, so the lens sits flush
// with the plate's face, slightly domed.
const LampHousingDepth = 0.1;
const LampHousingRadius = 0.15;
const LensDome = 0.022;
const LensRimRadius = 0.145;
const LampArmSize = 0.07;
const NamePlateY = 2.48;
const NamePlateWidth = 0.62;
const NamePlateHeight = 0.42;
const NamePlateThickness = 0.025;
const BoxSize = 0.24;
const BoxForward = 0.06;
const BoxMountSize = 0.12;
const BoxMountHeight = 0.1;
const BackplateThickness = 0.012;
const VisorRadius = 0.16;
const VisorDepth = 0.3;
const VisorMinDepthFraction = 0.3;
const VisorStartDegrees = -30;
const VisorEndDegrees = 210;
const VisorSegments = 16;
const FlashPeriodSeconds = 1;

// Road delineator posts: white, with a black band and a yellow reflector towards the traffic.
const DelineatorFromEdge = 0.6;
const DelineatorHeight = 1;
const DelineatorSize = 0.1;
const DelineatorBand = 0.3;
const DelineatorsFromTrack = [13, 22, 34, 48];

// Barrier signals (tõkkefoor) and their warning signals (joonised 33-34): one lamp in a black
// diamond-shaped head on a thin black and white spirally striped mast, with a "T" or "HT" plate.
const SignalHeadY = 3.4;
const SignalMastRadius = 0.065;
const SignalMastTurnsPerMeter = 4;
const SignalHeadHalfDiagonal = 0.36;
const SignalHeadDepth = 0.14;
const SignalFaceOffset = 0.24;
const SignalBracketSize = 0.1;
const PlateTopY = 2.35;
const PlateWidth = 0.24;
const PlateHeight = 0.28;
const TallPlateHeight = 0.48;
const PlateBackThickness = 0.02;
// Their lamps, as on the line signals: a lens in a rim under a hood, glowing from afar.
const LensRadius = 0.13;
const HoodRadius = 0.175;
const HoodDepth = 0.36;
const HoodStartDegrees = -25;
const HoodEndDegrees = 205;
const LensLift = 0.008;
const GlowStartMeters = 50;
const GlowFullMeters = 150;
const GlowRadiusPerMeter = 0.003;

// The stalled car, standing across the track in its lane.
const CarLaneOffset = -1.6;
const CarHalfLength = 2.15;
const CarHalfWidth = 0.9;
const CarBodyBottom = 0.3;
const CarBodyTop = 1;
const CarCabinTop = 1.5;
const CarCabinHalfLength = 1.15;
const CarWheelRadius = 0.32;
const CarWheelFromCentre = 1.35;

const srgb = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const Colors = {
  asphalt: srgb(78, 80, 84),
  deck: srgb(150, 150, 146),
  marking: srgb(236, 236, 230),
  postGrey: srgb(120, 124, 128),
  postBlack: srgb(30, 30, 32),
  plateEdge: srgb(196, 198, 200),
  boomRed: srgb(200, 30, 30),
  boomWhite: srgb(240, 240, 236),
  lampRed: srgb(255, 50, 40),
  lampDark: srgb(70, 18, 16),
  black: new THREE.Color(0, 0, 0),
  cabinetGrey: srgb(196, 199, 198),
  leverGrey: srgb(150, 154, 156),
  concrete: srgb(150, 150, 146),
  delineatorWhite: srgb(236, 236, 230),
  reflector: srgb(240, 170, 20),
  carBody: srgb(40, 70, 130),
  carGlass: srgb(30, 36, 44),
  carTyre: srgb(20, 20, 20),
  hazardOn: srgb(255, 160, 30),
  hazardOff: srgb(120, 70, 20),
  // The barrier signals (palette::signal).
  headBody: srgb(24, 25, 26),
  bracket: srgb(40, 42, 44),
  plateBack: srgb(40, 40, 40),
  lampHood: srgb(46, 48, 51),
  lampRim: srgb(34, 36, 38),
};
const SignalRed = srgb(255, 44, 30);
const SignalYellow = srgb(255, 198, 36);
/** A dark signal lens shows no colour, as on the line signals. */
const SignalUnlit = srgb(46, 49, 53);

/** Height of the road at distance dz from the track axis: rail level on the panels, ramping to the ground. */
function roadY(dz: number): number {
  const d = Math.abs(dz);
  const ground = LocalGroundY + RoadAboveGround;
  if (d <= DeckHalfLength) return DeckY;
  if (d >= RampEnd) return ground;
  const t = (d - DeckHalfLength) / (RampEnd - DeckHalfLength);
  return DeckY + (ground - DeckY) * t * t * (3 - 2 * t);
}

/** A strip along the road between x0 and x1, from z0 to z1 off the track, following the road's height; tiled by `tile`. */
function roadStrip(x0: number, x1: number, z0: number, z1: number, lift: number, tile = RoadTileMeters): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let z = z0; z < z1 - 1e-6; z += RoadPieceMeters) {
    const za = z;
    const zb = Math.min(z + RoadPieceMeters, z1);
    const ya = roadY(za) + lift;
    const yb = roadY(zb) + lift;
    // Two triangles facing up.
    const quad = [
      [x0, ya, za],
      [x1, yb, zb],
      [x1, ya, za],
      [x0, ya, za],
      [x0, yb, zb],
      [x1, yb, zb],
    ];
    for (const [x, y, zz] of quad) {
      positions.push(x, y, zz);
      uvs.push(x / tile, zz / tile);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** A cylinder along z: centre, radius and half its length. */
function cylinderZ(center: THREE.Vector3Like, radius: number, halfLength: number, segments = 20): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(radius, radius, 2 * halfLength, segments).rotateX(Math.PI / 2).translate(center.x, center.y, center.z);
}

/** A disc facing +z (or -z) at `center`. */
function discZ(center: THREE.Vector3Like, radius: number, towards: number, segments = 24): THREE.BufferGeometry {
  const geometry = new THREE.CircleGeometry(radius, segments);
  if (towards < 0) geometry.rotateY(Math.PI);
  return geometry.translate(center.x, center.y, center.z);
}

/** A shallow dome of base radius `radius` rising `height` towards +z (or -z), its base at `center`. */
function domeZ(center: THREE.Vector3Like, radius: number, height: number, towards: number): THREE.BufferGeometry {
  const sphere = (radius * radius + height * height) / (2 * height);
  const geometry = new THREE.SphereGeometry(sphere, 32, 6, 0, 2 * Math.PI, 0, Math.asin(radius / sphere));
  geometry.rotateX(Math.PI / 2).translate(0, 0, -(sphere - height));
  if (towards < 0) geometry.rotateY(Math.PI);
  return geometry.translate(center.x, center.y, center.z);
}

/**
 * A lamp visor: a tube round (x, y) open at the bottom and longest at the top, from z0 out by
 * up to VisorDepth towards `towards` (+1 or -1 in z).
 */
function visor(x: number, y: number, z0: number, towards: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const ring = (i: number) => {
    const a = ((VisorStartDegrees + ((VisorEndDegrees - VisorStartDegrees) * i) / VisorSegments) * Math.PI) / 180;
    const depth = VisorDepth * (VisorMinDepthFraction + (1 - VisorMinDepthFraction) * Math.max(0, Math.sin(a)));
    const px = x + Math.cos(a) * VisorRadius;
    const py = y + Math.sin(a) * VisorRadius;
    return [
      [px, py, z0],
      [px, py, z0 + towards * depth],
    ];
  };
  for (let i = 0; i < VisorSegments; ++i) {
    const [a0, a1] = ring(i);
    const [b0, b1] = ring(i + 1);
    positions.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A road lamp's lens and the flash phase it is lit in. */
interface RoadLamp {
  material: THREE.MeshPhongMaterial;
  /** Lit in the first half of the flash period (else the second). */
  first: boolean;
}

/** A barrier or warning signal's lamp: its lens, glow, where it is and which way it looks. */
interface SignalLampMesh {
  lens: THREE.MeshBasicMaterial;
  glow: THREE.Sprite;
  lit: THREE.Color;
  world: THREE.Vector3;
  facing: THREE.Vector3;
}

/**
 * The automatic level crossing: the road with its crossing panels and markings, half barriers on
 * the right of each approach that swing up and down, road lights flashing red alternately, the
 * delineator posts, the barrier signals (tõkkefoorid) and their warning signals beside the track
 * (juhend 11.2-11.3, joonised 33-34), and the car that sometimes stalls on the crossing.
 */
export class CrossingMeshes {
  readonly group = new THREE.Group();
  private readonly booms: { pivot: THREE.Group; turn: number }[] = [];
  private readonly roadLamps: RoadLamp[] = [];
  /** The boom lamps: steady ones, and the outermost, which flashes. */
  private readonly boomLamps: THREE.MeshBasicMaterial;
  private readonly boomTipLamps: THREE.MeshBasicMaterial;
  private readonly signalLamps: { barrier: boolean; lamp: SignalLampMesh }[] = [];
  private readonly hazards: THREE.MeshLambertMaterial;
  private readonly car: THREE.Group;
  private readonly asphaltTexture = concreteTexture();
  private readonly glowTexture = glowTexture();

  constructor(track: Track, crossing: LevelCrossing) {
    const x = crossing.x;
    const site = lineside(x, track.mainLineLateralAt(x), false);
    const batch = new MeshBatch();
    this.asphaltTexture.wrapS = this.asphaltTexture.wrapT = THREE.RepeatWrapping;
    const asphalt = lambert(Colors.asphalt, { map: this.asphaltTexture });
    const deck = lambert(Colors.deck, { map: this.asphaltTexture });
    const marking = lambert(Colors.marking);
    const grey = lambert(Colors.postGrey);
    const black = lambert(Colors.postBlack);
    const blackBothSides = lambert(Colors.postBlack, { side: THREE.DoubleSide });
    const concrete = lambert(Colors.concrete);
    const cabinet = lambert(Colors.cabinetGrey);
    const plateEdge = lambert(Colors.plateEdge);
    const white = lambert(Colors.delineatorWhite);
    const reflector = lambert(Colors.reflector);
    this.boomLamps = new THREE.MeshBasicMaterial({ color: Colors.lampDark.clone(), fog: false });
    this.boomTipLamps = new THREE.MeshBasicMaterial({ color: Colors.lampDark.clone(), fog: false });
    this.hazards = lambert(Colors.hazardOff.clone());

    // Road and crossing panels (the panels leave a flangeway inside each rail).
    batch.add(asphalt, roadStrip(-RoadHalfWidth, RoadHalfWidth, -RoadHalfLength, -DeckHalfLength, 0), site);
    batch.add(asphalt, roadStrip(-RoadHalfWidth, RoadHalfWidth, DeckHalfLength, RoadHalfLength, 0), site);
    for (const [from, to] of [
      [-DeckHalfLength, -RailOuterFace],
      [-FlangewayInner, FlangewayInner],
      [RailOuterFace, DeckHalfLength],
    ])
      batch.add(deck, roadStrip(-RoadHalfWidth, RoadHalfWidth, from, to, 0), site);

    // Edge lines, and a stop line across the right-hand lane of each approach: traffic coming from
    // +z drives towards -z on the +x half of the road, and the other way round.
    for (const side of [-1, 1]) {
      const edge = side * (RoadHalfWidth - EdgeLineInset);
      for (const approach of [-1, 1]) {
        const [z0, z1] = approach > 0 ? [DeckHalfLength, RoadHalfLength] : [-RoadHalfLength, -DeckHalfLength];
        batch.add(marking, roadStrip(edge - MarkingWidth / 2, edge + MarkingWidth / 2, z0, z1, MarkingLift), site);
      }
    }
    for (const approach of [-1, 1]) {
      const z0 = approach * StopLineFromTrack;
      const z1 = z0 + approach * StopLineWidth;
      const [lane0, lane1] = approach > 0 ? [0, RoadHalfWidth - EdgeLineInset] : [-RoadHalfWidth + EdgeLineInset, 0];
      batch.add(marking, roadStrip(lane0, lane1, Math.min(z0, z1), Math.max(z0, z1), MarkingLift), site);
    }

    for (const approach of [-1, 1]) {
      // Half barrier: the plain drive cabinet on a concrete base, on the road's ramp.
      const postX = approach * BarrierPostFromRoadAxis;
      const postZ = approach * BarrierFromTrack;
      const baseY = roadY(BarrierFromTrack);
      const cabinetTop = baseY + BarrierBaseHeight + BarrierCabinetHeight;
      batch.add(concrete, box({ x: postX, y: baseY + BarrierBaseHeight / 2, z: postZ }, { x: BarrierBaseLength, y: BarrierBaseHeight, z: BarrierBaseDepth }), site);
      batch.add(cabinet, box({ x: postX, y: cabinetTop - BarrierCabinetHeight / 2, z: postZ }, { x: BarrierCabinetWidth, y: BarrierCabinetHeight, z: BarrierCabinetDepth }), site);
      this.group.add(this.barrierDrive(site, new THREE.Vector3(postX - approach * PivotTowardsRoad, cabinetTop - PivotBelowTop, postZ), approach));

      // Road lights facing the approaching road traffic (towards +approach along z).
      const lightX = approach * LightPostFromRoadAxis;
      const lightZ = approach * LightPostFromTrack;
      const lightBase = roadY(LightPostFromTrack);
      batch.add(grey, post(lightX, lightZ, lightBase, lightBase + LightPostHeight, LightPostRadius, 12), site);
      const lampY = lightBase + LampY;
      batch.add(black, box({ x: lightX, y: lampY, z: lightZ }, { x: LampSpacing, y: LampArmSize, z: LampArmSize }), site);
      batch.add(grey, box({ x: lightX, y: lampY - BoxSize / 2 - BoxMountHeight / 2, z: lightZ }, { x: BoxMountSize, y: BoxMountHeight, z: BoxMountSize }), site);
      batch.add(black, box({ x: lightX, y: lampY, z: lightZ + approach * BoxForward }, { x: BoxSize, y: BoxSize, z: BoxSize }), site);
      for (const lamp of [-1, 1]) {
        const lampX = lightX + (lamp * LampSpacing) / 2;
        const backZ = lightZ + approach * (LampArmSize / 2 + BackplateThickness / 2);
        batch.add(black, cylinderZ({ x: lampX, y: lampY, z: backZ }, LampBackRadius, BackplateThickness / 2, 28), site);
        const frontZ = backZ + (approach * BackplateThickness) / 2;
        const rearZ = backZ - (approach * BackplateThickness) / 2;
        batch.add(black, cylinderZ({ x: lampX, y: lampY, z: rearZ - (approach * LampHousingDepth) / 2 }, LampHousingRadius, LampHousingDepth / 2, 24), site);
        batch.add(blackBothSides, visor(lampX, lampY, frontZ, approach), site);
        batch.add(black, discZ({ x: lampX, y: lampY, z: frontZ + approach * 0.001 }, LensRimRadius, approach, 32), site);
        // Glossy glass, so the dome catches the light; lit, it glows by itself through the haze.
        const material = new THREE.MeshPhongMaterial({ color: Colors.lampDark.clone(), specular: 0x555555, shininess: 60, fog: false });
        const lens = new THREE.Mesh(domeZ({ x: lampX, y: lampY, z: frontZ + approach * 0.002 }, LampRadius, LensDome, approach), material);
        lens.applyMatrix4(site);
        this.group.add(lens);
        this.roadLamps.push({ material, first: lamp < 0 });
      }
      // The crossing's name plate on the pole under the lights, facing the road traffic.
      const plateZ = lightZ + approach * (LightPostRadius + NamePlateThickness / 2);
      batch.add(plateEdge, box({ x: lightX, y: lightBase + NamePlateY, z: plateZ }, { x: NamePlateWidth, y: NamePlateHeight, z: NamePlateThickness }), site);
      const plate = new THREE.Mesh(
        discPlate(NamePlateWidth, NamePlateHeight, approach).translate(lightX, lightBase + NamePlateY, plateZ + approach * (NamePlateThickness / 2 + 0.002)),
        lambert(0xffffff, { map: namePlateTexture() }),
      );
      plate.applyMatrix4(site);
      this.group.add(plate);

      // Delineator posts along both road edges.
      for (const edge of [-1, 1])
        for (const fromTrack of DelineatorsFromTrack) {
          const px = edge * (RoadHalfWidth + DelineatorFromEdge);
          const pz = approach * fromTrack;
          const py = roadY(fromTrack) - 0.03;
          const bandY = py + DelineatorHeight - DelineatorBand * 0.75;
          batch.add(white, box({ x: px, y: py + DelineatorHeight / 2, z: pz }, { x: DelineatorSize, y: DelineatorHeight, z: DelineatorSize }), site);
          batch.add(black, box({ x: px, y: bandY, z: pz }, { x: DelineatorSize + 0.004, y: DelineatorBand, z: DelineatorSize + 0.004 }), site);
          batch.add(reflector, box({ x: px, y: bandY, z: pz + approach * (DelineatorSize / 2 + 0.004) }, { x: 0.035, y: DelineatorBand * 0.8, z: 0.004 }), site);
        }
    }

    // Barrier and warning signals beside the track for both directions.
    for (const direction of [Eastbound, Westbound] as Direction[])
      for (const barrier of [true, false]) {
        const sx = barrier ? crossing.barrierSignalX(direction) : crossing.warningSignalX(direction);
        const sz = track.mainLineLateralAt(sx) + direction * layout.LinesideOffsetMeters;
        this.crossingSignal(batch, lineside(sx, sz, direction === Westbound), barrier);
      }

    this.car = this.stalledCar();
    this.car.applyMatrix4(site);
    this.car.visible = false;
    this.group.add(this.car);
    batch.build(this.group);
    this.group.updateMatrixWorld(true);
    for (const { lamp } of this.signalLamps) lamp.glow.getWorldPosition(lamp.world);
  }

  update(
    crossing: { barrierLowered: number; warningActive: boolean; barrierSignalRed: boolean; obstacle: boolean },
    timeSeconds: number,
    eye: THREE.Vector3,
  ): void {
    const elevation = ((1 - crossing.barrierLowered) * BoomRaisedDegrees * Math.PI) / 180;
    for (const { pivot, turn } of this.booms) pivot.rotation.z = turn * elevation;
    const flashFirst = timeSeconds % FlashPeriodSeconds < FlashPeriodSeconds / 2;
    const warning = crossing.warningActive;
    for (const lamp of this.roadLamps) {
      const on = warning && lamp.first === flashFirst;
      lamp.material.emissive.copy(on ? Colors.lampRed : Colors.black);
      lamp.material.color.copy(on ? Colors.black : Colors.lampDark);
    }
    this.boomLamps.color.copy(warning ? Colors.lampRed : Colors.lampDark);
    this.boomTipLamps.color.copy(warning && flashFirst ? Colors.lampRed : Colors.lampDark);
    const toEye = new THREE.Vector3();
    for (const { lamp } of this.signalLamps) {
      const on = crossing.barrierSignalRed;
      lamp.lens.color.copy(on ? lamp.lit : SignalUnlit);
      toEye.subVectors(eye, lamp.world);
      const distance = toEye.length();
      const glow = Math.min(Math.max((distance - GlowStartMeters) / (GlowFullMeters - GlowStartMeters), 0), 1);
      const strength = on && toEye.dot(lamp.facing) > 0 ? glow : 0;
      lamp.glow.visible = strength > 0.01;
      if (lamp.glow.visible) {
        lamp.glow.material.opacity = strength;
        lamp.glow.scale.setScalar(2 * Math.max(LensRadius, distance * GlowRadiusPerMeter));
      }
    }
    this.hazards.color.copy(flashFirst ? Colors.hazardOn : Colors.hazardOff);
    this.hazards.emissive.copy(flashFirst ? Colors.hazardOn : Colors.hazardOff).multiplyScalar(flashFirst ? 0.8 : 0);
    this.car.visible = crossing.obstacle;
  }

  dispose(): void {
    const materials = new Set<THREE.Material>();
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
        object.geometry.dispose();
        materials.add(object.material as THREE.Material);
      }
    });
    for (const material of materials) {
      const map = (material as THREE.MeshLambertMaterial).map;
      if (map && map !== this.asphaltTexture) map.dispose();
      material.dispose();
    }
    this.asphaltTexture.dispose();
    this.glowTexture.dispose();
  }

  /**
   * The drive's moving parts, turning on the axle at `pivot` (in the crossing's frame): the lever
   * plates on both faces of the cabinet with the boom clamp between them and the counterweight
   * behind, the axle with its caps, and the boom with its lamps. Lowered, the boom points to the
   * road axis (towards -approach in x); raised it stands nearly upright.
   */
  private barrierDrive(site: THREE.Matrix4, pivot: THREE.Vector3, approach: number): THREE.Group {
    const lever = lambert(Colors.leverGrey);
    const red = lambert(Colors.boomRed);
    const white = lambert(Colors.boomWhite);
    const black = lambert(Colors.postBlack);
    const rim = new THREE.MeshBasicMaterial({ color: Colors.postBlack });
    // d along the boom runs along `towards` in x; h is up; w is z.
    const towards = -approach;
    const drive = new THREE.Group();
    // The parts all turn together: merged into one mesh per material.
    const parts = new MeshBatch();
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => parts.add(material, geometry);
    /** A flat outline (d, h) in the boom's plane, between w0 and w1. */
    const slab = (outline: [number, number][], w0: number, w1: number, material: THREE.Material) => {
      const shape = new THREE.Shape(outline.map(([d, h]) => new THREE.Vector2(towards * d, h)));
      const geometry = new THREE.ExtrudeGeometry(shape, { depth: Math.abs(w1 - w0), bevelEnabled: false });
      add(geometry.translate(0, 0, Math.min(w0, w1)), material);
    };

    const plateIn = BarrierCabinetDepth / 2 + LeverGap;
    const plateOut = plateIn + LeverThickness;
    for (const side of [-1, 1]) {
      const w0 = side * plateIn;
      const w1 = side * plateOut;
      // Towards the road: the lever tapering out to the boom clamp.
      slab(
        [
          [LeverRootD, -LeverRootHalfHeight],
          [LeverReach, -LeverTipHalfHeight],
          [LeverReach, LeverTipHalfHeight],
          [LeverRootD, LeverRootHalfHeight],
        ],
        w0,
        w1,
        lever,
      );
      // Away from it: down to the counterweight.
      slab(
        [
          [LeverRootD, LeverRootHalfHeight],
          [CounterweightLinkD, LeverRootHalfHeight],
          [CounterweightLinkD, CounterweightLinkLow],
          [LeverRootD, -LeverRootHalfHeight],
        ],
        w0,
        w1,
        lever,
      );
      slab(
        [
          [CounterweightFrom, CounterweightTop],
          [CounterweightTo, CounterweightTop],
          [CounterweightTo, CounterweightBottom],
          [CounterweightFrom, CounterweightBottom],
        ],
        w0,
        w1 + side * LeverThickness,
        lever,
      );
      // Axle ends with their caps.
      add(cylinderZ({ x: 0, y: 0, z: side * (plateOut + 0.01) }, AxleCapRadius, 0.01, 16), black);
    }
    add(cylinderZ({ x: 0, y: 0, z: 0 }, AxleRadius, plateOut, 12), black);
    // The clamp across between the plates, holding the boom.
    slab(
      [
        [ClampFrom, -ClampHalfHeight],
        [LeverReach, -ClampHalfHeight],
        [LeverReach, ClampHalfHeight],
        [ClampFrom, ClampHalfHeight],
      ],
      -plateIn,
      plateIn,
      lever,
    );

    // The boom: a flat rectangular profile in equal red and white sections, with round red lamps
    // in the middle of the white sections on both faces; the outermost flashes.
    const section = BoomLength / BoomSections;
    const h = BoomHeight / 2;
    const lampAt: number[] = [];
    for (let i = 0; i < BoomSections; ++i) {
      const from = BoomStart + section * i;
      const isWhite = i % 2 === 1;
      slab(
        [
          [from, -h],
          [from + section, -h],
          [from + section, h],
          [from, h],
        ],
        -BoomThickness / 2,
        BoomThickness / 2,
        isWhite ? white : red,
      );
      if (isWhite) lampAt.push(from + section / 2);
    }
    lampAt.forEach((d, i) => {
      const material = i === lampAt.length - 1 ? this.boomTipLamps : this.boomLamps;
      for (const w of [-1, 1]) {
        const z = w * (BoomThickness / 2 + 0.003);
        add(discZ({ x: towards * d, y: 0, z }, BoomLampRimRadius, w, 20), rim);
        add(discZ({ x: towards * d, y: 0, z: z + w * 0.003 }, BoomLampRadius, w, 20), material);
      }
    });

    parts.build(drive);
    // Placed at the axle; raising turns the road end up.
    const root = new THREE.Group();
    root.applyMatrix4(site);
    drive.position.copy(pivot);
    root.add(drive);
    this.booms.push({ pivot: drive, turn: towards });
    return root;
  }

  /** One lamp in a black diamond head on a spirally striped mast, with its "T" or "HT" plate. */
  private crossingSignal(batch: MeshBatch, at: THREE.Matrix4, barrier: boolean): void {
    const spiral = spiralTexture((SignalHeadY - LocalGroundY) * SignalMastTurnsPerMeter);
    batch.add(lambert(0xffffff, { map: spiral }), post(0, 0, LocalGroundY, SignalHeadY, SignalMastRadius, 12), at);
    batch.add(lambert(Colors.bracket), box({ x: -SignalFaceOffset / 2, y: SignalHeadY, z: 0 }, { x: SignalFaceOffset, y: SignalBracketSize, z: SignalBracketSize }), at);
    // Diamond head: a square turned 45 degrees, its face towards approaching trains (-x).
    const side = SignalHeadHalfDiagonal * Math.SQRT2;
    const square = new THREE.BoxGeometry(SignalHeadDepth, side, side);
    square.rotateX(Math.PI / 4).translate(-SignalFaceOffset + SignalHeadDepth / 2, SignalHeadY, 0);
    batch.add(lambert(Colors.headBody), square, at);

    // The lamp: hood, rim, lens and, from afar, its glow.
    const face = -SignalFaceOffset;
    const start = (HoodStartDegrees * Math.PI) / 180;
    const length = ((HoodEndDegrees - HoodStartDegrees) * Math.PI) / 180;
    const hood = new THREE.CylinderGeometry(HoodRadius, HoodRadius, HoodDepth, 18, 1, true, start, length);
    hood.rotateZ(Math.PI / 2).translate(face - HoodDepth / 2, SignalHeadY, 0);
    batch.add(lambert(Colors.lampHood, { side: THREE.DoubleSide }), hood, at);
    batch.add(lambert(Colors.lampRim), new THREE.RingGeometry(LensRadius, HoodRadius, 24).rotateY(-Math.PI / 2).translate(face - LensLift / 2, SignalHeadY, 0), at);
    const lens = new THREE.MeshBasicMaterial({ color: SignalUnlit.clone(), fog: false });
    const lensMesh = new THREE.Mesh(new THREE.CircleGeometry(LensRadius, 24).rotateY(-Math.PI / 2).translate(face - LensLift, SignalHeadY, 0), lens);
    lensMesh.applyMatrix4(at);
    const lit = barrier ? SignalRed : SignalYellow;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTexture, color: lit, transparent: true, depthWrite: false, fog: false }));
    glow.position.set(face - LensLift * 2, SignalHeadY, 0).applyMatrix4(at);
    glow.visible = false;
    this.group.add(lensMesh, glow);
    const facing = new THREE.Vector3(-1, 0, 0).transformDirection(at);
    this.signalLamps.push({ barrier, lamp: { lens, glow, lit, world: new THREE.Vector3(), facing } });

    // Plate on the front of the mast, on its dark back.
    const height = barrier ? PlateHeight : TallPlateHeight;
    const plateY = PlateTopY - height / 2;
    batch.add(
      lambert(Colors.plateBack),
      box({ x: -SignalMastRadius - PlateBackThickness / 2, y: plateY, z: 0 }, { x: PlateBackThickness, y: height * 0.96, z: PlateWidth * 0.96 }),
      at,
    );
    const plate = new THREE.Mesh(
      faceX(-SignalMastRadius - PlateBackThickness - 0.003, plateY, 0, PlateWidth, height),
      lambert(0xffffff, { map: crossingPlateFace(!barrier) }),
    );
    plate.applyMatrix4(at);
    this.group.add(plate);
  }

  /** The stalled car, across the track in its lane, its hazard lights flashing. */
  private stalledCar(): THREE.Group {
    const parts = new MeshBatch();
    const add = (center: THREE.Vector3Like, size: THREE.Vector3Like, material: THREE.Material) => parts.add(material, box(center, size));
    const body = lambert(Colors.carBody);
    const glass = lambert(Colors.carGlass);
    const tyre = lambert(Colors.carTyre);
    const x = CarLaneOffset;
    add({ x, y: (CarBodyBottom + CarBodyTop) / 2, z: 0 }, { x: CarHalfWidth * 2, y: CarBodyTop - CarBodyBottom, z: CarHalfLength * 2 }, body);
    add({ x, y: (CarBodyTop + CarCabinTop) / 2, z: -0.2 }, { x: CarHalfWidth * 1.8, y: CarCabinTop - CarBodyTop, z: CarCabinHalfLength * 2 }, glass);
    add({ x, y: CarCabinTop, z: -0.2 }, { x: CarHalfWidth * 1.8, y: 0.05, z: CarCabinHalfLength * 2 }, body);
    for (const side of [-1, 1])
      for (const end of [-1, 1]) {
        add({ x: x + side * CarHalfWidth * 0.85, y: CarWheelRadius, z: end * CarWheelFromCentre }, { x: 0.24, y: CarWheelRadius * 2, z: CarWheelRadius * 2 }, tyre);
        add({ x: x + side * CarHalfWidth * 0.8, y: CarBodyTop - 0.15, z: end * (CarHalfLength + 0.01) }, { x: 0.2, y: 0.1, z: 0.04 }, this.hazards);
      }
    return parts.build();
  }
}

/** A plate face w x h facing +z (or -z), centred on the origin. */
function discPlate(w: number, h: number, towards: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(w, h);
  if (towards < 0) geometry.rotateY(Math.PI);
  return geometry;
}

/** The crossing's name plate: white with a rounded black frame and bold black lettering, as at Klooga-Rand. */
function namePlateTexture(): THREE.Texture {
  const w = 480;
  const h = 324;
  const [element, c] = canvas2d(w, h);
  c.beginPath();
  c.roundRect(0, 0, w, h, 18);
  c.fillStyle = '#f4f4ee';
  c.fill();
  c.lineWidth = 10;
  c.strokeStyle = '#141414';
  c.beginPath();
  c.roundRect(14, 14, w - 28, h - 28, 16);
  c.stroke();
  c.fillStyle = '#141414';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const lines = ['Raudteeülesõit nr 1-245', '„Metsaküla“', 'Tel 600 0000'];
  c.font = 'bold 40px system-ui, "Segoe UI", Arial, sans-serif';
  lines.forEach((line, i) => c.fillText(line, w / 2, h / 2 + (i - 1) * 78));
  return canvasTexture(element);
}

/** Soft round glow: white in the middle fading out to the edge (tinted by the sprite colour). */
function glowTexture(): THREE.Texture {
  const size = 64;
  const [element, c] = canvas2d(size, size);
  const gradient = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = gradient;
  c.fillRect(0, 0, size, size);
  return canvasTexture(element);
}
