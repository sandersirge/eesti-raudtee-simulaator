// Ported from the C++ tests simulationStartsOnTheNetwork, westboundScenarioStartsAtMetsakula,
// recklessDriverIsAlwaysProtected (and its westbound and randomized variants),
// trafficTrainStopsAtTheHalt, cabChange, cabChangeOnTheLineTurnsTheLine,
// temporarySpeedRestriction, seededRunsAreDeterministic, stuckCarStopsTheTrain and
// pantographSparksWithFrostAndSpeed.
import { describe, expect, it } from 'vitest';
import { BlockSignalling } from './block-signalling';
import * as C from './constants';
import * as layout from './layout';
import { RailwaySimulation, RandomScenario, Scenario, ScenarioCount, SimulationOptions } from './railway-simulation';
import { Weather } from './weather';
import { SignalAspect } from './signal';
import { Direction, Eastbound, SignKind, Track, Westbound } from './track';
import { Train } from './train';
import { TrainControls } from './train-controls';
import { curveSpeedKmh, restrictionSpeedKmh, SpeedRestriction, TrainProtection } from './train-protection';

const track = new Track();
const Step = 1 / 60;
/** Timeout for the tests that drive whole runs. */
const LongRun = 120_000;

const sig = (name: string, x: number): number => {
  const i = track.signals.findIndex((s) => s.name === name && Math.abs(s.positionMeters - x) < 0.5);
  if (i < 0) throw new Error(`No signal ${name} at ${x}`);
  return i;
};
const route = (name: string): number => track.routes.findIndex((r) => r.name === name);
const section = (name: string): number => track.sections.findIndex((s) => s.name === name);
const controls = (tractionNotch: number, brakeNotch: number): TrainControls => ({ tractionNotch, brakeNotch });

/** Full power; after an emergency stop the brake to HÄDA to release it. */
const reckless = (simulation: RailwaySimulation): TrainControls =>
  simulation.protectionStatus.emergencyBrake && simulation.playerTrain.speedKmh < 0.1 ? controls(0, 4) : controls(4, 0);

describe('railway simulation', () => {
  it('starts on the network', () => {
    const simulation = new RailwaySimulation();
    expect(simulation.scenario).toBe(Scenario.NaidisjaamTrack1);
    expect(simulation.weather).toBe(Weather.Clear);
    expect(simulation.speedRestrictions).toHaveLength(0);
    // Player at the island platform on track 1, traffic train approaching from the west.
    expect(simulation.playerPath).toEqual([track.segmentNamed('1')]);
    expect(simulation.playerTrain.direction).toBe(Eastbound);
    expect(simulation.sectionOccupancy[section('1P')]).toBe(true);
    expect(simulation.sectionOccupancy[section('pea')]).toBe(true);
    expect(simulation.sectionOccupancy[section('2P')]).toBe(false);
    // The automatic dispatcher sets the player's route straight on and the traffic train's route
    // onto the loop: A1 clears, A shows two yellows (loop, A2 closed).
    expect(simulation.playerRoute).toBe(route('A1 → liin'));
    expect(simulation.signalStates[sig('A1', layout.ExitSignalsMeters)].aspect).toBe(SignalAspect.Green);
    expect(simulation.signalStates[sig('A', layout.EntrySignalMeters)].aspect).toBe(SignalAspect.TwoYellows);
    // The line is set eastbound: the westbound block signals are dark.
    expect(simulation.interlocking.lineDirection).toBe(Eastbound);
    expect(simulation.signalStates[sig('4', 3200)].dark).toBe(true);
    expect(simulation.signalStates[sig('13', 2500)].dark).toBe(false);
    // Far from any signal: call-on refused with a message.
    expect(simulation.requestCallOn()).toBe(false);
    expect(simulation.statusMessage).not.toBe('');
  });

  it('starts westbound at Metsaküla', () => {
    const simulation = new RailwaySimulation({ seed: 1, scenario: Scenario.MetsakulaTrack1 });
    const train = simulation.playerTrain;
    expect(simulation.scenario).toBe(Scenario.MetsakulaTrack1);
    expect(train.direction).toBe(Westbound);
    expect(train.frontPositionMeters).toBeCloseTo(layout.TerminusStartFrontMeters, 2);
    expect(train.rearPositionMeters).toBeGreaterThan(train.frontPositionMeters);
    expect(simulation.playerPath).toEqual([track.segmentNamed('M1')]);
    expect(simulation.sectionOccupancy[section('M1P')]).toBe(true);
    expect(simulation.playerRoute).toBe(route('B1 → liin'));
    expect(simulation.signalStates[sig('B1', layout.TerminusExitSignalsMeters)].aspect).toBe(SignalAspect.Green);
    expect(simulation.interlocking.lineDirection).toBe(Westbound);
    expect(simulation.signalStates[sig('13', 2500)].dark).toBe(true);
    expect(simulation.nextSignalForPlayer?.signal.name).toBe('B1');
    expect(simulation.nextSignalForPlayer?.signal.positionMeters).toBeCloseTo(layout.TerminusExitSignalsMeters, 2);

    const track2 = new RailwaySimulation({ seed: 1, scenario: Scenario.MetsakulaTrack2 });
    expect(track2.playerPath).toEqual([track.segmentNamed('M2')]);
    expect(track2.playerRoute).toBe(route('B2 → liin'));
    expect(track2.turnouts[3]).toBe(true);
  });

  // Reckless driver: full power, never brakes, only acknowledges emergency stops. The protection
  // must prevent every SPAD and collision, and nothing may jump backwards.
  const recklessRun = (options: SimulationOptions) => {
    const simulation = new RailwaySimulation(options);
    const lineEnd = track.lengthMeters;
    const progress = () => simulation.playerTrain.frontPositionMeters * simulation.playerTrain.direction;
    let previousProgress = progress();
    let trafficWasActive = simulation.trafficTrainActive;
    let spads = 0;
    let collisions = 0;
    let backwards = 0;
    let overlaps = 0;
    let outside = 0;
    let trafficCycles = 0;
    for (let frame = 0; frame < 60 * 600; ++frame) {
      simulation.update(Step, reckless(simulation));
      const player = simulation.playerTrain;
      spads += simulation.protectionStatus.spad ? 1 : 0;
      collisions += simulation.collided ? 1 : 0;
      backwards += progress() < previousProgress - 1e-4 ? 1 : 0;
      previousProgress = progress();
      const playerLow = Math.min(player.frontPositionMeters, player.rearPositionMeters);
      const playerHigh = Math.max(player.frontPositionMeters, player.rearPositionMeters);
      outside += player.frontPositionMeters < 0 || player.frontPositionMeters > lineEnd ? 1 : 0;
      // The two trains must never overlap on a shared segment.
      if (simulation.trafficTrainActive) {
        const traffic = simulation.trafficTrain;
        const trafficLow = Math.min(traffic.frontPositionMeters, traffic.rearPositionMeters);
        const trafficHigh = Math.max(traffic.frontPositionMeters, traffic.rearPositionMeters);
        for (const segment of simulation.playerPath)
          if (simulation.trafficPath.includes(segment)) {
            const s = track.segments[segment];
            overlaps += Math.max(playerLow, trafficLow, s.startX) < Math.min(playerHigh, trafficHigh, s.endX) ? 1 : 0;
          }
      }
      if (!simulation.trafficTrainActive && trafficWasActive) ++trafficCycles;
      trafficWasActive = simulation.trafficTrainActive;
    }
    expect({ spads, collisions, backwards, overlaps, outside }).toEqual({
      spads: 0,
      collisions: 0,
      backwards: 0,
      overlaps: 0,
      outside: 0,
    });
    expect(trafficCycles).toBeGreaterThanOrEqual(1); // the traffic train made it through the station
  };

  it('always protects a reckless driver', () => recklessRun({}), LongRun);
  it('always protects a reckless westbound driver', () => {
    recklessRun({ seed: 1, scenario: Scenario.MetsakulaTrack1 });
    recklessRun({ seed: 1, scenario: Scenario.MetsakulaTrack2 });
  }, LongRun);
  it('protects reckless drivers in randomized runs', () => {
    for (const seed of [3, 11]) recklessRun({ seed, scenario: RandomScenario, randomize: true });
  }, LongRun);

  // Traffic trains bound for Metsaküla stop at the halt's stop board before running on.
  it('stops the traffic train at the halt', () => {
    expect(track.halts).toHaveLength(1);
    const haltSigns = track.signs.filter(
      (sign) =>
        sign.positionMeters >= layout.HaltPlatformStartMeters &&
        sign.positionMeters <= layout.HaltPlatformEndMeters &&
        (sign.kind === SignKind.StationName || sign.kind === SignKind.FirstCarStop),
    );
    expect(haltSigns).toHaveLength(4);

    let passedHalt = 0;
    for (let seed = 1; seed <= 6; ++seed) {
      // The player drives ahead to Metsaküla; the traffic train follows.
      const simulation = new RailwaySimulation({ seed, scenario: 0, randomize: true });
      let stopped = false;
      let passed = false;
      for (let frame = 0; frame < 60 * 1200 && !passed; ++frame) {
        simulation.update(Step, reckless(simulation));
        if (!simulation.trafficTrainActive) continue;
        const traffic = simulation.trafficTrain;
        const front = traffic.frontPositionMeters;
        if (traffic.speedKmh < 0.5 && Math.abs(front - layout.HaltFirstCarStopMeters) < 40) stopped = true;
        passed = front > layout.HaltPlatformEndMeters + 10;
      }
      if (passed) {
        ++passedHalt;
        expect(stopped).toBe(true);
      }
    }
    expect(passedHalt).toBeGreaterThanOrEqual(1); // some seeds send the traffic train to Metsaküla
  }, LongRun);

  // The driver changes cab: only at a standstill with the traction off; the train then runs the
  // other way, its rear becoming its front.
  it('changes cab only at a standstill with the traction off', () => {
    const simulation = new RailwaySimulation();
    for (let i = 0; i < 120; ++i) simulation.update(Step, controls(4, 0));
    expect(simulation.playerTrain.speedKmh).toBeGreaterThan(0);
    expect(simulation.changeCab()).toBe(false); // moving
    expect(simulation.playerTrain.direction).toBe(Eastbound);

    for (let i = 0; i < 600 && simulation.playerTrain.speedKmh > 0; ++i) simulation.update(Step, controls(0, 3));
    expect(simulation.playerTrain.speedKmh).toBe(0);
    simulation.update(Step, controls(1, 3)); // traction notch up, held by the brake
    expect(simulation.playerTrain.speedKmh).toBe(0);
    expect(simulation.changeCab()).toBe(false);

    simulation.update(Step, controls(0, 0));
    const front = simulation.playerTrain.frontPositionMeters;
    const rear = simulation.playerTrain.rearPositionMeters;
    expect(simulation.changeCab()).toBe(true);
    expect(simulation.playerTrain.direction).toBe(Westbound);
    expect(simulation.playerTrain.frontPositionMeters).toBeCloseTo(rear, 3);
    expect(simulation.playerTrain.rearPositionMeters).toBeCloseTo(front, 3);
    expect(simulation.nextSignalForPlayer).toBe(simulation.signalStates[sig('B1', layout.WestExitSignalsMeters)]);
    expect(simulation.interlocking.lineDirection).toBe(Eastbound); // in the station: unchanged
  });

  it('turns the line round on a cab change out on the line', () => {
    const simulation = new RailwaySimulation();
    for (let i = 0; i < 60 * 120 && simulation.playerTrain.frontPositionMeters < 1400; ++i) simulation.update(Step, controls(4, 0));
    for (let i = 0; i < 60 * 120 && simulation.playerTrain.speedKmh > 0; ++i) simulation.update(Step, controls(0, 3));
    simulation.update(Step, controls(0, 0));
    const player = simulation.playerTrain;
    expect(player.speedKmh).toBe(0);
    expect(player.rearPositionMeters).toBeGreaterThan(1200); // wholly out on the line
    expect(simulation.protectionStatus.emergencyBrake).toBe(false);

    expect(simulation.changeCab()).toBe(true);
    expect(simulation.interlocking.lineDirection).toBe(Westbound);
    expect(simulation.nextSignalForPlayer).toBe(simulation.signalStates[sig('B', layout.WestEntrySignalsMeters)]);
    expect(simulation.signalStates[sig('15', 1500)].dark).toBe(true);
    expect(simulation.signalStates[sig('2', 2200)].dark).toBe(false);
  });

  // The restricted speed while any part of the train is on it, a braking curve before it and line
  // speed once the rear has left it - in both directions.
  it('enforces a temporary speed restriction', () => {
    const restrictions: SpeedRestriction[] = [{ fromX: 2500, toX: 2900, speedKmh: 60 }];
    const line = C.LineSpeedKmh;
    const speedAt = (front: number, direction: Direction) =>
      restrictionSpeedKmh(new Train('Test', front, 54, line, direction), restrictions, line);

    expect(speedAt(2400, Eastbound)).toBeCloseTo(curveSpeedKmh(100, 60), 2);
    expect(speedAt(2400, Eastbound)).toBeGreaterThan(60);
    expect(speedAt(2501, Eastbound)).toBeCloseTo(60, 2);
    expect(speedAt(2953, Eastbound)).toBeCloseTo(60, 2); // rear still on it
    expect(speedAt(2955, Eastbound)).toBeCloseTo(line, 2);
    expect(speedAt(2500 - C.SupervisionLookaheadMeters - 10, Eastbound)).toBeCloseTo(line, 2);
    expect(speedAt(3000, Westbound)).toBeCloseTo(curveSpeedKmh(100, 60), 2);
    expect(speedAt(2800, Westbound)).toBeCloseTo(60, 2);
    expect(speedAt(2450, Westbound)).toBeCloseTo(60, 2); // rear still on it
    expect(speedAt(2440, Westbound)).toBeCloseTo(line, 2);
    expect(speedAt(1500, Westbound)).toBeCloseTo(line, 2); // behind a westbound train

    // The protection enforces it.
    const signalling = new BlockSignalling(track);
    const turnouts = [false, false, false, false];
    signalling.update(
      track.sections.map(() => false),
      turnouts,
    );
    const trainAt = (front: number, speedKmh: number) => {
      const train = new Train('Test', front, 54, line);
      while (train.speedKmh < speedKmh) train.update(0.05, controls(4, 0));
      return train;
    };
    const protection = new TrainProtection();
    protection.setRestrictions(restrictions);
    const path = [track.segmentNamed('liin')];
    protection.supervise(trainAt(2600, 30), path, turnouts, signalling, track, controls(2, 0));
    expect(protection.status.permittedSpeedKmh).toBeCloseTo(60, 2);
    protection.supervise(trainAt(2600, 70), path, turnouts, signalling, track, controls(2, 0));
    expect(protection.status.emergencyBrake).toBe(true);
  });

  // With randomness on, everything is drawn from the seed: the same seed gives the same run.
  it('replays a seeded run exactly', () => {
    const options: SimulationOptions = { seed: 1234, scenario: RandomScenario, randomize: true };
    const a = new RailwaySimulation(options);
    const b = new RailwaySimulation(options);
    expect(a.scenario).toBe(b.scenario);
    expect(a.weather).toBe(b.weather);
    expect(a.speedRestrictions).toEqual(b.speedRestrictions);
    expect(a.signs).toEqual(b.signs);

    let differences = 0;
    for (let frame = 0; frame < 60 * 120; ++frame) {
      const c = frame < 60 * 60 ? controls(4, 0) : controls(0, 2);
      a.update(Step, c);
      b.update(Step, c);
      differences += a.playerTrain.frontPositionMeters !== b.playerTrain.frontPositionMeters ? 1 : 0;
      differences += a.trafficTrainActive !== b.trafficTrainActive ? 1 : 0;
      differences += a.trafficTrain.frontPositionMeters !== b.trafficTrain.frontPositionMeters ? 1 : 0;
      differences += a.turnouts.some((t, i) => t !== b.turnouts[i]) ? 1 : 0;
    }
    expect(differences).toBe(0);

    // Different seeds do vary the run, and every restriction lies in its area with its warning
    // boards before it in both directions.
    let varied = false;
    let restricted = 0;
    for (let seed = 1; seed <= 20; ++seed) {
      const run = new RailwaySimulation({ seed, scenario: RandomScenario, randomize: true });
      expect(run.scenario).toBeGreaterThanOrEqual(0);
      expect(run.scenario).toBeLessThan(ScenarioCount);
      varied ||=
        run.weather !== a.weather || run.scenario !== a.scenario || run.speedRestrictions.length !== a.speedRestrictions.length;
      for (const r of run.speedRestrictions) {
        ++restricted;
        expect(r.fromX).toBeGreaterThanOrEqual(layout.RestrictionAreaStartMeters);
        expect(r.toX).toBeLessThanOrEqual(layout.RestrictionAreaEndMeters);
        expect(r.toX - r.fromX).toBeGreaterThanOrEqual(layout.RestrictionMinLengthMeters - 0.01);
        expect(r.toX - r.fromX).toBeLessThanOrEqual(layout.RestrictionMaxLengthMeters + 0.01);
        const boards = run.signs.filter((s) => s.kind === SignKind.SlowDownBoard);
        const near = (x: number, y: number) => Math.abs(x - y) < 0.01;
        expect(
          boards.filter((s) => s.direction === Eastbound && near(s.positionMeters, r.fromX - layout.SlowDownBoardDistanceMeters)),
        ).toHaveLength(1);
        expect(
          boards.filter((s) => s.direction === Westbound && near(s.positionMeters, r.toX + layout.SlowDownBoardDistanceMeters)),
        ).toHaveLength(1);
      }
      run.signs.forEach((sign, i) => {
        if (i > 0) expect(sign.positionMeters).toBeGreaterThanOrEqual(run.signs[i - 1].positionMeters);
      });
    }
    expect(varied).toBe(true);
    expect(restricted).toBeGreaterThan(0);
  }, LongRun);

  it('stops the train for a car stuck on the level crossing', () => {
    const simulation = new RailwaySimulation();
    simulation.blockLevelCrossing(1e6);
    const crossing = simulation.levelCrossing;
    let sawRed = false;
    for (let frame = 0; frame < 60 * 300; ++frame) {
      simulation.update(Step, reckless(simulation));
      sawRed ||= crossing.barrierSignalRed;
      expect(simulation.protectionStatus.spad).toBe(false);
      expect(simulation.collided).toBe(false);
    }
    expect(sawRed).toBe(true);
    const front = simulation.playerTrain.frontPositionMeters;
    expect(front).toBeLessThan(crossing.barrierSignalX(Eastbound));
    expect(front).toBeGreaterThan(crossing.barrierSignalX(Eastbound) - 120);
    expect(simulation.playerTrain.speedKmh).toBeLessThan(0.1);
  }, LongRun);

  it('sparks at the pantograph with frost and speed', () => {
    // The same drive on a frosty and on a clear morning: frost makes the pantograph spark far
    // more, and the same seed gives the same sparks.
    const countSparks = (weather: Weather) => {
      const simulation = new RailwaySimulation();
      simulation.setWeather(weather);
      for (let i = 0; i < 60 * 600 && simulation.playerTrain.frontPositionMeters < 3000; ++i) {
        simulation.setHorn(true);
        simulation.update(Step, reckless(simulation));
      }
      return simulation.sparkCount;
    };
    const frosty = countSparks(Weather.Frost);
    const clear = countSparks(Weather.Clear);
    expect(frosty).toBeGreaterThan(50);
    expect(clear).toBeLessThan(frosty / 4);
    expect(countSparks(Weather.Frost)).toBe(frosty);

    // Standing still: no sparks, except one as the raised head touches the wire.
    const simulation = new RailwaySimulation();
    simulation.setWeather(Weather.Frost);
    const wait = (seconds: number) => {
      for (let i = 0; i < Math.trunc(seconds * 60); ++i) simulation.update(Step, controls(0, 4));
    };
    wait(2);
    expect(simulation.sparkCount).toBe(0);
    simulation.setPantographRaised(false);
    wait(C.PantographLowerSeconds + 1);
    expect(simulation.sparkCount).toBe(0);
    simulation.setPantographRaised(true);
    wait(C.PantographRaiseSeconds + 1);
    expect(simulation.sparkCount).toBe(1);
    expect(simulation.secondsSinceSpark).toBeLessThan(1.5);
  }, LongRun);
});
