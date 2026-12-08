// Geometry of the demo line, ported from the C++ simulator (LineLayout.hpp): Näidisjaam, a
// single-track line with automatic block signalling in both directions, and the terminus
// Metsaküla. All positions are chainages in metres along the line (eastbound = increasing);
// offsets are sideways in metres from the main line axis (+ = right of an eastbound train).
//
//   buffer 0 ─ pea ─ T1 ═ Näidisjaam tracks 1/2 ═ T2 ─ T3 ─ liin ─── … ─── T4 ═ Metsaküla 1/2 ═ buffers
//                                                    └─ haru (branch) ─ buffer

// Line ends: buffer stops at the western end, the end of the branch and the terminus tracks.
export const LineStartMeters = 0;
export const BranchEndMeters = 2200;
export const TerminusEndMeters = 10350;

// Turnouts (position of the switch points).
export const Turnout1Meters = 400; // facing eastbound: track 1 (main) / track 2 (loop)
export const Turnout2Meters = 1020; // trailing eastbound: track 2 joins track 1 again
export const Turnout3Meters = 1080; // facing eastbound: main line / branch
export const Turnout4Meters = 9600; // facing eastbound: Metsaküla track 1 / track 2

// Lateral offsets of the side-by-side tracks.
export const LoopOffsetMeters = -9; // Näidisjaam track 2, on the far side
export const BranchOffsetMeters = 9; // branch, on the near side
export const TerminusLoopOffsetMeters = 9; // Metsaküla track 2, on the near side
export const LoopFullOffsetStartMeters = 520;
export const LoopFullOffsetEndMeters = 920;
export const BranchFullOffsetMeters = 1200;
export const TerminusLoopFullOffsetMeters = 9730;

/** A control point of the main line in plan: chainage and lateral offset of the line axis. */
export interface CurvePoint {
  x: number;
  z: number;
}
/** An S-curve past the level crossing and, further east, a long bend the other way. */
export const LineCurve: readonly CurvePoint[] = [
  { x: 1080, z: 0 },
  { x: 2000, z: 0 },
  { x: 2800, z: -60 },
  { x: 3500, z: -60 },
  { x: 4300, z: 0 },
  { x: 5300, z: 0 },
  { x: 6100, z: 45 },
  { x: 7300, z: 45 },
  { x: 8100, z: 0 },
];

// Level crossing on the straight between the S-curve's bends, with a barrier signal this far
// before it in each direction, its warning signal further out, and whistle boards before it.
export const LevelCrossingMeters = 2950;
export const BarrierSignalBeforeCrossingMeters = 15;
export const BarrierWarningSignalMeters = 800;
export const CrossingWhistleBeforeMeters = 600;
export const CrossingStallChance = 0.3;
export const CrossingStallMinSeconds = 25;
export const CrossingStallMaxSeconds = 60;
export const CrossingMessageSeconds = 10;

// Whistle boards (juhend 27.7.1): the horn must sound from this far before the board until
// this far past it.
export const HornBeforeBoardMeters = 50;
export const HornAfterBoardMeters = 300;

// Air gap (õhkvahemik) on the S-curve: one span where the contact wires of two sections run side
// by side, with its signs in both directions (juhend joonis 85).
export const AirGapStartMeters = 3830;
export const AirGapEndMeters = 3857.5; // one span on the curve
export const AirGapIndicatorBeforeMeters = 55; // two spans
export const AirGapWarningBeforeIndicatorMeters = 302.5; // eleven spans
export const PantographUpAfterMeters = 220; // eight spans
export const AirGapIndicatorLitChance = 0.3; // random runs
export const AirGapMessageSeconds = 10;

// Neutral section (neutraalsektsioon): a short dead length of contact wire, run through with the
// traction motors off, announced by the blue "veomootorid välja" sign.
export const NeutralSectionStartMeters = 7650;
export const NeutralSectionEndMeters = 7662;
export const NeutralSectionSignBeforeMeters = 247.5; // nine spans before the first insulator
export const NeutralSectionMessageSeconds = 8;

// Shunting signals (manöövrifoorid) at the dead ends of Metsaküla's tracks, facing westbound.
export const ShuntingSignalsMeters = 10330;
export const DwarfSignalOffsetMeters = 2.9;

// Signal names (juhend 4.3): eastbound is the odd direction with letter A, westbound the even
// direction with letter B. Entry signals carry just the letter; exit signals add their track
// number. Näidisjaam's second westbound entry, from the branch, is BH.
export const OddDirectionLetter = 'A'; // eastbound
export const EvenDirectionLetter = 'B'; // westbound
export const BranchEntrySuffix = 'H';
export const EntrySignalMeters = 250; // A (Näidisjaam)
export const WestExitSignalsMeters = 545; // B1, B2
export const ExitSignalsMeters = 905; // A1, A2
export const WestEntrySignalsMeters = 1200; // B (from the line), BH (from the branch)
export const TerminusEntrySignalMeters = 9500; // A (Metsaküla)
export const TerminusExitSignalsMeters = 9750; // B1, B2
// Automatic block signals one block apart, listed from the entry signal they lead to, numbered
// counting down towards it: odd eastbound (…, 3, 1), even westbound (…, 4, 2).
export const BlockLengthMeters = 1000;
export const EastboundBlockSignals: readonly number[] = [8500, 7500, 6500, 5500, 4500, 3500, 2500, 1500];
export const WestboundBlockSignals: readonly number[] = [2200, 3200, 4200, 5200, 6200, 7200, 8200, 9200];

/** End of the western throat's track circuit: at the exit signals B1, B2. */
export const WestFoulingMeters = 545;
/** Diverging routes run at reduced speed until this far past their last diverging turnout. */
export const DivergingClearanceMeters = 60;

// Platforms.
export const PlatformStartMeters = 580; // Näidisjaam island platform
export const PlatformEndMeters = 880;
export const TerminusPlatformStartMeters = 9900; // Metsaküla island platform
export const TerminusPlatformEndMeters = 10320;

// Halt (ooteplats) Laanemäe on the long bend: a side platform by the main line on the near side.
export const HaltName = 'Laanemäe';
export const HaltPlatformStartMeters = 6600;
export const HaltPlatformEndMeters = 6760;
export const HaltSide = 1;
export const HaltNameBoardWestMeters = 6625;
export const HaltNameBoardEastMeters = 6735;
export const HaltFirstCarStopMeters = 6755; // eastbound
export const HaltWestFirstCarStopMeters = 6605; // westbound
/** The first-car stop board stands this far inside the platform's far end (timetable stops). */
export const StopBoardInsetMeters = 5;
/**
 * The player's timetable in minutes after the start of the run, [arrival, departure] for each
 * stop in travel order (-1: none): the origin, Laanemäe halt and the destination.
 */
export const EastboundScheduleMinutes: readonly (readonly [number, number])[] = [
  [-1, 1],
  [6, 7],
  [10, -1],
];
export const WestboundScheduleMinutes: readonly (readonly [number, number])[] = [
  [-1, 1],
  [5, 6],
  [11, -1],
];

// Trackside signs (right of the main line in their direction unless noted).
export const StationNameBoardWestMeters = 610;
export const StationNameBoardEastMeters = 850;
export const TerminusNameBoardWestMeters = 9940;
export const TerminusNameBoardEastMeters = 10290;
export const FirstCarStopMeters = 875; // eastbound, before the exit signals
export const WestFirstCarStopMeters = 585; // westbound, at the platform's west end
export const TerminusFirstCarStopMeters = 10315; // eastbound, before the buffer stops
export const StationBoundarySignMeters = 1110;
export const TerminusBoundarySignMeters = 9570;
export const LineSpeedSignMeters = 1300; // eastbound
export const WestLineSpeedSignMeters = 9450; // westbound, leaving Metsaküla
export const WhistleSignMeters = 1900; // eastbound, before the S-curve
export const WestWhistleSignMeters = 4400; // westbound, before the S-curve
export const FirstKilometrePostMeters = 1000; // then every kilometre
export const CatenaryEndSignBeforeEndMeters = 15;
export const PlatformSignFromTrackMeters = 2.5;
/** Fouling posts stand midway between converging tracks where their axes are this far apart. */
export const FoulingPostTrackSpacingMeters = 4.1;
/** Lineside signs and signals stand this far right of their track's axis. */
export const LinesideOffsetMeters = 3.5;
/** Catenary masts of the single-track line stand this far left of it (eastbound), at -z. */
export const CatenaryMastOffsetMeters = 3.5;
/** Kilometre posts stand outside the eastbound signals that share their chainage. */
export const KilometrePostOffsetMeters = 4.5;
export const SignClearanceMeters = 3.3;
export const PlatformSignClearanceMeters = 2.4;

// Temporary speed restrictions in random runs.
export const RestrictionAreaStartMeters = 2200;
export const RestrictionAreaEndMeters = 8600;
export const RestrictionMinLengthMeters = 300;
export const RestrictionMaxLengthMeters = 600;
export const SlowDownBoardDistanceMeters = 800;

// Where the trains start.
export const PlayerStartFrontMeters = 780; // at Näidisjaam track 1, eastbound
export const TrafficStartFrontMeters = 160; // at the western end, before signal A
export const TerminusStartFrontMeters = 10150; // at Metsaküla, westbound
