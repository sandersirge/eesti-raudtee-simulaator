import { RailwaySimulation, turnoutGeometry } from '@raudtee/simulation';
import { flirtAxles, TurnoutHit, TurnoutPasses } from './turnout-passes';

/** Runs a train eastbound over the first turnout along `path`, metre by metre. */
function runOver(legOf: (g: ReturnType<typeof turnoutGeometry>[number]) => number) {
  const run = new RailwaySimulation();
  const g = turnoutGeometry(run.track)[0];
  const lengthMeters = run.playerTrain.lengthMeters;
  const passes = new TurnoutPasses(run.track);
  const path = [legOf(g)];
  const hits: TurnoutHit[] = [];
  for (let front = g.pointsX - 5; front <= g.xAt(g.nose) + lengthMeters + 5; front += 1)
    hits.push(...passes.update({ frontPositionMeters: front, direction: 1, lengthMeters }, path));
  return { hits, axles: flirtAxles(lengthMeters).length };
}

describe('TurnoutPasses', () => {
  it('has two axles under each bogie of the three-car FLIRT', () => {
    expect(flirtAxles(75).length).toBe(8);
  });

  it('clatters every wheelset over the points and the frog going straight', () => {
    const { hits, axles } = runOver((g) => g.straightLeg);
    expect(hits.length).toBe(2 * axles);
    expect(hits.filter((h) => h.frog).length).toBe(axles);
    expect(hits.some((h) => h.diverging)).toBe(false);
  });

  it('marks the hits on a diverging route, where the flanges may scrape', () => {
    const { hits, axles } = runOver((g) => g.divergingLeg);
    expect(hits.length).toBe(2 * axles);
    expect(hits.every((h) => h.diverging)).toBe(true);
  });

  it('stays quiet over turnouts off the route', () => {
    expect(runOver(() => -1).hits.length).toBe(0);
  });
});
