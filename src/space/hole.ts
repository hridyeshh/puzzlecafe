// The light round a black hole. From every pixel a ray is followed back in time through curved space (Kerr's; the equations
// in w = 1/r and the direction n, stepped in Mino's time, hold inside the horizon as well as outside), to the sky it came
// from, or to none; and wherever it goes through the disc of gas it takes up that gas's light, shifted by how fast the gas
// and the ship move and by how deep each is. Nothing here is painted on: the arch over the hole is the disc's far side.
import * as THREE from 'three/webgpu';
import { Break, Fn, If, Loop, atan, cos, cubeTexture, dot, float, int, mix, normalize, select, sin, smoothstep, sqrt, texture, uniform, vec2, vec3 } from 'three/tsl';
import { type V3, frame, horizon, lastOrbit } from './kerr.ts';
import { noise3 } from './noise3.ts';

type F = THREE.Node<'float'>;
type P = THREE.Node<'vec3'>;

/** Linear sRGB of a black body (Planck through the CIE curves, Wyman and others 2013). */
function glow(T: number): number[] {
  const lobe = (l: number, m: number, a: number, b: number) => Math.exp(-0.5 * ((l - m) / (l < m ? a : b)) ** 2);
  let [X, Y, Z] = [0, 0, 0];
  for (let l = 380; l <= 780; l += 5) {
    const B = (l ** -5 / (Math.exp(1.4388e7 / (l * T)) - 1)) * 1e13;
    X += B * (1.056 * lobe(l, 599.8, 37.9, 31) + 0.362 * lobe(l, 442, 16, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2));
    Y += B * (0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1));
    Z += B * (1.217 * lobe(l, 437, 11.8, 36) + 0.681 * lobe(l, 459, 26, 13.8));
  }
  return [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z].map((c) => Math.max(0, c));
}
const [COOL, HOT] = [700, 30_000];
/** The light of gas from COOL to HOT, 1 at 6,500 K. */
function glowMap() {
  const n = 512;
  const white = Math.max(...glow(6500));
  const data = new Uint16Array(n * 4);
  for (let i = 0; i < n; i++) data.set([...glow(COOL * (HOT / COOL) ** (i / (n - 1))).map((c) => c / white), 1].map((v) => THREE.DataUtils.toHalfFloat(Math.min(v, 6e4))), i * 4);
  const t = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const STEPS = 40;
/** `way`: a pixel's ray, along the world's axes. */
export function createHole(way: P) {
  const none = new THREE.CubeTexture();
  const sky = cubeTexture(none, vec3(0, 1, 0));
  const U = {
    a: uniform(0.6), eye: uniform(new THREE.Vector3(20, 0, 2)), k: uniform(new THREE.Vector3(1, 0, 0)), vel: uniform(new THREE.Vector3()), gamma: uniform(1),
    f: uniform(0), sq: uniform(1), w: uniform(0.05), u: uniform(0.1), wh: uniform(0.5), inside: uniform(0),
    own: uniform(new THREE.Matrix3()), // from the world's axes to the hole's
    out: uniform(new THREE.Matrix3()), // and back
    rin: uniform(4), rout: uniform(15), heat: uniform(4600), gain: uniform(2.4), thick: uniform(1), time: uniform(0),
  };
  const lights = glowMap();
  const body = (T: F) => texture(lights, vec2(T.max(COOL).div(COOL).log().div(Math.log(HOT / COOL)).clamp(0, 1), 0.5)).level(float(0)).rgb;

  /** The disc where a ray goes through it: its light, and how much it hides. `hit` is radius, angle, shift. */
  const disk = (hit: P) => {
    const r = hit.x;
    const x = U.rin.div(r).toVar();
    const T = U.heat.mul(x.sqrt().oneMinus().max(0).mul(x.mul(x).mul(x)).sqrt().sqrt()).div(0.488); // hottest a little out from its edge
    const om = r.mul(r.sqrt()).add(U.a).reciprocal().toVar();
    const wide = U.rout.sub(U.rin);
    const age = sqrt(U.rin).mul(U.rin).mul(19).toVar(); // three turns of its inner edge
    const streaks = (t: F) => {
      const q = hit.y.sub(om.mul(t)).div(Math.PI * 2).toVar();
      const y = r.sub(U.rin).div(wide).toVar();
      return noise3(vec3(q.mul(16), y.mul(21), 1)).mul(0.62).add(noise3(vec3(q.mul(40), y.mul(74), 5)).mul(0.45));
    };
    // The gas shears as it goes round: two patterns, each begun again once wound up, faded into one another.
    const now = U.time.div(age).toVar();
    const [t1, t2] = [now.fract().toVar(), now.add(0.5).fract().toVar()];
    const n = mix(streaks(t1.mul(age)), streaks(t2.mul(age)).add(0.02), t1.mul(2).sub(1).abs());
    const streak = smoothstep(-0.38, 0.42, n).toVar();
    const edge = smoothstep(U.rin, U.rin.mul(1.2), r).mul(smoothstep(U.rin.add(wide.mul(0.45)), U.rout, r).oneMinus());
    const alpha = edge.mul(mix(float(0.22), float(0.97), streak)).mul(U.thick).toVar();
    return { light: body(T.mul(hit.z)).mul(mix(float(0.3), float(1.4), streak)).mul(U.gain), alpha };
  };

  const node = Fn(() => {
    const look = normalize(U.own.mul(way) as unknown as P).toVar();
    // Its constants, from the ship's own view of it: seen by one moving at `vel`, then along the hole's axes.
    const s = look.negate();
    const vs = dot(U.vel, s).toVar();
    const om = U.gamma.mul(vs.add(1));
    const p = s.add(U.vel.mul(U.gamma.mul(U.gamma).div(U.gamma.add(1)).mul(vs).add(U.gamma))).toVar();
    const kd = dot(U.k, p).toVar();
    const E = om.sub(U.f.mul(kd)).div(U.sq).toVar();
    const pc = p.add(U.k.mul(U.sq.sub(1).mul(kd))).toVar();
    const a = U.a;
    const a2 = a.mul(a).toVar();
    const L = U.eye.x.mul(pc.y).sub(U.eye.y.mul(pc.x)).toVar();
    const st = sqrt(U.u.mul(U.u).oneMinus()).toVar();
    const r0 = U.w.reciprocal().toVar();
    const e1 = U.k.xy.div(st).toVar();
    const p1 = dot(pc.xy, e1).toVar();
    const p2 = pc.y.mul(e1.x).sub(pc.x.mul(e1.y)).toVar();
    const pt = U.u.mul(r0.mul(p1).add(a.mul(p2))).sub(r0.mul(st).mul(pc.z)).toVar();
    const pl = r0.mul(p2).sub(a.mul(p1)).toVar();
    const n = vec3(U.k.x, U.k.y, U.u).toVar();
    const m = vec3(pl.mul(e1.y).sub(pt.mul(U.u).mul(e1.x)), pl.mul(e1.x).add(pt.mul(U.u).mul(e1.y)).negate(), pt.mul(st)).toVar();
    const w = float(U.w).toVar();
    const vw = U.w.mul(-2).add(1).add(a2.mul(U.w).mul(U.w)).mul(U.sq).mul(kd).sub(U.w.mul(2).mul(E)).add(a.mul(L).mul(U.w).mul(U.w)).toVar();
    const e2 = a2.mul(E).mul(E).toVar();
    const B = pt.mul(pt).add(pl.mul(pl)).sub(e2.mul(U.u).mul(U.u)).toVar();
    const K = B.sub(a.mul(E).mul(L).mul(2)).add(e2).toVar();
    const C = e2.sub(B).toVar();
    const K3 = K.mul(3).toVar();
    const Q2 = a2.mul(2).mul(B.sub(L.mul(L))).toVar();
    const aL = a.mul(L).toVar();
    const h = float(0.25).div(sqrt(B.max(0).add(e2).add(E.mul(E)))).toVar();
    const hh = h.mul(h).toVar();
    const fw = (x: F) => x.mul(C.add(x.mul(K3.sub(Q2.mul(x)))));
    const fn = (v: P) => {
      const q = B.add(e2.mul(2).mul(v.z).mul(v.z)).negate().toVar();
      return vec3(v.x.mul(q), v.y.mul(q), v.z.mul(q.add(e2)));
    };
    const drag = (x: F, v: F) => {
      const xx = x.mul(x).toVar();
      const q = E.mul(a2.mul(xx).add(1)).sub(aL.mul(xx)).toVar();
      return a.mul(E.sub(select(v.lessThan(0), K.mul(xx).div(q.sub(v)), q.add(v).div(x.mul(-2).add(1).add(a2.mul(xx))))));
    };
    const [h1, h2, h3] = [vec3(0).toVar(), vec3(0).toVar(), vec3(0).toVar()];
    const hits = int(0).toVar();
    const [dark, done, turned, psi] = [float(0).toVar(), float(0).toVar(), float(0).toVar(), float(0).toVar()];
    const out = vec3(0, 0, 1).toVar();
    const rh = U.wh.reciprocal().toVar();
    // From inside, light that never was outside: there is none.
    If(U.inside.greaterThan(0.5).and(E.mul(rh.mul(rh).add(a2)).sub(aL).lessThanEqual(0)), () => {
      dark.assign(1);
    });
    const d0 = drag(w, vw).toVar();
    If(dark.lessThan(0.5), () => {
      Loop({ start: int(0), end: int(STEPS), type: 'int', condition: '<' }, () => {
        const k1 = fw(w).toVar();
        const q1 = fn(n).toVar();
        const wm = w.add(vw.mul(h).mul(0.5)).add(k1.mul(hh).div(8)).toVar();
        const k2 = fw(wm).toVar();
        const q2 = fn(n.add(m.mul(h).mul(0.5)).add(q1.mul(hh).div(8)) as unknown as P).toVar();
        const k3 = fw(w.add(vw.mul(h)).add(k2.mul(hh).mul(0.5))).toVar();
        const q3 = fn(n.add(m.mul(h)).add(q2.mul(hh).mul(0.5)) as unknown as P).toVar();
        const wn = w.add(vw.mul(h)).add(k1.add(k2.mul(2)).mul(hh).div(6)).toVar();
        const nn = n.add(m.mul(h)).add(q1.add(q2.mul(2)).mul(hh).div(6)).toVar();
        const vwn = vw.add(k1.add(k2.mul(4)).add(k3).mul(h).div(6)).toVar();
        const d2 = drag(wn, vwn).toVar();
        const psn = psi.add(d0.add(drag(wm, vw.add(k1.mul(5).add(k2.mul(8)).sub(k3).mul(h).div(24))).mul(4)).add(d2).mul(h).div(6)).toVar();
        If(n.z.mul(nn.z).lessThan(0), () => {
          const t = n.z.div(n.z.sub(nn.z)).toVar();
          const th = t.mul(h).toVar();
          const wc = w.add(vw.mul(th)).add(k2.mul(th).mul(th).mul(0.5)).toVar();
          const rc = wc.max(1e-6).reciprocal().toVar();
          If(wc.greaterThan(0).and(rc.greaterThan(U.rin)).and(rc.lessThan(U.rout)).and(hits.lessThan(3)), () => {
            const nc = n.add(m.mul(th)).add(q2.mul(th).mul(th).mul(0.5)).toVar();
            const r15 = rc.mul(rc.sqrt()).toVar();
            const ut = a.div(r15).add(1).div(sqrt(float(1).sub(wc.mul(3)).add(a.mul(2).div(r15)))).toVar();
            const hit = vec3(rc, atan(nc.y, nc.x).add(mix(psi, psn, t)), ut.mul(E.sub(L.div(r15.add(a)))).reciprocal()).toVar();
            If(hits.equal(int(0)), () => {
              h1.assign(hit);
            }).ElseIf(hits.equal(int(1)), () => {
              h2.assign(hit);
            }).Else(() => {
              h3.assign(hit);
            });
            hits.addAssign(int(1));
          });
        });
        // Into the horizon, from outside or back again: nothing ever came out of there.
        If(wn.greaterThanEqual(U.wh).and(vwn.greaterThan(0)), () => {
          Break();
        });
        If(wn.lessThanEqual(0), () => {
          const t = w.div(w.sub(wn)).toVar();
          const th = t.mul(h).toVar();
          out.assign(n.add(m.mul(th)).add(q2.mul(th).mul(th).mul(0.5)));
          turned.assign(mix(psi, psn, t));
          done.assign(1);
          Break();
        });
        m.addAssign(q1.add(q2.mul(4)).add(q3).mul(h).div(6));
        w.assign(wn);
        vw.assign(vwn);
        n.assign(nn);
        psi.assign(psn);
        d0.assign(d2);
      });
    });
    const [cq, sq] = [cos(turned).toVar(), sin(turned).toVar()];
    const dir = normalize(U.out.mul(vec3(out.x.mul(cq).sub(out.y.mul(sq)), out.x.mul(sq).add(out.y.mul(cq)), out.z)) as unknown as P);
    // Light that falls in is bluer and brighter for whoever is deep down: E is what it left home with, to 1 here.
    const shift = E.abs().max(1e-3).reciprocal().toVar();
    const far = sky.sample(dir as never).rgb.mul(done).mul(shift.mul(shift).mul(shift).mul(shift).clamp(0, 20));
    const c = vec3(far).toVar();
    for (const [k, at] of [[2, h3], [1, h2], [0, h1]] as const)
      If(hits.greaterThan(int(k)), () => {
        const d = disk(at as unknown as P);
        c.assign(mix(c, d.light, d.alpha));
      });
    return c;
  })() as unknown as P;

  const [m4, qi] = [new THREE.Matrix4(), new THREE.Quaternion()];
  return {
    U,
    node,
    sky,
    /** `at`: the eye, in the hole's own axes and masses. `v`: how fast it goes there (kerr.local). `own`: how the hole's body is turned. */
    set(o: { spin: number; at: V3; v: V3; own: THREE.Quaternion; time: number; disk?: { out: number; heat: number; gain: number; thick: number } }) {
      const a = o.spin;
      const { r, f, k } = frame(o.at, a);
      U.a.value = a;
      U.eye.value.set(...o.at);
      U.k.value.set(...k);
      U.vel.value.set(...o.v);
      U.gamma.value = 1 / Math.sqrt(Math.max(1e-9, 1 - o.v[0] ** 2 - o.v[1] ** 2 - o.v[2] ** 2));
      U.f.value = f;
      U.sq.value = Math.sqrt(1 + f);
      U.w.value = 1 / r;
      U.u.value = o.at[2] / r;
      U.wh.value = 1 / horizon(a);
      U.inside.value = r < horizon(a) ? 1 : 0;
      U.rin.value = lastOrbit(a);
      U.time.value = o.time;
      U.rout.value = o.disk?.out ?? 0;
      if (o.disk) [U.heat.value, U.gain.value, U.thick.value] = [o.disk.heat, o.disk.gain, o.disk.thick];
      U.out.value.setFromMatrix4(m4.makeRotationFromQuaternion(o.own).multiply(LAID));
      U.own.value.setFromMatrix4(m4.makeRotationFromQuaternion(qi.copy(o.own).invert()).premultiply(UPRIGHT));
    },
  };
}
export type HoleView = ReturnType<typeof createHole>;
// The hole turns about +z on Kerr's axes and about +y on a body's own: his x, y, z are its x, −z, y.
const LAID = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
const UPRIGHT = LAID.clone().transpose();
