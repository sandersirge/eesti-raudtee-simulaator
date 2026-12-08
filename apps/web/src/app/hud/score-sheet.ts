import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DriverRecord, DriverScore, FairScore, GoodScore } from '@raudtee/simulation';

/**
 * The score sheet at the end of a run (after the C++ ControlPanel::drawScoreSheet): the points
 * and grade, the time and distance of the run, and what cost points or was done well.
 */
@Component({
  selector: 'app-score-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sheet" role="dialog" aria-label="Sõit lõppenud">
      <div class="title">Sõit lõppenud</div>
      <div class="head">
        <span class="points" [class]="level()">{{ score().points }}</span>
        <div>
          <div class="grade" [class]="level()">{{ score().grade }}</div>
          <div class="summary">{{ summary() }}</div>
        </div>
      </div>
      <ul>
        @for (line of score().lines; track $index) {
          <li>
            <span>{{ line.text }}</span>
            @if (line.points !== 0) {
              <span class="cost">{{ line.points }}</span>
            }
          </li>
        }
      </ul>
      <div class="footer">N – uus sõit</div>
    </div>
  `,
  styles: `
    :host { position: fixed; inset: 0; display: grid; place-items: center; background: rgb(0 0 0 / 45%); }
    .sheet {
      width: 440px; background: rgb(22 28 34 / 96%); border: 1px solid #5a6a7a; border-radius: 6px;
      color: #e8ecef; font: 14px system-ui, sans-serif; overflow: hidden;
    }
    .title { background: #2c4674; padding: 7px 12px; font-size: 17px; font-weight: 600; }
    .head { display: flex; align-items: center; gap: 18px; padding: 12px 16px; border-bottom: 1px solid #36424e; }
    .points { font-size: 44px; font-weight: 700; min-width: 70px; text-align: center; }
    .grade { font-size: 20px; font-weight: 600; }
    .summary { color: #9aa8b4; margin-top: 4px; }
    .good { color: #4ad46a; }
    .fair { color: #f0c030; }
    .poor { color: #f05a4a; }
    ul { list-style: none; margin: 0; padding: 10px 16px; }
    li { display: flex; justify-content: space-between; padding: 3px 0; }
    .cost { color: #ff8a70; font-weight: 600; }
    .footer { background: rgb(40 48 56); padding: 6px; text-align: center; color: #b8c4ce; }
  `,
})
export class ScoreSheet {
  readonly score = input.required<DriverScore>();
  readonly record = input.required<Readonly<DriverRecord>>();

  protected readonly level = computed(() => {
    const points = this.score().points;
    return points >= GoodScore ? 'good' : points >= FairScore ? 'fair' : 'poor';
  });

  protected readonly summary = computed(() => {
    const record = this.record();
    const minutes = Math.floor(record.seconds / 60);
    const seconds = String(Math.floor(record.seconds) % 60).padStart(2, '0');
    return `${minutes} min ${seconds} s, ${(record.distanceMeters / 1000).toFixed(1)} km`;
  });
}
