import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RailTopHeight } from './heights';

/**
 * Lineside models are built as in the C++ simulator, with heights from the rail top; their
 * root sits at the rail top and the ground is this far below it.
 */
export const LocalGroundY = -RailTopHeight;

/** A box with its centre at `center`. */
export function box(center: THREE.Vector3Like, size: THREE.Vector3Like): THREE.BufferGeometry {
  return new THREE.BoxGeometry(size.x, size.y, size.z).translate(center.x, center.y, center.z);
}

/** A square bar of `size` from a to b. */
export function beam(a: THREE.Vector3Like, b: THREE.Vector3Like, size: number): THREE.BufferGeometry {
  const from = new THREE.Vector3(a.x, a.y, a.z);
  const along = new THREE.Vector3(b.x, b.y, b.z).sub(from);
  const length = along.length();
  const geometry = new THREE.BoxGeometry(size, size, Math.max(length, 1e-4));
  if (length > 0) geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), along.normalize()));
  const middle = from.add(new THREE.Vector3(b.x, b.y, b.z)).multiplyScalar(0.5);
  return geometry.translate(middle.x, middle.y, middle.z);
}

/** An upright cylinder from y0 to y1 at (x, z). */
export function post(x: number, z: number, y0: number, y1: number, radius: number, segments = 10): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(radius, radius, y1 - y0, segments).translate(x, (y0 + y1) / 2, z);
}

/** A flat face of w x h centred at (x, y, z), turned to look towards -x (or +x). */
export function faceX(x: number, y: number, z: number, w: number, h: number, towardsMinusX = true): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(w, h);
  geometry.rotateY(towardsMinusX ? -Math.PI / 2 : Math.PI / 2);
  return geometry.translate(x, y, z);
}

/**
 * Collects geometry per material and merges it into one mesh each, so a whole kind of model
 * along the line draws in a few calls.
 */
export class MeshBatch {
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(material: THREE.Material, geometry: THREE.BufferGeometry, transform?: THREE.Matrix4): void {
    if (transform) geometry.applyMatrix4(transform);
    const list = this.parts.get(material) ?? [];
    list.push(geometry.index ? geometry.toNonIndexed() : geometry);
    if (geometry.index) geometry.dispose();
    this.parts.set(material, list);
  }

  build(group = new THREE.Group()): THREE.Group {
    for (const [material, geometries] of this.parts) {
      const merged = mergeGeometries(geometries);
      geometries.forEach((g) => g.dispose());
      // Indexed: shared corners (same place, normal and texture position) are shaded once.
      if (merged) group.add(new THREE.Mesh(mergeVertices(merged), material));
    }
    this.parts.clear();
    return group;
  }
}

/** Placement of a lineside object at chainage x: turned round for westbound. */
export function lineside(x: number, z: number, westbound: boolean): THREE.Matrix4 {
  const matrix = new THREE.Matrix4().makeRotationY(westbound ? Math.PI : 0);
  return matrix.setPosition(x, RailTopHeight, z);
}

export const lambert = (color: THREE.ColorRepresentation, options: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, ...options });

/** A canvas of the given size and its 2D context, for sign faces. */
export function canvas2d(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return [element, element.getContext('2d')!];
}

export function canvasTexture(element: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** A soft round spot: `stops` are colours from the middle (0) to the edge (1). */
export function radialTexture(size: number, stops: readonly (readonly [at: number, color: string])[]): THREE.CanvasTexture {
  const [element, c] = canvas2d(size, size);
  const gradient = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  c.fillStyle = gradient;
  c.fillRect(0, 0, size, size);
  return canvasTexture(element);
}

/** The glow round a signal lamp: white fading out to the edge (tinted by the sprite's colour). */
export const lampGlowTexture = () =>
  radialTexture(64, [
    [0, 'rgba(255,255,255,1)'],
    [0.35, 'rgba(255,255,255,0.6)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
