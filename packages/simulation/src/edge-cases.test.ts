// Situations off the beaten track: stopping in the wrong place, changing cabs at odd moments,
// trains meeting where they should not.
import { describe, expect, it } from 'vitest';
import * as C from './constants';
import { DoorState } from './doors';
import { DriverRecord } from './driver-score';
import { Interlocking, RouteRequest } from './interlocking';
import * as layout from './layout';
import { RailwaySimulation } from './railway-simulation';
import { Eastbound, Track, Westbound } from './track';

const run = (simulation: RailwaySimulation, seconds: number, tractionNotch = 0, brakeNotch = 0) => {
  for (let t = 0; t < seconds; t += 1 / 60) simulation.update(1 / 60, { tractionNotch, brakeNotch });
};

/** A run whose train has left the origin and made its journey, about to stop at stop `next`. */
function underway(next: number): RailwaySimulation {
  const simulation = new RailwaySimulation();
  simulation.placePlayerAt(5000);
  const { timetable } = simulation;
  timetable.update(60, 5000, 50); // leaves the origin
  if (next > 1) timetable.update(300, layout.HaltPlatformEndMeters + 50, 50); // runs through the halt
  simulation.passengers.depart();
  (simulation.driverRecord as DriverRecord).distanceMeters = 9000;
  return simulation;
}
const standAt = (simulation: RailwaySimulation, front: number) => {
  simulation.placePlayerAt(front);
  run(simulation, 1, 0, C.ServiceBrakeNotch);
};

describe('stopping in the wrong place', () => {
  it('beyond the destination platform ends the run with the stop missed', () => {
    const simulation = underway(2);
    standAt(simulation, layout.TerminusPlatformEndMeters + 12);
    run(simulation, 3);
    expect(simulation.runFinished).toBe(true);
    expect(simulation.timetable.stops[2].missed).toBe(true);
    expect(simulation.driverRecord.stopErrorMeters).toBeCloseTo(17, 0);
  });

  it('with only the front at the halt is no arrival yet: the train may draw up', () => {
    const simulation = underway(1);
    standAt(simulation, layout.HaltPlatformStartMeters + 20);
    expect(simulation.timetable.atStop).toBe(false);
    standAt(simulation, layout.HaltFirstCarStopMeters);
    expect(simulation.timetable.atStop).toBe(true);
    expect(simulation.toggleDoors()).toBe(true);
    expect(simulation.driverRecord.doorsNotOpened).toBe(0);
    expect(simulation.driverRecord.earlyDepartures).toBe(0);
  });
});

describe('changing cabs', () => {
  it('at the destination while the passengers get off still ends the run', () => {
    const simulation = underway(2);
    standAt(simulation, layout.TerminusFirstCarStopMeters);
    expect(simulation.toggleDoors()).toBe(true);
    run(simulation, 1);
    expect(simulation.changeCab()).toBe(true);
    run(simulation, 60);
    expect(simulation.doors.state).toBe(DoorState.Open);
    expect(simulation.runFinished).toBe(true);
    expect(simulation.driverRecord.stopErrorMeters).toBeCloseTo(0, 1);
  });
});

describe('two trains', () => {
  /** The player standing on the line facing west, the traffic train coming at it from there. */
  const faceToFace = (gapMeters: number) => {
    const simulation = new RailwaySimulation();
    simulation.placePlayerAt(3000);
    expect(simulation.changeCab()).toBe(true);
    const { playerTrain, trafficTrain } = simulation;
    const traffic = simulation['traffic']; // its driver, to put the train where it is wanted
    traffic.spawn();
    trafficTrain.setPositionMeters(playerTrain.frontPositionMeters - gapMeters);
    (traffic.path as number[]).splice(0, Infinity, ...simulation.playerPath);
    return simulation;
  };

  it('collide when the traffic train runs into the standing player', () => {
    const simulation = faceToFace(0.05);
    const { playerTrain, trafficTrain } = simulation;
    const front = playerTrain.frontPositionMeters;
    for (let i = 0; i < 100; ++i) trafficTrain.update(1 / 60, { tractionNotch: C.MaxTractionNotch, brakeNotch: 0 });
    expect(trafficTrain.speedKmh).toBeGreaterThan(3);
    run(simulation, 0.5);
    expect(simulation.driverRecord.collisions).toBe(1);
    expect(playerTrain.frontPositionMeters).toBeCloseTo(front, 3);
    expect(trafficTrain.frontPositionMeters).toBeLessThanOrEqual(front + 1e-6);
  });

  it('are not sent onto the single line against each other', () => {
    const track = new Track();
    const interlocking = new Interlocking(track);
    const turnouts = track.turnouts.map(() => false);
    const route = (name: string) => track.routes.findIndex((r) => r.name === name);
    interlocking.reset(Eastbound);
    // An eastbound train out of the throat but not yet past the westbound entry signal.
    const occupied = track.sections.map((s) => s.name === 'L1');
    expect(interlocking.request(route('B1 → liin'), turnouts, occupied)).toBe(RouteRequest.LineBusy);
    expect(interlocking.lineDirection).toBe(Eastbound);
    expect(interlocking.request(route('B1 → liin'), turnouts, occupied.map(() => false))).toBe(RouteRequest.Set);
    expect(interlocking.lineDirection).toBe(Westbound);
  });
});

describe('the simulation', () => {
  it('brings the traffic train back after the player was put further along', () => {
    const simulation = new RailwaySimulation();
    simulation.placePlayerAt(5000);
    expect(simulation.trafficTrainActive).toBe(false);
    run(simulation, 60);
    expect(simulation.trafficTrainActive).toBe(true);
  });

  it("leaves the caller's controls alone", () => {
    const simulation = new RailwaySimulation();
    simulation.toggleDoors();
    const controls = { tractionNotch: C.MaxTractionNotch, brakeNotch: 0 };
    for (let i = 0; i < 60; ++i) simulation.update(1 / 60, controls);
    expect(controls.tractionNotch).toBe(C.MaxTractionNotch);
  });

  it('tells of an early departure and of the doors left shut together', () => {
    const simulation = new RailwaySimulation();
    run(simulation, 5, C.MaxTractionNotch);
    expect(simulation.statusMessage).toContain('Väljumine enne graafikut');
    expect(simulation.statusMessage).toContain('Uksed jäid avamata');
  });
});
