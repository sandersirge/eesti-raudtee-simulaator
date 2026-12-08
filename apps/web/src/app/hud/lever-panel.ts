import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** A lever panel like the C++ overlay: a title and its notches, the current one marked. */
@Component({
  selector: 'app-lever-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="title">{{ title() }}</div>
    <ol>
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
      color: #f0f3f6;
      font: 14px system-ui, sans-serif;
      user-select: none;
    }
    .title { font-size: 17px; letter-spacing: 0.04em; margin-bottom: 10px; }
    ol { list-style: none; margin: 0; padding: 0; }
    button {
      display: flex; align-items: center; justify-content: space-between; width: 100%;
      background: none; border: 0; color: inherit; font: inherit; padding: 4px 0; cursor: pointer;
    }
    .knob { width: 10px; height: 10px; border-radius: 50%; background: #c8ccd0; margin-right: 40px; }
    .active .knob { width: 52px; height: 18px; border-radius: 2px; margin-right: 19px; background: var(--active, #f0f0f0); }
    .active .label { font-weight: 600; }
  `,
})
export class LeverPanel {
  readonly title = input.required<string>();
  readonly labels = input.required<readonly string[]>();
  readonly notch = input.required<number>();
  readonly notchChange = output<number>();
}
