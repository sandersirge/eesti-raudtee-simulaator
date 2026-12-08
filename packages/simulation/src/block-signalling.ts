// Colour-light signals on the track network, ported from BlockSignalling.hpp / .cpp.
import { NextSignalSearchMeters } from './constants';
import { isProceedAspect, isReducedSpeedAspect, SignalAspect, SignalType } from './signal';
import { Direction, Eastbound, NoId, Track, TrackPath, TrackSignal, TurnoutPositions, WalkPiece } from './track';

export interface SignalState {
  readonly signal: TrackSignal;
  aspect: SignalAspect;
  /** Flashing white call-on lamp (juhend 6.1). */
  callOn: boolean;
  /** A block signal of the direction the line is not set for. */
  dark: boolean;
  /** Signal at the end of the current route, NoId = closed end. */
  nextSignal: number;
  /** A trailing turnout on the route is set against it. */
  routeBlocked: boolean;
  /** Showing two yellows: reduced speed applies until this chainage. */
  reducedSpeedEndX: number;
}

/** What the interlocking allows at a station signal (entry/exit). */
export interface SignalClearance {
  /** A route is set from this signal and not yet entered. */
  cleared: boolean;
  /** The route runs over a diverging turnout. */
  diverging: boolean;
  reducedSpeedEndX: number;
}

/**
 * A signal's route runs from it along the set turnouts to the next signal or a closed end. Every
 * signal shows red if a section on its route is occupied or a trailing turnout is set against it;
 * station signals (entry/exit) also stay red unless the interlocking has set a route from them.
 * Otherwise:
 *  - automatic block signals (juhend 9.1) and exit signals on a straight route (7.1.1-7.1.2):
 *    green if the next signal is open, yellow if it (or a closed end) stops the train;
 *  - any station signal on a diverging route (5.1.4-5.1.5, 7.1.3-7.1.4): two yellows, the upper
 *    one flashing if the next signal is open;
 *  - the entry signal on the straight route (5.1.1-5.1.3): green, flashing yellow if the next
 *    signal allows only reduced speed, yellow if it is closed.
 */
export class BlockSignalling {
  readonly states: SignalState[];

  constructor(private readonly track: Track) {
    this.states = track.signals.map((signal) => ({
      signal,
      aspect: SignalAspect.Red,
      callOn: false,
      dark: false,
      nextSignal: NoId,
      routeBlocked: false,
      reducedSpeedEndX: 0,
    }));
  }

  /**
   * First signal for the piece's direction standing on its segment within it (beyond fromX, up to
   * toX), or NoId.
   */
  signalOn(piece: WalkPiece): number {
    let best = NoId;
    this.states.forEach((state, i) => {
      const s = state.signal;
      if (
        s.direction === piece.direction &&
        s.segment === piece.segment &&
        piece.reaches(s.positionMeters) &&
        (best === NoId || piece.distanceTo(s.positionMeters) < piece.distanceTo(this.states[best].signal.positionMeters))
      ) {
        best = i;
      }
    });
    return best;
  }

  /**
   * sectionOccupied[i] tells whether track section i holds any vehicle; clearance[i] is the
   * interlocking's word for signal i. Without clearances, station signals act like automatic
   * ones on straight routes.
   */
  update(sectionOccupied: readonly boolean[], turnouts: TurnoutPositions, clearance: readonly SignalClearance[] = []): void {
    const clearanceOf = (i: number): SignalClearance => {
      if (this.states[i].signal.type === SignalType.Block || clearance.length === 0) {
        return { cleared: true, diverging: false, reducedSpeedEndX: 0 };
      }
      return clearance[i] ?? { cleared: false, diverging: false, reducedSpeedEndX: 0 };
    };
    const sections = this.track.sections;
    const routeOccupied = this.states.map(() => false);

    // Walk each signal's route and note what it runs into.
    this.states.forEach((state, i) => {
      state.nextSignal = NoId;
      let occupied = false;
      const end = this.track.walk(
        state.signal.segment,
        state.signal.positionMeters,
        turnouts,
        (piece) => {
          const next = this.signalOn(piece);
          const covered =
            next !== NoId ? new WalkPiece(piece.segment, piece.fromX, this.states[next].signal.positionMeters, piece.direction) : piece;
          sections.forEach((section, sectionIndex) => {
            if (!sectionOccupied[sectionIndex]) return;
            for (const range of section.ranges) {
              if (range.segment === covered.segment && range.fromX < covered.highX && range.toX > covered.lowX) occupied = true;
            }
          });
          if (next !== NoId) {
            state.nextSignal = next;
            return false;
          }
          return true;
        },
        1e9,
        state.signal.direction,
      );
      state.routeBlocked = end.trailingAgainst && state.nextSignal === NoId;
      routeOccupied[i] = occupied;
    });

    // Aspects depend on the next signal's aspect: resolve them along the routes.
    const resolved = this.states.map(() => 0); // 0 = not yet, 1 = in progress, 2 = done
    const resolve = (i: number): void => {
      if (resolved[i] !== 0) return;
      resolved[i] = 1;
      const state = this.states[i];
      const allowed = clearanceOf(i);
      state.reducedSpeedEndX = allowed.diverging ? allowed.reducedSpeedEndX : 0;
      if (routeOccupied[i] || state.routeBlocked || !allowed.cleared) {
        state.aspect = SignalAspect.Red;
      } else {
        // The signal at the end of the route; a closed end counts as a closed signal.
        let next = SignalAspect.Red;
        if (state.nextSignal !== NoId) {
          if (resolved[state.nextSignal] === 0) resolve(state.nextSignal);
          next = this.states[state.nextSignal].aspect;
        }
        const nextOpen = isProceedAspect(next);
        if (allowed.diverging) {
          state.aspect = nextOpen ? SignalAspect.TwoYellowsUpperFlashing : SignalAspect.TwoYellows;
        } else if (!nextOpen) {
          state.aspect = SignalAspect.Yellow;
        } else if ((state.signal.type === SignalType.Entry || state.signal.beforeEntry) && isReducedSpeedAspect(next)) {
          // An entry signal ahead of a reduced-speed exit (juhend 5.1.2), and the marked block
          // signal ahead of an entry signal set for a side track (juhend 9.3.1), flash yellow.
          state.aspect = SignalAspect.YellowFlashing;
        } else {
          state.aspect = SignalAspect.Green;
        }
      }
      if (state.aspect !== SignalAspect.Red) state.callOn = false;
      resolved[i] = 2;
    };
    this.states.forEach((_, i) => resolve(i));
  }

  /** Shows the call-on signal on a red, call-on capable signal. Returns false if not allowed. */
  requestCallOn(signalIndex: number): boolean {
    const state = this.states[signalIndex];
    if (!state || !state.signal.callOnCapable || state.aspect !== SignalAspect.Red) return false;
    state.callOn = true;
    return true;
  }

  clearCallOn(signalIndex: number): void {
    const state = this.states[signalIndex];
    if (state) state.callOn = false;
  }

  /** Block signals for the direction the line is not set for go dark (0: all lit). */
  setLineDirection(direction: Direction | 0): void {
    for (const state of this.states) {
      state.dark = state.signal.type === SignalType.Block && direction !== 0 && state.signal.direction !== direction;
    }
  }

  /**
   * First signal ahead of frontX on a train's way (its path, then the set turnouts), or
   * states.length if there is none before a closed end.
   */
  nextSignalAhead(path: TrackPath, frontX: number, turnouts: TurnoutPositions, direction: Direction = Eastbound): number {
    if (path.length === 0) return this.states.length;
    let found = this.states.length;
    this.track.walk(
      this.track.segmentAt(path, frontX),
      frontX,
      turnouts,
      (piece) => {
        const next = this.signalOn(piece);
        if (next === NoId) return true;
        found = next;
        return false;
      },
      NextSignalSearchMeters,
      direction,
    );
    return found;
  }
}
