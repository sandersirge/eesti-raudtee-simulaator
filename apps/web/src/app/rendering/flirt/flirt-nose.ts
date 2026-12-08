import { GeometryBuilder, Rgb, Vec3 } from '../geometry-builder';
import { buildCoupler } from './flirt-coupler';
import { Colors, NoseColors, NoseLength, RoofTop } from './flirt-dimensions';

// --- The cab nose (render::nose) -------------------------------------------------------------

export const N = {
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

export const HalfPi = Math.PI / 2;
export const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);
export const signedPow = (value: number, power: number) =>
  Math.sign(value) * Math.pow(Math.abs(value), power);

export interface Section {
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
export function buildNose(
  g: GeometryBuilder,
  tipX: number,
  direction: number,
  leading: boolean,
  drawWindscreen: boolean,
): void {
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
    const edgeY =
      N.maskEdgeYBack +
      (N.maskEdgeYTip - N.maskEdgeYBack) * clamp01((s - N.maskEdgeFrom) / (1 - N.maskEdgeFrom));
    const u = Math.min(
      Math.max((edgeY - (top + bottom) / 2) / ((top - bottom) / 2), -0.9),
      N.maskEdgeHighest,
    );
    const edgeTheta = Math.asin(signedPow(u, exponent / 2));
    const glassTheta = Math.max(
      edgeTheta + N.minPillarRadians,
      Math.acos(Math.pow(N.glassWidthFraction, exponent / 2)),
    );
    return {
      x: baseX + d * s * N.length,
      halfWidth,
      bottom,
      top,
      exponent,
      edgeTheta,
      glassTheta: Math.min(glassTheta, HalfPi - 0.05),
    };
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
    const thetas = [
      -HalfPi,
      sec.edgeTheta,
      sec.glassTheta,
      Math.PI - sec.glassTheta,
      Math.PI - sec.edgeTheta,
      Math.PI + HalfPi,
    ];
    let i = 0;
    while (i + 2 < ks.length && k > ks[i + 1]) ++i;
    return thetas[i] + ((thetas[i + 1] - thetas[i]) * (k - ks[i])) / (ks[i + 1] - ks[i]);
  };
  const ringPointAt = (sec: Section, k: number): Vec3 => {
    const theta = ringTheta(sec, k);
    const centerY = (sec.top + sec.bottom) / 2;
    const halfHeight = (sec.top - sec.bottom) / 2;
    return [
      sec.x,
      centerY + halfHeight * signedPow(Math.sin(theta), 2 / sec.exponent),
      sec.halfWidth * signedPow(Math.cos(theta), 2 / sec.exponent),
    ];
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
        if (sMid >= N.glassFrom && sMid < N.glassTo && fromEdge >= N.pillarRingPoints)
          base = NoseColors.windscreen;
        if (sMid >= N.displayFrom && sMid < N.displayTo && fromTop < N.displayHalfRingPoints) {
          base = NoseColors.displayGlass;
          if (
            leading &&
            sMid >= N.displayTextFrom &&
            sMid < N.displayTextTo &&
            fromTop < N.displayTextHalfRingPoints
          ) {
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
    {
      bottom: N.windowBandBottom,
      top: N.windowBandTop,
      color: NoseColors.windowBand,
      sFrom: 0,
      sTo: N.windowBandTo,
    },
    {
      bottom: N.sideWindowBottom,
      top: N.sideWindowTop,
      color: NoseColors.cabSideWindow,
      sFrom: N.sideWindowFrom,
      sTo: N.sideWindowTo,
    },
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
      Math.pow(
        Math.pow(Math.abs(z) / tip.halfWidth, tip.exponent) +
          Math.pow(Math.abs(y - capCenterY) / capHalfHeight, tip.exponent),
        1 / tip.exponent,
      ),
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
      g.quad(
        outer[k],
        outer[k + 1],
        inner[k + 1],
        inner[k],
        drawWindscreen ? (tipColors[k] ?? body) : NoseColors.cabTrim,
      );
    outer = inner;
  }

  // A patch of colour on the dome between two heights, halfWidth(y) wide, lifted by offset.
  const frontPatch = (
    bottom: number,
    top: number,
    halfWidth: (y: number) => number,
    color: Rgb,
    offset: number,
  ) => {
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
    frontPatch(
      N.maskBottom,
      N.maskTop,
      (y) => Math.min(fullWidth(y), N.maskBottomHalfWidth + (y - N.maskBottom) * N.maskWidening),
      NoseColors.mask,
      N.frontStripOffset,
    );
    frontPatch(
      N.redPanelBottom,
      N.redPanelTop,
      (y) => Math.min(fullWidth(y), N.redPanelHalfWidth),
      NoseColors.frontRed,
      N.frontStripOffset,
    );
    frontPatch(N.stripeBottom, N.stripeTop, fullWidth, NoseColors.white, N.frontStripOffset);
    frontPatch(
      tip.bottom,
      N.couplerPocketTop,
      () => N.couplerPocketHalfWidth,
      NoseColors.couplerPocket,
      N.frontStripOffset,
    );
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
        rim.push(
          v(
            N.clusterY + end * Math.sin(a) * N.clusterHalfHeight,
            centerZ + end * (straight + Math.cos(a) * N.clusterHalfHeight),
          ),
        );
      }
    rim.push(rim[0]);
    g.fan(v(N.clusterY, centerZ), rim, NoseColors.lightCluster);
    const lampX = (z: number) => domeX(N.clusterY, z) + d * (N.clusterFaceOffset + N.lampLift);
    g.discX(
      lampX(side * N.whiteLampZ),
      N.clusterY,
      side * N.whiteLampZ,
      N.whiteLampRadius,
      leading ? NoseColors.headlightMain : NoseColors.lampOff,
      leading,
    );
    g.discX(
      lampX(side * N.redLampZ),
      N.clusterY,
      side * N.redLampZ,
      N.redLampRadius,
      leading ? NoseColors.tailLightOff : NoseColors.tailLightMain,
      !leading,
    );
  }

  // Round lamps above the windscreen in small dark housings standing out of the sloping skin:
  // a white marker at each end of the display and the high beam above it in the middle.
  const uprightLamp = (s: number, k: number, radius: number, color: Rgb, glows: boolean) => {
    const p = ringPointAt(sectionAt(s), k);
    let lowS = s;
    for (let step = 0.1; step > 0.0005; step *= 0.5)
      if (
        ringPointAt(sectionAt(Math.min(1, lowS + step)), k)[1] >
        p[1] - radius * N.skinLampRimScale
      )
        lowS = Math.min(1, lowS + step);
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
      uprightLamp(
        displayMid,
        topK + side * N.markerFromTop,
        N.markerRadius,
        leading ? NoseColors.headlightSecond : NoseColors.lampOff,
        leading,
      );
    uprightLamp(
      N.highBeamAt,
      topK,
      N.highBeamRadius,
      leading ? NoseColors.headlightMain : NoseColors.lampOff,
      leading,
    );
  }

  // Black spoiler under the front, buffers with louvres either side of the coupler.
  g.box(
    [tipX - d * N.spoilerBack, N.spoilerY, 0],
    [N.spoilerLength, N.spoilerHeight, 2 * tip.halfWidth * N.spoilerWidthFraction],
    NoseColors.skirt,
  );
  for (const side of [-1, 1]) {
    const bufferBase = domeX(N.bufferY, side * N.bufferZ);
    g.box(
      [bufferBase + d * N.bufferX, N.bufferY, side * N.bufferZ],
      [N.bufferLength, N.bufferHeight, N.bufferWidth],
      NoseColors.antiClimber,
    );
    for (let slat = 0; slat < N.bufferSlats; ++slat) {
      const y =
        N.bufferY - N.bufferHeight * 0.35 + (N.bufferHeight * 0.7 * slat) / (N.bufferSlats - 1);
      g.box(
        [bufferBase + d * (N.bufferX + N.bufferLength / 2), y, side * N.bufferZ],
        [N.slatDepth, N.slatHeight, N.bufferWidth * 0.8],
        NoseColors.bufferSlat,
      );
    }
  }
  buildCoupler(g, domeX(N.couplerY, 0), d);
}
