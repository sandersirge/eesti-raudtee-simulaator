import * as THREE from 'three';
import { CabAspect } from '@raudtee/simulation';
import { CabDisplays } from './cab-displays';
import { GeometryBuilder, Rgb, Vec3 } from './geometry-builder';
import { CabView } from './scene-view';

// The FLIRT driver's desk (C++ constants/Cab.hpp), in metres. Distances "behind front" are
// measured back from the train's front tip. Items on the desk and the instrument panel lie on
// tilted planes: u runs across the cab (z, the driver's left negative), v up or away along the
// plane, and the lift is the height off the plane towards the driver.
interface PlaneRect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

const MaxNotch = 4;
const DiscSegments = 20;
const DeskHalfWidth = 1.02;
const DeskNearBehindFront = 1.75;
const PanelStartBehindFront = 1.0;
const PanelTopBehindFront = 0.78;
const DeskNearY = 1.72;
const DeskFarY = 1.88;
const DeskRise = 0.16;
const PanelTopY = 2.2;
const PanelRise = 0.32;
const DeskFrontOffset = 0.02;
const DeskFrontY = 1.36;
const DeskFrontThickness = 0.04;
const DeskFrontHeight = 0.72;
const EdgePadDepth = 0.07;
const PanelHoodOffset = 0.05;
const PanelHoodY = 2.21;
const PanelHoodDepth = 0.14;
const PanelHoodHeight = 0.04;
const BezelLift = 0.004;
const StripLift = 0.006;
const FaceLift = 0.008;
const KeyLift = 0.01;
const FloorBehindFront = 2.2;
const FloorY = 0.98;
const FloorLength = 1.6;
const FloorThickness = 0.06;
const FloorWidth = 2.5;
const ConsoleBehindFront = 1.95;
const ConsoleZ = 1.16;
const ConsoleLength = 1.1;
const ConsoleTopY = 1.78;
const ConsoleTopThickness = 0.06;
const ConsoleTopWidth = 0.3;
const ConsoleBodyY = 1.38;
const ConsoleBodyHeight = 0.76;
const ConsoleBodyWidth = 0.28;
const HandsetY = 1.84;
const HandsetZ = -1.12;
const HandsetLength = 0.24;
const HandsetHeight = 0.07;
const HandsetWidth = 0.12;
const CeilingBehindFront = 2.35;
const CeilingY = 3.42;
const CeilingLength = 1.0;
const CeilingThickness = 0.04;
const CeilingWidth = 2.6;
const LeftScreenBezel: PlaneRect = { u0: -0.98, u1: -0.62, v0: 0.05, v1: 0.38 };
const LeftScreen: PlaneRect = { u0: -0.95, u1: -0.65, v0: 0.08, v1: 0.35 };
const CentreScreenBezel: PlaneRect = { u0: -0.2, u1: 0.2, v0: 0.04, v1: 0.39 };
const CentreScreen: PlaneRect = { u0: -0.17, u1: 0.17, v0: 0.07, v1: 0.36 };
const RightScreenBezel: PlaneRect = { u0: 0.24, u1: 0.6, v0: 0.05, v1: 0.38 };
const RightScreen: PlaneRect = { u0: 0.27, u1: 0.57, v0: 0.08, v1: 0.35 };
// Two round gauges: main reservoir (top) and brake cylinder (bottom); the needles sweep 270
// degrees from 135 degrees left of straight up.
const GaugeU = -0.53;
const MainReservoirGaugeV = 0.29;
const BrakeCylinderGaugeV = 0.12;
const GaugeStartDegrees = -135;
const GaugeSweepDegrees = 270;
const MainReservoirBar = 8.8;
const MainReservoirRippleBar = 0.2; // slow compressor cycling
const MainReservoirRippleRate = 0.3;
const MainReservoirMaxBar = 10;
const BrakeCylinderFullBar = 3.8;
const BrakeCylinderMaxBar = 5;
const GaugeRimRadius = 0.065;
const GaugeRimLift = 0.006;
const GaugeFaceRadius = 0.055;
const GaugeFaceLift = 0.009;
const GaugeTicks = 10;
const GaugeTickStepDegrees = 27;
const GaugeTickRadius = 0.046;
const GaugeTickHalfSize = 0.002;
const GaugeTickLift = 0.011;
const NeedleLength = 0.045;
const NeedleHalfWidth = 0.004;
const NeedleLift = 0.013;
const GaugeHubRadius = 0.007;
const GaugeHubLift = 0.014;
// The cab signal (ALSN vedurifoor, juhend 13.1): a white strip with one window per aspect.
const AlsStrip: PlaneRect = { u0: -0.43, u1: -0.34, v0: 0.06, v1: 0.36 };
const AlsWindowLeft = -0.42;
const AlsWindowRight = -0.35;
const AlsFirstWindowTop = 0.345;
const AlsWindowHeight = 0.046;
const AlsWindowPitch = 0.056;
const AlsFrameMargin = 0.005;
const AlsWindowLift = 0.01;
// Indicator buttons in a 2x2 grid: three red (emergency brake) and one yellow (overspeed).
const IndicatorCount = 4;
const YellowIndicator = 3;
const FirstIndicator: PlaneRect = { u0: -0.3, u1: -0.265, v0: 0.24, v1: 0.275 };
const IndicatorPitchU = 0.05;
const IndicatorPitchV = 0.06;
const PanelKeysPerRow = 3;
const PanelKeysU = 0.66;
const PanelKeysV = 0.2;
const PanelKeyPitchU = 0.075;
const PanelKeyPitchV = 0.08;
const PanelKeyWidth = 0.05;
const PanelKeyHeight = 0.045;
const DeskKeysPerRow = 4;
const DeskKeysU = -0.86;
const DeskKeysV = 0.18;
const DeskKeyPitchU = 0.055;
const DeskKeyPitchV = 0.06;
const DeskKeySize = 0.042;
// Levers on the desk: the right one is the combined traction/brake controller, pushed forward
// for traction and pulled back for braking; the left one stays put.
const ControllerU = 0.42;
const ControllerV = 0.35;
const SecondLeverU = -0.42;
const SecondLeverV = 0.32;
const LeverPlateHalfWidth = 0.05;
const LeverPlateHalfLength = 0.12;
const LeverSlotHalfWidth = 0.012;
const LeverSlotHalfLength = 0.1;
const LeverTravel = 0.09;
const LeverShaftCenterHeight = 0.07;
const LeverShaftSize = 0.025;
const LeverShaftHeight = 0.14;
const LeverKnobHeight = 0.16;
const LeverKnobRadius = 0.035;
const MushroomU = 0.78;
const MushroomV = 0.5;
const MushroomBaseHeight = 0.015;
const MushroomBaseSize = 0.05;
const MushroomBaseThickness = 0.03;
const MushroomCapHeight = 0.04;
const MushroomCapRadius = 0.03;

// The cab palette (C++ palette::cab).
const Colors = {
  slate: [46, 50, 56],
  slateDark: [30, 33, 37],
  screenBezel: [20, 22, 24],
  floor: [70, 72, 74],
  deskEdgePad: [26, 28, 31],
  ceiling: [205, 206, 204],
  radioHandset: [16, 16, 16],
  gaugeRim: [150, 152, 154],
  gaugeFace: [236, 236, 232],
  gaugeTick: [40, 40, 40],
  gaugeNeedle: [200, 30, 24],
  gaugeHub: [30, 30, 30],
  alsStrip: [214, 216, 218],
  alsWindowFrame: [70, 72, 74],
  alsGreenOn: [60, 220, 110],
  alsGreenOff: [40, 70, 50],
  alsYellowOn: [250, 196, 40],
  alsYellowOff: [84, 74, 36],
  alsRedOn: [240, 56, 44],
  alsRedOff: [84, 40, 36],
  alsWhiteOn: [240, 240, 232],
  alsWhiteOff: [78, 80, 82],
  indicatorRedOn: [255, 60, 50],
  indicatorRedOff: [100, 30, 28],
  indicatorYellowOn: [255, 220, 60],
  indicatorYellowOff: [110, 90, 30],
  keyOrange: [240, 140, 30],
  keyGreen: [60, 190, 80],
  keyRed: [220, 50, 40],
  keyBlue: [50, 110, 220],
  keyYellow: [240, 200, 40],
  keyWhite: [235, 235, 230],
  leverSlotPlate: [150, 154, 158],
  leverSlot: [20, 20, 20],
  leverShaft: [170, 172, 176],
  leverKnob: [18, 18, 18],
  emergencyButtonBase: [240, 200, 40],
  emergencyButtonCap: [210, 30, 30],
} satisfies Record<string, Rgb>;

/** A tilted plane of the desk: a point, the across (u) and up (v) directions and its normal. */
class Plane {
  readonly u: Vec3 = [0, 0, 1];
  readonly v: Vec3;
  readonly n: Vec3;

  constructor(
    readonly origin: Vec3,
    farEdge: Vec3,
  ) {
    const d = [farEdge[0] - origin[0], farEdge[1] - origin[1], farEdge[2] - origin[2]];
    const length = Math.hypot(d[0], d[1], d[2]);
    this.v = [d[0] / length, d[1] / length, d[2] / length];
    this.n = [-this.v[1], this.v[0], 0]; // faces the driver
  }

  at(u: number, v: number, h = 0): Vec3 {
    return [
      this.origin[0] + this.u[0] * u + this.v[0] * v + this.n[0] * h,
      this.origin[1] + this.u[1] * u + this.v[1] * v + this.n[1] * h,
      this.origin[2] + this.u[2] * u + this.v[2] * v + this.n[2] * h,
    ];
  }

  rect(g: GeometryBuilder, u0: number, u1: number, v0: number, v1: number, h: number, rgb: Rgb, glows = false): void {
    g.quad(this.at(u0, v0, h), this.at(u1, v0, h), this.at(u1, v1, h), this.at(u0, v1, h), rgb, glows);
  }

  planeRect(g: GeometryBuilder, r: PlaneRect, h: number, rgb: Rgb): void {
    this.rect(g, r.u0, r.u1, r.v0, r.v1, h, rgb);
  }

  disc(g: GeometryBuilder, uc: number, vc: number, radius: number, h: number, rgb: Rgb): void {
    const rim: Vec3[] = [];
    for (let i = 0; i <= DiscSegments; ++i) {
      const a = (Math.PI * 2 * i) / DiscSegments;
      rim.push(this.at(uc + Math.cos(a) * radius, vc + Math.sin(a) * radius, h));
    }
    g.fan(this.at(uc, vc, h), rim, rgb);
  }
}

/** The ALS windows from top to bottom (the same order as the on-screen column). */
const AlsWindows: { aspect: CabAspect; on: Rgb; off: Rgb }[] = [
  { aspect: CabAspect.Green, on: Colors.alsGreenOn, off: Colors.alsGreenOff },
  { aspect: CabAspect.Yellow, on: Colors.alsYellowOn, off: Colors.alsYellowOff },
  { aspect: CabAspect.YellowRed, on: Colors.alsYellowOn, off: Colors.alsYellowOff },
  { aspect: CabAspect.Red, on: Colors.alsRedOn, off: Colors.alsRedOff },
  { aspect: CabAspect.White, on: Colors.alsWhiteOn, off: Colors.alsWhiteOff },
];

const gaugeAngle = (value: number, maximum: number) =>
  ((GaugeStartDegrees + GaugeSweepDegrees * Math.min(Math.max(value / maximum, 0), 1)) * Math.PI) / 180;

/**
 * The FLIRT driver's desk, seen only from the cab (after the C++ drawCabInterior): a dark slate
 * desk wrapping round the driver, a raised instrument panel under the windscreen with three live
 * screens, two pressure gauges, the cab signal and indicator buttons, key clusters, the
 * traction/brake controller and the side consoles. Built in the train frame with the front tip
 * at frontX; the needles turn, the other moving parts are
 * rebuilt when what they show changes.
 */
export class CabInterior {
  readonly group = new THREE.Group();
  private readonly displays = new CabDisplays();
  private readonly desk: Plane;
  private readonly panel: Plane;
  private readonly dynamic = new THREE.Group();
  private readonly reservoirNeedle: THREE.Group;
  private readonly cylinderNeedle: THREE.Group;
  /** Turning about this, a needle goes clockwise for the driver: into the panel. */
  private readonly needleAxis: THREE.Vector3;
  private dynamicKey = '';
  private readonly disposables: { dispose(): void }[] = [];

  constructor(
    frontX: number,
    private readonly lit: THREE.Material,
    private readonly glow: THREE.Material,
  ) {
    const nearX = frontX - DeskNearBehindFront;
    const farX = frontX - PanelStartBehindFront;
    const panelTopX = frontX - PanelTopBehindFront;
    this.desk = new Plane([nearX, DeskNearY, 0], [farX, DeskFarY, 0]);
    this.panel = new Plane([farX, DeskFarY, 0], [panelTopX, PanelTopY, 0]);
    this.needleAxis = new THREE.Vector3(...this.panel.n).negate();
    this.reservoirNeedle = this.needle(MainReservoirGaugeV);
    this.cylinderNeedle = this.needle(BrakeCylinderGaugeV);
    const g = new GeometryBuilder();
    const desk = this.desk;
    const panel = this.panel;

    // Cab floor, desk front and the wrap-around desktop.
    g.box([frontX - FloorBehindFront, FloorY, 0], [FloorLength, FloorThickness, FloorWidth], Colors.floor);
    g.box([nearX + DeskFrontOffset, DeskFrontY, 0], [DeskFrontThickness, DeskFrontHeight, DeskHalfWidth * 2], Colors.slateDark);
    const deskDepth = Math.hypot(farX - nearX, DeskRise);
    desk.rect(g, -DeskHalfWidth, DeskHalfWidth, 0, deskDepth, 0, Colors.slate);
    desk.rect(g, -DeskHalfWidth, DeskHalfWidth, 0, EdgePadDepth, BezelLift, Colors.deskEdgePad);
    // Side consoles reaching back along the cab walls.
    for (const side of [-1, 1]) {
      g.box([frontX - ConsoleBehindFront, ConsoleTopY, side * ConsoleZ], [ConsoleLength, ConsoleTopThickness, ConsoleTopWidth], Colors.slate);
      g.box([frontX - ConsoleBehindFront, ConsoleBodyY, side * ConsoleZ], [ConsoleLength, ConsoleBodyHeight, ConsoleBodyWidth], Colors.slateDark);
    }
    // The raised instrument panel under the windscreen.
    const panelHeight = Math.hypot(panelTopX - farX, PanelRise);
    panel.rect(g, -DeskHalfWidth, DeskHalfWidth, 0, panelHeight, 0, Colors.slateDark);
    g.box([panelTopX + PanelHoodOffset, PanelHoodY, 0], [PanelHoodDepth, PanelHoodHeight, DeskHalfWidth * 2], Colors.slate);

    // Screen bezels, gauge dials, the ALS strip and window frames.
    for (const bezel of [LeftScreenBezel, CentreScreenBezel, RightScreenBezel]) panel.planeRect(g, bezel, BezelLift, Colors.screenBezel);
    for (const v of [MainReservoirGaugeV, BrakeCylinderGaugeV]) {
      panel.disc(g, GaugeU, v, GaugeRimRadius, GaugeRimLift, Colors.gaugeRim);
      panel.disc(g, GaugeU, v, GaugeFaceRadius, GaugeFaceLift, Colors.gaugeFace);
      for (let tick = 0; tick <= GaugeTicks; ++tick) {
        const a = ((GaugeStartDegrees + GaugeTickStepDegrees * tick) * Math.PI) / 180;
        const uc = GaugeU + Math.sin(a) * GaugeTickRadius;
        const vc = v + Math.cos(a) * GaugeTickRadius;
        panel.rect(g, uc - GaugeTickHalfSize, uc + GaugeTickHalfSize, vc - GaugeTickHalfSize, vc + GaugeTickHalfSize, GaugeTickLift, Colors.gaugeTick);
      }
      panel.disc(g, GaugeU, v, GaugeHubRadius, GaugeHubLift, Colors.gaugeHub);
    }
    panel.planeRect(g, AlsStrip, StripLift, Colors.alsStrip);
    AlsWindows.forEach((_, i) => {
      const top = AlsFirstWindowTop - i * AlsWindowPitch;
      const bottom = top - AlsWindowHeight;
      panel.rect(g, AlsWindowLeft - AlsFrameMargin, AlsWindowRight + AlsFrameMargin, bottom - AlsFrameMargin, top + AlsFrameMargin, FaceLift, Colors.alsWindowFrame);
    });

    // The button cluster right of the screens.
    const panelKeys = [Colors.keyOrange, Colors.keyGreen, Colors.keyRed, Colors.keyBlue, Colors.keyOrange, Colors.keyRed];
    panelKeys.forEach((rgb, i) => {
      const u = PanelKeysU + (i % PanelKeysPerRow) * PanelKeyPitchU;
      const v = PanelKeysV + Math.floor(i / PanelKeysPerRow) * PanelKeyPitchV;
      panel.rect(g, u, u + PanelKeyWidth, v, v + PanelKeyHeight, KeyLift, rgb);
    });

    // The desktop: the lever plates, the fixed left lever, the emergency-stop mushroom and keys.
    for (const [u, v] of [
      [ControllerU, ControllerV],
      [SecondLeverU, SecondLeverV],
    ]) {
      desk.rect(g, u - LeverPlateHalfWidth, u + LeverPlateHalfWidth, v - LeverPlateHalfLength, v + LeverPlateHalfLength, BezelLift, Colors.leverSlotPlate);
      desk.rect(g, u - LeverSlotHalfWidth, u + LeverSlotHalfWidth, v - LeverSlotHalfLength, v + LeverSlotHalfLength, StripLift, Colors.leverSlot);
    }
    this.leverHandle(g, SecondLeverU, SecondLeverV, 0);
    const mushroom = desk.at(MushroomU, MushroomV);
    g.box([mushroom[0], mushroom[1] + MushroomBaseHeight, mushroom[2]], [MushroomBaseSize, MushroomBaseThickness, MushroomBaseSize], Colors.emergencyButtonBase);
    g.sphere([mushroom[0], mushroom[1] + MushroomCapHeight, mushroom[2]], MushroomCapRadius, Colors.emergencyButtonCap);
    const deskKeys = [Colors.keyYellow, Colors.keyRed, Colors.keyBlue, Colors.keyWhite, Colors.keyOrange, Colors.keyGreen, Colors.keyRed, Colors.keyYellow];
    deskKeys.forEach((rgb, i) => {
      const u = DeskKeysU + (i % DeskKeysPerRow) * DeskKeyPitchU;
      const v = DeskKeysV + Math.floor(i / DeskKeysPerRow) * DeskKeyPitchV;
      desk.rect(g, u, u + DeskKeySize, v, v + DeskKeySize, FaceLift, rgb);
    });
    g.box([frontX - ConsoleBehindFront, HandsetY, HandsetZ], [HandsetLength, HandsetHeight, HandsetWidth], Colors.radioHandset);
    g.box([frontX - CeilingBehindFront, CeilingY, 0], [CeilingLength, CeilingThickness, CeilingWidth], Colors.ceiling);
    this.keep(g.build(lit, glow));

    // The live screens.
    this.screen(LeftScreen, this.displays.left);
    this.screen(CentreScreen, this.displays.centre);
    this.screen(RightScreen, this.displays.right);
    this.group.add(this.dynamic, this.reservoirNeedle, this.cylinderNeedle);
  }

  update(run: CabView): void {
    if (!this.group.visible) return;
    this.displays.update(run);
    const protection = run.protectionStatus;
    const controls = run.driverControls;
    // What actually acts on the train: the protection's emergency brake overrides the driver.
    const notch = (n: number) => Math.min(Math.max(Math.trunc(n), 0), MaxNotch);
    const appliedBrake = protection.emergencyBrake ? MaxNotch : notch(controls.brakeNotch);
    const mainReservoirBar = MainReservoirBar + MainReservoirRippleBar * Math.sin(run.simulationTimeSeconds * MainReservoirRippleRate);
    const brakeCylinderBar = (BrakeCylinderFullBar * appliedBrake) / MaxNotch;
    const controllerTravel = (notch(controls.tractionNotch) - notch(controls.brakeNotch)) / MaxNotch;
    const reservoirAngle = gaugeAngle(mainReservoirBar, MainReservoirMaxBar);
    const cylinderAngle = gaugeAngle(brakeCylinderBar, BrakeCylinderMaxBar);
    this.turnNeedle(this.reservoirNeedle, reservoirAngle);
    this.turnNeedle(this.cylinderNeedle, cylinderAngle);
    const key = [
      controllerTravel,
      protection.cabAspect,
      protection.emergencyBrake,
      protection.overspeedWarning,
    ].join();
    if (key === this.dynamicKey) return;
    this.dynamicKey = key;

    const g = new GeometryBuilder();
    // The cab signal: the window of the current aspect lights up, the others stay dimly tinted.
    AlsWindows.forEach((window, i) => {
      const top = AlsFirstWindowTop - i * AlsWindowPitch;
      const bottom = top - AlsWindowHeight;
      const lit = window.aspect === protection.cabAspect;
      if (window.aspect === CabAspect.YellowRed) {
        // "Kollane koos punasega": the upper half yellow, the lower half red.
        const middle = (top + bottom) / 2;
        this.panel.rect(g, AlsWindowLeft, AlsWindowRight, middle, top, AlsWindowLift, lit ? window.on : window.off, lit);
        this.panel.rect(g, AlsWindowLeft, AlsWindowRight, bottom, middle, AlsWindowLift, lit ? Colors.alsRedOn : Colors.alsRedOff, lit);
      } else this.panel.rect(g, AlsWindowLeft, AlsWindowRight, bottom, top, AlsWindowLift, lit ? window.on : window.off, lit);
    });
    // Indicator buttons: the red ones light up on emergency braking, the yellow one on overspeed.
    for (let i = 0; i < IndicatorCount; ++i) {
      const yellow = i === YellowIndicator;
      const lit = yellow ? protection.overspeedWarning : protection.emergencyBrake;
      const on = yellow ? Colors.indicatorYellowOn : Colors.indicatorRedOn;
      const off = yellow ? Colors.indicatorYellowOff : Colors.indicatorRedOff;
      const du = (i % 2) * IndicatorPitchU;
      const dv = Math.floor(i / 2) * IndicatorPitchV;
      this.panel.rect(g, FirstIndicator.u0 + du, FirstIndicator.u1 + du, FirstIndicator.v0 + dv, FirstIndicator.v1 + dv, FaceLift, lit ? on : off, lit);
    }
    this.leverHandle(g, ControllerU, ControllerV, controllerTravel);

    for (const child of [...this.dynamic.children]) {
      child.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
      this.dynamic.remove(child);
    }
    this.dynamic.add(g.build(this.lit, this.glow));
  }

  dispose(): void {
    this.displays.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.dynamic.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  }

  private keep(object: THREE.Object3D): void {
    object.traverse((o) => o instanceof THREE.Mesh && this.disposables.push(o.geometry));
    this.group.add(object);
  }

  /** A gauge needle pointing straight up in the panel plane, its origin on the gauge's hub. */
  private needle(vc: number): THREE.Group {
    const g = new GeometryBuilder();
    const p = this.panel;
    g.triangle(
      p.at(GaugeU - NeedleHalfWidth, vc, NeedleLift),
      p.at(GaugeU + NeedleHalfWidth, vc, NeedleLift),
      p.at(GaugeU, vc + NeedleLength, NeedleLift),
      Colors.gaugeNeedle,
    );
    const hub = new THREE.Vector3(...p.at(GaugeU, vc, NeedleLift));
    const needle = g.build(this.lit, this.glow);
    needle.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.translate(-hub.x, -hub.y, -hub.z);
      this.disposables.push(o.geometry);
    });
    needle.position.copy(hub);
    return needle;
  }

  /** Turns a needle to `angle` from straight up, clockwise as the driver sees it. */
  private turnNeedle(needle: THREE.Group, angle: number): void {
    needle.quaternion.setFromAxisAngle(this.needleAxis, angle);
  }

  /** A lever shaft and knob, `travel` (-1..1) along its slot. */
  private leverHandle(g: GeometryBuilder, u: number, v: number, travel: number): void {
    const base = this.desk.at(u, v + travel * LeverTravel);
    g.box([base[0], base[1] + LeverShaftCenterHeight, base[2]], [LeverShaftSize, LeverShaftHeight, LeverShaftSize], Colors.leverShaft);
    g.sphere([base[0], base[1] + LeverKnobHeight, base[2]], LeverKnobRadius, Colors.leverKnob);
  }

  /** A screen face with a live texture (u left to right, v bottom to top). */
  private screen(r: PlaneRect, texture: THREE.Texture): void {
    const p = this.panel;
    const corners = [p.at(r.u0, r.v0, FaceLift), p.at(r.u1, r.v0, FaceLift), p.at(r.u1, r.v1, FaceLift), p.at(r.u0, r.v1, FaceLift)];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, toneMapped: false });
    this.disposables.push(geometry, material);
    this.group.add(new THREE.Mesh(geometry, material));
  }
}
