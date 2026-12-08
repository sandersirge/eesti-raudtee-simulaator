import * as THREE from 'three';
import { Direction, Eastbound, layout, LevelCrossing, Track, Westbound } from '@raudtee/simulation';
import { box, canvasTexture, canvas2d, faceX, lambert, lineside, LocalGroundY, MeshBatch, post } from './geometry';
import { crossingPlateFace, spiralTexture } from './sign-faces';

// Dimensions in metres from the rail top, from the C++ render::crossing. x runs along the line,
// z across it (the road runs along z).
const RoadHalfWidth = 3.25;
const RoadHalfLength = 60;
const DeckHalfLength = 2.6;
const RampEnd = 14;
const RoadPieceMeters = 2;
const DeckY = -0.008;
const RoadAboveGround = 0.03;
const RailOuterFace = 0.835;
const FlangewayInner = 0.69;
const MarkingWidth = 0.15;
const MarkingLift = 0.005;
const StopLineFromTrack = 11;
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
const BoomStart = 0.45;
const BoomLength = 4.2;
const BoomHeight = 0.1;
const BoomThickness = 0.06;
const BoomSections = 9;
const BoomRaisedDegrees = 85;
const BoomLampRadius = 0.034;
const LightPostFromTrack = 8.35;
const LightPostFromRoadAxis = 4.75;
const LightPostHeight = 3;
const LightPostRadius = 0.055;
const LampY = 3.05;
const LampSpacing = 0.78;
const LampBackRadius = 0.29;
const LampRadius = 0.1;
const LampArmSize = 0.07;
const NamePlateY = 2.48;
const NamePlateWidth = 0.62;
const NamePlateHeight = 0.42;
const FlashPeriodSeconds = 1;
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
const SignalLensRadius = 0.13;
const CarLaneOffset = -1.6;
const CarHalfLength = 2.15;
const CarHalfWidth = 0.9;
const CarBodyBottom = 0.3;
const CarBodyTop = 1;
const CarCabinTop = 1.5;
const CarCabinHalfLength = 1.15;
const CarWheelRadius = 0.32;
const CarWheelFromCentre = 1.35;

const Colors = {
  asphalt: 0x4e5054,
  deck: 0x969692,
  marking: 0xecece6,
  postGrey: 0x787c80,
  postBlack: 0x1e1e20,
  boomRed: 0xc81e1e,
  boomWhite: 0xf0f0ec,
  concrete: 0xaaa8a0,
  head: 0x18191a,
  car: 0x2c5aa0,
  glass: 0x3e5868,
  tyre: 0x1a1a1a,
};
const srgb = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const RedLit = srgb(255, 44, 30);
/** A dark lens shows no colour, as on the line signals. */
const RedUnlit = srgb(46, 49, 53);
const YellowLit = srgb(255, 198, 36);
const YellowUnlit = RedUnlit;

/** Height of the road at distance dz from the track axis: rail level on the panels, ramping to the ground. */
function roadY(dz: number): number {
  const d = Math.abs(dz);
  const ground = LocalGroundY + RoadAboveGround;
  if (d <= DeckHalfLength) return DeckY;
  if (d >= RampEnd) return ground;
  const t = (d - DeckHalfLength) / (RampEnd - DeckHalfLength);
  return DeckY + (ground - DeckY) * t * t * (3 - 2 * t);
}

/** A strip along the road between x0 and x1, from z0 to z1 off the track, following the road's height. */
function roadStrip(x0: number, x1: number, z0: number, z1: number, lift: number): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let z = z0; z < z1 - 1e-6; z += RoadPieceMeters) {
    const za = z;
    const zb = Math.min(z + RoadPieceMeters, z1);
    const ya = roadY(za) + lift;
    const yb = roadY(zb) + lift;
    positions.push(x0, ya, za, x1, yb, zb, x1, ya, za, x0, ya, za, x0, yb, zb, x1, yb, zb);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** The road lights' and barriers' lamps: one material per flash phase. */
interface Lamp {
  material: THREE.MeshBasicMaterial;
  phase: 0 | 1;
}

/**
 * The automatic level crossing: the road with its crossing panels and markings, half barriers
 * on the right of each approach that swing down, road lights flashing red alternately, the
 * barrier signals (tõkkefoorid) and their warning signals beside the track (juhend 11.2-11.3,
 * joonised 33-34), and the car that sometimes stalls on the crossing.
 */
export class CrossingMeshes {
  readonly group = new THREE.Group();
  private readonly booms: THREE.Group[] = [];
  private readonly lamps: Lamp[] = [];
  private readonly boomLamps: THREE.MeshBasicMaterial[] = [];
  private readonly barrierLenses: THREE.MeshBasicMaterial[] = [];
  private readonly warningLenses: THREE.MeshBasicMaterial[] = [];
  private readonly car: THREE.Group;

  constructor(track: Track, crossing: LevelCrossing) {
    const x = crossing.x;
    const site = lineside(x, track.mainLineLateralAt(x), false);
    const batch = new MeshBatch();
    const asphalt = lambert(Colors.asphalt, { side: THREE.DoubleSide });
    const deck = lambert(Colors.deck, { side: THREE.DoubleSide });
    const marking = lambert(Colors.marking, { side: THREE.DoubleSide });
    const grey = lambert(Colors.postGrey);
    const black = lambert(Colors.postBlack);
    const concrete = lambert(Colors.concrete);

    // Road: asphalt beyond the crossing panels, the panels at rail level leaving a flangeway
    // inside each rail.
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-RoadHalfLength, -DeckHalfLength] : [DeckHalfLength, RoadHalfLength];
      batch.add(asphalt, roadStrip(-RoadHalfWidth, RoadHalfWidth, a, b, 0), site);
      const [p, q] = s < 0 ? [-DeckHalfLength, -RailOuterFace] : [RailOuterFace, DeckHalfLength];
      batch.add(deck, roadStrip(-RoadHalfWidth, RoadHalfWidth, p, q, 0), site);
      // Stop line across the lane coming towards the track on this side (traffic keeps right).
      const stopZ = s * StopLineFromTrack;
      const lane: [number, number] = s < 0 ? [-RoadHalfWidth, 0] : [0, RoadHalfWidth];
      batch.add(marking, roadStrip(lane[0], lane[1], stopZ - MarkingWidth, stopZ + MarkingWidth, MarkingLift), site);
      // Centre line, dashed, outside the panels.
      for (let z = DeckHalfLength + 3; z < RoadHalfLength; z += 6) {
        const [z0, z1] = s < 0 ? [-z - 3, -z] : [z, z + 3];
        batch.add(marking, roadStrip(-MarkingWidth / 2, MarkingWidth / 2, z0, z1, MarkingLift), site);
      }
    }
    batch.add(deck, roadStrip(-RoadHalfWidth, RoadHalfWidth, -FlangewayInner, FlangewayInner, 0), site);

    // Half barriers and road lights on the right of each approach (traffic keeps right): the
    // approach from -z has them at -x, the one from +z at +x.
    for (const s of [-1, 1]) {
      const barrierZ = s * BarrierFromTrack;
      const postX = s * BarrierPostFromRoadAxis;
      const unit = new THREE.Matrix4().makeTranslation(postX, 0, barrierZ).premultiply(site);
      batch.add(concrete, box(new THREE.Vector3(0, LocalGroundY + BarrierBaseHeight / 2, 0), new THREE.Vector3(BarrierBaseLength, BarrierBaseHeight, BarrierBaseDepth)), unit);
      const cabinetBottom = LocalGroundY + BarrierBaseHeight;
      batch.add(grey, box(new THREE.Vector3(0, cabinetBottom + BarrierCabinetHeight / 2, 0), new THREE.Vector3(BarrierCabinetWidth, BarrierCabinetHeight, BarrierCabinetDepth)), unit);
      this.group.add(this.boom(unit, cabinetBottom + BarrierCabinetHeight - PivotBelowTop, -s));

      // Road lights facing the cars coming from this side, with the crossing's name plate.
      const lightX = s * LightPostFromRoadAxis;
      const lightZ = s * LightPostFromTrack;
      const lights = new THREE.Matrix4().makeTranslation(lightX, 0, lightZ).premultiply(site);
      batch.add(grey, post(0, 0, LocalGroundY, LightPostHeight + LocalGroundY + 0.6, LightPostRadius), lights);
      batch.add(black, box(new THREE.Vector3(0, LampY, 0), new THREE.Vector3(LampSpacing + LampBackRadius, LampArmSize, LampArmSize)), lights);
      const facing = s; // the lamps look towards the approaching cars (towards s * z)
      ([0, 1] as const).forEach((phase) => {
        const lx = (phase === 0 ? -1 : 1) * (LampSpacing / 2);
        const back = new THREE.CircleGeometry(LampBackRadius, 24);
        if (facing < 0) back.rotateY(Math.PI);
        batch.add(black, back.translate(lx, LampY, facing * 0.04), lights);
        const material = new THREE.MeshBasicMaterial({ color: RedUnlit.clone(), fog: false });
        const lens = new THREE.Mesh(new THREE.CircleGeometry(LampRadius, 20), material);
        if (facing < 0) lens.rotation.y = Math.PI;
        lens.position.set(lx, LampY, facing * 0.05);
        lens.applyMatrix4(lights);
        this.group.add(lens);
        this.lamps.push({ material, phase });
      });
      const plate = new THREE.Mesh(
        new THREE.PlaneGeometry(NamePlateWidth, NamePlateHeight),
        lambert(0xffffff, { map: namePlate() }),
      );
      if (facing < 0) plate.rotation.y = Math.PI;
      plate.position.set(0, NamePlateY, facing * (LightPostRadius + 0.02));
      plate.applyMatrix4(lights);
      this.group.add(plate);
    }

    // Barrier and warning signals beside the track for both directions.
    for (const direction of [Eastbound, Westbound] as Direction[])
      for (const barrier of [true, false]) {
        const sx = barrier ? crossing.barrierSignalX(direction) : crossing.warningSignalX(direction);
        const sz = track.mainLineLateralAt(sx) + direction * layout.LinesideOffsetMeters;
        this.crossingSignal(lineside(sx, sz, direction === Westbound), barrier);
      }

    this.car = this.stalledCar();
    this.car.applyMatrix4(site);
    this.car.visible = false;
    this.group.add(this.car);
    batch.build(this.group);
  }

  update(crossing: { barrierLowered: number; warningActive: boolean; barrierSignalRed: boolean; obstacle: boolean }, timeSeconds: number): void {
    const angle = ((1 - crossing.barrierLowered) * BoomRaisedDegrees * Math.PI) / 180;
    for (const boom of this.booms) boom.rotation.z = angle * boom.userData['raise'];
    const phase = timeSeconds % FlashPeriodSeconds < FlashPeriodSeconds / 2 ? 0 : 1;
    for (const lamp of this.lamps)
      lamp.material.color.copy(crossing.warningActive && lamp.phase === phase ? RedLit : RedUnlit);
    for (const material of this.boomLamps) material.color.copy(crossing.warningActive && phase === 0 ? RedLit : RedUnlit);
    for (const material of this.barrierLenses) material.color.copy(crossing.barrierSignalRed ? RedLit : RedUnlit);
    for (const material of this.warningLenses) material.color.copy(crossing.barrierSignalRed ? YellowLit : YellowUnlit);
    this.car.visible = crossing.obstacle;
  }

  dispose(): void {
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const material = object.material as THREE.MeshLambertMaterial;
        material.map?.dispose();
        material.dispose();
      }
    });
  }

  /**
   * The boom: red and white sections with lamps, turning on its axle near the cabinet top;
   * `towards` is the direction along x to the road axis. Raised it stands nearly upright.
   */
  private boom(unit: THREE.Matrix4, pivotY: number, towards: number): THREE.Group {
    const pivot = new THREE.Group();
    const arm = new THREE.Group(); // boom along +x from the axle
    const red = lambert(Colors.boomRed);
    const white = lambert(Colors.boomWhite);
    const section = BoomLength / BoomSections;
    const lampMaterial = new THREE.MeshBasicMaterial({ color: RedUnlit.clone(), fog: false });
    this.boomLamps.push(lampMaterial);
    for (let i = 0; i < BoomSections; ++i) {
      const piece = new THREE.Mesh(new THREE.BoxGeometry(section, BoomHeight, BoomThickness), i % 2 === 0 ? red : white);
      piece.position.x = BoomStart + section * (i + 0.5);
      arm.add(piece);
      if (i % 2 === 1)
        for (const side of [-1, 1]) {
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(BoomLampRadius, 10, 8), lampMaterial);
          lamp.position.set(piece.position.x, 0, side * (BoomThickness / 2));
          arm.add(lamp);
        }
    }
    const counterweight = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.15, 0.12), lambert(Colors.postBlack));
    counterweight.position.x = -0.38;
    arm.add(counterweight);
    if (towards < 0) arm.rotation.y = Math.PI;
    pivot.add(arm);
    pivot.position.set(towards * PivotTowardsRoad, pivotY, 0);
    // Raising turns the road end of the boom up: about +z for a boom along +x.
    pivot.userData['raise'] = towards;
    pivot.applyMatrix4(unit);
    // applyMatrix4 bakes the site's rotation (none here) into position; the pivot turns about its own z.
    this.booms.push(pivot);
    return pivot;
  }

  /** One lamp in a black diamond head on a spirally striped mast, with its "T" or "HT" plate. */
  private crossingSignal(at: THREE.Matrix4, barrier: boolean): void {
    const batch = new MeshBatch();
    const head = lambert(Colors.head);
    const spiral = spiralTexture((SignalHeadY - LocalGroundY) * SignalMastTurnsPerMeter);
    batch.add(lambert(0xffffff, { map: spiral }), post(0, 0, LocalGroundY, SignalHeadY, SignalMastRadius, 12), at);
    batch.add(lambert(0x282a2c), box(new THREE.Vector3(-SignalFaceOffset / 2, SignalHeadY, 0), new THREE.Vector3(SignalFaceOffset, SignalBracketSize, SignalBracketSize)), at);
    // Diamond head: a square turned 45 degrees, its face towards approaching trains (-x).
    const square = new THREE.BoxGeometry(SignalHeadDepth, SignalHeadHalfDiagonal * Math.SQRT2, SignalHeadHalfDiagonal * Math.SQRT2);
    square.rotateX(Math.PI / 4).translate(-SignalFaceOffset + SignalHeadDepth / 2, SignalHeadY, 0);
    batch.add(head, square, at);
    batch.build(this.group);

    const material = new THREE.MeshBasicMaterial({ color: (barrier ? RedUnlit : YellowUnlit).clone(), fog: false });
    (barrier ? this.barrierLenses : this.warningLenses).push(material);
    const lensGeometry = new THREE.CircleGeometry(SignalLensRadius, 24)
      .rotateY(-Math.PI / 2)
      .translate(-SignalFaceOffset - 0.006, SignalHeadY, 0);
    const lens = new THREE.Mesh(lensGeometry, material);
    lens.applyMatrix4(at);
    this.group.add(lens);

    const height = barrier ? PlateHeight : TallPlateHeight;
    const plate = new THREE.Mesh(
      faceX(-SignalMastRadius - 0.01, PlateTopY - height / 2, 0, PlateWidth, height),
      lambert(0xffffff, { map: crossingPlateFace(!barrier) }),
    );
    plate.applyMatrix4(at);
    this.group.add(plate);
  }

  /** A small car standing across the track in its lane, along the road. */
  private stalledCar(): THREE.Group {
    const car = new THREE.Group();
    const body = lambert(Colors.car);
    const glass = lambert(Colors.glass);
    const tyre = lambert(Colors.tyre);
    const ground = DeckY;
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => car.add(new THREE.Mesh(geometry, material));
    add(box(new THREE.Vector3(CarLaneOffset, ground + (CarBodyBottom + CarBodyTop) / 2, 0), new THREE.Vector3(CarHalfWidth * 2, CarBodyTop - CarBodyBottom, CarHalfLength * 2)), body);
    add(box(new THREE.Vector3(CarLaneOffset, ground + (CarBodyTop + CarCabinTop) / 2, -0.15), new THREE.Vector3(CarHalfWidth * 1.8, CarCabinTop - CarBodyTop, CarCabinHalfLength * 2)), glass);
    for (const sz of [-1, 1])
      for (const sx of [-1, 1]) {
        const wheel = new THREE.CylinderGeometry(CarWheelRadius, CarWheelRadius, 0.2, 16).rotateZ(Math.PI / 2);
        add(wheel.translate(CarLaneOffset + sx * (CarHalfWidth - 0.05), ground + CarWheelRadius, sz * CarWheelFromCentre), tyre);
      }
    return car;
  }
}

/** The crossing's name plate under its road lights. */
function namePlate(): THREE.Texture {
  const [element, c] = canvas2d(240, 162);
  c.fillStyle = '#f4f4ee';
  c.fillRect(0, 0, 240, 162);
  c.strokeStyle = '#141414';
  c.lineWidth = 6;
  c.strokeRect(6, 6, 228, 150);
  c.fillStyle = '#141414';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = 'bold 26px system-ui, sans-serif';
  c.fillText('Raudtee-', 120, 56);
  c.fillText('ülesõit', 120, 90);
  c.font = '20px system-ui, sans-serif';
  c.fillText(`km ${(layout.LevelCrossingMeters / 1000).toFixed(2)}`, 120, 126);
  return canvasTexture(element);
}
