// The galaxies: 43,535 real ones, where they were measured to be, as wide, as bright and of the kind they are (the 2MASS
// Redshift Survey; art-src/space/make.py). How each one's arms lie is a guess from its kind and its number, always the same;
// so are the stars in it. Pure: whirl.ts draws them, atlas.ts goes to them.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { hash, mulberry32 } from '../world/hash.ts';
import { type System, build, toward } from './systems.ts';

export interface Galaxies {
  count: number;
  at: Float32Array; // Mpc from the Sun, along our axes
  mag: Float32Array; // absolute, to the eye
  round: Float32Array; // how wide it looks from here against how long: 0–1
  kind: Int8Array; // on Hubble's fork: −6 round, 0 a lens, 1 to 9 spirals ever more open, 10 ragged; 100 where nobody has said
  wide: Float32Array; // kpc from its middle to its edge
}
/** 16 bytes a galaxy. */
export function readGalaxies(raw: ArrayBufferLike): Galaxies {
  const d = new DataView(raw);
  const count = raw.byteLength / 16;
  const g: Galaxies = { count, at: new Float32Array(count * 3), mag: new Float32Array(count), round: new Float32Array(count), kind: new Int8Array(count), wide: new Float32Array(count) };
  for (let k = 0; k < count; k++) {
    const o = k * 16;
    const [x, y, z] = [d.getFloat32(o, true), d.getFloat32(o + 4, true), d.getFloat32(o + 8, true)];
    g.at.set([x, z, -y], k * 3);
    g.round[k] = d.getUint8(o + 13) / 255;
    g.kind[k] = d.getInt8(o + 14);
    g.wide[k] = (d.getUint8(o + 15) / 3) * 1.25; // light goes on past where the survey stopped measuring
    g.mag[k] = d.getUint8(o + 12) / 16 - 5 * Math.log10(Math.hypot(x, y, z) * 1e5) + (g.kind[k] <= 0 ? 3.1 : 2.7); // measured in the infrared
  }
  return g;
}

/** Our own, which is in no catalogue. */
export const OURS = -1;
const MIDDLE = toward(266.4168, -29.0078, 8178 / 1e6);
const POLE = toward(192.8595, 27.1283, 1);
/** Where it is, Mpc from the Sun. */
export const whereIs = (g: Galaxies, k: number, out = new Vector3()) => (k === OURS ? out.copy(MIDDLE) : out.set(g.at[k * 3], g.at[k * 3 + 1], g.at[k * 3 + 2]));

export interface Shape {
  kind: number;
  R: number; // kpc from its middle to its edge; all below is of that
  arms: number; // 0: none
  wind: number; // how far round an arm goes while it goes e times farther out, radians
  bar: number; // from its middle to where its arms begin; 0: no bar
  bulge: number; // 0–1 of its light that is in its round part
  core: number; // how wide the middle of that is
  squash: number; // and how flat: 1 a ball
  thick: number; // of its disc
  dust: number;
  young: number; // 0–1 of its disc's light from new stars, blue and in its arms
  lumps: number; // 0–1: how ragged
  seed: number;
  /** From its own axes (its disc in x and y) to ours. */
  turn: Quaternion;
}
const [X, Y, Z] = [new Vector3(), new Vector3(), new Vector3()];
const upright = (pole: Vector3, about: number) => {
  Z.copy(pole).normalize();
  X.set(0, 1, 0).cross(Z).normalize().applyAxisAngle(Z, about);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(X, Y.copy(Z).cross(X), Z));
};
export function shapeOf(g: Galaxies, k: number): Shape {
  // Ours: four arms, a bar, and the Sun a little over half way out (Reid and others 2019).
  if (k === OURS) return { kind: 4, R: 15.5, arms: 4, wind: 4.4, bar: 0.27, bulge: 0.16, core: 0.035, squash: 0.65, thick: 0.013, dust: 1, young: 0.7, lumps: 0.5, seed: 7, turn: upright(POLE, 1.1) };
  const rnd = mulberry32(hash(k, 311));
  const q = Math.max(0.12, g.round[k]);
  let kind = g.kind[k];
  if (kind === 100) kind = q > 0.35 && rnd() < 0.28 ? -5 : rnd() < 0.24 ? -2 : 1 + Math.floor(rnd() * 6);
  const ball = kind <= -4;
  const spiral = kind >= 1 && kind <= 9;
  const open = spiral ? kind / 9 : 0;
  // How far it leans is what it looks like from here: a ball's flatness is its own, a disc's is its lean.
  const see = whereIs(g, k).normalize();
  const lean = Math.sqrt(Math.max(0, (q * q - 0.0225) / (1 - 0.0225)));
  const aside = new Vector3(0, 1, 0).cross(see).normalize().applyAxisAngle(see, rnd() * Math.PI * 2);
  const pole = see.multiplyScalar(ball ? 0.25 : Math.min(1, lean) * (rnd() < 0.5 ? 1 : -1)).addScaledVector(aside, ball ? 0.97 : Math.sqrt(Math.max(0, 1 - lean * lean)));
  return {
    kind,
    R: g.wide[k],
    arms: spiral ? (kind > 5 && rnd() < 0.5 ? 3 : kind > 3 && rnd() < 0.25 ? 4 : 2) : kind === 10 ? 1 : 0,
    wind: 1 / Math.tan(((7 + open * 24 + rnd() * 5) * Math.PI) / 180),
    bar: spiral && rnd() < 0.62 ? 0.16 + rnd() * 0.18 : 0,
    bulge: ball ? 1 : kind <= 0 ? 0.55 : kind === 10 ? 0.02 : 0.42 * (1 - open) ** 1.6,
    core: ball ? 0.05 : 0.028 + 0.02 * rnd(),
    squash: ball ? Math.max(0.45, q) : 0.62 + rnd() * 0.2,
    thick: kind === 10 ? 0.09 : 0.012 + rnd() * 0.008,
    dust: ball ? 0 : kind <= 0 ? 0.18 : 0.6 + rnd() * 0.6,
    young: ball || kind <= 0 ? 0 : 0.35 + 0.6 * open,
    lumps: kind === 10 ? 1 : 0.25 + 0.6 * open + rnd() * 0.15,
    seed: Math.floor(rnd() * 997),
    turn: upright(pole, rnd() * Math.PI * 2),
  };
}
/** Where its arm number `j` is, radians round, `r` of the way out. */
export const armAt = (s: Shape, r: number, j: number) => s.wind * Math.log(r / Math.max(s.bar, 0.12)) + (j * 2 * Math.PI) / s.arms;

const loose = (rnd: () => number) => (rnd() + rnd() + rnd() - 1.5) * 1.15; // near enough a bell curve, 0.57 wide
/** A place in it, by its number, in kpc along its own axes: 0 stands over its disc with all of it in sight. */
export function spotIn(s: Shape, n: number, out = new Vector3()): Vector3 {
  const rnd = mulberry32(hash(s.seed, n, 5));
  const about = rnd() * Math.PI * 2;
  if (n === 0) return s.bulge === 1 ? out.setFromCylindricalCoords(0.95, about, 0.3).applyAxisAngle(X.set(1, 0, 0), Math.PI / 2).multiplyScalar(s.R) : out.set(Math.cos(about) * 0.72, Math.sin(about) * 0.72, 0.62).multiplyScalar(s.R);
  if (!s.arms) {
    // As its light is: most of it near its middle.
    const r = s.core * 2 * (rnd() ** -0.55 - 0.8);
    const [z, w] = [(rnd() * 2 - 1) * (s.bulge === 1 ? s.squash : 0.1), rnd() * 2 * Math.PI];
    const flat = Math.sqrt(Math.max(0, 1 - z * z));
    return out.set(Math.cos(w) * flat, Math.sin(w) * flat, z).multiplyScalar(Math.min(1.1, r + 0.02) * s.R);
  }
  const r = Math.min(1.08, 0.1 - Math.log(1 - rnd() * 0.97) * 0.27);
  const inArm = rnd() < 0.82;
  const a = inArm ? armAt(s, r, Math.floor(rnd() * s.arms)) + (loose(rnd) * (0.35 + s.lumps * 0.8)) / s.arms : about;
  return out.set(Math.cos(a) * r, Math.sin(a) * r, loose(rnd) * s.thick * 1.6).multiplyScalar(s.R);
}
/** Its brightest stars and clusters: for each, where it is (kpc, along our axes, from its middle), its absolute magnitude and how warm it is. */
export function crowd(s: Shape, count: number): Float32Array {
  const out = new Float32Array(count * 5);
  const rnd = mulberry32(hash(s.seed, 71));
  const p = new Vector3();
  for (let k = 0; k < count; k++) {
    spotIn(s, k + 100, p).applyQuaternion(s.turn);
    const blue = rnd() < s.young;
    out.set([p.x, p.y, p.z, -5.2 + Math.log10(1 - rnd() * 0.9999) * 1.7, blue ? 9000 + rnd() * 16_000 : 3400 + rnd() * 1900], k * 5);
  }
  return out;
}

/** What there is round star `n` of galaxy `k`; the first has a world with seas, under the whole of the galaxy. */
export function systemIn(g: Galaxies, k: number, n: number, name: string, said: (warm: number, light: number, wide: number) => string): System {
  const s = shapeOf(g, k);
  const at = spotIn(s, n).applyQuaternion(s.turn);
  const rnd = mulberry32(hash(k, n, 17));
  const warm = n ? [3300, 4100, 4900, 5500, 5900, 6700, 9200, 16_000][Math.floor(rnd() * (s.young ? 8 : 5))] * (0.95 + rnd() * 0.1) : 5300 + rnd() * 800;
  const light = (warm / 5772) ** (warm < 7000 ? 6.6 : 7.4);
  const wide = Math.sqrt(light) * (5772 / warm) ** 2;
  let made!: System;
  for (let k2 = 0; k2 < 24; k2++) {
    made = build({ id: `g${k}-${n}`, name: n ? `${name} ${n}` : name, note: said(warm, light, wide), at: whereIs(g, k).multiplyScalar(1e6).addScaledVector(at, 1000), warm, light, wide, heavy: light ** 0.27, seed: hash(k, n, k2, 23) });
    if (n || (made.first.skin.sea && !made.first.skin.lava)) break;
  }
  const deep = at.length() / s.R;
  const lone = n === 0 || (!s.arms && deep > 0.5);
  made.sky = {
    eye: new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(40), turn: new Quaternion(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
    near: lone ? 4.5 : Math.min(1.3, 0.35 + deep * 2.4), glow: 1, isle: { k, at },
  };
  return made;
}

const sort = (s: Shape) => (s.kind <= -4 ? 'A great ball of old stars' : s.kind <= 0 ? 'A lens of old stars, its gas used up' : s.kind === 10 ? 'A ragged one, all in lumps' : `A ${s.bar ? 'barred ' : ''}spiral${s.kind > 5 ? ', its arms wide open' : s.kind < 3 ? ', wound up tight' : ''}`);
const round = (v: number) => Number(v.toPrecision(2)).toLocaleString('en');
/** What it is, in a line. */
export const told = (s: Shape) => `${sort(s)}, ${round(s.R * 2 * 3261.56)} light years across.`;

/** Those worth the trip, and why; by the names in the catalogue. */
export const SIGHTS: Record<string, string> = {
  'Andromeda (M31)': 'The nearest great spiral, and on its way: it and ours will run into one another in some billions of years.',
  'Large Magellanic Cloud': 'It goes round ours. The last supernova seen without a telescope went off in it, in 1987.',
  'Whirlpool Galaxy (M51)': 'The first whose arms anybody saw, in 1845, before anybody knew that there were other galaxies.',
  'Sombrero Galaxy (M104)': 'A wide brim of dust round a great glowing crown.',
  'Virgo A (M87)': 'The black hole in it was the first to have its picture taken: six and a half billion Suns.',
  'Cigar Galaxy (M82)': 'Its neighbour stirred it up, and now stars are made there ten times as fast as here.',
  'Centaurus A': 'Two galaxies, still running into one another.',
  'Triangulum (M33)': 'The farthest thing some people can see with the eye alone.',
  'Pinwheel Galaxy (M101)': 'Seventy per cent wider than ours, and seen from straight above.',
  'Needle Galaxy': 'Exactly edge on: what ours would look like from there.',
  'NGC 1365': 'The great barred spiral: its bar alone is as long as from here to the middle of ours and out again.',
  'NGC 6872': 'One of the widest spirals known, drawn out by a neighbour that went by.',
  'IC 1101': 'One of the greatest anybody has found, in the middle of a thousand others.',
  'NGC 1275': 'The heart of the Perseus cluster. Its black hole hums, 57 octaves under middle C.',
};
