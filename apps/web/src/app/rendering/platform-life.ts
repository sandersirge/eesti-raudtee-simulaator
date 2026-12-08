import * as THREE from 'three';
import { Track } from '@raudtee/simulation';
import { darkness } from './daylight';
import { doorPositions } from './flirt/flirt-car';
import { canvas2d, canvasTexture } from './geometry';
import { Frame, SceneLayer, SceneView } from './scene-view';
import { Walkers } from './platform-walkers';
import { PlatformHeight } from './track-mesh';

/** At most this many people are drawn on one platform. */
const MaxPeople = 70;
/** People wait along the stretch the train will stand at, a little beyond it too. */
const TrainLengthMeters = 54;
const SpreadMeters = 8;
/** The middle of an island platform from track 1, of a side platform from its track; how wide people stand. */
const StationMiddle = 4.5;
const HaltMiddle = 4;
const StationSpread = 1.7;
const HaltSpread = 1.1;
const Coats = [0x2b3440, 0x5a2a2a, 0x2f4a3a, 0x6b6f75, 0x1d1f24, 0x8a6a3a, 0x3a4f7a, 0x7a3050, 0xa8a090];
const Skin = 0xd8b49a;
/** From the track middle: the door threshold, and the first step onto the platform. */
const DoorThreshold = 1.45;
const OffTheTrain = 2.3;
/** Those getting off leave the doors a moment apart. */
const AlightingSpacingSeconds = 0.7;
/** Longest step the walkers take (after a pause). */
const MaxStepSeconds = 0.1;

/** Platform lamps: one every this many metres, on posts this tall. */
const LampPitch = 28;
const LampPostHeight = 4.2;

/** Where the platform of a timetable stop lies: its middle across the track, and how wide people stand. */
function platformPlace(track: Track, fromMeters: number): { side: number; middle: number; spread: number } | null {
  const station = track.stations.find((s) => s.startMeters === fromMeters);
  if (station) return { side: station.side, middle: StationMiddle, spread: StationSpread };
  const halt = track.halts.find((h) => h.startMeters === fromMeters);
  return halt ? { side: halt.side, middle: HaltMiddle, spread: HaltSpread } : null;
}

function glowTexture(): THREE.Texture {
  const size = 64;
  const [element, c] = canvas2d(size, size);
  const gradient = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,240,210,1)');
  gradient.addColorStop(0.3, 'rgba(255,220,160,0.5)');
  gradient.addColorStop(1, 'rgba(255,200,120,0)');
  c.fillStyle = gradient;
  c.fillRect(0, 0, size, size);
  return canvasTexture(element);
}

/**
 * Life on the platforms: the passengers waiting for the player's train (fewer as they board) and
 * the platform lamps, which light up as it gets dark.
 */
export class PlatformLife implements SceneLayer {
  readonly group = new THREE.Group();
  private readonly bodyGeometry = new THREE.CylinderGeometry(0.17, 0.22, 1.25, 8).translate(0, 0.62, 0);
  private readonly headGeometry = new THREE.SphereGeometry(0.12, 10, 8).translate(0, 1.42, 0);
  private readonly bodyMaterial = new THREE.MeshLambertMaterial();
  private readonly headMaterial = new THREE.MeshLambertMaterial({ color: Skin });
  private readonly glow = glowTexture();
  private readonly lampHeads: THREE.MeshBasicMaterial;
  private readonly lampGlows: THREE.Sprite[] = [];
  private readonly lampMaterial: THREE.SpriteMaterial;
  private stops: {
    bodies: THREE.InstancedMesh;
    heads: THREE.InstancedMesh;
    matrices: THREE.Matrix4[];
    colors: THREE.Color[];
    shown: number;
    place: { side: number; middle: number; spread: number } | null;
    from: number;
    to: number;
  }[] = [];
  private readonly people = new THREE.Group();
  private readonly walkers: Walkers;
  private lastAlighted = 0;
  private lastTime: number | null = null;
  private random = Math.random;

  constructor(track: Track) {
    this.lampHeads = new THREE.MeshBasicMaterial({ color: 0x9a9890 });
    this.lampMaterial = new THREE.SpriteMaterial({
      map: this.glow,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.walkers = new Walkers(this.bodyGeometry, this.headGeometry, this.bodyMaterial, this.headMaterial);
    this.group.add(this.people, this.walkers.group, this.buildLamps(track));
  }

  setRun(view: SceneView): void {
    for (const stop of this.stops) {
      stop.bodies.dispose();
      stop.heads.dispose();
    }
    this.people.clear();
    this.walkers.clear();
    this.lastAlighted = view.passengers.alightedTotal;
    this.lastTime = null;
    const track = view.track;
    const d = view.playerTrain.direction;
    let seed = 1;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    this.stops = view.timetable.stops.map((stop, index) => {
      // At the origin they wait where the train stands; elsewhere where it will stop.
      const head = index === 0 ? view.playerTrain.frontPositionMeters : stop.stopBoardMeters;
      const bodies = new THREE.InstancedMesh(this.bodyGeometry, this.bodyMaterial, MaxPeople);
      const heads = new THREE.InstancedMesh(this.headGeometry, this.headMaterial, MaxPeople);
      const place = platformPlace(track, stop.platformFromMeters);
      const matrices: THREE.Matrix4[] = [];
      const colors: THREE.Color[] = [];
      for (let i = 0; i < MaxPeople && place; ++i) {
        const along = head - d * (random() * (TrainLengthMeters + SpreadMeters) - SpreadMeters / 2);
        const x = Math.min(Math.max(along, stop.platformFromMeters + 1), stop.platformToMeters - 1);
        const z = track.mainLineLateralAt(x) + place.side * (place.middle + (random() * 2 - 1) * place.spread);
        const height = 0.9 + random() * 0.2;
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(x, PlatformHeight, z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * Math.PI * 2),
          new THREE.Vector3(1, height, 1),
        );
        matrices.push(m);
        colors.push(new THREE.Color(Coats[Math.floor(random() * Coats.length)]));
        bodies.setColorAt(i, colors[i]);
      }
      bodies.count = heads.count = 0;
      this.people.add(bodies, heads);
      return { bodies, heads, matrices, colors, shown: -1, place, from: stop.platformFromMeters, to: stop.platformToMeters };
    });
    this.random = random;
  }

  update({ view }: Frame): void {
    const now = view.simulationTimeSeconds;
    const step = this.lastTime === null ? 0 : Math.min(Math.max(now - this.lastTime, 0), MaxStepSeconds);
    this.lastTime = now;
    const here = view.passengers.stopIndex;
    this.stops.forEach((stop, i) => {
      const shown = Math.min(view.passengers.waitingAt(i), stop.matrices.length);
      if (shown === stop.shown) return;
      // Those boarding walk from where they stood to the nearest door and in.
      if (i === here && stop.shown > shown) for (let k = shown; k < stop.shown; ++k) this.board(view, stop, k, (k - shown) * 0.25);
      stop.shown = shown;
      // The ones nearest the doors board first: the last placed go first.
      for (let k = 0; k < shown; ++k) {
        stop.bodies.setMatrixAt(k, stop.matrices[k]);
        stop.heads.setMatrixAt(k, stop.matrices[k]);
      }
      stop.bodies.count = stop.heads.count = shown;
      stop.bodies.instanceMatrix.needsUpdate = stop.heads.instanceMatrix.needsUpdate = true;
      if (stop.bodies.instanceColor) stop.bodies.instanceColor.needsUpdate = true;
      stop.bodies.computeBoundingSphere();
      stop.heads.computeBoundingSphere();
    });
    // Those getting off step out of the doors and walk away to the end of the platform.
    const alighted = view.passengers.alightedTotal;
    const stop = this.stops[here];
    if (alighted > this.lastAlighted && stop?.place)
      for (let k = 0; k < alighted - this.lastAlighted; ++k) this.alight(view, stop, k * AlightingSpacingSeconds);
    this.lastAlighted = alighted;
    this.walkers.update(step);

    const dark = darkness(view.hourOfDay, view.weather);
    this.lampHeads.color.setHex(0x9a9890).lerp(new THREE.Color(0xfff0cc), dark);
    this.lampMaterial.opacity = dark;
    for (const glow of this.lampGlows) glow.visible = dark > 0.02;
  }

  /** The door centres of the player's train along the line (chainage). */
  private doors(view: SceneView): number[] {
    const train = view.playerTrain;
    return doorPositions(train.lengthMeters).map((p) => train.frontPositionMeters - train.direction * p);
  }

  private board(view: SceneView, stop: PlatformLife['stops'][number], k: number, delay: number): void {
    const place = stop.place;
    if (!place) return;
    const start = new THREE.Vector3().setFromMatrixPosition(stop.matrices[k]);
    const door = this.doors(view).reduce((best, x) => (Math.abs(x - start.x) < Math.abs(best - start.x) ? x : best));
    const lateral = view.track.mainLineLateralAt(door);
    const height = new THREE.Vector3().setFromMatrixScale(stop.matrices[k]).y;
    this.walkers.spawn(
      start,
      [
        new THREE.Vector3(door, PlatformHeight, lateral + place.side * OffTheTrain),
        new THREE.Vector3(door, PlatformHeight, lateral + place.side * DoorThreshold),
      ],
      stop.colors[k],
      height,
      delay,
    );
  }

  private alight(view: SceneView, stop: PlatformLife['stops'][number], delay: number): void {
    const place = stop.place;
    if (!place) return;
    const random = this.random;
    const doors = this.doors(view);
    const door = doors[Math.floor(random() * doors.length)];
    const lateral = view.track.mainLineLateralAt(door);
    const across = place.middle + (random() * 2 - 1) * place.spread;
    const away = lateral + place.side * across;
    // To the nearer end of the platform, where the paths and stairs are.
    const end = door - stop.from < stop.to - door ? stop.from + 1 : stop.to - 1;
    this.walkers.spawn(
      new THREE.Vector3(door, PlatformHeight, lateral + place.side * DoorThreshold),
      [
        new THREE.Vector3(door, PlatformHeight, lateral + place.side * OffTheTrain),
        new THREE.Vector3(door + Math.sign(end - door) * (1 + random() * 3), PlatformHeight, away),
        new THREE.Vector3(end, PlatformHeight, view.track.mainLineLateralAt(end) + place.side * across),
      ],
      new THREE.Color(Coats[Math.floor(random() * Coats.length)]),
      0.9 + random() * 0.2,
      delay,
    );
  }

  dispose(): void {
    this.walkers.dispose();
    for (const stop of this.stops) {
      stop.bodies.dispose();
      stop.heads.dispose();
    }
    this.bodyGeometry.dispose();
    this.headGeometry.dispose();
    this.bodyMaterial.dispose();
    this.headMaterial.dispose();
    this.lampHeads.dispose();
    this.lampMaterial.dispose();
    this.glow.dispose();
  }

  /** Lamp posts down the middle of each platform, the lamp heads hanging out over the edges. */
  private buildLamps(track: Track): THREE.Group {
    const group = new THREE.Group();
    const post = new THREE.MeshLambertMaterial({ color: 0x5c6066 });
    const places = [
      ...track.stations.map((s) => ({ from: s.startMeters, to: s.endMeters, side: s.side, middle: StationMiddle })),
      ...track.halts.map((h) => ({ from: h.startMeters, to: h.endMeters, side: h.side, middle: HaltMiddle + 1.2 })),
    ];
    for (const place of places)
      for (let x = place.from + LampPitch / 2; x < place.to; x += LampPitch) {
        const z = track.mainLineLateralAt(x) + place.side * place.middle;
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, LampPostHeight, 6), post);
        mast.position.set(x, PlatformHeight + LampPostHeight / 2, z);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.28), this.lampHeads);
        head.position.set(x, PlatformHeight + LampPostHeight, z);
        const glow = new THREE.Sprite(this.lampMaterial);
        glow.position.set(x, PlatformHeight + LampPostHeight - 0.15, z);
        glow.scale.setScalar(2.2);
        this.lampGlows.push(glow);
        group.add(mast, head, glow);
      }
    return group;
  }
}
