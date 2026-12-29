// What still water and wet roads mirror: the scene drawn once more from under the surface, small, for one level at a time
// (whichever is in view and nearest), and the ripples that break it up.
import * as THREE from 'three/webgpu';
import { Fn, cameraPosition, materialEnvIntensity, max, mix, normalWorld, positionWorld, smoothstep, texture, time, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { mulberry32 } from './world/hash.ts';

type Float = THREE.Node<'float'>;
type Vec2 = THREE.Node<'vec2'>;
type Vec3 = THREE.Node<'vec3'>;

/** The layer of what shows in the mirror: the land, trees, buildings, cars, sky and lights; not grass, roads or water. */
export const MIRRORED = 1;
/** Show `o` and all in it in the mirror. */
export const mirrorable = <T extends THREE.Object3D>(o: T): T => {
  o.traverse((c) => c.layers.enable(MIRRORED));
  return o;
};

// Water the last drawn frame showed, and how far off (m) it was.
const shown: { y: number; away: number }[] = [];
const local = new THREE.Vector3();
/**
 * Have the GPU say whether any of the water `mesh` shows (an occlusion query, read back a few frames late): only then is
 * the mirror drawn, for the nearest such water. Its level is the top of its box and its distance the box's, unless told.
 */
export function water(mesh: THREE.Mesh, level?: () => number, away?: () => number) {
  mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox!;
  mesh.occlusionTest = true;
  mesh.onBeforeRender = (renderer, _scene, camera) => {
    if ((renderer as unknown as THREE.WebGPURenderer).isOccluded(mesh)) return;
    local.setFromMatrixPosition(camera.matrixWorld).sub(mesh.getWorldPosition(new THREE.Vector3()));
    shown.push({ y: level ? level() : box.max.y, away: away ? away() : box.distanceToPoint(local) });
  };
}

const SCALE = 0.36; // of the screen's resolution
const WET = 0.22; // the same for a wet road, which blurs what it mirrors
const target = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType });
target.texture.name = 'mirror';
target.texture.generateMipmaps = true; // rougher surfaces read it blurred
target.texture.minFilter = THREE.LinearMipmapLinearFilter;
target.depthTexture = new THREE.DepthTexture(1, 1); // as the scene's own pass has, so both share their pipelines
const on = uniform(0); // 1 while the mirror is drawn
const level = uniform(0); // the height (m) it is drawn for
const seen = uniform(new THREE.Matrix4()); // world to the mirror's clip space

/**
 * What a surface reflects, for its material's envNode: the mirror's picture where that was drawn for about its level, else
 * `sky` (which also lights its colour). `share`: how much of a mirror it is, 0 to 1; `blur`: mip levels of blur.
 */
export function reflecting(sky: THREE.Node, share: Float | number = 1, blur: Float | number = 0): THREE.Node {
  return Fn((_: unknown, builder: THREE.NodeBuilder) => {
    const toward = (builder.context as { getUV?: (from: unknown, builder: unknown) => Vec3 }).getUV?.(null, builder);
    const around = vec3(sky as Vec3);
    if (!toward || (toward as unknown) === normalWorld) return around; // the light on the surface, not what it mirrors
    // Follow the reflected ray some way and find that point in the mirror's picture. On flat water any distance gives the
    // same place; on a ripple's slope the guess sets how far the picture is pulled about.
    const ray = vec3(toward.x, max(toward.y, 0.015), toward.z).normalize();
    const far = positionWorld.sub(cameraPosition).length();
    const p = seen.mul(vec4(positionWorld.add(ray.mul(far.mul(0.6).add(12))), 1)).toVar();
    const uv = p.xy.div(p.w).mul(vec2(0.5, -0.5)).add(0.5).clamp(0.002, 0.998);
    const picture = texture(target.texture, uv).level(vec3(blur as Float).x).rgb.div(materialEnvIntensity.max(0.01)); // the picture is not dimmed as the environment is
    return mix(around, picture, on.mul(share as Float).mul(smoothstep(2.2, 0.7, positionWorld.y.sub(level).abs())));
  })() as unknown as THREE.Node;
}

// Ripples: the slopes of a small tiling sea, 48 waves of random headings and whole periods, shorter ones lower. Read from a
// texture they fade by its mipmaps where they get too fine for the pixels, instead of beating into stripes as sines do.
const RIPPLES = 256;
const ripple = (() => {
  const random = mulberry32(5);
  const slope = new Float32Array(RIPPLES * RIPPLES * 2);
  const cosine = Float32Array.from({ length: RIPPLES }, (_, i) => Math.cos((i / RIPPLES) * 2 * Math.PI));
  for (let w = 0; w < 48; w++) {
    const heading = random() * Math.PI * 2;
    const k = 2 + 20 * random() ** 1.5;
    const [kx, kz] = [Math.round(Math.cos(heading) * k), Math.round(Math.sin(heading) * k)];
    const amp = 1 / Math.max(1, Math.hypot(kx, kz)) ** 0.9;
    const phase = Math.floor(random() * RIPPLES);
    for (let j = 0, at = 0; j < RIPPLES; j++) {
      for (let i = 0; i < RIPPLES; i++) {
        const c = cosine[(kx * i + kz * j + phase) & (RIPPLES - 1)] * amp;
        slope[at++] += kx * c;
        slope[at++] += kz * c;
      }
    }
  }
  const rms = Math.sqrt(slope.reduce((a, s) => a + s * s, 0) / slope.length);
  const data = new Uint8Array(RIPPLES * RIPPLES * 4);
  for (let i = 0; i < RIPPLES * RIPPLES; i++) for (let k = 0; k < 2; k++) data[i * 4 + k] = Math.max(0, Math.min(255, Math.round(128 + (slope[i * 2 + k] / rms) * 36)));
  const t = new THREE.DataTexture(data, RIPPLES, RIPPLES);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
})();

/**
 * How ripples tilt water at world (x, z) `p`: its slope along x and z, about 1 where it is steep (scale it to taste). Three
 * sizes slide over each other, so nothing repeats.
 */
export function ripples(at: Vec2): Vec2 {
  const layer = (metres: number, turn: number, vx: number, vz: number) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const q = vec2(at.x.mul(c).add(at.y.mul(s)), at.y.mul(c).sub(at.x.mul(s))).div(metres).add(vec2(time.mul(vx), time.mul(vz)));
    const v = texture(ripple, q).rg.sub(128 / 255).mul(255 / 72);
    return vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)));
  };
  return layer(61, 0.4, 0.011, 0.007).mul(0.5).add(layer(19, 1.9, -0.02, 0.013).mul(0.35)).add(layer(6.3, 4.1, 0.03, 0.041).mul(0.3));
}

/** The pass itself; `samples` as the scene's own pass has. */
export function createMirror(o: { renderer: THREE.WebGPURenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; light: THREE.DirectionalLight; samples: number }) {
  const { renderer, scene, camera, light } = o;
  target.samples = o.samples;
  const eye = new THREE.PerspectiveCamera();
  eye.matrixAutoUpdate = eye.matrixWorldAutoUpdate = false;
  eye.layers.set(MIRRORED);
  const flip = new THREE.Matrix4();
  const across = new THREE.Matrix4().makeScale(-1, 1, 1); // the mirror image, turned back into a proper view
  const up = new THREE.Vector3(0, 1, 0);
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  const size = new THREE.Vector2();
  return {
    /** Draw it, `dt` s after the last, as seen from where the camera is now: for a wet road at height `road` (null: dry), or
     * the nearest water in view if that is closer. It fades where it moves to another surface; with none, it rests. */
    draw(dt: number, road: number | null) {
      let want = road;
      let nearest = road === null ? Infinity : 10;
      for (const { y, away } of shown) if (away < nearest) [want, nearest] = [y, away];
      shown.length = 0;
      const same = want !== null && (on.value === 0 || Math.abs(want - level.value) < 1.5);
      on.value = Math.min(1, Math.max(0, on.value + (same ? dt : -dt) * 4));
      if (same) level.value = want!;
      if (on.value === 0) return;
      const y = level.value;
      renderer.getDrawingBufferSize(size).multiplyScalar(y === road ? WET : SCALE).round();
      if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
      camera.updateMatrixWorld();
      flip.makeScale(1, -1, 1).elements[13] = 2 * y;
      eye.matrixWorld.multiplyMatrices(flip, camera.matrixWorld).multiply(across);
      eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
      eye.coordinateSystem = camera.coordinateSystem;
      [eye.near, eye.far] = [camera.near, camera.far];
      // Nothing under the surface may show: the near plane laid along it (Lengyel, "Oblique View Frustum Depth Projection
      // and Clipping"), a touch lower, so no gap opens at the shore.
      eye.projectionMatrix.copy(camera.projectionMatrix);
      const e = eye.projectionMatrix.elements;
      plane.set(up, -(y - 0.15)).applyMatrix4(eye.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
      clip.multiplyScalar(1 / clip.dot(q));
      const gpu = eye.coordinateSystem === THREE.WebGPUCoordinateSystem;
      [e[2], e[6], e[10], e[14]] = [clip.x, clip.y, clip.z + (gpu ? 0 : 1), clip.w];
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      seen.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
      const was = light.shadow.autoUpdate;
      // The last frame's shadows do, unless their map is about to change size (pafe/): three rebinds what uses it only in
      // the first pass after that, so it has to change here.
      light.shadow.autoUpdate = !!light.shadow.map && light.shadow.map.width !== light.shadow.mapSize.width;
      renderer.setRenderTarget(target);
      renderer.render(scene, eye);
      renderer.setRenderTarget(null);
      light.shadow.autoUpdate = was;
    },
    target,
  };
}
