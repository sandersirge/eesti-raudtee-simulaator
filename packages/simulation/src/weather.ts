export enum Weather {
  Clear = 'clear',
  Hazy = 'hazy',
  Overcast = 'overcast',
  Fog = 'fog',
  /** A cold clear morning: hoarfrost on the contact wire makes the pantograph spark. */
  Frost = 'frost',
  /** Rain: wet rails, the grip is poor (worst where leaves lie on the rail). */
  Rain = 'rain',
  /** Falling snow: snow and ice on the rails. */
  Snow = 'snow',
}

export function weatherName(weather: Weather): string {
  switch (weather) {
    case Weather.Clear:
      return 'selge';
    case Weather.Hazy:
      return 'vine';
    case Weather.Overcast:
      return 'pilves';
    case Weather.Fog:
      return 'udu';
    case Weather.Frost:
      return 'härmatis';
    case Weather.Rain:
      return 'vihm';
    case Weather.Snow:
      return 'lumesadu';
  }
}

/** What falls from the sky. */
export enum Precipitation {
  None = 'none',
  Rain = 'rain',
  Snow = 'snow',
}

export function precipitationOf(weather: Weather): Precipitation {
  if (weather === Weather.Rain) return Precipitation.Rain;
  if (weather === Weather.Snow) return Precipitation.Snow;
  return Precipitation.None;
}

/**
 * The most the wheels can pass to the rail before they slip or slide, as an acceleration in
 * m/s^2 (adhesion times g): dry rail is far beyond what the train asks for; wet, frosty or
 * snowy rail is not, and it varies along the line (patches of leaves, shade, ice).
 */
const AdhesionLimits: Record<Weather, number> = {
  [Weather.Clear]: 2.6,
  [Weather.Hazy]: 2.4,
  [Weather.Overcast]: 2.2,
  [Weather.Fog]: 1.5,
  [Weather.Frost]: 1.05,
  [Weather.Rain]: 0.95,
  [Weather.Snow]: 0.8,
};
/** How much the grip varies along the line (a share of the limit either way). */
const AdhesionVariation = 0.3;
/** Length of the patches of better and worse grip. */
const AdhesionPatchMeters = 140;

const hash = (i: number) => {
  const h = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return h - Math.floor(h);
};

/** The adhesion limit (m/s^2) at chainage x in this weather. */
export function adhesionLimit(weather: Weather, x: number): number {
  const u = x / AdhesionPatchMeters;
  const i = Math.floor(u);
  const t = u - i;
  const smooth = t * t * (3 - 2 * t);
  const n = hash(i) + (hash(i + 1) - hash(i)) * smooth; // 0..1
  return AdhesionLimits[weather] * (1 + AdhesionVariation * (2 * n - 1));
}
