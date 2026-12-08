import { TestBed } from '@angular/core/testing';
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

    service.newRun();
    expect(service.state().frontMeters).toBe(start);
  });
});
