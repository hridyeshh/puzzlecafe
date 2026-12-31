// The ground of every solid world, from the size of a continent down to a stone's: its height at a point and its colour.
// Pure, and the same everywhere: tile workers build it (globe.ts) and the ship lands on it (flight.ts). Where a world has
// been measured its real heights come first, and noise and craters fill in what is finer than they are.
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import type { Body } from './bodies.ts';
import { hash, mulberry32 } from '../world/hash.ts';

const [W, H] = [1024, 512]; // of the measured heights, 180° W at the left, the north at the top
/** Measured heights: the whole world's in metres, and (on Earth) the country round the launch site's in decimetres. */
export interface Dem {
  all?: Int16Array;
  home?: { up: [number, number, number]; east: [number, number, number]; north: [number, number, number]; sizes: number[]; grids: Int16Array[] };
}
export const HOME = 512; // points along a side of the home country's grids

const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface Spot {
  h: number; // m above the world's own radius
  sea: number; // 0–1: open water
  dark: number; // −1–1: how the ground's own shade varies
  mark: number; // 0–1: cracks, the floors of volcanoes: the third tone
  fresh: number; // 0–1: bright, thrown out by a young crater
  ice: number; // 0–1: frozen, near the poles
}
export const newSpot = (): Spot => ({ h: 0, sea: 0, dark: 0, mark: 0, fresh: 0, ice: 0 });

export function makeGround(b: Body, dem: Dem = {}) {
  let id = 7;
  for (const c of b.id) id = hash(id, c.charCodeAt(0));
  const noise = new SimplexNoise({ random: mulberry32(id) });
  const wide = new SimplexNoise({ random: mulberry32(hash(id, 2)) });
  const { radius: R, skin } = b;
  const widest = Math.min(R * 0.5, 90_000); // m: the longest waves of its hills
  const bits = new Float64Array(6);

  /** The measured height at a direction, smoothly between the points. */
  function measured(grid: Int16Array, x: number, y: number, z: number): number {
    const u = (Math.atan2(-z, x) / (2 * Math.PI) + 0.5) * W - 0.5;
    const v = (0.5 - Math.asin(Math.max(-1, Math.min(1, y))) / Math.PI) * H - 0.5;
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [fu, fv] = [u - i, v - j];
    const at = (a: number, c: number) => {
      const row = Math.min(H - 1, Math.max(0, j + c));
      return grid[row * W + ((((i + a) % W) + W) % W)];
    };
    // A cubic B-spline: no creases where the points are 20 km apart.
    const w = (t: number) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
    const [wu, wv] = [w(fu), w(fv)];
    let sum = 0;
    for (let c = 0; c < 4; c++) for (let a = 0; a < 4; a++) sum += at(a - 1, c - 1) * wu[a] * wv[c];
    return sum;
  }

  /** The country round the launch site: its height, and how much of it there is here (0 beyond it). */
  function country(x: number, y: number, z: number): [number, number] {
    const { up, east, north, sizes, grids } = dem.home!;
    const away = x * up[0] + y * up[1] + z * up[2];
    if (away < 0.9995) return [0, 0];
    const [e, n] = [(x * east[0] + y * east[1] + z * east[2]) * R, (x * north[0] + y * north[1] + z * north[2]) * R];
    const far = Math.max(Math.abs(e), Math.abs(n));
    const read = (k: number) => {
      const [u, v] = [(e / sizes[k] + 0.5) * HOME - 0.5, (0.5 - n / sizes[k]) * HOME - 0.5];
      const [i, j] = [Math.max(0, Math.min(HOME - 2, Math.floor(u))), Math.max(0, Math.min(HOME - 2, Math.floor(v)))];
      const [fu, fv] = [Math.min(1, Math.max(0, u - i)), Math.min(1, Math.max(0, v - j))];
      const g = grids[k];
      const o = j * HOME + i;
      return ((g[o] * (1 - fu) + g[o + 1] * fu) * (1 - fv) + (g[o + HOME] * (1 - fu) + g[o + HOME + 1] * fu) * fv) / 10;
    };
    if (far > sizes[1] / 2) return [0, 0];
    const near = 1 - ss(sizes[0] * 0.42, sizes[0] * 0.5, far);
    return [near > 0 ? read(0) * near + (near < 1 ? read(1) * (1 - near) : 0) : read(1), 1 - ss(sizes[1] * 0.3, sizes[1] * 0.46, Math.hypot(e, n))];
  }

  /** Craters `size` m apart at a direction: their height, and in `out` what they colour. */
  function craters(px: number, py: number, pz: number, size: number, thick: number, salt: number, out: Spot, spots: boolean): number {
    const [gx, gy, gz] = [px / size, py / size, pz / size];
    const [i0, j0, k0] = [Math.floor(gx - 0.5), Math.floor(gy - 0.5), Math.floor(gz - 0.5)];
    const seed = hash(id, salt);
    let sum = 0;
    for (let q = 0; q < 8; q++) {
      const [i, j, k] = [i0 + (q & 1), j0 + ((q >> 1) & 1), k0 + (q >> 2)];
      const n = hash(seed, i, j, k);
      if ((n & 1023) / 1023 > thick) continue;
      // Its middle, jittered in its cell and brought to the ground.
      let [cx, cy, cz] = [i + 0.5 + (((n >>> 10) & 127) / 127 - 0.5) * 0.5, j + 0.5 + (((n >>> 17) & 127) / 127 - 0.5) * 0.5, k + 0.5 + (((n >>> 24) & 127) / 127 - 0.5) * 0.5];
      const off = Math.hypot(cx, cy, cz);
      if (Math.abs(off - R / size) > 0.35) continue; // farther, and a neighbour outside these eight could reach here too
      const l = R / (off * size);
      [cx, cy, cz] = [cx * l, cy * l, cz * l];
      const d = Math.hypot(cx - gx, cy - gy, cz - gz);
      const n2 = hash(n, 5);
      const r = 0.11 + 0.22 * ((n2 & 1023) / 1023) ** 2;
      const x = d / r;
      if (x > 2) continue;
      const m = r * size; // its radius, m
      const flat = Math.min(1, (9000 / m) ** 0.55); // the big ones are shallow for their width
      if (spots) {
        // Io's: a dark floor, and a ring of what it threw out.
        out.mark = Math.max(out.mark, 1 - ss(0.2, 0.42, x));
        out.dark += 0.5 * ss(0.5, 0.8, x) * (1 - ss(0.9, 1.5, x));
        sum -= 60 * (1 - ss(0.2, 0.36, x));
        continue;
      }
      const deep = 0.3 * m * flat;
      const old = 0.25 + 0.75 * (((n2 >>> 10) & 255) / 255); // worn down since
      if (x < 1) sum += old * (deep * Math.max(x * x * 1.25 - 1.02, -0.86 + 0.12 * flat) + 0.06 * m * flat * ss(0.55, 1, x));
      else sum += old * deep * 0.43 * (1 - ss(1, 1.9, x)) ** 2.2;
      if (flat < 0.75 && x < 0.16) sum += old * deep * 0.5 * (1 - x / 0.16); // a peak in the middle
      if (old > 0.94) out.fresh = Math.max(out.fresh, 1 - ss(0.7, 2, x));
    }
    return sum;
  }

  return {
    /** Everything about the ground at the unit direction (x, y, z) of its own frame, down to what is `fine` m across. */
    at(x: number, y: number, z: number, fine: number, out: Spot): Spot {
      out.h = out.sea = out.dark = out.mark = out.fresh = out.ice = 0;
      const [px, py, pz] = [x * R, y * R, z * R];
      let base = 0;
      let rough = 1; // how much of its hills there are here
      let known = widest;
      if (skin.lumps) base += R * skin.lumps * (wide.noise3d(x * 0.9 + 3, y * 0.9, z * 0.9) * 0.8 + 0.3 * wide.noise3d(x * 2.1, y * 2.1 + 5, z * 2.1));
      if (dem.all) {
        base += measured(dem.all, x, y, z);
        known = (R * 2 * Math.PI) / W; // finer than this is ours to make up
      }
      if (b.id === 'earth') {
        const land = ss(4, 60, base);
        rough = land * (0.12 + ss(150, 2600, base));
        out.sea = 1 - land;
        base *= land;
        if (dem.home) {
          const [h, own] = country(x, y, z);
          if (own > 0) {
            base += (h - base) * own;
            rough *= 1 - own;
            out.sea += ((h < 0.4 ? 1 : 0) - out.sea) * own;
          }
        }
      }
      if (skin.sea !== undefined) {
        // Shores of its own: land where long waves rise over a level that leaves so much of it under water.
        const land = wide.noise3d(x * 1.5 + 9, y * 1.5, z * 1.5) * 0.6 + wide.noise3d(x * 3.6, y * 3.6 + 4, z * 3.6) * 0.3 + noise.noise3d(x * 9, y * 9, z * 9 + 2) * 0.14 + noise.noise3d(x * 31, y * 31, z * 31) * 0.05 - (skin.sea - 0.5) * 1.15;
        base += land * skin.relief * 1.7;
        rough = 0.05 + 0.95 * ss(0, 0.3, land);
        if (!skin.lava) out.ice = ss(0.86, 0.93, Math.abs(y) + 0.09 * noise.noise3d(x * 7, y * 7 + 3, z * 7));
      }
      // Hills: waves of every length from the longest down to what can be seen, each shorter one lower.
      let sum = 0;
      if (rough > 0) {
        const plain = b.id === 'earth' ? 1 : 0.35 + 0.65 * ss(-0.35, 0.45, wide.noise3d((px / widest) * 0.7, (py / widest) * 0.7, (pz / widest) * 0.7));
        let k = 0;
        for (let l = widest; l > fine * 2; l *= 0.47, k++) {
          const s = 1 / l;
          let v = noise.noise3d(px * s + k * 17, py * s, pz * s);
          if (k % 3 === 1) v = 0.7 - 1.6 * Math.abs(v); // some of them ridged
          const share = l > known ? 0.15 : 1; // what was measured has the long ones already
          sum += v * skin.relief * plain * (l / widest) ** 0.88 * share;
          if (k > 0 && k < 7) bits[k - 1] = v;
        }
        out.dark = (bits[0] + bits[1] + 0.8 * bits[2] + 0.6 * bits[3]) * 0.3;
      }
      if (skin.craters) {
        let k = 0;
        for (let size = Math.min(R * 0.9, 420_000); size > Math.max(fine * 5, 5); size *= 0.42, k++) {
          if (dem.all && size * 0.3 > known) continue; // the big ones are measured
          sum += craters(px, py, pz, size, skin.craters * (size < 300 ? 0.6 : 0.9), 40 + k, out, false);
        }
      }
      if (b.id === 'io') for (const [k, size] of [420_000, 230_000, 130_000].entries()) sum += craters(px, py, pz, size, 0.9, 60 + k, out, true);
      if (skin.cracks) {
        // Ridged ice: long lines crossing each other, a groove down the middle of each.
        for (let k = 0, l = 260_000; l > Math.max(fine * 3, 700) && k < 6; k++, l *= 0.4) {
          if (l > R * 0.8) continue;
          const bend = noise.noise3d(px / (l * 2.4) + 40 + k * 9, py / (l * 2.4), pz / (l * 2.4));
          const v = Math.abs(noise.noise3d((px / l) * 0.8 + bend * 0.6, (py / l) * 0.8 + k * 31, (pz / l) * 0.8 - bend * 0.6));
          const line = 1 - ss(0, 0.05, v);
          sum += skin.cracks * l * 0.0016 * (line - 0.75 * (1 - ss(0, 0.013, v)));
          out.mark = Math.max(out.mark, line * skin.cracks * (k < 4 ? 0.9 : 0.4));
        }
      }
      out.h = base + sum * rough;
      if (skin.sea !== undefined) {
        out.sea = 1 - ss(-4, 9, out.h);
        out.h = Math.max(0, out.h);
        if (out.ice > 0.5) out.sea = 0; // frozen over
      }
      if (out.sea > 0.5) out.h = Math.max(0, out.h * (1 - out.sea));
      return out;
    },
  };
}
export type Ground = ReturnType<typeof makeGround>;

/** A vertex's shade at `s`, on ground whose steepness is `slope` (0 level, 1 a wall): what its picture is multiplied by, or its whole colour if it has none. */
export function shade(b: Body, s: Spot, slope: number, out: [number, number, number]): [number, number, number] {
  const { tones, map, sea, lava } = b.skin;
  const high = Math.min(1, Math.max(0, 0.5 + s.dark * 0.9 + s.fresh * 0.5));
  const steep = Math.min(1, Math.max(0, (slope - 0.25) * 2.2));
  for (let k = 0; k < 3; k++) {
    let c = tones[0][k] + (tones[1][k] - tones[0][k]) * high;
    c += (tones[2][k] - c) * Math.max(steep * 0.8, s.mark);
    c *= 1 + 0.3 * s.fresh;
    if (sea !== undefined) {
      c += (0.87 + 0.02 * k - c) * s.ice;
      c += ((lava ? 0.03 : [0.012, 0.034, 0.06][k]) - c) * s.sea;
    }
    out[k] = map ? Math.min(1.9, c / ((tones[0][k] + tones[1][k]) / 2)) : c;
  }
  return out;
}
