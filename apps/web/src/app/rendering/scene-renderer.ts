import * as THREE from 'three';
import { Train } from '@raudtee/simulation';
import { Palette } from './palette';

/** Track gauge (1520 mm) between the rail centres, rounded, and the rail head size. */
const GaugeMeters = 1.52;
const RailSize = new THREE.Vector3(1, 0.15, 0.07);
const SleeperSpacingMeters = 0.6;
const LineFromMeters = -200;
const LineToMeters = 10600;
const Platform = { from: 580, to: 880, width: 6, height: 1.1, side: -1 };
const CarCount = 3;
const CarHeight = 3.9;
const CarWidth = 2.9;
const CarFloor = 1.1;
/** Cab eye point behind the front and above the rail. */
const CabEye = { back: 2.2, height: 3.3 };

export type CameraMode = 'cab' | 'chase';

/**
 * The 3D view: the line (ballast, sleepers, rails), the platform and the player's train, drawn
 * with three.js. The world uses x = chainage eastwards, y = up, z = to the right of eastbound.
 */
export class SceneRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 6000);
  private readonly train = new THREE.Group();
  private readonly pantograph = new THREE.Group();
  cameraMode: CameraMode = 'chase';

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new THREE.Color(Palette.sky);
    this.scene.fog = new THREE.Fog(Palette.sky, 400, 3500);

    this.scene.add(new THREE.HemisphereLight(0xdfefff, 0x4a5a30, 1.6));
    const sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
    sun.position.set(-300, 500, -200);
    this.scene.add(sun);

    this.buildGround();
    this.buildTrack();
    this.buildPlatform();
    this.buildTrain();
    this.scene.add(this.train);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  render(player: Train): void {
    const d = player.direction;
    const front = player.frontPositionMeters;
    // The train group's origin is its front; it is built pointing east (+x).
    this.train.position.set(front, 0, 0);
    this.train.rotation.y = d === 1 ? 0 : Math.PI;
    this.pantograph.scale.y = 0.15 + 0.85 * player.pantographHeight;

    if (this.cameraMode === 'cab') {
      this.camera.position.set(front - d * CabEye.back, CabEye.height, 0);
      this.camera.lookAt(front + d * 100, CabEye.height - 1.5, 0);
    } else {
      this.camera.position.set(front - d * 30, 9, 14);
      this.camera.lookAt(front - d * 10, 2, 0);
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
  }

  private buildGround(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(LineToMeters - LineFromMeters + 4000, 4000),
      new THREE.MeshLambertMaterial({ color: Palette.grass }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((LineFromMeters + LineToMeters) / 2, -0.01, 0);
    this.scene.add(ground);
  }

  private buildTrack(): void {
    const length = LineToMeters - LineFromMeters;
    const middle = (LineFromMeters + LineToMeters) / 2;
    // Ballast bed: a low trapezoid seen as a flat box for now.
    const ballast = new THREE.Mesh(
      new THREE.BoxGeometry(length, 0.35, 4.2),
      new THREE.MeshLambertMaterial({ color: Palette.ballast }),
    );
    ballast.position.set(middle, 0.17, 0);
    this.scene.add(ballast);

    const count = Math.floor(length / SleeperSpacingMeters);
    const sleepers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.26, 0.16, 2.7),
      new THREE.MeshLambertMaterial({ color: Palette.sleeper }),
      count,
    );
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < count; ++i) {
      sleepers.setMatrixAt(i, matrix.makeTranslation(LineFromMeters + i * SleeperSpacingMeters, 0.42, 0));
    }
    this.scene.add(sleepers);

    const railMaterial = new THREE.MeshStandardMaterial({ color: Palette.rail, metalness: 0.6, roughness: 0.4 });
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(length, RailSize.y, RailSize.z), railMaterial);
      rail.position.set(middle, 0.57, (side * GaugeMeters) / 2);
      this.scene.add(rail);
    }
  }

  private buildPlatform(): void {
    const length = Platform.to - Platform.from;
    const z = Platform.side * (2.0 + Platform.width / 2);
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(length, Platform.height, Platform.width),
      new THREE.MeshLambertMaterial({ color: Palette.platform }),
    );
    slab.position.set((Platform.from + Platform.to) / 2, Platform.height / 2, z);
    this.scene.add(slab);
    const edge = new THREE.Mesh(
      new THREE.BoxGeometry(length, 0.01, 0.1),
      new THREE.MeshBasicMaterial({ color: Palette.platformEdge }),
    );
    edge.position.set((Platform.from + Platform.to) / 2, Platform.height + 0.01, z - Platform.side * (Platform.width / 2 - 0.8));
    this.scene.add(edge);
  }

  /** A placeholder Stadler FLIRT: three orange cars with a dark window band and a pantograph. */
  private buildTrain(): void {
    const carLength = 54 / CarCount;
    const orange = new THREE.MeshLambertMaterial({ color: Palette.flirtOrange });
    const grey = new THREE.MeshLambertMaterial({ color: Palette.flirtGrey });
    const windows = new THREE.MeshLambertMaterial({ color: Palette.window });
    for (let i = 0; i < CarCount; ++i) {
      const car = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(carLength - 0.4, CarHeight - CarFloor, CarWidth), orange);
      body.position.y = CarFloor + (CarHeight - CarFloor) / 2;
      car.add(body);
      const band = new THREE.Mesh(new THREE.BoxGeometry(carLength - 1.2, 1.0, CarWidth + 0.02), windows);
      band.position.y = CarFloor + 1.9;
      car.add(band);
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(carLength - 0.4, 0.5, CarWidth - 0.1), grey);
      skirt.position.y = CarFloor - 0.2;
      car.add(skirt);
      car.position.x = -(i + 0.5) * carLength;
      this.train.add(car);
    }
    // Pantograph on the middle car: a frame and a contact strip, scaled by its height.
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.6, 0.08), grey);
    frame.position.y = 0.8;
    frame.rotation.z = 0.6;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 1.9), grey);
    strip.position.y = 1.55;
    this.pantograph.add(frame, strip);
    this.pantograph.position.set(-27, CarHeight, 0);
    this.train.add(this.pantograph);
  }
}
