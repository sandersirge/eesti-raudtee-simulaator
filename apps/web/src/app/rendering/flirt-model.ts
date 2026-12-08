import { GeometryBuilder, Rgb, Vec3 } from './geometry-builder';

// Stadler FLIRT in Elron livery, ported from the C++ TrainModel (render::train, render::nose,
// palette::train, palette::nose). Metres in the train's own frame: x from 0 at the rear to the
// train's length at the front, y above the rail top, z across the car.

export const CarCount = 3;
const HalfWidth = 1.44;
const FloorY = 0.62;
const WindowBottom = 1.7;
const WindowTop = 2.85;
const BodyTop = 3.45;
export const RoofTop = 3.75;
const NoseLength = 2.7;
const CarGap = 0.35;
const LowerBodyStartAboveFloor = 0.3;
const RoofEdgeCenterAboveBody = 0.12;
const RoofEdgeHeight = 0.24;
const RoofEdgeInset = 0.25;
const RoofCrownDrop = 0.02;
const RoofCrownHeight = 0.1;
const RoofCrownInset = 0.9;
const GlassBandInset = 0.04;
const PillarStart = 1.2;
const PillarEndMargin = 0.6;
const PillarPitch = 2.35;
const PillarWidth = 0.14;
const PillarOffset = 0.01;
const SkinThickness = 0.02;
const DoorFractions = [0.22, 0.78];
const DoorLeafOffset = 0.33;
const DoorLeafWidth = 0.6;
const DoorLeafHeightInset = 0.06;
const DoorLeafOffsetZ = 0.03;
const DoorWindowY = 2.15;
const DoorWindowWidth = 0.4;
const DoorWindowHeight = 1.05;
const DoorWindowOffsetZ = 0.045;
const DoorPortalWidth = 1.36;
const DoorPortalLift = 0.02;
const DoorPortalExtraHeight = 0.05;
const DoorPortalOffsetZ = 0.01;
const DoorPortalThickness = 0.03;
const StepDrop = 0.04;
const StepHeight = 0.06;
const StepOffsetZ = 0.08;
const StepDepth = 0.18;
const DoorButtonOffsetX = 0.72;
const DoorButtonY = 1.35;
const DoorButtonOffsetZ = 0.035;
const DoorButtonSize = 0.06;
const StripeY = 1.09;
const StripeHeight = 0.12;
const StripeOffsetZ = 0.006;
const StripeThickness = 0.012;
const WindowFrameBelow = 0.14;
const WindowFrameAbove = 0.12;
const WindowFrameOffsetZ = 0.004;
const SwooshCount = 3;
const SwooshFromDoor = 0.08;
const SwooshSpacing = 0.2;
const SwooshRadius = 1.15;
const SwooshRadiusStep = 0.22;
const SwooshWidth = 0.075;
const SwooshWidthStep = 0.018;
const SwooshOffsetZ = 0.028;
const SwooshSegments = 20;
const DoorPanelLength = 1.3;
const UnderframeLift = 0.05;
const UnderframeShorten = 0.4;
const UnderframeHeight = 0.5;
const UnderframeInset = 0.3;
const FairingLift = 0.18;
const FairingLengthFraction = 0.55;
const FairingHeight = 0.3;
const FairingWidth = 1.5;
const CoolerOffsetFraction = 0.15;
const CoolerLift = 0.45;
const CoolerLength = 2.6;
const CoolerHeight = 0.25;
const CoolerWidth = 1.7;
const ExhaustLift = 0.55;
const ExhaustZ = 0.4;
const ExhaustSize = 0.18;
const ExhaustHeight = 0.5;
const GangwayY = 2.1;
const GangwayOverlap = 0.05;
const GangwayHeight = 2.7;
const GangwayWidth = 2.3;
const EndBogieInset = 3.2;
const BogieFrameY = 0.62;
const BogieFrameLength = 3.3;
const BogieFrameHeight = 0.32;
const BogieFrameWidth = 2.2;
const AxleOffset = 1.35;
const WheelRadius = 0.43;
const WheelZ = 0.76;
const WheelHalfWidth = 0.07;
const SideFrameY = 0.5;
const SideFrameZ = 1.0;
const SideFrameLength = 3.0;
const SideFrameHeight = 0.3;
const SideFrameThickness = 0.08;

const Colors = {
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

const NoseColors = {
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

/** Which parts of a car to build. */
export interface CarParts {
  /** The diesel unit's roof cooler and exhaust (built apart, so the view can switch them). */
  dieselRoof: GeometryBuilder;
  body: GeometryBuilder;
  /** The leading nose as seen from outside, and as the driver sees its inside from the cab. */
  frontNose?: GeometryBuilder;
  frontNoseFromCab?: GeometryBuilder;
}

/** The geometry of one car of a FLIRT `lengthMeters` long (car 0 at the rear). */
export function buildCar(car: number, lengthMeters: number): CarParts {
  const body = new GeometryBuilder();
  const dieselRoof = new GeometryBuilder();
  const carLength = lengthMeters / CarCount;
  const x0 = car * carLength + (car > 0 ? CarGap / 2 : 0);
  const x1 = (car + 1) * carLength - (car < CarCount - 1 ? CarGap / 2 : 0);
  // Cab cars: the straight body stops where the nose begins.
  const bodyStart = car === 0 ? x0 + NoseLength : x0;
  const bodyEnd = car === CarCount - 1 ? x1 - NoseLength : x1;
  const length = bodyEnd - bodyStart;
  const center = (bodyStart + bodyEnd) / 2;
  const sides = [-1, 1];

  // Painted shell: lower body, upper band, roof, door leaves.
  body.box([center, (FloorY + LowerBodyStartAboveFloor + WindowBottom) / 2, 0], [length, WindowBottom - FloorY - LowerBodyStartAboveFloor, HalfWidth * 2], Colors.orange);
  body.box([center, (WindowTop + BodyTop) / 2, 0], [length, BodyTop - WindowTop, HalfWidth * 2], Colors.orange);
  body.box([center, BodyTop + RoofEdgeCenterAboveBody, 0], [length, RoofEdgeHeight, HalfWidth * 2 - RoofEdgeInset], Colors.roof);
  body.box([center, RoofTop - RoofCrownDrop, 0], [length, RoofCrownHeight, HalfWidth * 2 - RoofCrownInset], Colors.roof);
  // Glazing: the continuous window band.
  body.box([center, (WindowBottom + WindowTop) / 2, 0], [length, WindowTop - WindowBottom, HalfWidth * 2 - GlassBandInset], Colors.glass);

  for (const side of sides) {
    for (const fraction of DoorFractions)
      for (const leaf of [-DoorLeafOffset, DoorLeafOffset]) {
        const dx = bodyStart + length * fraction + leaf;
        body.box([dx, (FloorY + WindowTop) / 2, side * (HalfWidth + DoorLeafOffsetZ)], [DoorLeafWidth, WindowTop - FloorY - DoorLeafHeightInset, SkinThickness], Colors.door);
        body.box([dx, DoorWindowY, side * (HalfWidth + DoorWindowOffsetZ)], [DoorWindowWidth, DoorWindowHeight, SkinThickness], Colors.glass);
      }
    body.box([center, StripeY, side * (HalfWidth + StripeOffsetZ)], [length, StripeHeight, StripeThickness], Colors.white);
    // The dark grey window band: frame strips above and below the glass, and pillars.
    const frameZ = side * (HalfWidth + WindowFrameOffsetZ);
    body.box([center, WindowBottom - WindowFrameBelow / 2, frameZ], [length, WindowFrameBelow, SkinThickness], Colors.windowFrame);
    body.box([center, WindowTop + WindowFrameAbove / 2, frameZ], [length, WindowFrameAbove, SkinThickness], Colors.windowFrame);
    for (let wx = bodyStart + PillarStart; wx < bodyEnd - PillarEndMargin; wx += PillarPitch)
      body.box([wx, (WindowBottom + WindowTop) / 2, side * (HalfWidth + PillarOffset)], [PillarWidth, WindowTop - WindowBottom, SkinThickness], Colors.windowFrame);
    // White swooshes behind each door: from the stripe up and back to the window band.
    for (const fraction of DoorFractions) {
      const foot = bodyStart + length * fraction - DoorPortalWidth / 2 - SwooshFromDoor;
      const y0 = StripeY;
      const y1 = WindowTop + WindowFrameAbove / 2;
      const swooshZ = side * (HalfWidth + SwooshOffsetZ);
      body.box(
        [foot + SwooshFromDoor - DoorPanelLength / 2, (WindowBottom + WindowTop) / 2, side * (HalfWidth + PillarOffset)],
        [DoorPanelLength, WindowTop - WindowBottom, SkinThickness],
        Colors.windowFrame,
      );
      for (let k = 0; k < SwooshCount; ++k) {
        const footX = foot - SwooshSpacing * k;
        const radius = SwooshRadius - SwooshRadiusStep * k;
        const width = SwooshWidth - SwooshWidthStep * k;
        // Quarter ellipse: upright at the foot, level where it meets the band.
        const at = (t: number, offset: number): Vec3 => {
          const a = (t * Math.PI) / 2;
          const px = footX - radius * (1 - Math.cos(a));
          const py = y0 + (y1 - y0) * Math.sin(a);
          const nx = (y1 - y0) * Math.cos(a);
          const ny = radius * Math.sin(a);
          const n = Math.max(1e-4, Math.hypot(nx, ny));
          return [px + (nx / n) * offset, py + (ny / n) * offset, swooshZ];
        };
        const inner: Vec3[] = [];
        const outer: Vec3[] = [];
        for (let i = 0; i <= SwooshSegments; ++i) {
          inner.push(at(i / SwooshSegments, -width / 2));
          outer.push(at(i / SwooshSegments, width / 2));
        }
        body.strip(inner, outer, Colors.white);
      }
    }
  }

  // Underframe, door portals, steps and the yellow door buttons.
  body.box([center, FloorY + UnderframeLift, 0], [length - UnderframeShorten, UnderframeHeight, HalfWidth * 2 - UnderframeInset], Colors.underframe);
  for (const side of sides)
    for (const fraction of DoorFractions) {
      const dx = bodyStart + length * fraction;
      body.box([dx, (FloorY + WindowTop) / 2 + DoorPortalLift, side * (HalfWidth + DoorPortalOffsetZ)], [DoorPortalWidth, WindowTop - FloorY + DoorPortalExtraHeight, DoorPortalThickness], Colors.doorPortal);
      body.box([dx, FloorY - StepDrop, side * (HalfWidth + StepOffsetZ)], [DoorPortalWidth, StepHeight, StepDepth], Colors.doorStep);
      body.box([dx + DoorButtonOffsetX, DoorButtonY, side * (HalfWidth + DoorButtonOffsetZ)], [DoorButtonSize, DoorButtonSize, SkinThickness], Colors.doorButton);
    }

  body.box([center, RoofTop + FairingLift, 0], [length * FairingLengthFraction, FairingHeight, FairingWidth], Colors.roofFairing);
  dieselRoof.box([center + length * CoolerOffsetFraction, RoofTop + CoolerLift, 0], [CoolerLength, CoolerHeight, CoolerWidth], Colors.dieselCooler);
  dieselRoof.box([center - length * CoolerOffsetFraction, RoofTop + ExhaustLift, ExhaustZ], [ExhaustSize, ExhaustHeight, ExhaustSize], Colors.exhaust);

  if (car < CarCount - 1) body.box([x1 + CarGap / 2, GangwayY, 0], [CarGap + GangwayOverlap, GangwayHeight, GangwayWidth], Colors.gangway);

  // Bogies: an end bogie under each cab, Jacobs bogies shared at the articulations (drawn with
  // the car ahead of them).
  const bogies: number[] = [];
  if (car === 0) bogies.push(EndBogieInset);
  if (car === CarCount - 1) bogies.push(lengthMeters - EndBogieInset);
  if (car > 0) bogies.push(car * carLength);
  for (const bx of bogies) {
    body.box([bx, BogieFrameY, 0], [BogieFrameLength, BogieFrameHeight, BogieFrameWidth], Colors.bogieFrame);
    for (const axle of [-AxleOffset, AxleOffset])
      for (const side of sides) body.cylinderZ([bx + axle, WheelRadius, side * WheelZ], WheelRadius, WheelHalfWidth, Colors.wheel);
    for (const side of sides)
      body.box([bx, SideFrameY, side * SideFrameZ], [SideFrameLength, SideFrameHeight, SideFrameThickness], Colors.bogieSideFrame);
  }

  // Cab noses: the leading end shows white headlights, the trailing end red tail lights.
  const parts: CarParts = { body, dieselRoof };
  if (car === 0) buildNose(body, 0, -1, false, true);
  if (car === CarCount - 1) {
    parts.frontNose = new GeometryBuilder();
    buildNose(parts.frontNose, lengthMeters, 1, true, true);
    parts.frontNoseFromCab = new GeometryBuilder();
    buildNose(parts.frontNoseFromCab, lengthMeters, 1, true, false);
  }
  return parts;
}

// --- The cab nose (render::nose) -------------------------------------------------------------

const N = {
  length: NoseLength,
  slices: 64,
  ringPoints: 128,
  upperRingPoints: 40,
  bodyHalfWidth: 1.44,
  tipNarrowing: 0.42,
  taperStart: 0.45,
  taperSpan: 0.55,
  bottom: 0.45,
  /** Top of the upright front: the roof line comes down to it as a quarter ellipse, arriving vertical. */
  tipRoofHeight: 1.95,
  roofRise: RoofTop - 1.95,
  roofDropStart: 0.1,
  roofDropSpan: 0.9,
  /** The underside curves up into the front the same way. */
  chinStart: 0.72,
  chinRise: 0.14,
  chinClearance: 0.01,
  baseSquircleExponent: 6,
  squircleExponentDrop: 2.2,
  windscreenEdgeSin: 0.5,
  undersideSin: -0.6,
  maskEdgeFrom: 0.1,
  maskEdgeYBack: 3.4,
  maskEdgeYTip: 1.5,
  maskEdgeHighest: 0.92,
  roofUntil: 0.08,
  glassFrom: 0.56,
  glassTo: 1.01,
  pillarRingPoints: 5,
  glassWidthFraction: 0.86,
  minPillarRadians: 0.06,
  ribbonLift: 0.008,
  ribbonLiftStep: 0.004,
  ribbonRows: 8,
  skirtTop: 0.62,
  skirtTo: 0.75,
  stripeBottom: 1.03,
  stripeTop: 1.15,
  windowBandBottom: 1.75,
  windowBandTop: 2.95,
  windowBandTo: 0.04,
  sideWindowBottom: 1.85,
  sideWindowTop: 2.75,
  sideWindowFrom: 0.1,
  sideWindowTo: 0.36,
  frontStripOffset: 0.022,
  frontStripInset: 0.995,
  capBulge: 0.14,
  capTopFadeFrom: 0,
  capTopFade: 0.5,
  capRings: 12,
  frontPatchRows: 10,
  frontPatchColumns: 40,
  maskBottom: 1.46,
  /** The black band with the lamps ends here; the windscreen runs on over the front above it. */
  maskTop: 1.9,
  maskBottomHalfWidth: 0.98,
  maskWidening: 1.5,
  clusterFaceOffset: 0.012,
  clusterY: 1.6,
  clusterZ: 0.78,
  clusterSegments: 12,
  clusterHalfHeight: 0.09,
  clusterHalfLength: 0.23,
  lampLift: 0.02,
  whiteLampZ: 0.62,
  whiteLampRadius: 0.07,
  redLampZ: 0.86,
  redLampRadius: 0.06,
  redPanelBottom: 1.16,
  redPanelTop: 1.47,
  redPanelHalfWidth: 0.95,
  markerFromTop: 9,
  markerRadius: 0.07,
  highBeamAt: 0.41,
  highBeamRadius: 0.08,
  skinLampLift: 0.02,
  skinLampRimScale: 1.35,
  displayFrom: 0.45,
  displayTo: 0.53,
  displayHalfRingPoints: 7.5,
  displayTextFrom: 0.47,
  displayTextTo: 0.51,
  displayTextHalfRingPoints: 4.5,
  couplerPocketTop: 0.98,
  couplerPocketHalfWidth: 0.48,
  spoilerBack: 0.2,
  spoilerY: 0.36,
  spoilerLength: 0.45,
  spoilerHeight: 0.18,
  spoilerWidthFraction: 0.9,
  bufferX: 0.06,
  bufferY: 0.72,
  bufferZ: 0.8,
  bufferLength: 0.26,
  bufferHeight: 0.48,
  bufferWidth: 0.4,
  bufferSlats: 4,
  slatDepth: 0.012,
  slatHeight: 0.035,
  couplerY: 0.7,
} as const;

const HalfPi = Math.PI / 2;
const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);
const signedPow = (value: number, power: number) => Math.sign(value) * Math.pow(Math.abs(value), power);

interface Section {
  x: number;
  halfWidth: number;
  bottom: number;
  top: number;
  /** Squircle exponent: large = boxy, 2 = ellipse. */
  exponent: number;
  /** Ring angle where the dark mask begins. */
  edgeTheta: number;
  /** Ring angle where the dark pillar beside the glass ends. */
  glassTheta: number;
}

/**
 * The smooth FLIRT cab nose lofted from rounded cross-sections, with the Elron livery (from
 * photos): orange sides, the dark mask with the windscreen and destination display, the white
 * stripe and red band, the lamps, buffers, spoiler and Scharfenberg coupler. direction = +1 for
 * the front end, -1 for the rear end. Without the windscreen it is the nose as the driver sees
 * it from inside: the upward-facing skin left out, the rest in the cab's trim colour.
 */
function buildNose(g: GeometryBuilder, tipX: number, direction: number, leading: boolean, drawWindscreen: boolean): void {
  const d = direction;
  const baseX = tipX - d * N.length;
  const body = Colors.orange;

  const sectionAt = (s: number): Section => {
    const drop = clamp01((s - N.roofDropStart) / N.roofDropSpan);
    const taper = clamp01((s - N.taperStart) / N.taperSpan);
    const chin = clamp01((s - N.chinStart) / (1 - N.chinStart));
    const bottom = N.bottom + N.chinRise * (1 - Math.sqrt(1 - chin * chin));
    const top = N.tipRoofHeight + N.roofRise * Math.sqrt(1 - drop * drop);
    const halfWidth = N.bodyHalfWidth - N.tipNarrowing * taper * taper;
    const exponent = N.baseSquircleExponent - N.squircleExponentDrop * s;
    const edgeY = N.maskEdgeYBack + (N.maskEdgeYTip - N.maskEdgeYBack) * clamp01((s - N.maskEdgeFrom) / (1 - N.maskEdgeFrom));
    const u = Math.min(Math.max((edgeY - (top + bottom) / 2) / ((top - bottom) / 2), -0.9), N.maskEdgeHighest);
    const edgeTheta = Math.asin(signedPow(u, exponent / 2));
    const glassTheta = Math.max(edgeTheta + N.minPillarRadians, Math.acos(Math.pow(N.glassWidthFraction, exponent / 2)));
    return { x: baseX + d * s * N.length, halfWidth, bottom, top, exponent, edgeTheta, glassTheta: Math.min(glassTheta, HalfPi - 0.05) };
  };

  // Ring points in fixed groups - lower body, pillar, middle (glass and display), pillar, lower
  // body - so the livery's edges run along mesh lines on every section.
  const lowerRingPoints = (N.ringPoints - N.upperRingPoints) / 2;
  const middleRingPoints = N.upperRingPoints - 2 * N.pillarRingPoints;
  const upperFrom = lowerRingPoints;
  const middleFrom = upperFrom + N.pillarRingPoints;
  const middleTo = middleFrom + middleRingPoints;
  const upperTo = middleTo + N.pillarRingPoints;
  const ringTheta = (sec: Section, k: number) => {
    const ks = [0, upperFrom, middleFrom, middleTo, upperTo, N.ringPoints];
    const thetas = [-HalfPi, sec.edgeTheta, sec.glassTheta, Math.PI - sec.glassTheta, Math.PI - sec.edgeTheta, Math.PI + HalfPi];
    let i = 0;
    while (i + 2 < ks.length && k > ks[i + 1]) ++i;
    return thetas[i] + ((thetas[i + 1] - thetas[i]) * (k - ks[i])) / (ks[i + 1] - ks[i]);
  };
  const ringPointAt = (sec: Section, k: number): Vec3 => {
    const theta = ringTheta(sec, k);
    const centerY = (sec.top + sec.bottom) / 2;
    const halfHeight = (sec.top - sec.bottom) / 2;
    return [sec.x, centerY + halfHeight * signedPow(Math.sin(theta), 2 / sec.exponent), sec.halfWidth * signedPow(Math.cos(theta), 2 / sec.exponent)];
  };
  const surfaceZ = (sec: Section, y: number) => {
    const centerY = (sec.top + sec.bottom) / 2;
    const halfHeight = (sec.top - sec.bottom) / 2;
    const u = Math.abs(y - centerY) / halfHeight;
    if (u >= 1) return 0;
    return sec.halfWidth * Math.pow(1 - Math.pow(u, sec.exponent), 1 / sec.exponent);
  };
  const upperEdgeY = (sec: Section) => {
    const centerY = (sec.top + sec.bottom) / 2;
    const halfHeight = (sec.top - sec.bottom) / 2;
    return centerY + halfHeight * signedPow(Math.sin(sec.edgeTheta), 2 / sec.exponent);
  };
  // Point on a section's surface at height y on one side, lifted off the skin along the outline's normal.
  const onSurface = (sec: Section, y: number, side: number, lift: number): Vec3 => {
    const centerY = (sec.top + sec.bottom) / 2;
    const halfHeight = (sec.top - sec.bottom) / 2;
    const z = surfaceZ(sec, y);
    const u = Math.abs(y - centerY) / halfHeight;
    const v = z / sec.halfWidth;
    const gy = (Math.sign(y - centerY) * Math.pow(u, sec.exponent - 1)) / halfHeight;
    const gz = Math.pow(v, sec.exponent - 1) / sec.halfWidth;
    const length = Math.max(1e-6, Math.hypot(gy, gz));
    return [sec.x, y + (gy / length) * lift, side * (z + (gz / length) * lift)];
  };

  // Skin: quads between consecutive sections.
  // Colour of each ring strip at the tip, continued over the front cap.
  const tipColors: Rgb[] = [];
  let previous: Vec3[] = [];
  const first = sectionAt(0);
  for (let k = 0; k <= N.ringPoints; ++k) previous.push(ringPointAt(first, k));
  for (let slice = 1; slice <= N.slices; ++slice) {
    const s1 = slice / N.slices;
    const sMid = (slice - 0.5) / N.slices;
    const section = sectionAt(s1);
    const current: Vec3[] = [];
    for (let k = 0; k <= N.ringPoints; ++k) current.push(ringPointAt(section, k));
    const mid = sectionAt(sMid);
    for (let k = 0; k < N.ringPoints; ++k) {
      const upward = Math.sin(ringTheta(mid, k + 0.5));
      if (upward > N.windscreenEdgeSin && !drawWindscreen) continue; // the driver looks out through here
      const upper = k >= lowerRingPoints && k < lowerRingPoints + N.upperRingPoints;
      let base: Rgb = body;
      let glows = false;
      if (!drawWindscreen) base = NoseColors.cabTrim;
      else if (upper) {
        // The dark mask with the windscreen in it and the destination display above it; the
        // light grey cab roof behind.
        const fromEdge = Math.min(k - lowerRingPoints, lowerRingPoints + N.upperRingPoints - 1 - k);
        const fromTop = Math.abs(k + 0.5 - (lowerRingPoints + N.upperRingPoints / 2));
        base = sMid < N.roofUntil ? NoseColors.roof : NoseColors.mask;
        if (sMid >= N.glassFrom && sMid < N.glassTo && fromEdge >= N.pillarRingPoints) base = NoseColors.windscreen;
        if (sMid >= N.displayFrom && sMid < N.displayTo && fromTop < N.displayHalfRingPoints) {
          base = NoseColors.displayGlass;
          if (leading && sMid >= N.displayTextFrom && sMid < N.displayTextTo && fromTop < N.displayTextHalfRingPoints) {
            base = NoseColors.destinationLit;
            glows = true;
          }
        }
      } else if (upward < N.undersideSin) base = NoseColors.skirt;
      g.quad(previous[k], previous[k + 1], current[k + 1], current[k], base, glows);
      if (slice === N.slices) tipColors[k] = base;
    }
    previous = current;
  }

  // Horizontal livery bands as ribbons on both sides, clipped below the windscreen edge.
  const bands: { bottom: number; top: number; color: Rgb; sFrom: number; sTo: number }[] = [
    { bottom: N.bottom, top: N.skirtTop, color: NoseColors.skirt, sFrom: 0, sTo: N.skirtTo },
    { bottom: N.stripeBottom, top: N.stripeTop, color: NoseColors.white, sFrom: 0, sTo: 1 },
    { bottom: N.windowBandBottom, top: N.windowBandTop, color: NoseColors.windowBand, sFrom: 0, sTo: N.windowBandTo },
    { bottom: N.sideWindowBottom, top: N.sideWindowTop, color: NoseColors.cabSideWindow, sFrom: N.sideWindowFrom, sTo: N.sideWindowTo },
  ];
  const SideWindowBand = 3;
  bands.forEach((band, bandIndex) => {
    if (!drawWindscreen && bandIndex !== SideWindowBand) return; // outside livery is not seen from inside
    const lift = N.ribbonLift + N.ribbonLiftStep * bandIndex;
    for (const side of [-1, 1])
      for (let slice = 0; slice < N.slices; ++slice) {
        const sA = slice / N.slices;
        const sB = (slice + 1) / N.slices;
        if (sB <= band.sFrom || sA >= band.sTo) continue;
        const secA = sectionAt(sA);
        const secB = sectionAt(sB);
        const topA = Math.min(band.top, upperEdgeY(secA));
        const topB = Math.min(band.top, upperEdgeY(secB));
        const bottomA = Math.max(band.bottom, secA.bottom + N.chinClearance);
        const bottomB = Math.max(band.bottom, secB.bottom + N.chinClearance);
        if (topA <= bottomA || topB <= bottomB) continue;
        for (let row = 0; row < N.ribbonRows; ++row) {
          const f0 = row / N.ribbonRows;
          const f1 = (row + 1) / N.ribbonRows;
          g.quad(
            onSurface(secA, bottomA + (topA - bottomA) * f0, side, lift),
            onSurface(secB, bottomB + (topB - bottomB) * f0, side, lift),
            onSurface(secB, bottomB + (topB - bottomB) * f1, side, lift),
            onSurface(secA, bottomA + (topA - bottomA) * f1, side, lift),
            band.color,
          );
        }
      }
  });

  // Front face: the tip section closed by a rounded cap that continues the skin.
  const tip = sectionAt(1);
  const capCenterY = (tip.top + tip.bottom) / 2;
  const capHalfHeight = (tip.top - tip.bottom) / 2;
  const capReach = (y: number) => {
    const t = (y - capCenterY) / capHalfHeight;
    const f = clamp01((t - N.capTopFadeFrom) / (1 - N.capTopFadeFrom));
    return N.capBulge * (1 - N.capTopFade * f * f * (3 - 2 * f));
  };
  // The cap swells forward towards its middle and flattens out to nothing at its rim, so the
  // front runs on from the skin's upright edge in one curve, without a crease.
  const capProfile = (r: number) => Math.pow(Math.max(0, 1 - r * r), 1.5);
  const domeX = (y: number, z: number) => {
    const r = Math.min(
      1,
      Math.pow(Math.pow(Math.abs(z) / tip.halfWidth, tip.exponent) + Math.pow(Math.abs(y - capCenterY) / capHalfHeight, tip.exponent), 1 / tip.exponent),
    );
    return tipX + d * capReach(y) * capProfile(r);
  };
  let outer = previous;
  for (let ring = 1; ring <= N.capRings; ++ring) {
    const angle = (HalfPi * ring) / N.capRings;
    const r = Math.cos(angle);
    const inner = previous.map((p): Vec3 => {
      const y = capCenterY + (p[1] - capCenterY) * r;
      return [tipX + d * capReach(y) * capProfile(r), y, p[2] * r];
    });
    for (let k = 0; k < N.ringPoints; ++k)
      // The mask, the body and the skirt run on round the front edge without a seam.
      g.quad(outer[k], outer[k + 1], inner[k + 1], inner[k], drawWindscreen ? (tipColors[k] ?? body) : NoseColors.cabTrim);
    outer = inner;
  }

  // A patch of colour on the dome between two heights, halfWidth(y) wide, lifted by offset.
  const frontPatch = (bottom: number, top: number, halfWidth: (y: number) => number, color: Rgb, offset: number) => {
    top = Math.min(top, tip.top);
    if (top <= bottom) return;
    for (let row = 0; row < N.frontPatchRows; ++row) {
      const y0 = bottom + ((top - bottom) * row) / N.frontPatchRows;
      const y1 = bottom + ((top - bottom) * (row + 1)) / N.frontPatchRows;
      const w0 = halfWidth(y0);
      const w1 = halfWidth(y1);
      const lower: Vec3[] = [];
      const upper: Vec3[] = [];
      for (let i = 0; i <= N.frontPatchColumns; ++i) {
        const f = Math.sin(HalfPi * (-1 + (2 * i) / N.frontPatchColumns));
        lower.push([domeX(y0, f * w0) + d * offset, y0, f * w0]);
        upper.push([domeX(y1, f * w1) + d * offset, y1, f * w1]);
      }
      g.strip(lower, upper, color);
    }
  };
  const fullWidth = (y: number) => surfaceZ(tip, y) * N.frontStripInset;
  if (drawWindscreen) {
    frontPatch(N.maskBottom, N.maskTop, (y) => Math.min(fullWidth(y), N.maskBottomHalfWidth + (y - N.maskBottom) * N.maskWidening), NoseColors.mask, N.frontStripOffset);
    frontPatch(N.redPanelBottom, N.redPanelTop, (y) => Math.min(fullWidth(y), N.redPanelHalfWidth), NoseColors.frontRed, N.frontStripOffset);
    frontPatch(N.stripeBottom, N.stripeTop, fullWidth, NoseColors.white, N.frontStripOffset);
    frontPatch(tip.bottom, N.couplerPocketTop, () => N.couplerPocketHalfWidth, NoseColors.couplerPocket, N.frontStripOffset);
  }

  // Lamps under the windscreen: in each dark rounded slot a white lamp (inside) and a red one
  // (outside); the white ones lit on the leading end, the red ones on the trailing end.
  for (const side of [-1, 1]) {
    const centerZ = side * N.clusterZ;
    const straight = N.clusterHalfLength - N.clusterHalfHeight;
    const v = (y: number, z: number): Vec3 => [domeX(y, z) + d * N.clusterFaceOffset, y, z];
    const rim: Vec3[] = [];
    for (const end of [1, -1])
      for (let i = 0; i <= N.clusterSegments; ++i) {
        const a = -HalfPi + (Math.PI * i) / N.clusterSegments;
        rim.push(v(N.clusterY + end * Math.sin(a) * N.clusterHalfHeight, centerZ + end * (straight + Math.cos(a) * N.clusterHalfHeight)));
      }
    rim.push(rim[0]);
    g.fan(v(N.clusterY, centerZ), rim, NoseColors.lightCluster);
    const lampX = (z: number) => domeX(N.clusterY, z) + d * (N.clusterFaceOffset + N.lampLift);
    g.discX(lampX(side * N.whiteLampZ), N.clusterY, side * N.whiteLampZ, N.whiteLampRadius, leading ? NoseColors.headlightMain : NoseColors.lampOff, leading);
    g.discX(lampX(side * N.redLampZ), N.clusterY, side * N.redLampZ, N.redLampRadius, leading ? NoseColors.tailLightOff : NoseColors.tailLightMain, !leading);
  }

  // Round lamps above the windscreen in small dark housings standing out of the sloping skin:
  // a white marker at each end of the display and the high beam above it in the middle.
  const uprightLamp = (s: number, k: number, radius: number, color: Rgb, glows: boolean) => {
    const p = ringPointAt(sectionAt(s), k);
    let lowS = s;
    for (let step = 0.1; step > 0.0005; step *= 0.5)
      if (ringPointAt(sectionAt(Math.min(1, lowS + step)), k)[1] > p[1] - radius * N.skinLampRimScale) lowS = Math.min(1, lowS + step);
    const frontX = ringPointAt(sectionAt(lowS), k)[0] + d * N.skinLampLift;
    const housing = 2 * radius * N.skinLampRimScale;
    const depth = Math.abs(frontX - p[0]) + housing;
    g.box([frontX - (d * depth) / 2, p[1], p[2]], [depth, housing, housing], NoseColors.mask);
    g.discX(frontX + d * 0.003, p[1], p[2], radius * N.skinLampRimScale, NoseColors.lightCluster);
    g.discX(frontX + d * 0.006, p[1], p[2], radius, color, glows);
  };
  if (drawWindscreen) {
    const topK = lowerRingPoints + N.upperRingPoints / 2;
    const displayMid = (N.displayFrom + N.displayTo) / 2;
    for (const side of [-1, 1])
      uprightLamp(displayMid, topK + side * N.markerFromTop, N.markerRadius, leading ? NoseColors.headlightSecond : NoseColors.lampOff, leading);
    uprightLamp(N.highBeamAt, topK, N.highBeamRadius, leading ? NoseColors.headlightMain : NoseColors.lampOff, leading);
  }

  // Black spoiler under the front, buffers with louvres either side of the coupler.
  g.box([tipX - d * N.spoilerBack, N.spoilerY, 0], [N.spoilerLength, N.spoilerHeight, 2 * tip.halfWidth * N.spoilerWidthFraction], NoseColors.skirt);
  for (const side of [-1, 1]) {
    const bufferBase = domeX(N.bufferY, side * N.bufferZ);
    g.box([bufferBase + d * N.bufferX, N.bufferY, side * N.bufferZ], [N.bufferLength, N.bufferHeight, N.bufferWidth], NoseColors.antiClimber);
    for (let slat = 0; slat < N.bufferSlats; ++slat) {
      const y = N.bufferY - N.bufferHeight * 0.35 + (N.bufferHeight * 0.7 * slat) / (N.bufferSlats - 1);
      g.box([bufferBase + d * (N.bufferX + N.bufferLength / 2), y, side * N.bufferZ], [N.slatDepth, N.slatHeight, N.bufferWidth * 0.8], NoseColors.bufferSlat);
    }
  }
  buildCoupler(g, domeX(N.couplerY, 0), d);
}

// Scharfenberg type 10 coupler (from photos of the Elron FLIRT), metres from where its draw bar
// leaves the pocket in the nose.
const C = {
  y: 0.7,
  mountLength: 0.16,
  mountSize: [0.3, 0.34] as const,
  barTo: 0.36,
  barRadius: 0.055,
  bellowsFrom: 0.05,
  bellowsTo: 0.27,
  bellowsFolds: 6,
  bellowsRadius: 0.085,
  headFrom: 0.36,
  headLength: 0.2,
  headHeight: 0.3,
  headWidth: 0.3,
  faceThickness: 0.035,
  faceHeight: 0.34,
  faceWidth: 0.36,
  coneZ: 0.085,
  coneY: 0.02,
  coneRadius: 0.05,
  coneLength: 0.11,
  funnelRadius: 0.055,
  latchSize: [0.06, 0.09] as const,
  airPortY: -0.115,
  airPortZ: 0.09,
  airPortRadius: 0.022,
  boxFrom: 0.3,
  boxLength: 0.24,
  boxHeight: 0.13,
  boxWidth: 0.3,
  boxLift: 0.025,
  coverThickness: 0.03,
  supportX: 0.12,
  supportBottom: 0.42,
  supportRadius: 0.035,
  leverZ: 0.19,
} as const;

const CouplerColors = {
  mount: [30, 31, 33],
  bar: [58, 60, 62],
  bellows: [24, 24, 26],
  head: [78, 82, 86],
  face: [168, 170, 168],
  cone: [190, 192, 190],
  funnel: [20, 20, 22],
  port: [40, 42, 44],
  box: [44, 46, 48],
  cover: [212, 178, 38],
  lever: [196, 40, 34],
  hose: [26, 26, 28],
  hoseCoupling: [150, 120, 50],
} satisfies Record<string, Rgb>;

/**
 * The automatic coupler under the nose: a mounting block in the pocket, the draw bar in rubber
 * bellows on a spring support, the cast head with its steel face plate - guide cone on one side,
 * funnel on the other, the latch opening between and the two air ports below - the electrical
 * contact box with its yellow cover on top, the red uncoupling lever and the brake hose hanging
 * down. base: x of the pocket; d: +1 at the front end, -1 at the rear end.
 */
function buildCoupler(g: GeometryBuilder, base: number, d: number): void {
  const at = (s: number) => base + d * s;
  const y = C.y;
  g.box([at(C.mountLength / 2 - 0.08), y, 0], [C.mountLength, C.mountSize[0], C.mountSize[1]], CouplerColors.mount);
  g.cylinderX([at((C.mountLength - 0.08 + C.barTo) / 2), y, 0], C.barRadius, (C.barTo - C.mountLength + 0.08) / 2, CouplerColors.bar);
  // Rubber bellows over the joint: alternate wide and narrow folds.
  const fold = (C.bellowsTo - C.bellowsFrom) / C.bellowsFolds;
  for (let i = 0; i < C.bellowsFolds; ++i) {
    const x0 = at(C.bellowsFrom + i * fold);
    const x1 = at(C.bellowsFrom + (i + 0.5) * fold);
    const x2 = at(C.bellowsFrom + (i + 1) * fold);
    g.ringX(x0, x1, y, 0, C.bellowsRadius, CouplerColors.bellows);
    g.ringX(x1, x2, y, 0, C.bellowsRadius * 0.8, CouplerColors.bellows);
  }
  // Spring support under the bar.
  g.beam([at(C.supportX), C.supportBottom, 0], [at(C.supportX), y - C.barRadius, 0], C.supportRadius * 2, CouplerColors.mount);

  // The head and its face plate.
  const headMid = at(C.headFrom + C.headLength / 2);
  g.box([headMid, y, 0], [C.headLength, C.headHeight, C.headWidth], CouplerColors.head);
  const faceMid = at(C.headFrom + C.headLength + C.faceThickness / 2);
  g.box([faceMid, y, 0], [C.faceThickness, C.faceHeight, C.faceWidth], CouplerColors.face);
  const front = at(C.headFrom + C.headLength + C.faceThickness);
  const lift = (k: number) => front + d * 0.002 * k;
  g.coneX(front, at(C.headFrom + C.headLength + C.faceThickness + C.coneLength), y + C.coneY, C.coneZ, C.coneRadius, CouplerColors.cone);
  g.discX(lift(1), y + C.coneY, -C.coneZ, C.funnelRadius * 1.25, CouplerColors.head);
  g.discX(lift(2), y + C.coneY, -C.coneZ, C.funnelRadius, CouplerColors.funnel);
  g.box([lift(1), y + C.coneY, 0], [0.004, C.latchSize[1], C.latchSize[0]], CouplerColors.funnel);
  for (const side of [-1, 1]) {
    g.discX(lift(1), y + C.airPortY, side * C.airPortZ, C.airPortRadius * 1.5, CouplerColors.head);
    g.discX(lift(2), y + C.airPortY, side * C.airPortZ, C.airPortRadius, CouplerColors.port);
  }

  // Electrical contact box on top, its yellow cover facing forward and over the top.
  const boxY = y + C.headHeight / 2 + C.boxLift + C.boxHeight / 2;
  const boxMid = at(C.boxFrom + C.boxLength / 2);
  g.box([boxMid, boxY, 0], [C.boxLength, C.boxHeight, C.boxWidth], CouplerColors.box);
  g.box([at(C.boxFrom + C.boxLength + C.coverThickness / 2), boxY, 0], [C.coverThickness, C.boxHeight + 0.02, C.boxWidth + 0.02], CouplerColors.cover);
  g.box([at(C.boxFrom + C.boxLength * 0.6), boxY + C.boxHeight / 2 + 0.01, 0], [C.boxLength * 0.8, 0.02, C.boxWidth + 0.02], CouplerColors.cover);
  g.beam([at(C.boxFrom + 0.05), boxY - C.boxHeight / 2, 0], [at(C.boxFrom + 0.05), y + C.headHeight / 2, 0], 0.04, CouplerColors.box);

  // Uncoupling lever along the side of the head.
  g.beam([at(C.headFrom + 0.04), y + 0.05, C.leverZ], [at(C.headFrom + C.headLength - 0.02), y - 0.09, C.leverZ], 0.025, CouplerColors.lever);

  // The brake hose: out from under the head, sagging, with its coupling at the end.
  const hose: Vec3[] = [];
  for (let i = 0; i <= 6; ++i) {
    const t = i / 6;
    hose.push([at(C.headFrom + C.headLength * 0.8 + 0.22 * t), y - C.headHeight / 2 - 0.02 - 0.26 * Math.sin((t * Math.PI) / 2), -0.11 + 0.05 * t]);
  }
  for (let i = 0; i + 1 < hose.length; ++i) g.beam(hose[i], hose[i + 1], 0.04, CouplerColors.hose);
  const end = hose[hose.length - 1];
  g.box([end[0], end[1] - 0.03, end[2]], [0.06, 0.08, 0.06], CouplerColors.hoseCoupling);
}
