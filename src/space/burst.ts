// What a great star leaves: the cloud of its wreck, threads of gas flying apart, and in the middle a dead star that turns
// with two beams. Both are drawn over the far sky. A beam cannot be seen from the side in empty space, and these are radio
// waves and X-rays: they are drawn so that you know where they are.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, acos, atan, cos, cubeTexture, dot, exp, float, fract, int, max, mix, positionWorld, select, sin, smoothstep, sqrt, uniform, vec3 } from 'three/tsl';
import { noise3 } from './noise3.ts';

type F = THREE.Node<'float'>;
const BOX = new THREE.BoxGeometry(2e6, 2e6, 2e6);
function round(colour: THREE.Node) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending });
  m.colorNode = colour as never;
  const mesh = new THREE.Mesh(BOX, m);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

export const WIDE = 0.075; // radians from the middle of a beam to where it is e times weaker
/** Two beams out of a star at `star` (from the eye, thousands of km), along `magnet`, which goes round `axis`. */
export function createBeams() {
  const U = {
    star: uniform(new THREE.Vector3(0, 0, 50)), axis: uniform(new THREE.Vector3(0, 1, 0)), magnet: uniform(new THREE.Vector3(1, 0, 0)), lean: uniform(1),
    blur: uniform(0), // 0–1: it turns too fast to follow, and is seen as the two cones its beams go round
    gain: uniform(1), flash: uniform(0),
  };
  const mesh = round(Fn(() => {
    const d = positionWorld.normalize().toVar();
    // Where on the ray it is nearest the star, and which way that is from the star: seen from there, the ray goes along a
    // great circle, from the way to the eye to the way it goes.
    const tc = dot(d, U.star).toVar();
    const foot = d.mul(tc).sub(U.star).toVar();
    const D = foot.length().max(1e-4).toVar();
    const n = foot.div(D).toVar();
    const from = atan(tc.negate(), D).toVar();
    /** How bright what is at `a` along that circle is: a beam thins as it goes. */
    const there = (a: F) => smoothstep(from.sub(0.02), from.add(0.05), a).mul(smoothstep(Math.PI / 2, Math.PI / 2 - 0.06, a)).mul(sqrt(cos(a).max(0.02).div(D)));
    const sum = float(0).toVar();
    If(U.blur.lessThan(0.995), () => {
      for (const way of [1, -1]) {
        const [x, y] = [dot(n, U.magnet).mul(way).toVar(), dot(d, U.magnet).mul(way).toVar()];
        const off = acos(sqrt(x.mul(x).add(y.mul(y))).min(1)).div(WIDE).toVar();
        sum.addAssign(exp(off.mul(off).negate()).add(exp(off.mul(off).mul(-0.14)).mul(0.13)).mul(there(atan(y, x))).mul(U.blur.oneMinus()));
      }
    });
    If(U.blur.greaterThan(0.005), () => {
      const [x, y] = [dot(n, U.axis).toVar(), dot(d, U.axis).toVar()];
      const A = sqrt(x.mul(x).add(y.mul(y))).max(1e-4).toVar();
      const mid = atan(y, x).toVar();
      for (const way of [1, -1]) {
        const c = cos(U.lean).mul(way).div(A).toVar();
        const turn = acos(c.clamp(-1, 1)).toVar();
        // Past the rim it does not end at once.
        const rim = exp(max(c.abs().sub(1), 0).mul(-16)).toVar();
        const rate = A.mul(sin(turn).abs()).div(sin(U.lean)).max(0.24).toVar();
        for (const side of [1, -1]) {
          const a = mid.add(turn.mul(side)).toVar();
          a.assign(a.sub(select(a.greaterThan(Math.PI), float(Math.PI * 2), float(0))).add(select(a.lessThan(-Math.PI), float(Math.PI * 2), float(0))));
          sum.addAssign(there(a).mul(rim).div(rate).mul(U.blur).mul(0.13));
        }
      }
    });
    return vec3(0.5, 0.62, 1).mul(sum.mul(U.gain)).add(vec3(0.6, 0.72, 1).mul(U.flash));
  })());
  return { mesh, U };
}

/** The wreck: `eye` is where the eye is, from its middle, in its own widths. */
export function createWreck() {
  const U = {
    eye: uniform(new THREE.Vector3()), gain: uniform(1), seed: uniform(0),
    young: uniform(0), // 1: a year or two old, close and glowing all through; 0: threads and empty rooms
  };
  const STEPS = 20;
  const mesh = round(Fn(() => {
    const d = positionWorld.normalize().toVar();
    const b = dot(U.eye, d).toVar();
    const q = b.mul(b).sub(dot(U.eye, U.eye).sub(1)).toVar();
    const light = vec3(0).toVar();
    If(q.greaterThan(0), () => {
      const root = sqrt(q).toVar();
      const [t0, t1] = [b.negate().sub(root).max(0).toVar(), b.negate().add(root).toVar()];
      If(t1.greaterThan(0), () => {
        const step = t1.sub(t0).div(STEPS).toVar();
        const grain = fract(sin(dot(d, vec3(1271.3, 3117.7, 7411.9))).mul(43758.5)).toVar();
        Loop({ start: int(0), end: int(STEPS), type: 'int', condition: '<' }, ({ i }: { i: THREE.Node<'int'> }) => {
          const p = U.eye.add(d.mul(t0.add(step.mul(float(i).add(grain))))).toVar();
          const r = p.length().toVar();
          const warp = noise3(p.mul(2.1).add(U.seed)).toVar();
          const bent = p.add(vec3(warp, warp.negate(), warp.mul(0.6)).mul(0.16)).toVar();
          const [n1, n2] = [noise3(bent.mul(5.5).add(U.seed.mul(1.3))).toVar(), noise3(bent.mul(13).add(U.seed)).toVar()];
          // Threads: where two folds of it meet.
          const thread = smoothstep(0.2, 0.0, n1.abs().add(n2.abs().mul(0.45))).toVar();
          const shell = smoothstep(0.42, 0.8, r.add(warp.mul(0.12))).mul(smoothstep(1, 0.86, r.add(n1.mul(0.1)))).toVar();
          const kind = smoothstep(-0.25, 0.3, noise3(p.mul(2.7).add(9))).toVar();
          const tone = mix(vec3(1, 0.24, 0.16), vec3(0.2, 0.75, 0.72), kind.mul(0.75)).toVar();
          const haze = smoothstep(1, 0.25, r).mul(warp.mul(0.7).add(0.7)).toVar();
          light.addAssign(tone.mul(thread.mul(shell).mul(2.1)).add(vec3(0.3, 0.44, 0.85).mul(haze).mul(0.11)).add(vec3(1, 0.62, 0.42).mul(U.young).mul(shell.add(haze)).mul(n1.mul(0.8).add(0.9)).mul(0.8)).mul(step));
        });
      });
    });
    return light.mul(U.gain);
  })());
  // From its middle it looks the same for as long as a ship is there: worked out once.
  const still = cubeTexture(new THREE.CubeTexture(), positionWorld.normalize());
  const calm = round(still.rgb);
  return {
    mesh, U, calm, still,
    /** All of it as it is from `U.eye`. The caller lets go of it (`dispose`). */
    bake(renderer: THREE.WebGPURenderer, size = 1024): THREE.CubeTexture {
      const target = new THREE.CubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.NoColorSpace });
      const room = new THREE.Scene();
      const [home, was, tone, clear] = [mesh.parent, mesh.visible, renderer.toneMapping, renderer.autoClear];
      room.add(mesh);
      mesh.visible = renderer.autoClear = true;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setClearColor(0x000000, 1);
      new THREE.CubeCamera(1, 1e7, target).update(renderer as never, room);
      [renderer.toneMapping, renderer.autoClear, mesh.visible] = [tone, clear, was];
      home?.add(mesh);
      return target.texture as THREE.CubeTexture;
    },
  };
}

const [Y, X] = [new THREE.Vector3(), new THREE.Vector3()];
/** Which way the magnet points, `turns` turns on: it leans `lean` from `axis`. */
export function magnetAt(axis: THREE.Vector3, lean: number, turns: number, out: THREE.Vector3): THREE.Vector3 {
  Y.copy(axis).normalize();
  X.set(Y.y, -Y.x, Y.z * 0.3).cross(Y).normalize();
  return out.copy(Y).multiplyScalar(Math.cos(lean)).addScaledVector(X.applyAxisAngle(Y, (turns % 1) * Math.PI * 2), Math.sin(lean));
}
