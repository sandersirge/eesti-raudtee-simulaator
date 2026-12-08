import { TimetableStop } from './timetable';

/** An announcement shows (and the chime sounds) for this long. */
export const AnnouncementSeconds = 10;

/**
 * The automatic passenger information of the train: after leaving a stop it announces the next
 * one ("Järgmine peatus: Laanemäe"), and on arriving the stop itself; at the destination that
 * it is the end of the line. Each announcement starts with the chime.
 */
export class PassengerInfo {
  private textValue = '';
  private atSeconds = -Infinity;
  private countValue = 0;

  constructor(private readonly stops: readonly TimetableStop[]) {}

  /** The train has left stop `index`. */
  departed(index: number, now: number): void {
    const next = this.stops[index + 1];
    if (!next) return;
    const last = index + 1 === this.stops.length - 1;
    this.announce(`Järgmine peatus: ${next.name}${last ? ', lõpp-peatus' : ''}.`, now);
  }

  /** The train has stopped at stop `index`. */
  arrived(index: number, now: number): void {
    const stop = this.stops[index];
    if (!stop) return;
    const last = index === this.stops.length - 1;
    this.announce(last ? `${stop.name}. Lõpp-peatus, palun väljuge rongist.` : `${stop.name}.`, now);
  }

  /** The announcement being made, if any. */
  text(now: number): string | null {
    return now - this.atSeconds < AnnouncementSeconds ? this.textValue : null;
  }

  /** How many announcements were made (a new one sounds the chime). */
  get count(): number {
    return this.countValue;
  }

  private announce(text: string, now: number): void {
    this.textValue = text;
    this.atSeconds = now;
    ++this.countValue;
  }
}
