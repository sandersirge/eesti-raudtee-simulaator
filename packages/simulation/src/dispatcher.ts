import { DispatcherDelayMaxSeconds, DispatcherDelayMinSeconds } from './constants';
import { RouteRequest } from './interlocking';
import { RailNetwork, routeFrom } from './rail-network';
import { Random } from './random';
import { SignalType } from './signal';
import { NoId } from './track';

/**
 * The station dispatcher. Sets routes from the station signals: for the player's train
 * automatically (straight on where possible, a few seconds after the train comes up) unless the
 * player sets them by hand; the traffic train's driver asks through requestFirst().
 */
export class Dispatcher {
  private automaticValue = true;
  private playerWait = 0;
  private playerDelay = 0;

  constructor(
    private readonly network: RailNetwork,
    private readonly rng: Random,
    private readonly randomize: boolean,
  ) {}

  get automatic(): boolean {
    return this.automaticValue;
  }

  setAutomatic(automatic: boolean): void {
    this.automaticValue = automatic;
    this.playerWait = 0;
  }

  /** A station signal (not a block signal), with no route set from it yet. */
  awaitsRoute(signal: number): boolean {
    const signals = this.network.track.signals;
    return (
      signal < signals.length && signals[signal].type !== SignalType.Block && this.network.interlocking.activeRouteFrom(signal) === NoId
    );
  }

  /** Sets the first route that can be set from `signal`, trying the choices in order. */
  requestFirst(signal: number, choices: readonly number[]): boolean {
    const { track, interlocking, turnouts, sectionOccupancy } = this.network;
    return choices.some((choice) => {
      const route = routeFrom(track, signal, choice);
      return route !== NoId && interlocking.request(route, turnouts, sectionOccupancy) === RouteRequest.Set;
    });
  }

  /**
   * Automatic mode: straight on (track 1 / the main line) from the station signal ahead of the
   * player, into the other station track when track 1 is taken.
   */
  updatePlayer(delta: number, signal: number): void {
    if (!this.automaticValue || !this.awaitsRoute(signal)) return;
    this.playerWait += delta;
    const entry = this.network.track.signals[signal].type === SignalType.Entry;
    if (this.playerWait >= this.playerDelay && this.requestFirst(signal, entry ? [0, 1] : [0])) {
      this.playerWait = 0;
      this.playerDelay = this.randomize ? this.rng.uniform(DispatcherDelayMinSeconds, DispatcherDelayMaxSeconds) : 0;
    }
  }
}
