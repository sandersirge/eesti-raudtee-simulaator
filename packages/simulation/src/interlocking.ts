// Station interlocking (simplified electric route interlocking), ported from Interlocking.hpp /
// .cpp. Routes are set by placing their turnouts and locking them; the start signal may clear
// only for a set route that no train has entered yet. A route releases once the train has passed
// through its turnout sections, which unlocks the turnouts. The single-track line between the
// stations has a direction of traffic: a route out onto the line may be set only in the line's
// direction, or turn it round when the line is empty. Block signals of the other direction are
// dark.
import { Direction, NoId, Track, TurnoutId, WalkPiece } from './track';

export enum RouteRequest {
  Set = 'set', // turnouts placed and locked, the signal may clear
  AlreadySet = 'alreadySet',
  SignalBusy = 'signalBusy', // another route from the same signal is set
  Conflict = 'conflict', // a turnout or section is held by another route
  Occupied = 'occupied', // a section of the route (or a turnout to move) is occupied
  LineBusy = 'lineBusy', // the open line is held in the opposite direction
  Unknown = 'unknown',
}

export function routeRequestText(result: RouteRequest): string {
  switch (result) {
    case RouteRequest.Set:
      return 'marsruut seatud';
    case RouteRequest.AlreadySet:
      return 'marsruut on juba seatud';
    case RouteRequest.SignalBusy:
      return 'foorilt on teine marsruut seatud';
    case RouteRequest.Conflict:
      return 'pööre või rööbasahel on teise marsruudi all';
    case RouteRequest.Occupied:
      return 'marsruut on hõivatud';
    case RouteRequest.LineBusy:
      return 'liin on vastassuunas hõivatud';
    case RouteRequest.Unknown:
      return 'tundmatu marsruut';
  }
}

export interface ActiveRoute {
  route: number;
  /** A train has run onto the route past its signal. */
  entered: boolean;
}

export class Interlocking {
  private readonly routeSectionsList: number[][] = [];
  /** Sections over each route's turnouts. */
  private readonly releaseSections: number[][] = [];
  private active: ActiveRoute[] = [];
  private lineDirectionValue: Direction | 0 = 0;

  constructor(private readonly track: Track) {
    const sections = track.sections;
    const signals = track.signals;
    for (const route of track.routes) {
      // Walk the route with its own turnout positions and collect the sections it covers.
      const positions = track.turnouts.map(() => false);
      for (const [turnout, reverse] of route.turnouts) positions[turnout] = reverse;
      const start = signals[route.fromSignal];
      const covered: number[] = [];
      track.walk(
        start.segment,
        start.positionMeters,
        positions,
        (piece) => {
          let toX = piece.toX;
          let stop = false;
          for (const other of signals) {
            const part = new WalkPiece(piece.segment, piece.fromX, toX, piece.direction);
            if (other.direction === piece.direction && other.segment === piece.segment && part.reaches(other.positionMeters)) {
              toX = other.positionMeters;
              stop = true;
            }
          }
          const part = new WalkPiece(piece.segment, piece.fromX, toX, piece.direction);
          sections.forEach((section, i) => {
            for (const range of section.ranges) {
              if (range.segment === piece.segment && range.fromX < part.highX && range.toX > part.lowX && !covered.includes(i)) {
                covered.push(i);
              }
            }
          });
          return !stop;
        },
        1e9,
        start.direction,
      );
      this.routeSectionsList.push(covered);

      const release: number[] = [];
      for (const [turnout] of route.turnouts) {
        const section = track.turnouts[turnout].section;
        if (!release.includes(section)) release.push(section);
      }
      this.releaseSections.push(release);
    }
  }

  /** Sets a route: places its turnouts (in `turnouts`) and locks them, if nothing stands against it. */
  request(route: number, turnouts: boolean[], sectionOccupied: readonly boolean[]): RouteRequest {
    const routes = this.track.routes;
    if (route < 0 || route >= routes.length) return RouteRequest.Unknown;
    const wanted = routes[route];
    for (const active of this.active) {
      if (active.route === route) return RouteRequest.AlreadySet;
      if (routes[active.route].fromSignal === wanted.fromSignal) return RouteRequest.SignalBusy;
    }

    // Conflicts with routes already set: a shared turnout or track section.
    for (const active of this.active) {
      for (const [turnout] of wanted.turnouts) {
        for (const [otherTurnout] of routes[active.route].turnouts) if (turnout === otherTurnout) return RouteRequest.Conflict;
      }
      const otherSections = this.routeSectionsList[active.route];
      for (const section of this.routeSectionsList[route]) if (otherSections.includes(section)) return RouteRequest.Conflict;
    }

    // The whole route must be clear (this includes the turnouts' own sections).
    for (const section of this.routeSectionsList[route]) if (sectionOccupied[section]) return RouteRequest.Occupied;

    // Out onto the open line: only in its direction, or turning it round when it is empty and no
    // route leads onto it from the other end.
    const direction = this.track.signals[wanted.fromSignal].direction;
    if (wanted.entersLine && direction !== this.lineDirectionValue) {
      for (const active of this.active) {
        const other = routes[active.route];
        if (other.entersLine && this.track.signals[other.fromSignal].direction !== direction) return RouteRequest.LineBusy;
      }
      // A train just out of the station's throat is on its way to the line, or not yet off it.
      const { lineSections, lineApproachSections } = this.track;
      if ([...lineApproachSections, ...lineSections].some((section) => sectionOccupied[section])) return RouteRequest.LineBusy;
    }
    if (wanted.entersLine) this.lineDirectionValue = direction;

    for (const [turnout, reverse] of wanted.turnouts) if (turnout < turnouts.length) turnouts[turnout] = reverse;
    this.active.push({ route, entered: false });
    return RouteRequest.Set;
  }

  /** Cancels a set route that no train has entered yet. */
  cancel(route: number): boolean {
    const index = this.active.findIndex((active) => active.route === route);
    if (index < 0 || this.active[index].entered) return false;
    this.active.splice(index, 1);
    return true;
  }

  /** Drops every route, with the line set for `direction` (the trains have been put elsewhere). */
  reset(direction: Direction): void {
    this.active = [];
    this.lineDirectionValue = direction;
  }

  /** Follows trains through set routes; releases routes they have passed. */
  update(sectionOccupied: readonly boolean[]): void {
    const occupied = (section: number) => sectionOccupied[section] ?? false;
    for (const active of this.active) {
      if (!active.entered) active.entered = this.releaseSections[active.route].some(occupied);
    }
    // Release routes whose train has passed all their turnouts.
    this.active = this.active.filter((active) => !active.entered || this.releaseSections[active.route].some(occupied));
  }

  /** The set, not yet entered route starting at this signal, or NoId. */
  clearedRouteFrom(signal: number): number {
    const found = this.active.find((active) => !active.entered && this.track.routes[active.route].fromSignal === signal);
    return found ? found.route : NoId;
  }

  /** Any set route (entered or not) starting at this signal, or NoId. */
  activeRouteFrom(signal: number): number {
    const found = this.active.find((active) => this.track.routes[active.route].fromSignal === signal);
    return found ? found.route : NoId;
  }

  turnoutLocked(turnout: TurnoutId): boolean {
    return this.active.some((active) => this.track.routes[active.route].turnouts.some(([t]) => t === turnout));
  }

  /** Direction of traffic on the open line: Eastbound, Westbound or 0 (not yet set). */
  get lineDirection(): Direction | 0 {
    return this.lineDirectionValue;
  }

  /** Turns the line round (e.g. a train changing cab on the line); only if it is empty. */
  setLineDirection(direction: Direction | 0): boolean {
    if (direction === this.lineDirectionValue) return true;
    if (this.active.some((active) => this.track.routes[active.route].entersLine)) return false;
    this.lineDirectionValue = direction;
    return true;
  }

  get activeRoutes(): readonly ActiveRoute[] {
    return this.active;
  }

  /** Track sections a route runs over (from its signal to the next signal or a closed end). */
  routeSections(route: number): readonly number[] {
    return this.routeSectionsList[route];
  }
}
