import { describe, expect, it } from 'vitest';
import { Train } from './train';
import { Westbound } from './track';

const step = (train: Train, seconds: number, tractionNotch: number, brakeNotch = 0): void => {
  for (let i = 0; i < Math.round(seconds * 60); ++i) train.update(1 / 60, { tractionNotch, brakeNotch });
};

describe('Train', () => {
  it('accelerates with traction and keeps to its top speed', () => {
    const train = new Train('t', 0, 54, 120);
    step(train, 10, 4);
    expect(train.speedKmh).toBeCloseTo(0.75 * 10 * 3.6, 1);
    step(train, 120, 4);
    expect(train.speedKmh).toBeCloseTo(120, 5);
  });

  it('brakes harder with each notch and never goes backwards', () => {
    const stoppingTime = (notch: number): number => {
      const train = new Train('t', 0, 54, 120);
      step(train, 30, 4);
      let seconds = 0;
      while (train.speedKmh > 0) {
        train.update(1 / 60, { tractionNotch: 0, brakeNotch: notch });
        seconds += 1 / 60;
      }
      return seconds;
    };
    expect(stoppingTime(1)).toBeGreaterThan(stoppingTime(3));
    expect(stoppingTime(3)).toBeGreaterThan(stoppingTime(4));
  });

  it('needs the pantograph on the wire for traction', () => {
    const train = new Train('t', 0, 54, 120);
    train.setPantographRaised(false);
    step(train, 5, 4);
    expect(train.pantographHeight).toBe(0);
    expect(train.speedKmh).toBe(0);
    train.setPantographRaised(true);
    step(train, 3, 4);
    expect(train.pantographOnWire).toBe(false);
    expect(train.speedKmh).toBe(0); // still rising
    step(train, 4, 4);
    expect(train.pantographOnWire).toBe(true);
    expect(train.speedKmh).toBeGreaterThan(0);

    const diesel = new Train('d', 0, 54, 120);
    diesel.setElectric(false);
    diesel.setPantographRaised(false);
    diesel.update(1, { tractionNotch: 4, brakeNotch: 0 });
    expect(diesel.speedKmh).toBeGreaterThan(0);
  });

  it('measures its rear and pantograph from the front, both ways', () => {
    const train = new Train('t', 1000, 54, 120);
    expect(train.rearPositionMeters).toBe(946);
    expect(train.pantographPositionMeters).toBe(973);
    expect(train.changeCab()).toBe(true);
    expect(train.direction).toBe(Westbound);
    expect(train.frontPositionMeters).toBe(946);
    expect(train.rearPositionMeters).toBe(1000);
  });
});
