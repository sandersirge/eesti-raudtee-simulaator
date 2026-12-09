import * as THREE from 'three';
import { Precipitation, precipitationOf } from '@raudtee/simulation';
import { canvas2d, canvasTexture } from './geometry';
import { Frame, SceneLayer } from './scene-view';

/** The box of falling rain or snow kept round the camera (metres). */
const BoxSize = new THREE.Vector3(90, 40, 90);
const RainDrops = 7000;
const SnowFlakes = 6000;
const RainSpeed = 9;
const RainStreak = 0.45;
const SnowSpeed = 1.1;
const SnowSway = 0.4;
/** Longest step the particles take (after a pause). */
const MaxStepSeconds = 0.1;
/**
 * In the driver's view no rain or snow falls inside the cab: the space round the driver's eye up
 * to the windscreen, between the side walls and from the floor to the roof (and the train behind).
 */
const CabWindscreenAhead = 0.9;
const CabHalfWidth = 1.45;
const CabFloorBelowEye = 2.6;
const CabRoofAboveEye = 1.3;
/** Where hidden particles are put: far below the ground. */
const HiddenY = -1e4;

const wrap = (value: number, center: number, size: number) => center + ((((value - center + size / 2) % size) + size) % size) - size / 2;

function flakeTexture(): THREE.Texture {
  const size = 32;
  const [element, c] = canvas2d(size, size);
  const gradient = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.7)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = gradient;
  c.fillRect(0, 0, size, size);
  return canvasTexture(element);
}

/**
 * Rain (thin falling streaks) or snow (drifting flakes) in a box round the camera. The particles
 * have world positions, so the train runs through them; those leaving the box come back on its
 * other side.
 */
export class PrecipitationLayer implements SceneLayer {
  readonly group = new THREE.Group();
  private readonly drops = new Float32Array(RainDrops * 3);
  private readonly rainPositions = new Float32Array(RainDrops * 6);
  private readonly flakes = new Float32Array(SnowFlakes * 3);
  /** The flakes as drawn: where they are, less those inside the cab. */
  private readonly shownFlakes = new Float32Array(SnowFlakes * 3);
  private readonly rain: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly snow: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly flake = flakeTexture();
  private lastTime: number | null = null;

  constructor() {
    const scatter = (array: Float32Array) => {
      for (let i = 0; i < array.length; i += 3) {
        array[i] = (Math.random() - 0.5) * BoxSize.x;
        array[i + 1] = Math.random() * BoxSize.y;
        array[i + 2] = (Math.random() - 0.5) * BoxSize.z;
      }
    };
    scatter(this.drops);
    scatter(this.flakes);
    const rainGeometry = new THREE.BufferGeometry();
    rainGeometry.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3).setUsage(THREE.DynamicDrawUsage));
    this.rain = new THREE.LineSegments(
      rainGeometry,
      new THREE.LineBasicMaterial({ color: 0xb8c4d0, transparent: true, opacity: 0.45, depthWrite: false }),
    );
    const snowGeometry = new THREE.BufferGeometry();
    snowGeometry.setAttribute('position', new THREE.BufferAttribute(this.shownFlakes, 3).setUsage(THREE.DynamicDrawUsage));
    this.snow = new THREE.Points(
      snowGeometry,
      new THREE.PointsMaterial({ map: this.flake, size: 0.16, transparent: true, depthWrite: false, color: 0xf4f6fa }),
    );
    for (const o of [this.rain, this.snow]) {
      o.frustumCulled = false;
      o.visible = false;
    }
    this.group.add(this.rain, this.snow);
  }

  update({ view, camera, cabView }: Frame): void {
    const kind = precipitationOf(view.weather);
    const now = view.simulationTimeSeconds;
    const step = this.lastTime === null ? 0 : Math.min(Math.max(now - this.lastTime, 0), MaxStepSeconds);
    this.lastTime = now;
    this.rain.visible = kind === Precipitation.Rain;
    this.snow.visible = kind === Precipitation.Snow;
    const eye = camera.position;
    const groundY = Math.max(0, eye.y - BoxSize.y / 2);
    const ahead = view.playerTrain.direction;
    const inCab = (x: number, y: number, z: number) =>
      cabView &&
      (x - eye.x) * ahead < CabWindscreenAhead &&
      Math.abs(z - eye.z) < CabHalfWidth &&
      y > eye.y - CabFloorBelowEye &&
      y < eye.y + CabRoofAboveEye;
    if (this.rain.visible) {
      const p = this.drops;
      const out = this.rainPositions;
      for (let i = 0, j = 0; i < p.length; i += 3, j += 6) {
        p[i + 1] -= RainSpeed * step;
        if (p[i + 1] < 0) p[i + 1] += BoxSize.y;
        const x = wrap(p[i], eye.x, BoxSize.x);
        const z = wrap(p[i + 2], eye.z, BoxSize.z);
        p[i] = x;
        p[i + 2] = z;
        const y = inCab(x, groundY + p[i + 1], z) ? HiddenY : groundY + p[i + 1];
        out[j] = x;
        out[j + 1] = y;
        out[j + 2] = z;
        out[j + 3] = x + 0.05;
        out[j + 4] = y + RainStreak;
        out[j + 5] = z;
      }
      this.rain.geometry.attributes['position'].needsUpdate = true;
    }
    if (this.snow.visible) {
      const p = this.flakes;
      for (let i = 0; i < p.length; i += 3) {
        const phase = i * 0.37 + now * 0.8;
        p[i] = wrap(p[i] + Math.sin(phase) * SnowSway * step, eye.x, BoxSize.x);
        p[i + 2] = wrap(p[i + 2] + Math.cos(phase * 0.7) * SnowSway * step, eye.z, BoxSize.z);
        p[i + 1] -= SnowSpeed * step;
        if (p[i + 1] < groundY) p[i + 1] += BoxSize.y;
        else if (p[i + 1] > groundY + BoxSize.y) p[i + 1] -= BoxSize.y;
        const shown = this.shownFlakes;
        shown[i] = p[i];
        shown[i + 1] = inCab(p[i], p[i + 1], p[i + 2]) ? HiddenY : p[i + 1];
        shown[i + 2] = p[i + 2];
      }
      this.snow.geometry.attributes['position'].needsUpdate = true;
    }
  }

  dispose(): void {
    this.rain.geometry.dispose();
    this.rain.material.dispose();
    this.snow.geometry.dispose();
    this.snow.material.dispose();
    this.flake.dispose();
  }
}
