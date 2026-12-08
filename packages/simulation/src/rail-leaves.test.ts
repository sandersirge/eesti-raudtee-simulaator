import { describe, expect, it } from 'vitest';
import * as C from './constants';
import { drawLeafPatches, leafShare } from './rail-leaves';
import { RailwaySimulation } from './railway-simulation';
import { Train } from './train';
import { Weather } from './weather';

const run = (simulation: RailwaySimulation, seconds: number, tractionNotch = 0, brakeNotch = 0) => {
  let slipped = false;
  for (let t = 0; t < seconds; t += 1 / 60) {
    simulation.update(1 / 60, { tractionNotch, brakeNotch });
    slipped ||= simulation.wheelSlip;
  }
  return slipped;
};

describe('leaves on the rail', () => {
  it('are drawn from the seed, only in the leaf-fall season, apart and on the line', () => {
    const seeds = Array.from({ length: 200 }, (_, i) => i + 1);
    const withLeaves = seeds.filter((seed) => drawLeafPatches(seed, Weather.Rain, 2000, 9000).length > 0);
    expect(withLeaves.length).toBeGreaterThan(30);
    expect(withLeaves.length).toBeLessThan(100);
    expect(seeds.every((seed) => drawLeafPatches(seed, Weather.Snow, 2000, 9000).length === 0)).toBe(true);
    for (const seed of withLeaves) {
      const patches = drawLeafPatches(seed, Weather.Rain, 2000, 9000);
      expect(drawLeafPatches(seed, Weather.Rain, 2000, 9000)).toEqual(patches);
      patches.forEach((p, i) => {
        expect(p.fromX).toBeGreaterThanOrEqual(2000);
        expect(p.toX).toBeLessThanOrEqual(9000);
        if (i > 0) expect(p.fromX - patches[i - 1].toX).toBeGreaterThan(300);
      });
    }
  });

  it('count for the part of the train standing on them', () => {
    const patches = [{ fromX: 100, toX: 130 }];
    expect(leafShare(patches, 154, 100)).toBeCloseTo(30 / 54);
    expect(leafShare(patches, 300, 246)).toBe(0);
    expect(leafShare(patches, 120, 110)).toBe(1);
  });

  it('make the wheels spin where dry rail holds; the brief warns of them', () => {
    const plain = new RailwaySimulation();
    plain.placePlayerAt(3000);
    expect(run(plain, 5, C.MaxTractionNotch)).toBe(false);

    const leafy = new RailwaySimulation();
    leafy.placePlayerAt(3000);
    leafy.setLeafPatches([{ fromX: 2900, toX: 3200 }]);
    expect(leafy.statusMessage).toContain('lehed rööbastel');
    expect(run(leafy, 5, C.MaxTractionNotch)).toBe(true);
    expect(leafy.playerTrain.speedKmh).toBeLessThan(plain.playerTrain.speedKmh);
  });
});

describe('sanding', () => {
  const stopFrom = (limit: number, sand: boolean, emptyFirst = false) => {
    const train = new Train('t', 0, 54, 160);
    if (emptyFirst) {
      train.setSanding(true);
      for (let i = 0; i < 60 * 130; ++i) train.update(1 / 60, { tractionNotch: 1, brakeNotch: 0 });
      train.stop();
    }
    train.setSanding(false);
    for (let i = 0; i < 60 * 60 && train.speedKmh < 100; ++i) train.update(1 / 60, { tractionNotch: 4, brakeNotch: 0 });
    train.setAdhesionLimit(limit);
    train.setSanding(sand);
    let distance = 0;
    while (train.speedKmh > 0) distance += train.update(1 / 60, { tractionNotch: 0, brakeNotch: C.ServiceBrakeNotch });
    return { distance, sandLeft: train.sandLeft, sanding: train.sanding };
  };

  it('gives grip back on poor rail and uses up the sandboxes', () => {
    const bare = stopFrom(0.35, false);
    const sanded = stopFrom(0.35, true);
    expect(sanded.distance).toBeLessThan(bare.distance * 0.5);
    expect(sanded.sandLeft).toBeLessThan(1);
    const empty = stopFrom(0.35, true, true);
    expect(empty.sandLeft).toBe(0);
    expect(empty.distance).toBeCloseTo(bare.distance, 0);
  });

  it('comes on by itself with the emergency brake', () => {
    const train = new Train('t', 0, 54, 160);
    for (let i = 0; i < 60 * 20; ++i) train.update(1 / 60, { tractionNotch: 4, brakeNotch: 0 });
    train.update(1 / 60, { tractionNotch: 0, brakeNotch: C.EmergencyBrakeNotch });
    expect(train.sanding).toBe(true);
  });
});
