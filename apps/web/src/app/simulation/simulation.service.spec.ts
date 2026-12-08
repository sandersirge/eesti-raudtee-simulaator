import { TestBed } from '@angular/core/testing';
import { CabAspect, SignalAspect } from '@raudtee/simulation';
import { SimulationService } from './simulation.service';

describe('SimulationService', () => {
  it('drives the train with the levers and publishes its state', () => {
    const service = TestBed.inject(SimulationService);
    const start = service.state().frontMeters;
    service.setTraction(4);
    for (let i = 0; i < 600; ++i) service.step(1 / 60);
    expect(service.state().speedKmh).toBeGreaterThan(20);
    expect(service.state().frontMeters).toBeGreaterThan(start);

    service.setTraction(0);
    service.setBrake(9); // clamped to the emergency notch
    expect(service.brakeNotch()).toBe(4);
    for (let i = 0; i < 600; ++i) service.step(1 / 60);
    expect(service.state().speedKmh).toBe(0);

    service.newRun({ randomize: false });
    expect(service.state().frontMeters).toBe(start);
  });

  it('opens the exit signal with the automatic dispatcher', () => {
    const service = TestBed.inject(SimulationService);
    service.newRun({ randomize: false });
    const state = service.state();
    expect(state.route).toBe('A1 → liin');
    expect(state.nextSignal?.name).toBe('A1');
    expect(state.nextSignal?.aspect).toBe(SignalAspect.Green);
    expect(state.protection.cabAspect).toBe(CabAspect.White); // before the first supervision
    service.step(1 / 60);
    expect(service.state().protection.cabAspect).toBe(CabAspect.Green);
  });

  it('stops the train before a red signal when the driver does not', () => {
    const service = TestBed.inject(SimulationService);
    service.newRun({ randomize: false });
    service.toggleAutomaticDispatcher();
    expect(service.cancelRoute()).toBe(true);
    expect(service.state().nextSignal?.aspect).toBe(SignalAspect.Red);

    service.setTraction(4);
    for (let i = 0; i < 60 * 60; ++i) service.step(1 / 60);
    const state = service.state();
    expect(state.speedKmh).toBe(0);
    expect(state.protection.spad).toBe(false);
    expect(state.nextSignal?.name).toBe('A1');
    expect(state.nextSignal!.distanceMeters).toBeGreaterThan(0);

    // Standing at the red exit signal the driver may ask for the call-on signal.
    service.setTraction(0);
    expect(service.requestCallOn()).toBe(true);
    expect(service.state().nextSignal?.callOn).toBe(true);
  });

  // Full power towards the crossing with a car stuck on it: the protection stops the train
  // before the red barrier signal - no SPAD, no collision.
  it('stops the train before the crossing when a car is stuck on it', () => {
    const service = TestBed.inject(SimulationService);
    service.newRun({ randomize: false });
    service.blockLevelCrossing(1e6);
    const crossing = service.run.levelCrossing;
    let sawRed = false;
    for (let frame = 0; frame < 60 * 300; ++frame) {
      const state = service.state();
      if (state.protection.emergencyBrake && state.speedKmh < 0.1) {
        service.setTraction(0);
        service.setBrake(4);
      } else {
        service.setTraction(4);
        service.setBrake(0);
      }
      service.confirmVigilance();
      service.step(1 / 60);
      sawRed ||= crossing.barrierSignalRed;
      expect(service.state().protection.spad).toBe(false);
      expect(service.state().collided).toBe(false);
    }
    expect(sawRed).toBe(true);
    const front = service.state().frontMeters;
    const signal = crossing.barrierSignalX(1);
    expect(front).toBeLessThan(signal);
    expect(front).toBeGreaterThan(signal - 120);
    expect(service.state().speedKmh).toBeLessThan(0.1);
  });

  it('publishes the timetable and, at the end of the run, the score', () => {
    const service = TestBed.inject(SimulationService);
    service.newRun({ randomize: false });
    const graph = service.state().graph;
    expect(graph.clock).toBe('12:00:00');
    expect(graph.stops.map((s) => s.name)).toEqual(['Näidisjaam', 'Laanemäe', 'Metsaküla']);
    expect(graph.stops[0].planned).toBe('välj. 12:01');
    expect(graph.stops[0].state).toBe('current');
    expect(graph.atStop).toBe(true);
    expect(graph.waiting).toBeGreaterThan(0);
    expect(service.state().score).toBeNull();

    service.finishRun({ spads: 1 });
    const score = service.state().score;
    expect(score?.points).toBe(60);
    expect(score?.lines[0].text).toBe('Punase foori möödasõit');
    service.newRun({ randomize: false });
    expect(service.state().score).toBeNull();
  });
});
