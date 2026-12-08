import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { KeyHelp } from '../game/key-bindings';
import { RunState } from '../simulation/simulation.service';

/** The rows at the top left: where the train is and how it is set up, the keys, and the run. */
@Component({
  selector: 'app-status-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let s = state();
    <div class="row">
      <span>{{ kilometres() }} km</span>
      <span>Marsruut: {{ s.route ?? '-' }}</span>
      <span>Dispetšer: {{ s.automaticDispatcher ? 'automaatne' : 'käsitsi' }}</span>
      <span>Vooluvõttur: {{ s.pantographText }}</span>
      <span>Uksed: {{ s.doors.text }}</span>
    </div>
    <div class="row keys">{{ keyHelp }}</div>
    <div class="row run">
      <span>{{ s.scenario }}</span>
      <span>Ilm: {{ s.weatherName }}</span>
      <span>Seeme: {{ s.seed }}</span>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
    .row {
      display: flex; flex-wrap: wrap; column-gap: 16px;
      padding: 6px 12px; border-radius: 8px; background: rgb(16 21 26 / 85%); color: #c8dcff; font: 13px system-ui, sans-serif;
    }
    .keys { color: #8a96a0; font-size: 12px; }
    .run { color: #a8b4c0; font-size: 12px; font-variant-numeric: tabular-nums; }
  `,
})
export class StatusPanel {
  readonly state = input.required<RunState>();
  protected readonly keyHelp = KeyHelp;
  protected readonly kilometres = computed(() => (this.state().frontMeters / 1000).toFixed(2));
}
