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
import { signalAspectShortName } from '@raudtee/simulation';
import { CameraMode, SceneRenderer } from '../rendering/scene-renderer';
import { CabSignal } from '../hud/cab-signal';
import { LeverPanel } from '../hud/lever-panel';
import { Speedometer } from '../hud/speedometer';
import { SimulationService } from '../simulation/simulation.service';

const TractionLabels = ['OFF', '1', '2', '3', 'MAX'] as const;
const BrakeLabels = ['VABASTUS', 'B1', 'B2', 'B3', 'HÄDA'] as const;

/** The driving screen: the 3D view with the levers, the speed dial and the cab signal over it. */
@Component({
  selector: 'app-game',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CabSignal, LeverPanel, Speedometer],
  host: {
    '(window:keydown)': 'onKey($event)',
    '(window:keyup)': 'onKeyUp($event)',
    '(window:blur)': 'simulation.setHorn(false)',
  },
  template: `
    <canvas #view></canvas>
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
    <div class="status">
      <span>{{ kilometres() }} km</span>
      <span>{{ nextSignal() }}</span>
      <span>Marsruut: {{ state().route ?? '-' }}</span>
      <span>Dispetšer: {{ state().automaticDispatcher ? 'automaatne' : 'käsitsi' }}</span>
      <span>Vooluvõttur: {{ pantograph() }}</span>
    </div>
    <div class="keys">
      W/S jõud · E/D pidur · H vile · Tühik valvsus · K kutsesignaal · M dispetšer · 1/2/0 marsruut ·
      P vooluvõttur · V vaade · N uus sõit
    </div>
    <div class="alerts">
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
      @if (state().airGapLit) {
        <div class="alert warning">Õhkvahemiku näidik sees: vooluvõttur alla näidiku juures</div>
      }
      @if (state().message) {
        <div class="alert message">{{ state().message }}</div>
      }
    </div>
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
    .status, .keys {
      position: absolute; left: 16px; display: flex; gap: 16px;
      padding: 6px 12px; background: rgb(16 21 26 / 85%); color: #c8dcff; font: 13px system-ui, sans-serif;
    }
    .status { top: 16px; }
    .keys { top: 48px; color: #8a96a0; font-size: 12px; }
    .alerts {
      position: absolute; top: 16px; right: 16px; display: flex; flex-direction: column; align-items: flex-end; gap: 6px;
      font: 600 14px system-ui, sans-serif;
    }
    .alert { padding: 6px 12px; border-radius: 4px; color: #fff; white-space: pre-line; }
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
  protected readonly nextSignal = computed(() => {
    const next = this.state().nextSignal;
    if (!next) return 'Foor: -';
    const callOn = next.callOn ? ' + kutsesignaal' : '';
    return `Foor ${next.name}: ${signalAspectShortName(next.aspect)}${callOn}, ${Math.round(next.distanceMeters)} m`;
  });
  protected readonly pantograph = computed(() => {
    const height = this.state().pantographHeight;
    const raised = this.simulation.player.pantographRaised;
    if (raised) return height >= 1 ? 'üleval' : 'tõuseb';
    return height <= 0 ? 'all' : 'langeb';
  });

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('view');
  private renderer?: SceneRenderer;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const canvas = this.canvas().nativeElement;
      const renderer = new SceneRenderer(canvas, this.simulation.track, this.simulation.levelCrossing);
      // Debug aids: ?at=<metres> starts the train there, ?view=cab in the cab, ?airgap=1 switches
      // the air gap indicator on, ?stall=<seconds> stalls a car on the level crossing.
      const params = new URLSearchParams(window.location.search);
      const at = Number(params.get('at'));
      if (at > 0) this.simulation.placeAt(at);
      if (params.get('airgap') === '1') this.simulation.setAirGapLit(true);
      const stall = Number(params.get('stall'));
      if (stall > 0) this.simulation.blockLevelCrossing(stall);
      if (params.get('view') === 'cab') renderer.cameraMode = 'cab';
      this.renderer = renderer;
      const fit = () => renderer.resize(canvas.clientWidth, canvas.clientHeight);
      const observer = new ResizeObserver(fit);
      observer.observe(canvas);
      fit();

      let last = performance.now();
      let frame = 0;
      const loop = (now: number) => {
        this.simulation.step((now - last) / 1000);
        last = now;
        const state = this.simulation.state();
        renderer.render(this.simulation.player, this.simulation.path, {
          lineside: this.simulation.lineside,
          crossing: state.crossing,
          airGapLit: state.airGapLit,
          timeSeconds: state.timeSeconds,
          secondsSinceArc: this.simulation.driverDuties.secondsSinceArc(state.timeSeconds),
        });
        frame = requestAnimationFrame(loop);
      };
      frame = requestAnimationFrame(loop);
      destroyRef.onDestroy(() => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        renderer.dispose();
      });
    });
  }

  protected onKeyUp(event: KeyboardEvent): void {
    if (event.code === 'KeyH') this.simulation.setHorn(false);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.repeat) return;
    const sim = this.simulation;
    switch (event.code) {
      case 'KeyH':
        sim.setHorn(true);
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
        sim.newRun();
        break;
      case 'KeyV':
        if (this.renderer) {
          const next: CameraMode = this.renderer.cameraMode === 'cab' ? 'chase' : 'cab';
          this.renderer.cameraMode = next;
        }
        break;
      default:
        return;
    }
    event.preventDefault();
  }
}
