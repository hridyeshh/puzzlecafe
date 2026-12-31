// Time of day: sun and moon, sky and clouds, fog that takes its colour from the sky behind it, ambient light, stars,
// and the `night` value glowing materials read.
import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  cameraPosition,
  color,
  densityFogFactor,
  emissive,
  float,
  luminance,
  max,
  mix,
  output,
  pmremTexture,
  positionLocal,
  positionView,
  positionWorld,
  rangeFogFactor,
  renderGroup,
  select,
  smoothstep,
  time,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { deep, throughWater } from './deep.ts';
import { cloudCoarse, cloudWhole, noiseSharp } from './noise.ts';
import { mirrorable } from './mirror.ts';
import { SODIUM, indoors } from './tunnelview.ts';
import { cover, damp, dust, mist, vale, valeFloor, wet } from './weather.ts';
import { mulberry32 } from './world/hash.ts';

/** 0 by day, 1 at night. Windows, posters and headlights glow with it. */
export const night = uniform(0);
/** 0–1: how deep into a city's smog the camera is; it thickens the haze and turns it violet. */
export const smog = uniform(0);
/** That smog's colour by day and at night (each city has its own). */
export const smogDay = uniform(new THREE.Color(0x8a7a9a));
export const smogNight = uniform(new THREE.Color(0x3a2c55));

/** The sky's light, for the envNode of what mirrors more than the sky (mirror.ts); made with the daylight. */
export let skyLight: THREE.Node;

const NOON = new THREE.Color(0xfff4e6);
const WARM = new THREE.Color(0xffa860);
const MOON = new THREE.Color(0x9fb6ff);
const BLUE = new THREE.Color(0x8fe0ee);
const SKYLIT = new THREE.Color(0xcfe3ff);
const DOME = 0x16294a; // the night dome's colour at the horizon
// The day sky as seen in C3, (146, 186, 224) at the horizon to (64, 132, 226) overhead, as scene colours at exposure 1.
const SKY = [[0.156, 0.4012, 1.1299], [0.0497, 0.3673, 1.8824], [0.0042, 0.2905, 1.8564], [0.0318, 0.1831, 0.9829]];
const SEA_TINT = [0.42, 0.72, 1.25]; // what the sea's reflection of the environment is multiplied by at midday
const ss = THREE.MathUtils.smoothstep;

/** `shadowSize`: shadow map resolution; `fogFar`: where the fog is total, about the far edge of the tiles. */
export function createDaylight(renderer: THREE.WebGPURenderer, scene: THREE.Scene, opts: { shadowSize: number; fogFar: number }) {
  // The visible sky, and a twin rendered into the environment map that water and paint reflect and fog takes after.
  const skies = [new SkyMesh(), new SkyMesh()];
  // This sky gets far brighter than the land as the sun climbs, so exposure that suits the land whites it out;
  // its own gain comes down instead. By day the visible sky is painted outright with the concept art's (C3) colours,
  // from the haze at the horizon to the deep blue overhead, given as the scene colours that tone mapping and the grade
  // turn into exactly those (SKY: the chain inverted at exposure 1, so divided by the exposure). The sun's disc stays.
  // The paint fades out toward sunset, which the model does well on its own. The environment's twin keeps the model's
  // sky, or the land and road, lit by it, would turn blue.
  const skyGain = uniform(1);
  const blueness = uniform(0);
  const exposure = uniform(1); // the renderer's tone mapping exposure
  for (const [i, s] of skies.entries()) {
    s.scale.setScalar(4000);
    s.turbidity.value = 2; // clear Mediterranean air
    s.rayleigh.value = 2.5;
    s.mieCoefficient.value = 0.003;
    const m = s.material as THREE.NodeMaterial;
    m.fog = false; // the box sits beyond the fog's far distance
    const base = (m.colorNode as THREE.Node<'vec4'>).rgb.mul(skyGain);
    const dir = positionLocal.normalize();
    const [h, mid, top, zenith] = SKY.map((c) => vec3(...c));
    const paint = mix(mix(mix(h, mid, smoothstep(0.03, 0.25, dir.y)), top, smoothstep(0.25, 0.5, dir.y)), zenith, smoothstep(0.5, 0.95, dir.y)).div(exposure);
    const disc = smoothstep(0.999, 0.99995, dir.dot(s.sunPosition.normalize()));
    const lit = i === 0 ? mix(base, paint, blueness).add(base.mul(blueness).mul(disc)) : base;
    // Under a full cover of cloud the sky is a soft grey.
    m.colorNode = vec4(mix(lit, vec3(luminance(lit)).mul(vec3(0.9, 0.94, 1)), smoothstep(0.15, 1, cover).mul(0.85)), 1);
  }
  const [sky, envSky] = skies;
  const envScene = new THREE.Scene().add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(envScene, 0, 0.1, 5000); // later bakes go into the same target (see update)
  scene.environment = env.texture;
  skyLight = pmremTexture(env.texture);

  const sunDir = new THREE.Vector3();
  const moonDir = new THREE.Vector3();
  const sun = uniform(sunDir); // toward the sun
  const sunTint = uniform(new THREE.Color()); // the sunlight's colour times its strength, for clouds

  // Night: a dome over the dark sky, and stars. In twilight (blue hour) it is violet, warm low toward the set sun;
  // later a deep blue.
  const twilight = uniform(0); // 1 just after sunset and before sunrise, 0 by day and deep in the night
  const domeMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, fog: false });
  {
    const dir = positionLocal.normalize();
    const up = dir.y.clamp(0, 1).sqrt();
    const toward = vec2(dir.x, dir.z).normalize().dot(vec2(sun.x, sun.z).normalize()).max(0);
    const deep = mix(color(DOME), color(0x03070f), up);
    const violet = mix(color(0x5f6aa6), color(0x1c2a5e), up).add(color(0xff7a3a).mul(toward.pow(4)).mul(up.oneMinus().pow(4)));
    domeMaterial.colorNode = mix(deep, violet, twilight).add(smogNight.mul(smog.mul(0.6))); // a city's smog glows violet
  }
  domeMaterial.opacityNode = night.mul(0.95);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3500, 32, 16), domeMaterial);
  const random = mulberry32(7);
  const points = new Float32Array(3000 * 3);
  for (let i = 0; i < 3000; i++) {
    const y = 0.05 + random() * 0.95;
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    points.set([Math.cos(a) * r * 3400, y * 3400, Math.sin(a) * r * 3400], i * 3);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  const starMaterial = new THREE.PointsNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  starMaterial.opacityNode = night;
  const stars = new THREE.Points(starGeometry, starMaterial);

  // Clouds: fair-weather cumulus, as in the concept art. Fractal noise on a plane overhead, seen through a dome, so far
  // clouds crowd into banks toward the horizon; drifting. Heaps with cauliflower edges (a finer noise eats into them),
  // grey where they are thick and the sun does not reach through, bright on the side toward the sun (where the heap
  // thins that way), warm when the sun is low, and shaded with the colour of the sky around them.
  const cloudMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, fog: false });
  {
    const dir = positionLocal.normalize();
    const plane = dir.xz.div(dir.y.max(0.015)).mul(0.24).add(vec2(time.mul(0.003), time.mul(0.001)));
    const heap = cloudWhole(plane);
    const puff = heap.add(noiseSharp(plane.mul(5)).mul(0.07));
    const edge = float(0.24).sub(cover.mul(0.5)); // thicker as the weather turns
    const density = smoothstep(edge, edge.add(0.16), puff).mul(smoothstep(0, 0.05, dir.y));
    const core = smoothstep(edge.add(0.16), edge.add(0.55), puff);
    const toward = vec2(sun.x, sun.z).normalize().mul(0.07);
    const facing = smoothstep(-0.05, 0.12, heap.sub(cloudCoarse(plane.add(toward))));
    const around = pmremTexture(env.texture, dir, float(0.7));
    const bright = sunTint.mul(facing.mul(0.45).add(0.75)).add(around.mul(0.35));
    const shade = around.mul(0.8).add(sunTint.mul(0.22));
    cloudMaterial.colorNode = mix(bright, shade, core.mul(0.7)).mul(cover.mul(-0.5).add(1)); // grey under a full cover
    cloudMaterial.opacityNode = density.mul(0.95);
  }
  // The upper half only: there are no clouds below the horizon, and the (transparent) sea would not hide their shading.
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 12, 0, Math.PI * 2, 0, Math.PI / 2), cloudMaterial);
  dome.renderOrder = stars.renderOrder = -1; // first among the transparent things, behind the sea
  clouds.renderOrder = -0.8; // over the planes' trails (planeview.ts)

  // Fog is the sky just above the horizon behind whatever it covers, so far hills fade into the sky: by day the painted
  // horizon itself (greyed under cloud as the sky is), so they meet the sky behind them, else the environment's. On the
  // way there, the air: light scattered toward the eye, rising exponentially with distance as real air's does, so
  // hills a kilometre off go blue by day (the painted horizon is a strong blue before tone mapping). A haze that thickens
  // at dawn and dusk, mist and rain are a fog (exp², so mostly far off); it is total at the tiles' edge.
  const AIR = 0.00035; // per metre: 30% at a kilometre
  const haze = uniform(0); // exp² density
  {
    const view = positionWorld.sub(cameraPosition).normalize();
    const behind = vec3(view.x, view.y.max(0.03), view.z).normalize();
    // Blurred and capped, so the sun's own glow cannot white out what lies toward it.
    const around = pmremTexture(env.texture, behind, float(0.5)).min(vec3(1.4));
    const horizon = vec3(...SKY[0]).div(exposure);
    const sky = mix(around, mix(horizon, vec3(luminance(horizon)).mul(vec3(0.9, 0.94, 1)), smoothstep(0.15, 1, cover).mul(0.85)), blueness);
    const plain = mix(mix(sky, mix(color(DOME), color(0x6a5f96), twilight), night.mul(0.95)), mix(smogDay, smogNight, night), smog.mul(0.55)).toVar();
    const tint = mix(plain, vec3(1.3, 0.98, 0.62).mul(luminance(plain)), dust.mul(0.8));
    // Mist lying in a valley is thickest on its floor and thins out upward (by e every 20 m); what lies between the eye and
    // a place is summed along the way there.
    const lying = Fn(() => {
      const through = float(1).toVar();
      If(vale.greaterThan(0.004), () => {
        const [from, to] = [cameraPosition.y, positionWorld.y].map((y) => y.sub(valeFloor).max(0).div(20).toVar());
        const [near, far] = [from.negate().exp().toVar(), to.negate().exp().toVar()];
        const mean = select(to.sub(from).abs().lessThan(0.02), near, near.sub(far).div(to.sub(from)));
        through.assign(positionView.length().mul(vale).mul(mean).mul(-0.009).exp());
      });
      return through;
    })();
    const fogged = max(densityFogFactor(haze.add(smog.mul(0.0008))), rangeFogFactor(opts.fogFar * 0.8, opts.fogFar));
    const clear = positionView.length().mul(-AIR).exp().mul(fogged.oneMinus()).mul(lying);
    // How much of a solid thing's light is its own goes over 1 in its alpha, for the bloom to find lamps by (main.ts).
    const alpha = Fn((_: unknown, builder: THREE.NodeBuilder) => {
      const m = builder.material as THREE.MeshStandardNodeMaterial;
      if (m.transparent) return output.a;
      if (!m.emissiveNode && !m.userData.glows) return float(1);
      const own = m.emissiveNode ? emissive : output.rgb;
      const e = max(own.r, max(own.g, own.b)).mul(clear);
      return e.div(e.add(0.35)).add(1);
    })();
    scene.fogNode = vec4(mix(mix(tint, output.rgb, clear), throughWater(output.rgb as THREE.Node<'vec3'>), deep), alpha);
    // Sent with every drawing, as three does with its own fog's: a thing's own values are sent again only when the thing
    // changes, so whatever has a plain material kept the mist and the night there were when it was first drawn.
    for (const u of [night, twilight, blueness, exposure, haze, cover, dust, vale, valeFloor, smog, smogDay, smogNight, deep]) u.setGroup(renderGroup);
  }

  const hemi = new THREE.HemisphereLight(SKYLIT, 0x5b4b36, 0.25);
  const light = new THREE.DirectionalLight();
  light.castShadow = true;
  light.shadow.mapSize.set(opts.shadowSize, opts.shadowSize);
  light.shadow.normalBias = 0.05;
  light.shadow.radius = 3; // texels: the PCF's five taps spread wider, a soft edge for no more reads
  Object.assign(light.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 400 });
  light.shadow.camera.updateProjectionMatrix();
  scene.add(...[sky, dome, stars, clouds, hemi, light].map(mirrorable), light.target);

  let baked = -10; // sun height at the last environment bake
  let pace = 1;
  return {
    /** The sun (or moon): its shadow map's size is the fidelity engine's to set. */
    light,
    /**
     * The environment for the sea to reflect: by day tinted toward the painted sky, whose deep blue the environment
     * itself leaves out (it lights the land too); untinted toward sunset, so the golden light still glitters on it.
     */
    seaEnvironment: pmremTexture(env.texture).mul(mix(vec3(1), vec3(...SEA_TINT), blueness)),
    /** How fast the clock should run now: slower around sunrise and sunset, so golden and blue hour last. */
    get pace() {
      return pace;
    },
    /** Set the scene for `hours` (0–24), centred on the camera at `eye`, shadows around `focus`; `wash`: how near a tunnel's lamp the car is, 0–1. */
    update(hours: number, eye: THREE.Vector3, focus: THREE.Vector3, wash = 0) {
      const elevation = THREE.MathUtils.degToRad(62) * Math.sin(((hours - 6) / 24) * Math.PI * 2);
      const azimuth = Math.PI + ((hours - 12) / 24) * Math.PI * 2;
      sunDir.set(Math.cos(elevation) * Math.sin(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.cos(azimuth));
      const day = ss(sunDir.y, -0.06, 0.1);
      const low = 1 - ss(sunDir.y, 0.04, 0.4); // warmer light near the horizon
      night.value = 1 - ss(sunDir.y, -0.16, 0.02);
      twilight.value = ss(sunDir.y, -0.3, -0.08) * (1 - ss(sunDir.y, -0.02, 0.06));
      skyGain.value = (1 - 0.55 * ss(sunDir.y, 0.25, 0.85)) * (1 - 0.35 * cover.value);
      blueness.value = ss(sunDir.y, 0.12, 0.45) * (1 - ss(cover.value, 0.15, 1));
      pace = 0.45 + 0.55 * ss(Math.abs(sunDir.y), 0.06, 0.3);
      for (const s of skies) s.sunPosition.value.copy(sunDir);

      // The sun by day, the moon (opposite it) by night.
      const lightDir = sunDir.y > -0.05 ? sunDir : moonDir.copy(sunDir).negate();
      light.position.copy(focus).addScaledVector(lightDir, 200);
      light.target.position.copy(focus);
      light.color.copy(NOON).lerp(WARM, low * day).lerp(MOON, night.value);
      light.intensity = (3 * day + 0.35 * night.value) * (1 - 0.7 * cover.value); // overcast: the sun goes soft
      light.shadow.intensity = 1 - 0.8 * cover.value;
      // Clouds take the sunlight by day and a pink afterglow in twilight.
      sunTint.value.copy(light.color).multiplyScalar(day * 1.6 + 0.04).add(WARM.clone().multiplyScalar(twilight.value * 0.5));
      hemi.intensity = 0.25 * day + 0.12 * night.value + 0.25 * twilight.value + 0.3 * day * cover.value; // blue hour, and grey days, are lit by the sky
      haze.value = 0.00045 * low * day + 0.0012 * mist.value + 0.0004 * wet.value + 0.0007 * damp.value + 0.0012 * dust.value;
      scene.environmentIntensity = 0.25 * day + 0.08;
      // Under the sea the sun comes down soft and blue, and the tunnels are lit.
      light.intensity *= 1 - 0.55 * deep.value;
      light.color.lerp(BLUE, 0.7 * deep.value);
      hemi.intensity += (0.8 - hemi.intensity) * deep.value;
      // In a mountain tunnel the sky's light stays outside, and the lamps' passes over the car.
      hemi.color.copy(SKYLIT).lerp(SODIUM, indoors.value);
      hemi.intensity += (0.9 * wash - hemi.intensity) * indoors.value;
      haze.value *= 1 - indoors.value;
      scene.environmentIntensity *= 1 - 0.9 * indoors.value;
      // A high sun makes the sky far brighter, so exposure comes down as it climbs.
      renderer.toneMappingExposure = exposure.value = 0.9 - 0.4 * ss(sunDir.y, 0.15, 0.85) + night.value * 0.5;

      sky.position.copy(eye);
      dome.position.copy(eye);
      stars.position.copy(eye);
      clouds.position.copy(eye);
      if (Math.abs(sunDir.y - baked) > 0.015) {
        baked = sunDir.y;
        // Into the same target: a new environment texture recompiles every lit material, a ~300 ms stall.
        pmrem.fromScene(envScene, 0, 0.1, 5000, { renderTarget: env });
      }
    },
  };
}
