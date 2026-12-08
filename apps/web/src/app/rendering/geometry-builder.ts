import * as THREE from 'three';

export type Vec3 = readonly [number, number, number];

/** sRGB colour as the C++ palette gives it (0-255 per channel). */
export type Rgb = readonly [number, number, number];

const linear = (rgb: Rgb): THREE.Color => new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);

/**
 * Collects coloured triangles - the way the C++ renderer draws with glColor and glVertex - into
 * one geometry with a colour per vertex: one lit mesh for the surfaces and one unlit mesh for
 * what glows (lit lamps, the destination display). Faces are drawn from both sides, so the
 * winding of the quads does not matter.
 */
export class GeometryBuilder {
  private readonly lit = { positions: [] as number[], colors: [] as number[] };
  private readonly glow = { positions: [] as number[], colors: [] as number[] };

  triangle(a: Vec3, b: Vec3, c: Vec3, rgb: Rgb, glows = false): void {
    const target = glows ? this.glow : this.lit;
    const color = linear(rgb);
    for (const p of [a, b, c]) {
      target.positions.push(p[0], p[1], p[2]);
      target.colors.push(color.r, color.g, color.b);
    }
  }

  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, rgb: Rgb, glows = false): void {
    this.triangle(a, b, c, rgb, glows);
    this.triangle(a, c, d, rgb, glows);
  }

  /** A strip of quads between two rows of points. */
  strip(lower: readonly Vec3[], upper: readonly Vec3[], rgb: Rgb, glows = false): void {
    for (let i = 0; i + 1 < lower.length; ++i) this.quad(lower[i], lower[i + 1], upper[i + 1], upper[i], rgb, glows);
  }

  /** A fan round a centre point. */
  fan(center: Vec3, rim: readonly Vec3[], rgb: Rgb, glows = false): void {
    for (let i = 0; i + 1 < rim.length; ++i) this.triangle(center, rim[i], rim[i + 1], rgb, glows);
  }

  box(center: Vec3, size: Vec3, rgb: Rgb, glows = false): void {
    const [cx, cy, cz] = center;
    const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2];
    const p = (sx: number, sy: number, sz: number): Vec3 => [cx + sx * hx, cy + sy * hy, cz + sz * hz];
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), rgb, glows);
    this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), rgb, glows);
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), rgb, glows);
    this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), rgb, glows);
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), rgb, glows);
    this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), rgb, glows);
  }

  /** A box from a to b with a square cross-section. */
  beam(a: Vec3, b: Vec3, thickness: number, rgb: Rgb): void {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const axis = to.clone().sub(from);
    const length = axis.length();
    if (length < 1e-6) return;
    axis.divideScalar(length);
    const helper = Math.abs(axis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(axis, helper).normalize().multiplyScalar(thickness / 2);
    const v = new THREE.Vector3().crossVectors(axis, u).normalize().multiplyScalar(thickness / 2);
    const corner = (base: THREE.Vector3, su: number, sv: number): Vec3 => {
      const p = base.clone().addScaledVector(u, su).addScaledVector(v, sv);
      return [p.x, p.y, p.z];
    };
    const ring = (base: THREE.Vector3) => [corner(base, -1, -1), corner(base, 1, -1), corner(base, 1, 1), corner(base, -1, 1)];
    const r0 = ring(from);
    const r1 = ring(to);
    for (let i = 0; i < 4; ++i) this.quad(r0[i], r0[(i + 1) % 4], r1[(i + 1) % 4], r1[i], rgb);
    this.quad(r0[0], r0[1], r0[2], r0[3], rgb);
    this.quad(r1[0], r1[1], r1[2], r1[3], rgb);
  }

  /** A flat disc facing along x. */
  discX(x: number, y: number, z: number, radius: number, rgb: Rgb, glows = false, segments = 20): void {
    const rim: Vec3[] = [];
    for (let i = 0; i <= segments; ++i) {
      const a = (Math.PI * 2 * i) / segments;
      rim.push([x, y + Math.sin(a) * radius, z + Math.cos(a) * radius]);
    }
    this.fan([x, y, z], rim, rgb, glows);
  }

  /** A cylinder along z (a wheel), with its ends closed. */
  cylinderZ(center: Vec3, radius: number, halfLength: number, rgb: Rgb, segments = 16): void {
    const [cx, cy, cz] = center;
    const ring = (z: number) =>
      Array.from({ length: segments + 1 }, (_, i): Vec3 => {
        const a = (Math.PI * 2 * i) / segments;
        return [cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, z];
      });
    const near = ring(cz - halfLength);
    const far = ring(cz + halfLength);
    this.strip(near, far, rgb);
    this.fan([cx, cy, cz - halfLength], near, rgb);
    this.fan([cx, cy, cz + halfLength], far, rgb);
  }

  /** A cylinder along x. */
  cylinderX(center: Vec3, radius: number, halfLength: number, rgb: Rgb, segments = 12): void {
    const [cx, cy, cz] = center;
    const ring = (x: number) =>
      Array.from({ length: segments + 1 }, (_, i): Vec3 => {
        const a = (Math.PI * 2 * i) / segments;
        return [x, cy + Math.sin(a) * radius, cz + Math.cos(a) * radius];
      });
    this.strip(ring(cx - halfLength), ring(cx + halfLength), rgb);
  }

  /** A cone along x from a round base at baseX to its point at tipX. */
  coneX(baseX: number, tipX: number, y: number, z: number, radius: number, rgb: Rgb, segments = 14): void {
    const rim = Array.from({ length: segments + 1 }, (_, i): Vec3 => {
      const a = (Math.PI * 2 * i) / segments;
      return [baseX, y + Math.sin(a) * radius, z + Math.cos(a) * radius];
    });
    this.fan([tipX, y, z], rim, rgb);
    this.fan([baseX, y, z], rim, rgb);
  }

  /** A short tube along x, open at both ends (a bellows fold, a rim). */
  ringX(x0: number, x1: number, y: number, z: number, radius: number, rgb: Rgb, segments = 16): void {
    const ring = (x: number) =>
      Array.from({ length: segments + 1 }, (_, i): Vec3 => {
        const a = (Math.PI * 2 * i) / segments;
        return [x, y + Math.sin(a) * radius, z + Math.cos(a) * radius];
      });
    this.strip(ring(x0), ring(x1), rgb);
  }

  /** A ball (a lever knob). */
  sphere(center: Vec3, radius: number, rgb: Rgb, slices = 12, stacks = 8): void {
    const [cx, cy, cz] = center;
    const point = (i: number, j: number): Vec3 => {
      const theta = (Math.PI * j) / stacks;
      const phi = (Math.PI * 2 * i) / slices;
      return [cx + Math.sin(theta) * Math.cos(phi) * radius, cy + Math.cos(theta) * radius, cz + Math.sin(theta) * Math.sin(phi) * radius];
    };
    for (let j = 0; j < stacks; ++j)
      for (let i = 0; i < slices; ++i) this.quad(point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1), rgb);
  }

  /** The collected geometry as meshes (the lit surfaces and, if any, the glowing ones). */
  build(litMaterial: THREE.Material, glowMaterial: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    const make = (data: { positions: number[]; colors: number[] }, material: THREE.Material) => {
      if (data.positions.length === 0) return;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.colors, 3));
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      group.add(new THREE.Mesh(geometry, material));
    };
    make(this.lit, litMaterial);
    make(this.glow, glowMaterial);
    return group;
  }
}
