import { EarlyDepartureToleranceSeconds, MovingSpeedKmh, PlatformOverhangMeters, StartClockSeconds } from './constants';
import * as layout from './layout';
import { Direction, Eastbound, Track } from './track';

/**
 * One stop of the player's timetable. Times are simulation seconds (0 = the start of the run,
 * shown as the clock's start time); null = none.
 */
export interface TimetableStop {
  name: string;
  halt: boolean;
  /** Platform extent, from < to. */
  platformFromMeters: number;
  platformToMeters: number;
  /** First-car stop board for the travel direction. */
  stopBoardMeters: number;
  /** Scheduled; none at the origin. */
  arrivalSeconds: number | null;
  /** Scheduled; none at the destination. */
  departureSeconds: number | null;
  actualArrivalSeconds: number | null;
  actualDepartureSeconds: number | null;
  /** Passed without stopping. */
  missed: boolean;
}

export enum StopEvent {
  None = 'none',
  Arrived = 'arrived',
  Departed = 'departed',
  /** Left before the scheduled departure. */
  DepartedEarly = 'departedEarly',
  /** Ran through a stop. */
  Missed = 'missed',
}

const scheduled = (minutes: number): number | null => (minutes < 0 ? null : minutes * 60);

/**
 * The timetable of the player's train for one run, and how well the train keeps it: it notes the
 * arrival when the train stands with its front at a stop's platform, the departure when it moves
 * off again, and a missed stop when the front passes the platform end without stopping.
 */
export class Timetable {
  readonly stops: TimetableStop[] = [];
  private current = 0;
  private atStopValue = true; // the train starts standing at the origin
  private lastDelaySeconds = 0;
  private earlyDeparturesValue = 0;
  private missedStopsValue = 0;

  constructor(
    track: Track,
    readonly direction: Direction,
  ) {
    const stop = (name: string, halt: boolean, from: number, to: number): TimetableStop => ({
      name,
      halt,
      platformFromMeters: from,
      platformToMeters: to,
      stopBoardMeters: 0,
      arrivalSeconds: null,
      departureSeconds: null,
      actualArrivalSeconds: null,
      actualDepartureSeconds: null,
      missed: false,
    });
    for (const station of track.stations) this.stops.push(stop(station.name, false, station.startMeters, station.endMeters));
    for (const halt of track.halts) this.stops.push(stop(halt.name, true, halt.startMeters, halt.endMeters));
    // In travel order; the first-car stop board stands just inside the platform's far end.
    const east = direction === Eastbound;
    this.stops.sort((a, b) => (east ? a.platformFromMeters - b.platformFromMeters : b.platformFromMeters - a.platformFromMeters));
    const schedule = east ? layout.EastboundScheduleMinutes : layout.WestboundScheduleMinutes;
    this.stops.forEach((s, i) => {
      s.stopBoardMeters = east ? s.platformToMeters - layout.StopBoardInsetMeters : s.platformFromMeters + layout.StopBoardInsetMeters;
      if (i < schedule.length) {
        s.arrivalSeconds = scheduled(schedule[i][0]);
        s.departureSeconds = scheduled(schedule[i][1]);
      }
    });
    if (this.stops.length > 0) this.stops[0].actualArrivalSeconds = 0;
  }

  /**
   * `alongside`: the whole train stands at the platform. With only its front there the doors stay
   * shut, so it has not arrived yet and may still draw up.
   */
  update(timeSeconds: number, frontMeters: number, speedKmh: number, alongside = true): StopEvent {
    if (this.current >= this.stops.length) return StopEvent.None;
    const stop = this.stops[this.current];
    const standing = speedKmh < MovingSpeedKmh;
    if (this.atStopValue) {
      if (standing || stop.departureSeconds === null) return StopEvent.None;
      stop.actualDepartureSeconds = timeSeconds;
      this.lastDelaySeconds = timeSeconds - stop.departureSeconds;
      this.atStopValue = false;
      ++this.current;
      if (this.lastDelaySeconds < -EarlyDepartureToleranceSeconds) {
        ++this.earlyDeparturesValue;
        return StopEvent.DepartedEarly;
      }
      return StopEvent.Departed;
    }
    const from = stop.platformFromMeters - PlatformOverhangMeters;
    const to = stop.platformToMeters + PlatformOverhangMeters;
    if (standing && alongside && frontMeters >= from && frontMeters <= to) {
      stop.actualArrivalSeconds = timeSeconds;
      if (stop.arrivalSeconds !== null) this.lastDelaySeconds = timeSeconds - stop.arrivalSeconds;
      this.atStopValue = true;
      if (stop.departureSeconds === null) ++this.current; // the destination: nothing more to keep
      return StopEvent.Arrived;
    }
    if (this.direction === Eastbound ? frontMeters > to : frontMeters < from) {
      stop.missed = true;
      ++this.missedStopsValue;
      ++this.current;
      return StopEvent.Missed;
    }
    return StopEvent.None;
  }

  /** The stop the train stands at or runs to next; stops.length once the destination is done. */
  get currentStop(): number {
    return this.current;
  }
  get atStop(): boolean {
    return this.atStopValue;
  }
  get earlyDepartures(): number {
    return this.earlyDeparturesValue;
  }
  get missedStops(): number {
    return this.missedStopsValue;
  }

  /**
   * How late the train is (negative: early). Between events it is the delay of the last arrival
   * or departure, growing while the next one is overdue.
   */
  delaySeconds(timeSeconds: number): number {
    if (this.current >= this.stops.length) return this.lastDelaySeconds;
    const stop = this.stops[this.current];
    const due = this.atStopValue ? stop.departureSeconds : stop.arrivalSeconds;
    return due !== null ? Math.max(this.lastDelaySeconds, timeSeconds - due) : this.lastDelaySeconds;
  }

  /** Delay of the arrival at the destination, once it is there. */
  get destinationDelaySeconds(): number | null {
    const last = this.stops[this.stops.length - 1];
    if (!last || last.actualArrivalSeconds === null || last.arrivalSeconds === null) return null;
    return last.actualArrivalSeconds - last.arrivalSeconds;
  }
}

const two = (n: number) => String(n).padStart(2, '0');

/** "12:05" (or "12:05:07") for a time of the run in simulation seconds, the run starting at startClockSeconds. */
export function clockText(timeSeconds: number, withSeconds = false, startClockSeconds = StartClockSeconds): string {
  const clock = startClockSeconds + Math.floor(timeSeconds);
  const hm = `${two(Math.floor(clock / 3600) % 24)}:${two(Math.floor(clock / 60) % 60)}`;
  return withSeconds ? `${hm}:${two(clock % 60)}` : hm;
}

/** "+1:23", "-0:40" or "0:00" for a delay. */
export function delayText(delaySeconds: number): string {
  const seconds = Math.round(delaySeconds);
  const magnitude = Math.abs(seconds);
  const sign = seconds > 0 ? '+' : seconds < 0 ? '-' : '';
  return `${sign}${Math.floor(magnitude / 60)}:${two(magnitude % 60)}`;
}
