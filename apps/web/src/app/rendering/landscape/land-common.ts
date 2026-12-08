import * as THREE from 'three';

// Shared by the land's modules: colours and vectors, deterministic random numbers from the world
// position (so the land is the same on every run) and colour helpers.

export type Rgb = [number, number, number];
export type V3 = [number, number, number];

export const TwoPi = Math.PI * 2;
export const HalfPi = Math.PI / 2;

// --- Deterministic random numbers -----------------------------------------------------------

/** A hash of a grid position and a purpose (salt), as unsigned 32-bit arithmetic in C++. */
export function hash(a: number, b: number, salt: number): number {
  let h =
    (Math.imul(a, 0x8da6b343) ^ Math.imul(b, 0xd8163841) ^ Math.imul(salt + 1, 0xcb1ab31f)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 0x5bd1e995) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x27d4eb2d) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h;
}

export const unit = (a: number, b: number, salt: number): number =>
  (hash(a, b, salt) & 0xffffff) / 16777216;

/** Smooth value noise in [0, 1] with features about `size` metres across. */
export function noise(x: number, z: number, size: number, salt: number): number {
  const gx = x / size;
  const gz = z / size;
  const fx = Math.floor(gx);
  const fz = Math.floor(gz);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const tx = smooth(gx - fx);
  const tz = smooth(gz - fz);
  const a = unit(fx, fz, salt);
  const b = unit(fx + 1, fz, salt);
  const c = unit(fx, fz + 1, salt);
  const d = unit(fx + 1, fz + 1, salt);
  const top = a + (b - a) * tx;
  return top + (c + (d - c) * tx - top) * tz;
}

/** A stream of random numbers for one tree. */
export class TreeRandom {
  private salt = 100;
  constructor(
    private readonly i: number,
    private readonly j: number,
  ) {}
  next(): number {
    return unit(this.i, this.j, this.salt++);
  }
  range(low: number, high: number): number {
    return low + (high - low) * this.next();
  }
}

export const smoothstep = (t: number) => {
  const c = Math.min(Math.max(t, 0), 1);
  return c * c * (3 - 2 * c);
};

export const scale = (c: Rgb, k: number): Rgb => [
  Math.min(255, c[0] * k),
  Math.min(255, c[1] * k),
  Math.min(255, c[2] * k),
];
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => {
  const k = Math.min(Math.max(t, 0), 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};
export const normalize = (v: V3): V3 => {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
};

/** sRGB 0-255 to linear, for vertex colours. */
export const Linear = Array.from(
  { length: 256 },
  (_, i) => new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r,
);
export const linear = (channel: number) => Linear[Math.min(255, Math.max(0, Math.round(channel)))];
