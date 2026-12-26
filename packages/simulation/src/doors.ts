import { Random } from './random';
import { TimetableStop } from './timetable';

/** Plug doors swing out and slide open in this time, and shut (after the warning tone) in this. */
export const DoorOpeningSeconds = 3;
export const DoorClosingSeconds = 5.2; // as recorded on an Elron FLIRT: beeping from the start, locked at the end
/** Passengers through all the open doors of one side, per second (six double doors). */
const PassengersPerSecond = 4.5;
/** Who waits on the platform: at a station, at a halt. */
const StationWaiting = [35, 110] as const;
const HaltWaiting = [4, 28] as const;
/** Share of those on board who get off at an intermediate stop. */
const AlightingShare = [0.15, 0.45] as const;

export enum DoorState {
  Closed = 'closed',
  Opening = 'opening',
  Open = 'open',
  Closing = 'closing',
}

/**
 * The passenger doors of the player's train: opened on one side (the platform's), they swing out
 * and slide open; closing they sound the warning and shut. The train has traction only with all
 * doors closed and locked.
 */
export class TrainDoors {
  private stateValue = DoorState.Closed;
  private openness = 0;
  private sideValue = 1;

  get state(): DoorState {
    return this.stateValue;
  }
  /** 0 = shut and locked, 1 = wide open. */
  get openFraction(): number {
    return this.openness;
  }
  /** Which side opens: +1 right of the travel direction, -1 left. */
  get side(): number {
    return this.sideValue;
  }
  get closed(): boolean {
    return this.stateValue === DoorState.Closed;
  }
  /** Wide open, passengers can pass. */
  get open(): boolean {
    return this.stateValue === DoorState.Open;
  }

  openOn(side: number): void {
    if (this.stateValue === DoorState.Closed) this.sideValue = side;
    this.stateValue = DoorState.Opening;
  }

  close(): void {
    if (this.stateValue !== DoorState.Closed) this.stateValue = DoorState.Closing;
  }

  /** The driver changed cabs: what was right of the travel direction is now left of it. */
  turnRound(): void {
    this.sideValue = -this.sideValue;
  }

  update(delta: number): void {
    if (this.stateValue === DoorState.Opening) {
      this.openness = Math.min(1, this.openness + delta / DoorOpeningSeconds);
      if (this.openness >= 1) this.stateValue = DoorState.Open;
    } else if (this.stateValue === DoorState.Closing) {
      this.openness = Math.max(0, this.openness - delta / DoorClosingSeconds);
      if (this.openness <= 0) this.stateValue = DoorState.Closed;
    }
  }
}

/**
 * The passengers: some wait at each stop of the timetable, some on board get off there (all at
 * the destination). They get off and on only while the doors stand open, those getting off
 * first. Drawn from its own random numbers, so the rest of a run does not change with them.
 */
export class Passengers {
  private onBoardValue = 0;
  private readonly waitingAtStops: number[];
  private stop = -1;
  private alighting = 0;
  private boarding = 0;
  private flow = 0;
  /** Did the doors open at the stop the train stands at? */
  private servedValue = false;
  private readonly alightingShares: number[];
  private alightedValue = 0;
  private boardedValue = 0;

  constructor(
    private readonly stops: readonly TimetableStop[],
    seed: number,
  ) {
    const rng = new Random(Math.imul(seed, 104729) + 31);
    this.waitingAtStops = stops.map((s, i) => {
      if (i === stops.length - 1) return 0; // nobody boards at the destination
      const [low, high] = s.halt ? HaltWaiting : StationWaiting;
      return Math.round(rng.uniform(low, high));
    });
    this.alightingShares = stops.map(() => rng.uniform(AlightingShare[0], AlightingShare[1]));
  }

  get onBoard(): number {
    return this.onBoardValue;
  }
  /** Still to get on at the stop the train stands at. */
  get waiting(): number {
    return this.stop < 0 ? 0 : this.boarding;
  }
  /** Waiting on the platform of timetable stop `index` now. */
  waitingAt(index: number): number {
    return index === this.stop ? this.boarding : (this.waitingAtStops[index] ?? 0);
  }
  /** Still to get off there. */
  get leaving(): number {
    return this.stop < 0 ? 0 : this.alighting;
  }
  /** The stop the train stands at, -1 when not at one. */
  get stopIndex(): number {
    return this.stop;
  }
  get served(): boolean {
    return this.servedValue;
  }
  /** All who got off and on during the run, counted one by one (the view walks them). */
  get alightedTotal(): number {
    return this.alightedValue;
  }
  get boardedTotal(): number {
    return this.boardedValue;
  }
  /** Everyone got off and on. */
  get exchangeDone(): boolean {
    return this.stop >= 0 && this.alighting === 0 && this.boarding === 0;
  }

  /** The train stands at timetable stop `index`: who gets off and who waits there. */
  arriveAt(index: number): void {
    if (index === this.stop) return;
    this.stop = index;
    this.servedValue = false;
    this.flow = 0;
    const last = index === this.stops.length - 1;
    this.alighting = last ? this.onBoardValue : Math.round(this.onBoardValue * this.alightingShares[index]);
    this.boarding = this.waitingAtStops[index];
  }

  /** The train leaves; returns how many were left on the platform. */
  depart(): number {
    if (this.stop < 0) return 0;
    const left = this.boarding;
    this.waitingAtStops[this.stop] = left; // they wait for the next train
    this.stop = -1;
    this.alighting = 0;
    this.boarding = 0;
    return left;
  }

  update(delta: number, doorsOpen: boolean): void {
    if (this.stop < 0 || !doorsOpen) return;
    this.servedValue = true;
    this.flow += PassengersPerSecond * delta;
    while (this.flow >= 1 && (this.alighting > 0 || this.boarding > 0)) {
      this.flow -= 1;
      if (this.alighting > 0) {
        --this.alighting;
        --this.onBoardValue;
        ++this.alightedValue;
      } else {
        --this.boarding;
        ++this.onBoardValue;
        ++this.boardedValue;
      }
    }
    if (this.alighting === 0 && this.boarding === 0) this.flow = 0;
  }
}
