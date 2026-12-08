import { SoundEffects } from '../audio/sound-effects';
import { SceneRenderer } from '../rendering/scene-renderer';
import { SimulationService } from '../simulation/simulation.service';
import { HornButtons } from './key-bindings';

/** Longest frame the sounds are advanced by (after a pause in a background tab). */
const MaxSoundStepSeconds = 0.1;

/**
 * The frame loop: steps the run, follows a new run into the view and the sounds, and draws. Owns
 * the renderer and keeps it sized to the canvas.
 */
export class GameLoop {
  readonly renderer: SceneRenderer;
  private readonly observer: ResizeObserver;
  private frame = 0;
  private runId: number;
  private last = performance.now();

  constructor(
    canvas: HTMLCanvasElement,
    private readonly simulation: SimulationService,
    private readonly sounds: SoundEffects,
    private readonly horns: HornButtons,
  ) {
    this.renderer = new SceneRenderer(canvas, simulation.run);
    const fit = () => this.renderer.resize(canvas.clientWidth, canvas.clientHeight);
    this.observer = new ResizeObserver(fit);
    this.observer.observe(canvas);
    fit();
    this.runId = simulation.state().runId;
    sounds.newRun(simulation.run);
    this.frame = requestAnimationFrame(this.tick);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.renderer.dispose();
  }

  private readonly tick = (now: number): void => {
    const deltaSeconds = (now - this.last) / 1000;
    this.last = now;
    const simulation = this.simulation;
    simulation.step(deltaSeconds);
    if (simulation.state().runId !== this.runId) {
      this.runId = simulation.state().runId;
      this.renderer.setRun(simulation.run);
      this.sounds.newRun(simulation.run);
    }
    this.sounds.update(simulation.run, this.horns.high, this.horns.low, Math.min(deltaSeconds, MaxSoundStepSeconds));
    this.renderer.render();
    this.frame = requestAnimationFrame(this.tick);
  };
}
