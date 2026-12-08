// Ported from the C++ signalling tests (aspects, routes, interlocking, train protection, call-on,
// line direction, lineside display, vigilance device).
import { describe, expect, it } from 'vitest';
import { BlockSignalling, SignalClearance, SignalState } from './block-signalling';
import * as C from './constants';
import { Interlocking, RouteRequest } from './interlocking';
import * as layout from './layout';
import { LinesideDisplay } from './lineside-display';
import { SignalAspect, SignalLamp, SignalType } from './signal';
import { Direction, Eastbound, NoId, Track, TrackPath, TrackSignal, TurnoutPositions, Westbound } from './track';
import { Train } from './train';
import { brakingCurveSpeedKmh, CabAspect, TrainProtection } from './train-protection';

const track = new Track();

// Positions of the signals used below.
const AtNaidisjaam = layout.EntrySignalMeters; // A (eastbound entry)
const WestExits = layout.WestExitSignalsMeters; // B1, B2
const EastExits = layout.ExitSignalsMeters; // A1, A2
const WestEntries = layout.WestEntrySignalsMeters; // B, BH
const AtMetsakula = layout.TerminusEntrySignalMeters; // A (eastbound entry)
const TerminusExits = layout.TerminusExitSignalsMeters; // B1, B2

const sig = (name: string, x: number): number => {
  const i = track.signals.findIndex((s) => s.name === name && Math.abs(s.positionMeters - x) < 0.5);
  if (i < 0) throw new Error(`No signal ${name} at ${x}`);
  return i;
};

const route = (name: string): number => {
  const i = track.routes.findIndex((r) => r.name === name);
  if (i < 0) throw new Error(`No route ${name}`);
  return i;
};

const section = (name: string): number => {
  const i = track.sections.findIndex((s) => s.name === name);
  if (i < 0) throw new Error(`No section ${name}`);
  return i;
};

/** The track circuit covering chainage x on a segment. */
const sectionAt = (segment: string, x: number): number => {
  const id = track.segmentNamed(segment);
  const i = track.sections.findIndex((s) => s.ranges.some((r) => r.segment === id && r.fromX < x && x < r.toX));
  if (i < 0) throw new Error(`No section at ${segment} ${x}`);
  return i;
};

const occupied = (...sections: number[]): boolean[] => {
  const result = track.sections.map(() => false);
  for (const s of sections) result[s] = true;
  return result;
};

/** Turnouts 1-4 (ids 0-3): false = normal (straight), true = reverse. */
const turnouts = (t1 = false, t2 = false, t3 = false, t4 = false): boolean[] => [t1, t2, t3, t4];

const aspect = (signalling: BlockSignalling, name: string, x: number): SignalAspect =>
  signalling.states[sig(name, x)].aspect;

/** What the interlocking allows at each signal (as the simulation passes it on). */
const clearances = (interlocking: Interlocking): SignalClearance[] =>
  track.signals.map((_, i) => {
    const r = interlocking.clearedRouteFrom(i);
    if (r === NoId) return { cleared: false, diverging: false, reducedSpeedEndX: 0 };
    const reducedSpeedEndX = track.routes[r].reducedSpeedEndX;
    return { cleared: true, diverging: reducedSpeedEndX > 0, reducedSpeedEndX };
  });

const noClearance = (): SignalClearance => ({ cleared: false, diverging: false, reducedSpeedEndX: 0 });

/** A train at `front` moving at roughly `speedKmh` (built up without moving it). */
const trainAt = (front: number, speedKmh: number, direction: Direction = Eastbound): Train => {
  const train = new Train('Test', front, 54, C.LineSpeedKmh, direction);
  while (train.speedKmh < speedKmh) train.update(0.05, { tractionNotch: 4, brakeNotch: 0 });
  return train;
};

const standing = (front: number): Train => new Train('Test', front, 54, C.LineSpeedKmh);

const controls = (tractionNotch: number, brakeNotch: number) => ({ tractionNotch, brakeNotch });

const freshState = (signal: TrackSignal): SignalState => ({
  signal,
  aspect: SignalAspect.Red,
  callOn: false,
  dark: false,
  nextSignal: NoId,
  routeBlocked: false,
  reducedSpeedEndX: 0,
});

/** Runs the lineside display for `seconds` in small steps; returns the new time. */
const runLineside = (
  display: LinesideDisplay,
  time: number,
  seconds: number,
  interlocking: Interlocking,
  signals: readonly SignalState[],
  positions: TurnoutPositions,
): number => {
  const step = 0.02;
  for (let t = 0; t < seconds - step * 0.5; t += step) {
    time += step;
    display.update(step, time, track, interlocking, signals, positions);
  }
  return time;
};

const onSegment = (name: string): TrackPath => [track.segmentNamed(name)];

describe('block signal aspects', () => {
  it('follow juhend 9.1 eastbound', () => {
    const signalling = new BlockSignalling(track);

    // Everything free, turnouts normal: main route green up to Metsaküla's entry signal, which
    // shows yellow before the closed end of its track 1. A2's route needs turnout 2 reversed.
    signalling.update(occupied(), turnouts());
    expect(aspect(signalling, 'A1', EastExits)).toBe(SignalAspect.Green);
    expect(aspect(signalling, '15', 1500)).toBe(SignalAspect.Green);
    expect(aspect(signalling, '13', 2500)).toBe(SignalAspect.Green);
    expect(aspect(signalling, '11', 3500)).toBe(SignalAspect.Green);
    expect(aspect(signalling, '1', 8500)).toBe(SignalAspect.Green);
    expect(aspect(signalling, 'A', AtMetsakula)).toBe(SignalAspect.Yellow);
    expect(aspect(signalling, 'A2', EastExits)).toBe(SignalAspect.Red);
    expect(signalling.states[sig('A2', EastExits)].routeBlocked).toBe(true);
    expect(signalling.states[sig('A1', EastExits)].nextSignal).toBe(sig('15', 1500)); // B (westbound) is not on its way
    expect(signalling.states[sig('1', 8500)].nextSignal).toBe(sig('A', AtMetsakula));
    expect(signalling.states[sig('A', AtMetsakula)].nextSignal).toBe(NoId);

    // Occupied blocks turn the signal in front red and the one before yellow.
    signalling.update(occupied(sectionAt('liin', 8800)), turnouts());
    expect(aspect(signalling, '1', 8500)).toBe(SignalAspect.Red);
    expect(aspect(signalling, '3', 7500)).toBe(SignalAspect.Yellow);
    expect(aspect(signalling, '13', 2500)).toBe(SignalAspect.Green);
    signalling.update(occupied(sectionAt('liin', 9300)), turnouts()); // the block reaches up to A
    expect(aspect(signalling, '1', 8500)).toBe(SignalAspect.Red);
    signalling.update(occupied(section('MSP')), turnouts());
    expect(aspect(signalling, 'A', AtMetsakula)).toBe(SignalAspect.Red);
    expect(aspect(signalling, '1', 8500)).toBe(SignalAspect.Yellow);
    expect(aspect(signalling, '3', 7500)).toBe(SignalAspect.Green);
    signalling.update(occupied(sectionAt('liin', 1750)), turnouts());
    expect(aspect(signalling, '15', 1500)).toBe(SignalAspect.Red);
    expect(aspect(signalling, 'A1', EastExits)).toBe(SignalAspect.Yellow);
    signalling.update(occupied(sectionAt('liin', 1300)), turnouts());
    expect(aspect(signalling, 'A1', EastExits)).toBe(SignalAspect.Red);
    signalling.update(occupied(section('idapea')), turnouts());
    expect(aspect(signalling, 'A1', EastExits)).toBe(SignalAspect.Red);

    // Turnout 2 reversed: the loop's exit route opens, track 1's is blocked.
    signalling.update(occupied(), turnouts(false, true));
    expect(aspect(signalling, 'A2', EastExits)).toBe(SignalAspect.Green);
    expect(aspect(signalling, 'A1', EastExits)).toBe(SignalAspect.Red);

    // Turnout 3 reversed: the route runs onto the branch, which ends at a buffer stop.
    signalling.update(occupied(), turnouts(false, false, true));
    expect(aspect(signalling, 'A1', EastExits)).toBe(SignalAspect.Yellow);
    expect(signalling.states[sig('A1', EastExits)].nextSignal).toBe(NoId); // BH faces the other way
    signalling.update(occupied(section('H1')), turnouts(false, false, true));
    expect(aspect(signalling, 'A1', EastExits)).toBe(SignalAspect.Red);
    signalling.update(occupied(section('L1')), turnouts(false, false, true));
    expect(aspect(signalling, 'A1', EastExits)).toBe(SignalAspect.Yellow); // the main line is not on this route
  });

  it('work westbound', () => {
    const signalling = new BlockSignalling(track);
    signalling.update(occupied(), turnouts());
    expect(aspect(signalling, 'B1', TerminusExits)).toBe(SignalAspect.Green);
    expect(aspect(signalling, '16', 9200)).toBe(SignalAspect.Green);
    expect(aspect(signalling, '6', 4200)).toBe(SignalAspect.Green);
    expect(aspect(signalling, '4', 3200)).toBe(SignalAspect.Green);
    expect(aspect(signalling, '2', 2200)).toBe(SignalAspect.Green);
    expect(aspect(signalling, 'B', WestEntries)).toBe(SignalAspect.Green);
    expect(aspect(signalling, 'B1', WestExits)).toBe(SignalAspect.Yellow); // closed end at 0 m ahead
    expect(aspect(signalling, 'B2', TerminusExits)).toBe(SignalAspect.Red); // turnout 4 set for M1
    expect(signalling.states[sig('B2', TerminusExits)].routeBlocked).toBe(true);
    expect(aspect(signalling, 'BH', WestEntries)).toBe(SignalAspect.Red); // turnout 3 set for the line
    expect(aspect(signalling, 'B2', WestExits)).toBe(SignalAspect.Red); // turnout 1 set for track 1
    expect(signalling.states[sig('B', WestEntries)].nextSignal).toBe(sig('B1', WestExits));
    expect(signalling.states[sig('2', 2200)].nextSignal).toBe(sig('B', WestEntries));

    // One occupied stretch is red for the trains of both directions entering it.
    signalling.update(occupied(sectionAt('liin', 2000)), turnouts());
    expect(aspect(signalling, '2', 2200)).toBe(SignalAspect.Red);
    expect(aspect(signalling, '4', 3200)).toBe(SignalAspect.Yellow);
    expect(aspect(signalling, '6', 4200)).toBe(SignalAspect.Green);
    expect(aspect(signalling, 'B', WestEntries)).toBe(SignalAspect.Green); // behind the westbound train's way
    expect(aspect(signalling, '15', 1500)).toBe(SignalAspect.Red);
    expect(aspect(signalling, 'A1', EastExits)).toBe(SignalAspect.Yellow);

    // BH opens with turnout 3 set for the branch (B is then blocked).
    signalling.update(occupied(), turnouts(false, false, true));
    expect(aspect(signalling, 'BH', WestEntries)).toBe(SignalAspect.Green);
    expect(aspect(signalling, 'B', WestEntries)).toBe(SignalAspect.Red);
  });

  it('flash yellow at the block signal before an entry onto a side track', () => {
    const signalling = new BlockSignalling(track);
    const positions = turnouts();
    const free = occupied();

    // Eastbound into Metsaküla.
    const east = new Interlocking(track);
    expect(east.request(route('A → Metsaküla tee 2'), positions, free)).toBe(RouteRequest.Set);
    signalling.update(free, positions, clearances(east));
    expect(aspect(signalling, 'A', AtMetsakula)).toBe(SignalAspect.TwoYellows);
    expect(aspect(signalling, '1', 8500)).toBe(SignalAspect.YellowFlashing);
    expect(aspect(signalling, '11', 3500)).toBe(SignalAspect.Green); // only the marked signal flashes
    expect(east.cancel(route('A → Metsaküla tee 2'))).toBe(true);
    expect(east.request(route('A → Metsaküla tee 1'), positions, free)).toBe(RouteRequest.Set);
    signalling.update(free, positions, clearances(east));
    expect(aspect(signalling, 'A', AtMetsakula)).toBe(SignalAspect.Yellow);
    expect(aspect(signalling, '1', 8500)).toBe(SignalAspect.Green);
    // Track 2 occupied: no route, the entry signal stays red and the one before shows yellow.
    expect(east.cancel(route('A → Metsaküla tee 1'))).toBe(true);
    const m2Taken = occupied(section('M2P'));
    expect(east.request(route('A → Metsaküla tee 2'), positions, m2Taken)).toBe(RouteRequest.Occupied);
    signalling.update(m2Taken, positions, clearances(east));
    expect(aspect(signalling, '1', 8500)).toBe(SignalAspect.Yellow);

    // Westbound into Näidisjaam.
    const westPositions = turnouts();
    const west = new Interlocking(track);
    expect(west.request(route('B → tee 2'), westPositions, free)).toBe(RouteRequest.Set);
    signalling.update(free, westPositions, clearances(west));
    expect(aspect(signalling, 'B', WestEntries)).toBe(SignalAspect.TwoYellows);
    expect(aspect(signalling, '2', 2200)).toBe(SignalAspect.YellowFlashing);
    expect(aspect(signalling, '4', 3200)).toBe(SignalAspect.Green);
    expect(west.cancel(route('B → tee 2'))).toBe(true);
    expect(west.request(route('B → tee 1'), westPositions, free)).toBe(RouteRequest.Set);
    signalling.update(free, westPositions, clearances(west));
    expect(aspect(signalling, 'B', WestEntries)).toBe(SignalAspect.Yellow);
    expect(aspect(signalling, '2', 2200)).toBe(SignalAspect.Green);
  });

  it('show side-track aspects for station signals', () => {
    const signalling = new BlockSignalling(track);
    const clearance = track.signals.map(noClearance);
    const a = sig('A', AtNaidisjaam);
    const a1 = sig('A1', EastExits);
    const a2 = sig('A2', EastExits);

    // Nothing set: station signals stay red, block signals work automatically.
    signalling.update(occupied(), turnouts(), clearance);
    expect(aspect(signalling, 'A', AtNaidisjaam)).toBe(SignalAspect.Red);
    expect(aspect(signalling, 'A1', EastExits)).toBe(SignalAspect.Red);
    expect(aspect(signalling, '15', 1500)).toBe(SignalAspect.Green);
    expect(aspect(signalling, '1', 8500)).toBe(SignalAspect.Yellow); // Metsaküla's A has no route

    // A1 straight onto the main line (7.1.1): green while signal 15 is open.
    clearance[a1] = { cleared: true, diverging: false, reducedSpeedEndX: 0 };
    signalling.update(occupied(), turnouts(), clearance);
    expect(aspect(signalling, 'A1', EastExits)).toBe(SignalAspect.Green);

    // A1 onto the branch (7.1.4): two yellows - diverging, and the buffer stop closes the way.
    clearance[a1] = { cleared: true, diverging: true, reducedSpeedEndX: 1140 };
    signalling.update(occupied(), turnouts(false, false, true), clearance);
    expect(aspect(signalling, 'A1', EastExits)).toBe(SignalAspect.TwoYellows);
    expect(signalling.states[a1].reducedSpeedEndX).toBeCloseTo(1140, 2);

    // A straight into track 1 while A1 shows two yellows (5.1.2): flashing yellow.
    clearance[a] = { cleared: true, diverging: false, reducedSpeedEndX: 0 };
    signalling.update(occupied(), turnouts(false, false, true), clearance);
    expect(aspect(signalling, 'A', AtNaidisjaam)).toBe(SignalAspect.YellowFlashing);

    // A onto the loop (5.1.4 / 5.1.5): two yellows, the upper flashing once A2 is open.
    clearance[a] = { cleared: true, diverging: true, reducedSpeedEndX: 460 };
    clearance[a1] = noClearance();
    signalling.update(occupied(), turnouts(true), clearance);
    expect(aspect(signalling, 'A', AtNaidisjaam)).toBe(SignalAspect.TwoYellows);
    clearance[a2] = { cleared: true, diverging: true, reducedSpeedEndX: 1080 };
    signalling.update(occupied(), turnouts(true, true), clearance);
    expect(aspect(signalling, 'A2', EastExits)).toBe(SignalAspect.TwoYellowsUpperFlashing); // signal 15 open ahead
    expect(aspect(signalling, 'A', AtNaidisjaam)).toBe(SignalAspect.TwoYellowsUpperFlashing);
  });

  it('chain block signals with names per juhend 4.3', () => {
    const isNumber = (name: string) => /^[0-9]+$/.test(name);
    for (const s of track.signals) {
      expect(s.name).not.toBe('');
      if (isNumber(s.name)) {
        expect(s.type).toBe(SignalType.Block);
        expect(Number(s.name) % 2).toBe(s.direction === Eastbound ? 1 : 0);
      } else {
        expect(s.type).not.toBe(SignalType.Block);
        expect(s.name[0]).toBe(s.direction === Eastbound ? 'A' : 'B');
      }
    }

    const signalling = new BlockSignalling(track);
    signalling.update(occupied(), turnouts());
    for (const direction of [Eastbound, Westbound]) {
      // Block signals in travel order.
      const blocks = track.signals
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => s.type === SignalType.Block && s.direction === direction)
        .sort((l, r) => l.s.positionMeters * direction - r.s.positionMeters * direction)
        .map(({ i }) => i);
      expect(blocks.length).toBe(layout.EastboundBlockSignals.length);
      for (let k = 0; k + 1 < blocks.length; ++k) {
        const here = track.signals[blocks[k]];
        const after = track.signals[blocks[k + 1]];
        expect(Number(here.name)).toBe(Number(after.name) + 2);
        expect(here.beforeEntry).toBe(false);
        expect(Math.abs(after.positionMeters - here.positionMeters)).toBeCloseTo(layout.BlockLengthMeters, 2);
      }
      const last = blocks[blocks.length - 1];
      expect(track.signals[last].beforeEntry).toBe(true);
      expect(track.signals[last].name).toBe(direction === Eastbound ? '1' : '2');
      const next = signalling.states[last].nextSignal;
      expect(next).not.toBe(NoId);
      expect(track.signals[next].type).toBe(SignalType.Entry);
    }

    // Route names are unique even though signal names repeat between the stations.
    expect(new Set(track.routes.map((r) => r.name)).size).toBe(track.routes.length);
  });

  it('find the next signal ahead', () => {
    const signalling = new BlockSignalling(track);
    signalling.update(occupied(), turnouts());
    const none = signalling.states.length;
    const pea = onSegment('pea');
    const line = onSegment('liin');
    expect(signalling.nextSignalAhead(pea, 50, turnouts())).toBe(sig('A', AtNaidisjaam));
    expect(signalling.nextSignalAhead(pea, 250, turnouts())).toBe(sig('A1', EastExits));
    expect(signalling.nextSignalAhead(pea, 250, turnouts(true))).toBe(sig('A2', EastExits));
    expect(signalling.nextSignalAhead(line, 1150, turnouts())).toBe(sig('15', 1500)); // not B
    expect(signalling.nextSignalAhead(line, 1500, turnouts())).toBe(sig('13', 2500)); // at a signal counts as passed
    expect(signalling.nextSignalAhead(line, 8800, turnouts())).toBe(sig('A', AtMetsakula));
    expect(signalling.nextSignalAhead(line, 9500, turnouts())).toBe(none); // only the terminus buffers ahead
    // On the way to the branch there is no further signal.
    expect(signalling.nextSignalAhead(onSegment('idapea'), 1030, turnouts(false, false, true))).toBe(none);
  });
});

describe('train protection', () => {
  it('supervises westbound signals', () => {
    const signalling = new BlockSignalling(track);
    signalling.update(occupied(), turnouts());
    const line = onSegment('liin');
    const m1 = onSegment('M1');
    const none = signalling.states.length;

    expect(signalling.nextSignalAhead(m1, 10150, turnouts(), Westbound)).toBe(sig('B1', TerminusExits));
    expect(signalling.nextSignalAhead(m1, 10150, turnouts(), Eastbound)).toBe(none);
    expect(signalling.nextSignalAhead(line, 3700, turnouts(), Westbound)).toBe(sig('4', 3200));
    expect(signalling.nextSignalAhead(line, 3700, turnouts(), Eastbound)).toBe(sig('9', 4500));
    expect(signalling.nextSignalAhead(line, 1300, turnouts(), Westbound)).toBe(sig('B', WestEntries));
    expect(signalling.nextSignalAhead(onSegment('haru'), 1300, turnouts(), Westbound)).toBe(sig('BH', WestEntries));
    expect(signalling.nextSignalAhead(onSegment('1'), 700, turnouts(), Westbound)).toBe(sig('B1', WestExits));

    // Signal 4 red: westbound stop line just east of it.
    signalling.update(occupied(sectionAt('liin', 3000)), turnouts());
    expect(aspect(signalling, '4', 3200)).toBe(SignalAspect.Red);
    const stopLine = 3200 + C.StopMarginMeters;
    const curve = (x: number, direction: Direction, path = line, positions = turnouts()) =>
      brakingCurveSpeedKmh(x, path, positions, signalling, track, C.LineSpeedKmh, direction);
    expect(curve(stopLine, Westbound)).toBeCloseTo(0, 2);
    expect(Math.abs(curve(stopLine + 200, Westbound) - 72)).toBeLessThanOrEqual(0.1);
    // An eastbound train there is not bothered by it.
    expect(curve(stopLine + 200, Eastbound)).toBeCloseTo(C.LineSpeedKmh, 2);
    // The western buffer stop is a closed end for westbound trains.
    signalling.update(occupied(), turnouts());
    expect(curve(C.StopMarginMeters, Westbound, onSegment('pea'))).toBeCloseTo(0, 2);

    // 60 km/h 42 m before the westbound stop line: emergency brake, cab signal yellow-red.
    signalling.update(occupied(sectionAt('liin', 3000)), turnouts());
    const protection = new TrainProtection();
    const applied = protection.supervise(trainAt(3250, 60, Westbound), line, turnouts(), signalling, track, controls(3, 0));
    expect(protection.status.emergencyBrake).toBe(true);
    expect(applied.brakeNotch).toBe(C.EmergencyBrakeNotch);
    expect(protection.status.cabAspect).toBe(CabAspect.YellowRed);
  });

  it('allows call-on only at a red station signal', () => {
    const signalling = new BlockSignalling(track);
    const a1 = sig('A1', EastExits);

    signalling.update(occupied(), turnouts());
    expect(signalling.requestCallOn(a1)).toBe(false); // not at an open signal

    signalling.update(occupied(section('idapea'), sectionAt('liin', 1750)), turnouts());
    expect(aspect(signalling, '15', 1500)).toBe(SignalAspect.Red);
    expect(signalling.requestCallOn(sig('15', 1500))).toBe(false); // block signals have no call-on lamp (6.2)
    expect(signalling.requestCallOn(a1)).toBe(true);
    expect(signalling.states[a1].callOn).toBe(true);
    expect(aspect(signalling, 'A1', EastExits)).toBe(SignalAspect.Red); // call-on is shown next to the red

    signalling.update(occupied(), turnouts());
    expect(signalling.states[a1].callOn).toBe(false); // cleared once the signal opens
  });

  it('follows the braking curve to stop lines and closed ends', () => {
    const signalling = new BlockSignalling(track);
    const onLine = onSegment('liin');
    const curve = (x: number, path: TrackPath, positions = turnouts()) =>
      brakingCurveSpeedKmh(x, path, positions, signalling, track, C.LineSpeedKmh);

    signalling.update(occupied(), turnouts());
    expect(curve(1500, onLine)).toBeCloseTo(120, 2);

    // Signal 15 red: 200 m before its stop line v = sqrt(2 * 1.0 * 200) m/s = 72 km/h.
    signalling.update(occupied(sectionAt('liin', 1750)), turnouts());
    const stopLine = 1500 - C.StopMarginMeters;
    expect(curve(stopLine, onLine)).toBeCloseTo(0, 2);
    expect(Math.abs(curve(stopLine - 200, onLine) - 72)).toBeLessThanOrEqual(0.1);

    // Closed ends: the terminus buffers (both tracks) and the branch buffer stop.
    signalling.update(occupied(), turnouts());
    const terminusStop = track.lengthMeters - C.StopMarginMeters;
    expect(curve(terminusStop, onSegment('M1'))).toBeCloseTo(0, 2);
    expect(Math.abs(curve(terminusStop - 200, onSegment('M2'), turnouts(false, false, false, true)) - 72)).toBeLessThanOrEqual(0.1);
    expect(curve(2200 - C.StopMarginMeters, onSegment('haru'))).toBeCloseTo(0, 2);

    // Call-on at A1: 20 km/h from its stop line on (juhend 6.1).
    signalling.update(occupied(section('idapea')), turnouts());
    expect(signalling.requestCallOn(sig('A1', EastExits))).toBe(true);
    expect(curve(905 - C.StopMarginMeters, onSegment('1'))).toBeCloseTo(C.CallOnSpeedKmh, 2);
  });

  it('applies the emergency brake on overspeed', () => {
    const signalling = new BlockSignalling(track);
    signalling.update(occupied(sectionAt('liin', 1750)), turnouts()); // signal 15 red, A1 yellow
    const onTrack1 = onSegment('1');
    const onLine = onSegment('liin');

    const protection = new TrainProtection();
    const driver = controls(3, 0);
    let applied = protection.supervise(trainAt(700, 30), onTrack1, turnouts(), signalling, track, driver);
    expect(protection.status.emergencyBrake).toBe(false);
    expect(applied.tractionNotch).toBe(3);
    expect(protection.status.cabAspect).toBe(CabAspect.Yellow); // A1 shows yellow

    // 60 km/h only 42 m before the stop line: far above the curve (~33 km/h).
    applied = protection.supervise(trainAt(1450, 60), onLine, turnouts(), signalling, track, driver);
    expect(protection.status.emergencyBrake).toBe(true);
    expect(applied.brakeNotch).toBe(4);
    expect(applied.tractionNotch).toBe(0);
    expect(protection.status.cabAspect).toBe(CabAspect.YellowRed); // red signal ahead

    // Stays latched until standstill AND acknowledgement with the brake lever in HÄDA.
    const stopped = standing(1450);
    protection.supervise(stopped, onLine, turnouts(), signalling, track, controls(0, 2));
    expect(protection.status.emergencyBrake).toBe(true);
    protection.supervise(stopped, onLine, turnouts(), signalling, track, controls(0, 4));
    expect(protection.status.emergencyBrake).toBe(false);
  });

  it('treats passing a red signal as a SPAD', () => {
    const signalling = new BlockSignalling(track);
    signalling.update(occupied(sectionAt('liin', 1750)), turnouts());
    const onLine = onSegment('liin');

    const protection = new TrainProtection();
    protection.trainMoved(1499, 1501, onLine, track, signalling);
    expect(protection.status.spad).toBe(true);
    expect(protection.status.emergencyBrake).toBe(true);
    protection.supervise(standing(1501), onLine, turnouts(), signalling, track, controls(0, 0));
    expect(protection.status.cabAspect).toBe(CabAspect.Red); // juhend 13.1.4

    // A westbound train passing the (eastbound) red signal 15 is not affected by it.
    const westbound = new TrainProtection();
    westbound.trainMoved(1501, 1499, onLine, track, signalling, Westbound);
    expect(westbound.status.spad).toBe(false);

    // Passing a green signal is not a SPAD.
    const other = new TrainProtection();
    signalling.update(occupied(), turnouts());
    other.trainMoved(1499, 1501, onLine, track, signalling);
    expect(other.status.spad).toBe(false);

    // Running on track 1 past A1 (green) while A2 on the loop is red is not a SPAD either.
    const parallel = new TrainProtection();
    expect(aspect(signalling, 'A2', EastExits)).toBe(SignalAspect.Red);
    parallel.trainMoved(904, 906, onSegment('1'), track, signalling);
    expect(parallel.status.spad).toBe(false);

    // Westbound past the red signal 4 is.
    signalling.update(occupied(sectionAt('liin', 3000)), turnouts());
    const west = new TrainProtection();
    west.trainMoved(3201, 3199, onLine, track, signalling, Westbound);
    expect(west.status.spad).toBe(true);
    const east = new TrainProtection(); // an eastbound train passing it is not
    east.trainMoved(3199, 3201, onLine, track, signalling, Eastbound);
    expect(east.status.spad).toBe(false);
  });

  it('runs at call-on speed past a call-on signal', () => {
    const signalling = new BlockSignalling(track);
    signalling.update(occupied(section('idapea')), turnouts());
    expect(signalling.requestCallOn(sig('A1', EastExits))).toBe(true);
    const onTrack1 = onSegment('1');

    const protection = new TrainProtection();
    protection.trainMoved(904, 906, onTrack1, track, signalling);
    expect(protection.status.spad).toBe(false);
    expect(protection.status.callOnMode).toBe(true);
    expect(signalling.states[sig('A1', EastExits)].callOn).toBe(false); // consumed by the passing train

    protection.supervise(trainAt(920, 15), onTrack1, turnouts(), signalling, track, controls(1, 0));
    expect(protection.status.cabAspect).toBe(CabAspect.White);
    expect(protection.status.permittedSpeedKmh).toBeLessThanOrEqual(C.CallOnSpeedKmh);

    // The next open signal ends call-on running.
    signalling.update(occupied(), turnouts());
    protection.trainMoved(1499, 1501, onSegment('liin'), track, signalling);
    expect(protection.status.callOnMode).toBe(false);
  });

  it('limits the speed over diverging turnouts after two yellows', () => {
    const signalling = new BlockSignalling(track);
    const clearance = track.signals.map(noClearance);
    clearance[sig('A1', EastExits)] = { cleared: true, diverging: true, reducedSpeedEndX: 1140 };
    const branchSet = turnouts(false, false, true);
    signalling.update(occupied(), branchSet, clearance);
    const onTrack1 = onSegment('1');

    // Approaching two yellows: down to 40 km/h at the signal.
    const atSignal = brakingCurveSpeedKmh(904.9, onTrack1, branchSet, signalling, track, C.LineSpeedKmh);
    expect(Math.abs(atSignal - C.DivergingSpeedKmh)).toBeLessThanOrEqual(0.5);
    // Cab signal: yellow for two yellows (13.2.2).
    const protection = new TrainProtection();
    protection.supervise(trainAt(880, 30), onTrack1, branchSet, signalling, track, controls(2, 0));
    expect(protection.status.cabAspect).toBe(CabAspect.Yellow);

    // After passing it, 40 km/h until the whole train is past 1140 m.
    protection.trainMoved(904, 906, onTrack1, track, signalling);
    const onBranch = onSegment('haru');
    protection.supervise(trainAt(1150, 30), onBranch, branchSet, signalling, track, controls(2, 0));
    expect(protection.status.reducedSpeed).toBe(true);
    expect(protection.status.permittedSpeedKmh).toBeLessThanOrEqual(C.DivergingSpeedKmh);
    protection.supervise(trainAt(1200, 30), onBranch, branchSet, signalling, track, controls(2, 0));
    expect(protection.status.reducedSpeed).toBe(false); // rear (1146 m) is past 1140 m
  });

  it('brakes when the vigilance device is not confirmed', () => {
    const run = (protection: TrainProtection, seconds: number, speedKmh: number) => {
      for (let t = 0; t < seconds; t += 0.1) protection.updateVigilance(0.1, speedKmh);
    };
    // Off by default; at standstill it never asks.
    const off = new TrainProtection();
    run(off, 120, 50);
    expect(off.status.vigilanceAlarm || off.status.emergencyBrake).toBe(false);
    const still = new TrainProtection();
    still.setVigilanceEnabled(true);
    run(still, 120, 0);
    expect(still.status.vigilanceAlarm || still.status.emergencyBrake).toBe(false);

    // Moving without a code: asks after the period, a confirmation silences it.
    const protection = new TrainProtection();
    protection.setVigilanceEnabled(true);
    run(protection, C.VigilancePeriodSeconds - 1, 50);
    expect(protection.status.vigilanceAlarm).toBe(false);
    run(protection, 1.5, 50);
    expect(protection.status.vigilanceAlarm).toBe(true);
    protection.confirmVigilance();
    expect(protection.status.vigilanceAlarm).toBe(false);
    // Unanswered: the emergency brake after the response time.
    run(protection, C.VigilancePeriodSeconds + C.VigilanceResponseSeconds + 0.5, 50);
    expect(protection.status.emergencyBrake).toBe(true);
    expect(protection.status.vigilanceBrake).toBe(true);
  });
});

describe('interlocking', () => {
  it('sets, locks and releases routes', () => {
    const interlocking = new Interlocking(track);
    const positions = turnouts();
    const sections = occupied();
    const a = sig('A', AtNaidisjaam);

    // Setting A -> track 2 reverses turnout 1 and locks it; the signal is busy for other routes.
    expect(interlocking.request(route('A → tee 2'), positions, sections)).toBe(RouteRequest.Set);
    expect(positions[0]).toBe(true);
    expect(interlocking.turnoutLocked(0)).toBe(true);
    expect(interlocking.clearedRouteFrom(a)).toBe(route('A → tee 2'));
    expect(interlocking.request(route('A → tee 1'), positions, sections)).toBe(RouteRequest.SignalBusy);
    expect(interlocking.request(route('A → tee 2'), positions, sections)).toBe(RouteRequest.AlreadySet);

    // Exit routes share turnouts 2 and 3: only one at a time.
    expect(interlocking.request(route('A1 → liin'), positions, sections)).toBe(RouteRequest.Set);
    expect(interlocking.request(route('A2 → haru'), positions, sections)).toBe(RouteRequest.Conflict);

    // A route over an occupied section is refused.
    expect(interlocking.cancel(route('A1 → liin'))).toBe(true);
    expect(interlocking.request(route('A2 → haru'), positions, occupied(section('H1')))).toBe(RouteRequest.Occupied);
    expect(interlocking.request(route('A2 → haru'), positions, sections)).toBe(RouteRequest.Set);
    expect(positions.slice(1)).toEqual([true, true, false]);

    // A train runs through A -> 2: entering stops the signal clearing; once it has passed the
    // western throat the route releases and turnout 1 unlocks. An entered route can't be cancelled.
    interlocking.update(occupied(section('1SP')));
    expect(interlocking.clearedRouteFrom(a)).toBe(NoId);
    expect(interlocking.cancel(route('A → tee 2'))).toBe(false);
    expect(interlocking.turnoutLocked(0)).toBe(true);
    interlocking.update(occupied(section('2P')));
    expect(interlocking.activeRouteFrom(a)).toBe(NoId);
    expect(interlocking.turnoutLocked(0)).toBe(false);

    // At Metsaküla: A into track 2 reverses turnout 4.
    expect(interlocking.request(route('A → Metsaküla tee 2'), positions, sections)).toBe(RouteRequest.Set);
    expect(positions[3]).toBe(true);
    expect(interlocking.turnoutLocked(3)).toBe(true);
  });

  it('keeps the direction of traffic on the single-track line', () => {
    const interlocking = new Interlocking(track);
    const positions = turnouts();
    const free = occupied();
    const lineBusy = occupied(sectionAt('liin', 3000));

    expect(interlocking.lineDirection).toBe(0);
    expect(interlocking.request(route('A1 → liin'), positions, free)).toBe(RouteRequest.Set);
    expect(interlocking.lineDirection).toBe(Eastbound);
    expect(interlocking.request(route('B1 → liin'), positions, free)).toBe(RouteRequest.LineBusy);
    expect(interlocking.request(route('B2 → liin'), positions, free)).toBe(RouteRequest.LineBusy);
    // Into the terminus is not out onto the line.
    expect(interlocking.request(route('A → Metsaküla tee 1'), positions, free)).toBe(RouteRequest.Set);
    expect(interlocking.cancel(route('A → Metsaküla tee 1'))).toBe(true);
    expect(interlocking.setLineDirection(Westbound)).toBe(false); // a route onto the line is set

    // Released, but a train still out on the line: it can't be turned yet.
    expect(interlocking.cancel(route('A1 → liin'))).toBe(true);
    expect(interlocking.request(route('B1 → liin'), positions, lineBusy)).toBe(RouteRequest.LineBusy);
    expect(interlocking.lineDirection).toBe(Eastbound);
    // A following train in the line's direction may go (the block signals protect it).
    expect(interlocking.request(route('A1 → liin'), positions, lineBusy)).toBe(RouteRequest.Set);
    expect(interlocking.cancel(route('A1 → liin'))).toBe(true);

    // Line empty: B1 turns it westbound, and now A1 is the one refused.
    expect(interlocking.request(route('B1 → liin'), positions, free)).toBe(RouteRequest.Set);
    expect(interlocking.lineDirection).toBe(Westbound);
    expect(interlocking.request(route('A1 → liin'), positions, free)).toBe(RouteRequest.LineBusy);
    expect(interlocking.request(route('A1 → haru'), positions, free)).toBe(RouteRequest.Set); // the branch is not the line
    expect(interlocking.cancel(route('B1 → liin'))).toBe(true);
    expect(interlocking.setLineDirection(Eastbound)).toBe(true);
    expect(interlocking.lineDirection).toBe(Eastbound);

    // The block signals of the other direction go dark; station signals stay lit.
    const signalling = new BlockSignalling(track);
    const dark = (name: string, x: number) => signalling.states[sig(name, x)].dark;
    signalling.setLineDirection(Eastbound);
    expect(dark('15', 1500)).toBe(false);
    expect(dark('2', 2200)).toBe(true);
    expect(dark('B', WestEntries)).toBe(false);
    expect(dark('A', AtNaidisjaam)).toBe(false);
    signalling.setLineDirection(Westbound);
    expect(dark('1', 8500)).toBe(true);
    expect(dark('16', 9200)).toBe(false);
    expect(dark('A', AtMetsakula)).toBe(false);
    signalling.setLineDirection(0);
    expect(signalling.states.some((state) => state.dark)).toBe(false);
  });
});

describe('lineside display', () => {
  it('delays and fades aspect changes', () => {
    const interlocking = new Interlocking(track);
    const positions = track.turnouts.map(() => false);
    const signals = [freshState(track.signals[sig('15', 1500)])]; // block signal, red
    const display = new LinesideDisplay();
    display.reset(signals, positions);
    expect(display.lampIntensity(0, SignalLamp.Red)).toBe(1);

    let time = 0;
    signals[0].aspect = SignalAspect.Green;
    time = runLineside(display, time, C.SignalClearDelaySeconds * 0.5, interlocking, signals, positions);
    expect(display.aspect(0)).toBe(SignalAspect.Red); // still the relay delay
    expect(display.lampIntensity(0, SignalLamp.Green)).toBe(0);

    time = runLineside(display, time, C.SignalClearDelaySeconds * 0.5 + 0.06, interlocking, signals, positions);
    expect(display.aspect(0)).toBe(SignalAspect.Green);
    // Mid-fade: green warming up, red still glowing.
    for (const lamp of [SignalLamp.Green, SignalLamp.Red]) {
      expect(display.lampIntensity(0, lamp)).toBeGreaterThan(0.1);
      expect(display.lampIntensity(0, lamp)).toBeLessThan(0.9);
    }

    time = runLineside(display, time, 1, interlocking, signals, positions);
    expect(display.lampIntensity(0, SignalLamp.Green)).toBeGreaterThan(0.99);
    expect(display.lampIntensity(0, SignalLamp.Red)).toBeLessThan(0.01);

    // Back to red: faster than clearing.
    signals[0].aspect = SignalAspect.Red;
    runLineside(display, time, C.SignalStopDelaySeconds + 0.04, interlocking, signals, positions);
    expect(display.aspect(0)).toBe(SignalAspect.Red);
  });

  it('clears a signal only after the points have moved', () => {
    const interlocking = new Interlocking(track);
    const positions = track.turnouts.map(() => false);
    const signals = track.signals.map(freshState);
    const display = new LinesideDisplay();
    display.reset(signals, positions);

    const a = sig('A', AtNaidisjaam);
    expect(interlocking.request(route('A → tee 2'), positions, occupied())).toBe(RouteRequest.Set);
    expect(positions[0]).toBe(true);
    signals[a].aspect = SignalAspect.TwoYellows; // what the signalling logic shows at once

    let time = runLineside(display, 0, 1, interlocking, signals, positions);
    expect(display.turnoutThrow(0)).toBeGreaterThan(0.2); // blades on their way
    expect(display.turnoutThrow(0)).toBeLessThan(0.4);
    time = runLineside(display, time, C.SignalClearDelaySeconds, interlocking, signals, positions);
    expect(display.aspect(a)).toBe(SignalAspect.Red); // relay delay over, but the points are still moving

    runLineside(display, time, C.PointsThrowSeconds, interlocking, signals, positions);
    expect(display.turnoutThrow(0)).toBe(1);
    expect(display.aspect(a)).toBe(SignalAspect.TwoYellows);
    for (let other = 1; other < track.turnouts.length; ++other) expect(display.turnoutThrow(other)).toBe(0);
  });
});
