import { describe, expect, it } from 'vitest';
import * as C from './constants';
import { DoorClosingSeconds, DoorState } from './doors';
import { RailwaySimulation } from './railway-simulation';
import { Train } from './train';
import { adhesionLimit, Weather } from './weather';

const run = (simulation: RailwaySimulation, seconds: number, tractionNotch = 0, brakeNotch = 0) => {
  for (let t = 0; t < seconds; t += 1 / 60) simulation.update(1 / 60, { tractionNotch, brakeNotch });
};

describe('doors and passengers', () => {
  it('open on the platform side, hold the train and let the passengers on', () => {
    const simulation = new RailwaySimulation();
    const { doors, passengers } = simulation;
    expect(passengers.stopIndex).toBe(0);
    expect(passengers.waiting).toBeGreaterThan(0);
    expect(simulation.toggleDoors()).toBe(true);
    // Track 1 at Näidisjaam has the island platform on its left going east.
    expect(doors.side).toBe(-1);
    run(simulation, 1);
    expect(doors.state).toBe(DoorState.Opening);
    // Traction is blocked while the doors are open; asking for it is noted once.
    run(simulation, 3, C.MaxTractionNotch);
    expect(simulation.playerTrain.speedKmh).toBe(0);
    expect(simulation.driverRecord.tractionWithDoorsOpen).toBe(1);
    run(simulation, 40);
    expect(passengers.exchangeDone).toBe(true);
    expect(passengers.onBoard).toBeGreaterThan(0);
    simulation.toggleDoors();
    run(simulation, DoorClosingSeconds + 0.5);
    expect(doors.closed).toBe(true);
    run(simulation, 5, C.MaxTractionNotch);
    expect(simulation.playerTrain.speedKmh).toBeGreaterThan(0);
    expect(simulation.driverRecord.doorsNotOpened).toBe(0);
    expect(simulation.driverRecord.passengersLeftBehind).toBe(0);
  });

  it('stay open on the platform side when the driver changes cabs', () => {
    const simulation = new RailwaySimulation();
    simulation.toggleDoors();
    run(simulation, 4);
    expect(simulation.changeCab()).toBe(true);
    // The platform on the left going east is on the right going west.
    expect(simulation.playerTrain.direction).toBe(-1);
    expect(simulation.doors.side).toBe(1);
  });

  it('are counted one by one, and the train announces the next stop after leaving', () => {
    const simulation = new RailwaySimulation();
    const { passengers, passengerInfo } = simulation;
    simulation.toggleDoors();
    run(simulation, 40);
    expect(passengers.boardedTotal).toBe(passengers.onBoard);
    expect(passengers.alightedTotal).toBe(0);
    simulation.toggleDoors();
    run(simulation, 5);
    expect(simulation.announcement).toBeNull();
    const before = passengerInfo.count;
    run(simulation, 70); // wait for the departure time
    for (let t = 0; t < 30 && passengerInfo.count === before; t += 0.1) run(simulation, 0.1, C.MaxTractionNotch);
    expect(passengerInfo.count).toBe(before + 1);
    expect(simulation.announcement).toBe(`Järgmine peatus: ${simulation.timetable.stops[1].name}.`);
    run(simulation, 15);
    expect(simulation.announcement).toBeNull();
  });

  it('stay shut away from a platform and while moving; leaving without opening them is a mistake', () => {
    const simulation = new RailwaySimulation();
    run(simulation, 10, C.MaxTractionNotch);
    expect(simulation.toggleDoors()).toBe(false); // moving
    expect(simulation.doors.closed).toBe(true);
    expect(simulation.driverRecord.doorsNotOpened).toBe(1); // left the origin with the doors shut

    const away = new RailwaySimulation();
    away.placePlayerAt(3000);
    expect(away.toggleDoors()).toBe(false);
  });
});

describe('rail grip', () => {
  it('is poorer on wet and snowy rail and varies along the line', () => {
    expect(adhesionLimit(Weather.Clear, 1000)).toBeGreaterThan(C.EmergencyBrakeMetersPerSecondSquared);
    const snow = [0, 200, 400, 600, 800].map((x) => adhesionLimit(Weather.Snow, x));
    expect(Math.max(...snow)).toBeLessThan(C.ServiceBrakeMetersPerSecondSquared);
    expect(Math.max(...snow) - Math.min(...snow)).toBeGreaterThan(0.05);
  });

  it('makes the wheels slide under the brake and lengthens the stop', () => {
    const stopFrom = (limit: number) => {
      const train = new Train('t', 0, 54, 160);
      train.setAdhesionLimit(limit);
      for (let i = 0; i < 60 * 60 && train.speedKmh < 100; ++i) train.update(1 / 60, { tractionNotch: 4, brakeNotch: 0 });
      let distance = 0;
      let slid = false;
      while (train.speedKmh > 0) {
        distance += train.update(1 / 60, { tractionNotch: 0, brakeNotch: C.ServiceBrakeNotch });
        slid ||= train.wheelSlip;
      }
      return { distance, slid };
    };
    const dry = stopFrom(Infinity);
    const wet = stopFrom(0.7);
    expect(dry.slid).toBe(false);
    expect(wet.slid).toBe(true);
    expect(wet.distance).toBeGreaterThan(dry.distance * 1.5);
  });
});
