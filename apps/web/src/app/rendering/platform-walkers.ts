import * as THREE from 'three';

/** Walking pace (m/s), how far a step lifts the body and how many steps a second. */
const WalkSpeed = 1.3;
const StepLift = 0.035;
const StepsPerSecond = 1.9;
/** At most this many walk at once (the rest of a big crowd just appears or vanishes). */
const MaxWalkers = 220;

interface Walker {
  position: THREE.Vector3;
  /** Where to go, one after the other; at the last one the walker is gone. */
  waypoints: THREE.Vector3[];
  color: THREE.Color;
  height: number;
  /** Starts after this many seconds (so a crowd does not move as one). */
  delay: number;
  phase: number;
}

/**
 * People walking on the platforms: those getting off step out of a door and walk away to the end
 * of the platform; those getting on walk to the nearest door and in. Each walks its waypoints and
 * is gone at the last one.
 */
export class Walkers {
  readonly group = new THREE.Group();
  private readonly bodies: THREE.InstancedMesh;
  private readonly heads: THREE.InstancedMesh;
  private walkers: Walker[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly at = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();

  constructor(
    bodyGeometry: THREE.BufferGeometry,
    headGeometry: THREE.BufferGeometry,
    bodyMaterial: THREE.Material,
    headMaterial: THREE.Material,
  ) {
    this.bodies = new THREE.InstancedMesh(bodyGeometry, bodyMaterial, MaxWalkers);
    this.heads = new THREE.InstancedMesh(headGeometry, headMaterial, MaxWalkers);
    for (const mesh of [this.bodies, this.heads]) {
      mesh.count = 0;
      mesh.frustumCulled = false; // they move; the bounds would have to follow every frame
    }
    this.bodies.setColorAt(0, new THREE.Color()); // makes the colour buffer
    this.group.add(this.bodies, this.heads);
  }

  get count(): number {
    return this.walkers.length;
  }

  spawn(from: THREE.Vector3, waypoints: THREE.Vector3[], color: THREE.Color, height: number, delay: number): void {
    if (this.walkers.length >= MaxWalkers) return;
    this.walkers.push({ position: from.clone(), waypoints, color: color.clone(), height, delay, phase: Math.random() * Math.PI * 2 });
  }

  clear(): void {
    this.walkers = [];
    this.bodies.count = this.heads.count = 0;
  }

  update(deltaSeconds: number): void {
    const step = WalkSpeed * deltaSeconds;
    this.walkers = this.walkers.filter((w) => {
      if (w.delay > 0) {
        w.delay -= deltaSeconds;
        return true;
      }
      let left = step;
      while (left > 0 && w.waypoints.length > 0) {
        const target = w.waypoints[0];
        const distance = w.position.distanceTo(target);
        if (distance <= left) {
          w.position.copy(target);
          w.waypoints.shift();
          left -= distance;
        } else {
          w.position.lerp(target, left / distance);
          left = 0;
        }
      }
      w.phase += deltaSeconds * StepsPerSecond * Math.PI * 2;
      return w.waypoints.length > 0;
    });
    this.walkers.forEach((w, i) => {
      const target = w.waypoints[0];
      const heading = Math.atan2(target.x - w.position.x, target.z - w.position.z);
      const moving = w.delay <= 0;
      this.at.copy(w.position).setY(w.position.y + (moving ? StepLift * Math.abs(Math.sin(w.phase)) : 0));
      this.matrix.compose(this.at, this.turn.setFromAxisAngle(this.up, heading), this.scale.set(1, w.height, 1));
      this.bodies.setMatrixAt(i, this.matrix);
      this.heads.setMatrixAt(i, this.matrix);
      this.bodies.setColorAt(i, w.color);
    });
    this.bodies.count = this.heads.count = this.walkers.length;
    this.bodies.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true;
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.bodies.dispose();
    this.heads.dispose();
  }
}
