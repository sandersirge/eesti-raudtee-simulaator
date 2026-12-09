import * as THREE from 'three';
import { Track, TrackPath, Train } from '@raudtee/simulation';
import { CabInterior } from './cab-interior';
import { buildCar, DoorPlugOut, DoorSlide } from './flirt/flirt-car';
import { CarCount, RoofTop } from './flirt/flirt-dimensions';
import { GeometryBuilder } from './geometry-builder';
import { RailTopHeight } from './track-mesh';
import { CabView } from './scene-view';
import { sheltered } from './surface-weather';

// The pantograph (C++ render::pantograph), in metres above the rail top.
const Panto = {
  contactY: 6.77, // just under the contact wire (6.8 m)
  downHeadLift: 0.45,
  kneeOffsetX: 0.9,
  kneeHeightFraction: 0.55,
  baseLift: 0.12,
  baseLength: 1.6,
  baseHeight: 0.12,
  baseWidth: 1.2,
  insulatorX: -0.6,
  insulatorLift: 0.25,
  insulatorZ: 0.5,
  insulatorSize: 0.12,
  insulatorHeight: 0.16,
  armZ: 0.32,
  lowerArmX: -0.5,
  lowerArmLift: 0.2,
  headX: -0.1,
  armThickness: 0.05,
  headLength: 0.12,
  headHeight: 0.06,
  headWidth: 1.9,
};
const PantographFrame = 0x373a3c;
const ContactStrip = 0x282a2c;
const Insulator = [200, 200, 195] as const;
/** The saloon lighting seen through the windows at night, and the light over the driver's desk. */
const SaloonLight = 0xffd9a8;
const SaloonGlow = 0.6;
const DeskLightIntensity = 1.2;
const CabLightFromFront = 2.6;
const CabLightHeight = 2.4;

/** Where the pantograph head is, in metres along the train from its rear and above the rail top. */
export function pantographHead(train: Train): { alongFromRear: number; y: number } {
  const raised = Math.min(Math.max(train.pantographHeight, 0), 1);
  return {
    alongFromRear: train.lengthMeters / 2 + Panto.headX,
    y: RoofTop + Panto.downHeadLift + (Panto.contactY - RoofTop - Panto.downHeadLift) * raised,
  };
}

/**
 * A Stadler FLIRT on the track (after the C++ drawTrain): each car is built once in the train's
 * own frame and placed and turned by the track under its centre, so the unit bends through
 * turnouts and curves car by car; a westbound train is turned round. The diesel unit shows its
 * roof cooler and exhaust instead of the pantograph. From the cab the windscreen is left out, the
 * nose shows its inside and the player's train shows the driver's desk.
 */
export class TrainMesh {
  readonly group = new THREE.Group();
  private readonly cars: THREE.Group[] = [];
  private readonly dieselParts: THREE.Object3D[] = [];
  private readonly frontNose: THREE.Object3D;
  private readonly frontNoseFromCab: THREE.Object3D;
  private readonly pantograph = new THREE.Group();
  private readonly arms: THREE.Mesh[] = [];
  private readonly head: THREE.Mesh;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly carLength: number;
  /** The driver's desk, only in the player's train. */
  private readonly cab: CabInterior | null = null;
  private readonly doors: { mesh: THREE.Object3D; side: number; slide: number }[] = [];
  /** The window band: lit from inside (warm) as it gets dark. */
  private readonly windows = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: SaloonLight, emissiveIntensity: 0 });
  /** The driver's desk light, on in the dark. */
  private readonly deskLight = new THREE.PointLight(0xffe2b8, 0, 3.5, 1.5);

  constructor(
    private readonly lengthMeters: number,
    withCab = false,
  ) {
    const lit = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    // The cab's inside is under a roof: no snow lies and no rain darkens it.
    const indoors = sheltered(lit.clone());
    this.disposables.push(lit, glow, indoors);
    this.carLength = lengthMeters / CarCount;
    let frontNose: THREE.Object3D | undefined;
    let frontNoseFromCab: THREE.Object3D | undefined;
    for (let car = 0; car < CarCount; ++car) {
      const parts = buildCar(car, lengthMeters);
      const carGroup = new THREE.Group();
      // The car's geometry is in the train frame: shift it so the car's centre is at the origin.
      const inner = new THREE.Group();
      inner.position.x = -this.carLength * (car + 0.5);
      const keep = (builder: GeometryBuilder) => {
        const built = builder.build(lit, glow);
        built.traverse((o) => o instanceof THREE.Mesh && this.disposables.push(o.geometry));
        inner.add(built);
        return built;
      };
      keep(parts.body);
      const glazing = parts.windows.build(this.windows, glow);
      glazing.traverse((o) => o instanceof THREE.Mesh && this.disposables.push(o.geometry));
      inner.add(glazing);
      for (const leaf of parts.doorLeaves) this.doors.push({ mesh: keep(leaf.builder), side: leaf.side, slide: leaf.slide });
      this.dieselParts.push(keep(parts.dieselRoof));
      if (parts.frontNose) frontNose = keep(parts.frontNose);
      if (parts.frontNoseFromCab) frontNoseFromCab = keep(parts.frontNoseFromCab);
      if (car === 1) inner.add(this.pantograph);
      if (car === CarCount - 1 && withCab) {
        this.cab = new CabInterior(lengthMeters, indoors, glow);
        this.cab.group.visible = false;
        this.deskLight.position.set(lengthMeters - CabLightFromFront, CabLightHeight, 0);
        this.cab.group.add(this.deskLight);
        inner.add(this.cab.group);
      }
      carGroup.add(inner);
      this.cars.push(carGroup);
      this.group.add(carGroup);
    }
    this.frontNose = frontNose!;
    this.frontNoseFromCab = frontNoseFromCab!;
    this.frontNoseFromCab.visible = false;

    // The pantograph on the middle car: base and insulators fixed, the arms and head moving.
    const x = lengthMeters / 2;
    const base = new GeometryBuilder();
    base.box([x, RoofTop + Panto.baseLift, 0], [Panto.baseLength, Panto.baseHeight, Panto.baseWidth], [55, 58, 60]);
    for (const iz of [-Panto.insulatorZ, Panto.insulatorZ])
      base.box([x + Panto.insulatorX, RoofTop + Panto.insulatorLift, iz], [Panto.insulatorSize, Panto.insulatorHeight, Panto.insulatorSize], Insulator);
    const built = base.build(lit, glow);
    built.traverse((o) => o instanceof THREE.Mesh && this.disposables.push(o.geometry));
    this.pantograph.add(built);
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const frame = new THREE.MeshLambertMaterial({ color: PantographFrame });
    const strip = new THREE.MeshLambertMaterial({ color: ContactStrip });
    this.disposables.push(unit, frame, strip);
    for (let i = 0; i < 4; ++i) {
      const arm = new THREE.Mesh(unit, frame);
      this.arms.push(arm);
      this.pantograph.add(arm);
    }
    this.head = new THREE.Mesh(unit, strip);
    this.head.scale.set(Panto.headLength, Panto.headHeight, Panto.headWidth);
    this.pantograph.add(this.head);
  }

  /** From the cab the driver looks out through the windscreen: show the nose's inside instead. */
  setCabView(cabView: boolean): void {
    this.frontNose.visible = !cabView;
    this.frontNoseFromCab.visible = cabView;
    if (this.cab) this.cab.group.visible = cabView;
  }

  /** The cab instruments show the run's state. */
  updateCab(run: CabView): void {
    this.cab?.update(run);
  }

  update(train: Train, path: TrackPath, track: Track, visible = true): void {
    this.group.visible = visible;
    if (!visible) return;
    const d = train.direction;
    this.cars.forEach((car, i) => {
      const along = this.carLength * (i + 0.5);
      const x = train.rearPositionMeters + d * along;
      car.position.set(x, RailTopHeight, track.lateralAt(path, x));
      car.rotation.y = -Math.atan(track.lateralSlopeAt(path, x)) + (d > 0 ? 0 : Math.PI);
    });
    for (const part of this.dieselParts) part.visible = !train.electric;
    this.pantograph.visible = train.electric;
    if (train.electric) this.placePantograph(train.pantographHeight);
  }

  /**
   * The doors on one side of the train (+1: right in the train's own frame, which is the right of
   * the travel direction) open by `fraction` (0 shut, 1 open): plug doors first swing out of the
   * body, then slide along it.
   */
  setDoors(side: number, fraction: number): void {
    const out = Math.min(fraction / 0.3, 1);
    const along = Math.max((fraction - 0.3) / 0.7, 0);
    for (const door of this.doors) {
      const open = door.side === side ? 1 : 0;
      door.mesh.position.set(door.slide * DoorSlide * along * open, 0, door.side * DoorPlugOut * out * open);
    }
  }

  /** The saloon and cab lights, 0 off .. 1 fully on (by how dark it is). */
  setInteriorLight(level: number): void {
    this.windows.emissiveIntensity = SaloonGlow * level;
    this.deskLight.intensity = DeskLightIntensity * level;
  }

  dispose(): void {
    this.windows.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.cab?.dispose();
  }

  /**
   * The arms keep their lengths (those of the raised pantograph): the knee is where circles round
   * the hinge and the head meet, on the side it folds out to.
   */
  private placePantograph(raised: number): void {
    const x = this.lengthMeters / 2;
    const roofY = RoofTop;
    const contactY = roofY + Panto.downHeadLift + (Panto.contactY - roofY - Panto.downHeadLift) * Math.min(Math.max(raised, 0), 1);
    const hingeX = x + Panto.lowerArmX;
    const hingeY = roofY + Panto.lowerArmLift;
    const raisedKneeY = roofY + (Panto.contactY - roofY) * Panto.kneeHeightFraction;
    const lower = Math.hypot(Panto.kneeOffsetX - Panto.lowerArmX, raisedKneeY - hingeY);
    const upper = Math.hypot(Panto.kneeOffsetX - Panto.headX, Panto.contactY - raisedKneeY);
    const dx = Panto.headX - Panto.lowerArmX;
    const dy = contactY - hingeY;
    const reach = Math.min(Math.hypot(dx, dy), lower + upper - 0.001);
    const along = (lower * lower - upper * upper + reach * reach) / (2 * reach);
    const across = Math.sqrt(Math.max(0, lower * lower - along * along));
    const ux = dx / reach;
    const uy = dy / reach;
    const kneeX = hingeX + ux * along + uy * across;
    const kneeY = hingeY + uy * along - ux * across;
    const headX = x + Panto.headX;
    [-Panto.armZ, Panto.armZ].forEach((z, i) => {
      this.placeArm(this.arms[i * 2], hingeX, hingeY, kneeX, kneeY, z);
      this.placeArm(this.arms[i * 2 + 1], kneeX, kneeY, headX, contactY, z);
    });
    this.head.position.set(headX, contactY, 0);
  }

  private placeArm(arm: THREE.Mesh, x0: number, y0: number, x1: number, y1: number, z: number): void {
    const length = Math.hypot(x1 - x0, y1 - y0);
    arm.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
    arm.rotation.set(0, 0, Math.atan2(y1 - y0, x1 - x0));
    arm.scale.set(length, Panto.armThickness, Panto.armThickness);
  }
}
