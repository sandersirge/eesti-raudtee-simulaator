import * as THREE from 'three';
import { RailwaySimulation, Weather } from '@raudtee/simulation';
import { buildCatenary, ContactWireY } from './catenary-mesh';
import { CrossingMeshes } from './crossing-mesh';
import { canvas2d, canvasTexture } from './geometry';
import { Palette } from './palette';
import { SignMeshes } from './sign-mesh';
import { SignalMeshes } from './signal-mesh';
import { buildPlatforms, buildTrack, RailTopHeight } from './track-mesh';
import { TrainMesh } from './train-mesh';

/** Cab eye point behind the front and above the rail top. */
const CabEye = { back: 2.2, height: 2.8 };

export type CameraMode = 'cab' | 'chase';

/** How long an arc at the pantograph lights up the scene. */
const ArcFlashSeconds = 0.35;
/** How long a small spark at the pantograph head glows (C++ SparkSeconds). */
const SparkSeconds = 0.14;

/** The sky, the fog and the light of each weather (after the C++ WeatherLook). */
interface WeatherLook {
  sky: number;
  fogStart: number;
  fogEnd: number;
  sun: number;
  hemisphere: number;
}
const WeatherLooks: Record<Weather, WeatherLook> = {
  [Weather.Clear]: { sky: Palette.sky, fogStart: 400, fogEnd: 3500, sun: 2.2, hemisphere: 1.6 },
  [Weather.Hazy]: { sky: 0xb3c4d1, fogStart: 200, fogEnd: 1600, sun: 1.6, hemisphere: 1.6 },
  [Weather.Overcast]: { sky: 0x99a1a8, fogStart: 250, fogEnd: 2000, sun: 0.5, hemisphere: 1.9 },
  [Weather.Fog]: { sky: 0xbac0c4, fogStart: 15, fogEnd: 260, sun: 0.3, hemisphere: 1.8 },
  [Weather.Frost]: { sky: 0xccd9e6, fogStart: 350, fogEnd: 2800, sun: 2.0, hemisphere: 1.5 },
};

/**
 * The 3D view of a run: the network (ballast, sleepers, rails), the platforms, the overhead line,
 * the colour-light signals, the lineside signs, the level crossing and both trains, drawn with
 * three.js under the run's weather. The world uses x = chainage eastwards, y = up, z = to the
 * right of eastbound (the simulation's lateral offset).
 */
export class SceneRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 6000);
  private readonly fog = new THREE.Fog(Palette.sky, 400, 3500);
  private readonly sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
  private readonly hemisphere = new THREE.HemisphereLight(0xdfefff, 0x4a5a30, 1.6);
  private readonly player: TrainMesh;
  private readonly traffic: TrainMesh;
  private readonly signals: SignalMeshes;
  private signs: SignMeshes;
  private readonly crossing: CrossingMeshes;
  private readonly arc: THREE.Sprite;
  private readonly spark: THREE.Sprite;
  private readonly arcLight = new THREE.PointLight(0xc8d8ff, 0, 60, 1.5);
  private run: RailwaySimulation;
  cameraMode: CameraMode = 'chase';

  constructor(canvas: HTMLCanvasElement, run: RailwaySimulation) {
    this.run = run;
    const track = run.track;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new THREE.Color(Palette.sky);
    this.scene.fog = this.fog;
    this.sun.position.set(-300, 500, -200);
    this.scene.add(this.hemisphere, this.sun);

    this.buildGround();
    this.scene.add(buildTrack(track));
    this.scene.add(buildPlatforms(track));
    this.scene.add(buildCatenary(track));
    this.signals = new SignalMeshes(track);
    this.scene.add(this.signals.group);
    this.signs = new SignMeshes(track, run.signs);
    this.scene.add(this.signs.group);
    this.crossing = new CrossingMeshes(track, run.levelCrossing);
    this.scene.add(this.crossing.group);
    this.player = new TrainMesh(run.playerTrain.lengthMeters);
    this.traffic = new TrainMesh(run.trafficTrain.lengthMeters);
    this.scene.add(this.player.group, this.traffic.group);

    const glow = arcTexture();
    const sprite = (scale: number) => {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }),
      );
      s.scale.setScalar(scale);
      s.visible = false;
      return s;
    };
    this.arc = sprite(2.5);
    this.spark = sprite(0.7);
    this.scene.add(this.arc, this.spark, this.arcLight);
    this.applyWeather(run.weather);
  }

  /** A new run: its own temporary signs and weather (the network itself is the same). */
  setRun(run: RailwaySimulation): void {
    this.run = run;
    this.scene.remove(this.signs.group);
    this.signs.dispose();
    this.signs = new SignMeshes(run.track, run.signs);
    this.scene.add(this.signs.group);
    this.applyWeather(run.weather);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    const run = this.run;
    const track = run.track;
    const train = run.playerTrain;
    const path = run.playerPath;
    const time = run.simulationTimeSeconds;
    this.applyWeather(run.weather);
    this.player.update(train, path, track);
    this.traffic.update(run.trafficTrain, run.trafficPath, track, run.trafficTrainActive);

    // At the pantograph head: an arc is a big bluish white flash, a spark a small one.
    const head = new THREE.Vector3(
      train.pantographPositionMeters,
      RailTopHeight + ContactWireY,
      track.lateralAt(path, train.pantographPositionMeters),
    );
    const arcAge = run.secondsSinceArc;
    const flash = arcAge < ArcFlashSeconds ? 1 - arcAge / ArcFlashSeconds : 0;
    this.arc.visible = flash > 0;
    this.arcLight.intensity = flash * 400;
    if (flash > 0) {
      const flicker = 0.6 + 0.4 * Math.abs(Math.sin(time * 90));
      this.arc.position.copy(head);
      this.arc.material.opacity = flash * flicker;
      this.arcLight.position.copy(head);
    }
    const sparkAge = run.secondsSinceSpark;
    this.spark.visible = sparkAge >= 0 && sparkAge < SparkSeconds;
    if (this.spark.visible) {
      // Each spark at its own place along the contact strip.
      const along = Math.sin(run.sparkCount * 12.9898) * 0.7;
      this.spark.position.set(head.x, head.y, head.z + along);
      this.spark.material.opacity = 1 - sparkAge / SparkSeconds;
    }

    const d = train.direction;
    const front = train.frontPositionMeters;
    const at = (x: number) => new THREE.Vector3(x, 0, track.lateralAt(path, x));
    if (this.cameraMode === 'cab') {
      const eye = at(front - d * CabEye.back);
      eye.y = RailTopHeight + CabEye.height;
      this.camera.position.copy(eye);
      const slope = track.lateralSlopeAt(path, eye.x);
      this.camera.lookAt(eye.x + d * 100, eye.y - 1.5, eye.z + d * 100 * slope);
    } else {
      const target = at(front - d * 10);
      this.camera.position.set(front - d * 30, 9, target.z + d * 14);
      this.camera.lookAt(target.x, 2, target.z);
    }
    this.signals.update(run.lineside, this.camera.position);
    this.signs.update(time, run.airGapIndicatorLit);
    this.crossing.update(run.levelCrossing, time);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.signals.dispose();
    this.signs.dispose();
    this.crossing.dispose();
    this.player.dispose();
    this.traffic.dispose();
    this.renderer.dispose();
  }

  private applyWeather(weather: Weather): void {
    const look = WeatherLooks[weather];
    (this.scene.background as THREE.Color).setHex(look.sky);
    this.fog.color.setHex(look.sky);
    this.fog.near = look.fogStart;
    this.fog.far = look.fogEnd;
    this.sun.intensity = look.sun;
    this.hemisphere.intensity = look.hemisphere;
  }

  private buildGround(): void {
    const length = this.run.track.lengthMeters;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(length + 6000, 6000), new THREE.MeshLambertMaterial({ color: Palette.grass }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(length / 2, 0, 0);
    this.scene.add(ground);
  }
}

/** A soft white-blue glow for the arc and the sparks. */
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
