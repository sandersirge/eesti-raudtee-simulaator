import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CabAspect, cabAspectName } from '@raudtee/simulation';

interface CabLamp {
  aspect: CabAspect;
  /** Fill of the lit lamp; the yellow-red lamp is split in half. */
  top: string;
  bottom: string;
}

/** Top to bottom, as on the ALS cab signal (vedurifoor, juhend 13.1). */
const Lamps: readonly CabLamp[] = [
  { aspect: CabAspect.Green, top: '#31da5c', bottom: '#31da5c' },
  { aspect: CabAspect.Yellow, top: '#ffbe19', bottom: '#ffbe19' },
  { aspect: CabAspect.YellowRed, top: '#ffbe19', bottom: '#f42d26' },
  { aspect: CabAspect.Red, top: '#f42d26', bottom: '#f42d26' },
  { aspect: CabAspect.White, top: '#f5f5eb', bottom: '#f5f5eb' },
];

/** The cab signal: one lamp lit for the code received from the track, with the permitted speed. */
@Component({
  selector: 'app-cab-signal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 60 200" role="img" [attr.aria-label]="'Vedurifoor: ' + name()">
      <defs>
        @for (lamp of lamps; track lamp.aspect) {
          <linearGradient [attr.id]="'cab-lamp-' + lamp.aspect" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.5" [attr.stop-color]="lamp.top" />
            <stop offset="0.5" [attr.stop-color]="lamp.bottom" />
          </linearGradient>
        }
      </defs>
      <rect x="2" y="2" width="56" height="196" rx="12" class="housing" />
      @for (lamp of lamps; track lamp.aspect; let i = $index) {
        <circle
          cx="30"
          [attr.cy]="24 + i * 38"
          r="14"
          [attr.fill]="lamp.aspect === aspect() ? 'url(#cab-lamp-' + lamp.aspect + ')' : '#2a2e32'"
          [class.lit]="lamp.aspect === aspect()"
        />
      }
    </svg>
    <div class="permitted">{{ permitted() }}</div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 60px; }
    svg { width: 60px; height: 200px; }
    .housing { fill: #111417; stroke: #59616a; stroke-width: 2; }
    .lit { filter: drop-shadow(0 0 5px rgb(255 255 255 / 60%)); }
    .permitted {
      min-width: 52px; padding: 2px 4px; text-align: center; background: #111417; border: 1px solid #59616a;
      border-radius: 4px; color: #ffbe19; font: 600 16px system-ui, sans-serif;
    }
  `,
})
export class CabSignal {
  readonly aspect = input.required<CabAspect>();
  readonly permittedKmh = input.required<number>();
  protected readonly lamps = Lamps;
  protected readonly name = computed(() => cabAspectName(this.aspect()));
  protected readonly permitted = computed(() => Math.floor(this.permittedKmh()));
}
