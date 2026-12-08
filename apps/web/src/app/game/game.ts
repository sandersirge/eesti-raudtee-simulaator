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
import { CameraMode, SceneRenderer } from '../rendering/scene-renderer';
import { LeverPanel } from '../hud/lever-panel';
import { Speedometer } from '../hud/speedometer';
import { SimulationService } from '../simulation/simulation.service';

const TractionLabels = ['OFF', '1', '2', '3', 'MAX'] as const;
const BrakeLabels = ['VABASTUS', 'B1', 'B2', 'B3', 'HÄDA'] as const;

/** The driving screen: the 3D view with the levers and the speed dial over it. */
@Component({
  selector: 'app-game',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LeverPanel, Speedometer],
  host: {
    '(window:keydown)': 'onKey($event)',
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
    <app-speedometer class="speed" [speedKmh]="simulation.state().speedKmh" />
    <app-lever-panel
      class="brake"
      title="PIDURIKANG"
      [labels]="brakeLabels"
      [notch]="simulation.brakeNotch()"
      (notchChange)="simulation.setBrake($event)"
    />
    <div class="status">
      <span>{{ kilometres() }} km</span>
      <span>Vooluvõttur: {{ pantograph() }}</span>
      <span class="keys">W/S jõud · E/D pidur · P vooluvõttur · V vaade · N uus sõit</span>
    </div>
  `,
  styles: `
    :host { position: fixed; inset: 0; display: block; overflow: hidden; background: #000; }
    canvas { width: 100%; height: 100%; display: block; }
    .traction { position: absolute; left: 20px; bottom: 20px; }
    .brake { position: absolute; right: 20px; bottom: 20px; }
    .speed { position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); }
    .status {
      position: absolute; top: 16px; left: 16px; display: flex; gap: 16px;
      padding: 6px 12px; background: rgb(16 21 26 / 85%); color: #c8dcff; font: 13px system-ui, sans-serif;
    }
    .keys { color: #8a96a0; }
  `,
})
export class Game {
  protected readonly simulation = inject(SimulationService);
  protected readonly tractionLabels = TractionLabels;
  protected readonly brakeLabels = BrakeLabels;
  protected readonly kilometres = computed(() => (this.simulation.state().frontMeters / 1000).toFixed(2));
  protected readonly pantograph = computed(() => {
    const height = this.simulation.state().pantographHeight;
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
      const renderer = new SceneRenderer(canvas, this.simulation.track);
      // Debug aid: ?at=<metres> starts the train there, ?view=cab in the cab.
      const params = new URLSearchParams(window.location.search);
      const at = Number(params.get('at'));
      if (at > 0) this.simulation.placeAt(at);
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
        renderer.render(this.simulation.player, this.simulation.path);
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

  protected onKey(event: KeyboardEvent): void {
    if (event.repeat) return;
    const sim = this.simulation;
    switch (event.code) {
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
