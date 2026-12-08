import { clockText, delayText, Passengers, Timetable, TimetableStop, Train } from '@raudtee/simulation';

/** Within this the train counts as on time (C++ OnTimeToleranceSeconds). */
export const OnTimeToleranceSeconds = 30;

export type GraphStopState = 'passed' | 'missed' | 'current' | 'ahead';

/** One stop on the line graph. */
export interface GraphStop {
  name: string;
  halt: boolean;
  /** Where along the graph, 0 (origin) to 1 (destination), by distance. */
  at: number;
  /** Scheduled times: "12:06–12:07", "välj. 12:01" or "saab. 12:10". */
  planned: string;
  /** What happened there: "12:06:12" (arrival or departure), empty before. */
  actual: string;
  /** The actual time was late (true), early or on time (false), or there is none (null). */
  late: boolean | null;
  state: GraphStopState;
}

/** The timetable and the line graph panel on the left. */
export interface TimetableGraphState {
  stops: GraphStop[];
  /** The train's front along the graph (0 origin .. 1 destination). */
  progress: number;
  clock: string;
  /** "Graafikus", "Hilineb +1:20" or "Ees -0:45". */
  punctuality: string;
  late: boolean;
  /** Passengers on board, and at the stop the train stands at: still to get off and on. */
  onBoard: number;
  leaving: number;
  waiting: number;
  atStop: boolean;
}

export const emptyTimetableGraph = (): TimetableGraphState => ({
  stops: [],
  progress: 0,
  clock: '',
  punctuality: '',
  late: false,
  onBoard: 0,
  leaving: 0,
  waiting: 0,
  atStop: false,
});

/** What the graph reads from a run. */
export interface TimetableGraphSource {
  readonly timetable: Timetable;
  readonly playerTrain: Train;
  readonly passengers: Passengers;
  readonly simulationTimeSeconds: number;
  readonly startClockSeconds: number;
  readonly delaySeconds: number;
}

export function timetableGraph(run: TimetableGraphSource): TimetableGraphState {
  const { timetable, playerTrain: train, startClockSeconds: start } = run;
  const stops = timetable.stops;
  const clock = (seconds: number, withSeconds = false) => clockText(seconds, withSeconds, start);
  const first = stops[0]?.stopBoardMeters ?? 0;
  const last = stops[stops.length - 1]?.stopBoardMeters ?? 1;
  const along = (x: number) => Math.min(Math.max((x - first) / (last - first || 1), 0), 1);

  const graphStops = stops.map((stop: TimetableStop, i): GraphStop => {
    let planned = '';
    if (stop.arrivalSeconds !== null && stop.departureSeconds !== null) planned = `${clock(stop.arrivalSeconds)}–${clock(stop.departureSeconds)}`;
    else if (stop.departureSeconds !== null) planned = `välj. ${clock(stop.departureSeconds)}`;
    else if (stop.arrivalSeconds !== null) planned = `saab. ${clock(stop.arrivalSeconds)}`;
    // The latest event there: the departure, else the arrival (not at the origin's start).
    let actual = '';
    let late: boolean | null = null;
    const departed = stop.actualDepartureSeconds;
    const arrived = i > 0 ? stop.actualArrivalSeconds : null;
    if (departed !== null && stop.departureSeconds !== null) {
      actual = clock(departed, true);
      late = departed - stop.departureSeconds >= OnTimeToleranceSeconds;
    } else if (arrived !== null && stop.arrivalSeconds !== null) {
      actual = clock(arrived, true);
      late = arrived - stop.arrivalSeconds >= OnTimeToleranceSeconds;
    }
    let state: GraphStopState = 'ahead';
    if (stop.missed) state = 'missed';
    else if (i < timetable.currentStop) state = 'passed';
    else if (i === timetable.currentStop) state = 'current';
    if (i === stops.length - 1 && stop.actualArrivalSeconds !== null) state = 'current';
    return { name: stop.name, halt: stop.halt, at: along(stop.stopBoardMeters), planned, actual, late, state };
  });

  const delay = run.delaySeconds;
  let punctuality = 'Graafikus';
  if (delay >= OnTimeToleranceSeconds) punctuality = `Hilineb ${delayText(delay)}`;
  else if (delay <= -OnTimeToleranceSeconds) punctuality = `Ees ${delayText(delay)}`;
  const passengers = run.passengers;
  return {
    stops: graphStops,
    progress: along(train.frontPositionMeters),
    clock: clock(run.simulationTimeSeconds, true),
    punctuality,
    late: delay >= OnTimeToleranceSeconds,
    onBoard: passengers.onBoard,
    leaving: passengers.leaving,
    waiting: passengers.waiting,
    atStop: passengers.stopIndex >= 0,
  };
}
