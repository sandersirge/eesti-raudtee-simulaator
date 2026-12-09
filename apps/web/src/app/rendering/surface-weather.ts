import * as THREE from 'three';
import { Weather } from '@raudtee/simulation';
import { Frame, SceneLayer } from './scene-view';

/**
 * Snow lying on what faces the sky, and surfaces darkened by rain, on every matte (Lambert)
 * surface of the scene: the ground, the ballast and sleepers, the trees, the roofs, the
 * platforms. It is a small addition to three.js's Lambert shader, so the parts of the scene need
 * not know about the weather; this layer only sets the two shared values. The polished rail tops
 * (a different material) stay bright, as the wheels keep them clean. Materials marked
 * `sheltered` (the inside of the cab) are left as they are.
 */
const SurfaceUniforms = {
  snowCover: { value: 0 },
  wetness: { value: 0 },
};

/** How much snow lies and how wet things are in each weather. */
const Surfaces: Record<Weather, { snow: number; wet: number }> = {
  [Weather.Clear]: { snow: 0, wet: 0 },
  [Weather.Hazy]: { snow: 0, wet: 0 },
  [Weather.Overcast]: { snow: 0, wet: 0.1 },
  [Weather.Fog]: { snow: 0, wet: 0.3 },
  [Weather.Frost]: { snow: 0.3, wet: 0 },
  [Weather.Rain]: { snow: 0, wet: 1 },
  [Weather.Snow]: { snow: 1, wet: 0.2 },
};

/** Snow (slightly blue in the shade) and how much darker wet surfaces get. */
const SnowColor = 'vec3(0.86, 0.89, 0.94)';
const WetDarkening = 0.38;

let installed = false;

/** Marks a Lambert material as indoors: the weather leaves it as it is. */
export function sheltered<M extends THREE.MeshLambertMaterial>(material: M): M {
  material.userData['sheltered'] = true;
  return material;
}

/** Adds the snow and wetness to the Lambert shader (once, before any Lambert material compiles). */
export function installSurfaceWeather(): void {
  if (installed) return;
  installed = true;
  const lambert = THREE.MeshLambertMaterial.prototype;
  // Sheltered materials get the plain shader (a program of their own).
  lambert.customProgramCacheKey = function (this: THREE.MeshLambertMaterial) {
    return this.userData['sheltered'] ? 'sheltered' : 'weather';
  };
  lambert.onBeforeCompile = function (this: THREE.MeshLambertMaterial, shader) {
    if (this.userData['sheltered']) return;
    shader.uniforms['snowCover'] = SurfaceUniforms.snowCover;
    shader.uniforms['wetness'] = SurfaceUniforms.wetness;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vFacesSky;')
      .replace(
        '#include <defaultnormal_vertex>',
        `#include <defaultnormal_vertex>
        vec3 skyNormal = objectNormal;
        #ifdef USE_INSTANCING
          skyNormal = mat3( instanceMatrix ) * skyNormal;
        #endif
        vFacesSky = normalize( mat3( modelMatrix ) * skyNormal ).y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float snowCover;\nuniform float wetness;\nvarying float vFacesSky;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Faces turned to the sky hold the snow; steep ones only a little, from the side the wind brings.
        float facing = gl_FrontFacing ? vFacesSky : -vFacesSky;
        float lying = snowCover * ( smoothstep( 0.25, 0.75, facing ) + 0.06 );
        diffuseColor.rgb *= 1.0 - ${WetDarkening} * wetness * clamp( facing + 0.3, 0.0, 1.0 );
        diffuseColor.rgb = mix( diffuseColor.rgb, ${SnowColor}, clamp( lying, 0.0, 0.95 ) );`,
      );
  };
}

/** Sets how much snow lies and how wet the surfaces are from the run's weather. */
export class SurfaceWeather implements SceneLayer {
  readonly group = new THREE.Group();

  constructor() {
    installSurfaceWeather();
  }

  update({ view }: Frame): void {
    const surface = Surfaces[view.weather];
    SurfaceUniforms.snowCover.value = surface.snow;
    SurfaceUniforms.wetness.value = surface.wet;
  }
}
