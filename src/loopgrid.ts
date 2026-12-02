// Loop, pure: a 7×7 grid of squares, some with a number. One closed line runs along the squares' sides, never branching
// or crossing itself, and each number counts the sides of its square the line runs along. The line is the edge of a
// random region of squares (in one piece, no holes, no squares meeting only at a corner); numbers are then taken away
// while the solver still finds exactly one answer, keeping at least half of them so it stays gentle.
import { random } from './sudokugrid.ts';

export const SIZE = 7;
const N = SIZE + 1; // dots along a side
const FLAT = SIZE * N; // across edges come first
export const EDGES = 2 * FLAT;
export const MIN_CLUES = Math.ceil((SIZE * SIZE) / 2);
const BUDGET = 50_000;

/** Edge ids: across edge c on dot row r (r 0..SIZE), then down edge r on dot column c. */
export const across = (r: number, c: number) => r * SIZE + c;
export const down = (r: number, c: number) => FLAT + r * N + c;
/** The two dots, [row, column], an edge joins. */
export function ends(e: number): [[number, number], [number, number]] {
  if (e < FLAT) {
    const r = Math.floor(e / SIZE), c = e % SIZE;
    return [[r, c], [r, c + 1]];
  }
  const r = Math.floor((e - FLAT) / N), c = (e - FLAT) % N;
  return [[r, c], [r + 1, c]];
}
/** Each square's sides: top, right, bottom, left. */
export const SIDES = Array.from({ length: SIZE * SIZE }, (_, i) => {
  const r = Math.floor(i / SIZE), c = i % SIZE;
  return [across(r, c), down(r, c + 1), across(r + 1, c), down(r, c)];
});
/** The edges meeting at each dot (r * N + c), and each edge's two dots. */
const AT = Array.from({ length: N * N }, (_, v) => {
  const r = Math.floor(v / N), c = v % N;
  return [c > 0 ? across(r, c - 1) : -1, c < SIZE ? across(r, c) : -1, r > 0 ? down(r - 1, c) : -1, r < SIZE ? down(r, c) : -1].filter((e) => e >= 0);
});
const DOTS = Array.from({ length: EDGES }, (_, e) => ends(e).map(([r, c]) => r * N + c));

/** 1 when the edges on (1) make one closed line, -1 when a closed line leaves other edges on outside it, else 0. Needs
 * no dot with more than two edges on. */
function closed(s: ArrayLike<number>): number {
  let total = 0;
  for (let e = 0; e < EDGES; e++) if (s[e] === 1) total++;
  const seen = new Uint8Array(EDGES);
  for (let e = 0; e < EDGES; e++) {
    if (s[e] !== 1 || seen[e]) continue;
    seen[e] = 1;
    for (let cur = e, dot = DOTS[e][1], len = 1; ;) { // walk one way round until the line ends or comes back
      const next = AT[dot].find((f) => f !== cur && s[f] === 1);
      if (next === undefined) break;
      if (next === e) return len === total ? 1 : -1;
      seen[next] = 1;
      len++;
      cur = next;
      dot = DOTS[next][0] === dot ? DOTS[next][1] : DOTS[next][0];
    }
  }
  return 0;
}

/** True when the edges on (1) make one closed line that meets every number (-1 is a square without one). */
export function solved(clues: number[], on: ArrayLike<number>) {
  const s = Array.from({ length: EDGES }, (_, e) => (on[e] === 1 ? 1 : 0));
  const count = (edges: number[]) => edges.reduce((n, e) => n + s[e], 0);
  return AT.every((edges) => count(edges) === 0 || count(edges) === 2) && clues.every((k, i) => k < 0 || count(SIDES[i]) === k) && closed(s) === 1;
}

/** Up to `limit` answers (1 for each edge on the line, else 0); null when the search passes `budget` steps. */
export function solveLoop(clues: number[], limit = 2, budget = Infinity): number[][] | null {
  const found: number[][] = [];
  let steps = 0;
  // Each edge is on (1), off (0) or open (-1). Settle what follows until nothing changes: a number with all its lines
  // (or all its room) leaves the rest off (or on); a dot takes no line or two, so a line end with one way out goes on.
  const narrow = (s: Int8Array) => {
    for (let changed = true; changed; ) {
      changed = false;
      for (let i = 0; i < clues.length; i++) {
        const k = clues[i];
        if (k < 0) continue;
        let on = 0, open = 0;
        for (const e of SIDES[i]) {
          if (s[e] === 1) on++;
          else if (s[e] < 0) open++;
        }
        if (on > k || on + open < k) return false;
        if (!open || (on !== k && on + open !== k)) continue;
        for (const e of SIDES[i]) if (s[e] < 0) s[e] = on === k ? 0 : 1;
        changed = true;
      }
      for (const edges of AT) {
        let on = 0, open = 0, last = -1;
        for (const e of edges) {
          if (s[e] === 1) on++;
          else if (s[e] < 0) [open, last] = [open + 1, e];
        }
        if (on > 2 || (on === 1 && !open)) return false;
        if (!open) continue;
        if (on === 1 && open === 1) s[last] = 1;
        else if (on === 2 || (on === 0 && open === 1)) {
          for (const e of edges) if (s[e] < 0) s[e] = 0;
        } else continue;
        changed = true;
      }
    }
    return true;
  };
  const search = (s: Int8Array): boolean => {
    if (++steps > budget) return true;
    if (!narrow(s)) return false;
    const c = closed(s);
    if (c < 0) return false;
    if (c > 0) { // the line is closed: everything else is off, and every number must be met
      for (let e = 0; e < EDGES; e++) if (s[e] < 0) s[e] = 0;
      if (!clues.every((k, i) => k < 0 || SIDES[i].reduce((n, e) => n + s[e], 0) === k)) return false;
      found.push(Array.from(s));
      return found.length >= limit;
    }
    // Go on from a line end if there is one, else try any open edge.
    let pick = -1;
    for (const edges of AT) {
      const ons = edges.filter((e) => s[e] === 1).length, open = edges.find((e) => s[e] < 0);
      if (ons === 1 && open !== undefined) {
        pick = open;
        break;
      }
    }
    if (pick < 0) pick = s.indexOf(-1);
    if (pick < 0) return false; // all decided, no single loop
    for (const v of [1, 0]) {
      const t = s.slice();
      t[pick] = v;
      if (search(t)) return true;
    }
    return false;
  };
  search(new Int8Array(EDGES).fill(-1));
  return steps > budget ? null : found;
}

const near = (region: Uint8Array, i: number) => {
  const r = Math.floor(i / SIZE), c = i % SIZE;
  return (r > 0 ? region[i - SIZE] : 0) + (r < SIZE - 1 ? region[i + SIZE] : 0) + (c > 0 ? region[i - 1] : 0) + (c < SIZE - 1 ? region[i + 1] : 0);
};

/** In one piece is given (it only grows by neighbours); true when it has no holes and no squares meeting only at a
 * corner, so its edge is one simple closed line. */
export function fine(region: Uint8Array) {
  const at = (r: number, c: number) => r >= 0 && c >= 0 && r < SIZE && c < SIZE && region[r * SIZE + c] === 1;
  for (let r = -1; r < SIZE; r++) {
    for (let c = -1; c < SIZE; c++) {
      const a = at(r, c), b = at(r, c + 1);
      if (a !== b && a === at(r + 1, c + 1) && b === at(r + 1, c)) return false;
    }
  }
  const out = new Uint8Array(SIZE * SIZE), stack: number[] = []; // squares outside that reach the grid's edge
  const reach = (i: number) => {
    out[i] = 1;
    stack.push(i);
  };
  for (let i = 0; i < SIZE * SIZE; i++) {
    const r = Math.floor(i / SIZE), c = i % SIZE;
    if (!region[i] && (r === 0 || c === 0 || r === SIZE - 1 || c === SIZE - 1)) reach(i);
  }
  while (stack.length) {
    const i = stack.pop()!, r = Math.floor(i / SIZE), c = i % SIZE;
    for (const j of [r > 0 ? i - SIZE : -1, r < SIZE - 1 ? i + SIZE : -1, c > 0 ? i - 1 : -1, c < SIZE - 1 ? i + 1 : -1]) {
      if (j >= 0 && !region[j] && !out[j]) reach(j);
    }
  }
  return region.every((v, i) => v || out[i]);
}

/** A region of about `size` squares grown from one, square by square, keeping it fine. */
function grow(rand: () => number, size: number) {
  const region = new Uint8Array(SIZE * SIZE);
  region[Math.floor(rand() * region.length)] = 1;
  for (let count = 1, tries = 0; count < size && tries < 500; tries++) {
    const edge = [...region.keys()].filter((i) => !region[i] && near(region, i) > 0);
    // of two picks, the one touching fewer squares: thin arms make a winding line
    const a = edge[Math.floor(rand() * edge.length)], b = edge[Math.floor(rand() * edge.length)];
    const i = near(region, a) <= near(region, b) ? a : b;
    region[i] = 1;
    if (fine(region)) count++;
    else region[i] = 0;
  }
  return region;
}

export interface Puzzle { clues: number[]; solution: number[] }

/** A puzzle with exactly one answer and at least MIN_CLUES numbers (-1 for a square without one). */
export function generate(seed: number): Puzzle {
  const rand = random(seed);
  for (;;) {
    const region = grow(rand, 16 + Math.floor(rand() * 10));
    const inside = (r: number, c: number) => r >= 0 && c >= 0 && r < SIZE && c < SIZE && region[r * SIZE + c] === 1;
    const solution = Array.from({ length: EDGES }, (_, e) => {
      const [[r, c]] = ends(e); // on where the squares either side differ
      return Number(e < FLAT ? inside(r - 1, c) !== inside(r, c) : inside(r, c - 1) !== inside(r, c));
    });
    const clues = SIDES.map((sides) => sides.reduce((n, e) => n + solution[e], 0));
    if (solveLoop(clues, 2, BUDGET)?.length !== 1) continue;
    const order = [...clues.keys()];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    let left = clues.length;
    for (const i of order) {
      if (left <= MIN_CLUES) break;
      const k = clues[i];
      clues[i] = -1;
      if (solveLoop(clues, 2, BUDGET)?.length === 1) left--;
      else clues[i] = k;
    }
    return { clues, solution };
  }
}

/** Today's puzzle: the same for everyone on a date. */
export const daily = (date: Date) => generate((date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()) * 10 + 4);
