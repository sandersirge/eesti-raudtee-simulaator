import { DriverRecord, LeafPatch, SimulationOptions, Weather } from '@raudtee/simulation';
import { SimulationService } from '../simulation/simulation.service';

/**
 * Debug aids from the address: ?seed=<n> replays a run, ?scenario=<0-3> picks the start, ?plain=1
 * gives the plain demo run, ?weather=<clear|hazy|overcast|fog|frost|rain|snow> sets the
 * weather, ?hour=<0-24> the time of day, ?at=<metres> starts the train there, ?view=cab in the cab,
 * ?airgap=1 switches the air gap indicator on, ?stall=<seconds> stalls a car on the level
 * crossing, ?score=1 shows the score sheet, ?leaves=1 puts autumn leaves on the rail.
 */
export interface DebugOptions {
  /** Kept for the first run only (N gives a new random run with the same scenario and kind). */
  run: SimulationOptions;
  weather: Weather | null;
  hour: number | null;
  atMeters: number | null;
  airGapLit: boolean;
  stallSeconds: number | null;
  showScore: boolean;
  cabView: boolean;
  leaves: boolean;
}

const positive = (value: string | null): number | null => {
  const n = Number(value);
  return value !== null && n > 0 ? n : null;
};

export function parseDebugOptions(search: string): DebugOptions {
  const params = new URLSearchParams(search);
  const scenario = Number(params.get('scenario') ?? NaN);
  const weather = params.get('weather') as Weather | null;
  const hour = params.get('hour');
  return {
    run: {
      seed: positive(params.get('seed')) ?? undefined,
      scenario: Number.isInteger(scenario) ? scenario : undefined,
      randomize: params.get('plain') !== '1',
    },
    weather: weather && Object.values(Weather).includes(weather) ? weather : null,
    hour: hour !== null && Number.isFinite(Number(hour)) ? Number(hour) : null,
    atMeters: positive(params.get('at')),
    airGapLit: params.get('airgap') === '1',
    stallSeconds: positive(params.get('stall')),
    showScore: params.get('score') === '1',
    cabView: params.get('view') === 'cab',
    leaves: params.get('leaves') === '1',
  };
}

/** Leaf patches for ?leaves=1: one just past the start, more down the line. */
const DebugLeafPatches: readonly LeafPatch[] = [
  { fromX: 1000, toX: 1120 },
  { fromX: 3000, toX: 3150 },
  { fromX: 6200, toX: 6260 },
];

/** A sample record for the score sheet capture. */
const SampleRecord: Partial<DriverRecord> = { missedWhistles: 1, stopErrorMeters: 3.4, arrivalDelaySeconds: 95 };

/** Starts the first run as the options ask. */
export function startDebugRun(simulation: SimulationService, options: DebugOptions): void {
  simulation.newRun(options.run);
  if (options.weather) simulation.setWeather(options.weather);
  if (options.hour !== null) simulation.setHour(options.hour);
  if (options.leaves) simulation.setLeafPatches(DebugLeafPatches);
  if (options.atMeters !== null) simulation.placeAt(options.atMeters);
  if (options.airGapLit) simulation.setAirGapLit(true);
  if (options.stallSeconds !== null) simulation.blockLevelCrossing(options.stallSeconds);
  if (options.showScore) simulation.finishRun(SampleRecord);
}
