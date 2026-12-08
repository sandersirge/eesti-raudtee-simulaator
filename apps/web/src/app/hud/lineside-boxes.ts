import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { SignalAspect, SignKind } from '@raudtee/simulation';
import { boardFace, dangerFace, slowDownFace } from '../rendering/sign-faces';
import { ActionBox, SignalBox, SignBox, SignBoxKind } from './hud-boxes';

// The signal figure, in SVG units (after the C++ drawSignalFigure).
const FigureWidth = 70;
const HeadWidth = 26;
const LampRadius = 8;
const LampPitch = 21;
const HeadPadding = 4;
const HeadGap = 4;
const CallOnRadius = 5;
const MarkingHeight = 16;
const PlateWidth = 26;
const PlateLine = 13;
const MastWidth = 4;
/** An unlit lamp: dark, a shade lighter than the head (as on the cab signal). */
const LampOff = '#2a2e32';
const LampColors = ['#ffbe19', '#31da5c', '#f42d26', '#ffbe19'];
const CallOnColor = '#f5f5eb';

interface Lamp {
  cy: number;
  r: number;
  fill: string;
  lit: boolean;
}
interface Head {
  y: number;
  height: number;
  width: number;
}
interface Figure {
  heads: Head[];
  lamps: Lamp[];
  marking: number | null;
  plateY: number;
  plate: string[];
  height: number;
}

/** A colour between two hex colours. */
function blend(from: string, to: string, t: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  const k = Math.min(Math.max(t, 0), 1);
  return `rgb(${[0, 1, 2].map((i) => Math.round(channel(from, i) + (channel(to, i) - channel(from, i)) * k)).join(' ')})`;
}

function figure(box: SignalBox): Figure {
  const heads: Head[] = [];
  const lamps: Lamp[] = [];
  const groups = box.station
    ? [
        [0, 1],
        [2, 3],
      ]
    : [[0, 1, 2]];
  let y = 4;
  for (const group of groups) {
    const height = (group.length - 1) * LampPitch + 2 * (LampRadius + HeadPadding);
    heads.push({ y, height, width: HeadWidth });
    group.forEach((lamp, i) => {
      const lit = box.lamps[lamp];
      lamps.push({ cy: y + LampRadius + HeadPadding + i * LampPitch, r: LampRadius, fill: blend(LampOff, LampColors[lamp], lit), lit: lit > 0.5 });
    });
    y += height + HeadGap;
  }
  if (box.callOnCapable) {
    const size = 2 * CallOnRadius + 2 * HeadPadding;
    heads.push({ y, height: size, width: size });
    lamps.push({ cy: y + size / 2, r: CallOnRadius, fill: blend(LampOff, CallOnColor, box.callOn), lit: box.callOn > 0.5 });
    y += size + HeadGap;
  }
  let marking: number | null = null;
  if (box.beforeEntry) {
    marking = y + 2;
    y += MarkingHeight + 6;
  }
  const plateY = y;
  y += box.plate.length * PlateLine + 6;
  return { heads, lamps, marking, plateY, plate: box.plate, height: y + 2 };
}

const signImages = new Map<string, string>();

/** The sign as drawn on the 3D boards, as an image. */
function signImage(kind: SignBoxKind, text: string): string {
  const key = `${kind}:${text}`;
  let url = signImages.get(key);
  if (!url) {
    const texture =
      kind === 'speedLimit' ? boardFace(SignKind.SpeedLimit, text) : kind === 'slowDown' ? slowDownFace(false) : dangerFace(kind === 'dangerEnd');
    url = (texture?.image as HTMLCanvasElement | undefined)?.toDataURL() ?? '';
    texture?.dispose();
    signImages.set(key, url);
  }
  return url;
}

const SignNames: Record<SignBoxKind, string> = {
  speedLimit: 'Piirkiirus',
  slowDown: 'Kiiruse vähendamine',
  dangerStart: 'Ohtliku koha algus',
  dangerEnd: 'Ohtliku koha lõpp',
};

/** "450 m", or "1.25 km" from a kilometre on. */
const metres = (value: number) => (value >= 1000 ? `${(value / 1000).toFixed(2)} km` : `${Math.round(value)} m`);

/**
 * The boxes at the top right: the next signal as drawn in the rules with its aspect, distance
 * and the speed it allows; under it the next speed sign or restriction board; under that what
 * the driver must do next (whistle, pantograph, traction) by a black and white warning sign.
 */
@Component({
  selector: 'app-lineside-boxes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let box = signal();
    <section class="box">
      <header>{{ box.title }}</header>
      <div class="body">
        @if (figure(); as f) {
          <svg class="figure" [attr.viewBox]="'0 0 ' + figureWidth + ' ' + f.height" [style.height.px]="f.height">
            <rect [attr.x]="figureWidth / 2 - mastWidth / 2" y="6" [attr.width]="mastWidth" [attr.height]="f.plateY - 6" class="mast" />
            @for (head of f.heads; track $index) {
              <rect [attr.x]="figureWidth / 2 - head.width / 2" [attr.y]="head.y" [attr.width]="head.width" [attr.height]="head.height" [attr.rx]="head.width / 2" class="head" />
            }
            @for (lamp of f.lamps; track $index) {
              <circle [attr.cx]="figureWidth / 2" [attr.cy]="lamp.cy" [attr.r]="lamp.r" [attr.fill]="lamp.fill" [class.lit]="lamp.lit" />
            }
            @if (f.marking !== null) {
              <defs>
                <pattern id="entry-stripes" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
                  <rect width="8" height="8" fill="#f4f4ee" />
                  <rect width="4" height="8" fill="#141414" />
                </pattern>
              </defs>
              <rect [attr.x]="figureWidth / 2 - plateWidth / 2" [attr.y]="f.marking" [attr.width]="plateWidth" [attr.height]="markingHeight" fill="url(#entry-stripes)" class="plate-edge" />
            }
            @if (f.plate.length) {
              <rect [attr.x]="figureWidth / 2 - plateWidth / 2" [attr.y]="f.plateY" [attr.width]="plateWidth" [attr.height]="f.plate.length * plateLine + 4" class="plate" />
              @for (line of f.plate; track $index) {
                <text [attr.x]="figureWidth / 2" [attr.y]="f.plateY + 2 + ($index + 0.5) * plateLine" class="plate-text">{{ line }}</text>
              }
            }
          </svg>
        }
        <div class="facts">
          <div class="aspect" [class]="aspectClass()">{{ box.aspectName }}</div>
          @if (box.distanceMeters !== null) {
            <div class="value">{{ metres(box.distanceMeters) }}</div>
          }
          <div class="speed">{{ box.speed }}</div>
        </div>
      </div>
    </section>
    <div class="slot" [class.out]="!sign()">
      @if (shownSign(); as s) {
        <section class="box">
          <header>{{ signNames[s.kind] }}</header>
          <div class="body row">
            <img class="sign" [src]="signImage(s.kind, s.text)" [alt]="signNames[s.kind]" />
            <div class="facts">
              <div class="speed">{{ s.speed }}</div>
              <div class="value">{{ metres(s.distanceMeters) }}</div>
            </div>
          </div>
        </section>
      }
    </div>
    <div class="slot" [class.out]="!action()">
      @if (shownAction(); as a) {
        <section class="box">
          <div class="body row">
            <svg class="warning" viewBox="0 0 60 54" role="img" aria-label="Hoiatus">
              <path d="M30 3 L57 51 L3 51 Z" fill="#f4f4ee" stroke="#141414" stroke-width="5" stroke-linejoin="round" />
              <rect x="27" y="18" width="6" height="19" rx="2" fill="#141414" />
              <circle cx="30" cy="43.5" r="3.4" fill="#141414" />
            </svg>
            <div class="instruction">{{ a.instruction }}</div>
          </div>
        </section>
      }
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; width: 290px; font: 14px system-ui, sans-serif; color: #f0f3f6; }
    /* The lower boxes come in from the right edge of the window and leave the same way: when
       coming in the slot opens first and the box slides in, when leaving it slides out first and
       the slot then closes. */
    .slot {
      display: grid; grid-template-rows: 1fr; margin-top: 8px;
      transition: grid-template-rows 0.25s ease, margin-top 0.25s ease, transform 0.45s cubic-bezier(0.2, 0.8, 0.3, 1) 0.2s;
    }
    .slot.out {
      grid-template-rows: 0fr; margin-top: 0; transform: translateX(calc(100% + 40px));
      transition: transform 0.4s cubic-bezier(0.5, 0, 0.8, 0.4), grid-template-rows 0.25s ease 0.35s, margin-top 0.25s ease 0.35s;
    }
    .slot > * { min-height: 0; overflow: hidden; }
    .box { background: rgb(24 31 37 / 92%); border: 1px solid #a0abb1; border-radius: 10px; overflow: hidden; }
    header { padding: 5px 10px; background: #2c4674; font-weight: 600; font-size: 15px; }
    .body { display: flex; gap: 12px; padding: 8px 10px; align-items: flex-start; }
    .row { align-items: center; }
    .figure { width: 70px; flex: none; }
    .mast { fill: #8a9096; }
    .head { fill: #111417; stroke: #59616a; stroke-width: 1; }
    .lit { filter: drop-shadow(0 0 3px rgb(255 255 255 / 55%)); }
    .plate { fill: #f4f4ee; stroke: #141414; stroke-width: 1.5; }
    .plate-edge { stroke: #141414; stroke-width: 1; }
    .plate-text { fill: #141414; font: 700 11px system-ui, sans-serif; text-anchor: middle; dominant-baseline: central; }
    .facts { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .aspect { font-weight: 700; font-size: 16px; margin-bottom: 6px; }
    .aspect.red { color: #ff6a5c; }
    .aspect.yellow { color: #ffc93c; }
    .aspect.green { color: #5ee886; }
    .value { font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
    .speed { font-size: 24px; font-weight: 700; color: #ffbe19; font-variant-numeric: tabular-nums; }
    .sign { width: 64px; height: 64px; object-fit: contain; flex: none; }
    .warning { width: 56px; height: 50px; flex: none; }
    .instruction { font-size: 20px; font-weight: 700; }
  `,
})
export class LinesideBoxes {
  readonly signal = input.required<SignalBox>();
  readonly sign = input<SignBox | null>(null);
  readonly action = input<ActionBox | null>(null);

  protected readonly figureWidth = FigureWidth;
  protected readonly mastWidth = MastWidth;
  protected readonly plateWidth = PlateWidth;
  protected readonly plateLine = PlateLine;
  protected readonly markingHeight = MarkingHeight;
  protected readonly signNames = SignNames;
  protected readonly metres = metres;
  protected readonly signImage = signImage;
  /** What the lower boxes show; kept while they slide away. */
  protected readonly shownSign = linkedSignal<SignBox | null, SignBox | null>({
    source: this.sign,
    computation: (now, previous) => now ?? previous?.value ?? null,
  });
  protected readonly shownAction = linkedSignal<ActionBox | null, ActionBox | null>({
    source: this.action,
    computation: (now, previous) => now ?? previous?.value ?? null,
  });
  protected readonly figure = computed(() => (this.signal().aspect === null ? null : figure(this.signal())));
  protected readonly aspectClass = computed(() => {
    const aspect = this.signal().aspect;
    if (aspect === SignalAspect.Red || aspect === null) return 'aspect red';
    if (aspect === SignalAspect.Green) return 'aspect green';
    return 'aspect yellow';
  });
}
