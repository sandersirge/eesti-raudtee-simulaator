import * as THREE from 'three';
import { SignKind } from '@raudtee/simulation';
import { canvas2d, canvasTexture } from './geometry';

// Sign faces drawn on canvases, after the C++ SignTextures (board proportions follow the
// drawings in the signalling rules, juhend joonised 82-105).
const Enamel = '#f4f4ee';
const Lettering = '#141414';
const StationNameBlue = '#163a76';
const WhistleGreen = '#009646';
const NeutralSectionBlue = '#1246a0';
const DarkLampWindow = '#16181a';
/** An unlit lamp of the indicator: dark, a shade lighter than its window. */
const DarkLamp = '#3a3e42';

/** The indicator's row of round lamps in its window, in fractions of the diamond face. */
export const IndicatorLamps = { count: 5, pitch: 0.1, radius: 0.04, centerY: 0.5, windowWidth: 0.56, windowHeight: 0.15 } as const;

/** Centres (fractions of the face, from the left) of the indicator's lamps. */
export const indicatorLampCenters = (): number[] =>
  Array.from({ length: IndicatorLamps.count }, (_, i) => 0.5 + (i - (IndicatorLamps.count - 1) / 2) * IndicatorLamps.pitch);
/** The plain back of a board, in the board's outline. */
export const BoardBack = '#46484a';

const RimWidth = 6;
const FrameWidth = 9;
const CornerRadiusFraction = 0.12;
const TextMargin = 10;
const LineSpacing = 1.1;
const Font = 'system-ui, "Segoe UI", Arial, sans-serif';

type Outline = 'rectangle' | 'roundedFrame' | 'bulb';

interface FaceStyle {
  width: number;
  height: number;
  outline: Outline;
  background: string;
  border: string;
  text: string;
  borderWidth: number;
  /** Glyph height per text line relative to the face height; 0 = no text. */
  lineHeight: number;
  bold: boolean;
}

const roundedFrame = (width: number, height: number, lineHeight: number): FaceStyle => ({
  width,
  height,
  outline: 'roundedFrame',
  background: Enamel,
  border: Lettering,
  text: Lettering,
  borderWidth: FrameWidth,
  lineHeight,
  bold: true,
});

function styleFor(kind: SignKind): FaceStyle | null {
  switch (kind) {
    case SignKind.SpeedLimit:
      return roundedFrame(320, 224, 0.62);
    case SignKind.Whistle:
      return { ...roundedFrame(256, 320, 0), outline: 'bulb', bold: false };
    case SignKind.StationBoundary:
      return roundedFrame(384, 256, 0.33);
    case SignKind.FirstCarStop:
      return roundedFrame(384, 320, 0.2);
    case SignKind.CatenaryEnd:
      return roundedFrame(448, 192, 0.3);
    case SignKind.StationName:
      return {
        width: 1024,
        height: 192,
        outline: 'rectangle',
        background: StationNameBlue,
        border: Enamel,
        text: Enamel,
        borderWidth: 10,
        lineHeight: 0.5,
        bold: false,
      };
    case SignKind.KilometrePost:
      return {
        width: 128,
        height: 192,
        outline: 'rectangle',
        background: Enamel,
        border: Lettering,
        text: Lettering,
        borderWidth: 6,
        lineHeight: 0.6,
        bold: false,
      };
    default:
      return null;
  }
}

function roundedRectPath(c: CanvasRenderingContext2D, w: number, h: number, radius: number, inset: number): void {
  const r = Math.max(1, radius - inset);
  c.beginPath();
  c.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, r);
}

/** The whistle board: a round top tapering into a straight-sided foot (joonis 93). */
function bulbPath(c: CanvasRenderingContext2D, w: number, h: number, inset: number): void {
  const cx = w / 2;
  const radius = w * 0.48 - inset;
  const cy = w * 0.48;
  const footHalf = w * 0.27 - inset * 0.6;
  const start = (-35 * Math.PI) / 180;
  c.beginPath();
  // From the lower right over the top to the lower left (canvas y runs down).
  c.arc(cx, cy, radius, -start, Math.PI + start, true);
  c.lineTo(cx - footHalf, h - inset);
  c.lineTo(cx + footHalf, h - inset);
  c.closePath();
}

function drawText(c: CanvasRenderingContext2D, text: string, style: FaceStyle): void {
  const inset = style.borderWidth + TextMargin + (style.outline === 'roundedFrame' ? RimWidth : 0);
  const area = { x: inset, y: inset, w: style.width - 2 * inset, h: style.height - 2 * inset };
  const lines = text.split('\n');
  let size = style.height * style.lineHeight;
  const font = (px: number) => `${style.bold ? 'bold ' : ''}${px}px ${Font}`;
  c.font = font(size);
  const widest = Math.max(...lines.map((line) => c.measureText(line).width));
  size *= Math.min(1, area.w / widest, area.h / (size * LineSpacing * lines.length));
  c.font = font(size);
  c.fillStyle = style.text;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const pitch = size * LineSpacing;
  let y = area.y + area.h / 2 - (pitch * lines.length) / 2 + pitch / 2;
  for (const line of lines) {
    c.fillText(line, area.x + area.w / 2, y + size * 0.04);
    y += pitch;
  }
}

/**
 * A board face for the sign, or its plain back (the board's outline in the back colour); null
 * for signs that are not boards.
 */
export function boardFace(kind: SignKind, text: string, back = false): THREE.Texture | null {
  const style = styleFor(kind);
  if (!style) return null;
  const { width: w, height: h } = style;
  const [element, c] = canvas2d(w, h);
  const fill = (color: string) => {
    c.fillStyle = color;
    c.fill();
  };
  switch (style.outline) {
    case 'rectangle':
      c.fillStyle = back ? BoardBack : style.border;
      c.fillRect(0, 0, w, h);
      if (!back) {
        c.fillStyle = style.background;
        c.fillRect(style.borderWidth, style.borderWidth, w - 2 * style.borderWidth, h - 2 * style.borderWidth);
      }
      break;
    case 'roundedFrame': {
      // White rim outside the black frame, as on real enamel boards; transparent corners.
      const radius = Math.min(w, h) * CornerRadiusFraction;
      roundedRectPath(c, w, h, radius, 0);
      fill(back ? BoardBack : style.background);
      if (back) break;
      roundedRectPath(c, w, h, radius, RimWidth);
      fill(style.border);
      roundedRectPath(c, w, h, radius, RimWidth + style.borderWidth);
      fill(style.background);
      break;
    }
    case 'bulb': {
      bulbPath(c, w, h, 0);
      fill(back ? BoardBack : style.border);
      if (back) break;
      bulbPath(c, w, h, style.borderWidth);
      fill(style.background);
      // Green foot under a thin black line.
      const bandTop = h * 0.72;
      c.save();
      bulbPath(c, w, h, style.borderWidth);
      c.clip();
      c.fillStyle = style.border;
      c.fillRect(0, bandTop - style.borderWidth / 2, w, h);
      c.fillStyle = WhistleGreen;
      c.fillRect(0, bandTop + style.borderWidth / 2, w, h);
      c.restore();
      break;
    }
  }
  if (!back && style.lineHeight > 0) drawText(c, text, style);
  return canvasTexture(element);
}

/** Width / height of a board face, for its proportions. */
export function boardAspect(kind: SignKind): number {
  const style = styleFor(kind);
  return style ? style.width / style.height : 1;
}

/**
 * Black diamond board with a thin white inner frame and a white symbol (joonised 82-84); the
 * neutral section's "veomootorid välja" board is the same in blue. `back`: the plain back.
 */
export function diamondFace(kind: SignKind, back = false): THREE.Texture {
  const w = 256;
  const [element, c] = canvas2d(w, w);
  const diamond = (inset: number, color: string) => {
    const m = w / 2;
    c.beginPath();
    c.moveTo(m, inset);
    c.lineTo(w - inset, m);
    c.lineTo(m, w - inset);
    c.lineTo(inset, m);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  };
  if (back) {
    diamond(0, BoardBack);
    return canvasTexture(element);
  }
  const ground = kind === SignKind.NeutralSection ? NeutralSectionBlue : Lettering;
  diamond(0, ground);
  diamond(w * 0.06, Enamel);
  diamond(w * (0.06 + 0.035), ground);
  // A rounded bar centred at (cx, cy), in fractions of the face.
  const bar = (cx: number, cy: number, bw: number, bh: number, color: string) => {
    c.beginPath();
    c.roundRect((cx - bw / 2) * w, (cy - bh / 2) * w, bw * w, bh * w, (Math.min(bw, bh) * w) / 2);
    c.fillStyle = color;
    c.fill();
  };
  const block = (cx: number, cy: number, bw: number, bh: number) => {
    c.fillStyle = Enamel;
    c.fillRect((cx - bw / 2) * w, (cy - bh / 2) * w, bw * w, bh * w);
  };
  switch (kind) {
    case SignKind.AirGapWarning: // two short bars, staggered (joonis 83)
      bar(0.575, 0.39, 0.22, 0.095, Enamel);
      bar(0.425, 0.62, 0.22, 0.095, Enamel);
      break;
    case SignKind.PantographUp: // one upright bar (joonis 84)
      bar(0.5, 0.5, 0.1, 0.46, Enamel);
      break;
    case SignKind.NeutralSection: // two blocks side by side over one wide bar
      block(0.4, 0.4, 0.12, 0.14);
      block(0.6, 0.4, 0.12, 0.14);
      block(0.5, 0.6, 0.4, 0.1);
      break;
    default: // the indicator: a row of round lamps in a dark window (joonis 82)
      bar(0.5, IndicatorLamps.centerY, IndicatorLamps.windowWidth, IndicatorLamps.windowHeight, DarkLampWindow);
      for (const cx of indicatorLampCenters()) {
        c.beginPath();
        c.arc(cx * w, IndicatorLamps.centerY * w, IndicatorLamps.radius * w, 0, Math.PI * 2);
        c.fillStyle = DarkLamp;
        c.fill();
      }
      break;
  }
  return canvasTexture(element);
}

/** One black and white band per tile, slanted so that on a post it winds round as a spiral. */
export function spiralTexture(turns: number): THREE.Texture {
  const size = 64;
  const [element, c] = canvas2d(size, size);
  c.fillStyle = '#f0f0ec';
  c.fillRect(0, 0, size, size);
  c.fillStyle = '#121212';
  // A band rising one tile height across the full width; drawn three times for the wrap.
  for (const dy of [-size, 0, size]) {
    c.beginPath();
    c.moveTo(0, dy + size);
    c.lineTo(size, dy);
    c.lineTo(size, dy + size / 2);
    c.lineTo(0, dy + size * 1.5);
    c.closePath();
    c.fill();
  }
  const texture = canvasTexture(element);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, turns);
  return texture;
}

export const DangerWhite = '#f4f4f0';
export const DangerBlack = '#141414';
const SlowDownYellow = '#eec418';
const SlowDownGreen = '#188440';

/**
 * The square board of joonised 46-47 before a temporary speed restriction: yellow towards the
 * trains it warns, green on the back, inside a thin black line and a white edge.
 */
export function slowDownFace(green: boolean): THREE.Texture {
  const w = 128;
  const [element, c] = canvas2d(w, w);
  const square = (inset: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(inset, inset, w - 2 * inset, w - 2 * inset);
  };
  square(0, DangerWhite);
  square(w * 0.04, DangerBlack);
  square(w * (0.04 + 0.035), green ? SlowDownGreen : SlowDownYellow);
  return canvasTexture(element);
}

/**
 * "Ohtliku koha algus" (joonis 50): a black disc with white reflectors round the edge and a white
 * centre crossed by a black bar with three white dots; "lõpp" (joonis 51) on the back has the
 * bar upright.
 */
export function dangerFace(end: boolean): THREE.Texture {
  const w = 256;
  const r = w / 2;
  const [element, c] = canvas2d(w, w);
  const circle = (cx: number, cy: number, radius: number, color: string) => {
    c.beginPath();
    c.arc(cx, cy, radius, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  };
  circle(r, r, r, DangerBlack);
  for (let i = 0; i < 8; ++i) {
    const a = (Math.PI * 2 * i) / 8;
    circle(r + Math.cos(a) * r * 0.78, r + Math.sin(a) * r * 0.78, r * 0.15, DangerWhite);
  }
  circle(r, r, r * 0.58, DangerWhite);
  const long = 2 * r * 0.58;
  const short = r * 0.34;
  c.fillStyle = DangerBlack;
  if (end) c.fillRect(r - short / 2, r - long / 2, short, long);
  else c.fillRect(r - long / 2, r - short / 2, long, short);
  for (const k of [-1, 0, 1]) {
    const along = k * r * 0.36;
    circle(end ? r : r + along, end ? r + along : r, r * 0.12, DangerWhite);
  }
  return canvasTexture(element);
}

/** Plate on the mast of a barrier signal: "T" (joonis 33), or "H" over "T" for its warning signal (joonis 34). */
export function crossingPlateFace(warning: boolean): THREE.Texture {
  const w = 96;
  const h = warning ? 192 : 112;
  const [element, c] = canvas2d(w, h);
  c.beginPath();
  c.roundRect(0, 0, w, h, 10);
  c.fillStyle = Enamel;
  c.fill();
  c.lineWidth = 6;
  c.strokeStyle = Lettering;
  c.beginPath();
  c.roundRect(5, 5, w - 10, h - 10, 8);
  c.stroke();
  c.fillStyle = Lettering;
  c.font = `bold 62px ${Font}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const lines = warning ? ['H', 'T'] : ['T'];
  lines.forEach((line, i) => c.fillText(line, w / 2, (h * (i + 0.5)) / lines.length + 3));
  return canvasTexture(element);
}
