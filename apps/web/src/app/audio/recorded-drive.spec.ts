import { BrakeTable, placeForSpeed, PowerTable } from './recorded-drive';

describe('placeForSpeed', () => {
  it('finds where the start-up recording was at a speed', () => {
    expect(placeForSpeed(PowerTable, 30, 15.29)).toEqual({ seconds: 4.17, rate: 1 });
    expect(placeForSpeed(PowerTable, 10, 15.29).spread).toBeGreaterThan(0);
    expect(placeForSpeed(PowerTable, 90, 15.29).spread).toBeLessThan(0);
    const between = placeForSpeed(PowerTable, 52, 15.29);
    expect(between.seconds).toBeGreaterThan(8.29);
    expect(between.seconds).toBeLessThan(15.29);
    expect(between.rate).toBe(1);
  });

  it('follows the braking recording the other way, slowing as it goes on', () => {
    const fast = placeForSpeed(BrakeTable, 60, 31.97).seconds;
    const slow = placeForSpeed(BrakeTable, 10, 31.97).seconds;
    expect(fast).toBeLessThan(slow);
  });

  it('plays the nearest part faster above the recorded speeds, within limits', () => {
    expect(placeForSpeed(PowerTable, 80, 15.29).rate).toBeCloseTo(80 / 62);
    expect(placeForSpeed(PowerTable, 160, 15.29).rate).toBe(1.5);
    expect(placeForSpeed(PowerTable, 5, 15.29).rate).toBe(0.75);
  });

  it('keeps clear of the ends of the recording', () => {
    const end = placeForSpeed(PowerTable, 70, 15.29).seconds;
    expect(end).toBeLessThan(15.29 - 0.15);
  });
});
