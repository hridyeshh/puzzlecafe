// The strange places: black holes real and heavy, where they are. What is measured is as measured; what is not is said to
// be ours in its note.
import { Quaternion, Vector3 } from 'three';
import type { Place } from './atlas.ts';
import { type Body, type Hole, learn } from './bodies.ts';
import { type Galaxies, shapeOf, whereIs } from './galaxies.ts';
import { horizon } from './kerr.ts';
import { BLAST, LAST } from './nova.ts';
import { hash, mulberry32 } from '../world/hash.ts';
import { type System, build, toward } from './systems.ts';

const [SUN, LIGHT] = [1.32712440041939e20, 299_792_458];
const BLACK: Body['skin'] = { tones: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], relief: 0, craters: 0, gas: true };

function hole(o: { id: string; name: string; note: string; suns: number; pole: [number, number] } & Hole): Body {
  const { id, name, note, suns, pole, ...own } = o;
  const gm = suns * SUN;
  const b: Body = { id, name, note, of: '', gm, radius: (gm / LIGHT ** 2) * horizon(o.spin), hot: 0, spin: [...pole, 0, 0], skin: BLACK, hole: own };
  learn(b);
  return b;
}
/** A dead star as heavy as the Sun and as wide as a town, turning once in `every` seconds. */
function pulsar(o: { id: string; name: string; note: string; suns?: number; pole: [number, number]; every: number; lean: number; far?: number }): Body {
  const { id, name, note, suns = 1.4, pole, every, lean, far = 5.5e7 } = o;
  const gm = suns * SUN;
  const b: Body = { id, name, note, of: '', gm, radius: 12_000, hot: 40_000, spin: [...pole, 0, 0], skin: BLACK, hole: { spin: 0, from: far / (gm / LIGHT ** 2), pulse: { every, lean } } };
  learn(b);
  return b;
}
/** What is left of a star that blew up: the pulsar, or (from the heaviest) a hole, and the wreck about it. */
export function remains(star: { id: string; name: string; at: Vector3; suns: number; seed: number }): System {
  const { id, name, at, suns, seed } = star;
  const [who, title] = [`${id}-after`, `What was ${name}`];
  const heavy = suns > 25;
  const note = heavy ? `A black hole of nine Suns. It was too heavy to leave anything else.` : `A Sun and a half in a ball 24 km across, turning thirty times a second. A spoonful of it weighs what a mountain does.`;
  const b = heavy ? hole({ id: who, name: title, note, suns: 9, pole: [20, 60], spin: 0.4, from: 1100 }) : pulsar({ id: who, name: title, note, pole: [84, -20], every: 0.033, lean: 52 });
  return { ...alone(at, b), wreck: { wide: BLAST * LAST, seed, gain: 1 } };
}
const alone = (at: Vector3, b: Body, sky?: System['sky']): System => ({ id: b.id, name: b.name, note: b.note, at, bodies: [b], first: b, sky });
/** One place, made when it is first gone to. */
function place(id: string, name: string, note: string, at: Vector3, make: () => System): Place {
  let made: System | undefined;
  return { id, name, note, at, kind: 'deep', make: () => (made ??= make()) };
}

/** The black holes weighed so far in other galaxies' hearts, in Suns. */
export const WEIGHED: Record<string, number> = { 'Virgo A (M87)': 6.5e9, 'Centaurus A': 5.5e7, 'Sombrero Galaxy (M104)': 1e9, "Bode's Galaxy (M81)": 7e7, M106: 3.9e7, 'NGC 1275': 8e8, 'IC 1101': 4e10, 'NGC 3115': 9e8, 'NGC 1277': 4.9e9, M32: 2.5e6, 'NGC 1365': 4.5e6 };
/** The black hole in the middle of galaxy `k`, if it is of a kind that has one: weighed, or about a 500th of its round part. */
export function heart(g: Galaxies, k: number, name: string): Place | null {
  const s = shapeOf(g, k);
  const suns = WEIGHED[name] ?? 10 ** (0.4 * (4.83 - g.mag[k])) * s.bulge * 4 * 0.002;
  if (suns < 3e5) return null;
  const rnd = mulberry32(hash(k, 41));
  const fed = name === 'Virgo A (M87)' || name === 'NGC 1275' || name === 'Centaurus A' || rnd() < 0.4;
  const id = `g${k}-heart`;
  const said = suns > 1e9 ? `${Number((suns / 1e9).toPrecision(2)).toLocaleString('en')} billion` : `${Number((suns / 1e6).toPrecision(2)).toLocaleString('en')} million`;
  const note = `The black hole in its middle: ${name in WEIGHED ? '' : 'about '}${said} Suns, and ${fed ? 'gas falling in' : 'nothing falling in just now'}.`;
  const at = whereIs(g, k).multiplyScalar(1e6);
  const title = `The heart of ${name}`;
  return place(id, title, note, at, () =>
    alone(at, hole({ id, name: title, note, suns, pole: [rnd() * 360, rnd() * 140 - 70], spin: 0.3 + rnd() * 0.65, from: 32, disk: fed ? { out: 13 + rnd() * 5, heat: 3000 + 3500 * rnd(), gain: 1.4 + rnd(), thick: 0.6 + rnd() * 0.4 } : undefined }), {
      eye: new Vector3(4, 2, -7), turn: new Quaternion(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd()).normalize(), near: 0.07, glow: 0.17 / (s.bulge * 7 + 0.35), isle: { k, at: new Vector3(0, 0, s.R * (s.bulge === 1 ? 0.004 : 0.03)).applyQuaternion(s.turn) }, // as thick with light as it is there, the eye gets used to it
    }));
}

const kaal = 'A hundred million Suns in the heart of Andromeda, 2.5 million light years off. The hole is real; so bright a disc round it is ours.';
const sgr = 'The black hole in the middle of our own galaxy: four million Suns, and next to nothing falling in.';
const cyg = 'The first black hole anybody was sure of, 21 Suns, drinking from the blue giant it goes round. By that light any real ship would melt here.';
const bh1 = 'The nearest black hole known. Nothing falls in, so nothing shines: only the stars behind it give it away.';

const crab = 'What Chinese astronomers saw blow up in 1054. It turns thirty times a second, and all this light is the wreck of the star it was.';
const vela = 'Eleven turns a second. The star blew up some eleven thousand years ago, near enough to light the night like a half moon.';
const lgm = 'The first ever found, in 1967 by Jocelyn Bell. It ticks so evenly that they called it LGM-1, for little green men.';
const dead = (id: string, name: string, note: string, at: Vector3, o: { pole: [number, number]; every: number; lean: number }, wreck?: System['wreck']) => place(id, name, note, at, () => ({ ...alone(at, pulsar({ id, name, note, ...o })), wreck }));

export const DEEP: Place[] = [
  place('kaal', 'Kaal', kaal, toward(10.6847, 41.2688, 770_000), () =>
    alone(toward(10.6847, 41.2688, 770_000), hole({ id: 'kaal', name: 'Kaal', note: kaal, suns: 1e8, pole: [37, 52], spin: 0.6, from: 34, film: true, disk: { out: 16, heat: 5400, gain: 2.6, thick: 1 } }), {
      eye: new Vector3(20, -11, 30), turn: new Quaternion(0.3, 0.5, -0.2, 0.78).normalize(), near: 0.09, glow: 1.1,
    })),
  dead('crab', 'The Crab pulsar', crab, toward(83.6331, 22.0145, 2000), { pole: [214, -20], every: 0.0337, lean: 60 }, { wide: 5.2e16, seed: 3, gain: 1 }),
  dead('b1919', 'PSR B1919+21', lgm, toward(290.4367, 21.8838, 300), { pole: [40, 35], every: 1.3373, lean: 48 }),
  dead('vela', 'The Vela pulsar', vela, toward(128.8361, -45.1764, 287), { pole: [311, 40], every: 0.0893, lean: 53 }, { wide: 5e17, seed: 11, gain: 0.45 }),
  place('sgra', 'Sagittarius A*', sgr, toward(266.4168, -29.0078, 8178), () =>
    alone(toward(266.4168, -29.0078, 8178), hole({ id: 'sgra', name: 'Sagittarius A*', note: sgr, suns: 4.3e6, pole: [192, 27], spin: 0.9, from: 30, disk: { out: 13, heat: 2600, gain: 1.6, thick: 0.4 } }), {
      eye: new Vector3(4, 2, -7), turn: new Quaternion(-0.42, 0.18, 0.6, 0.65).normalize(), near: 0.05, glow: 2,
    })),
  place('cygx1', 'Cygnus X-1', cyg, toward(299.5903, 35.2016, 2220), () => {
    const h = hole({ id: 'cygx1', name: 'Cygnus X-1', note: cyg, suns: 21, pole: [110, 41], spin: 0.95, from: 900, disk: { out: 260, heat: 60_000, gain: 1.4, thick: 0.9 } });
    const s = build({ id: 'cygx1-star', name: 'HDE 226868', note: 'A blue giant, forty Suns heavy, being drunk.', at: toward(299.5903, 35.2016, 2220), warm: 31_000, light: 400_000, wide: 22, heavy: 40, seed: 5, alone: true });
    Object.assign(h, { of: s.bodies[0].id, orbit: [0.244 * 1.495978707e11, 0.019, 27, 20, 0, 40, 360 / 5.5998] });
    return { id: 'cygx1', name: 'Cygnus X-1', note: cyg, at: s.at, bodies: [...s.bodies, h], first: h };
  }),
  place('bh1', 'Gaia BH1', bh1, toward(262.1712, -0.581, 480), () => {
    const h = hole({ id: 'bh1', name: 'Gaia BH1', note: bh1, suns: 9.62, pole: [20, 60], spin: 0.3, from: 1100 });
    const s = build({ id: 'bh1-star', name: "Gaia BH1's star", note: 'Much like our Sun, going round something nobody could see.', at: toward(262.1712, -0.581, 480), warm: 5850, light: 1.06, wide: 0.99, heavy: 0.93, seed: 6, alone: true });
    Object.assign(h, { of: s.bodies[0].id, orbit: [1.4 * 1.495978707e11, 0.45, 126, 97, 12, 60, 360 / 185.6] });
    return { id: 'bh1', name: 'Gaia BH1', note: bh1, at: s.at, bodies: [...s.bodies, h], first: h };
  }),
];
