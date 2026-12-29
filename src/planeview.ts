// The planes as drawn (planes.ts flies them). High ones are too far off for the scene's fog and its far plane, so they and
// their trails are laid on a dome round the camera, behind the clouds. The one that lands is a model at its own size.
// Its model (public/planes) is image-to-3D from a studio shot, both in art-src/planes.
import * as THREE from 'three/webgpu';
import { attribute, float, fract, length, min, smoothstep, step, time, uv, vec3, vertexColor } from 'three/tsl';
import { night } from './daylight.ts';
import { mirrorable } from './mirror.ts';
import { GEAR, HIGH, type createPlanes } from './planes.ts';
import { box, painted } from './police.ts';
import { loadModel } from './props.ts';
import { cover, mist } from './weather.ts';

const DOME = 2900; // m: just inside the clouds' (daylight.ts)
const LINKS = 40; // pieces to a trail
const TRAIL = 62_000; // m long
const SLOTS = 2;

const LONG = 40; // m, nose to tail (and tip to tip)
let jet: Awaited<ReturnType<typeof loadModel>> | null = null;
/** Fetch the airliner. Before any is made; without it there are none to see. */
export async function loadJet() {
  jet = await loadModel('/planes/classic.glb').catch(() => null);
  if (!jet) return;
  // The model's −x wing is swept less than its other: slide it back to match, further out by more (not the tailplane).
  const p = jet.geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (p.getX(i) < -0.05 && p.getZ(i) > -0.3) p.setZ(i, p.getZ(i) + (p.getX(i) + 0.05) * 0.21);
  // Its wheels GEAR under its middle, the main ones just behind it.
  jet.geometry.scale(LONG, LONG, LONG);
  jet.geometry.computeBoundingBox();
  jet.geometry.translate(0, -GEAR - jet.geometry.boundingBox!.min.y, -1);
  jet.geometry.computeBoundingSphere();
}

// What glows: cabin windows at night, red and green wingtips, white strobes that flash (the only whites here).
const lit = new THREE.MeshStandardNodeMaterial({ color: 0x10141a, roughness: 0.3 });
{
  const c = vertexColor();
  const white = step(0.95, min(c.r, min(c.g, c.b)));
  const flash = step(fract(time.mul(0.85)), 0.07).mul(30);
  const window = step(0.5, c.g).mul(step(0.3, c.r)).mul(white.oneMinus());
  lit.emissiveNode = c.mul(white.mul(flash).add(white.oneMinus().mul(night.mul(window.mul(-4).add(6)).add(window.oneMinus().mul(1.5)))));
}
// The landing lights' glare.
const glare = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
{
  const d = length(uv().sub(0.5)).mul(2);
  glare.colorNode = vec3(1, 0.95, 0.84).mul(night.mul(9).add(5));
  glare.opacityNode = smoothstep(1, 0, d).pow(3);
}

/** The airliner, +z forward, wheels down. */
export function airliner() {
  const group = new THREE.Group();
  if (!jet) return group;
  const hull = new THREE.Mesh(jet.geometry, jet.material);
  hull.castShadow = true;
  const lamps: [THREE.BufferGeometry, number][] = [
    [box(0.4, 0.25, 0.6, 19.8, 0.35, -3.4), 0xff1408], // left, as it flies: +x
    [box(0.4, 0.25, 0.6, -19.8, 0.35, -3.4), 0x04ff48],
    [box(0.3, 0.3, 0.5, 19.8, 0.35, -4.4), 0xffffff],
    [box(0.3, 0.3, 0.5, -19.8, 0.35, -4.4), 0xffffff],
    [box(0.35, 0.25, 0.4, 0, 1.55, 1), 0xff1408],
    [box(0.35, 0.25, 0.4, 0, -2.6, 1), 0xff1408],
  ];
  for (const s of [1, -1]) for (let z = -10.4; z < 12.6; z += 1.06) lamps.push([box(0.05, 0.36, 0.24, s * 1.97, 0.3, z), 0xffd9a0]);
  group.add(hull, new THREE.Mesh(painted(lamps), lit));
  for (const [x, y, z, size] of [[2.7, -1.4, 5.8, 5], [-2.7, -1.4, 5.8, 5], [0, -3.2, 15.1, 3.4]]) {
    const s = new THREE.Sprite(glare);
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    group.add(s);
  }
  return group;
}

export function createPlaneView(scene: THREE.Scene, planes: ReturnType<typeof createPlanes>, light: THREE.DirectionalLight) {
  // Each slot: a strip of LINKS pieces for the trail, and a quad for the plane at its head.
  const verts = SLOTS * (LINKS + 1) * 2 + SLOTS * 4;
  const position = new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const tone = new THREE.BufferAttribute(new Float32Array(verts * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const edge = new THREE.BufferAttribute(new Float32Array(verts * 2), 2); // across a trail −1 to 1; across a plane's dot in both
  const index: number[] = [];
  const dots = SLOTS * (LINKS + 1) * 2;
  for (let s = 0; s < SLOTS; s++) {
    const first = s * (LINKS + 1) * 2;
    for (let i = 0; i <= LINKS; i++) for (const k of [0, 1]) edge.setXY(first + i * 2 + k, k * 2 - 1, 0);
    for (let i = 0; i < LINKS; i++) index.push(...[0, 1, 2, 2, 1, 3].map((k) => first + i * 2 + k));
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, y], k) => edge.setXY(dots + s * 4 + k, x, y));
    index.push(...[0, 1, 2, 2, 1, 3].map((k) => dots + s * 4 + k));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('tone', tone);
  geometry.setAttribute('edge', edge);
  geometry.setIndex(index);
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const paint = attribute('tone', 'vec4');
  material.colorNode = paint.rgb;
  material.opacityNode = paint.a.mul(smoothstep(float(1), float(0.15), length(attribute('edge', 'vec2'))));
  const sky = mirrorable(new THREE.Mesh(geometry, material));
  sky.frustumCulled = false;
  sky.renderOrder = -0.9; // after the stars, before the clouds (daylight.ts)
  sky.visible = false;
  const low = mirrorable(airliner());
  low.visible = false;
  scene.add(sky, low);
  const [v, along, across, up] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let clock = 0;

  /** Where world point (x, HIGH, z) shows on the dome, as an offset from the eye; returns how far off it really is. */
  const dome = (x: number, z: number, eye: THREE.Vector3, origin: { x: number; z: number }) => {
    v.set(x - origin.x - eye.x, HIGH - eye.y, z - origin.z - eye.z);
    const far = v.length();
    v.multiplyScalar(DOME / far);
    return far;
  };

  return {
    sky,
    low,
    /** Copies to compile their shaders with during the warm-up. */
    warmers: () => [Object.assign(low.clone(), { visible: true }), Object.assign(new THREE.Mesh(geometry, material), { frustumCulled: false })],
    /** Place them, `dt` s on, for a camera at local `eye`; `origin` is the floating origin. */
    update(dt: number, eye: THREE.Vector3, origin: { x: number; z: number }) {
      clock += dt;
      const p = planes.low;
      low.visible = !!p;
      if (p) {
        low.position.set(p.x - origin.x, p.y, p.z - origin.z);
        low.rotation.set(-p.pitch, p.yaw, Math.sin(clock * 0.6) * 0.012, 'YXZ');
      }
      // Under cloud and in mist the sky is shut.
      const clear = (1 - THREE.MathUtils.smoothstep(cover.value, 0.35, 0.8)) * (1 - THREE.MathUtils.smoothstep(mist.value, 0.1, 0.5));
      sky.visible = planes.high.length > 0 && clear > 0.01;
      if (!sky.visible) return;
      sky.position.copy(eye);
      const day = 1 - night.value;
      const { r, g, b } = light.color;
      for (let s = 0; s < SLOTS; s++) {
        const h = planes.high[s];
        const first = s * (LINKS + 1) * 2;
        const fade = h ? clear * THREE.MathUtils.smoothstep(h.t, 0, 12) * (1 - THREE.MathUtils.smoothstep(h.t, h.life - 25, h.life)) : 0;
        if (fade === 0 || !h) {
          for (let i = 0; i < (LINKS + 1) * 2; i++) position.setXYZ(first + i, 0, 0, 0);
          for (let k = 0; k < 4; k++) position.setXYZ(dots + s * 4 + k, 0, 0, 0);
          continue;
        }
        along.set(h.dx, 0, h.dz);
        for (let i = 0; i <= LINKS; i++) {
          const back = 110 * (TRAIL / 110) ** (i / LINKS); // m behind the plane: closer together near it
          const far = dome(h.x - h.dx * back, h.z - h.dz * back, eye, origin);
          across.crossVectors(v, along).normalize();
          // It widens as it ages; never thinner than the pixels can show, only fainter.
          const wide = Math.min(260, 20 + back * 0.006) / far;
          const half = Math.max(wide, 0.0006) * DOME;
          const age = back / TRAIL;
          const ragged = 0.8 + 0.2 * Math.sin(back * 0.0021 + h.a * 50) * Math.sin(back * 0.00083 + h.a * 90);
          const a = fade * day * Math.min(1, (wide / 0.0006) ** 0.5) * (1 - age) ** 1.3 * 0.8 * (age > 0.05 ? ragged : 1) * Math.min(1, i / 2);
          for (const k of [0, 1]) {
            const e = (k * 2 - 1) * half;
            position.setXYZ(first + i * 2 + k, v.x + across.x * e, v.y + across.y * e, v.z + across.z * e);
            tone.setXYZW(first + i * 2 + k, r * 1.9, g * 1.9, b * 1.9, a);
          }
        }
        // The plane itself: a glint by day; at night a steady light, a red one that beats and a double white flash.
        const far = dome(h.x, h.z, eye, origin);
        across.crossVectors(v, along).normalize();
        up.crossVectors(across, v).normalize();
        const t = (clock + h.a * 9) % 1.3;
        const flash = t < 0.09 || (t > 0.2 && t < 0.29);
        const red = !flash && t > 0.7 && t < 0.95;
        const half = Math.max(34 / far, 0.001) * DOME * (1 + night.value * (flash ? 3.5 : 1.3));
        const [cr, cg, cb] = flash ? [26, 26, 28] : red ? [14, 1.2, 0.8] : [3.2, 2.9, 2.3];
        for (let k = 0; k < 4; k++) {
          const [x, y] = [(k % 2) * 2 - 1, k < 2 ? -1 : 1];
          const n = dots + s * 4 + k;
          position.setXYZ(n, v.x + (across.x * x + up.x * y) * half, v.y + (across.y * x + up.y * y) * half, v.z + (across.z * x + up.z * y) * half);
          tone.setXYZW(n, r * 2.4 * day + cr * night.value, g * 2.4 * day + cg * night.value, b * 2.4 * day + cb * night.value, fade);
        }
      }
      position.needsUpdate = tone.needsUpdate = true;
    },
  };
}
