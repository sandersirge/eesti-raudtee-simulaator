import * as THREE from 'three';

/**
 * Many copies of one model along the line, split into instanced meshes per stretch of line: each
 * stretch is culled on its own when out of view (one instanced mesh for the whole network would
 * always be drawn whole), and stretches further than `viewMeters` from the camera are not drawn.
 */
export class ChunkedInstances extends THREE.Group {
  private readonly chunks: { mesh: THREE.InstancedMesh; from: number; to: number }[] = [];

  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    matrices: readonly THREE.Matrix4[],
    private readonly viewMeters: number,
    chunkMeters = 100,
  ) {
    super();
    const byChunk = new Map<number, THREE.Matrix4[]>();
    for (const m of matrices) {
      const key = Math.floor(m.elements[12] / chunkMeters);
      const list = byChunk.get(key) ?? [];
      list.push(m);
      byChunk.set(key, list);
    }
    for (const [key, list] of byChunk) {
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.computeBoundingSphere();
      mesh.matrixAutoUpdate = false;
      this.add(mesh);
      this.chunks.push({ mesh, from: key * chunkMeters, to: (key + 1) * chunkMeters });
    }
  }

  /** Shows the stretches within view of the camera at chainage x. */
  cull(cameraX: number): void {
    for (const { mesh, from, to } of this.chunks) mesh.visible = cameraX > from - this.viewMeters && cameraX < to + this.viewMeters;
  }
}
