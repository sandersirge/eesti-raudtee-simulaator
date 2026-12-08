import * as THREE from 'three';
import { Track, TrackPath, Train } from '@raudtee/simulation';
import { RailTopHeight } from './track-mesh';

// Limits, defaults and sensitivities of the outside (orbit) and cab cameras (C++ CameraSettings).
const Deg = Math.PI / 180;
const DefaultYawDegrees = 16; // 0 = straight behind the train, positive towards +z
const DefaultPitchDegrees = 10;
const DefaultDistanceMeters = 62;
const MinDistance = 9;
const MaxDistance = 260;
const MinPitch = 2;
const MaxPitch = 80;
const OrbitDegreesPerPixel = 0.3;
const ZoomFactorPerWheelStep = 0.88;
const OrbitPivotHeight = 1.8;
const OutsideFovDegrees = 60;
const OutsideNearPlanePerMeter = 0.02;
const OutsideMinNearPlane = 0.3;
const OutsideMaxNearPlane = 2;
const DefaultCabFovDegrees = 58;
const DefaultCabPitchDegrees = -6;
const CabFovDegreesPerWheelStep = 3;
const CabMinFovDegrees = 25;
const CabMaxFovDegrees = 80;
const CabMaxYaw = 120;
const CabMinPitch = -55;
const CabMaxPitch = 30;
const CabLookDegreesPerPixel = 0.2;
/** The driver's eye behind the train front and above the rail top, seated. */
export const CabEyeBehindFront = 2.25;
export const CabEyeHeight = 2.55;
const CabTargetDistance = 10;
const CabNearPlane = 0.2;

export type CameraMode = 'cab' | 'chase';

/**
 * The two cameras of the C++ CameraController: outside, orbiting round the middle of the train
 * (drag to swing round it, wheel to zoom); and the driver's eye in the cab (drag to look round,
 * wheel to change the field of view). Both turn with the track and the travel direction.
 */
export class CameraController {
  mode: CameraMode = 'chase';
  private yaw = DefaultYawDegrees;
  private pitch = DefaultPitchDegrees;
  private distance = DefaultDistanceMeters;
  private cabFov = DefaultCabFovDegrees;
  private cabYaw = 0;
  private cabPitch = DefaultCabPitchDegrees;

  toggleMode(): void {
    this.mode = this.mode === 'cab' ? 'chase' : 'cab';
  }

  /** Mouse drag by (dx, dy) pixels. */
  drag(dx: number, dy: number): void {
    if (this.mode === 'cab') {
      // Drag right to look right, drag down to look down at the desk.
      this.cabYaw = clamp(this.cabYaw + dx * CabLookDegreesPerPixel, -CabMaxYaw, CabMaxYaw);
      this.cabPitch = clamp(this.cabPitch - dy * CabLookDegreesPerPixel, CabMinPitch, CabMaxPitch);
      return;
    }
    // Dragging right swings the camera to the left round the train (the scene follows the mouse).
    this.yaw = (this.yaw - dx * OrbitDegreesPerPixel) % 360;
    this.pitch = clamp(this.pitch + dy * OrbitDegreesPerPixel, MinPitch, MaxPitch);
  }

  /** Wheel steps: positive = closer (scroll up). */
  zoom(steps: number): void {
    if (this.mode === 'cab') this.cabFov = clamp(this.cabFov - steps * CabFovDegreesPerWheelStep, CabMinFovDegrees, CabMaxFovDegrees);
    else this.distance = clamp(this.distance * Math.pow(ZoomFactorPerWheelStep, steps), MinDistance, MaxDistance);
  }

  /** Looking ahead again from the cab. */
  resetCabLook(): void {
    this.cabYaw = 0;
    this.cabPitch = DefaultCabPitchDegrees;
  }

  apply(camera: THREE.PerspectiveCamera, train: Train, track: Track, path: TrackPath): void {
    const front = train.frontPositionMeters;
    const d = train.direction;
    // Looking along the travel direction: westbound turns everything half round.
    const turn = d < 0 ? Math.PI : 0;
    if (this.mode === 'cab') {
      const eyeX = front - d * CabEyeBehindFront;
      const eye = new THREE.Vector3(eyeX, RailTopHeight + CabEyeHeight, track.lateralAt(path, eyeX));
      // Yaw 0 looks along the track, positive yaw turns to the right (+z); the cab turns with the track.
      const yaw = this.cabYaw * Deg + Math.atan(track.lateralSlopeAt(path, eyeX)) + turn;
      const pitch = this.cabPitch * Deg;
      camera.position.copy(eye);
      camera.lookAt(
        eye.x + Math.cos(pitch) * Math.cos(yaw) * CabTargetDistance,
        eye.y + Math.sin(pitch) * CabTargetDistance,
        eye.z + Math.cos(pitch) * Math.sin(yaw) * CabTargetDistance,
      );
      this.setLens(camera, this.cabFov, CabNearPlane);
      return;
    }
    const middleX = front - d * train.lengthMeters * 0.5;
    const pivot = new THREE.Vector3(middleX, RailTopHeight + OrbitPivotHeight, track.lateralAt(path, middleX));
    const yaw = this.yaw * Deg - turn;
    const pitch = this.pitch * Deg;
    camera.position.set(
      pivot.x - Math.cos(pitch) * Math.cos(yaw) * this.distance,
      pivot.y + Math.sin(pitch) * this.distance,
      pivot.z + Math.cos(pitch) * Math.sin(yaw) * this.distance,
    );
    camera.lookAt(pivot);
    this.setLens(camera, OutsideFovDegrees, clamp(this.distance * OutsideNearPlanePerMeter, OutsideMinNearPlane, OutsideMaxNearPlane));
  }

  private setLens(camera: THREE.PerspectiveCamera, fov: number, near: number): void {
    if (camera.fov === fov && camera.near === near) return;
    camera.fov = fov;
    camera.near = near;
    camera.updateProjectionMatrix();
  }
}

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
