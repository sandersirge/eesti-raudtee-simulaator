import * as THREE from 'three';
import { canvas2d, canvasTexture } from './geometry';
import { Frame, SceneLayer } from './scene-view';
import { RailTopHeight } from './track-mesh';
import { pantographHead } from './train-mesh';

/** How long an arc at the pantograph lights up the scene. */
const ArcFlashSeconds = 0.35;
/** How long a small spark at the pantograph head glows (C++ SparkSeconds). */
const SparkSeconds = 0.14;

/** A soft white-blue glow for the arc and the sparks. */
function glowTexture(): THREE.Texture {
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

/** At the player's pantograph head: an arc is a big bluish white flash that lights the scene, a spark a small one. */
export class PantographGlow implements SceneLayer {
  readonly group = new THREE.Group();
  private readonly texture = glowTexture();
  private readonly arc = this.sprite(2.5);
  private readonly spark = this.sprite(0.7);
  private readonly light = new THREE.PointLight(0xc8d8ff, 0, 60, 1.5);

  constructor() {
    this.group.add(this.arc, this.spark, this.light);
  }

  update({ view }: Frame): void {
    const train = view.playerTrain;
    const panto = pantographHead(train);
    const headX = train.rearPositionMeters + train.direction * panto.alongFromRear;
    const head = new THREE.Vector3(headX, RailTopHeight + panto.y, view.track.lateralAt(view.playerPath, headX));
    const arcAge = view.secondsSinceArc;
    const flash = arcAge < ArcFlashSeconds ? 1 - arcAge / ArcFlashSeconds : 0;
    this.arc.visible = flash > 0;
    this.light.intensity = flash * 400;
    if (flash > 0) {
      const flicker = 0.6 + 0.4 * Math.abs(Math.sin(view.simulationTimeSeconds * 90));
      this.arc.position.copy(head);
      this.arc.material.opacity = flash * flicker;
      this.light.position.copy(head);
    }
    const sparkAge = view.secondsSinceSpark;
    this.spark.visible = sparkAge >= 0 && sparkAge < SparkSeconds;
    if (this.spark.visible) {
      // Each spark at its own place along the contact strip.
      const along = Math.sin(view.sparkCount * 12.9898) * 0.7;
      this.spark.position.set(head.x, head.y, head.z + along);
      this.spark.material.opacity = 1 - sparkAge / SparkSeconds;
    }
  }

  dispose(): void {
    this.texture.dispose();
    this.arc.material.dispose();
    this.spark.material.dispose();
  }

  private sprite(scale: number): THREE.Sprite {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }),
    );
    s.scale.setScalar(scale);
    s.visible = false;
    return s;
  }
}
