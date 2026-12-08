import {
  CallOnSpeedKmh,
  DivergingSpeedKmh,
  distanceAhead,
  layout,
  LineSpeedKmh,
  MovingSpeedKmh,
  RailwaySimulation,
  SignalAspect,
  signalAspectShortName,
  SignalLamp,
  SignalType,
  signalTypeName,
  SignKind,
  TrackSign,
} from '@raudtee/simulation';

/** How far ahead the sign box looks for speed signs and restriction boards. */
export const SignLookaheadMeters = 1500;

/** The next signal as the top box shows it (after the C++ signal popup). */
export interface SignalBox {
  /** "Läbisõidufoor 3", or "Liini lõpp" when no signal is ahead. */
  title: string;
  /** Station signals have two heads (yellow and green, red and yellow), block signals one. */
  station: boolean;
  /** Brightness 0..1 of the upper yellow, green, red and lower yellow lamps. */
  lamps: [number, number, number, number];
  callOnCapable: boolean;
  callOn: number;
  /** The striped marking of the block signal before an entry signal. */
  beforeEntry: boolean;
  /** Number plate lines, e.g. ["A", "1"]. */
  plate: string[];
  aspect: SignalAspect | null;
  aspectName: string;
  distanceMeters: number | null;
  /** The speed the aspect allows: "Vmax", "40 km/h", "20 km/h" or "0 km/h". */
  speed: string;
}

export type SignBoxKind = 'speedLimit' | 'slowDown' | 'dangerStart' | 'dangerEnd';

/** The next speed sign or temporary restriction board ahead. */
export interface SignBox {
  kind: SignBoxKind;
  /** The sign's own text (the speed on a speed limit board). */
  text: string;
  distanceMeters: number;
  /** The speed from the sign on: "60 km/h" or "Vmax". */
  speed: string;
}

/** What the driver must do now, once the sign asking for it has been reached. */
export interface ActionBox {
  instruction: string;
}

export interface HudBoxes {
  signal: SignalBox;
  sign: SignBox | null;
  action: ActionBox | null;
}

const LampOrder = [SignalLamp.UpperYellow, SignalLamp.Green, SignalLamp.Red, SignalLamp.LowerYellow] as const;

/** "A1" -> ["A", "1"]: the letter over the route number, as on the plate. */
const plateLines = (name: string): string[] => {
  const split = name.search(/\d/);
  return split > 0 ? [name.slice(0, split), name.slice(split)] : [name];
};

/**
 * The speed an aspect allows past the signal: none at red, the turnout speed for a diverging
 * route (two yellows), otherwise the line speed. All turnouts of this line are 1/11 ones for
 * 40 km/h; an 80 km/h turnout would show its speed here the same way.
 */
function aspectSpeed(aspect: SignalAspect, callOn: boolean): string {
  if (aspect === SignalAspect.Red) return callOn ? `${CallOnSpeedKmh} km/h` : '0 km/h';
  if (aspect === SignalAspect.TwoYellows || aspect === SignalAspect.TwoYellowsUpperFlashing) return `${DivergingSpeedKmh} km/h`;
  return 'Vmax';
}

function signalBox(run: RailwaySimulation): SignalBox {
  const next = run.nextSignalForPlayer;
  if (!next) {
    return {
      title: 'Liini lõpp',
      station: false,
      lamps: [0, 0, 0, 0],
      callOnCapable: false,
      callOn: 0,
      beforeEntry: false,
      plate: [],
      aspect: null,
      aspectName: 'Ees on liini lõpp',
      distanceMeters: null,
      speed: '0 km/h',
    };
  }
  const index = run.signalStates.indexOf(next);
  const shown = run.lineside.aspect(index);
  const callOn = run.lineside.callOn(index);
  return {
    title: `${signalTypeName(next.signal.type)} ${next.signal.name}`,
    station: next.signal.type !== SignalType.Block,
    lamps: LampOrder.map((lamp) => run.lineside.lampIntensity(index, lamp)) as SignalBox['lamps'],
    callOnCapable: next.signal.callOnCapable,
    callOn: run.lineside.callOnIntensity(index),
    beforeEntry: next.signal.beforeEntry,
    plate: plateLines(next.signal.name),
    aspect: shown,
    aspectName: signalAspectShortName(shown) + (callOn ? ' + KUTSE' : ''),
    distanceMeters: Math.max(0, distanceAhead(run.playerTrain, next.signal.positionMeters)),
    speed: aspectSpeed(shown, callOn),
  };
}

/** The signs ahead of the player's train within `range`, nearest first, with their distances. */
function signsAhead(run: RailwaySimulation, range: number): { sign: TrackSign; distance: number }[] {
  const train = run.playerTrain;
  return run.signs
    .map((sign) => ({ sign, distance: distanceAhead(train, sign.positionMeters) }))
    .filter(({ distance }) => distance > 0 && distance <= range)
    .sort((a, b) => a.distance - b.distance);
}

function signBox(run: RailwaySimulation): SignBox | null {
  const direction = run.playerTrain.direction;
  for (const { sign, distance } of signsAhead(run, SignLookaheadMeters)) {
    const facing = sign.direction === direction;
    if (sign.kind === SignKind.SpeedLimit && facing) {
      const speed = Number(sign.text);
      return { kind: 'speedLimit', text: sign.text, distanceMeters: distance, speed: speed >= LineSpeedKmh ? 'Vmax' : `${speed} km/h` };
    }
    if (sign.kind === SignKind.SlowDownBoard && facing) return { kind: 'slowDown', text: sign.text, distanceMeters: distance, speed: `${sign.text} km/h` };
    // A danger board starts the restriction for its own direction; its back ends it for the other.
    if (sign.kind === SignKind.DangerStart)
      return facing
        ? { kind: 'dangerStart', text: sign.text, distanceMeters: distance, speed: `${sign.text} km/h` }
        : { kind: 'dangerEnd', text: sign.text, distanceMeters: distance, speed: 'Vmax' };
  }
  return null;
}

/** How far back a passed mast sign still asks for its action. */
const ActionMemoryMeters = 2000;

/**
 * The action the last sign passed asks for, shown from the moment the train reaches the sign
 * until it is done: the horn after a whistle board, the doors at a stop, the pantograph down after a lit air gap
 * indicator and up again after "vooluvõttur üles", the traction off through the neutral section.
 */
function actionBox(run: RailwaySimulation): ActionBox | null {
  const train = run.playerTrain;
  if (run.duties.whistleDue) return { instruction: 'Anna vilet' };
  // At a stop: the doors open for the passengers, and shut once they are through.
  const { doors, passengers } = run;
  const last = passengers.stopIndex === run.timetable.stops.length - 1;
  if (passengers.stopIndex >= 0 && train.speedKmh < MovingSpeedKmh) {
    if (doors.closed && !passengers.exchangeDone) return { instruction: 'Ava uksed' };
    if (doors.open && passengers.exchangeDone && !last) return { instruction: 'Sulge uksed' };
  }
  if (!train.electric) return null;
  const d = train.direction;
  let passed: TrackSign | null = null;
  let passedDistance = -Infinity;
  for (const sign of run.signs) {
    if (sign.direction !== d) continue;
    if (sign.kind !== SignKind.PantographDown && sign.kind !== SignKind.PantographUp && sign.kind !== SignKind.NeutralSection) continue;
    const distance = distanceAhead(train, sign.positionMeters);
    if (distance <= 0 && distance > -ActionMemoryMeters && distance > passedDistance) {
      passed = sign;
      passedDistance = distance;
    }
  }
  if (!passed) return null;
  switch (passed.kind) {
    case SignKind.PantographDown:
      return run.airGapIndicatorLit && train.pantographRaised ? { instruction: 'Vooluvõttur alla' } : null;
    case SignKind.PantographUp:
      return train.pantographRaised ? null : { instruction: 'Vooluvõttur üles' };
    default: {
      // Until the pantograph (mid-train) has left the section.
      const pantograph = train.frontPositionMeters - d * train.lengthMeters * 0.5;
      const sectionEnd = d > 0 ? layout.NeutralSectionEndMeters : layout.NeutralSectionStartMeters;
      return (pantograph - sectionEnd) * d > 0 ? null : { instruction: 'Veojõud välja' };
    }
  }
}

/** The three boxes at the top right: the next signal, the next speed sign, the next action. */
export function hudBoxes(run: RailwaySimulation): HudBoxes {
  return { signal: signalBox(run), sign: signBox(run), action: actionBox(run) };
}
