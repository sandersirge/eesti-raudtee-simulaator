import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, viewChild } from '@angular/core';
import { SoundEffects } from '../audio/sound-effects';
import { AlertsPanel } from '../hud/alerts-panel';
import { CabSignal } from '../hud/cab-signal';
import { LeverPanel } from '../hud/lever-panel';
import { LinesideBoxes } from '../hud/lineside-boxes';
import { ScoreSheet } from '../hud/score-sheet';
import { Speedometer } from '../hud/speedometer';
import { StatusPanel } from '../hud/status-panel';
import { TimetableGraph } from '../hud/timetable-graph';
import { SimulationService } from '../simulation/simulation.service';
import { DebugOptions, parseDebugOptions, startDebugRun } from './debug-options';
import { GameLoop } from './game-loop';
import { DriverDesk, HornButtons, pressKey, releaseKey } from './key-bindings';

const TractionLabels = ['OFF', '1', '2', '3', 'MAX'] as const;
const BrakeLabels = ['VABASTUS', 'B1', 'B2', 'B3', 'HÄDA'] as const;

/**
 * The driving screen: the 3D view with the levers, the speed dial and the cab signal over it, the
 * timetable graph on the left and the lineside boxes on the right. Input goes through the key
 * table and the camera; the frame loop runs on its own.
 */
@Component({
  selector: 'app-game',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertsPanel, CabSignal, LeverPanel, LinesideBoxes, ScoreSheet, Speedometer, StatusPanel, TimetableGraph],
  host: {
    '(window:keydown)': 'onKey($event)',
    '(window:keyup)': 'onKeyUp($event)',
    '(window:blur)': 'releaseHeld()',
    '(document:visibilitychange)': 'onVisibility()',
  },
  template: `
    <canvas
      #view
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="dragging = false"
      (pointercancel)="dragging = false"
      (wheel)="onWheel($event)"
      (dblclick)="camera()?.resetCabLook()"
    ></canvas>
    <app-lever-panel
      class="traction"
      title="JÕUVEOKANG"
      [labels]="tractionLabels"
      [notch]="simulation.tractionNotch()"
      (notchChange)="simulation.setTraction($event)"
    />
    <div class="instruments">
      <app-speedometer [speedKmh]="state().speedKmh" [permittedKmh]="protection().permittedSpeedKmh" [warning]="protection().overspeedWarning" />
      <app-cab-signal [aspect]="protection().cabAspect" [permittedKmh]="protection().permittedSpeedKmh" />
    </div>
    <app-lever-panel
      class="brake"
      title="PIDURIKANG"
      [labels]="brakeLabels"
      [notch]="simulation.brakeNotch()"
      (notchChange)="simulation.setBrake($event)"
    />
    <div class="left">
      <app-status-panel [state]="state()" />
      <app-timetable-graph class="graph" [graph]="state().graph" />
    </div>
    <div class="right">
      <app-lineside-boxes [signal]="state().boxes.signal" [sign]="state().boxes.sign" [action]="state().boxes.action" />
      <app-alerts-panel [state]="state()" />
    </div>
    @if (state().score; as score) {
      <app-score-sheet [score]="score" [record]="state().record" />
    }
  `,
  styles: `
    :host { position: fixed; inset: 0; display: block; overflow: hidden; background: #000; }
    canvas { width: 100%; height: 100%; display: block; }
    .traction { position: absolute; left: 20px; bottom: 20px; }
    .brake { position: absolute; right: 20px; bottom: 20px; }
    .instruments {
      position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%);
      display: flex; align-items: flex-end; gap: 12px;
    }
    /* The left column ends above the traction lever: the timetable graph fills what is left. */
    .left {
      position: absolute; top: 16px; left: 16px; bottom: calc(20px + var(--lever-height, 190px) + 12px);
      max-width: calc(100% - 340px); display: flex; flex-direction: column; gap: 10px; align-items: flex-start;
    }
    .graph { flex: 1 1 auto; min-height: 0; }
    /* The right column ends above the brake lever too; the alerts at its bottom give way first. */
    .right {
      position: absolute; top: 16px; right: 16px; bottom: calc(20px + var(--lever-height, 190px) + 12px);
      display: flex; flex-direction: column; align-items: flex-end; gap: 8px; pointer-events: none;
    }
    .right app-alerts-panel { min-height: 0; overflow: hidden; }
    /* Short windows: everything over the view a size smaller. */
    @media (max-height: 680px) {
      .left, .right, .traction, .brake, .instruments { zoom: 0.8; }
    }
  `,
})
export class Game {
  protected readonly simulation = inject(SimulationService);
  protected readonly tractionLabels = TractionLabels;
  protected readonly brakeLabels = BrakeLabels;
  protected readonly state = this.simulation.state;
  protected readonly protection = computed(() => this.state().protection);
  protected readonly horns = new HornButtons(this.simulation);
  protected dragging = false;

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('view');
  private readonly sounds = new SoundEffects();
  private loop?: GameLoop;
  private options?: DebugOptions;
  private lastPointer = { x: 0, y: 0 };
  private readonly desk: DriverDesk = {
    simulation: this.simulation,
    horns: this.horns,
    camera: () => this.camera(),
    newRun: () => this.simulation.newRun({ scenario: this.options?.run.scenario, randomize: this.options?.run.randomize }),
  };

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.options = parseDebugOptions(window.location.search);
      startDebugRun(this.simulation, this.options);
      this.loop = new GameLoop(this.canvas().nativeElement, this.simulation, this.sounds, this.horns);
      if (this.options.cabView) this.loop.renderer.cameraControl.mode = 'cab';
      destroyRef.onDestroy(() => {
        this.loop?.dispose();
        this.sounds.dispose();
      });
    });
  }

  /** The outside (orbit) and cab cameras (debug captures reach it from the console). */
  get renderer() {
    return this.loop?.renderer;
  }

  protected camera() {
    return this.loop?.renderer.cameraControl;
  }

  /** Dragging with the mouse swings the outside camera round the train, or turns the driver's head. */
  protected onPointerDown(event: PointerEvent): void {
    this.sounds.unlock();
    this.dragging = true;
    this.lastPointer = { x: event.clientX, y: event.clientY };
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
  }

  protected onPointerMove(event: PointerEvent): void {
    if (!this.dragging) return;
    this.camera()?.drag(event.clientX - this.lastPointer.x, event.clientY - this.lastPointer.y);
    this.lastPointer = { x: event.clientX, y: event.clientY };
  }

  /** The wheel zooms the outside camera, or changes the field of view in the cab. */
  protected onWheel(event: WheelEvent): void {
    event.preventDefault();
    this.camera()?.zoom(-Math.sign(event.deltaY));
  }

  protected onKey(event: KeyboardEvent): void {
    // The browser's own shortcuts (Ctrl+C, Ctrl+L, Alt+D...) are not the driver's.
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    this.sounds.unlock();
    if (event.repeat) return;
    if (pressKey(event.code, this.desk)) event.preventDefault();
  }

  protected onKeyUp(event: KeyboardEvent): void {
    releaseKey(event.code, this.desk);
  }

  /** The window lost the keyboard: whatever was held down is let go. */
  protected releaseHeld(): void {
    this.horns.set(false, false);
    this.simulation.setSanding(false);
    this.dragging = false;
  }

  protected onVisibility(): void {
    this.sounds.setPaused(document.hidden);
  }
}
