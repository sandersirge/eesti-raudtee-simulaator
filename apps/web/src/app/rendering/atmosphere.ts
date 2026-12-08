import * as THREE from 'three';
import { Weather } from '@raudtee/simulation';
import { daylight } from './daylight';
import { Palette } from './palette';
import { Frame, SceneLayer } from './scene-view';

/** The sky, the fog and the light of each weather by day (after the C++ WeatherLook). */
interface WeatherLook {
  sky: number;
  fogStart: number;
  fogEnd: number;
  sun: number;
  hemisphere: number;
}
const WeatherLooks: Record<Weather, WeatherLook> = {
  [Weather.Clear]: { sky: Palette.sky, fogStart: 400, fogEnd: 3500, sun: 2.2, hemisphere: 1.6 },
  [Weather.Hazy]: { sky: 0xb3c4d1, fogStart: 200, fogEnd: 1600, sun: 1.6, hemisphere: 1.6 },
  [Weather.Overcast]: { sky: 0x99a1a8, fogStart: 250, fogEnd: 2000, sun: 0.5, hemisphere: 1.9 },
  [Weather.Fog]: { sky: 0xbac0c4, fogStart: 15, fogEnd: 260, sun: 0.3, hemisphere: 1.8 },
  [Weather.Frost]: { sky: 0xccd9e6, fogStart: 350, fogEnd: 2800, sun: 2.0, hemisphere: 1.5 },
  [Weather.Rain]: { sky: 0x7f8891, fogStart: 90, fogEnd: 950, sun: 0.2, hemisphere: 1.7 },
  [Weather.Snow]: { sky: 0xc3c9d0, fogStart: 50, fogEnd: 600, sun: 0.3, hemisphere: 1.9 },
};

const NightSky = new THREE.Color(0x070b14);
const DuskSky = new THREE.Color(0xe39a66);
const SunColor = new THREE.Color(0xfff4e0);
const LowSunColor = new THREE.Color(0xffb070);
/** Moonlight and the sky glow keep the night from going black. */
const NightHemisphere = 0.16;
const MoonLight = 0.12;
const SunDistance = 600;

/** The sky, the fog, the sun (or moon) and the sky light, by the run's weather and the time of day. */
export class Atmosphere implements SceneLayer {
  readonly group = new THREE.Group();
  readonly fog = new THREE.Fog(Palette.sky, 400, 3500);
  private readonly background = new THREE.Color(Palette.sky);
  private readonly sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
  private readonly moon = new THREE.DirectionalLight(0x9fb4e0, MoonLight);
  private readonly hemisphere = new THREE.HemisphereLight(0xdfefff, 0x4a5a30, 1.6);
  private readonly day = new THREE.Color();

  constructor(scene: THREE.Scene) {
    scene.background = this.background;
    scene.fog = this.fog;
    this.moon.position.set(200, 400, 300);
    this.group.add(this.hemisphere, this.sun, this.sun.target, this.moon);
  }

  update({ view, camera }: Frame): void {
    const look = WeatherLooks[view.weather];
    const sky = daylight(view.hourOfDay, view.weather);
    // The sky goes from the night's dark blue to the weather's colour, warm round sunrise and sunset.
    this.day.setHex(look.sky);
    this.background.copy(NightSky).lerp(this.day, sky.light).lerp(DuskSky, sky.dusk * 0.35 * Math.max(sky.light, 0.3));
    this.fog.color.copy(this.background);
    this.fog.near = look.fogStart;
    this.fog.far = look.fogEnd * (0.45 + 0.55 * sky.light); // little to see at night
    this.sun.intensity = look.sun * Math.max(0, Math.min(1, sky.elevation * 4)) * sky.light;
    this.sun.color.copy(SunColor).lerp(LowSunColor, sky.dusk);
    const height = Math.max(0.08, sky.elevation);
    this.sun.position.set(
      camera.position.x - Math.cos(sky.azimuth) * SunDistance,
      height * SunDistance,
      -Math.sin(sky.azimuth) * SunDistance * 0.6 - 200,
    );
    this.sun.target.position.set(camera.position.x, 0, 0);
    this.moon.intensity = MoonLight * (1 - sky.light);
    this.hemisphere.intensity = NightHemisphere + (look.hemisphere - NightHemisphere) * sky.light;
  }
}
