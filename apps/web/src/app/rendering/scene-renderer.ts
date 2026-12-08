import * as THREE from 'three';
import { LevelCrossing, LinesideDisplay, Track, TrackPath, Train } from '@raudtee/simulation';
import { buildCatenary, ContactWireY } from './catenary-mesh';
import { CrossingMeshes } from './crossing-mesh';
import { canvas2d, canvasTexture } from './geometry';
import { Palette } from './palette';
import { SignMeshes } from './sign-mesh';
import { SignalMeshes } from './signal-mesh';
import { buildPlatforms, buildTrack, RailTopHeight } from './track-mesh';

const CarCount = 3;
const CarHeight = 3.9; // roof above the rail top
const CarWidth = 2.9;
const CarFloor = 1.1;
/** Cab eye point behind the front and above the rail top. */
const CabEye = { back: 2.2, height: 2.8 };

export type CameraMode = 'cab' | 'chase';

/** How long an arc at the pantograph lights up the scene. */
const ArcFlashSeconds = 0.35;

/** What the view shows besides the train, each frame. */
export interface SceneState {
  lineside: LinesideDisplay;
  crossing: { barrierLowered: number; warningActive: boolean; barrierSignalRed: boolean; obstacle: boolean };
  airGapLit: boolean;
  timeSeconds: number;
  secondsSinceArc: number;
}

/**
 * The 3D view: the network (ballast, sleepers, rails), the platforms, the overhead line, the
 * colour-light signals, the lineside signs, the level crossing and the player's train, drawn with
 * three.js. The world uses x = chainage eastwards, y = up,
 * z = to the right of eastbound (the simulation's lateral offset).
 */
export class SceneRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 6000);
  private readonly cars: THREE.Group[] = [];
  private readonly pantograph = new THREE.Group();
  private readonly signals: SignalMeshes;
  private readonly signs: SignMeshes;
  private readonly crossing: CrossingMeshes;
  private readonly arc: THREE.Sprite;
  private readonly arcLight = new THREE.PointLight(0xc8d8ff, 0, 60, 1.5);
  cameraMode: CameraMode = 'chase';

  constructor(
    canvas: HTMLCanvasElement,
    private readonly track: Track,
    levelCrossing: LevelCrossing,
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
    this.scene.add(buildCatenary(track));
    this.signals = new SignalMeshes(track);
    this.scene.add(this.signals.group);
    this.signs = new SignMeshes(track);
    this.scene.add(this.signs.group);
    this.crossing = new CrossingMeshes(track, levelCrossing);
    this.scene.add(this.crossing.group);
    this.buildTrain();
    this.arc = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: arcTexture(), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }),
    );
    this.arc.scale.setScalar(2.5);
    this.arc.visible = false;
    this.scene.add(this.arc, this.arcLight);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  render(player: Train, path: TrackPath, view: SceneState): void {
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

    // An arc at the pantograph head: a bluish white flash.
    const flash = view.secondsSinceArc < ArcFlashSeconds ? 1 - view.secondsSinceArc / ArcFlashSeconds : 0;
    this.arc.visible = flash > 0;
    this.arcLight.intensity = flash * 400;
    if (flash > 0) {
      const x = player.pantographPositionMeters;
      const flicker = 0.6 + 0.4 * Math.abs(Math.sin(view.timeSeconds * 90));
      this.arc.position.set(x, RailTopHeight + ContactWireY, this.track.lateralAt(path, x));
      this.arc.material.opacity = flash * flicker;
      this.arcLight.position.copy(this.arc.position);
    }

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
    this.signals.update(view.lineside, this.camera.position);
    this.signs.update(view.timeSeconds, view.airGapLit);
    this.crossing.update(view.crossing, view.timeSeconds);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.signals.dispose();
    this.signs.dispose();
    this.crossing.dispose();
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
    // Pantograph on the middle car: a frame and a contact strip that reaches the contact wire,
    // scaled by its height.
    const reach = ContactWireY - CarHeight;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, reach / Math.cos(0.6), 0.08), grey);
    frame.position.y = reach / 2;
    frame.rotation.z = 0.6;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 1.9), grey);
    strip.position.y = reach - 0.03;
    this.pantograph.add(frame, strip);
    this.pantograph.position.set(0, CarHeight, 0);
    this.cars[1].add(this.pantograph);
  }
}

/** A soft white-blue glow for the arc. */
function arcTexture(): THREE.Texture {
  const size = 64;
  const [element, c] = canvas2d(size, size);
  const gradient = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(190,210,255,0.85)');
  gradient.addColorStop(1, 'rgba(120,150,255,0)');
  c.fillStyle = gradient;
  c.fillRect(0, 0, size, size);
  return canvasTexture(element);
}
