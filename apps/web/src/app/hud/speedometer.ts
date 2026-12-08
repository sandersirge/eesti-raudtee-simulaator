import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const MaxKmh = 160;
const StartDegrees = -135;
const SweepDegrees = 270;

const dialDegrees = (kmh: number) => StartDegrees + (Math.min(Math.max(kmh, 0), MaxKmh) / MaxKmh) * SweepDegrees;

/**
 * Round speed dial (0-160 km/h) with the digital speed in the middle and the speed the train
 * protection permits as a mark on the rim (red while it warns of overspeed).
 */
@Component({
  selector: 'app-speedometer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="-110 -110 220 220" role="img" [attr.aria-label]="rounded() + ' km/h'">
      <circle r="96" class="face" />
      @for (tick of ticks; track tick.kmh) {
        <line [attr.x1]="tick.x1" [attr.y1]="tick.y1" [attr.x2]="tick.x2" [attr.y2]="tick.y2" class="tick" />
        <text [attr.x]="tick.tx" [attr.y]="tick.ty" class="number">{{ tick.kmh }}</text>
      }
      <polygon points="0,-96 -6,-108 6,-108" class="permitted" [class.warning]="warning()"
        [attr.transform]="'rotate(' + permittedAngle() + ')'" />
      <line x1="0" y1="0" x2="0" y2="-70" class="needle" [attr.transform]="'rotate(' + angle() + ')'" />
      <circle r="6" class="hub" />
      <text y="34" class="digits">{{ rounded() }}</text>
      <text y="52" class="unit">km/h</text>
    </svg>
  `,
  styles: `
    :host { display: block; width: 200px; height: 200px; }
    .face { fill: #1a2026; stroke: #b0b8be; stroke-width: 2; }
    .tick { stroke: #e8ecef; stroke-width: 2; }
    .number { fill: #e8ecef; font: 12px system-ui, sans-serif; text-anchor: middle; dominant-baseline: middle; }
    .permitted { fill: #ffbe19; }
    .permitted.warning { fill: #f42d26; }
    .needle { stroke: #ec6c1a; stroke-width: 4; stroke-linecap: round; }
    .hub { fill: #f0f0f0; }
    .digits { fill: #fff; font: 600 24px system-ui, sans-serif; text-anchor: middle; }
    .unit { fill: #b0b8be; font: 11px system-ui, sans-serif; text-anchor: middle; }
  `,
})
export class Speedometer {
  readonly speedKmh = input.required<number>();
  readonly permittedKmh = input.required<number>();
  readonly warning = input(false);
  protected readonly rounded = computed(() => Math.round(this.speedKmh()));
  protected readonly angle = computed(() => dialDegrees(this.speedKmh()));
  protected readonly permittedAngle = computed(() => dialDegrees(this.permittedKmh()));
  protected readonly ticks = Array.from({ length: 9 }, (_, i) => {
    const kmh = i * 20;
    const radians = ((StartDegrees + (kmh / MaxKmh) * SweepDegrees) * Math.PI) / 180;
    const at = (r: number) => ({ x: r * Math.sin(radians), y: -r * Math.cos(radians) });
    const outer = at(90);
    const inner = at(80);
    const label = at(66);
    return { kmh, x1: inner.x, y1: inner.y, x2: outer.x, y2: outer.y, tx: label.x, ty: label.y };
  });
}
