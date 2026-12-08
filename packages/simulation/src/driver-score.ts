import * as C from './constants';
import { delayText } from './timetable';

/** What the driver did wrong (and how the run ended), counted by the simulation during a run. */
export interface DriverRecord {
  /** Signals (or crossing barrier signals) passed at danger. */
  spads: number;
  /** With the traffic train or a car on the crossing. */
  collisions: number;
  /** Ran into a buffer stop faster than walking pace. */
  bufferStopImpacts: number;
  /** The train protection braked for overspeed. */
  protectionInterventions: number;
  /** The vigilance device braked (not confirmed in time). */
  vigilanceBrakes: number;
  /** Over the permitted speed (warned, not braked). */
  overspeedWarnings: number;
  /** Whistle boards passed without the horn. */
  missedWhistles: number;
  /** Ran through the lit air gap with the pantograph up. */
  airGapArcs: number;
  /** Entered the neutral section with the traction on. */
  neutralSectionArcs: number;
  /** The driver's emergency brake used at speed. */
  needlessEmergencyBrakes: number;
  /** Timetabled stops run through. */
  missedStops: number;
  /** Left a stop before the timetable. */
  earlyDepartures: number;
  /** Left a stop without opening the doors. */
  doorsNotOpened: number;
  /** Closed the doors and left while passengers still waited to board. */
  passengersLeftBehind: number;
  /** Asked for traction with the doors open (the interlock held the train). */
  tractionWithDoorsOpen: number;
  /** How late the train arrived at the destination (negative: early); null if not known. */
  arrivalDelaySeconds: number | null;
  /**
   * Where the front stopped from the first-car stop board at the destination: positive past it
   * (overshot), negative short of it. Null while the run is not finished.
   */
  stopErrorMeters: number | null;
  seconds: number;
  distanceMeters: number;
}

export const emptyDriverRecord = (): DriverRecord => ({
  spads: 0,
  collisions: 0,
  bufferStopImpacts: 0,
  protectionInterventions: 0,
  vigilanceBrakes: 0,
  overspeedWarnings: 0,
  missedWhistles: 0,
  airGapArcs: 0,
  neutralSectionArcs: 0,
  needlessEmergencyBrakes: 0,
  missedStops: 0,
  earlyDepartures: 0,
  doorsNotOpened: 0,
  passengersLeftBehind: 0,
  tractionWithDoorsOpen: 0,
  arrivalDelaySeconds: null,
  stopErrorMeters: null,
  seconds: 0,
  distanceMeters: 0,
});

/** One line of the score sheet: what happened and the points it cost (0 for a remark). */
export interface ScoreLine {
  text: string;
  points: number;
}

export interface DriverScore {
  /** 0..100 */
  points: number;
  grade: string;
  lines: ScoreLine[];
}

const meters = (value: number) => `${value.toFixed(1)} m`;

/** Scores a run: 100 points, less a deduction for each mistake, in the order of their weight. */
export function scoreRun(record: DriverRecord): DriverScore {
  const lines: ScoreLine[] = [];
  let points = C.MaxScore;
  const deduct = (count: number, each: number, text: string) => {
    if (count <= 0) return;
    const cost = count * each;
    points -= cost;
    lines.push({ text: count > 1 ? `${text} ×${count}` : text, points: -cost });
  };
  deduct(record.collisions, C.CollisionPenalty, 'Kokkupõrge');
  deduct(record.spads, C.SpadPenalty, 'Punase foori möödasõit');
  deduct(record.missedStops, C.MissedStopPenalty, 'Peatus vahele jäetud');
  deduct(record.bufferStopImpacts, C.BufferStopPenalty, 'Puhverpiirdesse sõit');
  deduct(record.protectionInterventions, C.InterventionPenalty, 'Kiiruse ületamine: ALS rakendas hädapiduri');
  deduct(record.airGapArcs, C.AirGapArcPenalty, 'Õhkvahemik tõstetud vooluvõtturiga');
  deduct(record.earlyDepartures, C.EarlyDeparturePenalty, 'Väljumine enne graafikut');
  deduct(record.doorsNotOpened, C.DoorsNotOpenedPenalty, 'Uksed jäid peatuses avamata');
  deduct(record.passengersLeftBehind, C.PassengersLeftBehindPenalty, 'Reisijad jäid perroonile');
  deduct(record.tractionWithDoorsOpen, C.TractionWithDoorsOpenPenalty, 'Veojõud avatud ustega');
  deduct(record.neutralSectionArcs, C.NeutralSectionArcPenalty, 'Neutraalsektsiooni veojõuga');
  deduct(record.vigilanceBrakes, C.VigilanceBrakePenalty, 'Valvsust ei kinnitatud');
  deduct(record.missedWhistles, C.MissedWhistlePenalty, 'Vile andmata vilemärgi juures');
  deduct(record.needlessEmergencyBrakes, C.NeedlessEmergencyPenalty, 'Asjatu hädapidurdus');
  deduct(record.overspeedWarnings, C.OverspeedWarningPenalty, 'Lubatud kiiruse ületamine');

  // Stopping at the first-car stop board of the destination: overshooting it is worse than
  // stopping short (the train may stand past the platform or foul the signal).
  if (record.stopErrorMeters !== null) {
    const error = record.stopErrorMeters;
    const off = Math.abs(error);
    if (off <= C.AccurateStopMeters) lines.push({ text: `Täpne peatumine (${meters(off)})`, points: 0 });
    else {
      let cost = off <= C.GoodStopMeters ? C.GoodStopPenalty : off <= C.FairStopMeters ? C.FairStopPenalty : C.PoorStopPenalty;
      if (error > 0) cost *= C.OvershootFactor;
      points -= cost;
      lines.push({
        text: `Peatus ${meters(off)} ${error > 0 ? 'üle' : 'enne'} peatuskoha märgi`,
        points: -cost,
      });
    }
  }

  // Punctuality at the destination: a little late is on time, beyond that it costs more.
  if (record.arrivalDelaySeconds !== null) {
    const late = record.arrivalDelaySeconds;
    const when = ` (${delayText(late)})`;
    if (late <= C.PunctualSeconds) lines.push({ text: `Saabumine graafikus${when}`, points: 0 });
    else {
      const cost = late <= C.SlightlyLateSeconds ? C.SlightlyLatePenalty : late <= C.LateSeconds ? C.LatePenalty : C.VeryLatePenalty;
      points -= cost;
      lines.push({ text: `Hilinemine${when}`, points: -cost });
    }
  }

  const clamped = Math.min(Math.max(points, 0), C.MaxScore);
  if (lines.length === 0) lines.push({ text: 'Vigu ei olnud', points: 0 });
  const grade =
    clamped >= C.ExcellentScore
      ? 'Suurepärane'
      : clamped >= C.GoodScore
        ? 'Hea'
        : clamped >= C.FairScore
          ? 'Rahuldav'
          : 'Vajab harjutamist';
  return { points: clamped, grade, lines };
}
