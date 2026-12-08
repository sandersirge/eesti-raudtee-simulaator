// What the driver sees of the lineside equipment, ported from LinesideDisplay.hpp / .cpp. It
// follows the signalling logic the way real equipment does, a little behind it: point blades take
// a few seconds to move; a signal changes its aspect after a short relay delay, and clears only
// once the points of its route have finished moving; incandescent lamps fade in and out; block
// signals of the direction the line is not set for are switched off. The train protection and the
// interlocking work on the logical state; this is for display.
import { SignalState } from './block-signalling';
import * as C from './constants';
import { Interlocking } from './interlocking';
import { isLampLit, isProceedAspect, SignalAspect, SignalLamp } from './signal';
import { NoId, Track, TurnoutId, TurnoutPositions } from './track';

const AllLamps: readonly SignalLamp[] = [SignalLamp.UpperYellow, SignalLamp.Green, SignalLamp.Red, SignalLamp.LowerYellow];

const blinkPhase = (timeSeconds: number): boolean => timeSeconds % C.BlinkPeriodSeconds < C.BlinkPeriodSeconds * 0.5;

/** Filament brightness after deltaSeconds, heading for `lit`. */
function filament(current: number, lit: boolean, deltaSeconds: number): number {
  const target = lit ? 1 : 0;
  const timeConstant = lit ? C.LampWarmUpSeconds : C.LampCoolDownSeconds;
  return current + (target - current) * (1 - Math.exp(-deltaSeconds / timeConstant));
}

interface SignalDisplay {
  shown: SignalAspect;
  callOnShown: boolean;
  pending: SignalAspect;
  callOnPending: boolean;
  delayLeft: number;
  lamps: number[];
  callOnLamp: number;
}

export class LinesideDisplay {
  private signals: SignalDisplay[] = [];
  private throws: number[] = [];

  /** Takes over the current state without any animation. */
  reset(signals: readonly SignalState[], turnouts: TurnoutPositions): void {
    this.signals = signals.map((state) => ({
      shown: state.aspect,
      callOnShown: state.callOn,
      pending: state.aspect,
      callOnPending: state.callOn,
      delayLeft: 0,
      lamps: AllLamps.map((lamp) => (!state.dark && isLampLit(state.aspect, lamp, true) ? 1 : 0)),
      callOnLamp: state.callOn ? 1 : 0,
    }));
    this.throws = turnouts.map((reverse) => (reverse ? 1 : 0));
  }

  update(
    deltaSeconds: number,
    timeSeconds: number,
    track: Track,
    interlocking: Interlocking,
    signals: readonly SignalState[],
    turnouts: TurnoutPositions,
  ): void {
    if (this.signals.length !== signals.length || this.throws.length !== turnouts.length) this.reset(signals, turnouts);

    // Point blades move at a steady rate to their end position.
    const step = deltaSeconds / C.PointsThrowSeconds;
    this.throws = this.throws.map((current, t) => {
      const target = turnouts[t] ? 1 : 0;
      return current < target ? Math.min(target, current + step) : Math.max(target, current - step);
    });

    const blinkOn = blinkPhase(timeSeconds);
    signals.forEach((logical, i) => {
      const display = this.signals[i];
      if (logical.aspect !== display.pending || logical.callOn !== display.callOnPending) {
        display.pending = logical.aspect;
        display.callOnPending = logical.callOn;
        const clearing = isProceedAspect(logical.aspect) || logical.callOn;
        display.delayLeft = clearing ? C.SignalClearDelaySeconds : C.SignalStopDelaySeconds;
      }
      display.delayLeft = Math.max(0, display.delayLeft - deltaSeconds);
      const clearing = isProceedAspect(display.pending) || display.callOnPending;
      if (display.delayLeft <= 0 && (!clearing || this.pointsSettledFor(i, track, interlocking, turnouts))) {
        display.shown = display.pending;
        display.callOnShown = display.callOnPending;
      }
      display.lamps = display.lamps.map((value, lamp) =>
        filament(value, !logical.dark && isLampLit(display.shown, AllLamps[lamp], blinkOn), deltaSeconds),
      );
      display.callOnLamp = filament(display.callOnLamp, display.callOnShown && blinkOn, deltaSeconds);
    });
  }

  /** Aspect the signal shows (the logical aspect after the relay delay). */
  aspect(signal: number): SignalAspect {
    return this.signals[signal]?.shown ?? SignalAspect.Red;
  }

  callOn(signal: number): boolean {
    return this.signals[signal]?.callOnShown ?? false;
  }

  /** Brightness of a lamp, 0 (dark) to 1 (fully lit). */
  lampIntensity(signal: number, lamp: SignalLamp): number {
    return this.signals[signal]?.lamps[AllLamps.indexOf(lamp)] ?? 0;
  }

  callOnIntensity(signal: number): number {
    return this.signals[signal]?.callOnLamp ?? 0;
  }

  /** Position of a turnout's blades: 0 = normal (straight), 1 = reverse (diverging). */
  turnoutThrow(turnout: TurnoutId): number {
    return this.throws[turnout] ?? 0;
  }

  private pointsSettledFor(signal: number, track: Track, interlocking: Interlocking, turnouts: TurnoutPositions): boolean {
    const route = interlocking.activeRouteFrom(signal);
    if (route === NoId) return true;
    return track.routes[route].turnouts.every(
      ([turnout, reverse]) => turnouts[turnout] === reverse && this.throws[turnout] === (reverse ? 1 : 0),
    );
  }
}
