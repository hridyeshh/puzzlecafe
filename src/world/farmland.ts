// Worked land: a patchwork of plots about the villages and over the plains, each with its crop, grass bunds between
// them; and in the foothills of the mountains, tea, planted along the slopes. Pure: a plot is decided from the seed and
// where its middle lies, so any chunk at any detail finds the same one (chunk.ts lays them in its grid, terrain.ts gives
// them their colours).
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { type City, themeOf } from './cities.ts';
import { type Fields, smoothstep } from './fields.ts';
import { hash, mulberry32, rand } from './hash.ts';

/** What a plot is sown with, by number; 0 is wild land. */
export const [WHEAT, MUSTARD, PADDY, PLOUGHED, STUBBLE, CANE, PULSES, TEA, LAVENDER] = [1, 2, 3, 4, 5, 6, 7, 8, 9]; // lavender only in its own landscape
// A plot's code, as the grids carry it: its crop, plus 16 times its shade (0-3), below 0 where its rows run across.
export const cropOf = (code: number) => Math.abs(code) % 16;
export const shadeOf = (code: number) => Math.abs(code) >> 4;
export const ROW = 0.75; // m between the rows of a crop
/** Rows of tea per m of height on ground that falls `fall` m a metre: they follow the slope, 1.1 to 2.2 m apart. */
export const contours = (fall: number) => 2 ** -Math.floor(Math.log2(2.2 * fall));
/** Plots lie all one way over the whole world: along (cos, sin) of this, and across it. */
export const LIE = 0.42;
const [C, S] = [Math.cos(LIE), Math.sin(LIE)];
const [WIDE, DEEP] = [82, 54]; // m, a plot
export const BUND = 1.7; // m from a plot's edge its crop starts
const ROUND = 640; // m from a village its fields reach

export type Farmland = ReturnType<typeof makeFarmland>;

/** 0–1: how likely tea is to be grown at (x, z): in the green foothills, where the mountains begin, and all round the city that lives by it. */
export function teaCountry(f: Pick<Fields, 'seed' | 'alpine' | 'arid' | 'continent'> & { cities?: City[] }) {
  const hills = new SimplexNoise({ random: mulberry32(hash(f.seed, 195)) });
  const towns = (f.cities ?? []).filter((c) => themeOf(c).land === 'hills');
  return (x: number, z: number) => {
    const a = f.alpine(x, z);
    if (a > 0.75) return 0;
    for (const c of towns) {
      const near = smoothstep(c.ring + 3400, c.ring + 2000, Math.hypot(x - c.x, z - c.z)) * (1 - smoothstep(0, 0.1, f.arid(x, z)));
      if (near > 0.5) return near;
    }
    if (a <= 0) return 0;
    return smoothstep(0, 0.06, a) * smoothstep(0.75, 0.5, a) * smoothstep(-0.05, 0.12, hills.noise(x / 4200, z / 4200)) * (1 - smoothstep(0, 0.1, f.arid(x, z))) * smoothstep(0.2, 0.3, f.continent(x, z));
  };
}

/** `villages(x0, z0, x1, z1)`: their middles in a box. `taken(x, z)`: is (x, z) a cornfield's or a landmark's? */
export function makeFarmland(f: Fields, villages: (x0: number, z0: number, x1: number, z1: number) => [number, number][], taken: (x: number, z: number) => boolean) {
  const seed = f.seed;
  const plains = new SimplexNoise({ random: mulberry32(hash(seed, 194)) });
  const tea = teaCountry(f);

  /** What is sown on the plot whose middle is (x, z), its own numbers u (0–1). */
  function sown(x: number, z: number, u: (n: number) => number): number {
    const c = f.continent(x, z);
    if (c < 0.1 || f.water(x, z) < 40 || f.cityAt(x, z, 160) || f.trackAt(x, z, 160) || f.isles.at(x, z, 400) || f.wonders.at(x, z, 60) || taken(x, z)) return 0;
    const t = tea(x, z);
    if (t > 0) return u(0) < t * 0.94 ? TEA : 0;
    if (f.alpine(x, z) > 0.1 || f.arid(x, z) > 0.3 || f.jungle(x, z) > 0.45 || f.woods(x, z) > 0.52) return 0;
    let near = Infinity;
    for (const [vx, vz] of villages(x - ROUND, z - ROUND, x + ROUND, z + ROUND)) near = Math.min(near, Math.hypot(vx - x, vz - z));
    if (near < 150) return 0;
    const open = 0.9 * smoothstep(0.08, 0.2, plains.noise(x / 5200, z / 5200) + 0.25 * plains.noise(x / 900, z / 900));
    if (u(0) > Math.max(open, 0.95 * smoothstep(ROUND, ROUND - 260, near))) return 0;
    // Rice where the land is wet; else wheat for the most part, a stretch of mustard here and there, some of it resting.
    const v = u(1);
    if (f.water(x, z) < 420 || f.jungle(x, z) > 0.1) return v < 0.72 ? PADDY : v < 0.84 ? CANE : PLOUGHED;
    const yellow = 0.12 + 0.4 * smoothstep(0.1, 0.4, plains.noise(x / 700 + 40, z / 700));
    return v < yellow ? MUSTARD : v < yellow + 0.34 ? WHEAT : v < yellow + 0.46 ? PLOUGHED : v < yellow + 0.58 ? STUBBLE : v < yellow + 0.66 ? PULSES : v < yellow + 0.72 ? CANE : 0;
  }

  const plots = new Map<number, number>();
  // Its lines, set off a little from even: the columns', and in each column its own rows'.
  const column = (i: number) => (i + 0.3 * (2 * rand(seed, i, 0, 196) - 1)) * WIDE;
  const row = (i: number, j: number) => (j + 0.3 * (2 * rand(seed, i, j, 197) - 1)) * DEEP;
  const middle = (i: number, j: number): [number, number] => {
    const [u, w] = [(column(i) + column(i + 1)) / 2, (row(i, j) + row(i, j + 1)) / 2];
    return [u * C - w * S, u * S + w * C];
  };
  /** Plot (i, j)'s code. */
  function crop(i: number, j: number): number {
    const key = (i + 32768) * 65536 + (j + 32768);
    let v = plots.get(key);
    if (v === undefined) {
      v = sown(...middle(i, j), (n) => rand(seed, i, j, 198 + n));
      if (v) v = (v + 16 * Math.floor(rand(seed, i, j, 201) * 4)) * (rand(seed, i, j, 200) < 0.5 ? -1 : 1);
      if (plots.size >= 8192) plots.delete(plots.keys().next().value!);
      plots.set(key, v);
    }
    return v;
  }
  /** The plot (x, z) is in: its code, and m to its nearest edge. */
  function at(x: number, z: number): [code: number, edge: number] {
    const [u, w] = [x * C + z * S, z * C - x * S];
    let i = Math.floor(u / WIDE);
    if (u < column(i)) i--;
    else if (u >= column(i + 1)) i++;
    let j = Math.floor(w / DEEP);
    if (w < row(i, j)) j--;
    else if (w >= row(i, j + 1)) j++;
    return [crop(i, j), Math.min(u - column(i), column(i + 1) - u, w - row(i, j), row(i, j + 1) - w)];
  }
  return {
    tea,
    at,
    /** The plots whose middles are in a box, the heading (yaw) of their rows, and numbers (0–1) of their own. */
    plots(x0: number, z0: number, x1: number, z1: number) {
      const out: { x: number; z: number; crop: number; yaw: number; u: (n: number) => number }[] = [];
      const [us, ws] = [[x0, x1].flatMap((x) => [z0, z1].map((z) => x * C + z * S)), [x0, x1].flatMap((x) => [z0, z1].map((z) => z * C - x * S))];
      for (let i = Math.floor(Math.min(...us) / WIDE) - 1; i <= Math.ceil(Math.max(...us) / WIDE); i++) {
        for (let j = Math.floor(Math.min(...ws) / DEEP) - 1; j <= Math.ceil(Math.max(...ws) / DEEP); j++) {
          const [x, z] = middle(i, j);
          if (x >= x0 && x < x1 && z >= z0 && z < z1 && crop(i, j)) out.push({ x, z, crop: cropOf(crop(i, j)), yaw: crop(i, j) > 0 ? -LIE : Math.PI / 2 - LIE, u: (n) => rand(seed, i, j, 210 + n) });
        }
      }
      return out;
    },
  };
}
