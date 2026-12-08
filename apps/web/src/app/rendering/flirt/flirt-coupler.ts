import { GeometryBuilder, Rgb, Vec3 } from '../geometry-builder';

// Scharfenberg type 10 coupler (from photos of the Elron FLIRT), metres from where its draw bar
// leaves the pocket in the nose.
export const C = {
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

export const CouplerColors = {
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
export function buildCoupler(g: GeometryBuilder, base: number, d: number): void {
  const at = (s: number) => base + d * s;
  const y = C.y;
  g.box(
    [at(C.mountLength / 2 - 0.08), y, 0],
    [C.mountLength, C.mountSize[0], C.mountSize[1]],
    CouplerColors.mount,
  );
  g.cylinderX(
    [at((C.mountLength - 0.08 + C.barTo) / 2), y, 0],
    C.barRadius,
    (C.barTo - C.mountLength + 0.08) / 2,
    CouplerColors.bar,
  );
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
  g.beam(
    [at(C.supportX), C.supportBottom, 0],
    [at(C.supportX), y - C.barRadius, 0],
    C.supportRadius * 2,
    CouplerColors.mount,
  );

  // The head and its face plate.
  const headMid = at(C.headFrom + C.headLength / 2);
  g.box([headMid, y, 0], [C.headLength, C.headHeight, C.headWidth], CouplerColors.head);
  const faceMid = at(C.headFrom + C.headLength + C.faceThickness / 2);
  g.box([faceMid, y, 0], [C.faceThickness, C.faceHeight, C.faceWidth], CouplerColors.face);
  const front = at(C.headFrom + C.headLength + C.faceThickness);
  const lift = (k: number) => front + d * 0.002 * k;
  g.coneX(
    front,
    at(C.headFrom + C.headLength + C.faceThickness + C.coneLength),
    y + C.coneY,
    C.coneZ,
    C.coneRadius,
    CouplerColors.cone,
  );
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
  g.box(
    [at(C.boxFrom + C.boxLength + C.coverThickness / 2), boxY, 0],
    [C.coverThickness, C.boxHeight + 0.02, C.boxWidth + 0.02],
    CouplerColors.cover,
  );
  g.box(
    [at(C.boxFrom + C.boxLength * 0.6), boxY + C.boxHeight / 2 + 0.01, 0],
    [C.boxLength * 0.8, 0.02, C.boxWidth + 0.02],
    CouplerColors.cover,
  );
  g.beam(
    [at(C.boxFrom + 0.05), boxY - C.boxHeight / 2, 0],
    [at(C.boxFrom + 0.05), y + C.headHeight / 2, 0],
    0.04,
    CouplerColors.box,
  );

  // Uncoupling lever along the side of the head.
  g.beam(
    [at(C.headFrom + 0.04), y + 0.05, C.leverZ],
    [at(C.headFrom + C.headLength - 0.02), y - 0.09, C.leverZ],
    0.025,
    CouplerColors.lever,
  );

  // The brake hose: out from under the head, sagging, with its coupling at the end.
  const hose: Vec3[] = [];
  for (let i = 0; i <= 6; ++i) {
    const t = i / 6;
    hose.push([
      at(C.headFrom + C.headLength * 0.8 + 0.22 * t),
      y - C.headHeight / 2 - 0.02 - 0.26 * Math.sin((t * Math.PI) / 2),
      -0.11 + 0.05 * t,
    ]);
  }
  for (let i = 0; i + 1 < hose.length; ++i) g.beam(hose[i], hose[i + 1], 0.04, CouplerColors.hose);
  const end = hose[hose.length - 1];
  g.box([end[0], end[1] - 0.03, end[2]], [0.06, 0.08, 0.06], CouplerColors.hoseCoupling);
}
