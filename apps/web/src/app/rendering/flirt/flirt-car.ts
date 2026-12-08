import { GeometryBuilder, Vec3 } from '../geometry-builder';
import {
  AxleOffset,
  BodyTop,
  BogieFrameHeight,
  BogieFrameLength,
  BogieFrameWidth,
  BogieFrameY,
  CarCount,
  CarGap,
  Colors,
  CoolerHeight,
  CoolerLength,
  CoolerLift,
  CoolerOffsetFraction,
  CoolerWidth,
  DoorButtonOffsetX,
  DoorButtonOffsetZ,
  DoorButtonSize,
  DoorButtonY,
  DoorFractions,
  DoorLeafHeightInset,
  DoorLeafOffset,
  DoorLeafOffsetZ,
  DoorLeafWidth,
  DoorPanelLength,
  DoorPortalExtraHeight,
  DoorPortalLift,
  DoorPortalOffsetZ,
  DoorPortalThickness,
  DoorPortalWidth,
  DoorWindowHeight,
  DoorWindowOffsetZ,
  DoorWindowWidth,
  DoorWindowY,
  EndBogieInset,
  ExhaustHeight,
  ExhaustLift,
  ExhaustSize,
  ExhaustZ,
  FairingHeight,
  FairingLengthFraction,
  FairingLift,
  FairingWidth,
  FloorY,
  GangwayHeight,
  GangwayOverlap,
  GangwayWidth,
  GangwayY,
  GlassBandInset,
  HalfWidth,
  LowerBodyStartAboveFloor,
  NoseLength,
  PillarEndMargin,
  PillarOffset,
  PillarPitch,
  PillarStart,
  PillarWidth,
  RoofCrownDrop,
  RoofCrownHeight,
  RoofCrownInset,
  RoofEdgeCenterAboveBody,
  RoofEdgeHeight,
  RoofEdgeInset,
  RoofTop,
  SideFrameHeight,
  SideFrameLength,
  SideFrameThickness,
  SideFrameY,
  SideFrameZ,
  SkinThickness,
  StepDepth,
  StepDrop,
  StepHeight,
  StepOffsetZ,
  StripeHeight,
  StripeOffsetZ,
  StripeThickness,
  StripeY,
  SwooshCount,
  SwooshFromDoor,
  SwooshOffsetZ,
  SwooshRadius,
  SwooshRadiusStep,
  SwooshSegments,
  SwooshSpacing,
  SwooshWidth,
  SwooshWidthStep,
  UnderframeHeight,
  UnderframeInset,
  UnderframeLift,
  UnderframeShorten,
  WheelHalfWidth,
  WheelRadius,
  WheelZ,
  WindowBottom,
  WindowFrameAbove,
  WindowFrameBelow,
  WindowFrameOffsetZ,
  WindowTop,
} from './flirt-dimensions';
import { buildNose } from './flirt-nose';

// One car of the FLIRT: body, doors, window band, roof, underframe and bogies; the cab cars with their noses.

/** Which parts of a car to build. */
export interface CarParts {
  /** The diesel unit's roof cooler and exhaust (built apart, so the view can switch them). */
  dieselRoof: GeometryBuilder;
  body: GeometryBuilder;
  /** The leading nose as seen from outside, and as the driver sees its inside from the cab. */
  frontNose?: GeometryBuilder;
  frontNoseFromCab?: GeometryBuilder;
  /** The window band, lit from inside at night. */
  windows: GeometryBuilder;
  /** Each sliding plug door leaf with its window, built apart so it can open. */
  doorLeaves: DoorLeafParts[];
}

/** A door leaf: it swings out from the body (`side`) and slides along x by `slide` (-1 or 1). */
export interface DoorLeafParts {
  builder: GeometryBuilder;
  side: number;
  slide: number;
}

/** How far a leaf moves out of the body, and along it, when open (metres). */
export const DoorPlugOut = 0.07;
export const DoorSlide = DoorLeafWidth * 0.98;

/** Where the doors of a car are (the door centres, x in the train frame), for every car. */
export function doorPositions(lengthMeters: number): number[] {
  const positions: number[] = [];
  const carLength = lengthMeters / CarCount;
  for (let car = 0; car < CarCount; ++car) {
    const x0 = car * carLength + (car > 0 ? CarGap / 2 : 0);
    const x1 = (car + 1) * carLength - (car < CarCount - 1 ? CarGap / 2 : 0);
    const bodyStart = car === 0 ? x0 + NoseLength : x0;
    const bodyEnd = car === CarCount - 1 ? x1 - NoseLength : x1;
    for (const fraction of DoorFractions)
      positions.push(bodyStart + (bodyEnd - bodyStart) * fraction);
  }
  return positions;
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
  body.box(
    [center, (FloorY + LowerBodyStartAboveFloor + WindowBottom) / 2, 0],
    [length, WindowBottom - FloorY - LowerBodyStartAboveFloor, HalfWidth * 2],
    Colors.orange,
  );
  body.box(
    [center, (WindowTop + BodyTop) / 2, 0],
    [length, BodyTop - WindowTop, HalfWidth * 2],
    Colors.orange,
  );
  body.box(
    [center, BodyTop + RoofEdgeCenterAboveBody, 0],
    [length, RoofEdgeHeight, HalfWidth * 2 - RoofEdgeInset],
    Colors.roof,
  );
  body.box(
    [center, RoofTop - RoofCrownDrop, 0],
    [length, RoofCrownHeight, HalfWidth * 2 - RoofCrownInset],
    Colors.roof,
  );
  // Glazing: the continuous window band (built apart: it glows when the saloon lights are on).
  const windows = new GeometryBuilder();
  windows.box(
    [center, (WindowBottom + WindowTop) / 2, 0],
    [length, WindowTop - WindowBottom, HalfWidth * 2 - GlassBandInset],
    Colors.glass,
  );

  const doorLeaves: DoorLeafParts[] = [];
  for (const side of sides) {
    for (const fraction of DoorFractions)
      for (const leaf of [-DoorLeafOffset, DoorLeafOffset]) {
        const dx = bodyStart + length * fraction + leaf;
        const door = new GeometryBuilder();
        doorLeaves.push({ builder: door, side, slide: Math.sign(leaf) });
        door.box(
          [dx, (FloorY + WindowTop) / 2, side * (HalfWidth + DoorLeafOffsetZ)],
          [DoorLeafWidth, WindowTop - FloorY - DoorLeafHeightInset, SkinThickness],
          Colors.door,
        );
        door.box(
          [dx, DoorWindowY, side * (HalfWidth + DoorWindowOffsetZ)],
          [DoorWindowWidth, DoorWindowHeight, SkinThickness],
          Colors.glass,
        );
      }
    body.box(
      [center, StripeY, side * (HalfWidth + StripeOffsetZ)],
      [length, StripeHeight, StripeThickness],
      Colors.white,
    );
    // The dark grey window band: frame strips above and below the glass, and pillars.
    const frameZ = side * (HalfWidth + WindowFrameOffsetZ);
    body.box(
      [center, WindowBottom - WindowFrameBelow / 2, frameZ],
      [length, WindowFrameBelow, SkinThickness],
      Colors.windowFrame,
    );
    body.box(
      [center, WindowTop + WindowFrameAbove / 2, frameZ],
      [length, WindowFrameAbove, SkinThickness],
      Colors.windowFrame,
    );
    for (let wx = bodyStart + PillarStart; wx < bodyEnd - PillarEndMargin; wx += PillarPitch)
      body.box(
        [wx, (WindowBottom + WindowTop) / 2, side * (HalfWidth + PillarOffset)],
        [PillarWidth, WindowTop - WindowBottom, SkinThickness],
        Colors.windowFrame,
      );
    // White swooshes behind each door: from the stripe up and back to the window band.
    for (const fraction of DoorFractions) {
      const foot = bodyStart + length * fraction - DoorPortalWidth / 2 - SwooshFromDoor;
      const y0 = StripeY;
      const y1 = WindowTop + WindowFrameAbove / 2;
      const swooshZ = side * (HalfWidth + SwooshOffsetZ);
      body.box(
        [
          foot + SwooshFromDoor - DoorPanelLength / 2,
          (WindowBottom + WindowTop) / 2,
          side * (HalfWidth + PillarOffset),
        ],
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
  body.box(
    [center, FloorY + UnderframeLift, 0],
    [length - UnderframeShorten, UnderframeHeight, HalfWidth * 2 - UnderframeInset],
    Colors.underframe,
  );
  for (const side of sides)
    for (const fraction of DoorFractions) {
      const dx = bodyStart + length * fraction;
      body.box(
        [dx, (FloorY + WindowTop) / 2 + DoorPortalLift, side * (HalfWidth + DoorPortalOffsetZ)],
        [DoorPortalWidth, WindowTop - FloorY + DoorPortalExtraHeight, DoorPortalThickness],
        Colors.doorPortal,
      );
      body.box(
        [dx, FloorY - StepDrop, side * (HalfWidth + StepOffsetZ)],
        [DoorPortalWidth, StepHeight, StepDepth],
        Colors.doorStep,
      );
      body.box(
        [dx + DoorButtonOffsetX, DoorButtonY, side * (HalfWidth + DoorButtonOffsetZ)],
        [DoorButtonSize, DoorButtonSize, SkinThickness],
        Colors.doorButton,
      );
    }

  body.box(
    [center, RoofTop + FairingLift, 0],
    [length * FairingLengthFraction, FairingHeight, FairingWidth],
    Colors.roofFairing,
  );
  dieselRoof.box(
    [center + length * CoolerOffsetFraction, RoofTop + CoolerLift, 0],
    [CoolerLength, CoolerHeight, CoolerWidth],
    Colors.dieselCooler,
  );
  dieselRoof.box(
    [center - length * CoolerOffsetFraction, RoofTop + ExhaustLift, ExhaustZ],
    [ExhaustSize, ExhaustHeight, ExhaustSize],
    Colors.exhaust,
  );

  if (car < CarCount - 1)
    body.box(
      [x1 + CarGap / 2, GangwayY, 0],
      [CarGap + GangwayOverlap, GangwayHeight, GangwayWidth],
      Colors.gangway,
    );

  // Bogies: an end bogie under each cab, Jacobs bogies shared at the articulations (drawn with
  // the car ahead of them).
  const bogies: number[] = [];
  if (car === 0) bogies.push(EndBogieInset);
  if (car === CarCount - 1) bogies.push(lengthMeters - EndBogieInset);
  if (car > 0) bogies.push(car * carLength);
  for (const bx of bogies) {
    body.box(
      [bx, BogieFrameY, 0],
      [BogieFrameLength, BogieFrameHeight, BogieFrameWidth],
      Colors.bogieFrame,
    );
    for (const axle of [-AxleOffset, AxleOffset])
      for (const side of sides)
        body.cylinderZ(
          [bx + axle, WheelRadius, side * WheelZ],
          WheelRadius,
          WheelHalfWidth,
          Colors.wheel,
        );
    for (const side of sides)
      body.box(
        [bx, SideFrameY, side * SideFrameZ],
        [SideFrameLength, SideFrameHeight, SideFrameThickness],
        Colors.bogieSideFrame,
      );
  }

  // Cab noses: the leading end shows white headlights, the trailing end red tail lights.
  const parts: CarParts = { body, dieselRoof, doorLeaves, windows };
  if (car === 0) buildNose(body, 0, -1, false, true);
  if (car === CarCount - 1) {
    parts.frontNose = new GeometryBuilder();
    buildNose(parts.frontNose, lengthMeters, 1, true, true);
    parts.frontNoseFromCab = new GeometryBuilder();
    buildNose(parts.frontNoseFromCab, lengthMeters, 1, true, false);
  }
  return parts;
}
