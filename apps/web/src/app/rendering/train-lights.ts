import * as THREE from 'three';
import { Weather } from '@raudtee/simulation';
import { darkness } from './daylight';
import { canvas2d, canvasTexture } from './geometry';
import { Frame, SceneLayer } from './scene-view';
import { RailTopHeight } from './track-mesh';

/** The headlights sit this high over the rail top and light the line ahead. */
const LampHeight = 1.6;
const Beam = {
  dipped: { reach: 140, intensity: 40, angle: 0.32 },
  full: { reach: 420, intensity: 95, angle: 0.2 },
};
/** The visible beam in the air: how long, how wide at its end. */
const ConeLength = 70;
const ConeRadius = 7;
/** How much the air shows the beam: a little on a clear night, much in fog, rain and snow. */
const BeamHaze: Record<Weather, number> = {
  [Weather.Clear]: 0.025,
  [Weather.Hazy]: 0.05,
  [Weather.Overcast]: 0.04,
  [Weather.Fog]: 0.14,
  [Weather.Frost]: 0.035,
  [Weather.Rain]: 0.08,
  [Weather.Snow]: 0.11,
};

/** Bright at the lamp, fading out along the beam (v runs from the cone's base to its tip). */
function beamTexture(): THREE.Texture {
  const [element, c] = canvas2d(4, 128);
  const gradient = c.createLinearGradient(0, 0, 0, 128);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = gradient;
  c.fillRect(0, 0, 4, 128);
  return canvasTexture(element);
}

/**
 * The player's headlights, dipped or on full beam: a spot light on the line ahead that matters
 * as it gets dark, and the beam seen in the hazy, wet or snowy air.
 */
export class TrainLights implements SceneLayer {
  readonly group = new THREE.Group();
  private readonly spot = new THREE.SpotLight(0xfff6e2, 0, 140, 0.3, 0.55, 1);
  private readonly texture = beamTexture();
  private readonly cone: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;

  constructor() {
    // The cone's tip at the lamp, opening along +x.
    const geometry = new THREE.ConeGeometry(ConeRadius, ConeLength, 24, 1, true);
    geometry.translate(0, -ConeLength / 2, 0).rotateZ(Math.PI / 2);
    this.cone = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: 0xfff2d8,
        alphaMap: this.texture,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.group.add(this.spot, this.spot.target, this.cone);
  }

  update({ view, cabView }: Frame): void {
    const train = view.playerTrain;
    const dark = darkness(view.hourOfDay, view.weather);
    const beam = view.highBeam ? Beam.full : Beam.dipped;
    const d = train.direction;
    const x = train.frontPositionMeters;
    const ahead = x + d * 40;
    const track = view.track;
    const path = view.playerPath;
    const lamp = new THREE.Vector3(x + d * 0.3, RailTopHeight + LampHeight, track.lateralAt(path, x));
    this.spot.position.copy(lamp);
    this.spot.target.position.set(ahead, RailTopHeight, track.lateralAt(path, ahead));
    this.spot.intensity = beam.intensity * dark;
    this.spot.distance = beam.reach;
    this.spot.angle = beam.angle;
    this.spot.visible = dark > 0.02;

    const haze = BeamHaze[view.weather] * dark * (view.highBeam ? 1.3 : 1);
    this.cone.visible = haze > 0.002;
    this.cone.material.opacity = haze * (cabView ? 0.6 : 1);
    this.cone.position.copy(lamp);
    this.cone.scale.set(view.highBeam ? 1.6 : 1, 1, 1);
    this.cone.lookAt(this.spot.target.position);
    this.cone.rotateY(-Math.PI / 2); // lookAt points +z at the target; the cone opens along +x
  }

  dispose(): void {
    this.cone.geometry.dispose();
    this.cone.material.dispose();
    this.texture.dispose();
  }
}
