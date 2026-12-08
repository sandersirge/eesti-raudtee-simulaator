import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { SimulationOptions, Weather } from '@raudtee/simulation';
import { SoundEffects } from '../audio/sound-effects';
import { SceneRenderer } from '../rendering/scene-renderer';
import { CabSignal } from '../hud/cab-signal';
import { LeverPanel } from '../hud/lever-panel';
import { LinesideBoxes } from '../hud/lineside-boxes';
import { ScoreSheet } from '../hud/score-sheet';
import { Speedometer } from '../hud/speedometer';
import { SimulationService } from '../simulation/simulation.service';

const TractionLabels = ['OFF', '1', '2', '3', 'MAX'] as const;
const BrakeLabels = ['VABASTUS', 'B1', 'B2', 'B3', 'HÄDA'] as const;

/** The driving screen: the 3D view with the levers, the speed dial and the cab signal over it. */
@Component({
  selector: 'app-game',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CabSignal, LeverPanel, LinesideBoxes, ScoreSheet, Speedometer],
  host: {
    '(window:keydown)': 'onKey($event)',
    '(window:keyup)': 'onKeyUp($event)',
    '(window:blur)': 'releaseHorns()',
  },
  template: `
    <canvas
      #view
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="dragging = false"
      (pointercancel)="dragging = false"
      (wheel)="onWheel($event)"
      (dblclick)="renderer?.cameraControl?.resetCabLook()"
    ></canvas>
    <app-lever-panel
      class="traction"
      title="JÕUVEOKANG"
      [labels]="tractionLabels"
      [notch]="simulation.tractionNotch()"
      (notchChange)="simulation.setTraction($event)"
    />
    <div class="instruments">
      <app-speedometer
        [speedKmh]="state().speedKmh"
        [permittedKmh]="protection().permittedSpeedKmh"
        [warning]="protection().overspeedWarning"
      />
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
    <div class="status">
      <span>{{ kilometres() }} km</span>
      <span>Marsruut: {{ state().route ?? '-' }}</span>
      <span>Dispetšer: {{ state().automaticDispatcher ? 'automaatne' : 'käsitsi' }}</span>
      <span>Vooluvõttur: {{ pantograph() }}</span>
    </div>
    <div class="timetable">
      <span>{{ state().timetable.clock }}</span>
      @if (state().timetable.next) {
        <span>{{ state().timetable.next }}</span>
      }
      <span [class.late]="state().timetable.late">{{ state().timetable.punctuality }}</span>
    </div>
    <div class="run">
      <span>{{ state().scenario }}</span>
      <span>Ilm: {{ state().weatherName }}</span>
      <span>Seeme: {{ state().seed }}</span>
    </div>
    <div class="keys">
      W/S jõud · E/D pidur · H/J vile · Tühik valvsus · K kutsesignaal · M dispetšer · 1/2/0 marsruut ·
      P vooluvõttur · V kabiini vahetus · C kaamera · N uus sõit
    </div>
    </div>
    <div class="right">
      <app-lineside-boxes [signal]="state().boxes.signal" [sign]="state().boxes.sign" [action]="state().boxes.action" />
      <div class="alerts">
      @if (state().collided) {
        <div class="alert danger">KOKKUPÕRGE</div>
      }
      @if (protection().spad) {
        <div class="alert danger">PUNASE FOORI MÖÖDASÕIT</div>
      }
      @if (protection().emergencyBrake) {
        <div class="alert danger">HÄDAPIDUR · peatu ja vii pidurikang HÄDA asendisse</div>
      } @else if (protection().overspeedWarning) {
        <div class="alert warning">KIIRUS ÜLETATUD</div>
      }
      @if (protection().vigilanceAlarm) {
        <div class="alert warning">VALVSUS · vajuta tühikut ({{ vigilanceSeconds() }} s)</div>
      }
      @if (protection().callOnMode) {
        <div class="alert info">Kutsesignaal: kuni 20 km/h järgmise foorini</div>
      }
      @if (protection().reducedSpeed) {
        <div class="alert info">Kõrvalteele: kuni 40 km/h</div>
      }
      @if (state().horn) {
        <div class="alert info">VILE</div>
      }
      @if (state().message) {
        <div class="alert message">{{ state().message }}</div>
      }
      </div>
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
    .left {
      position: absolute; top: 16px; left: 16px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px;
      max-width: calc(100% - 340px);
    }
    .status, .keys, .run {
      display: flex; flex-wrap: wrap; column-gap: 16px;
      padding: 6px 12px; border-radius: 8px; background: rgb(16 21 26 / 85%); color: #c8dcff; font: 13px system-ui, sans-serif;
    }
    .status { order: 0; }
    .keys { order: 1; color: #8a96a0; font-size: 12px; }
    .run { order: 2; color: #a8b4c0; font-size: 12px; }
    .timetable {
      order: 3; display: flex; flex-wrap: wrap; column-gap: 16px;
      padding: 6px 14px; border-radius: 8px; background: rgb(16 21 26 / 85%); color: #e8ecef; font: 600 15px system-ui, sans-serif;
      font-variant-numeric: tabular-nums;
    }
    .timetable .late { color: #ff9a6a; }
    .right { position: absolute; top: 16px; right: 16px; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
    .alerts { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; max-width: 290px; font: 600 14px system-ui, sans-serif; }
    .alert { padding: 6px 12px; border-radius: 8px; color: #fff; white-space: pre-line; }
    .danger { background: #b3221c; }
    .warning { background: #c98a0a; }
    .info { background: rgb(30 60 110 / 90%); }
    .message { background: rgb(16 21 26 / 85%); color: #e8ecef; font-weight: 400; }
  `,
})
export class Game {
  protected readonly simulation = inject(SimulationService);
  protected readonly tractionLabels = TractionLabels;
  protected readonly brakeLabels = BrakeLabels;
  protected readonly state = this.simulation.state;
  protected readonly protection = computed(() => this.state().protection);
  protected readonly kilometres = computed(() => (this.state().frontMeters / 1000).toFixed(2));
  protected readonly vigilanceSeconds = computed(() => Math.ceil(this.protection().vigilanceSecondsLeft));
  protected readonly pantograph = computed(() => {
    const height = this.state().pantographHeight;
    const raised = this.simulation.run.playerTrain.pantographRaised;
    if (raised) return height >= 1 ? 'üleval' : 'tõuseb';
    return height <= 0 ? 'all' : 'langeb';
  });

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('view');
  protected renderer?: SceneRenderer;
  protected dragging = false;
  private lastPointer = { x: 0, y: 0 };
  private readonly sounds = new SoundEffects();
  /** The two horn buttons: high (H) and low (J) tone. */
  private highHorn = false;
  private lowHorn = false;
  /** Options from the address: a seed or the plain run is kept for the first run only. */
  private runOptions: SimulationOptions = {};

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const canvas = this.canvas().nativeElement;
      // Debug aids: ?seed=<n> replays a run, ?scenario=<0-3> picks the start, ?plain=1 gives the
      // plain demo run, ?weather=<clear|hazy|overcast|fog|frost> sets the weather, ?at=<metres>
      // starts the train there, ?view=cab in the cab, ?airgap=1 switches the air gap indicator
      // on, ?stall=<seconds> stalls a car on the level crossing, ?score=1 shows the score sheet.
      const params = new URLSearchParams(window.location.search);
      const seed = Number(params.get('seed'));
      const scenario = params.get('scenario');
      this.runOptions = {
        seed: seed > 0 ? seed : undefined,
        scenario: scenario !== null ? Number(scenario) : undefined,
        randomize: params.get('plain') !== '1',
      };
      this.simulation.newRun(this.runOptions);
      const weather = params.get('weather') as Weather | null;
      if (weather && Object.values(Weather).includes(weather)) this.simulation.setWeather(weather);
      const renderer = new SceneRenderer(canvas, this.simulation.run);
      const at = Number(params.get('at'));
      if (at > 0) this.simulation.placeAt(at);
      if (params.get('airgap') === '1') this.simulation.setAirGapLit(true);
      const stall = Number(params.get('stall'));
      if (stall > 0) this.simulation.blockLevelCrossing(stall);
      if (params.get('score') === '1') this.simulation.finishRun({ missedWhistles: 1, stopErrorMeters: 3.4, arrivalDelaySeconds: 95 });
      if (params.get('view') === 'cab') renderer.cameraControl.mode = 'cab';
      this.renderer = renderer;
      const fit = () => renderer.resize(canvas.clientWidth, canvas.clientHeight);
      const observer = new ResizeObserver(fit);
      observer.observe(canvas);
      fit();

      let last = performance.now();
      let frame = 0;
      let runId = this.simulation.state().runId;
      this.sounds.newRun(this.simulation.run);
      const loop = (now: number) => {
        const deltaSeconds = (now - last) / 1000;
        this.simulation.step(deltaSeconds);
        last = now;
        if (this.simulation.state().runId !== runId) {
          runId = this.simulation.state().runId;
          renderer.setRun(this.simulation.run);
          this.sounds.newRun(this.simulation.run);
        }
        this.sounds.update(this.simulation.run, this.highHorn, this.lowHorn, Math.min(deltaSeconds, 0.1));
        renderer.render();
        frame = requestAnimationFrame(loop);
      };
      frame = requestAnimationFrame(loop);
      destroyRef.onDestroy(() => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        renderer.dispose();
        this.sounds.dispose();
      });
    });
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
    this.renderer?.cameraControl.drag(event.clientX - this.lastPointer.x, event.clientY - this.lastPointer.y);
    this.lastPointer = { x: event.clientX, y: event.clientY };
  }

  /** The wheel zooms the outside camera, or changes the field of view in the cab. */
  protected onWheel(event: WheelEvent): void {
    event.preventDefault();
    this.renderer?.cameraControl.zoom(-Math.sign(event.deltaY));
  }

  protected onKeyUp(event: KeyboardEvent): void {
    if (event.code === 'KeyH') this.setHorns(false, this.lowHorn);
    if (event.code === 'KeyJ') this.setHorns(this.highHorn, false);
  }

  /** Letting go of everything when the window loses the keyboard. */
  protected releaseHorns(): void {
    this.setHorns(false, false);
  }

  /** Either horn tone answers a whistle board. */
  private setHorns(high: boolean, low: boolean): void {
    this.highHorn = high;
    this.lowHorn = low;
    this.simulation.setHorn(high || low);
  }

  protected onKey(event: KeyboardEvent): void {
    this.sounds.unlock();
    if (event.repeat) return;
    const sim = this.simulation;
    switch (event.code) {
      case 'KeyH':
        this.setHorns(true, this.lowHorn);
        break;
      case 'KeyJ':
        this.setHorns(this.highHorn, true);
        break;
      case 'KeyW':
        sim.setTraction(sim.tractionNotch() + 1);
        break;
      case 'KeyS':
        sim.setTraction(sim.tractionNotch() - 1);
        break;
      case 'KeyE':
        sim.setBrake(sim.brakeNotch() + 1);
        break;
      case 'KeyD':
        sim.setBrake(sim.brakeNotch() - 1);
        break;
      case 'Space':
        sim.confirmVigilance();
        break;
      case 'KeyK':
        sim.requestCallOn();
        break;
      case 'KeyM':
        sim.toggleAutomaticDispatcher();
        break;
      case 'Digit1':
      case 'Numpad1':
        sim.requestRoute(0);
        break;
      case 'Digit2':
      case 'Numpad2':
        sim.requestRoute(1);
        break;
      case 'Digit0':
      case 'Numpad0':
        sim.cancelRoute();
        break;
      case 'KeyP':
        sim.togglePantograph();
        break;
      case 'KeyN':
        sim.newRun({ scenario: this.runOptions.scenario, randomize: this.runOptions.randomize });
        break;
      case 'KeyV':
        sim.changeCab();
        break;
      case 'KeyC':
        this.renderer?.cameraControl.toggleMode();
        break;
      default:
        return;
    }
    event.preventDefault();
  }
}
