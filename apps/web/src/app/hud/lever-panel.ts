import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Height of one notch row, in pixels (the handle slides by this per notch). */
const RowHeight = 26;

/**
 * A lever panel like the C++ overlay: a title and its notches, the lever handle sliding smoothly
 * to the current one.
 */
@Component({
  selector: 'app-lever-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="title">{{ title() }}</div>
    <ol [style.--notch]="notch()" [style.--row.px]="rowHeight">
      <span class="handle" aria-hidden="true"></span>
      @for (label of labels(); track $index) {
        <li>
          <button type="button" [class.active]="$index === notch()" (click)="notchChange.emit($index)">
            <span class="label">{{ label }}</span>
            <span class="knob" aria-hidden="true"></span>
          </button>
        </li>
      }
    </ol>
  `,
  styles: `
    :host {
      display: block;
      width: 220px;
      padding: 12px 16px;
      background: rgb(24 31 37 / 92%);
      border: 1px solid #a0abb1;
      border-radius: 10px;
      color: #f0f3f6;
      font: 14px system-ui, sans-serif;
      user-select: none;
    }
    .title { font-size: 17px; letter-spacing: 0.04em; margin-bottom: 10px; }
    ol { position: relative; list-style: none; margin: 0; padding: 0; }
    button {
      display: flex; align-items: center; justify-content: space-between; width: 100%; height: var(--row);
      background: none; border: 0; color: inherit; font: inherit; padding: 0; cursor: pointer;
    }
    .knob { width: 10px; height: 10px; border-radius: 50%; background: #c8ccd0; margin-right: 40px; }
    .label { transition: font-weight 0.15s; }
    .active .label { font-weight: 600; }
    /* The handle glides over the notch dots to the current notch. */
    .handle {
      position: absolute; right: 19px; top: calc((var(--row) - 18px) / 2); width: 52px; height: 18px; border-radius: 2px;
      background: var(--active, #f0f0f0); pointer-events: none;
      transform: translateY(calc(var(--notch) * var(--row)));
      transition: transform 0.22s cubic-bezier(0.3, 0.7, 0.4, 1);
    }
  `,
})
export class LeverPanel {
  readonly title = input.required<string>();
  readonly labels = input.required<readonly string[]>();
  readonly notch = input.required<number>();
  readonly notchChange = output<number>();
  protected readonly rowHeight = RowHeight;
}
