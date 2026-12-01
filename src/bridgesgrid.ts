// Bridges, pure: islands on a grid, each with the number of bridges it takes. Bridges run straight between islands
// that see each other along a row or column, one or two between a pair, never crossing, and every island ends up joined
// to every other. The generator grows islands out from one, adds a few loops, and keeps a layout only when the solver
// finds exactly one answer.
import { random } from './sudokugrid.ts';

export interface Island { x: number; y: number; n: number }
/** A pair of islands that see each other (a left of or above b), and the pairs whose bridges would cross it. */
export interface Edge { a: number; b: number; cross: number[] }
export interface Puzzle { size: number; islands: Island[]; edges: Edge[]; solution: number[] }

/** Every pair of islands with a clear line between them. */
export function edgesOf(size: number, islands: { x: number; y: number }[]): Edge[] {
  const at = new Map(islands.map((s, i) => [s.y * size + s.x, i]));
  const edges: Edge[] = [];
  islands.forEach((s, i) => {
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      for (let x = s.x + dx, y = s.y + dy; x < size && y < size; x += dx, y += dy) {
        const j = at.get(y * size + x);
        if (j === undefined) continue;
        edges.push({ a: i, b: j, cross: [] });
        break;
      }
    }
  });
  const flat = (e: Edge) => islands[e.a].y === islands[e.b].y;
  edges.forEach((e, k) => {
    if (!flat(e)) return;
    const y = islands[e.a].y, x1 = islands[e.a].x, x2 = islands[e.b].x;
    edges.forEach((f, m) => {
      if (flat(f)) return;
      const x = islands[f.a].x, y1 = islands[f.a].y, y2 = islands[f.b].y;
      if (x1 < x && x < x2 && y1 < y && y < y2) {
        e.cross.push(m);
        f.cross.push(k);
      }
    });
  });
  return edges;
}

/** Islands joined (by edges with a bridge, `on`) into one piece. */
export function joined(count: number, edges: Edge[], on: (k: number) => boolean) {
  const seen = new Set([0]);
  for (let grew = true; grew; ) {
    grew = false;
    edges.forEach((e, k) => {
      if (!on(k) || seen.has(e.a) === seen.has(e.b)) return;
      seen.add(e.a).add(e.b);
      grew = true;
    });
  }
  return seen.size === count;
}

/** Up to `limit` answers (bridges per edge); null when the search passes `budget` steps. */
export function solveBridges(islands: Island[], edges: Edge[], limit = 2, budget = Infinity): number[][] | null {
  const touching = islands.map((_, i) => edges.flatMap((e, k) => (e.a === i || e.b === i ? [k] : [])));
  const found: number[][] = [];
  let steps = 0;
  // Each edge holds lo..hi bridges; narrow them until nothing changes: an island's number bounds each of its edges by
  // what the others can and must take, and a bridge rules out every edge that crosses it.
  const narrow = (lo: number[], hi: number[]) => {
    for (let changed = true; changed; ) {
      changed = false;
      for (let i = 0; i < islands.length; i++) {
        const t = touching[i], need = islands[i].n;
        let sumLo = 0, sumHi = 0;
        for (const k of t) [sumLo, sumHi] = [sumLo + lo[k], sumHi + hi[k]];
        if (sumLo > need || sumHi < need) return false;
        for (const k of t) {
          const l = Math.max(lo[k], need - (sumHi - hi[k])), h = Math.min(hi[k], need - (sumLo - lo[k]));
          if (l > h) return false;
          if (l !== lo[k] || h !== hi[k]) {
            [sumLo, sumHi] = [sumLo - lo[k] + l, sumHi - hi[k] + h];
            [lo[k], hi[k], changed] = [l, h, true];
          }
        }
      }
      for (let k = 0; k < edges.length; k++) {
        if (!lo[k]) continue;
        for (const m of edges[k].cross) {
          if (lo[m]) return false;
          if (hi[m]) [hi[m], changed] = [0, true];
        }
      }
    }
    return joined(islands.length, edges, (k) => hi[k] > 0); // all must still be able to join up
  };
  const search = (lo: number[], hi: number[]): boolean => {
    if (++steps > budget) return true;
    if (!narrow(lo, hi)) return false;
    const k = lo.findIndex((l, j) => l < hi[j]);
    if (k < 0) {
      if (joined(islands.length, edges, (j) => lo[j] > 0)) found.push(lo.slice());
      return found.length >= limit;
    }
    for (let v = lo[k]; v <= hi[k]; v++) {
      const l = lo.slice(), h = hi.slice();
      [l[k], h[k]] = [v, v];
      if (search(l, h)) return true;
    }
    return false;
  };
  search(edges.map(() => 0), edges.map(() => 2));
  return steps > budget ? null : found;
}

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** A puzzle with exactly one answer, about `count` islands on a `size` × `size` grid. */
export function generate(seed: number, size = 9, count = 18): Puzzle {
  const rand = random(seed);
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)];
  for (;;) {
    const spots = [{ x: Math.floor(rand() * size), y: Math.floor(rand() * size) }];
    const taken = new Set([spots[0].y * size + spots[0].x]); // cells with an island
    const spanned = new Set<number>(); // cells under a bridge
    const links: [number, number, number][] = []; // island, island, bridges
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size;
    const free = (x: number, y: number) => inside(x, y) && !taken.has(y * size + x) && !spanned.has(y * size + x);
    for (let tries = 0; spots.length < count && tries < 400; tries++) {
      const from = Math.floor(rand() * spots.length), s = spots[from], [dx, dy] = pick(SIDES);
      const len = 2 + Math.floor(rand() * (size / 2)), x = s.x + dx * len, y = s.y + dy * len;
      if (!free(x, y) || SIDES.some(([u, v]) => inside(x + u, y + v) && taken.has((y + v) * size + x + u))) continue; // no island right beside
      let clear = true;
      for (let k = 1; k < len && clear; k++) clear = free(s.x + dx * k, s.y + dy * k);
      if (!clear) continue;
      for (let k = 1; k < len; k++) spanned.add((s.y + dy * k) * size + s.x + dx * k);
      taken.add(y * size + x);
      links.push([from, spots.length, rand() < 0.35 ? 2 : 1]);
      spots.push({ x, y });
    }
    if (spots.length < count - 2) continue;
    const edges = edgesOf(size, spots), solution = edges.map(() => 0);
    for (const [i, j, n] of links) solution[edges.findIndex((e) => (e.a === i && e.b === j) || (e.a === j && e.b === i))] = n;
    // A few loops: more bridges where nothing crosses them.
    edges.forEach((e, k) => {
      if (!solution[k] && rand() < 0.3 && e.cross.every((m) => !solution[m])) solution[k] = rand() < 0.3 ? 2 : 1;
    });
    const islands = spots.map((s, i) => ({ ...s, n: edges.reduce((sum, e, k) => sum + (e.a === i || e.b === i ? solution[k] : 0), 0) }));
    const found = solveBridges(islands, edges, 2, 20000);
    if (found?.length === 1) return { size, islands, edges, solution };
  }
}

/** Today's puzzle: the same for everyone on a date. */
export const daily = (date: Date) => generate((date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()) * 10 + 3);
