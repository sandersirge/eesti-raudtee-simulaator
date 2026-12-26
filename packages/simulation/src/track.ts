// The line as a small network of track segments joined by turnouts, ported from the C++
// simulator (Track.hpp / Track.cpp). Every position is a chainage x in metres along the line;
// tracks that run side by side, like the station loop or the branch, share the chainage and
// differ only in their lateral offset, which is used for drawing.
import { ChainageToleranceMeters } from './constants';
import * as L from './layout';
import { SignalType } from './signal';

export type SegmentId = number;
export type TurnoutId = number;
/** No segment, turnout, signal or route. */
export const NoId = -1;

/** Travel direction along the chainage: +1 eastbound (increasing x), -1 westbound. */
export type Direction = 1 | -1;
export const Eastbound: Direction = 1;
export const Westbound: Direction = -1;

/** Turnout positions by turnout id: false = normal (straight), true = reverse (diverging). */
export type TurnoutPositions = readonly boolean[];
/** Segments a train covers, in travel order; the last one holds the train's front. */
export type TrackPath = readonly SegmentId[];

export interface LateralPoint {
  x: number;
  /** Sideways offset from the main line axis (+z = right in travel direction). */
  z: number;
}

const smoothStep = (t: number): number => t * t * (3 - 2 * t);

export class TrackSegment {
  /** What follows at endX. With a facing turnout, next/nextReverse are its two legs. */
  next: SegmentId = NoId;
  nextReverse: SegmentId = NoId;
  facingTurnout: TurnoutId = NoId;
  /** A trailing turnout passed at endX when merging into next, and the position it needs. */
  trailingTurnout: TurnoutId = NoId;
  trailingNeedsReverse = false;

  constructor(
    readonly name: string,
    readonly startX: number,
    readonly endX: number,
    /** Offset control points, smoothly interpolated. */
    readonly lateral: readonly LateralPoint[],
  ) {}

  lateralAt(x: number): number {
    const points = this.lateral;
    if (points.length === 0) return 0;
    if (x <= points[0].x) return points[0].z;
    for (let i = 0; i + 1 < points.length; ++i) {
      const a = points[i];
      const b = points[i + 1];
      if (x <= b.x) return a.z + (b.z - a.z) * smoothStep((x - a.x) / (b.x - a.x));
    }
    return points[points.length - 1].z;
  }

  /** d(lateral)/dx, for the heading of trains and track on curves. */
  lateralSlopeAt(x: number): number {
    const points = this.lateral;
    for (let i = 0; i + 1 < points.length; ++i) {
      const a = points[i];
      const b = points[i + 1];
      if (x >= a.x && x <= b.x) {
        const t = (x - a.x) / (b.x - a.x);
        return ((b.z - a.z) * 6 * t * (1 - t)) / (b.x - a.x);
      }
    }
    return 0;
  }
}

export interface Turnout {
  name: string;
  /** Position of the switch points. */
  x: number;
  /** Track circuit over the turnout: it may not move while occupied. */
  section: number;
}

export interface SectionRange {
  segment: SegmentId;
  fromX: number;
  toX: number;
}

/** A track circuit: occupied if any vehicle is on any of its ranges. */
export interface TrackSection {
  name: string;
  ranges: SectionRange[];
}

export interface TrackSignal {
  /** Plate text, e.g. "A1" or "3". */
  name: string;
  type: SignalType;
  /** The track the signal stands at. */
  segment: SegmentId;
  positionMeters: number;
  /** Has a white call-on lamp (juhend 6.2). */
  callOnCapable: boolean;
  /** Trains it applies to; it faces them on their right. */
  direction: Direction;
  /**
   * The block signal right before an entry signal: striped mast, and a flashing yellow when the
   * entry signal takes the train to a side track (juhend 9.3).
   */
  beforeEntry: boolean;
}

/** A route the interlocking can set from a station signal by placing turnouts. */
export interface TrackRoute {
  /** E.g. "B1 → liin". */
  name: string;
  /** Index into Track.signals. */
  fromSignal: number;
  /** Turnout and required position (true = reverse). */
  turnouts: readonly (readonly [TurnoutId, boolean])[];
  /** Where the route leads, for displays. */
  destination: string;
  /**
   * Over a diverging turnout: reduced speed (two yellows) until this chainage, a little beyond
   * the last diverging turnout. 0 for straight routes.
   */
  reducedSpeedEndX: number;
  /** The route leads onto the open line between the stations (needs the line's direction). */
  entersLine: boolean;
}

export const isDivergingRoute = (route: TrackRoute): boolean => route.reducedSpeedEndX > 0;

/** Fixed trackside signs (signalisatsioonijuhend chapter 6, punkt 27). */
export enum SignKind {
  SpeedLimit = 'speedLimit', // "piirkiiruse muutumine" (joonis 105)
  Whistle = 'whistle', // "vile andmise koht" (joonis 93)
  StationBoundary = 'stationBoundary', // "jaama piir" (joonis 90)
  StationName = 'stationName',
  KilometrePost = 'kilometrePost',
  FirstCarStop = 'firstCarStop', // "esimese vaguni peatuskoht" (joonis 95)
  FoulingPost = 'foulingPost', // "piirdetulp" (joonis 88)
  CatenaryEnd = 'catenaryEnd', // "kontaktvõrgu lõpp" (joonis 98)
  SlowDownBoard = 'slowDownBoard', // temporary speed restriction warning board (joonis 46-47)
  DangerStart = 'dangerStart', // "ohtliku koha algus" / "lõpp" (joonis 50-51)
  AirGapWarning = 'airGapWarning', // "tähelepanu, õhkvahemik" (joonis 83)
  PantographDown = 'pantographDown', // "vooluvõtturi allalaskmine" indicator (joonis 82)
  PantographUp = 'pantographUp', // "vooluvõttur üles tõsta" (joonis 84)
  NeutralSection = 'neutralSection', // "veomootorid välja"
}

/** Signs of the overhead line that hang on its masts rather than on posts of their own. */
export const onCatenaryMast = (kind: SignKind): boolean =>
  kind === SignKind.AirGapWarning ||
  kind === SignKind.PantographDown ||
  kind === SignKind.PantographUp ||
  kind === SignKind.NeutralSection;

export interface TrackSign {
  kind: SignKind;
  positionMeters: number;
  text: string;
  /** Sideways position; unset = the usual lineside position on the right of the main line. */
  lateralMeters?: number;
  /** Trains the sign is meant for; it faces them (and stands on their right by default). */
  direction: Direction;
}

/** Shunting signal (manöövrifoor, juhend 29.1): white allows shunting, blue forbids it. */
export interface ShuntingSignal {
  name: string;
  positionMeters: number;
  lateralMeters: number;
  direction: Direction;
  /** A low signal on the ground instead of a mast. */
  dwarf: boolean;
}

export interface Station {
  name: string;
  /** Platform extent. */
  startMeters: number;
  endMeters: number;
  /** Where the loop and the island platform lie from track 1: -1 or +1. */
  side: number;
}

/** A halt (ooteplats): a side platform by the main line, without points or signals. */
export interface Halt {
  name: string;
  startMeters: number;
  endMeters: number;
  /** Where the platform lies from the main line: -1 or +1. */
  side: number;
}

/** One piece of a walk along the network, in travel order (toX < fromX when walking westbound). */
export class WalkPiece {
  constructor(
    readonly segment: SegmentId,
    readonly fromX: number,
    readonly toX: number,
    readonly direction: Direction = Eastbound,
  ) {}

  get lowX(): number {
    return this.direction > 0 ? this.fromX : this.toX;
  }
  get highX(): number {
    return this.direction > 0 ? this.toX : this.fromX;
  }
  /** Distance travelled from fromX to x (negative behind the start). */
  distanceTo(x: number): number {
    return (x - this.fromX) * this.direction;
  }
  /** x lies beyond the start, up to and including the end. */
  reaches(x: number): boolean {
    return this.distanceTo(x) > 0 && this.distanceTo(x) <= this.distanceTo(this.toX);
  }
}

export interface WalkEnd {
  /** Reached a buffer stop / the line end. */
  closed: boolean;
  /** Stopped at a trailing turnout set against this track. */
  trailingAgainst: boolean;
  /** Where the walk stopped. */
  x: number;
}

/**
 * Where two tracks that converge or diverge between `from` and `to` are `spacing` apart:
 * returns the chainage and the lateral position midway between them (a fouling point).
 */
export function foulingPoint(
  a: TrackSegment,
  b: TrackSegment,
  from: number,
  to: number,
  spacing: number,
): [number, number] {
  // The gap between the two tracks grows (or shrinks) monotonically over [from, to]: bisect.
  const gap = (x: number) => Math.abs(a.lateralAt(x) - b.lateralAt(x));
  const growing = gap(to) > gap(from);
  let lo = from;
  let hi = to;
  for (let i = 0; i < 40; ++i) {
    const mid = (lo + hi) * 0.5;
    if (gap(mid) < spacing === growing) lo = mid;
    else hi = mid;
  }
  const x = (lo + hi) * 0.5;
  return [x, (a.lateralAt(x) + b.lateralAt(x)) * 0.5];
}

const byPosition = <T extends { positionMeters: number }>(l: T, r: T) => l.positionMeters - r.positionMeters;

export class Track {
  readonly segments: TrackSegment[] = [];
  readonly turnouts: Turnout[];
  readonly sections: TrackSection[];
  readonly routes: TrackRoute[];
  /** Ordered by position along the line. */
  readonly signals: TrackSignal[];
  readonly stations: Station[];
  readonly halts: Halt[];
  /** Ordered by position along the line. */
  readonly shuntingSignals: ShuntingSignal[];
  /** Ordered by position along the line. */
  readonly signs: TrackSign[];
  /** Sections of the open line between the stations (single track, both directions). */
  readonly lineSections: number[] = [];
  /** The section between the western throat and the open line: a train there may be on its way out. */
  readonly lineApproachSections: number[] = [];

  constructor() {
    // Segments: the western stub, Näidisjaam tracks 1 and 2, the eastern throat, the line to
    // Metsaküla with the branch off it, and Metsaküla tracks 1 and 2.
    const s = this.segments;
    s.push(new TrackSegment('pea', L.LineStartMeters, L.Turnout1Meters, [{ x: L.LineStartMeters, z: 0 }])); // 0
    s.push(new TrackSegment('1', L.Turnout1Meters, L.Turnout2Meters, [{ x: L.Turnout1Meters, z: 0 }])); // 1
    s.push(
      new TrackSegment('2', L.Turnout1Meters, L.Turnout2Meters, [
        { x: L.Turnout1Meters, z: 0 },
        { x: L.LoopFullOffsetStartMeters, z: L.LoopOffsetMeters },
        { x: L.LoopFullOffsetEndMeters, z: L.LoopOffsetMeters },
        { x: L.Turnout2Meters, z: 0 },
      ]),
    ); // 2
    s.push(new TrackSegment('idapea', L.Turnout2Meters, L.Turnout3Meters, [{ x: L.Turnout2Meters, z: 0 }])); // 3
    s.push(new TrackSegment('liin', L.Turnout3Meters, L.Turnout4Meters, L.LineCurve.map((p) => ({ ...p })))); // 4
    s.push(
      new TrackSegment('haru', L.Turnout3Meters, L.BranchEndMeters, [
        { x: L.Turnout3Meters, z: 0 },
        { x: L.BranchFullOffsetMeters, z: L.BranchOffsetMeters },
      ]),
    ); // 5
    s.push(new TrackSegment('M1', L.Turnout4Meters, L.TerminusEndMeters, [{ x: L.Turnout4Meters, z: 0 }])); // 6
    s.push(
      new TrackSegment('M2', L.Turnout4Meters, L.TerminusEndMeters, [
        { x: L.Turnout4Meters, z: 0 },
        { x: L.TerminusLoopFullOffsetMeters, z: L.TerminusLoopOffsetMeters },
      ]),
    ); // 7

    s[0].next = 1;
    s[0].nextReverse = 2;
    s[0].facingTurnout = 0;
    s[1].next = 3;
    s[1].trailingTurnout = 1;
    s[1].trailingNeedsReverse = false;
    s[2].next = 3;
    s[2].trailingTurnout = 1;
    s[2].trailingNeedsReverse = true;
    s[3].next = 4;
    s[3].nextReverse = 5;
    s[3].facingTurnout = 2;
    s[4].next = 6;
    s[4].nextReverse = 7;
    s[4].facingTurnout = 3;
    // The branch and both Metsaküla tracks end at buffer stops, and so does the western stub.

    // Track circuits, split at every signal so a train standing at a signal does not occupy the
    // way beyond it. The throat sections cover the turnouts and their fouling areas.
    this.sections = [
      { name: 'pea', ranges: [{ segment: 0, fromX: L.LineStartMeters, toX: L.EntrySignalMeters }] },
      {
        name: '1SP',
        ranges: [
          { segment: 0, fromX: L.EntrySignalMeters, toX: L.Turnout1Meters },
          { segment: 1, fromX: L.Turnout1Meters, toX: L.WestFoulingMeters },
          { segment: 2, fromX: L.Turnout1Meters, toX: L.WestFoulingMeters },
        ],
      },
      { name: '1P', ranges: [{ segment: 1, fromX: L.WestFoulingMeters, toX: L.ExitSignalsMeters }] },
      { name: '2P', ranges: [{ segment: 2, fromX: L.WestFoulingMeters, toX: L.ExitSignalsMeters }] },
      {
        name: 'idapea',
        ranges: [
          { segment: 1, fromX: L.ExitSignalsMeters, toX: L.Turnout2Meters },
          { segment: 2, fromX: L.ExitSignalsMeters, toX: L.Turnout2Meters },
          { segment: 3, fromX: L.Turnout2Meters, toX: L.Turnout3Meters },
        ],
      },
    ];
    // The line: block sections between the signals of both directions.
    const cuts = [
      L.Turnout3Meters,
      L.WestEntrySignalsMeters,
      L.TerminusEntrySignalMeters,
      ...L.EastboundBlockSignals,
      ...L.WestboundBlockSignals,
    ].sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; ++i) {
      this.sections.push({ name: `L${i + 1}`, ranges: [{ segment: 4, fromX: cuts[i], toX: cuts[i + 1] }] });
      // Beyond the westbound entry signal: the open line between the stations.
      (i > 0 ? this.lineSections : this.lineApproachSections).push(this.sections.length - 1);
    }
    this.sections.push({ name: 'H1', ranges: [{ segment: 5, fromX: L.Turnout3Meters, toX: L.WestEntrySignalsMeters }] });
    this.sections.push({ name: 'H2', ranges: [{ segment: 5, fromX: L.WestEntrySignalsMeters, toX: L.BranchEndMeters }] });
    const terminusThroat = this.sections.length;
    this.sections.push({
      name: 'MSP',
      ranges: [
        { segment: 4, fromX: L.TerminusEntrySignalMeters, toX: L.Turnout4Meters },
        { segment: 6, fromX: L.Turnout4Meters, toX: L.TerminusExitSignalsMeters },
        { segment: 7, fromX: L.Turnout4Meters, toX: L.TerminusExitSignalsMeters },
      ],
    });
    this.sections.push({ name: 'M1P', ranges: [{ segment: 6, fromX: L.TerminusExitSignalsMeters, toX: L.TerminusEndMeters }] });
    this.sections.push({ name: 'M2P', ranges: [{ segment: 7, fromX: L.TerminusExitSignalsMeters, toX: L.TerminusEndMeters }] });

    this.turnouts = [
      { name: '1', x: L.Turnout1Meters, section: 1 },
      { name: '2', x: L.Turnout2Meters, section: 4 },
      { name: '3', x: L.Turnout3Meters, section: 4 },
      { name: '4', x: L.Turnout4Meters, section: terminusThroat },
    ];

    // Signals, ordered along the line (juhend 4.3): entry signals carry their direction's letter,
    // exit signals the letter and their track number, block signals a number counting down by
    // two towards the entry signal ahead (odd eastbound, even westbound).
    const odd = L.OddDirectionLetter;
    const even = L.EvenDirectionLetter;
    const signal = (
      name: string,
      type: SignalType,
      segment: SegmentId,
      positionMeters: number,
      callOnCapable: boolean,
      direction: Direction,
      beforeEntry = false,
    ): TrackSignal => ({ name, type, segment, positionMeters, callOnCapable, direction, beforeEntry });
    this.signals = [
      signal(odd, SignalType.Entry, 0, L.EntrySignalMeters, true, Eastbound),
      signal(even + '1', SignalType.Exit, 1, L.WestExitSignalsMeters, true, Westbound),
      signal(even + '2', SignalType.Exit, 2, L.WestExitSignalsMeters, true, Westbound),
      signal(odd + '1', SignalType.Exit, 1, L.ExitSignalsMeters, true, Eastbound),
      signal(odd + '2', SignalType.Exit, 2, L.ExitSignalsMeters, true, Eastbound),
      signal(even, SignalType.Entry, 4, L.WestEntrySignalsMeters, true, Westbound),
      signal(even + L.BranchEntrySuffix, SignalType.Entry, 5, L.WestEntrySignalsMeters, true, Westbound),
    ];
    L.EastboundBlockSignals.forEach((x, i) =>
      this.signals.push(signal(String(2 * i + 1), SignalType.Block, 4, x, false, Eastbound, i === 0)),
    );
    L.WestboundBlockSignals.forEach((x, i) =>
      this.signals.push(signal(String(2 * i + 2), SignalType.Block, 4, x, false, Westbound, i === 0)),
    );
    this.signals.push(signal(odd, SignalType.Entry, 4, L.TerminusEntrySignalMeters, true, Eastbound));
    this.signals.push(signal(even + '1', SignalType.Exit, 6, L.TerminusExitSignalsMeters, true, Westbound));
    this.signals.push(signal(even + '2', SignalType.Exit, 7, L.TerminusExitSignalsMeters, true, Westbound));
    this.signals.sort(byPosition); // stable, like std::stable_sort
    // Names repeat between the stations: look signals up by name and position.
    const signalAt = (name: string, x: number): number => {
      const index = this.signals.findIndex((sg) => sg.name === name && Math.abs(sg.positionMeters - x) < 1);
      if (index < 0) throw new Error(`No signal ${name}`);
      return index;
    };
    const bh = even + L.BranchEntrySuffix;

    // Routes the interlocking can set; for each signal the straight one first. Diverging routes
    // (two yellows) are run at reduced speed until a little past their last diverging turnout.
    const clear = L.DivergingClearanceMeters;
    const route = (
      name: string,
      fromSignal: number,
      turnouts: (readonly [TurnoutId, boolean])[],
      destination: string,
      reducedSpeedEndX: number,
      entersLine = false,
    ): TrackRoute => ({ name, fromSignal, turnouts, destination, reducedSpeedEndX, entersLine });
    const a = signalAt(odd, L.EntrySignalMeters);
    const a1 = signalAt(odd + '1', L.ExitSignalsMeters);
    const a2 = signalAt(odd + '2', L.ExitSignalsMeters);
    const b1 = signalAt(even + '1', L.WestExitSignalsMeters);
    const b2 = signalAt(even + '2', L.WestExitSignalsMeters);
    const b = signalAt(even, L.WestEntrySignalsMeters);
    const bhSignal = signalAt(bh, L.WestEntrySignalsMeters);
    const ma = signalAt(odd, L.TerminusEntrySignalMeters);
    const mb1 = signalAt(even + '1', L.TerminusExitSignalsMeters);
    const mb2 = signalAt(even + '2', L.TerminusExitSignalsMeters);
    this.routes = [
      // Näidisjaam
      route(`${odd} → tee 1`, a, [[0, false]], 'tee 1', 0),
      route(`${odd} → tee 2`, a, [[0, true]], 'tee 2', L.Turnout1Meters + clear),
      route(`${odd}1 → liin`, a1, [[1, false], [2, false]], 'Metsaküla', 0, true),
      route(`${odd}1 → haru`, a1, [[1, false], [2, true]], 'haruliin', L.Turnout3Meters + clear),
      route(`${odd}2 → liin`, a2, [[1, true], [2, false]], 'Metsaküla', L.Turnout2Meters + clear, true),
      route(`${odd}2 → haru`, a2, [[1, true], [2, true]], 'haruliin', L.Turnout3Meters + clear),
      route(`${even}1 → pea`, b1, [[0, false]], 'lääneots', 0),
      route(`${even}2 → pea`, b2, [[0, true]], 'lääneots', L.Turnout1Meters - clear),
      route(`${even} → tee 1`, b, [[2, false], [1, false]], 'tee 1', 0),
      route(`${even} → tee 2`, b, [[2, false], [1, true]], 'tee 2', L.Turnout2Meters - clear),
      route(`${bh} → tee 1`, bhSignal, [[2, true], [1, false]], 'tee 1', L.Turnout3Meters - clear),
      route(`${bh} → tee 2`, bhSignal, [[2, true], [1, true]], 'tee 2', L.Turnout2Meters - clear),
      // Metsaküla
      route(`${odd} → Metsaküla tee 1`, ma, [[3, false]], 'Metsaküla tee 1', 0),
      route(`${odd} → Metsaküla tee 2`, ma, [[3, true]], 'Metsaküla tee 2', L.Turnout4Meters + clear),
      route(`${even}1 → liin`, mb1, [[3, false]], 'Näidisjaam', 0, true),
      route(`${even}2 → liin`, mb2, [[3, true]], 'Näidisjaam', L.Turnout4Meters - clear, true),
    ];

    this.stations = [
      { name: 'Näidisjaam', startMeters: L.PlatformStartMeters, endMeters: L.PlatformEndMeters, side: -1 },
      { name: 'Metsaküla', startMeters: L.TerminusPlatformStartMeters, endMeters: L.TerminusPlatformEndMeters, side: 1 },
    ];
    this.halts = [
      { name: L.HaltName, startMeters: L.HaltPlatformStartMeters, endMeters: L.HaltPlatformEndMeters, side: L.HaltSide },
    ];

    // Signs (juhend p 27). Without an explicit lateral position a sign stands on the right of
    // the main line in its direction.
    const sign = (
      kind: SignKind,
      positionMeters: number,
      text: string,
      lateralMeters?: number,
      direction: Direction = Eastbound,
    ): TrackSign => ({ kind, positionMeters, text, lateralMeters, direction });
    const stopBoard = 'ESIMESE\nVAGUNI\nPEATUSKOHT';
    const catenaryEnd = 'KONTAKTVÕRGU\nLÕPP';
    const fromTrack = L.PlatformSignFromTrackMeters;
    const airGapWarningEast = L.AirGapStartMeters - L.AirGapIndicatorBeforeMeters - L.AirGapWarningBeforeIndicatorMeters;
    const airGapWarningWest = L.AirGapEndMeters + L.AirGapIndicatorBeforeMeters + L.AirGapWarningBeforeIndicatorMeters;
    const catenaryEndBeforeTerminus = L.TerminusEndMeters - L.CatenaryEndSignBeforeEndMeters;
    this.signs = [
      sign(SignKind.StationName, L.StationNameBoardWestMeters, 'Näidisjaam'),
      sign(SignKind.StationName, L.StationNameBoardEastMeters, 'Näidisjaam'),
      sign(SignKind.StationName, L.TerminusNameBoardWestMeters, 'Metsaküla'),
      sign(SignKind.StationName, L.TerminusNameBoardEastMeters, 'Metsaküla'),
      sign(SignKind.FirstCarStop, L.FirstCarStopMeters, stopBoard, -fromTrack),
      sign(SignKind.FirstCarStop, L.FirstCarStopMeters, stopBoard, L.LoopOffsetMeters + fromTrack),
      sign(SignKind.FirstCarStop, L.WestFirstCarStopMeters, stopBoard, -fromTrack, Westbound),
      sign(SignKind.FirstCarStop, L.WestFirstCarStopMeters, stopBoard, L.LoopOffsetMeters + fromTrack, Westbound),
      sign(SignKind.FirstCarStop, L.TerminusFirstCarStopMeters, stopBoard, fromTrack),
      sign(SignKind.FirstCarStop, L.TerminusFirstCarStopMeters, stopBoard, L.TerminusLoopOffsetMeters - fromTrack),
      // Näidisjaam's eastern boundary stands opposite the branch, which leaves on the other side.
      sign(SignKind.StationBoundary, L.StationBoundarySignMeters, 'JAAMA\nPIIR', -L.LinesideOffsetMeters),
      sign(SignKind.StationBoundary, L.TerminusBoundarySignMeters, 'JAAMA\nPIIR'),
      sign(SignKind.SpeedLimit, L.LineSpeedSignMeters, '120'), // matches LineSpeedKmh
      sign(SignKind.SpeedLimit, L.WestLineSpeedSignMeters, '120', undefined, Westbound),
      sign(SignKind.Whistle, L.WhistleSignMeters, 'vile'),
      sign(SignKind.Whistle, L.WestWhistleSignMeters, 'vile', undefined, Westbound),
      // Whistle boards before the level crossing (juhend 27.7.1).
      sign(SignKind.Whistle, L.LevelCrossingMeters - L.CrossingWhistleBeforeMeters, 'vile'),
      sign(SignKind.Whistle, L.LevelCrossingMeters + L.CrossingWhistleBeforeMeters, 'vile', undefined, Westbound),
      // Air gap signs, both directions (joonis 85).
      sign(SignKind.AirGapWarning, airGapWarningEast, 'tähelepanu, õhkvahemik'),
      sign(SignKind.PantographDown, L.AirGapStartMeters - L.AirGapIndicatorBeforeMeters, 'vooluvõtturi allalaskmine'),
      sign(SignKind.PantographUp, L.AirGapEndMeters + L.PantographUpAfterMeters, 'vooluvõttur üles tõsta'),
      sign(SignKind.AirGapWarning, airGapWarningWest, 'tähelepanu, õhkvahemik', undefined, Westbound),
      sign(
        SignKind.PantographDown,
        L.AirGapEndMeters + L.AirGapIndicatorBeforeMeters,
        'vooluvõtturi allalaskmine',
        undefined,
        Westbound,
      ),
      sign(SignKind.PantographUp, L.AirGapStartMeters - L.PantographUpAfterMeters, 'vooluvõttur üles tõsta', undefined, Westbound),
      // Neutral section signs, both directions.
      sign(SignKind.NeutralSection, L.NeutralSectionStartMeters - L.NeutralSectionSignBeforeMeters, 'veomootorid välja'),
      sign(
        SignKind.NeutralSection,
        L.NeutralSectionEndMeters + L.NeutralSectionSignBeforeMeters,
        'veomootorid välja',
        undefined,
        Westbound,
      ),
      sign(SignKind.CatenaryEnd, L.LineStartMeters + L.CatenaryEndSignBeforeEndMeters, catenaryEnd, 0, Westbound),
      sign(SignKind.CatenaryEnd, L.BranchEndMeters - L.CatenaryEndSignBeforeEndMeters, catenaryEnd, L.BranchOffsetMeters),
      sign(SignKind.CatenaryEnd, catenaryEndBeforeTerminus, catenaryEnd, 0),
      sign(SignKind.CatenaryEnd, catenaryEndBeforeTerminus, catenaryEnd, L.TerminusLoopOffsetMeters),
    ];
    // The halt: name boards and a stop board for each direction on its platform.
    for (const halt of this.halts) {
      const onPlatform = (x: number) => this.mainLineLateralAt(x) + halt.side * fromTrack;
      this.signs.push(sign(SignKind.StationName, L.HaltNameBoardWestMeters, halt.name));
      this.signs.push(sign(SignKind.StationName, L.HaltNameBoardEastMeters, halt.name));
      this.signs.push(sign(SignKind.FirstCarStop, L.HaltFirstCarStopMeters, stopBoard, onPlatform(L.HaltFirstCarStopMeters)));
      this.signs.push(
        sign(SignKind.FirstCarStop, L.HaltWestFirstCarStopMeters, stopBoard, onPlatform(L.HaltWestFirstCarStopMeters), Westbound),
      );
    }
    for (let x = L.FirstKilometrePostMeters; x < L.TerminusEndMeters; x += 1000) {
      const lateral = this.mainLineLateralAt(x) + L.KilometrePostOffsetMeters;
      this.signs.push(sign(SignKind.KilometrePost, x, String(Math.trunc(x / 1000)), lateral));
    }
    // Fouling posts where the side tracks leave and rejoin.
    const fouling: [number, number, number, number][] = [
      [1, 2, L.Turnout1Meters, L.LoopFullOffsetStartMeters],
      [1, 2, L.LoopFullOffsetEndMeters, L.Turnout2Meters],
      [4, 5, L.Turnout3Meters, L.BranchFullOffsetMeters],
      [6, 7, L.Turnout4Meters, L.TerminusLoopFullOffsetMeters],
    ];
    for (const [first, second, from, to] of fouling) {
      const [x, z] = foulingPoint(s[first], s[second], from, to, L.FoulingPostTrackSpacingMeters);
      this.signs.push(sign(SignKind.FoulingPost, x, 'piirdetulp', z));
    }
    this.signs.sort(byPosition);
    // Shunting signals at Metsaküla's dead ends, on the right of westbound movements.
    this.shuntingSignals = [
      {
        name: 'M1',
        positionMeters: L.ShuntingSignalsMeters,
        lateralMeters: -L.LinesideOffsetMeters,
        direction: Westbound,
        dwarf: false,
      },
      {
        name: 'M2',
        positionMeters: L.ShuntingSignalsMeters,
        lateralMeters: L.TerminusLoopOffsetMeters - L.DwarfSignalOffsetMeters,
        direction: Westbound,
        dwarf: true,
      },
    ];
    this.validate();
  }

  /** Chainage of the far end of the line (the terminus buffer stops). */
  get lengthMeters(): number {
    return Math.max(0, ...this.segments.map((segment) => segment.endX));
  }

  /** Lateral position of the main line axis at x (the line curves between the stations). */
  mainLineLateralAt(x: number): number {
    for (const segment of this.segments) {
      if (segment.name === 'liin' && x >= segment.startX && x <= segment.endX) return segment.lateralAt(x);
    }
    return 0;
  }

  /** Where a sign stands sideways. */
  signLateral(sign: TrackSign): number {
    if (sign.lateralMeters !== undefined) return sign.lateralMeters;
    if (onCatenaryMast(sign.kind)) return this.mainLineLateralAt(sign.positionMeters) - L.CatenaryMastOffsetMeters;
    return this.mainLineLateralAt(sign.positionMeters) + sign.direction * L.LinesideOffsetMeters;
  }

  segmentNamed(name: string): SegmentId {
    const index = this.segments.findIndex((segment) => segment.name === name);
    if (index < 0) throw new Error(`No track segment named ${name}`);
    return index;
  }

  /** Segment that follows `segment` at its end for these turnout positions (NoId: buffer stop). */
  following(segment: SegmentId, turnouts: TurnoutPositions): SegmentId {
    const s = this.segments[segment];
    if (s.facingTurnout !== NoId && turnouts[s.facingTurnout]) return s.nextReverse;
    return s.next;
  }

  /** False if a trailing turnout at the end of `segment` is set against it. */
  canLeaveForward(segment: SegmentId, turnouts: TurnoutPositions): boolean {
    const s = this.segments[segment];
    if (s.trailingTurnout === NoId) return true;
    return (turnouts[s.trailingTurnout] ?? false) === s.trailingNeedsReverse;
  }

  /** The same as following() for westbound travel, at the segment's start. */
  preceding(segment: SegmentId, turnouts: TurnoutPositions): SegmentId {
    // Westbound out of a segment: back into the segment(s) leading into it. Several of them
    // means a turnout that trails eastbound and so faces westbound: its position decides.
    let found = NoId;
    this.segments.forEach((s, p) => {
      if (s.next !== segment && s.nextReverse !== segment) return;
      if (s.trailingTurnout !== NoId && (turnouts[s.trailingTurnout] ?? false) !== s.trailingNeedsReverse) return;
      found = p;
    });
    return found;
  }

  canLeaveBackward(segment: SegmentId, turnouts: TurnoutPositions): boolean {
    // Westbound over a turnout that faces eastbound: it trails, and must be set for this leg.
    for (const s of this.segments) {
      if (s.facingTurnout !== NoId && (s.next === segment || s.nextReverse === segment)) {
        return (turnouts[s.facingTurnout] ?? false) === (s.nextReverse === segment);
      }
    }
    return true;
  }

  next(segment: SegmentId, turnouts: TurnoutPositions, direction: Direction): SegmentId {
    return direction > 0 ? this.following(segment, turnouts) : this.preceding(segment, turnouts);
  }

  canLeave(segment: SegmentId, turnouts: TurnoutPositions, direction: Direction = Eastbound): boolean {
    return direction > 0 ? this.canLeaveForward(segment, turnouts) : this.canLeaveBackward(segment, turnouts);
  }

  /** The segment of `path` holding chainage x (the later one at a joint), or NoId. */
  segmentAt(path: TrackPath, x: number): SegmentId {
    if (path.length === 0) return NoId;
    for (let i = path.length - 1; i >= 0; --i) {
      const s = this.segments[path[i]];
      if (x >= s.startX && x <= s.endX) return path[i];
    }
    // Beyond the path: the nearer end of it.
    const gap = (id: SegmentId) => Math.max(0, this.segments[id].startX - x, x - this.segments[id].endX);
    const last = path[path.length - 1];
    return gap(last) <= gap(path[0]) ? last : path[0];
  }

  lateralAt(path: TrackPath, x: number): number {
    const s = this.segmentAt(path, x);
    return s === NoId ? 0 : this.segments[s].lateralAt(x);
  }

  lateralSlopeAt(path: TrackPath, x: number): number {
    const s = this.segmentAt(path, x);
    return s === NoId ? 0 : this.segments[s].lateralSlopeAt(x);
  }

  /**
   * Walks ahead from (segment, x) in `direction`, following the turnouts, calling visit for each
   * piece until visit returns false, the walk has covered maxDistance, or it reaches a closed end.
   */
  walk(
    segment: SegmentId,
    x: number,
    turnouts: TurnoutPositions,
    visit: (piece: WalkPiece) => boolean,
    maxDistance = 1e9,
    direction: Direction = Eastbound,
  ): WalkEnd {
    const d = direction;
    const end: WalkEnd = { closed: false, trailingAgainst: false, x: 0 };
    let travelled = 0;
    let from = x;
    let current = segment;
    while (current !== NoId) {
      const s = this.segments[current];
      let to = direction > 0 ? s.endX : s.startX;
      const limited = travelled + (to - from) * d >= maxDistance;
      if (limited) to = from + (maxDistance - travelled) * d;
      end.x = to;
      if ((to - from) * d > 0 && !visit(new WalkPiece(current, from, to, direction))) return end;
      if (limited) return end;
      travelled += (to - from) * d;
      if (!this.canLeave(current, turnouts, direction)) {
        end.trailingAgainst = true;
        return end;
      }
      const following = this.next(current, turnouts, direction);
      if (following === NoId) {
        end.closed = true;
        return end;
      }
      current = following;
      from = direction > 0 ? this.segments[current].startX : this.segments[current].endX;
    }
    return end;
  }

  private validate(): void {
    const tolerance = ChainageToleranceMeters;
    for (const s of this.segments) {
      if (s.endX <= s.startX) throw new Error(`Segment ${s.name} has no length`);
      for (const next of [s.next, s.nextReverse]) {
        if (next !== NoId && (next >= this.segments.length || Math.abs(this.segments[next].startX - s.endX) > tolerance)) {
          throw new Error(`Segment ${s.name} does not connect to its follower`);
        }
      }
    }
    for (const section of this.sections) {
      for (const range of section.ranges) {
        const s = this.segments[range.segment];
        if (!s || range.fromX < s.startX - tolerance || range.toX > s.endX + tolerance) {
          throw new Error(`Section ${section.name} lies outside its segment`);
        }
      }
    }
    for (const turnout of this.turnouts) {
      if (turnout.section >= this.sections.length) throw new Error(`Turnout ${turnout.name} has no section`);
    }
    for (const route of this.routes) {
      const from = this.signals[route.fromSignal];
      if (!from || from.type === SignalType.Block) throw new Error(`Route ${route.name} must start at a station signal`);
      for (const [turnout] of route.turnouts) {
        if (turnout >= this.turnouts.length) throw new Error(`Route ${route.name} uses a missing turnout`);
      }
    }
    let previous = -1;
    for (const signal of this.signals) {
      const s = this.segments[signal.segment];
      if (!s) throw new Error(`Signal ${signal.name} stands on a missing segment`);
      if (signal.positionMeters <= s.startX || signal.positionMeters >= s.endX) {
        throw new Error(`Signal ${signal.name} is not inside its segment`);
      }
      if (signal.positionMeters < previous) throw new Error('Signals must be ordered along the line');
      previous = signal.positionMeters;
    }
    previous = -1;
    for (const sign of this.signs) {
      if (sign.positionMeters < previous || sign.positionMeters > this.lengthMeters) {
        throw new Error(`Sign "${sign.text}" is out of order or beyond the line end`);
      }
      previous = sign.positionMeters;
    }
  }
}
