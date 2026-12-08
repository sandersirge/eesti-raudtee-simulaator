import * as THREE from 'three';
import { Track } from '@raudtee/simulation';
import { beam, box, lambert, lineside, MeshBatch } from './geometry';
import { Palette } from './palette';
import { DangerBlack, DangerWhite } from './sign-faces';

// Dimensions in metres from the rail top, in the frame of a stop facing trains coming from -x.
const StopFromEndMeters = 2;
const HalfGauge = 0.7975;
const RailSize = 0.13;
const PostTopY = 1.25;
const StrutFootX = 2.4;
const TieY = 0.06;
/** The beam sits at the height of the SA-3 couplers of 1520 mm stock. */
const BeamCenterY = 1.06;
const BeamHeight = 0.34;
const BeamDepth = 0.26;
const BeamWidth = 2.6;
const BeamParts = 5; // odd: black at both ends
const PanelEdge = 0.12;
const PanelRelief = 0.006;
const BeamX = -RailSize / 2 - BeamDepth / 2;
const PadSize = new THREE.Vector3(0.14, 0.3, 0.5);
const BallastTopY = -0.24;
const MoundStartX = 0.2;
const MoundTopEndX = 1.6;
const MoundEndX = 4.2;
const MoundTopY = 0.55;
const MoundHalfWidth = 1.6;
// Teetõkkenäidik (joonis 80) over the right end of the beam as the driver sees it.
const SignCenterY = 1.95;
const SignBoxSize = 0.46;
const SignBoxDepth = 0.12;
const SignFromBeamEnd = 0.3;
const SignGlassRadius = 0.17;
const SignStripeHeight = 0.07;
const SignStemSize = 0.07;

/** A wedge of ballast: a trapezoid in x-y swept across z from -halfWidth to +halfWidth. */
function mound(): THREE.BufferGeometry {
  const side = (z: number) => [
    [MoundStartX, BallastTopY, z],
    [MoundTopEndX, MoundTopY, z],
    [MoundEndX, BallastTopY, z],
    [MoundStartX + 0.1, MoundTopY, z],
  ];
  const l = side(-MoundHalfWidth);
  const r = side(MoundHalfWidth);
  // Front slope (start..top front), top, back slope, and the two sides.
  const quads = [
    [l[0], r[0], r[3], l[3]],
    [l[3], r[3], r[1], l[1]],
    [l[1], r[1], r[2], l[2]],
  ];
  const positions: number[] = [];
  for (const [a, b, c, d] of quads) positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (const [s, flip] of [[l, true], [r, false]] as const) {
    const tris = [
      [s[0], s[3], s[1]],
      [s[0], s[1], s[2]],
    ];
    for (const [a, b, c] of tris) positions.push(...(flip ? [...a, ...b, ...c] : [...a, ...c, ...b]));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * The buffer stops at every dead end (juhend 23.2): a frame of old rails, each rail bent up into
 * a post with a raked strut behind it, carrying a black and white beam at coupler height with a
 * timber pad in the middle, a bank of ballast behind, and the teetõkkenäidik on a stem over the
 * beam's right end - a black box with a round white glass crossed by a black stripe.
 */
export function buildBufferStops(track: Track): THREE.Group {
  const batch = new MeshBatch();
  const rail = lambert(0x5b4d44);
  const black = lambert(DangerBlack);
  const white = lambert(DangerWhite);
  const timber = lambert(0x5e4632);
  const ballast = lambert(Palette.ballast);
  const glass = new THREE.MeshBasicMaterial({ color: DangerWhite });
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const stop = (x: number, z: number, westEnd: boolean) => {
    const at = lineside(x + (westEnd ? StopFromEndMeters : -StopFromEndMeters), z, westEnd);
    for (const side of [-1, 1]) {
      const rz = side * HalfGauge;
      batch.add(rail, beam(v(0, TieY, rz), v(0, PostTopY, rz), RailSize), at);
      batch.add(rail, beam(v(0, PostTopY - 0.1, rz), v(StrutFootX, TieY, rz), RailSize), at);
      batch.add(rail, beam(v(0, TieY, rz), v(StrutFootX, TieY, rz), RailSize), at);
      // Cross ties between the struts keep the frame square.
      batch.add(rail, beam(v(StrutFootX * 0.5, (PostTopY + TieY) * 0.5, rz), v(StrutFootX * 0.5, TieY, rz), RailSize * 0.8), at);
    }
    batch.add(rail, beam(v(StrutFootX * 0.55, 0.55, -HalfGauge), v(StrutFootX * 0.55, 0.55, HalfGauge), RailSize * 0.8), at);
    // The beam: five equal parts, black at both ends, the white panels inside a black edge.
    batch.add(black, box(v(BeamX, BeamCenterY, 0), v(BeamDepth, BeamHeight, BeamWidth)), at);
    const part = BeamWidth / BeamParts;
    for (let i = 1; i < BeamParts; i += 2) {
      const pz = -BeamWidth / 2 + part * (i + 0.5);
      batch.add(white, box(v(BeamX, BeamCenterY, pz), v(BeamDepth + 2 * PanelRelief, BeamHeight * (1 - 2 * PanelEdge), part)), at);
    }
    batch.add(timber, box(v(BeamX - BeamDepth / 2 - PadSize.x / 2, BeamCenterY, 0), PadSize), at);
    batch.add(ballast, mound(), at);
    // Teetõkkenäidik.
    const signZ = BeamWidth / 2 - SignFromBeamEnd;
    const boxBottom = SignCenterY - SignBoxSize / 2;
    const top = BeamCenterY + BeamHeight / 2;
    batch.add(black, box(v(BeamX, (boxBottom + top) / 2, signZ), v(SignStemSize, boxBottom - top, SignStemSize)), at);
    batch.add(black, box(v(BeamX, SignCenterY, signZ), v(SignBoxDepth, SignBoxSize, SignBoxSize)), at);
    const face = BeamX - SignBoxDepth / 2;
    batch.add(glass, new THREE.CircleGeometry(SignGlassRadius, 24).rotateY(-Math.PI / 2).translate(face - 0.004, SignCenterY, signZ), at);
    batch.add(black, box(v(face - 0.01, SignCenterY, signZ), v(0.006, SignStripeHeight, SignGlassRadius * 2)), at);
  };

  track.segments.forEach((segment, id) => {
    if (segment.next === -1 && segment.nextReverse === -1) stop(segment.endX, segment.lateralAt(segment.endX), false);
    if (!track.segments.some((s) => s.next === id || s.nextReverse === id)) stop(segment.startX, segment.lateralAt(segment.startX), true);
  });
  return batch.build();
}
