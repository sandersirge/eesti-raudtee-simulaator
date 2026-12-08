import * as THREE from 'three';

// Procedural surface textures of the track, ported from the C++ ProceduralTextures: crushed
// granite ballast, concrete for the sleepers and rusty rail steel. All tile seamlessly.

type Rgb = readonly [number, number, number];

function hash(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2246822519 | 0)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) & 0xffff) / 65535;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Value noise that wraps every `period` lattice cells. */
function tiledNoise(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const at = (ix: number, iy: number) => hash(((ix % period) + period) % period, ((iy % period) + period) % period, seed);
  const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
  const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
  return a + (b - a) * fy;
}

/** Fractal noise in [0, 1] over u, v in [0, 1). */
function fractal(u: number, v: number, cells: number, octaves: number, seed: number): number {
  let sum = 0;
  let amplitude = 0.5;
  let total = 0;
  for (let octave = 0; octave < octaves; ++octave) {
    sum += amplitude * tiledNoise(u * cells, v * cells, cells, seed + octave);
    total += amplitude;
    amplitude *= 0.5;
    cells *= 2;
  }
  return sum / total;
}

/** A small seeded generator (mulberry32) for the stones and pores. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function texture(size: number, paint: (pixels: Uint8ClampedArray) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(size, size);
  paint(image.data);
  context.putImageData(image, 0, 0);
  const result = new THREE.CanvasTexture(canvas);
  result.colorSpace = THREE.SRGBColorSpace;
  result.wrapS = result.wrapT = THREE.RepeatWrapping;
  result.anisotropy = 8;
  return result;
}

const put = (pixels: Uint8ClampedArray, i: number, [r, g, b]: Rgb, f = 1) => {
  pixels[i] = r * f;
  pixels[i + 1] = g * f;
  pixels[i + 2] = b * f;
  pixels[i + 3] = 255;
};

/** Crushed granite: a dark base covered by many small angular stones in grey and brown tones. */
export function ballastTexture(): THREE.CanvasTexture {
  const Size = 512;
  const Base: Rgb = [58, 56, 54];
  const Tones: Rgb[] = [
    [128, 126, 122],
    [112, 106, 100],
    [142, 138, 130],
    [98, 92, 88],
    [120, 110, 96],
  ];
  return texture(Size, (pixels) => {
    for (let i = 0; i < pixels.length; i += 4) put(pixels, i, Base);
    const next = random(7);
    for (let stone = 0; stone < 5200; ++stone) {
      const cx = next() * Size;
      const cy = next() * Size;
      const rx = 3 + next() * 6;
      const ry = rx * (0.6 + next() * 0.6);
      const angle = next() * Math.PI;
      const tone = Tones[stone % Tones.length];
      const brightness = 0.75 + next() * 0.4;
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const extent = Math.ceil(Math.max(rx, ry));
      for (let dy = -extent; dy <= extent; ++dy)
        for (let dx = -extent; dx <= extent; ++dx) {
          const lx = (dx * ca + dy * sa) / rx;
          const ly = (-dx * sa + dy * ca) / ry;
          const d = Math.abs(lx) + Math.abs(ly) * 0.8 + (lx * lx + ly * ly) * 0.35; // angular
          if (d > 1) continue;
          // Light from the top left gives each stone some relief.
          const light = 1.08 - 0.28 * (lx + ly) * 0.5 - d * 0.18;
          const px = (((Math.floor(cx) + dx) % Size) + Size) % Size;
          const py = (((Math.floor(cy) + dy) % Size) + Size) % Size;
          put(pixels, (py * Size + px) * 4, tone, brightness * light);
        }
    }
  });
}

/** Warm grey concrete with stains, grain and small air pores. */
export function concreteTexture(): THREE.CanvasTexture {
  const Size = 256;
  const next = random(3);
  return texture(Size, (pixels) => {
    for (let y = 0; y < Size; ++y)
      for (let x = 0; x < Size; ++x) {
        const u = x / Size;
        const v = y / Size;
        let value = 150 + (fractal(u, v, 4, 4, 5) - 0.5) * 46 + (fractal(u, v, 64, 2, 9) - 0.5) * 30;
        if (next() < 0.012) value -= 45;
        put(pixels, (y * Size + x) * 4, [value, value - 2, value - 7]);
      }
  });
}

/** Rusty rail steel, streaked along the rail (u runs along it). */
export function railSteelTexture(): THREE.CanvasTexture {
  const Size = 128;
  const Steel: Rgb = [86, 74, 64];
  const Rust: Rgb = [128, 78, 46];
  return texture(Size, (pixels) => {
    for (let y = 0; y < Size; ++y)
      for (let x = 0; x < Size; ++x) {
        const u = x / Size;
        const v = y / Size;
        const rust = fractal(u, v, 8, 4, 41);
        const streak = fractal(u * 0.25, v, 16, 2, 43);
        const f = 0.8 + streak * 0.35;
        put(pixels, (y * Size + x) * 4, [0, 1, 2].map((c) => (Steel[c] + (Rust[c] - Steel[c]) * rust) * f) as unknown as Rgb);
      }
  });
}
