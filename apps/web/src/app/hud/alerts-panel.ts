import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RunState } from '../simulation/simulation.service';

/** The alerts under the boxes at the top right: dangers red, warnings amber, notes blue. */
@Component({
  selector: 'app-alerts-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let s = state();
    @let p = s.protection;
    @if (s.collided) {
      <div class="alert danger">KOKKUPÕRGE</div>
    }
    @if (p.spad) {
      <div class="alert danger">PUNASE FOORI MÖÖDASÕIT</div>
    }
    @if (p.emergencyBrake) {
      <div class="alert danger">HÄDAPIDUR · peatu ja vii pidurikang HÄDA asendisse</div>
    } @else if (p.overspeedWarning) {
      <div class="alert warning">KIIRUS ÜLETATUD</div>
    }
    @if (s.wheelSlip) {
      <div class="alert warning">RATTAD LIBISEVAD</div>
    }
    @if (s.sanding) {
      <div class="alert info">LIIVATAMINE · liiva {{ sandPercent() }} %</div>
    } @else if (s.sandLeft < 0.25) {
      <div class="alert warning">LIIVA VÄHE · {{ sandPercent() }} %</div>
    }
    @if (p.vigilanceAlarm) {
      <div class="alert warning">VALVSUS · vajuta tühikut ({{ vigilanceSeconds() }} s)</div>
    }
    @if (p.callOnMode) {
      <div class="alert info">Kutsesignaal: kuni 20 km/h järgmise foorini</div>
    }
    @if (p.reducedSpeed) {
      <div class="alert info">Kõrvalteele: kuni 40 km/h</div>
    }
    @if (s.horn) {
      <div class="alert info">VILE</div>
    }
    @if (s.announcement) {
      <div class="alert announcement">Teadaanne: {{ s.announcement }}</div>
    }
    @if (s.message) {
      <div class="alert message">{{ s.message }}</div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; max-width: 290px; font: 600 14px system-ui, sans-serif; }
    .alert { padding: 6px 12px; border-radius: 8px; color: #fff; white-space: pre-line; }
    .danger { background: #b3221c; }
    .warning { background: #c98a0a; }
    .info { background: rgb(30 60 110 / 90%); }
    .announcement { background: rgb(20 90 70 / 90%); font-weight: 400; }
    .message { background: rgb(16 21 26 / 85%); color: #e8ecef; font-weight: 400; }
  `,
})
export class AlertsPanel {
  readonly state = input.required<RunState>();
  protected readonly vigilanceSeconds = computed(() => Math.ceil(this.state().protection.vigilanceSecondsLeft));
  protected readonly sandPercent = computed(() => Math.round(this.state().sandLeft * 100));
}
