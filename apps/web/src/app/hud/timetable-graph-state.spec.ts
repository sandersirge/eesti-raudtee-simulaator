import { RailwaySimulation, Train, Westbound } from '@raudtee/simulation';
import { timetableGraph, TimetableGraphSource } from './timetable-graph-state';

/** The plain run with the other train put where the test wants it. */
function graphWith(other: Train | null) {
  const run = new RailwaySimulation();
  const source: TimetableGraphSource = {
    timetable: run.timetable,
    playerTrain: run.playerTrain,
    passengers: run.passengers,
    simulationTimeSeconds: run.simulationTimeSeconds,
    startClockSeconds: run.startClockSeconds,
    delaySeconds: run.delaySeconds,
    trafficTrain: other ?? run.trafficTrain,
    trafficOnLine: other !== null,
  };
  return { graph: timetableGraph(source), front: run.playerTrain.frontPositionMeters };
}

describe('the line graph', () => {
  it('shows the other train down the line with the gap to it', () => {
    const start = new RailwaySimulation().playerTrain.frontPositionMeters;
    const ahead = new Train('t', start + 1454, 54, 100); // its rear 1400 m ahead
    const { graph } = graphWith(ahead);
    expect(graph.traffic?.text).toBe('Eesolev rong 1,4 km ees');
    expect(graph.traffic?.sameWay).toBe(true);
    expect(graph.traffic?.at).toBeGreaterThan(0);
    expect(graph.traffic?.at).toBeLessThan(1);
  });

  it('says how far behind a following train is, and how near one coming towards it is', () => {
    const start = new RailwaySimulation().playerTrain.frontPositionMeters;
    const behind = graphWith(new Train('t', start - 54 - 600, 54, 100)).graph.traffic;
    expect(behind?.text).toBe('Järgnev rong 600 m taga');
    expect(behind?.at).toBeNull(); // west of the origin, off the graph
    const towards = graphWith(new Train('t', start + 820, 54, 100, Westbound)).graph.traffic;
    expect(towards?.text).toBe('Vastutulev rong 800 m');
    expect(towards?.sameWay).toBe(false);
  });

  it('leaves the other train out while it is off the line', () => {
    expect(graphWith(null).graph.traffic).toBeNull();
  });
});
