import * as THREE from 'three';
import { RailwaySimulation } from '@raudtee/simulation';

/**
 * What the cab instruments read from a run. A read-only slice of the simulation: the drawing code
 * depends on this, never on how the simulation works inside.
 */
export type CabView = Pick<
  RailwaySimulation,
  | 'track'
  | 'playerTrain'
  | 'simulationTimeSeconds'
  | 'timetable'
  | 'delaySeconds'
  | 'nextSignalForPlayer'
  | 'playerRoute'
  | 'protectionStatus'
  | 'driverControls'
  | 'lineside'
  | 'signalStates'
  | 'collided'
  | 'startClockSeconds'
>;

/** Everything the 3D view reads from a run each frame. */
export type SceneView = CabView &
  Pick<
    RailwaySimulation,
    | 'signs'
    | 'weather'
    | 'playerPath'
    | 'trafficTrain'
    | 'trafficPath'
    | 'trafficTrainActive'
    | 'levelCrossing'
    | 'airGapIndicatorLit'
    | 'secondsSinceArc'
    | 'secondsSinceSpark'
    | 'sparkCount'
    | 'hourOfDay'
    | 'highBeam'
    | 'doors'
    | 'passengers'
    | 'leafPatches'
  >;

/** One frame as the parts of the scene see it. */
export interface Frame {
  readonly view: SceneView;
  readonly camera: THREE.PerspectiveCamera;
  /** The driver's view from the cab (else the outside camera). */
  readonly cabView: boolean;
}

/**
 * A part of the 3D scene: built once (its constructor), then animated from the frame. Parts do
 * not know about each other.
 */
export interface SceneLayer {
  readonly group: THREE.Object3D;
  /** A new run (the network is the same; what differs between runs is rebuilt). */
  setRun?(view: SceneView): void;
  update?(frame: Frame): void;
  dispose?(): void;
}
