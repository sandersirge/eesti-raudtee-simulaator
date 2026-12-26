// Simulation constants, ported from the C++ simulator (RailwayConstants.hpp).

/** Distance in front of a signal where trains are expected to stop. */
export const StopMarginMeters = 8;

// Train dynamics (playful starting values, not real Stadler FLIRT data).
export const MaximumAccelerationMetersPerSecondSquared = 0.75;
export const CoastingDecelerationMetersPerSecondSquared = 0.035;
/** Deceleration for each brake notch: released, B1, B2, B3 (service) and HÄDA (emergency). */
export const BrakeRatesMetersPerSecondSquared: readonly number[] = [0, 0.35, 0.7, 1.15, 2.0];

/** Raising the pantograph onto the contact wire and lowering it onto the roof. */
export const PantographRaiseSeconds = 6;
export const PantographLowerSeconds = 2.5;

/** Line speed limit (piirkiirus) of the demo line. */
export const LineSpeedKmh = 120;

/** Unit conversion between km/h and m/s. */
export const KmhPerMeterPerSecond = 3.6;

// Control lever notches (see TrainControls).
export const MaxTractionNotch = 4; // full power
export const ServiceBrakeNotch = 3; // normal braking
export const EmergencyBrakeNotch = 4; // HÄDA, also the highest brake notch

/** Speeds below this count as standing still. */
export const StandstillSpeedKmh = 0.1;
/** Speeds above this count as moving. */
export const MovingSpeedKmh = 0.5;

/** Longest simulation step; slower frames run the simulation in slow motion. */
export const MaxStepSeconds = 0.1;

/** Both demo trains (Stadler FLIRT EMU and the traffic DMU) have the same length. */
export const TrainLengthMeters = 54;

/** Two chainages closer than this are treated as the same point. */
export const ChainageToleranceMeters = 0.01;

/** Pantograph lower than this (0 = on the roof, 1 = on the wire) is clear of the wire. */
export const PantographClearHeight = 0.25;
export const ServiceBrakeMetersPerSecondSquared = BrakeRatesMetersPerSecondSquared[3];
export const EmergencyBrakeMetersPerSecondSquared = BrakeRatesMetersPerSecondSquared[4];
export const MetersPerSecondPerKmh = 1 / KmhPerMeterPerSecond;

/** Reduced speed over diverging turnouts ("vähendatud kiirus", two yellows, juhend 5.1.4). */
export const DivergingSpeedKmh = 40;
/** Signalisatsioonijuhend 6.1: a call-on signal allows at most 20 km/h. */
export const CallOnSpeedKmh = 20;

// Braking-curve supervision (ALS). The curve is a little gentler than the service brake so a
// driver using B3 can always stay under it.
export const SupervisionDecelerationMetersPerSecondSquared = 1.0;
export const OverspeedWarningKmh = 2;
export const OverspeedInterventionKmh = 5;
// Vigilance device (ohutusseade): while moving under a restrictive cab signal the driver must
// confirm alertness every period (sooner under yellow with red), and within the response time of
// the alarm, or the emergency brake is applied. A more restrictive cab signal asks at once.
export const VigilancePeriodSeconds = 40;
export const VigilanceRedPeriodSeconds = 20;
export const VigilanceResponseSeconds = 7;
/** Below this permitted speed (a stop target just ahead) traction power is cut. */
export const TractionCutoffKmh = 3;
/** Overspeed margin at a stop target: moving faster than this there brakes the train. */
export const StopTargetInterventionKmh = 1;

/** Flashing lamps: one full on/off cycle. */
export const BlinkPeriodSeconds = 1;

/** How far ahead the protection looks for signals and closed ends. */
export const SupervisionLookaheadMeters = 4000;
/** How far ahead a train's next signal is searched for. */
export const NextSignalSearchMeters = 5000;
/** Extra distance looked at beyond a train's step when checking for a closed end. */
export const ClosedEndSearchMarginMeters = 1;

// The traffic train arrives from the west, stops at the platform, then leaves.
export const TrafficMaxSpeedKmh = 45;
export const TrafficRespawnDelaySeconds = 10;
export const TrafficDwellSeconds = 20;
export const TrafficDwellMinSeconds = 20;
export const TrafficDwellMaxSeconds = 60;
export const TrafficRespawnMinSeconds = 10;
export const TrafficRespawnMaxSeconds = 60;
export const TrafficElectricChance = 0.5;
/** The automatic dispatcher sets the player's next route this long after the previous one. */
export const DispatcherDelayMinSeconds = 2;
export const DispatcherDelayMaxSeconds = 6;
/** Chance of a temporary speed restriction on the line, and its possible speeds. */
export const RestrictionChance = 0.7;
export const RestrictionSpeedsKmh: readonly number[] = [40, 60, 80];
/** The written warning (hoiatus) stays on screen this long at the start. */
export const WarningMessageSeconds = 15;
export const TrafficDwellDistanceMeters = 40;
export const TrafficBrakeMarginKmh = 1;
export const TrafficTractionMarginKmh = 4;
export const TrafficNeutralSectionCoastMeters = 30;
export const TrafficEndToleranceMeters = 5;
export const TrafficEndLookaheadMeters = 20;
/** After a collision, the player must back off this far before a new collision is reported. */
export const CollisionResetDistanceMeters = 5;
/** The call-on signal can only be requested this close to the red signal. */
export const CallOnRequestDistanceMeters = 60;
/** How long driver feedback messages stay on screen. */
export const StatusMessageSeconds = 5;
/** Running into a buffer stop faster than this is reported as a collision. */
export const BufferStopImpactKmh = 3;

// Lineside display: how real equipment lags behind the logic. A signal clears this long after the
// interlocking allows it (relays picking up, and only once its points are detected in position);
// it drops to red faster. Incandescent lamps warm up and cool down; point machines take time.
export const SignalClearDelaySeconds = 1.2;
export const SignalStopDelaySeconds = 0.4;
export const LampWarmUpSeconds = 0.09;
export const LampCoolDownSeconds = 0.16;
export const PointsThrowSeconds = 3.5;

// Pantograph sparks (expected sparks per second).
export const SparkMinSpeedKmh = 10;
export const SparksPerSecondAtLineSpeed = 0.25;
export const FrostSparksPerSecond = 3;
export const FrostFullSparkingKmh = 50;
export const TractionSparkFactor = 1.6;

// Driver score at the end of a run: points off 100 for each mistake.
export const MaxScore = 100;
export const CollisionPenalty = 60;
export const SpadPenalty = 40;
export const BufferStopPenalty = 30;
export const InterventionPenalty = 15;
export const AirGapArcPenalty = 15;
export const NeutralSectionArcPenalty = 10;
export const VigilanceBrakePenalty = 10;
export const MissedWhistlePenalty = 5;
export const NeedlessEmergencyPenalty = 5;
export const OverspeedWarningPenalty = 3;
// Stopping at the first-car stop board: within these distances (either way) the stop costs
// nothing, a little or more; overshooting costs double.
export const AccurateStopMeters = 2;
export const GoodStopMeters = 5;
export const FairStopMeters = 15;
export const GoodStopPenalty = 2;
export const FairStopPenalty = 5;
export const PoorStopPenalty = 10;
export const OvershootFactor = 2;
export const MissedStopPenalty = 20;
export const EarlyDeparturePenalty = 10;
export const DoorsNotOpenedPenalty = 15;
export const PassengersLeftBehindPenalty = 8;
export const TractionWithDoorsOpenPenalty = 5;
// Arriving at the destination up to a minute late is on time; later costs points.
export const PunctualSeconds = 60;
export const SlightlyLateSeconds = 180;
export const LateSeconds = 300;
export const SlightlyLatePenalty = 3;
export const LatePenalty = 6;
export const VeryLatePenalty = 10;
/** The clock shows the run's start as noon. */
export const StartClockSeconds = 12 * 3600;
/** Leaving a stop more than this before the scheduled departure is an early departure. */
export const EarlyDepartureToleranceSeconds = 5;
export const ExcellentScore = 90;
export const GoodScore = 75;
export const FairScore = 50;
/** A train may stand this far beyond a platform's end and still be alongside it. */
export const PlatformOverhangMeters = 2;
/** The run ends when the train has come this far and stands at the destination for a moment. */
export const RunMinimumMeters = 1000;
export const RunFinishHoldSeconds = 2;
/** The driver's own emergency brake above this speed under a green cab signal is needless. */
export const NeedlessEmergencyKmh = 20;
