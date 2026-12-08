import { Weather } from '@raudtee/simulation';

/** How light it is at an hour of the day (a simple sun over Estonia, sunrise about 6, sunset about 18). */
export interface Daylight {
  /** The sun's height: 1 at noon, 0 at sunrise and sunset, -1 at midnight. */
  elevation: number;
  /** 0 in the dark of night, 1 by day. */
  light: number;
  /** 1 at sunrise and sunset (the low sun's warm light), 0 otherwise. */
  dusk: number;
  /** Where the sun stands (radians round the sky, from the east at sunrise). */
  azimuth: number;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Dim days let less light through. */
const WeatherLight: Record<Weather, number> = {
  [Weather.Clear]: 1,
  [Weather.Hazy]: 0.95,
  [Weather.Overcast]: 0.8,
  [Weather.Fog]: 0.75,
  [Weather.Frost]: 1,
  [Weather.Rain]: 0.65,
  [Weather.Snow]: 0.75,
};

export function daylight(hour: number, weather: Weather): Daylight {
  const elevation = Math.sin(((hour - 6) / 12) * Math.PI);
  const light = smoothstep(-0.14, 0.32, elevation) * WeatherLight[weather];
  const dusk = Math.max(0, 1 - Math.abs(elevation - 0.04) / 0.22) * (weather === Weather.Clear || weather === Weather.Frost ? 1 : 0.4);
  return { elevation, light, dusk, azimuth: ((hour - 6) / 12) * Math.PI };
}

/** 0 by day, 1 at night: how much lamps and headlights matter. */
export const darkness = (hour: number, weather: Weather) => 1 - Math.min(1, daylight(hour, weather).light / 0.6);
