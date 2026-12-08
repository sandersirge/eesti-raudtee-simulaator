// Ported from the C++ tests driverScoreCountsMistakes, timetableNotesStops and
// runEndsAtTheDestination.
import { describe, expect, it } from 'vitest';
import * as C from './constants';
import { emptyDriverRecord, scoreRun } from './driver-score';
import * as layout from './layout';
import { RailwaySimulation } from './railway-simulation';
import { clockText, delayText, StopEvent, Timetable } from './timetable';
import { Eastbound, Track } from './track';
import { TrainControls } from './train-controls';

describe('driver score', () => {
  it('counts the mistakes', () => {
    const clean = scoreRun(emptyDriverRecord());
    expect(clean.points).toBe(C.MaxScore);
    expect(clean.grade).toBe('Suurepärane');
    expect(clean.lines).toHaveLength(1);

    const score = scoreRun({ ...emptyDriverRecord(), missedWhistles: 2, spads: 1, stopErrorMeters: 1 }); // accurate stop: a remark
    expect(score.points).toBe(C.MaxScore - 2 * C.MissedWhistlePenalty - C.SpadPenalty);
    expect(score.lines).toHaveLength(3);
    expect(score.lines[0].points).toBe(-C.SpadPenalty); // heaviest first
    expect(score.lines[1].text).toContain('×2');

    // Overshooting the stop board costs more than stopping as far short of it.
    const shortStop = scoreRun({ ...emptyDriverRecord(), stopErrorMeters: -10 });
    const overshoot = scoreRun({ ...emptyDriverRecord(), stopErrorMeters: 10 });
    expect(overshoot.points).toBeLessThan(shortStop.points);
    expect(shortStop.points).toBe(C.MaxScore - C.FairStopPenalty);

    const wreck = scoreRun({ ...emptyDriverRecord(), collisions: 2 });
    expect(wreck.points).toBe(0);
    expect(wreck.grade).toBe('Vajab harjutamist');
  });
});

describe('timetable', () => {
  it('notes the stops', () => {
    const timetable = new Timetable(new Track(), Eastbound);
    expect(timetable.stops).toHaveLength(3);
    expect(timetable.stops[1].name).toBe('Laanemäe');
    expect(timetable.stops[1].halt).toBe(true);
    expect(timetable.stops[1].stopBoardMeters).toBeCloseTo(layout.HaltFirstCarStopMeters, 2);
    expect(timetable.stops[2].stopBoardMeters).toBeCloseTo(layout.TerminusFirstCarStopMeters, 2);
    // Waiting past the departure time makes the train late; leaving then is no early departure.
    expect(timetable.update(90, 780, 0)).toBe(StopEvent.None);
    expect(timetable.delaySeconds(90)).toBeCloseTo(30, 2);
    expect(timetable.update(90, 780, 10)).toBe(StopEvent.Departed);
    expect(timetable.delaySeconds(200)).toBeCloseTo(30, 2);
    // Running through the halt is a missed stop; the arrival at the destination is noted.
    expect(timetable.update(300, 6700, 80)).toBe(StopEvent.None);
    expect(timetable.update(310, layout.HaltPlatformEndMeters + 1, 80)).toBe(StopEvent.Missed);
    expect(timetable.missedStops).toBe(1);
    expect(timetable.update(500, 10310, 0)).toBe(StopEvent.Arrived);
    expect(timetable.destinationDelaySeconds).toBeCloseTo(-100, 2);
    expect(clockText(600)).toBe('12:10');
    expect(clockText(61, true)).toBe('12:01:01');
    expect(delayText(83)).toBe('+1:23');
    expect(delayText(-40)).toBe('-0:40');
    expect(delayText(0.2)).toBe('0:00');
  });
});

/**
 * Drives the whole line like a careful driver: within the permitted speed, coasting through the
 * neutral section, stopping at each timetabled stop's board, letting the passengers off and on and
 * leaving on time (or, with keepTimetable off, as soon as the doors are closed).
 */
function driveTimetable(simulation: RailwaySimulation, keepTimetable: boolean): void {
  simulation.setHorn(true);
  for (let frame = 0; frame < 60 * 1800 && !simulation.runFinished; ++frame) {
    const train = simulation.playerTrain;
    const timetable = simulation.timetable;
    const d = train.direction;
    const speed = train.speedKmh / 3.6;
    let index = timetable.currentStop;
    // Time to go: aim for the next stop.
    if (
      timetable.atStop &&
      index + 1 < timetable.stops.length &&
      (!keepTimetable || simulation.simulationTimeSeconds >= (timetable.stops[index].departureSeconds ?? 0))
    )
      ++index;
    index = Math.min(index, timetable.stops.length - 1);
    const stop = timetable.stops[index];
    const left = (stop.stopBoardMeters - 2 * d - train.frontPositionMeters) * d;
    let controls: TrainControls = { tractionNotch: 4, brakeNotch: 0 };
    if (left < (speed * speed) / (2 * 0.6) + 10)
      controls = { tractionNotch: 0, brakeNotch: left < 1 || speed > 2 ? C.ServiceBrakeNotch : 0 };
    if (left < 40 && speed < 2 && left > 1) controls = { tractionNotch: 1, brakeNotch: 0 };
    if (train.speedKmh > simulation.protectionStatus.permittedSpeedKmh - 8) controls = { tractionNotch: 0, brakeNotch: 2 };
    const front = train.frontPositionMeters;
    if (front > layout.NeutralSectionStartMeters - 40 && front < layout.NeutralSectionEndMeters + 160 && controls.tractionNotch > 0)
      controls = { tractionNotch: 0, brakeNotch: 0 };
    if (timetable.atStop && index === timetable.currentStop) controls = { tractionNotch: 0, brakeNotch: C.ServiceBrakeNotch }; // waiting for the departure time
    if (simulation.protectionStatus.emergencyBrake && train.speedKmh < 0.1) controls = { tractionNotch: 0, brakeNotch: 4 };
    // At a stop the doors open for the passengers and close once they are through.
    const { doors, passengers } = simulation;
    if (train.speedKmh < 0.1 && passengers.stopIndex >= 0 && !passengers.exchangeDone && doors.closed) simulation.toggleDoors();
    if (passengers.exchangeDone && doors.open) simulation.toggleDoors();
    if (!doors.closed) controls = { tractionNotch: 0, brakeNotch: C.ServiceBrakeNotch };
    simulation.update(1 / 60, controls);
  }
}

describe('a whole run', () => {
  it('ends at the destination with a full score for a careful driver', () => {
    for (const scenario of [0, 2]) {
      const simulation = new RailwaySimulation({ scenario });
      driveTimetable(simulation, true);
      expect(simulation.runFinished).toBe(true);
      const record = simulation.driverRecord;
      expect(Math.abs(record.stopErrorMeters ?? 99)).toBeLessThan(C.AccurateStopMeters);
      expect(record.distanceMeters).toBeGreaterThan(9000);
      expect([record.spads, record.collisions, record.bufferStopImpacts]).toEqual([0, 0, 0]);
      // A careful driver keeps the timetable: every stop served, none left early, on time.
      expect([record.missedStops, record.earlyDepartures, record.neutralSectionArcs]).toEqual([0, 0, 0]);
      expect(record.arrivalDelaySeconds).not.toBeNull();
      expect(record.arrivalDelaySeconds!).toBeLessThanOrEqual(C.PunctualSeconds);
      expect(record.arrivalDelaySeconds!).toBeGreaterThan(-120);
      expect(scoreRun(record).points).toBe(C.MaxScore);
    }

    // Leaving at once and running through the halt costs points.
    const hurried = new RailwaySimulation();
    driveTimetable(hurried, false);
    expect(hurried.runFinished).toBe(true);
    expect(hurried.driverRecord.earlyDepartures).toBe(2);

    // Standing still at the start platform does not end the run, and makes the train late.
    const idle = new RailwaySimulation();
    for (let frame = 0; frame < 60 * 90; ++frame) idle.update(1 / 60, { tractionNotch: 0, brakeNotch: 0 });
    expect(idle.runFinished).toBe(false);
    expect(idle.delaySeconds).toBeCloseTo(30, 1);
  }, 120_000);
});
