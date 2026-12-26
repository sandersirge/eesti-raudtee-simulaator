import * as THREE from 'three';
import { Track } from '@raudtee/simulation';
import { ChunkedInstances } from './chunked-instances';
import { Atmosphere } from './atmosphere';
import { darkness } from './daylight';
import { buildBufferStops } from './buffer-stop';
import { CameraController } from './camera-controller';
import { buildCatenary } from './catenary-mesh';
import { CrossingMeshes } from './crossing-mesh';
import { Landscape } from './landscape/landscape';
import { Palette } from './palette';
import { PantographGlow } from './pantograph-glow';
import { PlatformLife } from './platform-life';
import { buildPlatforms } from './platform-mesh';
import { RailLeaves } from './rail-leaves';
import { PrecipitationLayer } from './precipitation';
import { Frame, SceneLayer, SceneView } from './scene-view';
import { SignMeshes } from './sign-mesh';
import { SignalMeshes } from './signal-mesh';
import { SurfaceWeather } from './surface-weather';
import { buildStationBuildings } from './station-buildings';
import { TrackMeshes } from './track-mesh';
import { TrainLights } from './train-lights';
import { TrainMesh } from './train-mesh';

export type { CameraMode } from './camera-controller';
export type { SceneView } from './scene-view';

/** The land is shown this far from the camera at most (and never past the fog end). */
const LandViewMeters = 1500;
const MaxPixelRatio = 1.5;
const pixelRatio = () => Math.min(window.devicePixelRatio, MaxPixelRatio);

/** What never moves: the far ground, the platforms and buildings, the buffer stops, the overhead line. */
function buildStaticScenery(track: Track): THREE.Group {
  const group = new THREE.Group();
  const length = track.lengthMeters;
  // The far ground, under the tinted ground of the landscape.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(length + 6000, 6000), new THREE.MeshLambertMaterial({ color: Palette.grass }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(length / 2, -0.05, 0);
  group.add(ground, buildBufferStops(track), buildPlatforms(track), buildStationBuildings(track), buildCatenary(track));
  return group;
}

/** Both trains; the player's with its cab. */
class Trains implements SceneLayer {
  readonly group = new THREE.Group();
  private readonly player: TrainMesh;
  private readonly traffic: TrainMesh;

  constructor(view: SceneView) {
    this.player = new TrainMesh(view.playerTrain.lengthMeters, true);
    this.traffic = new TrainMesh(view.trafficTrain.lengthMeters);
    this.group.add(this.player.group, this.traffic.group);
  }

  update({ view, cabView }: Frame): void {
    this.player.update(view.playerTrain, view.playerPath, view.track);
    this.traffic.update(view.trafficTrain, view.trafficPath, view.track, view.trafficTrainActive);
    this.player.setDoors(view.doors.side, view.doors.openFraction);
    const lights = darkness(view.hourOfDay, view.weather);
    this.player.setInteriorLight(lights);
    this.traffic.setInteriorLight(lights);
    this.player.setCabView(cabView);
    this.player.updateCab(view);
  }

  dispose(): void {
    this.player.dispose();
    this.traffic.dispose();
  }
}

/** The lineside signs differ between runs (temporary restriction boards): rebuilt for each. */
class Signs implements SceneLayer {
  readonly group = new THREE.Group();
  private meshes: SignMeshes | null = null;

  setRun(view: SceneView): void {
    this.dispose();
    this.group.clear();
    this.meshes = new SignMeshes(view.track, view.signs);
    this.group.add(this.meshes.group);
  }

  update({ view }: Frame): void {
    this.meshes?.update(view.airGapIndicatorLit);
  }

  dispose(): void {
    this.meshes?.dispose();
  }
}

/**
 * The 3D view of a run, made of independent layers: the atmosphere, the land, the track, the
 * signals, the signs, the level crossing, the trains and the pantograph's glow. Each is built once
 * and animated from a read-only view of the run. The world uses x = chainage eastwards, y = up,
 * z = to the right of eastbound (the simulation's lateral offset).
 */
export class SceneRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 6000);
  private readonly layers: SceneLayer[];
  /** Copies of models along the line, drawn only near the camera. */
  private readonly chunked: ChunkedInstances[] = [];
  private view: SceneView;
  /** The outside (orbit) and cab cameras. */
  readonly cameraControl = new CameraController();

  constructor(canvas: HTMLCanvasElement, view: SceneView) {
    this.view = view;
    const track = view.track;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    // Above 1.5 the extra pixels cost much more than they show (the edges are antialiased anyway).
    this.renderer.setPixelRatio(pixelRatio());

    const atmosphere = new Atmosphere(this.scene);
    const landscape = new Landscape(track, Palette.grass);
    const trackMeshes = new TrackMeshes(track);
    const signals = new SignalMeshes(track);
    const crossing = new CrossingMeshes(track, view.levelCrossing);
    this.layers = [
      atmosphere,
      new SurfaceWeather(),
      {
        group: landscape.group,
        update: ({ camera }) => landscape.update(camera.position.x, Math.min(atmosphere.fog.far, LandViewMeters)),
        dispose: () => landscape.dispose(),
      },
      { group: buildStaticScenery(track) },
      { group: trackMeshes.group, update: ({ view }) => trackMeshes.update(view.lineside), dispose: () => trackMeshes.dispose() },
      { group: signals.group, update: ({ view, camera }) => signals.update(view.lineside, camera.position), dispose: () => signals.dispose() },
      new Signs(),
      {
        group: crossing.group,
        update: ({ view, camera }) => crossing.update(view.levelCrossing, view.simulationTimeSeconds, camera.position),
        dispose: () => crossing.dispose(),
      },
      new RailLeaves(track),
      new PlatformLife(track),
      new Trains(view),
      new TrainLights(),
      new PantographGlow(),
      new PrecipitationLayer(),
    ];
    for (const layer of this.layers) {
      this.scene.add(layer.group);
      layer.setRun?.(view);
    }
    this.scene.traverse((object) => object instanceof ChunkedInstances && this.chunked.push(object));
  }

  /** A new run: its own temporary signs and weather (the network itself is the same). */
  setRun(view: SceneView): void {
    this.view = view;
    for (const layer of this.layers) layer.setRun?.(view);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    // The browser zoomed, or the window moved to another screen.
    if (this.renderer.getPixelRatio() !== pixelRatio()) this.renderer.setPixelRatio(pixelRatio());
    const view = this.view;
    this.cameraControl.apply(this.camera, view.playerTrain, view.track, view.playerPath);
    const frame: Frame = { view, camera: this.camera, cabView: this.cameraControl.mode === 'cab' };
    for (const layer of this.layers) layer.update?.(frame);
    for (const chunks of this.chunked) chunks.cull(this.camera.position.x);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    for (const layer of this.layers) layer.dispose?.();
    this.renderer.dispose();
  }
}
