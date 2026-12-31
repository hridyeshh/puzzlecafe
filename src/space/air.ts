// Air, as light goes through it: one shader for every world that has some, from the ground to orbit. After Hillaire 2020
// ("A Scalable and Production Ready Sky and Atmosphere Rendering Technique"): two small tables a world, made once (how
// much sunlight reaches a point; what light scatters there more than once), then a short march along each view ray.
// Lengths in km from the world's middle, along whatever axes the caller keeps its eye and its sun in.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, abs, cos, cubeTexture, dot, exp, float, int, mix, normalize, screenUV, select, sin, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Body } from './bodies.ts';
import { noise3 } from './noise3.ts';
import { underRings } from './rings.ts';

/** Of the sun's light, what the moon and the stars give at night (more than they do: the eye would open further than ours can). */
export const NIGHT = 0.004;
type F = THREE.Node<'float'>;
type V3 = THREE.Node<'vec3'>;
type RGB = [number, number, number];
/** TSL's loop, with names of our own for its counters. */
const loop = (name: string, count: number, body: (k: THREE.Node<'int'>) => void) =>
  (Loop as unknown as (range: object, body: (at: Record<string, THREE.Node<'int'>>) => void) => void)({ start: int(0), end: int(count), type: 'int', condition: '<', name }, (at) => body(at[name]));

export function createAir(renderer: THREE.WebGPURenderer, b: Body, deckMap?: THREE.CubeTexture, rings?: THREE.Texture) {
  const a = b.air!.haze;
  const [R, T] = [b.radius / 1000, b.radius / 1000 + a.top];
  const H = Math.sqrt(T * T - R * R);
  const v = (c: RGB) => vec3(...c);
  /** What the caller sets each frame. */
  const U = {
    eye: uniform(new THREE.Vector3()),
    h: uniform(1), // km the eye is above the ground's level: apart, for float32 loses it in `eye`
    sun: uniform(new THREE.Vector3(1, 0, 0)), // the way to it
    light: uniform(new THREE.Vector3(1, 1, 1)), // of the sun, above the air
    turn: uniform(new THREE.Matrix3()), // to the world's own frame, for its clouds' picture
    lost: uniform(0), // 0–1: in cloud, nothing seen
    drift: uniform(0),
  };

  /** What `h` km up scatters (gas, dust) and takes out of a ray, per km. */
  const at = (h: F) => {
    const gas = v(a.gas).mul(exp(h.max(0).div(-a.gasFade))).toVar();
    const thin = exp(h.max(b.skin.gas ? -150 : 0).div(-a.dustFade)).toVar(); // a giant has no floor: it only gets thicker
    const dust = v(a.dust).mul(thin).toVar();
    let out: V3 = gas.add(dust).add(v(a.soot).mul(thin));
    if (a.veil) out = out.add(v(a.veil.soot).mul(abs(h.sub(a.veil.at)).div(a.veil.wide).oneMinus().max(0)));
    return { gas, dust, out: out.toVar() };
  };
  const target = (w: number, h: number) => {
    const t = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
    t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
    return t;
  };
  const draw = (t: THREE.RenderTarget, node: THREE.Node) => {
    const m = new THREE.NodeMaterial();
    m.fragmentNode = node as never;
    const [was, tone] = [renderer.getRenderTarget(), renderer.toneMapping];
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(t);
    new THREE.QuadMesh(m).render(renderer);
    renderer.setRenderTarget(was);
    renderer.toneMapping = tone;
    m.dispose();
  };

  // How much of the sun's light gets from the top of the air to a point `r` km from the middle, the sun `mu` high.
  const sunTable = target(256, 64);
  draw(
    sunTable,
    Fn(() => {
      const rho = screenUV.y.oneMinus().mul(H).toVar();
      const r = sqrt(rho.mul(rho).add(R * R)).toVar();
      const near = float(T).sub(r);
      const d = mix(near, rho.add(H), screenUV.x).max(1e-4).toVar();
      const mu = float(H * H).sub(rho.mul(rho)).sub(d.mul(d)).div(r.mul(d).mul(2)).clamp(-1, 1).toVar();
      const sum = vec3(0).toVar();
      loop('i', 40, (i) => {
        const t = float(i).add(0.5).div(40).mul(d).toVar();
        sum.addAssign(at(sqrt(r.mul(r).add(t.mul(t)).add(r.mul(mu).mul(t).mul(2))).sub(R)).out);
      });
      return vec4(exp(sum.mul(d.div(-40))), 1);
    })(),
  );
  const sunAt = (r: F, mu: F): V3 => {
    const rho = sqrt(r.mul(r).sub(R * R).max(0)).toVar();
    const d = sqrt(r.mul(r).mul(mu.mul(mu).sub(1)).add(T * T).max(0)).sub(r.mul(mu)).max(0);
    const near = float(T).sub(r);
    const table = texture(sunTable.texture, vec2(d.sub(near).div(rho.add(H).sub(near)), rho.div(H).oneMinus())).level(float(0)).rgb;
    // Below the horizon the ground is in the way (softly: the sun is a disc).
    const dip = sqrt(float(1).sub(float(R * R).div(r.mul(r))).max(0)).negate();
    return table.mul(mu.sub(dip).mul(110).add(0.5).clamp(0, 1)) as unknown as V3;
  };

  // Light scattered twice and more, as if it came evenly from all sides.
  const manyTable = target(32, 32);
  const even = 1 / (4 * Math.PI);
  const albedo = b.skin.tones[1];
  draw(
    manyTable,
    Fn(() => {
      const mus = screenUV.x.mul(2).sub(1).toVar();
      const r = mix(float(T), float(R), screenUV.y).max(R + a.top * 0.002).toVar();
      const sun = vec3(sqrt(mus.mul(mus).oneMinus().max(0)), 0, mus).toVar();
      const [light, kept] = [vec3(0).toVar(), vec3(0).toVar()];
      loop('i', 64, (i) => {
        const k = float(i);
        const z = k.add(0.5).div(32).sub(1).toVar();
        const p = k.mul(2.39996);
        const s = sqrt(z.mul(z).oneMinus()).toVar();
        const d = vec3(s.mul(cos(p)), s.mul(sin(p)), z).toVar();
        const along = r.mul(d.z).toVar();
        const c = r.mul(r).toVar();
        const down = along.mul(along).sub(c).add(R * R).toVar();
        const hits = down.greaterThan(0).and(along.lessThan(0)).toVar();
        const end = select(hits, along.negate().sub(sqrt(down.max(0))), along.negate().add(sqrt(along.mul(along).sub(c).add(T * T).max(0)))).toVar();
        const dt = end.div(20).toVar();
        const through = vec3(1).toVar();
        loop('j', 20, (j) => {
          const q = vec3(0, 0, r).add(d.mul(float(j).add(0.5).mul(dt))).toVar();
          const l = q.length().toVar();
          const m = at(l.sub(R));
          const step = exp(m.out.mul(dt).negate()).toVar();
          const part = m.gas.add(m.dust).mul(step.oneMinus()).div(m.out.max(1e-9)).mul(through).toVar();
          light.addAssign(part.mul(sunAt(l, q.dot(sun).div(l))).mul(even));
          kept.addAssign(part);
          through.mulAssign(step);
        });
        If(hits, () => {
          const q = vec3(0, 0, r).add(d.mul(end)).normalize();
          const up = q.dot(sun);
          light.addAssign(through.mul(sunAt(float(R + 0.001), up)).mul(up.max(0)).mul(v(albedo)).div(Math.PI));
        });
      });
      return vec4(light.div(64).div(kept.div(64).oneMinus().max(0.02)), 1);
    })(),
  );
  const manyAt = (r: F, mus: F): V3 => texture(manyTable.texture, vec2(mus.mul(0.5).add(0.5), float(T).sub(r).div(a.top)).clamp(0.016, 0.984)).level(float(0)).rgb as unknown as V3;
  /** Light on level ground `r` km from the middle with the sun `mu` high, for a sun of 1: straight from it, and from the sky. */
  const onGround = (r: F, mu: F) => ({ sun: sunAt(r.max(R + 0.01), mu), sky: manyAt(r, mu).mul(Math.PI * 1.6) });

  // The upper air shines by itself at night, very faintly: a thin green shell 95 km up, seen edge on (Earth's kind of air only).
  const glow = b.id === 'earth' ? 95 : 0;
  const bed = b.skin.gas ? 300 : 0; // km down to where a giant is as good as solid
  const lift = U.h.add(bed).mul(U.h.add(2 * R - bed)); // |eye|² − R², exactly
  const roof = U.h.sub(a.top).mul(U.h.add(2 * R + a.top));
  const deck = a.deck;
  const deckAt = deck ? U.h.sub(deck.at).mul(U.h.add(2 * R + deck.at)) : null;

  /**
   * The air along a pixel's ray `dir`, `dist` km to what is seen there (0: nothing): the light it adds, and how much it lets
   * through of what is behind it. Smooth enough to be worked out at half size (stage.ts).
   */
  const along = (dir: V3, dist: F, steps = 16): { light: V3; through: V3 } => {
    const down = U.eye.dot(dir).toVar();
    const shell = down.mul(down).sub(roof).toVar();
    const root = sqrt(shell.max(0)).toVar();
    const t0 = down.negate().sub(root).max(0).toVar();
    const t1 = down.negate().add(root).toVar();
    const ball = down.mul(down).sub(lift).toVar();
    // Where nothing was drawn but the ground is in the way (a giant has none, only its depths), the ray ends at it.
    const floor = select(ball.greaterThan(0).and(down.lessThan(0)), down.negate().sub(sqrt(ball.max(0))), t1);
    t1.assign(select(dist.greaterThan(0), dist.min(t1), floor));

    // The clouds: a shell of them, met once from below or above.
    const cloud = vec4(0).toVar();
    const met = float(1e9).toVar();
    if (deck && deckAt) {
      const d2 = down.mul(down).sub(deckAt).toVar();
      const r2 = sqrt(d2.max(0)).toVar();
      const t = select(deckAt.lessThan(0), down.negate().add(r2), down.negate().sub(r2)).toVar();
      const there = d2.greaterThan(0).and(t.greaterThan(0)).and(t.lessThan(t1)).toVar();
      If(there, () => {
        const p = normalize(U.eye.add(dir.mul(t))).toVar();
        const own = U.turn.mul(p).toVar();
        const mu = dot(p, U.sun).toVar();
        const spun = vec3(own.x.mul(cos(U.drift)).sub(own.z.mul(sin(U.drift))), own.y, own.x.mul(sin(U.drift)).add(own.z.mul(cos(U.drift)))).toVar();
        const map = deckMap ? cubeTexture(deckMap, spun).level(float(0)).toVar() : vec4(1).toVar();
        const giant = !!b.skin.gas;
        const painted = giant || (deckMap && deck.cover >= 1); // its picture is of the clouds' colours; the Earth's, of how many there are
        const near = smoothstep(900, 30, t);
        const wide = R / 26;
        const fine = noise3(spun.mul(R / (giant ? 420 : 7))).toVar();
        const broad = noise3(spun.mul(wide)).toVar();
        const base = deckMap ? map.b.mul(1.15) : noise3(spun.mul(2.6)).mul(0.5).add(noise3(vec3(spun.x, spun.y.mul(2.2), spun.z).mul(6)).mul(0.36)).add(deck.cover * 1.5 - 0.32);
        const lump = painted ? float(1) : smoothstep(0.16, 0.62, base.add(broad.mul(0.16)).add(fine.mul(near).mul(0.4)));
        const bare = painted ? map.rgb.mul(fine.mul(near).mul(0.1).add(1)) : v(deck.tone).mul(fine.mul(near).mul(0.2).add(0.92));
        const glare = onGround(float(R + deck.at + deck.thick / 2), mu);
        const above = glare.sun.mul(mu.max(0).pow(0.8)).add(glare.sky).toVar();
        if (b.rings && rings) above.mulAssign(underRings(b, rings, own, U.turn.mul(U.sun) as unknown as V3));
        const under = above.mul(deck.cover >= 1 ? 0.16 : 0.42);
        const shine = select(deckAt.lessThan(0), under, above).add(NIGHT).mul(bare).div(Math.PI);
        cloud.assign(vec4(shine, lump.mul(giant ? 1 : 0.94)));
        met.assign(t);
      });
    }

    const c = dot(dir, U.sun).toVar();
    const gasPhase = c.mul(c).add(1).mul(3 / (16 * Math.PI)).toVar();
    const g = v(a.lean);
    const dustPhase = g.mul(g).oneMinus().div(g.mul(g).add(2)).mul(c.mul(c).add(1)).mul(3 / (8 * Math.PI)).div(g.mul(g).add(1).sub(g.mul(c).mul(2)).max(1e-4).pow(1.5)).toVar();
    const [light, through] = [vec3(0).toVar(), vec3(1).toVar()];
    const long = t1.sub(t0).max(0).toVar();
    If(shell.greaterThan(0).and(long.greaterThan(0)), () => {
      // Steps short near the eye and longer away from it, where the ray starts inside the air.
      const bend = select(t0.greaterThan(0), float(0), float(0.7)).toVar();
      loop('k', steps, (k) => {
        const [s0, s1] = [float(k).div(steps).toVar(), float(k).add(1).div(steps).toVar()];
        const [f0, f1] = [mix(s0, s0.mul(s0), bend).toVar(), mix(s1, s1.mul(s1), bend).toVar()];
        const dt = f1.sub(f0).mul(long).toVar();
        const t = t0.add(f0.add(f1).mul(0.5).mul(long)).toVar();
        If(t.greaterThan(met), () => {
          light.addAssign(cloud.rgb.mul(cloud.a).mul(through));
          through.mulAssign(cloud.a.oneMinus());
          met.assign(1e9);
        });
        const q = U.eye.add(dir.mul(t)).toVar();
        const r = q.length().toVar();
        const m = at(r.sub(R));
        const mus = q.dot(U.sun).div(r).toVar();
        const step = exp(m.out.mul(dt).negate()).toVar();
        const lit = sunAt(r.max(R + 1e-3), mus).toVar();
        // Under a giant's clouds it is dusk, and then night.
        const dusk = b.skin.gas && deck ? select(r.lessThan(R + deck.at), exp(r.sub(R + deck.at).div(38)).mul(0.24), float(1)) : float(1);
        const once = m.gas.mul(gasPhase).add(m.dust.mul(dustPhase)).mul(lit);
        const often = m.gas.add(m.dust).mul(manyAt(r, mus));
        light.addAssign(once.add(often).mul(step.oneMinus()).div(m.out.max(1e-9)).mul(through).mul(dusk));
        through.mulAssign(step);
      });
      If(met.lessThan(1e8), () => {
        light.addAssign(cloud.rgb.mul(cloud.a).mul(through));
        through.mulAssign(cloud.a.oneMinus());
      });
    });
    light.mulAssign(U.light);
    if (glow) {
      const low = down.negate().max(0).toVar(); // where the ray passes nearest the ground
      const pass = U.eye.add(dir.mul(low)).length().sub(R).toVar();
      const dark = smoothstep(0.12, -0.16, dot(normalize(U.eye.add(dir.mul(low))), U.sun));
      const open = select(dist.greaterThan(0), float(0), float(1));
      light.addAssign(vec3(0.2, 0.62, 0.24).mul(exp(pass.sub(glow).div(5).pow(2).negate()).add(exp(pass.sub(glow).div(16).pow(2).negate()).mul(0.3))).mul(dark).mul(open).mul(0.011));
    }
    if (deck) {
      // In the cloud itself: lit all round.
      const mu = dot(normalize(U.eye), U.sun);
      const glare = onGround(U.h.add(R), mu);
      const fog = glare.sun.mul(mu.max(0).add(0.12)).add(glare.sky.mul(1.2)).mul(v(b.skin.gas ? albedo : deck.tone)).mul(U.light).mul(0.75 / Math.PI);
      light.assign(mix(light, fog as unknown as V3, U.lost));
      through.mulAssign(U.lost.oneMinus());
    }
    return { light, through };
  };
  return { R, T, U, sunAt, manyAt, onGround, along, dispose: () => [sunTable, manyTable].forEach((t) => t.dispose()) };
}
export type AirView = ReturnType<typeof createAir>;
