import { Injectable, signal } from '@angular/core';
import {
  clockText,
  delayText,
  DriverRecord,
  DriverScore,
  EmergencyBrakeNotch,
  emptyDriverRecord,
  layout,
  MaxTractionNotch,
  NoId,
  ProtectionStatus,
  RailwaySimulation,
  RandomScenario,
  scoreRun,
  scenarioName,
  SignalAspect,
  SimulationOptions,
  SpeedRestriction,
  TrainProtection,
  Weather,
  weatherName,
} from '@raudtee/simulation';
import { HudBoxes, hudBoxes } from '../hud/hud-boxes';

/** The signal the player's train runs to next. */
export interface NextSignal {
  name: string;
  aspect: SignalAspect;
  callOn: boolean;
  distanceMeters: number;
}

/** The level crossing as the view and the panels need it. */
export interface CrossingState {
  /** 0 = barriers up, 1 = down. */
  barrierLowered: number;
  /** Road lights flashing and the bell ringing. */
  warningActive: boolean;
  barrierSignalRed: boolean;
  /** A car stands on the road. */
  obstacle: boolean;
}

/** The timetable as the panel shows it. */
export interface TimetableState {
  /** The run's clock, "12:03:41". */
  clock: string;
  /** The next stop and its time, e.g. "Laanemäe saab. 12:06", or empty after the destination. */
  next: string;
  /** "Graafikus", "Hilineb +1:20" or "Ees -0:45". */
  punctuality: string;
  late: boolean;
}

/** Within this the train counts as on time on the panel (C++ OnTimeToleranceSeconds). */
const OnTimeToleranceSeconds = 30;

/** A snapshot of the run for the view and the panels. */
export interface RunState {
  /** Bumped for every new run (the view rebuilds what differs between runs). */
  runId: number;
  seed: number;
  scenario: string;
  weather: Weather;
  weatherName: string;
  restrictions: readonly SpeedRestriction[];
  frontMeters: number;
  speedKmh: number;
  /** Travel direction: 1 eastbound, -1 westbound. */
  direction: number;
  pantographHeight: number;
  timeSeconds: number;
  protection: ProtectionStatus;
  nextSignal: NextSignal | null;
  /** Route set from the station signal ahead, e.g. "A1 → liin". */
  route: string | null;
  automaticDispatcher: boolean;
  message: string;
  crossing: CrossingState;
  horn: boolean;
  airGapLit: boolean;
  missedWhistles: number;
  airGapViolations: number;
  neutralSectionViolations: number;
  /** The player's train ran into the traffic train or the car on the crossing. */
  collided: boolean;
  trafficActive: boolean;
  timetable: TimetableState;
  /** The next signal, speed sign and action, for the boxes at the top right. */
  boxes: HudBoxes;
  /** The score sheet, once the run has ended at the destination. */
  score: DriverScore | null;
  record: Readonly<DriverRecord>;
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
  readonly state = signal<RunState>(this.snapshotPlaceholder());

  private simulation!: RailwaySimulation;
  private runId = 0;
  private seed = 1;
  private hornOn = false;
  /** The score of the finished run (scored once). */
  private score: DriverScore | null = null;

  constructor() {
    this.newRun({ randomize: false });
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
    this.publish();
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
    const sim = this.simulation;
    const train = sim.playerTrain;
    const next = sim.nextSignalForPlayer;
    const route = sim.playerRoute;
    const crossing = sim.levelCrossing;
    const duties = sim.duties;
    this.state.set({
      runId: this.runId,
      seed: this.seed,
      scenario: scenarioName(sim.scenario),
      weather: sim.weather,
      weatherName: weatherName(sim.weather),
      restrictions: sim.speedRestrictions,
      frontMeters: train.frontPositionMeters,
      speedKmh: train.speedKmh,
      direction: train.direction,
      pantographHeight: train.pantographHeight,
      timeSeconds: sim.simulationTimeSeconds,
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
      // The restriction warning of the run's brief is shown by the sign box instead.
      message: sim.statusMessage
        .split('\n')
        .filter((line) => !line.startsWith('HOIATUS:'))
        .join('\n'),
      crossing: {
        barrierLowered: crossing.barrierLowered,
        warningActive: crossing.warningActive,
        barrierSignalRed: crossing.barrierSignalRed,
        obstacle: crossing.obstacle,
      },
      horn: duties.horn,
      airGapLit: duties.airGapLit,
      missedWhistles: duties.missedWhistles,
      airGapViolations: duties.airGapViolations,
      neutralSectionViolations: duties.neutralSectionViolations,
      collided: sim.collided,
      trafficActive: sim.trafficTrainActive,
      timetable: this.timetableState(),
      boxes: hudBoxes(sim),
      score: sim.runFinished ? (this.score ??= scoreRun(sim.driverRecord)) : null,
      record: sim.driverRecord,
    });
  }

  private timetableState(): TimetableState {
    const sim = this.simulation;
    const timetable = sim.timetable;
    let next = '';
    const stop = timetable.stops[timetable.currentStop];
    if (stop) {
      if (timetable.atStop && stop.departureSeconds !== null) next = `${stop.name} välj. ${clockText(stop.departureSeconds)}`;
      else if (stop.arrivalSeconds !== null) next = `${stop.name} saab. ${clockText(stop.arrivalSeconds)}`;
    }
    const delay = sim.delaySeconds;
    let punctuality = 'Graafikus';
    if (delay >= OnTimeToleranceSeconds) punctuality = `Hilineb ${delayText(delay)}`;
    else if (delay <= -OnTimeToleranceSeconds) punctuality = `Ees ${delayText(delay)}`;
    return { clock: clockText(sim.simulationTimeSeconds, true), next, punctuality, late: delay >= OnTimeToleranceSeconds };
  }

  private snapshotPlaceholder(): RunState {
    return {
      runId: 0,
      seed: 1,
      scenario: '',
      weather: Weather.Clear,
      weatherName: '',
      restrictions: [],
      frontMeters: layout.PlayerStartFrontMeters,
      speedKmh: 0,
      direction: 1,
      pantographHeight: 1,
      timeSeconds: 0,
      protection: { ...new TrainProtection().status },
      nextSignal: null,
      route: null,
      automaticDispatcher: true,
      message: '',
      crossing: { barrierLowered: 0, warningActive: false, barrierSignalRed: false, obstacle: false },
      horn: false,
      airGapLit: false,
      missedWhistles: 0,
      airGapViolations: 0,
      neutralSectionViolations: 0,
      collided: false,
      trafficActive: false,
      timetable: { clock: '', next: '', punctuality: '', late: false },
      boxes: {
        signal: { title: '', station: false, lamps: [0, 0, 0, 0], callOnCapable: false, callOn: 0, beforeEntry: false, plate: [], aspect: null, aspectName: '', distanceMeters: null, speed: '' },
        sign: null,
        action: null,
      },
      score: null,
      record: emptyDriverRecord(),
    };
  }
}
