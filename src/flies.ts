// The small lives of the country: butterflies over its grass by day, fireflies in it after dark. One draw each: every one
// wanders about a home of its own near the camera, and finds another ahead when that has fallen behind.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraWorldMatrix, cos, fract, mix, sin, smoothstep, step, time, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { type Ground, newGround } from './grass.ts';

type Vec3 = THREE.Node<'vec3'>;
type Float = THREE.Node<'float'>;
const [NEAR, FAR] = [30, 46]; // m from the camera to the farthest homes: a butterfly's, a firefly's
const LOOKS = 5; // homes looked over a frame
const eye = uniform(new THREE.Vector3());

/** Where one is by now about its home, `t` s into its wandering: loops that never quite repeat, `wide` m across. */
const wander = (t: Float, own: Float, wide: number): Vec3 => {
  const p = own.mul(90);
  return vec3(sin(t.mul(0.37).add(p)).add(sin(t.mul(0.91).add(p.mul(1.7))).mul(0.45)).mul(wide), sin(t.mul(0.53).add(p.mul(2.3))).mul(0.4).add(sin(t.mul(2.1).add(p)).mul(0.14)), cos(t.mul(0.43).add(p.mul(1.3))).add(sin(t.mul(1.13).add(p.mul(2.9))).mul(0.4)).mul(wide));
};
/** All of `at` about its home (iAt: x, y, z and its own number, below 0 for one with no home), 0 far from the camera. */
const near = (place: Vec3, reach: number): Float => smoothstep(reach, reach * 0.7, place.sub(eye).length());

const wings = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.8 });
{
  const at = attribute('iAt', 'vec4');
  const p = attribute('position', 'vec3'); // a wing to either side in x (0–1 from the body out), its front toward +z
  const own = at.w.abs();
  const pace = own.mul(0.5).add(1.1);
  const t = time.mul(pace);
  const place = at.xyz.add(wander(t, own, 1.9)).add(vec3(0, 0.95, 0)).toVar();
  const way = wander(t.add(0.12), own, 1.9).sub(wander(t, own, 1.9));
  const [s, c] = [way.x.div(way.xz.length().max(0.001)), way.z.div(way.xz.length().max(0.001))];
  // Beats in bursts, and glides between them with its wings held up a little.
  const beat = sin(time.mul(own.mul(8).add(17)).add(own.mul(50))).mul(smoothstep(-0.5, 0.1, sin(time.mul(1.3).add(own.mul(70))))).mul(0.95).add(0.5);
  const size = own.mul(0.05).add(0.075).mul(near(place, NEAR)).mul(step(0, at.w));
  const v = vec3(p.x.mul(cos(beat)), p.x.abs().mul(sin(beat)), p.z).mul(size);
  wings.positionNode = place.add(vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))));
  const out = varying(vec2(abs(p.x), p.z));
  const kind = varying(fract(own.mul(17)));
  const pick = (n: number) => step(n / 5, kind);
  // A white, a yellow, a tiger's orange, a blue and a rose, their wings edged dark, with pale spots along the edge.
  const hue = mix(mix(mix(mix(vec3(0.86, 0.85, 0.78), vec3(0.88, 0.72, 0.12), pick(1)), vec3(0.82, 0.3, 0.05), pick(2)), vec3(0.12, 0.34, 0.72), pick(3)), vec3(0.62, 0.12, 0.16), pick(4));
  const edge = smoothstep(0.62, 0.8, out.x.add(abs(out.y).mul(0.18)));
  const spots = smoothstep(0.35, 0.6, sin(out.y.mul(21)).mul(0.5).add(0.5)).mul(smoothstep(0.78, 0.84, out.x)).mul(smoothstep(0.97, 0.9, out.x));
  wings.colorNode = mix(mix(hue, vec3(0.03, 0.025, 0.025), edge), vec3(0.85, 0.83, 0.75), spots.mul(0.9));
  wings.normalNode = varying(vec3(0, 1, 0)).transformDirection(cameraWorldMatrix.transpose()); // lit from above, however they beat
}
const sparks = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
{
  const at = attribute('iAt', 'vec4');
  const p = attribute('position', 'vec3');
  const own = at.w.abs();
  const t = time.mul(0.55);
  const place = at.xyz.add(wander(t, own, 1.5)).add(vec3(0, own.mul(1.7).add(0.7), 0)).toVar();
  // A glow that swells and goes, a few seconds apart: those of one part of a wood keep nearly the same time.
  const beat = fract(time.mul(0.31).add(sin(at.x.mul(0.09)).add(sin(at.z.mul(0.11))).mul(0.12)).add(own.mul(0.35)));
  const lit = smoothstep(0, 0.07, beat).mul(smoothstep(0.34, 0.1, beat)).mul(near(place, FAR)).mul(step(0, at.w));
  const size = lit.mul(0.11).add(0.05).mul(step(0.01, lit));
  sparks.positionNode = place.add(cameraWorldMatrix.mul(vec4(p.xy.mul(size), 0, 0)).xyz);
  const fall = varying(p.xy).length().oneMinus().max(0).toVar();
  sparks.colorNode = vec3(0.62, 1, 0.16).mul(fall.pow(5).mul(5).add(fall.mul(fall).mul(0.45))).mul(varying(lit));
}

/** 0–1: not up where it is cold even in summer. */
const low = (g: Ground) => Math.min(1, Math.max(0, (420 - g.y) / 120));

/** Four triangles: a fore and a hind wing on either side. */
function wingShape(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const side = (q: number) => [[0, 0, 0.35], [q, 0, 0.95], [q * 0.92, 0, 0.02], [0, 0, 0.2], [q * 0.8, 0, -0.05], [q * 0.55, 0, -0.85]].flat();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...side(1), ...side(-1)], 3));
  return g;
}

/** `n` of a kind, within `reach` m of the camera; `suits`: how likely one is to live on such ground. */
function swarm(name: string, n: number, reach: number, shape: THREE.BufferGeometry, material: THREE.Material, suits: (g: Ground) => number) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(shape.index);
  geometry.setAttribute('position', shape.getAttribute('position'));
  const at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(1e6), 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('iAt', at);
  geometry.instanceCount = n;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = mesh.visible = false;
  mesh.matrixAutoUpdate = false;
  mesh.name = name;
  return { mesh, at, n, reach, suits, next: 0 };
}

/** `ground`: what grows at world (x, z), false where it is not known (streaming.ts). */
export function createFlies(ground: (x: number, z: number, out: Ground) => boolean, origin: { x: number; z: number }) {
  const swarms = [
    swarm('butterflies', 34, NEAR, wingShape(), wings, (g) => g.grow * low(g) * (1 - g.arid) * g.open * (1 - 0.6 * g.wood) * (g.crop ? 0.5 : 1)),
    swarm('fireflies', 320, FAR, new THREE.PlaneGeometry(2, 2), sparks, (g) => (0.35 + 1.3 * g.wood) * Math.max(g.grow, g.wood) * low(g) * (1 - g.arid) * (1 - g.verge) * (g.strand > 0.55 ? 0 : 1)),
  ];
  const here = newGround();
  return {
    meshes: swarms.map((s) => s.mesh),
    /** Once a frame, the camera at local (x, y, z): whether butterflies and fireflies are about. */
    update(x: number, y: number, z: number, about: [butterflies: boolean, fireflies: boolean]) {
      eye.value.set(x, y, z);
      for (const [k, s] of swarms.entries()) {
        s.mesh.visible = about[k];
        if (!about[k]) continue;
        s.at.clearUpdateRanges();
        for (let look = 0; look < LOOKS * (k + 1); look++) {
          const i = s.next;
          s.next = (s.next + 1) % s.n;
          const [ox, oz] = [s.at.getX(i) - x, s.at.getZ(i) - z];
          const off = Math.hypot(ox, oz);
          if (off < s.reach) continue;
          // One left behind goes across to the edge of sight ahead, too small there to be seen coming; at first, anywhere.
          const first = off > 1.7 * s.reach;
          const a = first ? Math.random() * Math.PI * 2 : Math.atan2(-oz, -ox) + Math.random() - 0.5;
          const r = s.reach * (first ? Math.sqrt(Math.random()) : 0.985);
          const [hx, hz] = [x + Math.cos(a) * r, z + Math.sin(a) * r];
          if (!ground(hx + origin.x, hz + origin.z, here)) continue;
          s.at.setXYZW(i, hx, here.y, hz, Math.random() < s.suits(here) ? Math.random() : -1);
          s.at.addUpdateRange(i * 4, 4);
          s.at.needsUpdate = true;
        }
      }
    },
    /** The floating origin moves by (sx, sz). */
    shift(sx: number, sz: number) {
      for (const { at, n } of swarms) {
        for (let k = 0; k < n; k++) at.setXYZ(k, at.getX(k) - sx, at.getY(k), at.getZ(k) - sz);
        at.clearUpdateRanges();
        at.needsUpdate = true;
      }
    },
  };
}
