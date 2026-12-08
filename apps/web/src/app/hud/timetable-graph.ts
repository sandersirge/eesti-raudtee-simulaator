import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TimetableGraphState } from './timetable-graph-state';

/**
 * The timetable as a line graph on the left: the line from the origin (top) to the destination
 * (bottom) with its stops placed by distance, each with the scheduled and the actual times, and
 * the train moving down it, and the other train while it is on the line. Above it the clock and
 * how punctual the train is; below it how far the other train is, and the passengers.
 */
@Component({
  selector: 'app-timetable-graph',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let g = graph();
    <section class="panel">
      <header>
        <span class="clock">{{ g.clock }}</span>
        <span class="punctuality" [class.late]="g.late">{{ g.punctuality }}</span>
      </header>
      <div class="graph">
        <div class="rail">
          <div class="track"></div>
          <div class="travelled" [style.height.%]="g.progress * 100"></div>
          @for (stop of g.stops; track stop.name) {
            <div [class]="'stop ' + stop.state" [class.halt]="stop.halt" [style.top.%]="stop.at * 100"></div>
            <div [class]="'row ' + stop.state" [style.top.%]="stop.at * 100">
              <div class="name">{{ stop.name }}</div>
              <div class="times">
                <span class="planned">{{ stop.planned }}</span>
                @if (stop.actual) {
                  <span class="actual" [class.late]="stop.late">{{ stop.actual }}</span>
                }
              </div>
            </div>
          }
          @if (g.traffic?.at != null) {
            @let t = g.traffic!;
            <svg class="traffic" [class.towards]="!t.sameWay" [style.top.%]="t.at! * 100" width="14" height="14" viewBox="0 0 18 18">
              <path d="M1 1 h16 v9 l-8 7 l-8 -7 z" />
            </svg>
          }
          <svg class="train" [style.top.%]="g.progress * 100" width="18" height="18" viewBox="0 0 18 18">
            <path d="M1 1 h16 v9 l-8 7 l-8 -7 z" />
          </svg>
        </div>
      </div>
      @if (g.traffic; as t) {
        <div class="traffic-text"><span class="dot"></span>{{ t.text }}</div>
      }
      <footer>
        <span>Pardal {{ g.onBoard }}</span>
        @if (g.atStop && (g.leaving || g.waiting)) {
          <span class="exchange">↓ {{ g.leaving }} · ↑ {{ g.waiting }}</span>
        }
      </footer>
    </section>
  `,
  styles: `
    /* The panel takes the height it is given (between the rows at the top and the levers) and
       the line stretches with it, within limits. */
    :host { display: flex; flex-direction: column; justify-content: center; min-height: 0; font: 13px system-ui, sans-serif; color: #e8ecef; }
    .panel {
      display: flex; flex-direction: column; width: 250px; max-height: 100%; min-height: 0;
      background: rgb(16 21 26 / 85%); border: 1px solid #5a6670; border-radius: 10px; overflow: hidden;
    }
    header, footer { flex: none; display: flex; justify-content: space-between; align-items: baseline; padding: 6px 12px; font-variant-numeric: tabular-nums; }
    header { background: #2c4674; font-weight: 600; }
    .clock { font-size: 16px; }
    .punctuality { color: #9be7a8; }
    .late { color: #ff9a6a !important; }
    .graph { flex: 1 1 300px; min-height: 120px; max-height: 300px; padding: 22px 12px 22px 18px; display: flex; }
    .rail { position: relative; flex: 1; }
    .track, .travelled { position: absolute; left: 0; width: 4px; margin-left: -2px; top: 0; border-radius: 2px; }
    .track { bottom: 0; background: #56616b; }
    .travelled { background: #ffbe19; }
    .stop {
      position: absolute; left: 0; width: 14px; height: 14px; transform: translate(-50%, -50%); box-sizing: border-box;
      border-radius: 50%; border: 2.5px solid #8a96a0; background: #182027;
    }
    .stop.halt { width: 10px; height: 10px; }
    .stop.passed { background: #ffbe19; border-color: #ffbe19; }
    .stop.current { background: #f0f3f6; border-color: #ffbe19; }
    .stop.missed { background: #b3221c; border-color: #ff6a5c; }
    .train { position: absolute; left: 0; transform: translate(-50%, -60%); fill: #ec6c1a; stroke: #fff; stroke-width: 1.5; overflow: visible; }
    .traffic { position: absolute; left: 0; transform: translate(-50%, -60%); fill: #8fb3d9; stroke: #182027; stroke-width: 1.5; overflow: visible; }
    .traffic.towards { transform: translate(-50%, -40%) rotate(180deg); }
    .traffic-text { flex: none; padding: 4px 12px; font-size: 12px; color: #c8dcff; border-top: 1px solid #33404a; }
    .traffic-text .dot { display: inline-block; width: 8px; height: 8px; margin-right: 6px; border-radius: 2px; background: #8fb3d9; }
    .row { position: absolute; left: 18px; right: 0; transform: translateY(-50%); line-height: 1.25; white-space: nowrap; }
    .row .name { font-weight: 600; font-size: 14px; }
    .row.passed .name, .row.missed .name { color: #8a96a0; }
    .row.missed .name { text-decoration: line-through; }
    .times { display: flex; gap: 8px; font-variant-numeric: tabular-nums; color: #a8b4c0; font-size: 12px; }
    .actual { color: #9be7a8; }
    footer { border-top: 1px solid #33404a; color: #c8dcff; }
    .exchange { color: #ffbe19; font-weight: 600; }
  `,
})
export class TimetableGraph {
  readonly graph = input.required<TimetableGraphState>();
}
