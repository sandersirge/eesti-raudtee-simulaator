import * as THREE from 'three';
import { LeafPatch, Track, TurnoutDimensions } from '@raudtee/simulation';
import { Frame, SceneLayer, SceneView } from './scene-view';
import { RailTopHeight } from './track-mesh';

/** Fallen leaves per square metre of track bed, and how wide they lie (either side of the middle). */
const LeavesPerSquareMeter = 45;
const BedHalfWidth = 2.9;
/** The ballast top (height above the ground) and its shoulder, where it slopes to the ground. */
const BallastTopY = RailTopHeight - 0.235;
const BallastShoulder = 1.85;
const BallastToe = 2.95;
/** Birch yellow, maple orange and red, oak and alder brown, faded. */
const LeafColors = [0xd9a521, 0xe0b43a, 0xc8641e, 0xa33a1c, 0x7a4a22, 0x8a6a2a, 0x5e3d1e];
/** The black film the wheels press out of the leaves on the rail heads, and its width. */
const FilmColor = 0x2a2018;
const FilmWidth = 0.07;
/** A patch's leaves thin out over this much at each end. */
const EdgeMeters = 12;

/** A leaf lying flat: a rhombus about 9 cm long, facing up. */
function leafGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0.045, 0, 0, 0, 0, 0.03, -0.045, 0, 0, 0, 0, -0.03], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  return g;
}

/**
 * Autumn leaves on the stretches the run has them: leaves scattered over the sleepers and the
 * ballast, and the dark, greasy film the wheels have pressed onto the rail heads, the sign a
 * driver looks for. Rebuilt for every run, as the stretches come from its seed.
 */
export class RailLeaves implements SceneLayer {
  readonly group = new THREE.Group();
  private readonly leaf = leafGeometry();
  private readonly leafMaterial = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  private readonly filmMaterial = new THREE.MeshLambertMaterial({ color: FilmColor });
  private built: THREE.Object3D[] = [];
  private patches: readonly LeafPatch[] = [];

  constructor(private readonly track: Track) {}

  setRun(view: SceneView): void {
    this.clear();
    this.build(view.leafPatches);
  }

  /** The patches can be set after the run starts (debug aid). */
  update({ view }: Frame): void {
    if (view.leafPatches !== this.patches) {
      this.clear();
      this.build(view.leafPatches);
    }
  }

  dispose(): void {
    this.clear();
    this.leaf.dispose();
    this.leafMaterial.dispose();
    this.filmMaterial.dispose();
  }

  private clear(): void {
    for (const o of this.built) {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      else if (o instanceof THREE.Mesh) o.geometry.dispose();
    }
    this.group.clear();
    this.built = [];
  }

  private build(patches: readonly LeafPatch[]): void {
    this.patches = patches;
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const color = new THREE.Color();
    for (const patch of patches) {
      const length = patch.toX - patch.fromX;
      const count = Math.round(length * 2 * BedHalfWidth * LeavesPerSquareMeter);
      const leaves = new THREE.InstancedMesh(this.leaf, this.leafMaterial, count);
      let placed = 0;
      for (let i = 0; i < count; ++i) {
        const x = patch.fromX + random() * length;
        // Fewer towards the ends of the patch, and towards the edges of the bed.
        const edge = Math.min(x - patch.fromX, patch.toX - x) / EdgeMeters;
        const across = (random() * 2 - 1) * BedHalfWidth;
        if (random() > Math.min(1, edge) * (1 - 0.5 * (Math.abs(across) / BedHalfWidth) ** 2)) continue;
        const side = Math.abs(across);
        const y =
          side <= BallastShoulder
            ? BallastTopY
            : BallastTopY - (BallastTopY - 0.02) * Math.min(1, (side - BallastShoulder) / (BallastToe - BallastShoulder));
        euler.set((random() - 0.5) * 0.5, random() * Math.PI * 2, (random() - 0.5) * 0.5);
        const size = 0.7 + random() * 0.7;
        m.compose(
          new THREE.Vector3(x, y + 0.012, this.track.mainLineLateralAt(x) + across),
          q.setFromEuler(euler),
          new THREE.Vector3(size, 1, size),
        );
        leaves.setMatrixAt(placed, m);
        leaves.setColorAt(placed, color.setHex(LeafColors[Math.floor(random() * LeafColors.length)]).multiplyScalar(0.8 + random() * 0.3));
        ++placed;
      }
      leaves.count = placed;
      leaves.computeBoundingSphere();
      this.add(leaves);
      for (const rail of [-1, 1]) this.add(this.film(patch, rail * TurnoutDimensions.RailCenterOffsetMeters));
    }
  }

  /** The leaf film on one rail head: a dark strip, thinning out in flecks at the ends. */
  private film(patch: LeafPatch, offset: number): THREE.Mesh {
    const positions: number[] = [];
    const normals: number[] = [];
    const y = RailTopHeight + 0.003;
    const step = 2;
    for (let x = patch.fromX; x < patch.toX; x += step) {
      const x2 = Math.min(x + step, patch.toX);
      const z1 = this.track.mainLineLateralAt(x) + offset;
      const z2 = this.track.mainLineLateralAt(x2) + offset;
      const w = FilmWidth / 2;
      positions.push(x, y, z1 - w, x, y, z1 + w, x2, y, z2 + w, x, y, z1 - w, x2, y, z2 + w, x2, y, z2 - w);
      for (let k = 0; k < 6; ++k) normals.push(0, 1, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return new THREE.Mesh(g, this.filmMaterial);
  }

  private add(o: THREE.Object3D): void {
    this.built.push(o);
    this.group.add(o);
  }
}
