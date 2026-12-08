import * as THREE from 'three';
import { Track } from '@raudtee/simulation';
import { LandBuilder } from './land-builder';
import { ChunkMeters, bushes, farmyards, horizon, trees, tufts } from './land-chunk';
import { linear } from './land-common';
import { Farmstead, Ground, farmsteads, groundTint } from './land-placement';

// The land along the line (C++ LandscapeModel and constants/Landscape.hpp): tinted ground, the
// forest (spruces, pines, birches and alders in stands with clearings, each varied in size,
// colour and lean), bushes, grass tufts, farmsteads and the distant treeline. Placement depends
// only on the world position, so the land is the same on every run. Heights are from the
// ground, which is at y = 0 in the web scene.

// --- The landscape -----------------------------------------------------------------------------

/** Chunks nearer than this to the camera get the detailed trees. */
export const FarDetailMeters = 300;
/** Chunks are built until about this much time has gone in a frame. */
export const BuildBudgetMilliseconds = 6;
/** The ground is drawn in stretches this long, each culled on its own. */
const GroundStretchMeters = 500;

export interface Chunk {
  detailed?: THREE.Mesh;
  simple?: THREE.Mesh;
}

/**
 * The land along the whole line: the tinted ground is built at once, the vegetation, farms and
 * treeline chunk by chunk as the camera comes near, in a detailed and a simple version (the
 * change happens in the haze), and kept once built.
 */
export class Landscape {
  readonly group = new THREE.Group();
  private readonly material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  private readonly groundMaterial: THREE.MeshLambertMaterial;
  private readonly farms: Farmstead[];
  private readonly chunks = new Map<number, Chunk>();
  private readonly firstChunk: number;
  private readonly lastChunk: number;

  constructor(
    private readonly track: Track,
    grassColor: number,
  ) {
    this.farms = farmsteads(track);
    this.groundMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, color: grassColor });
    this.group.add(this.buildGround());
    this.firstChunk = Math.floor(-Ground.beyondEndsMeters / 2 / ChunkMeters);
    this.lastChunk = Math.floor((track.lengthMeters + Ground.beyondEndsMeters / 2) / ChunkMeters);
  }

  /** Shows the chunks within `viewMeters` of the camera, building the missing ones nearest first. */
  update(cameraX: number, viewMeters: number): void {
    const wanted: { index: number; detailed: boolean; distance: number }[] = [];
    for (const chunk of this.chunks.values()) {
      if (chunk.detailed) chunk.detailed.visible = false;
      if (chunk.simple) chunk.simple.visible = false;
    }
    const from = Math.max(this.firstChunk, Math.floor((cameraX - viewMeters) / ChunkMeters));
    const to = Math.min(this.lastChunk, Math.floor((cameraX + viewMeters) / ChunkMeters));
    for (let index = from; index <= to; ++index) {
      const distance = Math.max(
        0,
        Math.abs((index + 0.5) * ChunkMeters - cameraX) - ChunkMeters / 2,
      );
      wanted.push({ index, detailed: distance < FarDetailMeters, distance });
    }
    wanted.sort((a, b) => a.distance - b.distance);
    const start = performance.now();
    for (const { index, detailed } of wanted) {
      let chunk = this.chunks.get(index);
      if (!chunk) this.chunks.set(index, (chunk = {}));
      let mesh = detailed ? chunk.detailed : chunk.simple;
      if (!mesh) {
        // Over the budget: show the other version if it is there, else leave the chunk for later.
        if (performance.now() - start > BuildBudgetMilliseconds) {
          const other = detailed ? chunk.simple : chunk.detailed;
          if (other) other.visible = true;
          continue;
        }
        mesh = this.buildChunk(index, !detailed);
        this.group.add(mesh);
        if (detailed) chunk.detailed = mesh;
        else chunk.simple = mesh;
      }
      mesh.visible = true;
    }
  }

  /** Builds every chunk the camera may see from x within `viewMeters` (for tests and checks). */
  buildAround(cameraX: number, viewMeters: number): void {
    for (let i = 0; i < 1000; ++i) {
      const before = this.chunkCount();
      this.update(cameraX, viewMeters);
      if (this.chunkCount() === before) return;
    }
  }

  dispose(): void {
    this.group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    this.material.dispose();
    this.groundMaterial.dispose();
  }

  private chunkCount(): number {
    let count = 0;
    for (const chunk of this.chunks.values())
      count += (chunk.detailed ? 1 : 0) + (chunk.simple ? 1 : 0);
    return count;
  }

  private buildChunk(index: number, simple: boolean): THREE.Mesh {
    const range = { from: index * ChunkMeters, to: (index + 1) * ChunkMeters };
    const g = new LandBuilder();
    trees(g, range, this.track, this.farms, simple);
    bushes(g, range, this.track, this.farms, simple);
    farmyards(g, range, this.track, this.farms, simple);
    horizon(g, range, this.track);
    if (!simple) tufts(g, range, this.track, this.farms);
    return g.build(this.material);
  }

  /**
   * The ground as a grid of cells, each corner tinted: lush and dry meadow patches, a lighter
   * mown verge along the line and yards, a darker, browner floor under the forest.
   */
  private buildGround(): THREE.Group {
    const cell = Ground.cellMeters;
    const fromX = -Ground.beyondEndsMeters;
    const columns = Math.ceil((this.track.lengthMeters + 2 * Ground.beyondEndsMeters) / cell);
    const rows = Math.ceil((2 * Ground.halfWidthMeters) / cell);
    const positions: number[] = [];
    const colors: number[] = [];
    for (let i = 0; i <= columns; ++i) {
      const x = fromX + i * cell;
      const lineZ = this.track.mainLineLateralAt(Math.min(Math.max(x, 0), this.track.lengthMeters));
      for (let j = 0; j <= rows; ++j) {
        const z = -Ground.halfWidthMeters + j * cell;
        const tint = groundTint(this.track, this.farms, x, z - lineZ);
        positions.push(x, 0, z);
        colors.push(linear(tint[0]), linear(tint[1]), linear(tint[2]));
      }
    }
    // One set of corners, drawn in stretches along the line that are each culled on their own.
    const position = new THREE.Float32BufferAttribute(positions, 3);
    const color = new THREE.Float32BufferAttribute(colors, 3);
    const normal = new THREE.Float32BufferAttribute(new Array(positions.length).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3);
    const at = (i: number, j: number) => i * (rows + 1) + j;
    const ground = new THREE.Group();
    const stretch = Math.max(1, Math.round(GroundStretchMeters / cell));
    for (let i0 = 0; i0 < columns; i0 += stretch) {
      const i1 = Math.min(i0 + stretch, columns);
      const indices: number[] = [];
      for (let i = i0; i < i1; ++i)
        for (let j = 0; j < rows; ++j) indices.push(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i + 1, j));
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', position);
      geometry.setAttribute('color', color);
      geometry.setAttribute('normal', normal);
      geometry.setIndex(indices);
      const halfLength = ((i1 - i0) * cell) / 2;
      geometry.boundingSphere = new THREE.Sphere(
        new THREE.Vector3(fromX + i0 * cell + halfLength, 0, 0),
        Math.hypot(halfLength, Ground.halfWidthMeters),
      );
      ground.add(new THREE.Mesh(geometry, this.groundMaterial));
    }
    return ground;
  }
}
