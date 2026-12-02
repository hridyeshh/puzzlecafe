// Kakuro, pure: a grid of black and white squares. Each run of white squares across or down adds up to the number in
// the black square before it, with no digit twice in a run. The top row and left column are black. The generator lays
// out a pattern mirrored through the centre (every white square in an across run and a down run of two or more, all in
// one piece), fills it with digits, and keeps it only when the solver finds exactly one answer.
import { random } from './sudokugrid.ts';

export interface Run { sum: number; cells: number[]; across: boolean }
/** size × size squares, row by row; solution holds 0 on black squares. */
export interface Puzzle { size: number; white: boolean[]; runs: Run[]; solution: number[] }

const MAX_RUN = 5;
const bit = (d: number) => 1 << d;
const ones = (m: number) => {
  let n = 0;
  for (; m; m &= m - 1) n++;
  return n;
};
/** COMBOS[count][sum]: every set of `count` different digits adding to `sum`, as masks (bit d for digit d). */
const COMBOS: number[][][] = Array.from({ length: 10 }, () => Array.from({ length: 46 }, () => []));
for (let m = 0; m < 512; m++) {
  let k = 0, s = 0;
  for (let d = 1; d <= 9; d++) if (m & (1 << (d - 1))) [k, s] = [k + 1, s + d];
  COMBOS[k][s].push(m << 1);
}

/** The runs of two or more white squares, across then down, sums 0 until filled. */
export function runsOf(size: number, white: boolean[]): Run[] {
  const runs: Run[] = [];
  for (const across of [true, false]) {
    for (let a = 0; a < size; a++) {
      let cells: number[] = [];
      for (let b = 0; b <= size; b++) {
        const i = across ? a * size + b : b * size + a;
        if (b < size && white[i]) cells.push(i);
        else {
          if (cells.length > 1) runs.push({ sum: 0, cells, across });
          cells = [];
        }
      }
    }
  }
  return runs;
}

/** Each square's across and down run (-1 where it has none). */
export function runsAt(size: number, runs: Run[]) {
  const at = Array.from({ length: size * size }, () => [-1, -1]);
  runs.forEach((run, k) => run.cells.forEach((i) => (at[i][run.across ? 0 : 1] = k)));
  return at;
}

/** Up to `limit` answers (a digit on each white square, 0 on black); null when the search passes `budget` steps. */
export function solveKakuro(size: number, white: boolean[], runs: Run[], limit = 2, budget = Infinity): number[][] | null {
  const at = runsAt(size, runs), values = Array<number>(size * size).fill(0), found: number[][] = [];
  const open = white.flatMap((w, i) => (w ? [i] : []));
  let steps = 0;
  // The digits a run can still take: those in some set of different digits that makes up what its sum still needs.
  const room = (run: Run) => {
    let used = 0, sum = run.sum, left = 0;
    for (const i of run.cells) {
      if (values[i]) [used, sum] = [used | bit(values[i]), sum - values[i]];
      else left++;
    }
    if (sum < 0 || sum > 45) return 0;
    let out = 0;
    for (const m of COMBOS[left][sum]) if (!(m & used)) out |= m;
    return out;
  };
  const search = (): boolean => {
    if (++steps > budget) return true;
    const can = runs.map(room);
    let best = -1, bestMask = 0, bestCount = 10;
    for (const i of open) {
      if (values[i]) continue;
      const [a, d] = at[i], mask = (a < 0 ? 0x3fe : can[a]) & (d < 0 ? 0x3fe : can[d]), n = ones(mask);
      if (!n) return false;
      if (n < bestCount) [best, bestMask, bestCount] = [i, mask, n];
      if (n === 1) break;
    }
    if (best < 0) {
      found.push(values.slice());
      return found.length >= limit;
    }
    for (let d = 1; d <= 9; d++) {
      if (!(bestMask & bit(d))) continue;
      values[best] = d;
      if (search()) return true;
    }
    values[best] = 0;
    return false;
  };
  search();
  return steps > budget ? null : found;
}

/** A pattern of white squares, or null when this try comes out too small or in pieces. */
function pattern(rand: () => number, size: number): boolean[] | null {
  const n = size - 1, white = Array.from({ length: size * size }, (_, i) => i >= size && i % size > 0);
  const black = (i: number) => {
    const r = Math.floor(i / size), c = i % size;
    white[i] = white[(size - r) * size + (size - c)] = false; // and its mirror through the centre
  };
  const target = Math.round(n * n * (0.16 + rand() * 0.08));
  for (let k = 0; k < target / 2; k++) black((1 + Math.floor(rand() * n)) * size + 1 + Math.floor(rand() * n));
  // Black out lone squares (a run of one) and break runs that are too long, until neither is left.
  const len = (i: number, step: number) => {
    let a = i, b = i;
    while (white[a - step]) a -= step;
    while (white[b + step]) b += step;
    return [(b - a) / step + 1, a] as const;
  };
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < white.length; i++) {
      if (!white[i]) continue;
      for (const step of [1, size]) {
        const [l, from] = len(i, step);
        if (l === 1) black(i);
        else if (l > MAX_RUN) black(from + step * (1 + Math.floor(rand() * (l - 2))));
        else continue;
        changed = true;
        break;
      }
    }
  }
  const cells = white.flatMap((w, i) => (w ? [i] : []));
  if (cells.length < n * n * 0.55) return null;
  const seen = new Set([cells[0]]), stack = [cells[0]];
  while (stack.length) {
    const i = stack.pop()!;
    for (const j of [i - 1, i + 1, i - size, i + size]) {
      if (!white[j] || seen.has(j)) continue;
      seen.add(j);
      stack.push(j);
    }
  }
  return seen.size === cells.length ? white : null;
}

/** Digits for every white square, none twice in a run, in a random order. */
function fill(rand: () => number, size: number, white: boolean[], runs: Run[]): number[] | null {
  const at = runsAt(size, runs), values = Array<number>(size * size).fill(0), cells = white.flatMap((w, i) => (w ? [i] : []));
  let steps = 0;
  const go = (k: number): boolean => {
    if (k === cells.length) return true;
    if (++steps > 2000) return false;
    const i = cells[k];
    let used = 0;
    for (const r of at[i]) if (r >= 0) for (const j of runs[r].cells) used |= bit(values[j]);
    const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !(used & bit(d)));
    for (let a = digits.length - 1; a > 0; a--) {
      const b = Math.floor(rand() * (a + 1));
      [digits[a], digits[b]] = [digits[b], digits[a]];
    }
    for (const d of digits) {
      values[i] = d;
      if (go(k + 1)) return true;
    }
    values[i] = 0;
    return false;
  };
  return go(0) ? values : null;
}

/** A puzzle with exactly one answer on a size × size grid (the top row and left column black). */
export function generate(seed: number, size = 7): Puzzle {
  const rand = random(seed);
  for (;;) {
    const white = pattern(rand, size);
    if (!white) continue;
    const runs = runsOf(size, white), at = runsAt(size, runs), solution = fill(rand, size, white, runs);
    if (!solution) continue;
    // Where a second answer fits, change the fill at a square where the two differ, and look again.
    for (let tries = 0; tries < 60; tries++) {
      for (const run of runs) run.sum = run.cells.reduce((s, i) => s + solution[i], 0);
      const found = solveKakuro(size, white, runs, 2, 5000);
      if (found?.length === 1) return { size, white, runs, solution };
      const other = found?.find((f) => f.some((v, i) => v !== solution[i]));
      if (!other) break;
      const differ = other.flatMap((v, i) => (v !== solution[i] ? [i] : [])), i = differ[Math.floor(rand() * differ.length)];
      let used = 0;
      for (const r of at[i]) if (r >= 0) for (const j of runs[r].cells) used |= bit(solution[j]);
      const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !(used & bit(d)));
      if (!free.length) break;
      solution[i] = free[Math.floor(rand() * free.length)];
    }
  }
}

/** Today's puzzle: 7 × 7 on weekdays, 8 × 8 at the weekend; the same for everyone on a date. */
export function daily(date: Date) {
  const weekend = date.getDay() === 0 || date.getDay() === 6;
  return generate((date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()) * 10 + 6, weekend ? 8 : 7);
}
