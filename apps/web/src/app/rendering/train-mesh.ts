import * as THREE from 'three';
import { Track, TrackPath, Train } from '@raudtee/simulation';
import { ContactWireY } from './catenary-mesh';
import { Palette } from './palette';
import { RailTopHeight } from './track-mesh';

const CarCount = 3;
const CarHeight = 3.9; // roof above the rail top
const CarWidth = 2.9;
const CarFloor = 1.1;

/**
 * A placeholder Stadler FLIRT: three orange cars with a dark window band and, on the middle car,
 * a pantograph that reaches the contact wire (hidden on a diesel unit). Each car sits on the
 * track at its middle and turns with the curve there.
 */
export class TrainMesh {
  readonly group = new THREE.Group();
  private readonly cars: THREE.Group[] = [];
  private readonly pantograph = new THREE.Group();
  private readonly materials: THREE.Material[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];

  constructor(lengthMeters: number) {
    const carLength = lengthMeters / CarCount;
    const orange = this.material(Palette.flirtOrange);
    const grey = this.material(Palette.flirtGrey);
    const windows = this.material(Palette.window);
    const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
      this.geometries.push(geometry);
      const m = new THREE.Mesh(geometry, material);
      m.position.y = y;
      return m;
    };
    for (let i = 0; i < CarCount; ++i) {
      const car = new THREE.Group();
      car.add(
        mesh(new THREE.BoxGeometry(carLength - 0.4, CarHeight - CarFloor, CarWidth), orange, CarFloor + (CarHeight - CarFloor) / 2),
        mesh(new THREE.BoxGeometry(carLength - 1.2, 1.0, CarWidth + 0.02), windows, CarFloor + 1.9),
        mesh(new THREE.BoxGeometry(carLength - 0.4, 0.5, CarWidth - 0.1), grey, CarFloor - 0.2),
      );
      this.cars.push(car);
      this.group.add(car);
    }
    const reach = ContactWireY - CarHeight;
    const frame = mesh(new THREE.BoxGeometry(0.08, reach / Math.cos(0.6), 0.08), grey, reach / 2);
    frame.rotation.z = 0.6;
    this.pantograph.add(frame, mesh(new THREE.BoxGeometry(0.3, 0.06, 1.9), grey, reach - 0.03));
    this.pantograph.position.set(0, CarHeight, 0);
    this.cars[1].add(this.pantograph);
  }

  update(train: Train, path: TrackPath, track: Track, visible = true): void {
    this.group.visible = visible;
    if (!visible) return;
    const d = train.direction;
    const front = train.frontPositionMeters;
    const carLength = train.lengthMeters / CarCount;
    this.cars.forEach((car, i) => {
      const x = front - d * (i + 0.5) * carLength;
      car.position.set(x, RailTopHeight, track.lateralAt(path, x));
      car.rotation.y = -Math.atan(track.lateralSlopeAt(path, x)) + (d > 0 ? 0 : Math.PI);
    });
    this.pantograph.visible = train.electric;
    this.pantograph.scale.y = 0.15 + 0.85 * train.pantographHeight;
  }

  dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }

  private material(color: number): THREE.Material {
    const material = new THREE.MeshLambertMaterial({ color });
    this.materials.push(material);
    return material;
  }
}
