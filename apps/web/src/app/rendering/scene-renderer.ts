import * as THREE from 'three';
import { LinesideDisplay, Track, TrackPath, Train } from '@raudtee/simulation';
import { Palette } from './palette';
import { SignalMeshes } from './signal-mesh';
import { buildPlatforms, buildTrack, RailTopHeight } from './track-mesh';

const CarCount = 3;
const CarHeight = 3.9; // roof above the rail top
const CarWidth = 2.9;
const CarFloor = 1.1;
/** Cab eye point behind the front and above the rail top. */
const CabEye = { back: 2.2, height: 2.8 };

export type CameraMode = 'cab' | 'chase';

/**
 * The 3D view: the network (ballast, sleepers, rails), the platforms, the colour-light signals
 * and the player's train, drawn with three.js. The world uses x = chainage eastwards, y = up,
 * z = to the right of eastbound (the simulation's lateral offset).
 */
export class SceneRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 6000);
  private readonly cars: THREE.Group[] = [];
  private readonly pantograph = new THREE.Group();
  private readonly signals: SignalMeshes;
  cameraMode: CameraMode = 'chase';

  constructor(
    canvas: HTMLCanvasElement,
    private readonly track: Track,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new THREE.Color(Palette.sky);
    this.scene.fog = new THREE.Fog(Palette.sky, 400, 3500);

    this.scene.add(new THREE.HemisphereLight(0xdfefff, 0x4a5a30, 1.6));
    const sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
    sun.position.set(-300, 500, -200);
    this.scene.add(sun);

    this.buildGround();
    this.scene.add(buildTrack(track));
    this.scene.add(buildPlatforms(track));
    this.signals = new SignalMeshes(track);
    this.scene.add(this.signals.group);
    this.buildTrain();
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  render(player: Train, path: TrackPath, lineside: LinesideDisplay): void {
    const d = player.direction;
    const front = player.frontPositionMeters;
    const carLength = player.lengthMeters / CarCount;
    // Each car sits on the track at its middle and turns with the curve there.
    this.cars.forEach((car, i) => {
      const x = front - d * (i + 0.5) * carLength;
      car.position.set(x, RailTopHeight, this.track.lateralAt(path, x));
      car.rotation.y = -Math.atan(this.track.lateralSlopeAt(path, x)) + (d > 0 ? 0 : Math.PI);
    });
    this.pantograph.scale.y = 0.15 + 0.85 * player.pantographHeight;

    const at = (x: number) => new THREE.Vector3(x, 0, this.track.lateralAt(path, x));
    if (this.cameraMode === 'cab') {
      const eye = at(front - d * CabEye.back);
      eye.y = RailTopHeight + CabEye.height;
      this.camera.position.copy(eye);
      const slope = this.track.lateralSlopeAt(path, eye.x);
      this.camera.lookAt(eye.x + d * 100, eye.y - 1.5, eye.z + d * 100 * slope);
    } else {
      const target = at(front - d * 10);
      this.camera.position.set(front - d * 30, 9, target.z + 14);
      this.camera.lookAt(target.x, 2, target.z);
    }
    this.signals.update(lineside, this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.signals.dispose();
    this.renderer.dispose();
  }

  private buildGround(): void {
    const length = this.track.lengthMeters;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(length + 6000, 6000),
      new THREE.MeshLambertMaterial({ color: Palette.grass }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(length / 2, 0, 0);
    this.scene.add(ground);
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
      const band = new THREE.Mesh(new THREE.BoxGeometry(carLength - 1.2, 1.0, CarWidth + 0.02), windows);
      band.position.y = CarFloor + 1.9;
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(carLength - 0.4, 0.5, CarWidth - 0.1), grey);
      skirt.position.y = CarFloor - 0.2;
      car.add(body, band, skirt);
      this.cars.push(car);
      this.scene.add(car);
    }
    // Pantograph on the middle car: a frame and a contact strip, scaled by its height.
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.6, 0.08), grey);
    frame.position.y = 0.8;
    frame.rotation.z = 0.6;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 1.9), grey);
    strip.position.y = 1.55;
    this.pantograph.add(frame, strip);
    this.pantograph.position.set(0, CarHeight, 0);
    this.cars[1].add(this.pantograph);
  }
}
