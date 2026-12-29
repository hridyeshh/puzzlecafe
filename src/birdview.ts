// The birds as drawn (birds.ts flies them): every one in a single instanced draw, its wings beating in the vertex shader.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, cos, cross, mix, normalLocal, positionLocal, sin, smoothstep, transformNormalToView, vec2, vec3 } from 'three/tsl';
import { KINDS, MOST, type createBirds } from './birds.ts';
import { mirrorable } from './mirror.ts';

const LARGER = 2; // than life: at its own size a pigeon 30 m off is nine pixels, and lost against the hillside
const WRIST = 0.24; // of the span, from the middle to where a wing bends; it is 0.5 long

/** A bird 1 across its wings, +z forward: a body of rings, a fan of a tail, two wings of two panels. `part`: 1 on a wing, and its darkness. */
function shape() {
  const pos: number[] = [];
  const part: number[] = [];
  const tri = (a: number[], b: number[], c: number[], wing: number, dark: number[]) => {
    pos.push(...a, ...b, ...c);
    for (const d of dark) part.push(wing, d);
  };
  const SIDES = 6;
  const rings = [[0.33, 0.004], [0.27, 0.014], [0.25, 0.038], [0.2, 0.046], [0.14, 0.045], [0.02, 0.074], [-0.12, 0.052], [-0.22, 0.018]]; // z, radius
  const at = ([z, r]: number[], k: number) => {
    const a = ((k % SIDES) / SIDES) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r + (z > 0.1 ? 0.022 : 0), z];
  };
  for (let i = 0; i + 1 < rings.length; i++) {
    const dark = i < 2 ? [0.7, 0.7, 0.7] : [0, 0, 0]; // the beak
    for (let k = 0; k < SIDES; k++) {
      const [a, b, c, d] = [at(rings[i], k), at(rings[i], k + 1), at(rings[i + 1], k), at(rings[i + 1], k + 1)];
      tri(a, c, b, 0, dark);
      tri(b, c, d, 0, dark);
    }
  }
  tri([0, 0.01, -0.16], [-0.055, 0.005, -0.38], [0.055, 0.005, -0.38], 0, [0.1, 0.45, 0.45]);
  for (const s of [1, -1]) {
    const [front, back] = [[s * 0.03, 0.03, 0.11], [s * 0.03, 0.03, -0.09]];
    const [wristF, wristB] = [[s * WRIST, 0.03, 0.14], [s * WRIST, 0.03, -0.06]];
    const [tip, trail] = [[s * 0.5, 0.03, -0.03], [s * 0.38, 0.03, -0.08]];
    tri(front, back, wristF, 1, [0, 0, 0]);
    tri(wristF, back, wristB, 1, [0, 0, 0]);
    tri(wristF, wristB, trail, 1, [0, 0, 0.35]);
    tri(wristF, trail, tip, 1, [0, 0.35, 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 2));
  g.computeVertexNormals();
  return g;
}

const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.85 });
{
  const at = attribute('bAt', 'vec4'); // x, y, z (local), span (m)
  const turn = attribute('bTurn', 'vec4'); // a quaternion
  const look = attribute('bLook', 'vec4'); // wings open (0–1), how hard they beat (0–1), the beat's phase, how dark they are
  const part = attribute('part', 'vec2');
  const spin = (v: THREE.Node<'vec3'>) => v.add(cross(turn.xyz, cross(turn.xyz, v).add(v.mul(turn.w))).mul(2));
  material.positionNode = Fn(() => {
    const p = positionLocal;
    const out = abs(p.x).toVar(); // along the wing
    // Shoulder and wrist: the wrist lags, so the wing whips. Held still they are a little raised.
    const shoulder = sin(look.z).mul(look.y).mul(0.95).add(0.1).toVar();
    const wrist = shoulder.add(sin(look.z.sub(1)).mul(look.y).mul(0.75)).sub(0.12).toVar();
    const inner = out.min(WRIST).toVar();
    const outer = out.sub(WRIST).max(0).toVar();
    const spread = vec2(cos(shoulder).mul(inner).add(cos(wrist).mul(outer)), sin(shoulder).mul(inner).add(sin(wrist).mul(outer)));
    // Shut, a wing lies along the back.
    const shut = vec3(out.mul(0.1).add(0.045), p.y.add(0.012), p.z.mul(0.8).sub(out.mul(0.42)));
    const flown = vec3(spread.x, p.y.add(spread.y), p.z);
    const wing = mix(shut, flown, look.x).mul(vec3(p.x.sign(), 1, 1));
    normalLocal.assign(spin(mix(normalLocal, vec3(0, 1, 0), part.x)));
    return spin(mix(p, wing, part.x)).mul(at.w).add(at.xyz);
  })();
  material.normalNode = transformNormalToView(normalLocal); // not turned over on a wing's underside: feathers let light through
  const tint = attribute('bTint', 'vec3');
  material.colorNode = tint.mul(part.x.mul(look.w).oneMinus()).mul(smoothstep(0, 1, part.y).mul(-0.82).add(1));
}

export function createBirdView(scene: THREE.Scene, birds: ReturnType<typeof createBirds>) {
  const geometry = new THREE.InstancedBufferGeometry();
  const base = shape();
  for (const name of ['position', 'normal', 'part']) geometry.setAttribute(name, base.getAttribute(name));
  const [at, turn, look, tint] = ([['bAt', 4], ['bTurn', 4], ['bLook', 4], ['bTint', 3]] as const).map(([name, size]) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(MOST * size), size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, a);
    return a;
  });
  geometry.instanceCount = 0;
  const mesh = mirrorable(new THREE.Mesh(geometry, material));
  mesh.frustumCulled = false; // placed in the shader
  mesh.castShadow = true;
  mesh.visible = false;
  scene.add(mesh);
  const [q, e] = [new THREE.Quaternion(), new THREE.Euler()];
  const tints = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, new THREE.Color(v.tint)]));
  return {
    mesh,
    /** Place them as they fly; `origin` is the floating origin. */
    update(origin: { x: number; z: number }) {
      let n = 0;
      for (const f of birds.flocks) {
        const { span, wing } = KINDS[f.kind];
        const c = tints[f.kind];
        for (const b of f.birds) {
          if (n === MOST) break;
          const size = LARGER * span * f.grow * (0.92 + 0.16 * b.a);
          // Standing on its (unseen) legs, or floating.
          const lift = f.on === 'road' ? 0.13 * LARGER * span * (1 - b.open) : 0.03 * LARGER * span;
          at.setXYZW(n, b.x - origin.x, b.y + lift, b.z - origin.z, size);
          q.setFromEuler(e.set(b.pitch, b.yaw, b.bank, 'YXZ'));
          turn.setXYZW(n, q.x, q.y, q.z, q.w);
          look.setXYZW(n, b.open, b.beat, b.phase, wing);
          const shade = f.kind === 'pigeon' ? (b.a < 0.3 ? 0.3 : 0.75 + 0.35 * b.a) : 0.88 + 0.2 * b.a; // pigeons come in all greys
          tint.setXYZ(n, c.r * shade, c.g * shade, c.b * shade);
          n++;
        }
      }
      mesh.visible = n > 0;
      geometry.instanceCount = n;
      if (n) for (const a of [at, turn, look, tint]) a.needsUpdate = true;
    },
  };
}
