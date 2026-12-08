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
