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

  build(material: THREE.Material): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeBoundingSphere();
    return new THREE.Mesh(geometry, material);
  }
}
