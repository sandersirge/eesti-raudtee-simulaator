import { Injectable, Signal, signal, WritableSignal } from '@angular/core';
import {
  DoorState,
  DriverRecord,
  DriverScore,
  EmergencyBrakeNotch,
  LeafPatch,
  MaxTractionNotch,
  NoId,
  ProtectionStatus,
  RailwaySimulation,
  RandomScenario,
  scoreRun,
  scenarioName,
  SignalAspect,
  SimulationOptions,
  Weather,
  weatherName,
} from '@raudtee/simulation';
import { HudBoxes, hudBoxes } from '../hud/hud-boxes';
import { TimetableGraphState, timetableGraph } from '../hud/timetable-graph-state';

/** The signal the player's train runs to next. */
export interface NextSignal {
  name: string;
  aspect: SignalAspect;
  callOn: boolean;
  distanceMeters: number;
}

/** The doors as the status row shows them. */
const DoorTexts: Record<DoorState, string> = {
  [DoorState.Closed]: 'suletud',
  [DoorState.Opening]: 'avanevad',
  [DoorState.Open]: 'avatud',
  [DoorState.Closing]: 'sulguvad',
};

/** A snapshot of the run for the view and the panels. */
export interface RunState {
  /** Bumped for every new run (the view rebuilds what differs between runs). */
  runId: number;
  seed: number;
  scenario: string;
  weatherName: string;
  frontMeters: number;
  speedKmh: number;
  /** "üleval", "tõuseb", "all" or "langeb". */
  pantographText: string;
  /** "suletud", "avanevad", "avatud" or "sulguvad". */
  doorsText: string;
  /** The wheels slip or slide on poor rail. */
  wheelSlip: boolean;
  /** Sand is going under the wheels; how full the sandboxes are (0-1). */
  sanding: boolean;
  sandLeft: number;
  /** The train's announcement to the passengers, while it is being made. */
  announcement: string | null;
  protection: ProtectionStatus;
  nextSignal: NextSignal | null;
  /** Route set from the station signal ahead, e.g. "A1 → liin". */
  route: string | null;
  automaticDispatcher: boolean;
  message: string;
  horn: boolean;
  /** The player's train ran into the traffic train or the car on the crossing. */
  collided: boolean;
  /** The timetable and the line graph on the left. */
  graph: TimetableGraphState;
  /** The next signal, speed sign and action, for the boxes at the top right. */
  boxes: HudBoxes;
  /** The score sheet, once the run has ended at the destination. */
  score: DriverScore | null;
  record: Readonly<DriverRecord>;
}

/** "üleval", "tõuseb", "all" or "langeb". */
function pantographText(raised: boolean, height: number): string {
  if (raised) return height >= 1 ? 'üleval' : 'tõuseb';
  return height <= 0 ? 'all' : 'langeb';
}

/** A fresh seed for a random run. */
const randomSeed = (): number => Math.floor(Math.random() * 0x7fffffff) + 1;

/**
 * Runs the shared RailwaySimulation for the app: holds the driver's levers, steps the run every
 * frame and publishes its state as signals for the panels. A new run is random (scenario,
 * weather, restriction, traffic) unless a seed or the plain demo is asked for.
 */
@Injectable({ providedIn: 'root' })
export class SimulationService {
  readonly tractionNotch = signal(0);
  readonly brakeNotch = signal(0);

  private simulation!: RailwaySimulation;
  private runId = 0;
  private seed = 1;
  private hornOn = false;
  /** The score of the finished run (scored once). */
  private score: DriverScore | null = null;
  private readonly published: WritableSignal<RunState>;
  /** The run as the panels show it, renewed every frame. */
  readonly state: Signal<RunState>;

  constructor() {
    this.startRun({ randomize: false });
    this.published = signal(this.snapshot());
    this.state = this.published.asReadonly();
  }

  /** The run now in progress (rendering reads the trains, the signals and the signs from it). */
  get run(): RailwaySimulation {
    return this.simulation;
  }

  /**
   * A new run: by default a random one (seed, scenario and everything the seed decides); a seed
   * replays a run, `randomize: false` gives the plain demo.
   */
  newRun(options: SimulationOptions = {}): void {
    this.startRun(options);
    this.publish();
  }

  private startRun(options: SimulationOptions): void {
    this.seed = options.seed ?? randomSeed();
    const randomize = options.randomize ?? true;
    this.simulation = new RailwaySimulation({
      seed: this.seed,
      scenario: options.scenario ?? (randomize ? RandomScenario : 0),
      randomize,
    });
    this.simulation.setVigilanceEnabled(true);
    this.simulation.setHorn(this.hornOn);
    this.runId++;
    this.score = null;
    this.tractionNotch.set(0);
    this.brakeNotch.set(0);
  }

  /** Debug aid: puts the train with its front at x on the main line (turnouts normal). */
  placeAt(x: number): void {
    this.simulation.placePlayerAt(x);
    this.publish();
  }

  setTraction(notch: number): void {
    this.tractionNotch.set(Math.min(Math.max(notch, 0), MaxTractionNotch));
  }

  setBrake(notch: number): void {
    this.brakeNotch.set(Math.min(Math.max(notch, 0), EmergencyBrakeNotch));
  }

  togglePantograph(): void {
    this.simulation.setPantographRaised(!this.simulation.playerTrain.pantographRaised);
    this.publish();
  }

  /** The door button: opens on the platform side at a stop, or closes. */
  toggleDoors(): boolean {
    const done = this.simulation.toggleDoors();
    this.publish();
    return done;
  }

  /** The sanding button, held down. */
  setSanding(on: boolean): void {
    this.simulation.setSanding(on);
    this.publish();
  }

  /** Full or dipped headlights. */
  toggleHeadlights(): void {
    this.simulation.setHighBeam(!this.simulation.highBeam);
    this.publish();
  }

  /** The horn, held down (whistle boards must be answered with it). */
  setHorn(on: boolean): void {
    this.hornOn = on;
    this.simulation.setHorn(on);
  }

  /** Debug aid: switches the air gap indicator ("vooluvõtturi allalaskmine") on or off. */
  setAirGapLit(lit: boolean): void {
    this.simulation.setAirGapIndicatorLit(lit);
  }

  /** Debug aid: a car stalls on the level crossing for `seconds`. */
  blockLevelCrossing(seconds: number): void {
    this.simulation.blockLevelCrossing(seconds);
  }

  /** Debug aid: ends the run now and shows the score sheet for what it has recorded so far. */
  finishRun(record: Partial<DriverRecord> = {}): void {
    this.simulation.finishRun({ ...this.simulation.driverRecord, ...record });
    this.publish();
  }

  /** Debug aid: the run starts at this hour of the day. */
  setHour(hour: number): void {
    this.simulation.setStartHour(hour);
    this.publish();
  }

  /** Debug aid: autumn leaves on these stretches of rail. */
  setLeafPatches(patches: readonly LeafPatch[]): void {
    this.simulation.setLeafPatches(patches);
    this.publish();
  }

  /** Debug aid: the weather of this run. */
  setWeather(weather: Weather): void {
    this.simulation.setWeather(weather);
    this.publish();
  }

  /** The vigilance button (valvsusnupp). */
  confirmVigilance(): void {
    this.simulation.confirmVigilance();
  }

  /** The driver asks the station dispatcher for the call-on signal. */
  requestCallOn(): boolean {
    const given = this.simulation.requestCallOn();
    this.publish();
    return given;
  }

  /** Drive from the other end of the train (at a standstill with the traction off). */
  changeCab(): boolean {
    const changed = this.simulation.changeCab();
    this.publish();
    return changed;
  }

  toggleAutomaticDispatcher(): void {
    this.simulation.setAutomaticDispatcher(!this.simulation.automaticDispatcher);
    this.publish();
  }

  /** Manual dispatcher: the choice-th route (0 = straight on, 1 = diverging) from the station signal ahead. */
  requestRoute(choice: number): boolean {
    const set = this.simulation.requestPlayerRoute(choice);
    this.publish();
    return set;
  }

  cancelRoute(): boolean {
    const cancelled = this.simulation.cancelPlayerRoute();
    this.publish();
    return cancelled;
  }

  /** Advances the run by one frame. */
  step(deltaSeconds: number): void {
    this.simulation.update(deltaSeconds, { tractionNotch: this.tractionNotch(), brakeNotch: this.brakeNotch() });
    this.publish();
  }

  private publish(): void {
    this.published.set(this.snapshot());
  }

  private snapshot(): RunState {
    const sim = this.simulation;
    const train = sim.playerTrain;
    const next = sim.nextSignalForPlayer;
    const route = sim.playerRoute;
    return {
      runId: this.runId,
      seed: this.seed,
      scenario: scenarioName(sim.scenario),
      weatherName: weatherName(sim.weather),
      frontMeters: train.frontPositionMeters,
      speedKmh: train.speedKmh,
      pantographText: pantographText(train.pantographRaised, train.pantographHeight),
      doorsText: DoorTexts[sim.doors.state],
      wheelSlip: sim.wheelSlip,
      sanding: sim.sanding,
      sandLeft: sim.sandLeft,
      announcement: sim.announcement,
      protection: { ...sim.protectionStatus },
      nextSignal: next
        ? {
            name: next.signal.name,
            aspect: next.aspect,
            callOn: next.callOn,
            distanceMeters: (next.signal.positionMeters - train.frontPositionMeters) * train.direction,
          }
        : null,
      route: route === NoId ? null : sim.track.routes[route].name,
      automaticDispatcher: sim.automaticDispatcher,
      // The restriction warnings of the run's brief are shown by the sign box instead.
      message: sim.statusMessage
        .split('\n')
        .filter((line) => !line.startsWith('HOIATUS: km'))
        .join('\n'),
      horn: sim.duties.horn,
      collided: sim.collided,
      graph: timetableGraph(sim),
      boxes: hudBoxes(sim),
      score: sim.runFinished ? (this.score ??= scoreRun(sim.driverRecord)) : null,
      record: sim.driverRecord,
    };
  }
}
