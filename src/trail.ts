// What the car's tyres throw up: dust off dry earth, sand and salt, spray off a wet road and wet salt. A ring of puffs in one draw: each is
// written once, as it leaves the wheel, and the shader does the rest from how long ago that was.
import * as THREE from 'three/webgpu';
import { attribute, cameraWorldMatrix, float, mix, smoothstep, step, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { night } from './daylight.ts';
import { noise2 } from './noise.ts';

const PUFFS = 72;
const LIFE = 1.5; // s
const FASTEST = 1 / 44; // s between puffs at the least, so the ring outlasts them

/** What there is to throw up. */
export type Loose = 'earth' | 'sand' | 'salt' | 'water';
const KIND: Record<Loose, number> = { earth: 0, sand: 1, salt: 1.3, water: 2 };

const clock = uniform(0);
const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
{
  const at = attribute('iAt', 'vec4'); // where it left the wheel, and when
  const go = attribute('iGo', 'vec4'); // m/s along x and z, its kind, a number of its own
  const p = attribute('position', 'vec3');
  const age = clock.sub(at.w).toVar();
  const life = age.div(LIFE).clamp(0, 1).toVar();
  const water = step(1.5, go.z).toVar();
  const size = age.mul(mix(float(2.1), float(1), water)).add(0.28).mul(go.w.mul(0.6).add(0.7));
  const slow = age.sub(age.mul(age).mul(0.33)); // the air holds it back
  const up = mix(age.mul(0.75), age.mul(1.5).sub(age.mul(age).mul(1.3)).max(0), water).add(size.mul(0.45));
  material.positionNode = at.xyz.add(vec3(go.x.mul(slow), up, go.y.mul(slow))).add(cameraWorldMatrix.mul(vec4(p.xy.mul(size), 0, 0)).xyz);
  const spot = varying(p.xy);
  const billow = noise2(spot.mul(0.9).add(varying(vec2(go.w.mul(37), age.mul(0.25))))).mul(0.6).add(0.7);
  const dust = mix(vec3(0.68, 0.44, 0.31), mix(vec3(0.82, 0.69, 0.5), vec3(0.86, 0.85, 0.82), step(1.2, go.z)), step(0.5, go.z));
  material.colorNode = varying(mix(dust, vec3(0.78, 0.82, 0.86), water)).mul(mix(float(1), float(0.03), night));
  material.opacityNode = smoothstep(1, 0.1, spot.length()).mul(billow).mul(varying(smoothstep(0, 0.06, life).mul(life.oneMinus().pow(1.7)).mul(mix(float(0.5), float(0.3), water)))).clamp(0, 1);
}

export function createTrail() {
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  geometry.setIndex(quad.index);
  geometry.setAttribute('position', quad.getAttribute('position'));
  const [at, go] = ['iAt', 'iGo'].map((name) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, a);
    return a;
  });
  for (let k = 0; k < PUFFS; k++) at.setW(k, -99);
  geometry.instanceCount = PUFFS;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.name = 'trail';
  const wheel = new THREE.Vector3();
  let [next, last, wait] = [0, -99, 0];
  return {
    mesh,
    /** Once a frame: what lies `loose` under `car`, going at `v` m/s, and how much of it (0–1). */
    update(dt: number, car: THREE.Object3D, v: number, loose: Loose | null, much: number) {
      clock.value += dt;
      wait -= dt;
      const pace = Math.abs(v);
      if (loose && much > 0.05 && pace > 4 && wait <= 0) {
        wait = Math.max(FASTEST, 0.6 / pace);
        const way = Math.sign(v);
        wheel.set((next % 2 ? 0.72 : -0.72) + (Math.random() - 0.5) * 0.3, -0.68, -1.5 * way).applyMatrix4(car.matrixWorld);
        const forward = new THREE.Vector3(0, 0, 1).transformDirection(car.matrixWorld);
        const keep = (loose === 'water' ? 0.35 : 0.16) * v; // of the car's own speed
        at.setXYZW(next, wheel.x, wheel.y, wheel.z, clock.value);
        go.setXYZW(next, forward.x * keep + (Math.random() - 0.5) * 1.6, forward.z * keep + (Math.random() - 0.5) * 1.6, KIND[loose], Math.random() * 0.4 + 0.6 * Math.min(1, much * (0.2 + pace / 30)));
        for (const a of [at, go]) {
          a.addUpdateRange(next * 4, 4);
          a.needsUpdate = true;
        }
        next = (next + 1) % PUFFS;
        last = clock.value;
      }
      mesh.visible = clock.value - last < LIFE;
    },
    /** The floating origin moves by (sx, sz). */
    shift(sx: number, sz: number) {
      for (let k = 0; k < PUFFS; k++) at.setXYZ(k, at.getX(k) - sx, at.getY(k), at.getZ(k) - sz);
      at.clearUpdateRanges();
      at.needsUpdate = true;
    },
  };
}
