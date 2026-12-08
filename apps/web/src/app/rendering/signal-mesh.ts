import * as THREE from 'three';
import { layout, LinesideDisplay, SignalLamp, SignalType, Track, TrackSignal, Westbound } from '@raudtee/simulation';
import { LocalGroundY, MeshBatch } from './geometry';
import { RailTopHeight } from './track-mesh';

// Dimensions in metres, from the C++ SignalModel (render::signal).
const HeadFaceOffset = 0.32; // front plane of the heads before the mast
const MastAboveHeads = 0.25;
const PlateBottomY = 3.4;
const SiteHeightStep = 0.12;
const MastBottomRadius = 0.15;
const MastTopRadius = 0.11;
/** Number plates further away than this are too small to read and are not drawn. */
const PlateViewMeters = 400;
const PlateGap = 0.1;
const PlateFaceOffset = 0.2;
const PlateFaceWidth = 0.4;
const PlateFaceHeight = 0.5;
const TallPlateExtraHeight = 0.3;
const MarkingFaceWidth = 0.28;
const MarkingFaceHeight = 0.66;
const LampSpacing = 0.46;
const HeadPadding = 0.12;
const HeadWidth = 0.66;
const HeadDepth = 0.2;
const BracketOffset = 0.12;
const BracketSize = 0.12;
const StationHeadGap = 0.14;
const StationBracketHeight = 0.4;
const BlockBracketHeight = 0.5;
const CallOnGap = 0.4;
const CallOnHeadSize = 0.4;
const CallOnHeadDepth = 0.16;
const LensRadius = 0.13;
const HoodRadius = 0.175;
const HoodDepth = 0.36;
const LensLift = 0.008;
const GlowStartMeters = 50;
const GlowFullMeters = 150;
const GlowRadiusPerMeter = 0.003;
const HoodStartDegrees = -25; // open at the bottom
const HoodEndDegrees = 205;

const Colors = {
  mast: 0xe1e0da,
  head: 0x18191a,
  bracket: 0x282a2c,
  hood: 0x2e3033,
  rim: 0x222426,
  plate: 0xf2f2ee,
  lettering: 0x141414,
};

interface LampColors {
  lit: THREE.Color;
  /** The hot centre of the lit lens, nearly white. */
  core: THREE.Color;
  unlit: THREE.Color;
}
const rgb = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
/** A dark lens shows no colour: dark grey, a shade lighter than the head (as on the cab signal). */
const Unlit = rgb(46, 49, 53);
const lampColors = (r: number, g: number, b: number): LampColors => {
  const lit = rgb(r, g, b);
  return { lit, core: lit.clone().lerp(new THREE.Color(1, 1, 1), 0.55), unlit: Unlit };
};
const Red = lampColors(255, 44, 30);
const Yellow = lampColors(255, 198, 36);
const Green = lampColors(56, 245, 110);
const White = lampColors(255, 255, 246);
/** The hot centre of a lit lens, of the lens radius. */
const CoreFraction = 0.55;

/** Top to bottom; block signals use the first three. */
const Lamps: readonly [SignalLamp, LampColors][] = [
  [SignalLamp.UpperYellow, Yellow],
  [SignalLamp.Green, Green],
  [SignalLamp.Red, Red],
  [SignalLamp.LowerYellow, Yellow],
];

/** "A1" -> "A\n1": the letter over the route number (C++ signalPlateText). */
export function signalPlateText(name: string): string {
  for (let i = 1; i < name.length; ++i)
    if (/[0-9]/.test(name[i]) && !/[0-9]/.test(name[i - 1])) return `${name.slice(0, i)}\n${name.slice(i)}`;
  return name;
}

interface LampMesh {
  signal: number;
  /** null: the call-on lamp. */
  lamp: SignalLamp | null;
  colors: LampColors;
  /** Where the lens and its bright core sit (both drawn instanced, for all lamps at once). */
  lens: THREE.Object3D;
  core: THREE.Object3D;
  glow: THREE.Sprite;
  world: THREE.Vector3;
  /** Unit vector the lamp shines along. */
  facing: THREE.Vector3;
}

/**
 * Soviet-style (as used in Estonia) colour-light signals: concrete mast, black round-topped heads
 * with hooded lenses facing approaching trains, a number plate and, on call-on capable signals, a
 * small head with the white lamp underneath (joonis 12). Block signals have one head (yellow,
 * green, red; joonis 13), station signals two (yellow and green above, red and yellow below).
 * The block signal before an entry signal carries a striped marking (juhend 9.3). Each frame the
 * lamps take their brightness from the lineside display, and far away they get a glow.
 */
export class SignalMeshes {
  readonly group = new THREE.Group();
  private readonly lamps: LampMesh[] = [];
  private readonly shared = {
    mast: new THREE.MeshLambertMaterial({ color: Colors.mast }),
    head: new THREE.MeshLambertMaterial({ color: Colors.head }),
    bracket: new THREE.MeshLambertMaterial({ color: Colors.bracket }),
    hood: new THREE.MeshLambertMaterial({ color: Colors.hood, side: THREE.DoubleSide }),
    rim: new THREE.MeshBasicMaterial({ color: Colors.rim }),
    stripes: new THREE.MeshLambertMaterial({ map: stripedTexture() }),
  };
  private readonly glowTexture = glowTexture();
  /** All lenses and all their cores, each lamp its own instance with its own colour. */
  private lenses!: THREE.InstancedMesh;
  private cores!: THREE.InstancedMesh;
  /** The number plates (each its own texture), drawn only near enough to read. */
  private readonly plates: { mesh: THREE.Mesh; world: THREE.Vector3 }[] = [];
  private readonly color = new THREE.Color();

  constructor(private readonly track: Track) {
    track.signals.forEach((signal, i) => this.group.add(this.buildSignal(signal, i)));
    this.group.updateMatrixWorld(true);
    for (const lamp of this.lamps) {
      lamp.lens.getWorldPosition(lamp.world);
      lamp.facing.set(-1, 0, 0).applyQuaternion(lamp.lens.parent!.getWorldQuaternion(new THREE.Quaternion()));
    }
    for (const plate of this.plates) plate.mesh.getWorldPosition(plate.world);
    this.mergeFixedParts();
    this.instanceLenses();
  }

  /** The masts, heads, brackets, hoods and rims of all signals: one mesh per material. */
  private mergeFixedParts(): void {
    const shared = new Set<THREE.Material>(Object.values(this.shared));
    const batch = new MeshBatch();
    const merged: THREE.Mesh[] = [];
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh && shared.has(object.material)) merged.push(object);
    });
    for (const mesh of merged) {
      batch.add(mesh.material as THREE.Material, mesh.geometry.clone(), mesh.matrixWorld);
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    batch.build(this.group);
  }

  private instanceLenses(): void {
    const instanced = (geometry: THREE.BufferGeometry, places: THREE.Object3D[]) => {
      const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ fog: false }), places.length);
      places.forEach((place, i) => {
        mesh.setMatrixAt(i, place.matrixWorld);
        mesh.setColorAt(i, this.color.setRGB(0, 0, 0));
        place.removeFromParent();
      });
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      return mesh;
    };
    this.lenses = instanced(new THREE.CircleGeometry(LensRadius, 24), this.lamps.map((l) => l.lens));
    this.cores = instanced(new THREE.CircleGeometry(LensRadius * CoreFraction, 20), this.lamps.map((l) => l.core));
  }

  /** Lamp brightness from the lineside display; glow by the distance from the eye. */
  update(lineside: LinesideDisplay, eye: THREE.Vector3): void {
    const toEye = new THREE.Vector3();
    this.lamps.forEach((lamp, i) => {
      const intensity =
        lamp.lamp === null ? lineside.callOnIntensity(lamp.signal) : lineside.lampIntensity(lamp.signal, lamp.lamp);
      this.lenses.setColorAt(i, this.color.copy(lamp.colors.unlit).lerp(lamp.colors.lit, intensity));
      this.cores.setColorAt(i, this.color.copy(lamp.colors.unlit).lerp(lamp.colors.core, intensity));
      toEye.subVectors(eye, lamp.world);
      const distance = toEye.length();
      const inFront = toEye.dot(lamp.facing) > 0;
      const glow = Math.min(Math.max((distance - GlowStartMeters) / (GlowFullMeters - GlowStartMeters), 0), 1);
      const strength = inFront ? intensity * glow : 0;
      lamp.glow.visible = strength > 0.01;
      if (lamp.glow.visible) {
        lamp.glow.material.opacity = strength;
        lamp.glow.scale.setScalar(2 * Math.max(LensRadius, distance * GlowRadiusPerMeter));
      }
    });
    this.lenses.instanceColor!.needsUpdate = true;
    this.cores.instanceColor!.needsUpdate = true;
    for (const plate of this.plates) plate.mesh.visible = plate.world.distanceToSquared(eye) < PlateViewMeters * PlateViewMeters;
  }

  dispose(): void {
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
        object.geometry.dispose();
        const material = object.material as THREE.Material & { map?: THREE.Texture | null };
        material.map?.dispose();
        material.dispose();
      }
    });
    this.glowTexture.dispose();
  }

  private buildSignal(signal: TrackSignal, index: number): THREE.Group {
    const x = signal.positionMeters;
    const root = new THREE.Group();
    // Heights from the rail top, as in the C++ model.
    root.position.set(
      x,
      RailTopHeight,
      this.track.segments[signal.segment].lateralAt(x) + signal.direction * layout.LinesideOffsetMeters,
    );
    // Built facing eastbound trains (-x); westbound signals are the same model turned round.
    if (signal.direction === Westbound) root.rotation.y = Math.PI;
    const face = -HeadFaceOffset;

    // The mast carries, from the bottom: the number plate, the striped marking, the call-on
    // head and the main heads. The plate height varies a little from site to site.
    const plateText = signalPlateText(signal.name);
    const tallPlate = plateText !== signal.name;
    const plateHeight = PlateFaceHeight + (tallPlate ? TallPlateExtraHeight : 0);
    const site = ((index * 37 + 11) % 7) - 3;
    const plateBottom = PlateBottomY + site * SiteHeightStep;
    let below = PlateGap + plateHeight + 0.02;
    if (signal.beforeEntry) below += PlateGap + MarkingFaceHeight;
    if (signal.callOnCapable) below += CallOnGap + CallOnHeadSize * 0.5;
    const headsBottom = plateBottom + below;
    const station = signal.type !== SignalType.Block;
    const stationHeadHeight = 2 * LampSpacing + HeadPadding;
    const blockHeadHeight = 3 * LampSpacing + HeadPadding;
    const headsTop = station ? headsBottom + 2 * stationHeadHeight + StationHeadGap : headsBottom + blockHeadHeight;
    const mastTop = headsTop + MastAboveHeads;

    const mastHeight = mastTop - LocalGroundY;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(MastTopRadius, MastBottomRadius, mastHeight, 12), this.shared.mast);
    mast.position.y = LocalGroundY + mastHeight / 2;
    root.add(mast);

    // Number plate on the mast's front.
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(PlateFaceWidth, plateHeight),
      new THREE.MeshLambertMaterial({ map: plateTexture(plateText, tallPlate) }),
    );
    plate.rotation.y = -Math.PI / 2;
    plate.position.set(-PlateFaceOffset, plateBottom + plateHeight / 2, 0);
    root.add(plate);
    this.plates.push({ mesh: plate, world: new THREE.Vector3() });
    let y = plateBottom + plateHeight + PlateGap;
    if (signal.beforeEntry) {
      const marking = new THREE.Mesh(new THREE.PlaneGeometry(MarkingFaceWidth, MarkingFaceHeight), this.shared.stripes);
      marking.rotation.y = -Math.PI / 2;
      marking.position.set(-PlateFaceOffset, y + MarkingFaceHeight / 2, 0);
      root.add(marking);
      y += MarkingFaceHeight + PlateGap;
    }

    const lampYs: number[] = [];
    let lowestHeadBottom: number;
    if (station) {
      const lowerY = headsBottom + stationHeadHeight / 2;
      const upperY = lowerY + stationHeadHeight + StationHeadGap;
      for (const headY of [upperY, lowerY]) {
        root.add(this.bracket(headY, StationBracketHeight));
        root.add(this.head(face, headY, HeadWidth, stationHeadHeight, HeadDepth));
      }
      lampYs.push(upperY + LampSpacing / 2, upperY - LampSpacing / 2, lowerY + LampSpacing / 2, lowerY - LampSpacing / 2);
      lowestHeadBottom = lowerY - stationHeadHeight / 2;
    } else {
      const headY = headsBottom + blockHeadHeight / 2;
      root.add(this.bracket(headY, BlockBracketHeight));
      root.add(this.head(face, headY, HeadWidth, blockHeadHeight, HeadDepth));
      lampYs.push(headY + LampSpacing, headY, headY - LampSpacing);
      lowestHeadBottom = headY - blockHeadHeight / 2;
    }
    lampYs.forEach((lampY, i) => this.addLamp(root, index, Lamps[i][0], Lamps[i][1], face, lampY));

    if (signal.callOnCapable) {
      const callOnY = lowestHeadBottom - CallOnGap;
      root.add(this.bracket(callOnY, 0.2));
      root.add(this.head(face, callOnY, CallOnHeadSize, CallOnHeadSize, CallOnHeadDepth));
      this.addLamp(root, index, null, White, face, callOnY);
    }
    return root;
  }

  private bracket(y: number, height: number): THREE.Mesh {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(BracketSize, height, BracketSize), this.shared.bracket);
    bracket.position.set(-BracketOffset, y, 0);
    return bracket;
  }

  /** A round-topped (stadium) head from x = face to face + depth. */
  private head(face: number, y: number, width: number, height: number, depth: number): THREE.Mesh {
    const r = width / 2;
    const straight = Math.max(height - width, 0) / 2;
    const shape = new THREE.Shape();
    shape.absarc(0, straight, r, 0, Math.PI, false);
    shape.absarc(0, -straight, r, Math.PI, 2 * Math.PI, false);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 });
    geometry.rotateY(-Math.PI / 2); // shape x -> -z (symmetric), extrusion along -x
    const head = new THREE.Mesh(geometry, this.shared.head);
    head.position.set(face + depth, y, 0);
    return head;
  }

  private addLamp(root: THREE.Group, signal: number, lamp: SignalLamp | null, colors: LampColors, face: number, y: number): void {
    // Hood: a partial tube open at the bottom, sticking out before the lens.
    const start = (HoodStartDegrees * Math.PI) / 180;
    const length = ((HoodEndDegrees - HoodStartDegrees) * Math.PI) / 180;
    const hoodGeometry = new THREE.CylinderGeometry(HoodRadius, HoodRadius, HoodDepth, 18, 1, true, start, length);
    hoodGeometry.rotateZ(Math.PI / 2);
    const hood = new THREE.Mesh(hoodGeometry, this.shared.hood);
    hood.position.set(face - HoodDepth / 2, y, 0);

    const rim = new THREE.Mesh(new THREE.RingGeometry(LensRadius, HoodRadius, 24), this.shared.rim);
    rim.rotation.y = -Math.PI / 2;
    rim.position.set(face - LensLift / 2, y, 0);

    // A lit lens gives its own light: unshaded and not dimmed by the haze.
    const lens = new THREE.Object3D();
    lens.rotation.y = -Math.PI / 2;
    lens.position.set(face - LensLift, y, 0);
    // The bright centre where the bulb shines through the lens.
    const core = new THREE.Object3D();
    core.rotation.y = -Math.PI / 2;
    core.position.set(face - LensLift * 1.5, y, 0);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: colors.lit,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    );
    glow.position.set(face - LensLift * 2, y, 0);
    glow.visible = false;
    root.add(hood, rim, lens, core, glow);
    this.lamps.push({ signal, lamp, colors, lens, core, glow, world: new THREE.Vector3(), facing: new THREE.Vector3() });
  }
}

/** Soft round glow: white in the middle fading out to the edge (tinted by the sprite colour). */
function glowTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** White enamel plate with a black frame and the signal's name (letter over number if two lines). */
function plateTexture(text: string, tall: boolean): THREE.Texture {
  const width = 80;
  const height = tall ? 160 : 100;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#f2f2ee';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = '#141414';
  context.lineWidth = 5;
  context.strokeRect(4, 4, width - 8, height - 8);
  context.fillStyle = '#141414';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const lines = text.split('\n');
  const size = lines.some((line) => line.length > 1) ? 40 : 56;
  context.font = `bold ${size}px system-ui, sans-serif`;
  lines.forEach((line, i) => context.fillText(line, width / 2, (height * (i + 0.5)) / lines.length + 2));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Black and white diagonal stripes of the marking on the block signal before an entry signal. */
function stripedTexture(): THREE.Texture {
  const width = 56;
  const height = 132;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#f0f0ec';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#121212';
  const stripe = 22;
  for (let k = -width; k < height + width; k += 2 * stripe) {
    context.beginPath();
    context.moveTo(0, k);
    context.lineTo(width, k - width * 0.6);
    context.lineTo(width, k - width * 0.6 + stripe);
    context.lineTo(0, k + stripe);
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
