// Other stars, and what goes round them. The stars are real ones, as bright and as warm as they were measured. Where planets
// are known, those are what there is, as wide, as heavy and as far out as NASA's archive has them; how they look is a guess
// from how warm and how heavy they are. A star nobody has found a planet of yet gets some from its number: the same ones
// each time. Pure: no drawing, no Math.random.
import { type Quaternion, Vector3 } from 'three';
import { hash, mulberry32 } from '../world/hash.ts';
import { type Air, BODIES, type Body, type Haze, type Skin, learn } from './bodies.ts';

type RGB = [number, number, number];
export interface System {
  id: string;
  name: string;
  note: string;
  at: Vector3; // parsecs from the Sun, along our axes
  bodies: Body[];
  /** Where a wormhole comes out. */
  first: Body;
  /** In another galaxy the stars about it are not ours: ours, turned round, `near` times as far off, seen from `eye` among them (parsecs), and the light behind them `glow` times ours. `isle`: which galaxy (galaxies.ts), and where in it, kpc from its middle along our axes. */
  sky?: { eye: Vector3; turn: Quaternion; near: number; glow: number; isle?: { k: number; at: Vector3 } };
  /** What a star that blew up here has left all round: m from its middle to its edge. */
  wreck?: { wide: number; seed: number; gain: number };
  /** What year it is there, if the clock was run on to see it. */
  year?: number;
}
const [AU, EARTH, SUN_GM, SUN_R] = [149_597_870_700, 6_371_000, 1.32712440041939e20, 695_700_000];
const EARTH_GM = 3.986004418e14;

export const home: System = { id: 'sun', name: 'The Sun and its worlds', note: 'Home.', at: new Vector3(), bodies: [...BODIES.values()], first: BODIES.get('earth')! };

/** From right ascension and declination (degrees) and parsecs, to our axes. */
export function toward(ra: number, dec: number, pc: number): Vector3 {
  const [a, d] = [(ra * Math.PI) / 180, (dec * Math.PI) / 180];
  return new Vector3(Math.cos(d) * Math.cos(a), Math.sin(d), -Math.cos(d) * Math.sin(a)).multiplyScalar(pc);
}

/** A star's light (Suns), width (Suns) and weight (Suns) from how bright it is and how warm. */
export function measure(mag: number, warm: number) {
  const x = Math.log10(Math.min(45_000, Math.max(2600, warm))) - 4;
  const all = mag - 8.499 * x ** 4 + 13.421 * x ** 3 - 8.131 * x ** 2 - 3.901 * x - 0.438; // Reed 1998: what the eye does not see of it
  const light = 10 ** (0.4 * (4.74 - all));
  const wide = Math.max(0.09, Math.sqrt(light) * (5772 / warm) ** 2);
  const heavy = wide > 8 && warm < 6500 ? (light > 8000 ? 14 : 1.6) : Math.min(40, Math.max(0.08, light < 0.033 ? (light / 0.23) ** (1 / 2.3) : light < 16 ? light ** 0.25 : (light / 1.5) ** (1 / 3.5)));
  return { light, wide, heavy };
}

/** Air that holds `h0` kg/m³ at the ground and thins to 1/e every `fade` km. */
function air(h0: number, fade: number, warm: number, grams: number, names: [string, number][], haze: Omit<Haze, 'top' | 'gasFade'>): Air {
  const rows = [0, 1, 2, 4, 7, 10, 14, 18, 23, 28].map((k): [number, number] => [k * fade, h0 * Math.exp(-k)]).filter(([, d], k) => k < 3 || d > 1e-12);
  return { rho: rows, kelvin: [[0, warm], [2 * fade, warm * 0.78], [6 * fade, warm * 0.8], [20 * fade, warm * 2]], grams, layers: names.map(([n, k]) => [n, k * fade]), haze: { ...haze, top: fade * 12, gasFade: fade } };
}
const LAYERS: [string, number][] = [['Lower air', 1.5], ['Stratosphere', 6], ['Mesosphere', 11], ['Thermosphere', 30]];
const grey = (v: number, tint: RGB = [1, 1, 1]): RGB => [v * tint[0], v * tint[1], v * tint[2]];
const mixed = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** What a world of `r` and `m` Earths looks like at `warm` K, by its number. */
function looks(n: number, r: number, m: number, warm: number, sunWarm: number): Pick<Body, 'air' | 'skin' | 'note'> {
  const rnd = mulberry32(n);
  const g = (9.81 * m) / (r * r);
  if (r > 1.9) {
    // No ground. Its colour is the clouds that can form where it is as warm as that.
    const small = r < 4.5;
    const kind = warm < 150 ? 0 : warm < 260 ? 1 : warm < 850 ? 2 : warm < 1400 ? 3 : 4;
    const [low, high, steep] = ([
      [[0.62, 0.48, 0.34], [0.9, 0.82, 0.68], [0.5, 0.32, 0.22]], // ammonia: Jupiter's
      [[0.62, 0.68, 0.72], [0.94, 0.95, 0.95], [0.5, 0.58, 0.66]], // water: white
      [[0.12, 0.26, 0.5], [0.34, 0.55, 0.8], [0.08, 0.16, 0.36]], // none: deep and blue
      [[0.09, 0.08, 0.1], [0.2, 0.17, 0.17], [0.3, 0.16, 0.1]], // sodium: dark as coal
      [[0.24, 0.12, 0.07], [0.42, 0.26, 0.17], [0.7, 0.32, 0.12]], // molten rock for rain
    ] as RGB[][])[kind];
    const tint: RGB = [0.92 + rnd() * 0.16, 0.92 + rnd() * 0.16, 0.92 + rnd() * 0.16];
    const tones = [low, high, steep].map((c) => c.map((v, k) => Math.min(0.96, (small ? v * 0.5 + high[k] * 0.5 : v) * tint[k])) as RGB) as Skin['tones'];
    const fade = Math.min(400, (8.314 * warm) / ((small ? 4 : 2.3) * g));
    const blue = 27 / fade;
    return {
      skin: { tones, relief: 0, craters: 0, gas: true, glow: warm > 1000 ? warm : undefined },
      air: {
        rho: [-14, -7, -3, 0, 2, 5, 10, 18, 26].map((k): [number, number] => [k * fade, k < 0 ? 0.2 * (1 - k * 0.4) ** 1.9 : 0.2 * Math.exp(-k)]),
        kelvin: [[-14 * fade, warm * 4], [0, warm], [3 * fade, warm * 0.75], [26 * fade, warm * 3]],
        grams: small ? 4 : 2.3,
        layers: [['Deep down', -2 * fade], ['Clouds', 1.2 * fade], ['Lower air', 3 * fade], ['Stratosphere', 9 * fade], ['Thermosphere', 26 * fade]],
        haze: { top: 10 * fade, gas: [0.9e-3 * blue, 2.2e-3 * blue, 5.2e-3 * blue], gasFade: fade, dust: [1.4e-3 * blue, 1.3e-3 * blue, 1.1e-3 * blue], soot: [1e-4, 3e-4, 7e-4], dustFade: fade * 0.75, lean: [0.7, 0.7, 0.7], deck: { at: fade * 0.4, thick: fade * 0.3, cover: 1, tone: tones[1], map: 'bands' } },
      },
      note: ['A giant, cold enough for clouds of ammonia.', 'A giant under white clouds of water.', 'Too warm for clouds: you see a long way down into it.', 'Black as coal, and hotter than an oven.', 'So hot that rock is a gas here, and falls as rain on the night side.'][kind].replace('A giant', small ? 'A small Neptune' : 'A giant'),
    };
  }
  const fine = { craters: 0, relief: Math.min(6000, 1500 / Math.max(0.25, g / 9.81)) };
  if (warm > 950) return { skin: { tones: [[0.05, 0.045, 0.045], [0.13, 0.11, 0.1], [0.09, 0.07, 0.06]], ...fine, sea: 0.35, lava: Math.min(1900, warm + 250) }, note: 'Rock melts here. The seas glow.' };
  if (warm > 520) return { skin: { tones: [grey(0.14, [1, 0.86, 0.76]), grey(0.34, [1, 0.88, 0.78]), grey(0.22, [1, 0.8, 0.66])], ...fine, craters: 0.5 }, note: 'Bare rock, baked. Any air it had is gone.' };
  if (warm > 330) {
    // As Venus went: air that never let the heat out.
    const h0 = 8 + rnd() * 25;
    const hot = warm * 1.7;
    const fade = (8.314 * hot) / (43 * g);
    const tone = mixed([0.93, 0.82, 0.6], [0.9, 0.68, 0.5], rnd());
    return {
      skin: { tones: [[0.3, 0.2, 0.13], [0.5, 0.36, 0.25], [0.4, 0.26, 0.17]], ...fine, craters: 0.05 },
      air: air(h0, fade, hot, 43, [['Hot, heavy air', 1.5], ['Under the clouds', 3.4], ['Clouds of acid', 4.6], ['Upper air', 12], ['Thermosphere', 30]], { gas: [0.004, 0.011, 0.03], dust: [0.006, 0.0055, 0.004], soot: [0.0002, 0.0012, 0.004], dustFade: fade * 1.4, lean: [0.7, 0.7, 0.7], deck: { at: fade * 4, thick: fade * 0.7, cover: 1, tone } }),
      note: 'It may once have had seas. Now the ground would melt lead.',
    };
  }
  if (warm > 176 && r > 0.55) {
    // Warm enough for water, if it has any: here it does. What grows by a red star would have to be dark to live.
    const grams = 28.6;
    const h0 = 0.6 + rnd() * 1.6;
    const ground = Math.max(262, warm + 33);
    const fade = (8.314 * ground) / (grams * g);
    const k = h0 / 1.225;
    const cold = ground < 272;
    const green: RGB = sunWarm < 4300 ? mixed([0.09, 0.07, 0.1], [0.2, 0.1, 0.12], rnd()) : mixed([0.12, 0.2, 0.08], [0.25, 0.23, 0.09], rnd());
    const sand = mixed([0.5, 0.4, 0.27], [0.45, 0.33, 0.27], rnd());
    return {
      skin: { tones: cold ? [[0.5, 0.52, 0.55], [0.88, 0.9, 0.93], [0.36, 0.34, 0.33]] : [green, sand, [0.33, 0.29, 0.25]], ...fine, relief: fine.relief * 1.3, sea: 0.42 + rnd() * 0.4 },
      air: air(h0, fade, ground, grams, LAYERS, { gas: [5.8e-3 * k, 13.6e-3 * k, 33.1e-3 * k], dust: [0.003, 0.003, 0.003], soot: [0.0004, 0.0004, 0.0004], dustFade: 1.2, lean: [0.8, 0.8, 0.8], deck: { at: fade * 0.6, thick: 1.6, cover: 0.35 + rnd() * 0.4, tone: [0.96, 0.97, 1] } }),
      note: cold ? 'Seas between shores of snow, if the guess about its air is right.' : 'The right distance for seas. Nobody knows whether it has them; here it does.',
    };
  }
  if (r > 0.45 && warm > 130 && rnd() < 0.6) {
    const h0 = 0.02 + rnd() * 0.25;
    const fade = (8.314 * warm) / (43 * g);
    const rust = mixed([0.42, 0.22, 0.12], [0.5, 0.42, 0.34], rnd());
    return {
      skin: { tones: [mixed(rust, [0, 0, 0], 0.35), mixed(rust, [1, 1, 1], 0.2), mixed(rust, [0, 0, 0], 0.2)], ...fine, craters: 0.4 },
      air: air(h0, fade, warm, 43, LAYERS, { gas: [0.0006, 0.0014, 0.0034], dust: [0.0022, 0.0019, 0.0013], soot: [0.0001, 0.0004, 0.0012], dustFade: fade, lean: [0.72, 0.72, 0.72] }),
      note: 'Thin air, cold dust, and a long way to anywhere.',
    };
  }
  if (warm < 125 && r > 0.35 && rnd() < 0.4) {
    const fade = (8.314 * Math.max(70, warm)) / (28 * g);
    return {
      skin: { tones: [[0.2, 0.13, 0.08], [0.5, 0.36, 0.22], [0.34, 0.22, 0.13]], ...fine, relief: 600 },
      air: air(3, fade, Math.max(70, warm), 28, [['Lower air, methane rain', 2], ['Orange haze', 8], ['Thermosphere', 30]], { gas: [1.6e-3, 3.7e-3, 9e-3], dust: [0.014, 0.01, 0.005], soot: [0.0007, 0.003, 0.007], dustFade: fade * 1.5, lean: [0.55, 0.55, 0.55] }),
      note: 'Cold, with an orange sky, like Titan.',
    };
  }
  const dirt = rnd() * 0.3;
  if (warm < 190) return { skin: { tones: [grey(0.62 - dirt), grey(0.84 - dirt), grey(0.7 - dirt, [1, 0.93, 0.86])], ...fine, relief: 700, craters: 0.3, cracks: rnd() }, note: 'Ice as hard as rock, and starlight.' };
  return { skin: { tones: [grey(0.2 - dirt * 0.3), grey(0.42 - dirt * 0.3), grey(0.3 - dirt * 0.3)], ...fine, craters: 0.9 }, note: 'Bare rock and craters. Nothing has moved here for an age.' };
}

/** A planet (or moon): `r`, `m` in Earths, `a` in m, round what weighs `of.gm`. */
function world(id: string, name: string, of: Body, n: number, r: number, m: number, a: number, e: number, warm: number, sunWarm: number): Body {
  const rnd = mulberry32(hash(n, 77));
  const days = (2 * Math.PI * Math.sqrt(a ** 3 / of.gm)) / 86_400;
  const b: Body = {
    id, name, of: of.id, gm: m * EARTH_GM, radius: r * EARTH,
    orbit: [a, e, 23.44 + (rnd() - 0.5) * 4, (rnd() - 0.5) * 6, rnd() * 360, rnd() * 360, 360 / days],
    ...looks(n, r, m, warm, sunWarm),
  };
  // Near its star a world keeps one face to it; farther out it turns, once in some hours.
  if (days > 40) b.spin = [rnd() * 360, 90 - rnd() ** 2 * 60, rnd() * 360, 360 / (0.35 + rnd() * 1.2)];
  return b;
}
const LETTERS = 'bcdefghijk';
/** What weighs `m` Earths is this wide, and the other way about (Chen and Kipping 2017, near enough). */
const wideOf = (m: number) => (m < 2 ? m ** 0.28 : m < 130 ? 0.81 * m ** 0.59 : 11.5);

export type Known = [name: string, a: number, days: number, e: number, r: number, m: number, warm: number][];

/** Everything round a star: `light`, `wide` and `heavy` in Suns. */
export function build(o: { id: string; name: string; note: string; at: Vector3; warm: number; light: number; wide: number; heavy: number; seed: number; known?: Known; alone?: boolean }): System {
  const star: Body = { id: o.id, name: o.name, of: '', gm: o.heavy * SUN_GM, radius: o.wide * SUN_R, hot: o.warm, skin: { tones: [[1, 1, 1], [1, 1, 1], [1, 1, 1]], relief: 0, craters: 0, gas: true }, note: o.note, spin: [280, 60, 0, 14] };
  const bodies = [star];
  const warmAt = (a: number) => (255 * o.light ** 0.25) / Math.sqrt(a); // a in au
  const guess = ' Made up: nobody has found a world here yet.';
  if (o.known) {
    for (const [name, a, , e, r, m, warm] of [...o.known].sort((p, q) => p[1] - q[1])) {
      const heavy = m || (r < 1.5 ? r ** 3.6 : r < 11 ? (r / 0.81) ** (1 / 0.59) : 300);
      bodies.push(world(`${o.id}-${name}`, `${o.name} ${name}`, star, hash(o.seed, name.charCodeAt(0)), r || wideOf(heavy), heavy, Math.max(a * AU, star.radius * 1.4), e, warm || warmAt(a), o.warm));
    }
  } else if (!o.alone) {
    const rnd = mulberry32(o.seed);
    const count = 2 + Math.floor(rnd() * 6);
    let a = (0.12 + rnd() * 0.3) * Math.sqrt(o.light) + (o.wide * SUN_R * 6) / AU;
    for (let k = 0; k < count; k++, a *= 1.45 + rnd() * 0.75) {
      const cold = a > 2.6 * Math.sqrt(o.light);
      const m = cold && rnd() < 0.62 ? 12 + rnd() ** 2 * 500 : 0.08 * 30 ** rnd() * (rnd() < 0.2 ? 4 : 1);
      const n = hash(o.seed, k + 1);
      const p = world(`${o.id}-${LETTERS[k]}`, `${o.name} ${LETTERS[k]}`, star, n, wideOf(m) * (0.94 + rnd() * 0.12), m, a * AU, rnd() * 0.12, warmAt(a), o.warm);
      p.note += guess;
      bodies.push(p);
      // Giants have moons to land on.
      if (m > 30)
        for (let j = 0, d = 7 + rnd() * 5; j < 1 + Math.floor(rnd() * 3); j++, d *= 1.6 + rnd() * 0.6) {
          const mm = 0.004 * 40 ** rnd();
          bodies.push(world(`${p.id}${j + 1}`, `${p.name}, moon ${j + 1}`, p, hash(n, j + 9), wideOf(mm), mm, p.radius * d, 0.01, warmAt(a) + 8 / (j + 1), o.warm));
        }
    }
  }
  for (const b of bodies) learn(b);
  // Come out by the best of them: one with seas, else with ground and air, else any.
  const rank = (b: Body) => (b.skin.sea && !b.skin.lava ? 4 : 0) + (b.air && !b.skin.gas ? 2 : 0) + (b.skin.lava ? 1.5 : 0) + (b.skin.gas ? 1 : 0);
  const first = bodies.slice(1).sort((p, q) => rank(q) - rank(p))[0] ?? star;
  return { id: o.id, name: o.name, note: o.note, at: o.at, bodies, first };
}
