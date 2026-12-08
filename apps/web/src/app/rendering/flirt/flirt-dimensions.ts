import { Rgb } from '../geometry-builder';

// Stadler FLIRT in Elron livery, ported from the C++ TrainModel (render::train, render::nose,
// palette::train, palette::nose). Metres in the train's own frame: x from 0 at the rear to the
// train's length at the front, y above the rail top, z across the car. These are its sizes and colours.

export const CarCount = 3;
export const HalfWidth = 1.44;
export const FloorY = 0.62;
export const WindowBottom = 1.7;
export const WindowTop = 2.85;
export const BodyTop = 3.45;
export const RoofTop = 3.75;
export const NoseLength = 2.7;
export const CarGap = 0.35;
export const LowerBodyStartAboveFloor = 0.3;
export const RoofEdgeCenterAboveBody = 0.12;
export const RoofEdgeHeight = 0.24;
export const RoofEdgeInset = 0.25;
export const RoofCrownDrop = 0.02;
export const RoofCrownHeight = 0.1;
export const RoofCrownInset = 0.9;
export const GlassBandInset = 0.04;
export const PillarStart = 1.2;
export const PillarEndMargin = 0.6;
export const PillarPitch = 2.35;
export const PillarWidth = 0.14;
export const PillarOffset = 0.01;
export const SkinThickness = 0.02;
export const DoorFractions = [0.22, 0.78];
export const DoorLeafOffset = 0.33;
export const DoorLeafWidth = 0.6;
export const DoorLeafHeightInset = 0.06;
export const DoorLeafOffsetZ = 0.03;
export const DoorWindowY = 2.15;
export const DoorWindowWidth = 0.4;
export const DoorWindowHeight = 1.05;
export const DoorWindowOffsetZ = 0.045;
export const DoorPortalWidth = 1.36;
export const DoorPortalLift = 0.02;
export const DoorPortalExtraHeight = 0.05;
export const DoorPortalOffsetZ = 0.01;
export const DoorPortalThickness = 0.03;
export const StepDrop = 0.04;
export const StepHeight = 0.06;
export const StepOffsetZ = 0.08;
export const StepDepth = 0.18;
export const DoorButtonOffsetX = 0.72;
export const DoorButtonY = 1.35;
export const DoorButtonOffsetZ = 0.035;
export const DoorButtonSize = 0.06;
export const StripeY = 1.09;
export const StripeHeight = 0.12;
export const StripeOffsetZ = 0.006;
export const StripeThickness = 0.012;
export const WindowFrameBelow = 0.14;
export const WindowFrameAbove = 0.12;
export const WindowFrameOffsetZ = 0.004;
export const SwooshCount = 3;
export const SwooshFromDoor = 0.08;
export const SwooshSpacing = 0.2;
export const SwooshRadius = 1.15;
export const SwooshRadiusStep = 0.22;
export const SwooshWidth = 0.075;
export const SwooshWidthStep = 0.018;
export const SwooshOffsetZ = 0.028;
export const SwooshSegments = 20;
export const DoorPanelLength = 1.3;
export const UnderframeLift = 0.05;
export const UnderframeShorten = 0.4;
export const UnderframeHeight = 0.5;
export const UnderframeInset = 0.3;
export const FairingLift = 0.18;
export const FairingLengthFraction = 0.55;
export const FairingHeight = 0.3;
export const FairingWidth = 1.5;
export const CoolerOffsetFraction = 0.15;
export const CoolerLift = 0.45;
export const CoolerLength = 2.6;
export const CoolerHeight = 0.25;
export const CoolerWidth = 1.7;
export const ExhaustLift = 0.55;
export const ExhaustZ = 0.4;
export const ExhaustSize = 0.18;
export const ExhaustHeight = 0.5;
export const GangwayY = 2.1;
export const GangwayOverlap = 0.05;
export const GangwayHeight = 2.7;
export const GangwayWidth = 2.3;
export const EndBogieInset = 3.2;
export const BogieFrameY = 0.62;
export const BogieFrameLength = 3.3;
export const BogieFrameHeight = 0.32;
export const BogieFrameWidth = 2.2;
export const AxleOffset = 1.35;
export const WheelRadius = 0.43;
export const WheelZ = 0.76;
export const WheelHalfWidth = 0.07;
export const SideFrameY = 0.5;
export const SideFrameZ = 1.0;
export const SideFrameLength = 3.0;
export const SideFrameHeight = 0.3;
export const SideFrameThickness = 0.08;

export const Colors = {
  orange: [236, 108, 26],
  door: [222, 95, 21],
  roof: [184, 186, 184],
  white: [236, 236, 230],
  glass: [58, 70, 82],
  windowFrame: [52, 56, 62],
  underframe: [70, 72, 76],
  doorPortal: [60, 62, 64],
  doorStep: [90, 92, 94],
  doorButton: [240, 200, 40],
  roofFairing: [150, 153, 152],
  dieselCooler: [70, 72, 74],
  exhaust: [40, 40, 40],
  gangway: [32, 33, 35],
  bogieFrame: [38, 40, 41],
  bogieSideFrame: [52, 54, 55],
  wheel: [30, 31, 32],
} satisfies Record<string, Rgb>;

export const NoseColors = {
  roof: [184, 186, 184],
  mask: [50, 54, 59],
  windscreen: [88, 98, 108],
  displayGlass: [16, 17, 19],
  cabTrim: [62, 66, 72],
  skirt: [38, 40, 42],
  white: [236, 236, 230],
  windowBand: [44, 48, 54],
  cabSideWindow: [62, 78, 94],
  lightCluster: [26, 28, 30],
  frontRed: [206, 32, 40],
  headlightMain: [255, 250, 228],
  headlightSecond: [250, 240, 205],
  tailLightMain: [225, 32, 26],
  tailLightOff: [86, 30, 30],
  lampOff: [120, 122, 122],
  bufferSlat: [74, 76, 78],
  couplerPocket: [22, 23, 24],
  antiClimber: [24, 25, 26],
  destinationLit: [255, 146, 36],
} satisfies Record<string, Rgb>;
