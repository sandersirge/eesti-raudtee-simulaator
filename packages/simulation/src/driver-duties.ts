// What the driver must do at the whistle boards, the air gap and the neutral section, ported from
// RailwaySimulation::checkDriverDuties in the C++ simulator.
import { PantographClearHeight } from './constants';
import * as layout from './layout';
import { Direction, SignKind, TrackSign } from './track';
import { Train } from './train';

/** Under the dead wire of the neutral section. */
export const inNeutralSection = (x: number): boolean =>
  x >= layout.NeutralSectionStartMeters && x <= layout.NeutralSectionEndMeters;

/** Under the span of the air gap, where a raised pantograph would bridge the two sections. */
export const inAirGap = (x: number): boolean => x >= layout.AirGapStartMeters && x <= layout.AirGapEndMeters;

/** A message for the driver and how long to show it (0: the usual time). */
export interface DutyMessage {
  text: string;
  seconds: number;
}

/**
 * Follows the driver through one run:
 *  - whistle boards (juhend 27.7.1): the horn must sound from a little before the board until a
 *    little past it;
 *  - the air gap: while its indicator (vooluvõtturi allalaskmine) is lit, the pantograph must be
 *    down under the gap span, or it draws an arc bridging the two sections;
 *  - the neutral section: entering it with the traction on draws an arc at the section insulator.
 * Arcs are counted with the time of the last one, for the flash at the pantograph.
 */
export class DriverDuties {
  airGapLit = false;
  private hornOn = false;
  private lastHornX: number | null = null;
  /** A board passed: the horn must sound before here. */
  private whistleDeadline: number | null = null;
  private missedWhistlesValue = 0;
  private inAirGapValue = false;
  private airGapArced = false;
  private airGapViolationsValue = 0;
  private inNeutralSectionValue = false;
  private neutralSectionViolationsValue = 0;
  private arcCountValue = 0;
  private lastArcTime = Number.NEGATIVE_INFINITY;

  /** The driver's horn, set every frame. */
  setHorn(on: boolean): void {
    this.hornOn = on;
  }

  get horn(): boolean {
    return this.hornOn;
  }

  /** After a cab change the duties start afresh for the new direction. */
  resetWhistle(): void {
    this.whistleDeadline = null;
    this.lastHornX = null;
  }

  /**
   * The train's front moved from oldFront to newFront (its pantograph height and electric state
   * as now); tractionNotch is what the driver has the lever at. Returns the messages for the
   * driver.
   */
  update(
    oldFront: number,
    newFront: number,
    train: Train,
    signs: readonly TrackSign[],
    tractionNotch: number,
    timeSeconds: number,
  ): DutyMessage[] {
    const messages: DutyMessage[] = [];
    const direction: Direction = train.direction;
    const d = direction;
    const passed = (x: number) => (x - oldFront) * d > 0 && (x - newFront) * d <= 0;
    if (this.hornOn) {
      this.lastHornX = newFront;
      this.whistleDeadline = null;
    }
    for (const sign of signs) {
      if (sign.direction !== direction || !passed(sign.positionMeters)) continue;
      if (sign.kind === SignKind.Whistle) {
        // Answered if the horn sounded shortly before the board, else it is due until a little past it.
        const justSounded =
          this.lastHornX !== null && (sign.positionMeters - this.lastHornX) * d <= layout.HornBeforeBoardMeters;
        if (!justSounded) this.whistleDeadline = sign.positionMeters + d * layout.HornAfterBoardMeters;
      }
      if (sign.kind === SignKind.PantographDown && this.airGapLit && train.electric)
        messages.push({
          text:
            'Vooluvõtturi allalaskmise näidik vilgub: lase vooluvõttur alla (P) ja tõsta üles alles ' +
            'märgi „vooluvõttur üles tõsta“ järel.',
          seconds: layout.AirGapMessageSeconds,
        });
      if (sign.kind === SignKind.NeutralSection && train.electric)
        messages.push({
          text: 'Neutraalsektsioon ees: veomootorid välja (veojõud OFF) kuni sektsiooni lõpuni.',
          seconds: layout.NeutralSectionMessageSeconds,
        });
    }
    if (this.whistleDeadline !== null && (newFront - this.whistleDeadline) * d >= 0) {
      this.whistleDeadline = null;
      ++this.missedWhistlesValue;
      messages.push({ text: 'Vile andmata vilemärgi juures!', seconds: 0 });
    }
    if (!train.electric) return messages;

    const pantograph = newFront - d * train.lengthMeters * 0.5;
    const gap = inAirGap(pantograph);
    if (gap && !this.inAirGapValue) this.airGapArced = false;
    this.inAirGapValue = gap;
    if (gap && this.airGapLit && train.pantographHeight > PantographClearHeight && !this.airGapArced) {
      this.airGapArced = true;
      ++this.airGapViolationsValue;
      this.strikeArc(timeSeconds);
      messages.push({ text: 'Õhkvahemikku sõideti tõstetud vooluvõtturiga: kaarlahendus kontaktvõrgus!', seconds: 0 });
    }

    const neutral = inNeutralSection(pantograph);
    if (neutral && !this.inNeutralSectionValue && train.pantographOnWire && tractionNotch > 0) {
      ++this.neutralSectionViolationsValue;
      this.strikeArc(timeSeconds);
      messages.push({ text: 'Neutraalsektsiooni sõideti veojõuga: kaarlahendus sektsioonisolaatoril!', seconds: 0 });
    }
    this.inNeutralSectionValue = neutral;
    return messages;
  }

  /** A whistle board has been passed and the horn is still due. */
  get whistleDue(): boolean {
    return this.whistleDeadline !== null;
  }

  /** Whistle boards passed without sounding the horn. */
  get missedWhistles(): number {
    return this.missedWhistlesValue;
  }

  /** Times the pantograph ran up under the lit air gap. */
  get airGapViolations(): number {
    return this.airGapViolationsValue;
  }

  /** Times the train entered the neutral section with the traction on. */
  get neutralSectionViolations(): number {
    return this.neutralSectionViolationsValue;
  }

  /** Arcs drawn at the pantograph. */
  get arcCount(): number {
    return this.arcCountValue;
  }

  secondsSinceArc(timeSeconds: number): number {
    return timeSeconds - this.lastArcTime;
  }

  private strikeArc(timeSeconds: number): void {
    ++this.arcCountValue;
    this.lastArcTime = timeSeconds;
  }
}
