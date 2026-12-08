import * as THREE from 'three';
import { Eastbound, SignKind, Track, TrackSign, Westbound } from '@raudtee/simulation';
import { latticeMast } from './catenary-mesh';
import { beam, box, faceX, lambert, lineside, LocalGroundY, MeshBatch, post } from './geometry';
import {
  boardAspect,
  BoardBack,
  boardFace,
  DangerBlack,
  dangerFace,
  DangerWhite,
  diamondFace,
  indicatorLampCenters,
  IndicatorLamps,
  slowDownFace,
  spiralTexture,
} from './sign-faces';
import { PlatformHeight, RailTopHeight } from './track-mesh';

// Dimensions in metres from the rail top, from the C++ render::signs.
const PostSize = 0.08;
const FaceOffset = 0.025;
const SpeedLimitWidth = 1;
const WhistleWidth = 0.8;
const BoundaryWidth = 1.2;
const BoardCenterY = 2.5;
const DiamondBoardSize = 0.75;
const MastSignCenterY = 4.4;
const MastSignReach = 0.75;
const MastSignBracketSize = 0.07;
const MastSignBackThickness = 0.03;
const StopBoardWidth = 0.9;
const StopBoardHeightAbovePlatform = 2.1;
const NameWidth = 3;
const NameHeightAbovePlatform = 2.7;
const NamePlatformZ = 4.3;
const NamePostSpread = 1.2;
const NamePostSize = 0.1;
const NameBoardThickness = 0.04;
const NameBoardBorder = 0.04;
const NameFaceOffset = 0.05;
const KmPostTop = 0.7;
const KmPostSize = 0.16;
const KmFaceOffset = 0.12;
const KmFaceDrop = 0.3;
const KmFaceWidth = 0.15;
const FoulingPostBaseY = -0.35;
const FoulingPostTopY = 0.6;
const FoulingPostRadius = 0.12;
const FoulingPostDome = 0.08;
const FoulingStripeTurnsPerMeter = 6.5;
const CatenaryEndWidth = 1.4;
const CatenaryEndCenterY = 7.4;
const CatenaryEndArmY = 8.4;
const CatenaryEndArmReach = 0.9;
const CatenaryEndHangerSpread = 0.5;
const CatenaryMastOffset = 3.5;
const CatenaryMastHalfWidth = 0.2;
const SlowDownBoardSize = 0.7;
const SlowDownBoardCenterY = 2.2;
const SlowDownBoardThickness = 0.02;
const DangerDiscRadius = 0.4;
const DangerDiscCenterY = 2.0;
const DangerDiscThickness = 0.03;
const DangerPostStripes = 9; // odd: white at both ends
const DangerBackingFactor = 0.98; // the black disc behind the faces
const DangerFaceLift = 0.004;
const DangerPostSize = 0.1;

const PlatformTopY = PlatformHeight - RailTopHeight;

/** Side of a catenary mast towards the track, in the frame of a sign turned to face its trains. */
const mastSignSide = (sign: TrackSign) => (sign.direction === Eastbound ? 1 : -1);

/**
 * The fixed lineside signs (signalisatsioonijuhend chapter 6): boards on steel posts facing the
 * trains they are meant for (speed limit, whistle, station boundary), the first-car stop boards
 * and station names on the platforms, kilometre posts, spiral fouling posts, the diamond boards
 * of the overhead line on its masts, and "kontaktvõrgu lõpp" hung over the track. The air gap's
 * "vooluvõtturi allalaskmine" indicators light a row of white lamps while switched on. A run's temporary speed
 * restriction adds its warning boards and its "ohtliku koha" discs.
 */
export class SignMeshes {
  readonly group = new THREE.Group();
  private readonly indicatorLamps: THREE.Object3D[] = [];
  private readonly textures: THREE.Texture[] = [];

  constructor(track: Track, signs: readonly TrackSign[] = track.signs) {
    const steel = lambert(0x767a7c);
    const concrete = lambert(0xecebe4);
    const tube = lambert(0xb0b4b6);
    const hanger = lambert(0x3d3f3e);
    const dome = lambert(0x121212);
    const spiral = this.keep(spiralTexture((FoulingPostTopY - FoulingPostBaseY) * FoulingStripeTurnsPerMeter));
    const spiralMaterial = lambert(0xffffff, { map: spiral });
    const backMaterial = lambert(BoardBack);
    const diamondFaces = new Map<SignKind, THREE.Material>();
    const diamondBack = this.faceMaterial(diamondFace(SignKind.AirGapWarning, true));
    const batch = new MeshBatch();
    const lampMaterial = new THREE.MeshBasicMaterial({ color: 0xf5f5eb, fog: false });
    const steelMast = lambert(0x92989c);
    const foundation = lambert(0xaaa8a0);

    const addFace = (material: THREE.Material, geometry: THREE.BufferGeometry, at: THREE.Matrix4) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.applyMatrix4(at);
      this.group.add(mesh);
    };

    const slowDownFront = this.faceMaterial(slowDownFace(false));
    const slowDownBack = this.faceMaterial(slowDownFace(true));
    const dangerStart = this.faceMaterial(dangerFace(false));
    const dangerEnd = this.faceMaterial(dangerFace(true));
    const dangerWhite = lambert(DangerWhite);
    const dangerBlack = lambert(DangerBlack);

    for (const sign of signs) {
      const x = sign.positionMeters;
      const z = track.signLateral(sign);
      const at = lineside(x, z, sign.direction === Westbound);
      const height = (width: number) => width / boardAspect(sign.kind);

      // A board on a steel post: the face towards approaching trains and, behind it, either
      // the same face (lettered on both sides) or the plain back in the board's outline.
      const board = (centerY: number, width: number, bothSides: boolean, postBottomY: number) => {
        batch.add(steel, box(new THREE.Vector3(0, (centerY + postBottomY) / 2, 0), new THREE.Vector3(PostSize, centerY - postBottomY, PostSize)), at);
        const h = height(width);
        const front = this.faceMaterial(boardFace(sign.kind, sign.text));
        const back = bothSides ? front : this.faceMaterial(boardFace(sign.kind, sign.text, true));
        addFace(front, faceX(-PostSize / 2 - FaceOffset, centerY, 0, width, h), at);
        addFace(back, faceX(PostSize / 2 + FaceOffset, centerY, 0, width, h, false), at);
      };

      switch (sign.kind) {
        case SignKind.SpeedLimit:
          board(BoardCenterY, SpeedLimitWidth, false, LocalGroundY);
          break;
        case SignKind.Whistle:
          board(BoardCenterY, WhistleWidth, false, LocalGroundY);
          break;
        case SignKind.StationBoundary:
          board(BoardCenterY, BoundaryWidth, true, LocalGroundY);
          break;
        case SignKind.FirstCarStop:
          board(PlatformTopY + StopBoardHeightAbovePlatform, StopBoardWidth, false, PlatformTopY);
          break;
        case SignKind.StationName: {
          // Across the platform on two posts, readable from both directions.
          let side = -1;
          for (const place of [...track.stations, ...track.halts])
            if (x >= place.startMeters && x <= place.endMeters) side = place.side;
          const h = height(NameWidth);
          const centerY = PlatformTopY + NameHeightAbovePlatform;
          const boardAt = lineside(x, track.mainLineLateralAt(x) + side * NamePlatformZ, false);
          for (const dz of [-NamePostSpread, NamePostSpread])
            batch.add(steel, post(0, dz, PlatformTopY, centerY, NamePostSize / 2, 8), boardAt);
          batch.add(backMaterial, box(new THREE.Vector3(0, centerY, 0), new THREE.Vector3(NameBoardThickness, h + NameBoardBorder, NameWidth + NameBoardBorder)), boardAt);
          const face = this.faceMaterial(boardFace(sign.kind, sign.text));
          addFace(face, faceX(-NameFaceOffset, centerY, 0, NameWidth, h), boardAt);
          addFace(face, faceX(NameFaceOffset, centerY, 0, NameWidth, h, false), boardAt);
          break;
        }
        case SignKind.KilometrePost: {
          batch.add(concrete, box(new THREE.Vector3(0, (KmPostTop + LocalGroundY) / 2, 0), new THREE.Vector3(KmPostSize, KmPostTop - LocalGroundY, KmPostSize)), at);
          addFace(this.faceMaterial(boardFace(sign.kind, sign.text)), faceX(-KmFaceOffset, KmPostTop - KmFaceDrop, 0, KmFaceWidth, height(KmFaceWidth)), at);
          break;
        }
        case SignKind.FoulingPost: {
          batch.add(spiralMaterial, post(0, 0, FoulingPostBaseY, FoulingPostTopY, FoulingPostRadius, 24), at);
          const top = new THREE.ConeGeometry(FoulingPostRadius, FoulingPostDome, 24).translate(0, FoulingPostTopY + FoulingPostDome / 2, 0);
          batch.add(dome, top, at);
          break;
        }
        case SignKind.AirGapWarning:
        case SignKind.PantographDown:
        case SignKind.PantographUp:
        case SignKind.NeutralSection: {
          // A diamond board on a short bracket from the catenary mast towards the track (joonis 85).
          const side = mastSignSide(sign);
          const boardZ = side * MastSignReach;
          for (const y of [MastSignCenterY, MastSignCenterY - DiamondBoardSize * 0.3])
            batch.add(steel, box(new THREE.Vector3(0, y, boardZ / 2), new THREE.Vector3(MastSignBracketSize, MastSignBracketSize, MastSignReach)), at);
          let face = diamondFaces.get(sign.kind);
          if (!face) {
            face = this.faceMaterial(diamondFace(sign.kind));
            diamondFaces.set(sign.kind, face);
          }
          const half = MastSignBackThickness / 2;
          addFace(face, faceX(-half - FaceOffset, MastSignCenterY, boardZ, DiamondBoardSize, DiamondBoardSize), at);
          addFace(diamondBack, faceX(half + FaceOffset, MastSignCenterY, boardZ, DiamondBoardSize, DiamondBoardSize, false), at);
          if (sign.kind === SignKind.PantographDown) {
            // The row of round lamps, lit over the dark ones while the indicator is switched on.
            const lamps = new THREE.Group();
            for (const cx of indicatorLampCenters()) {
              const disc = new THREE.CircleGeometry(IndicatorLamps.radius * DiamondBoardSize, 16).rotateY(-Math.PI / 2);
              // The face is seen from -x with the texture's right edge towards +z.
              disc.translate(-half - FaceOffset - 0.004, MastSignCenterY + (0.5 - IndicatorLamps.centerY) * DiamondBoardSize, boardZ + (cx - 0.5) * DiamondBoardSize);
              lamps.add(new THREE.Mesh(disc, lampMaterial));
            }
            lamps.applyMatrix4(at);
            lamps.visible = false;
            this.group.add(lamps);
            this.indicatorLamps.push(lamps);
          }
          break;
        }
        case SignKind.CatenaryEnd: {
          // Arm from a mast left of the track to just past the axis, the board hung from it.
          const mastZ = -CatenaryMastOffset;
          const mast = latticeMast(steelMast, foundation);
          mast.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, mastZ).premultiply(at));
          this.group.add(mast);
          batch.add(tube, beam(new THREE.Vector3(0, CatenaryEndArmY, mastZ + CatenaryMastHalfWidth), new THREE.Vector3(0, CatenaryEndArmY, CatenaryEndArmReach), 0.06), at);
          const h = height(CatenaryEndWidth);
          for (const dz of [-CatenaryEndHangerSpread, CatenaryEndHangerSpread])
            batch.add(hanger, beam(new THREE.Vector3(0, CatenaryEndArmY, dz), new THREE.Vector3(0, CatenaryEndCenterY + h / 2, dz), 0.015), at);
          addFace(this.faceMaterial(boardFace(sign.kind, sign.text)), faceX(-FaceOffset, CatenaryEndCenterY, 0, CatenaryEndWidth, h), at);
          addFace(this.faceMaterial(boardFace(sign.kind, sign.text, true)), faceX(FaceOffset, CatenaryEndCenterY, 0, CatenaryEndWidth, h, false), at);
          break;
        }
        case SignKind.SlowDownBoard: {
          // The board sits on the post; yellow faces the trains, green the back (joonised 46-47).
          batch.add(steel, box(new THREE.Vector3(0, (SlowDownBoardCenterY + LocalGroundY) / 2, 0), new THREE.Vector3(PostSize, SlowDownBoardCenterY - LocalGroundY, PostSize)), at);
          const boardX = -PostSize / 2 - SlowDownBoardThickness / 2;
          batch.add(dangerWhite, box(new THREE.Vector3(boardX, SlowDownBoardCenterY, 0), new THREE.Vector3(SlowDownBoardThickness, SlowDownBoardSize, SlowDownBoardSize)), at);
          const half = SlowDownBoardThickness / 2 + DangerFaceLift;
          addFace(slowDownFront, faceX(boardX - half, SlowDownBoardCenterY, 0, SlowDownBoardSize, SlowDownBoardSize), at);
          addFace(slowDownBack, faceX(boardX + half, SlowDownBoardCenterY, 0, SlowDownBoardSize, SlowDownBoardSize, false), at);
          break;
        }
        case SignKind.DangerStart: {
          // "Ohtliku koha algus" towards the trains, "lõpp" on the back (joonised 50-51): a black
          // disc on a black and white striped post, white at both ends.
          const postTop = DangerDiscCenterY - DangerDiscRadius;
          const stripe = (postTop - LocalGroundY) / DangerPostStripes;
          for (let i = 0; i < DangerPostStripes; ++i)
            batch.add(i % 2 === 0 ? dangerWhite : dangerBlack, box(new THREE.Vector3(0, LocalGroundY + stripe * (i + 0.5), 0), new THREE.Vector3(DangerPostSize, stripe, DangerPostSize)), at);
          const disc = new THREE.CylinderGeometry(DangerDiscRadius * DangerBackingFactor, DangerDiscRadius * DangerBackingFactor, DangerDiscThickness, 40)
            .rotateZ(Math.PI / 2)
            .translate(0, DangerDiscCenterY, 0);
          batch.add(dangerBlack, disc, at);
          const size = 2 * DangerDiscRadius;
          const half = DangerDiscThickness / 2 + DangerFaceLift;
          addFace(dangerStart, faceX(-half, DangerDiscCenterY, 0, size, size), at);
          addFace(dangerEnd, faceX(half, DangerDiscCenterY, 0, size, size, false), at);
          break;
        }
      }
    }
    batch.build(this.group);
  }

  /** The air gap indicators show their row of white lamps, steady, while switched on. */
  update(_timeSeconds: number, airGapLit: boolean): void {
    for (const lamps of this.indicatorLamps) lamps.visible = airGapLit;
  }

  dispose(): void {
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      }
    });
    this.textures.forEach((t) => t.dispose());
  }

  private keep(texture: THREE.Texture): THREE.Texture {
    this.textures.push(texture);
    return texture;
  }

  /** Sign faces: lit by the scene, transparent outside the board's outline. */
  private faceMaterial(texture: THREE.Texture | null): THREE.Material {
    if (!texture) return new THREE.MeshLambertMaterial({ color: BoardBack });
    this.keep(texture);
    return new THREE.MeshLambertMaterial({ map: texture, alphaTest: 0.5 });
  }
}
