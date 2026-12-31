// What a galaxy looks like from anywhere, in it or out of it: a ray through its disc of stars, gas and dust, and the round
// glow of its old stars before and behind that. Worked out once for each place the ship comes to, into a cube: nobody in a
// ship goes far enough for it to change.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, atan, cos, dot, exp, float, fract, int, length, log, max, mix, normalize, positionWorld, select, sin, smoothstep, sqrt, uniform, vec3 } from 'three/tsl';
import type { Shape } from './galaxies.ts';
import { noise3 } from './noise3.ts';

type F = THREE.Node<'float'>;
type P = THREE.Node<'vec3'>;
const STEPS = 56;

export function createWhirl(renderer: THREE.WebGPURenderer) {
  const U = {
    eye: uniform(new THREE.Vector3()), own: uniform(new THREE.Matrix3()), arms: uniform(2), wind: uniform(4), bar: uniform(0.2), bulge: uniform(0.2), core: uniform(0.04),
    squash: uniform(0.6), thick: uniform(0.015), dust: uniform(1), young: uniform(0.6), lumps: uniform(0.5), seed: uniform(0), disc: uniform(1),
  };
  const colour = Fn(() => {
    const d = normalize(U.own.mul(positionWorld.normalize()) as unknown as P).toVar();
    const o = U.eye;
    // Its old stars, a ball: how much of their light there is along the ray from `u` on, by two of Plummer's spheres.
    const flat = vec3(1, 1, U.squash.reciprocal());
    const dd = d.mul(flat).toVar();
    const dl = length(dd).toVar();
    const [oo, dn] = [o.mul(flat).toVar(), dd.div(dl).toVar()];
    const u0 = dot(oo, dn).toVar();
    const miss = dot(oo, oo).sub(u0.mul(u0)).max(0).toVar();
    const past = (wide: F, u: F) => {
      const B = miss.add(wide.mul(wide)).toVar();
      const e = u.mul(u).add(B).toVar();
      return wide.mul(wide).mul(wide).mul(wide).div(B.mul(B).mul(3)).mul(float(2).sub(u.mul(B.mul(3).add(u.mul(u).mul(2))).div(e.mul(sqrt(e)))));
    };
    const ball = (u: F) => past(U.core, u).mul(1).add(past(U.core.mul(4.5), u).mul(0.26)) as unknown as F;
    // Where it goes through the disc.
    const level = d.z.abs().max(1e-4).toVar();
    const cross = o.z.negate().div(select(d.z.lessThan(0), level.negate(), level)).toVar();
    const old = vec3(1, 0.79, 0.55);
    const light = vec3(0).toVar();
    const clear = vec3(1).toVar();
    If(U.disc.greaterThan(0), () => {
      // From where it comes within a cylinder about the disc to where it leaves it.
      const a = dot(d.xy, d.xy).max(1e-8).toVar();
      const b = dot(o.xy, d.xy).toVar();
      const c = dot(o.xy, o.xy).sub(1.6);
      const root = sqrt(b.mul(b).sub(a.mul(c)).max(0)).toVar();
      const [tin, tout] = [b.negate().sub(root).div(a).max(0).toVar(), b.negate().add(root).div(a).toVar()];
      // Most of the steps where the disc is, closest there.
      const within = smoothstep(U.thick.mul(9), U.thick.mul(4), o.z.abs()).toVar();
      const mid = mix(cross.clamp(tin, tout.max(tin)), float(0), within).toVar();
      const span = U.thick.div(level).clamp(U.thick, mix(float(0.5), float(0.24), within)).toVar();
      const grain = fract(sin(dot(d, vec3(1271.3, 3117.7, 7411.9))).mul(43758.5)).toVar();
      Loop({ start: int(0), end: int(STEPS), type: 'int', condition: '<' }, ({ i }: { i: THREE.Node<'int'> }) => {
        const x = float(i).add(grain).div(STEPS).mul(2).sub(1).mul(2.5).toVar();
        const [ep, en] = [exp(x).toVar(), exp(x.negate()).toVar()];
        const t = mid.add(span.mul(ep.sub(en)).mul(0.5)).toVar();
        const dt = span.mul(ep.add(en)).mul(0.5 * (5 / STEPS)).toVar();
        const p = o.add(d.mul(t)).toVar();
        const r = length(p.xy).max(0.012).toVar();
        If(t.greaterThan(0).and(tout.greaterThan(0)).and(r.lessThan(1.26)), () => {
          const lr = log(r).toVar();
          const along = atan(p.y, p.x).sub(U.wind.mul(lr.sub(log(U.bar.max(0.12))))).toVar(); // the same all along an arm
          const comb = vec3(cos(along), sin(along), lr.mul(0.7)).toVar();
          const big = noise3(p.mul(5.3).add(U.seed)).toVar();
          const drawn = noise3(comb.mul(4.6).add(vec3(U.seed.mul(1.7), 0, lr.mul(2.6)))).toVar(); // drawn out along the arms
          const fine = noise3(p.mul(vec3(21, 21, 34)).add(U.seed.mul(0.31))).toVar();
          const turn = along.mul(U.arms).add(big.mul(2.3).add(drawn.mul(1.1)).mul(U.lumps)).toVar();
          const edge = smoothstep(1.24, 0.72, r.add(big.mul(0.16))).toVar();
          const disc = exp(r.div(-0.27)).mul(edge).toVar();
          const inside = smoothstep(U.bar.mul(0.75), U.bar.mul(1.15).add(0.02), r).toVar();
          const arm = cos(turn).mul(0.5).add(0.5).pow(2.6).mul(inside).toVar();
          const lane = cos(turn.add(0.85)).mul(0.5).add(0.5).pow(5).toVar(); // dust lies on the inner side of an arm
          const high = p.z.abs().div(U.thick).toVar();
          const sheet = exp(high.negate()).toVar();
          const bar = exp(p.x.div(U.bar.max(0.02)).pow(2).pow(2).negate().sub(p.y.div(U.bar.max(0.02).mul(0.24)).pow(2))).mul(U.bar.greaterThan(0.01).select(float(1), float(0))).toVar();
          const small = noise3(p.mul(vec3(53, 53, 60)).add(3)).toVar();
          const clumps = fine.mul(1.7).add(drawn.mul(1.1)).add(small.mul(0.8)).add(0.55).max(0).toVar();
          clumps.assign(clumps.mul(clumps).mul(0.7).add(clumps.mul(0.4)));
          const warm = disc.mul(mix(float(1), arm.mul(0.5).add(0.32), U.young)).add(bar.mul(0.5)).mul(sheet).toVar();
          const fresh = disc.mul(1.25).add(edge.mul(0.05)).mul(arm).mul(clumps).mul(sheet).mul(U.young).toVar();
          const pink = smoothstep(0.26, 0.5, fine.mul(0.5).add(small.mul(0.75))).mul(arm).mul(edge).mul(exp(r.mul(-1.2))).mul(exp(high.mul(-1.6))).mul(U.young).toVar();
          // Dust: a lane inside each arm, spurs across from it, and next to none between.
          const spur = smoothstep(0.1, 0.5, noise3(vec3(cos(along.mul(1).add(lr.mul(3.1))), sin(along.add(lr.mul(3.1))), lr).mul(5.2).add(U.seed))).toVar();
          const smoke = disc.mul(4).add(0.1).min(1).mul(edge).mul(lane.mul(1.7).add(spur.mul(0.6)).mul(inside).add(0.03)).mul(drawn.mul(0.8).add(fine.mul(1.2)).add(small.mul(0.6)).add(0.62).max(0)).mul(exp(high.mul(-2.6))).mul(U.dust).toVar();
          const glow = old.mul(warm).mul(0.95).add(vec3(0.42, 0.64, 1).mul(fresh).mul(3.1)).add(vec3(1, 0.2, 0.4).mul(pink).mul(2.6)).toVar();
          const per = dt.div(U.thick).toVar();
          const gone = exp(vec3(0.6, 0.92, 1.35).mul(smoke).mul(per).mul(-3.4)).toVar();
          light.addAssign(clear.mul(glow).mul(per).mul(0.34).mul(gone.add(1).mul(0.5)));
          clear.mulAssign(gone);
        });
      });
    });
    const here = u0.toVar(); // how far along the ball's own ray the eye is
    const at = here.add(cross.max(0).mul(dl)).toVar();
    const front = ball(here).sub(ball(at)).max(0).toVar();
    const all = select(U.disc.greaterThan(0), vec3(front).add(clear.mul(ball(at))), vec3(ball(here)));
    light.addAssign(old.mul(all as unknown as P).mul(U.bulge.mul(7).add(0.35)).div(dl));
    return max(light, vec3(0));
  })();

  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, transparent: true });
  m.colorNode = colour;
  const room = new THREE.Scene();
  const box = new THREE.Mesh(new THREE.BoxGeometry(200, 200, 200), m);
  box.frustumCulled = false;
  room.add(box);
  const [m4, q] = [new THREE.Matrix4(), new THREE.Quaternion()];
  return {
    /** The light of galaxies seen from here, all in one cube: for each its shape and where the eye is, kpc from its middle along our axes. */
    paint(list: { shape: Shape; eye: THREE.Vector3 }[], size = 1024): THREE.CubeTexture {
      const target = new THREE.CubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.NoColorSpace });
      const eye = new THREE.CubeCamera(0.1, 1000, target);
      const [tone, clear] = [renderer.toneMapping, renderer.autoClear];
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setClearColor(0x000000, 1);
      list.forEach(({ shape: s, eye: at }, k) => {
        renderer.autoClear = !k;
        m.blending = THREE.AdditiveBlending;
        q.copy(s.turn).invert();
        U.eye.value.copy(at).applyQuaternion(q).divideScalar(s.R);
        U.own.value.setFromMatrix4(m4.makeRotationFromQuaternion(q));
        for (const k of ['arms', 'wind', 'bar', 'bulge', 'core', 'squash', 'thick', 'dust', 'young', 'lumps', 'seed'] as const) U[k].value = s[k];
        U.disc.value = s.bulge === 1 ? 0 : 1;
        eye.update(renderer as never, room);
      });
      [renderer.toneMapping, renderer.autoClear] = [tone, clear];
      return target.texture as THREE.CubeTexture;
    },
    material: m,
  };
}
export type Whirl = ReturnType<typeof createWhirl>;
