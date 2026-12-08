// Ported from the C++ tests levelCrossingClosesAndOpens, barrierSignalsShowRedForAnObstacle,
// protectionStopsBeforeRedBarrierSignal, whistleBoardsNeedTheHorn,
// airGapNeedsThePantographDownWhenLit and neutralSectionNeedsTheTractionOff. The C++ drives
// through the whole RailwaySimulation; here a plain train runs along the main line at full
// traction with the duties followed, as the app's simulation service does it.
import { describe, expect, it } from 'vitest';
import { LineSpeedKmh, StopMarginMeters } from './constants';
import { DriverDuties, inNeutralSection } from './driver-duties';
import * as layout from './layout';
import { CrossingPhase, CrossingTiming, CrossingTrain, LevelCrossing } from './level-crossing';
import { Direction, Eastbound, Track, Westbound } from './track';
import { Train } from './train';
import { stopPointSpeedKmh } from './train-protection';

const track = new Track();
const newCrossing = () =>
  new LevelCrossing(layout.LevelCrossingMeters, layout.BarrierSignalBeforeCrossingMeters, layout.BarrierWarningSignalMeters);

describe('level crossing', () => {
  it('closes for an approaching train and opens after it', () => {
    const x = layout.LevelCrossingMeters;
    const crossing = newCrossing();
    const step = (seconds: number, trains: CrossingTrain[]) => {
      for (let t = 0; t < seconds; t += 0.1) crossing.update(0.1, trains);
    };
    const east = (front: number): CrossingTrain[] => [{ front, rear: front - 54, direction: Eastbound }];

    step(5, east(x - 2000));
    expect(crossing.phase).toBe(CrossingPhase.Open);
    expect(crossing.warningActive).toBe(false);

    // Within the approach: lights and bell first, barriers only after the warning time.
    step(1, east(x - 1000));
    expect(crossing.phase).toBe(CrossingPhase.Warning);
    expect(crossing.warningActive).toBe(true);
    expect(crossing.barrierLowered).toBe(0);
    step(CrossingTiming.warningSeconds + CrossingTiming.lowerSeconds + 0.5, east(x - 500));
    expect(crossing.phase).toBe(CrossingPhase.Closed);
    expect(crossing.barrierLowered).toBeCloseTo(1, 3);

    // On the crossing it stays closed; once the rear is past, the barriers rise.
    step(2, east(x + 30));
    expect(crossing.phase).toBe(CrossingPhase.Closed);
    step(1, east(x + 100));
    expect(crossing.phase).toBe(CrossingPhase.Raising);
    step(CrossingTiming.raiseSeconds + 0.5, east(x + 400));
    expect(crossing.phase).toBe(CrossingPhase.Open);
    expect(crossing.barrierLowered).toBe(0);

    // A westbound train approaching from the other side closes it too; one moving away does not.
    step(1, [{ front: x + 1000, rear: x + 1054, direction: Westbound }]);
    expect(crossing.phase).toBe(CrossingPhase.Warning);
    const other = newCrossing();
    other.update(0.1, east(x + 500));
    expect(other.phase).toBe(CrossingPhase.Open);
  });

  it('shows red barrier signals for an obstacle on the closing crossing', () => {
    const x = layout.LevelCrossingMeters;
    const crossing = newCrossing();
    expect(crossing.barrierSignalX(Eastbound)).toBeCloseTo(x - 15, 2);
    expect(crossing.barrierSignalX(Westbound)).toBeCloseTo(x + 15, 2);
    expect(crossing.warningSignalX(Eastbound)).toBeCloseTo(x - 815, 2);
    expect(crossing.warningSignalX(Westbound)).toBeCloseTo(x + 815, 2);

    // A car on the open crossing: no train coming, the barrier signals stay dark (11.5).
    crossing.blockFor(30);
    crossing.update(0.1, []);
    expect(crossing.obstacle).toBe(true);
    expect(crossing.barrierSignalRed).toBe(false);
    expect(crossing.stopPoints()).toEqual([]);

    // The crossing closes: red barrier signals (11.2), yellow warning signals (11.3).
    const coming: CrossingTrain[] = [{ front: x - 900, rear: x - 954, direction: Eastbound }];
    crossing.update(0.1, coming);
    expect(crossing.barrierSignalRed).toBe(true);
    expect(crossing.warningSignalYellow).toBe(true);
    expect(crossing.stopPoints().length).toBe(2);

    // The car gets away: dark again.
    for (let i = 0; i < 310; ++i) crossing.update(0.1, coming);
    expect(crossing.obstacle).toBe(false);
    expect(crossing.barrierSignalRed).toBe(false);
  });

  it('gives the train protection a stop point at a red barrier signal', () => {
    const x = layout.LevelCrossingMeters - layout.BarrierSignalBeforeCrossingMeters;
    const at = (front: number) => {
      const train = new Train('Test', front, 54, LineSpeedKmh);
      while (train.speedKmh < 30) train.update(0.05, { tractionNotch: 4, brakeNotch: 0 });
      return train;
    };
    // 200 m before the stop line: v = sqrt(2 * 1.0 * 200) m/s = 72 km/h.
    const train = at(x - StopMarginMeters - 200);
    const points = [
      { x, direction: Eastbound },
      { x: x + 30, direction: Westbound },
    ];
    expect(Math.abs(stopPointSpeedKmh(train, points, LineSpeedKmh) - 72)).toBeLessThanOrEqual(0.1);
    // Points for the other direction, or behind the train, do not count.
    expect(stopPointSpeedKmh(at(x + 5), [{ x, direction: Eastbound }], LineSpeedKmh)).toBeCloseTo(LineSpeedKmh, 2);
    expect(stopPointSpeedKmh(train, [{ x: x + 30, direction: Westbound }], LineSpeedKmh)).toBeCloseTo(LineSpeedKmh, 2);
  });
});

/** What the driver does each frame, before the duties are checked. */
interface Driver {
  traction: number;
  raise?: boolean;
}

/**
 * Runs a train at full traction from `from` until its front passes `until`, the horn held
 * throughout or never; `drive` may change the traction and the pantograph each frame. Traction
 * is cut under the neutral section's dead wire, as in the simulation.
 */
function drive(
  from: number,
  direction: Direction,
  until: number,
  horn: boolean,
  airGapLit: boolean,
  driver: (train: Train) => Driver = () => ({ traction: 4 }),
): { duties: DriverDuties; train: Train; time: number } {
  const train = new Train('FLIRT', from, 54, LineSpeedKmh, direction);
  const duties = new DriverDuties();
  duties.airGapLit = airGapLit;
  duties.setHorn(horn);
  const dt = 1 / 60;
  let time = 0;
  for (let frame = 0; frame < 60 * 600 && (until - train.frontPositionMeters) * direction > 0; ++frame) {
    const wanted = driver(train);
    if (wanted.raise !== undefined && wanted.raise !== train.pantographRaised) train.setPantographRaised(wanted.raise);
    const traction = train.electric && inNeutralSection(train.pantographPositionMeters) ? 0 : wanted.traction;
    const old = train.frontPositionMeters;
    const moved = train.update(dt, { tractionNotch: traction, brakeNotch: 0 });
    train.setPositionMeters(old + direction * moved);
    time += dt;
    duties.update(old, train.frontPositionMeters, train, track.signs, wanted.traction, time);
  }
  expect((until - train.frontPositionMeters) * direction).toBeLessThanOrEqual(0);
  return { duties, train, time };
}

describe('driver duties', () => {
  const start = layout.PlayerStartFrontMeters;

  it('needs the horn at whistle boards', () => {
    const past = layout.WhistleSignMeters + layout.HornAfterBoardMeters + 20;
    expect(drive(start, Eastbound, past, false, false).duties.missedWhistles).toBe(1);
    expect(drive(start, Eastbound, past, true, false).duties.missedWhistles).toBe(0);
  });

  it('needs the pantograph down under the air gap while its indicator is lit', () => {
    const past = layout.AirGapEndMeters + layout.PantographUpAfterMeters + 100;
    const indicator = layout.AirGapStartMeters - layout.AirGapIndicatorBeforeMeters;
    // Lit and run through with the pantograph up (even with the traction off): an arc.
    const coasting = drive(start, Eastbound, past, true, true, (t) => ({
      traction: t.frontPositionMeters > indicator ? 0 : 4,
    }));
    expect(coasting.duties.airGapViolations).toBe(1);
    expect(coasting.duties.arcCount).toBe(1);
    expect(drive(start, Eastbound, past, true, true).duties.airGapViolations).toBe(1);
    const dark = drive(start, Eastbound, past, true, false);
    expect(dark.duties.airGapViolations).toBe(0);
    expect(dark.duties.arcCount).toBe(0);
    expect(dark.duties.secondsSinceArc(dark.time)).toBeGreaterThan(1000);

    // Lowered at the indicator and raised again past the "üles tõsta" sign: no arc.
    const lowering = drive(start, Eastbound, past, true, true, (t) => {
      const x = t.frontPositionMeters;
      const down = x >= indicator && x < layout.AirGapEndMeters + layout.PantographUpAfterMeters;
      return { traction: 4, raise: !down };
    });
    expect(lowering.duties.airGapViolations).toBe(0);
    expect(lowering.train.pantographRaised).toBe(true);
  });

  it('needs the traction off into the neutral section', () => {
    // Westbound from Metsaküla through the neutral section.
    const from = layout.TerminusStartFrontMeters;
    const past = layout.NeutralSectionStartMeters - 100;
    const careless = drive(from, Westbound, past, true, false);
    expect(careless.duties.neutralSectionViolations).toBe(1);
    expect(careless.duties.arcCount).toBe(1);

    // Traction off from the sign until the whole train is through: no arc, and no power while
    // the pantograph is under the dead wire even with the lever up.
    let speedIn = -1;
    let gainedSpeed = false;
    const careful = drive(from, Westbound, past, true, false, (t) => {
      const dead = inNeutralSection(t.pantographPositionMeters);
      if (dead) {
        if (speedIn < 0) speedIn = t.speedKmh;
        gainedSpeed ||= t.speedKmh > speedIn + 0.01;
      }
      const offStretch =
        t.frontPositionMeters < layout.NeutralSectionEndMeters + layout.NeutralSectionSignBeforeMeters &&
        t.rearPositionMeters > layout.NeutralSectionStartMeters;
      return { traction: offStretch && !dead ? 0 : 4 };
    });
    expect(careful.duties.neutralSectionViolations).toBe(0);
    expect(speedIn).toBeGreaterThan(0);
    expect(gainedSpeed).toBe(false);
  });
});
