import * as THREE from 'three';
import { Rgb, V3, linear, scale } from './land-common';

// --- The builder ------------------------------------------------------------------------------

/** Where the next model goes: its place, its lean (a shear growing with height) and its yaw. */
export interface Placement {
  x: number;
  y: number;
  z: number;
  leanX: number;
  leanZ: number;
  cosYaw: number;
  sinYaw: number;
}

/**
 * Collects the triangles of a chunk, each model moved to its place as it is written (as the C++
 * does with glVertex instead of matrix changes), with a normal and colour per vertex.
 */
export class LandBuilder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly colors: number[] = [];
  place: Placement = { x: 0, y: 0, z: 0, leanX: 0, leanZ: 0, cosYaw: 1, sinYaw: 0 };
  private r = 0;
  private g = 0;
  private b = 0;
  private nx = 0;
  private ny = 1;
  private nz = 0;

  setPlace(x: number, z: number, leanX = 0, leanZ = 0, yaw = 0): void {
    this.place = { x, y: 0, z, leanX, leanZ, cosYaw: Math.cos(yaw), sinYaw: Math.sin(yaw) };
  }

  setColor(c: Rgb): void {
    this.r = linear(c[0]);
    this.g = linear(c[1]);
    this.b = linear(c[2]);
  }

  /** The normal for the next vertices, in the model's own frame. */
  setNormal(n: V3): void {
    const p = this.place;
    this.nx = n[0] * p.cosYaw - n[2] * p.sinYaw;
    this.ny = n[1];
    this.nz = n[0] * p.sinYaw + n[2] * p.cosYaw;
  }

  put(local: V3): void {
    const p = this.place;
    const x = local[0] * p.cosYaw - local[2] * p.sinYaw;
    const z = local[0] * p.sinYaw + local[2] * p.cosYaw;
    const y = local[1];
    this.positions.push(p.x + x + y * p.leanX, p.y + y, p.z + z + y * p.leanZ);
    this.normals.push(this.nx, this.ny, this.nz);
    this.colors.push(this.r, this.g, this.b);
  }

  /** A vertex with its own normal and colour. */
  shaded(p: V3, normal: V3, color: Rgb, extra = 1): void {
    this.setNormal(normal);
    this.setColor(extra === 1 ? color : scale(color, extra));
    this.put(p);
  }

  /** One flat face of four corners: two triangles. */
  face(a: V3, b: V3, c: V3, d: V3, normal: V3, color: Rgb): void {
    this.setNormal(normal);
    this.setColor(color);
    for (const p of [a, b, c, a, c, d]) this.put(p);
  }

  box(c: V3, size: V3, color: Rgb): void {
    const [x0, x1] = [c[0] - size[0] / 2, c[0] + size[0] / 2];
    const [y0, y1] = [c[1] - size[1] / 2, c[1] + size[1] / 2];
    const [z0, z1] = [c[2] - size[2] / 2, c[2] + size[2] / 2];
    this.face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], color);
    this.face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], color);
    this.face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], color);
    this.face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], color);
    this.face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], color);
  }

  get empty(): boolean {
    return this.positions.length === 0;
  }

  /**
   * The mesh, indexed: a vertex shared by several triangles (same place, normal and colour) is
   * stored once, so the GPU shades it once rather than once per triangle (about a quarter as many).
   */
  build(material: THREE.Material): THREE.Mesh {
    faceOutwards(this.positions, this.normals, this.colors);
    const { positions, normals, colors, index } = shareVertices(this.positions, this.normals, this.colors);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    return new THREE.Mesh(geometry, material);
  }
}

/**
 * Winds every triangle to face the way its normals point (in place). The land is drawn from both
 * sides, and a triangle seen from its back is lit as if its normals pointed the other way.
 */
export function faceOutwards(positions: number[], normals: number[], colors: number[]): void {
  for (let t = 0; t < positions.length; t += 9) {
    const edge = (corner: number, k: number) => positions[t + corner * 3 + k] - positions[t + k];
    const normal = (k: number) => normals[t + k] + normals[t + 3 + k] + normals[t + 6 + k];
    const facing =
      (edge(1, 1) * edge(2, 2) - edge(1, 2) * edge(2, 1)) * normal(0) +
      (edge(1, 2) * edge(2, 0) - edge(1, 0) * edge(2, 2)) * normal(1) +
      (edge(1, 0) * edge(2, 1) - edge(1, 1) * edge(2, 0)) * normal(2);
    if (facing >= 0) continue;
    for (const list of [positions, normals, colors])
      for (let k = t + 3; k < t + 6; ++k) [list[k], list[k + 3]] = [list[k + 3], list[k]];
  }
}

/** Merges vertices whose position, normal and colour are bit for bit the same, with a hash table. */
export function shareVertices(
  positionList: readonly number[],
  normalList: readonly number[],
  colorList: readonly number[],
): { positions: Float32Array; normals: Float32Array; colors: Float32Array; index: Uint16Array | Uint32Array } {
  const count = positionList.length / 3;
  const source = [new Float32Array(positionList), new Float32Array(normalList), new Float32Array(colorList)];
  const bits = source.map((a) => new Uint32Array(a.buffer));
  const out = source.map(() => new Float32Array(count * 3));
  const outBits = out.map((a) => new Uint32Array(a.buffer));
  let size = 1;
  while (size < count * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const index = new Uint32Array(count);
  let unique = 0;
  for (let v = 0; v < count; ++v) {
    const o = v * 3;
    let hash = 2166136261;
    for (const b of bits) for (let k = 0; k < 3; ++k) hash = Math.imul(hash ^ b[o + k], 16777619);
    let slot = (hash >>> 0) & (size - 1);
    for (;;) {
      const found = table[slot];
      if (found < 0) {
        const u = unique * 3;
        for (let a = 0; a < 3; ++a) for (let k = 0; k < 3; ++k) outBits[a][u + k] = bits[a][o + k];
        table[slot] = unique;
        index[v] = unique++;
        break;
      }
      const u = found * 3;
      let same = true;
      for (let a = 0; a < 3 && same; ++a) for (let k = 0; k < 3; ++k) if (outBits[a][u + k] !== bits[a][o + k]) same = false;
      if (same) {
        index[v] = found;
        break;
      }
      slot = (slot + 1) & (size - 1);
    }
  }
  return {
    positions: out[0].slice(0, unique * 3),
    normals: out[1].slice(0, unique * 3),
    colors: out[2].slice(0, unique * 3),
    index: unique <= 65535 ? Uint16Array.from(index) : index,
  };
}
