// Salt flats: pans in the desert that what rain there is runs down into and dries on, leaving a white crust, level from
// edge to edge. One at most to a CELL-metre square, where the land was levelest already. The land comes to the pan's level
// around it, roads cross it on a low bank, and brine stands in its hollows; after rain, all over it. Pure.
import { smoothstep } from './fields.ts';
import { hash, rand } from './hash.ts';
import type { WaterMesh } from './rivers.ts';

export interface Pan {
  id: string;
  x: number;
  z: number;
  r: number; // m from its middle to its edge, more or less (`edgeOf`)
  level: number; // the salt's height, m
  turn: [number, number, number]; // which way its bays and points lie
  town?: number; // m from its middle that is clear of salt, for the city that stands there
}
/** How a point lies to the salt flat by it: m from its edge (below 0 on it, Infinity with none about), and the salt's height. */
export interface Brim {
  salt: number;
  pan: number;
}

export const RISE = 0.5; // m the roads stand over the salt
export const BRINE = 0.05; // m of water on it, where there is any
const CELL = 14000;
const TRIES = 40;
const REACH = 1400; // m beyond its edge that the land may take to come to its level
const WIDEST = 1.31; // times r, its farthest point
const WORST = 62; // m that land may have to come up or down
const SQUARE = 2048; // m: the pans about a point are looked up by these

/** m from the edge of `p`, about, below 0 on it. */
export function edgeOf(p: Pan, x: number, z: number): number {
  const [dx, dz] = [x - p.x, z - p.z];
  const [a, d] = [Math.atan2(dz, dx), Math.hypot(dx, dz)];
  const out = d - p.r * (1 + 0.16 * Math.sin(2 * a + p.turn[0]) + 0.1 * Math.sin(3 * a + p.turn[1]) + 0.05 * Math.sin(7 * a + p.turn[2]));
  return p.town ? Math.max(out, p.town * (1 + 0.03 * Math.sin(5 * a + p.turn[1]) + 0.02 * Math.sin(11 * a + p.turn[2])) - d) : out;
}

export type Pans = ReturnType<typeof makePans>;

/** `lie`: the land as it is without them: its height, how dry it is, and whether `r` m about a point are free of water, towns and the sea;
 * `own`: the pans that cities stand on. */
export function makePans(seed: number, own: Pan[], lie: { height(x: number, z: number): number; arid(x: number, z: number): number; free(x: number, z: number, r: number): boolean }) {
  const ring = (x: number, z: number, r: number): [number, number][] => Array.from({ length: 8 }, (_, k) => [x + Math.cos((k * Math.PI) / 4) * r, z + Math.sin((k * Math.PI) / 4) * r]);
  function decide(i: number, j: number): Pan | null {
    const salt = hash(seed, i, j, 220);
    let best: Pan | null = null;
    let least = WORST;
    for (let k = 0; k < TRIES; k++) {
      const u = (n: number) => rand(salt, k, n, 221);
      const [x, z, r] = [(i + 0.12 + 0.76 * u(0)) * CELL, (j + 0.12 + 0.76 * u(1)) * CELL, 950 + 450 * u(2)];
      if (lie.arid(x, z) < 0.95 || ring(x, z, r * 1.2).some(([a, b]) => lie.arid(a, b) < 0.8) || !lie.free(x, z, r * WIDEST) || own.some((p) => Math.hypot(p.x - x, p.z - z) < (p.r + r) * WIDEST + REACH)) continue;
      const land = [[x, z] as [number, number], ...ring(x, z, r * 0.5), ...ring(x, z, r), ...ring(x, z, r * 1.4)].map(([a, b]) => lie.height(a, b)).sort((a, b) => a - b);
      const level = land[4]; // low, so that most of the land about it comes down to it
      const off = Math.max(land[land.length - 1] - level, 2 * (level - land[0]));
      if (off < least) [least, best] = [off, { id: `${i},${j}`, x, z, r, level, turn: [u(3) * 6.283, u(4) * 6.283, u(5) * 6.283] }];
    }
    return best;
  }
  const made = new Map<string, Pan | null>();
  const of = (i: number, j: number) => {
    const key = `${i},${j}`;
    let p = made.get(key);
    if (p === undefined) made.set(key, (p = decide(i, j)));
    return p;
  };
  /** The pans that shape any of the land in a box. */
  function near(x0: number, z0: number, x1: number, z1: number): Pan[] {
    const out: Pan[] = [];
    const take = (p: Pan | null) => {
      const reach = p ? p.r * WIDEST + REACH : 0;
      if (p && p.x + reach > x0 && p.x - reach < x1 && p.z + reach > z0 && p.z - reach < z1) out.push(p);
    };
    own.forEach(take);
    for (let i = Math.floor((x0 - REACH) / CELL); i <= Math.floor((x1 + REACH) / CELL); i++) {
      for (let j = Math.floor((z0 - REACH) / CELL); j <= Math.floor((z1 + REACH) / CELL); j++) take(of(i, j));
    }
    return out;
  }
  const squares = new Map<number, Pan[]>();
  return {
    near,
    /** How (x, z) lies to the salt flat by it, into `out`. */
    at<T extends Brim>(x: number, z: number, out: T): T {
      out.salt = Infinity;
      const [i, j] = [Math.floor(x / SQUARE), Math.floor(z / SQUARE)];
      const key = (i + 1048576) * 2097152 + (j + 1048576);
      let by = squares.get(key);
      if (!by) squares.set(key, (by = near(i * SQUARE, j * SQUARE, (i + 1) * SQUARE, (j + 1) * SQUARE)));
      for (const p of by) {
        const d = edgeOf(p, x, z);
        if (d < out.salt) [out.salt, out.pan] = [d, p.level];
      }
      return out;
    },
    /** The pan (x, z) is on, if it is. */
    on: (x: number, z: number): Pan | null => near(x, z, x, z).find((p) => edgeOf(p, x, z) < 0) ?? null,
  };
}

/** Height h shaped by the salt flat by it: what roads run on there. `broad` m from a river, whose valley keeps its own. */
export function brought(h: number, { salt, pan }: Brim, broad: number): number {
  if (salt > REACH) return h;
  const to = pan + RISE - h;
  return h + to * (1 - smoothstep(0, Math.min(REACH, 300 + 22 * Math.abs(to)), salt)) * smoothstep(60, 500, broad);
}

const POOL = 62; // m from the middle of a flock that its water reaches, at most

/** The brine over the pans in the `size` m square at (x0, z0), as rivers.ts makes a lake's water; null where there is none.
 * `flow`: how sure it is to stand there however dry the weather (about the `flocks`), 0, 0, m from the edge. */
export function brineIn(pans: Pan[], x0: number, z0: number, size: number, flocks: [number, number][] = []): WaterMesh | null {
  const cell = 32;
  const n = size / cell + 1;
  const [position, flow, run, index]: number[][] = [[], [], [], []];
  for (const p of pans) {
    const base = position.length / 3;
    const off: number[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const [x, z] = [x0 + i * cell, z0 + j * cell];
        off.push(edgeOf(p, x, z));
        position.push(x - x0 - size / 2, p.level + BRINE, z - z0 - size / 2);
        flow.push(flocks.reduce((most, [a, b]) => Math.max(most, 1 - smoothstep(12, POOL, Math.hypot(a - x, b - z))), 0), 0, 0, off[off.length - 1]);
        run.push(x - x0, z - z0);
      }
    }
    for (let i = 0; i + 1 < n; i++) {
      for (let j = 0; j + 1 < n; j++) {
        const [a, b, c, d] = [i * n + j, i * n + j + 1, (i + 1) * n + j, (i + 1) * n + j + 1];
        if (Math.min(off[a], off[b], off[c], off[d]) < 0) index.push(base + a, base + b, base + c, base + c, base + b, base + d);
      }
    }
  }
  if (index.length === 0) return null;
  return { position: Float32Array.from(position), flow: Float32Array.from(flow), run: Float32Array.from(run), index: Uint32Array.from(index), falls: new Float32Array(), level: pans[0].level + BRINE };
}
