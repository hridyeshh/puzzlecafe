// Sudoku puzzles, pure: a seeded generator whose puzzles always have exactly one solution, and the solver it checks
// them with. A grid is 81 numbers, row by row, 0 for an empty cell.

export const LEVELS = { easy: 40, medium: 32, hard: 27, expert: 23 }; // clues left (fewer is harder; expert is as few as stay unique)
export type Level = keyof typeof LEVELS;

/** mulberry32: a small seeded random number generator, 0 ≤ r < 1. */
export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BOX = (i: number) => Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3);
const bit = (n: number) => 1 << n;

/**
 * Fills `grid` in place with a solution and counts solutions up to `limit` (the grid holds the first one found). Picks
 * the empty cell with the fewest candidates each time; `order` (shuffled digits) makes the fill random.
 */
export function solve(grid: number[], limit = 1, order = [1, 2, 3, 4, 5, 6, 7, 8, 9]): number {
  const rows = Array.from({ length: 9 }, () => 0), cols = Array.from({ length: 9 }, () => 0), boxes = Array.from({ length: 9 }, () => 0);
  for (let i = 0; i < 81; i++) {
    const n = grid[i];
    if (!n) continue;
    const r = Math.floor(i / 9), c = i % 9, b = BOX(i);
    if ((rows[r] | cols[c] | boxes[b]) & bit(n)) return 0; // a clash: no solution
    rows[r] |= bit(n);
    cols[c] |= bit(n);
    boxes[b] |= bit(n);
  }
  let found = 0;
  let first: number[] | null = null;
  const search = (): boolean => {
    let best = -1, bestUsed = 0, bestCount = 10;
    for (let i = 0; i < 81; i++) {
      if (grid[i]) continue;
      const used = rows[Math.floor(i / 9)] | cols[i % 9] | boxes[BOX(i)];
      let count = 0;
      for (let n = 1; n <= 9; n++) if (!(used & bit(n))) count++;
      if (count < bestCount) {
        [best, bestUsed, bestCount] = [i, used, count];
        if (count <= 1) break;
      }
    }
    if (best < 0) {
      found++;
      first ??= grid.slice();
      return found >= limit;
    }
    const r = Math.floor(best / 9), c = best % 9, b = BOX(best);
    for (const n of order) {
      if (bestUsed & bit(n)) continue;
      grid[best] = n;
      rows[r] |= bit(n);
      cols[c] |= bit(n);
      boxes[b] |= bit(n);
      const done = search();
      rows[r] &= ~bit(n);
      cols[c] &= ~bit(n);
      boxes[b] &= ~bit(n);
      grid[best] = 0;
      if (done) return true;
    }
    return false;
  };
  search();
  if (first) grid.splice(0, 81, ...(first as number[]));
  return found;
}

/** A puzzle with exactly one solution: a random full grid, then cells taken away in symmetric pairs while it stays unique. */
export function generate(seed: number, level: Level): { puzzle: number[]; solution: number[] } {
  const rand = random(seed);
  const shuffle = <T>(list: T[]) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const solution = Array.from({ length: 81 }, () => 0);
  solve(solution, 1, shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]));
  const puzzle = solution.slice();
  let clues = 81;
  for (const i of shuffle([...Array(41).keys()])) { // cell i and its mirror through the centre (40 is the centre itself)
    if (clues <= LEVELS[level]) break;
    const pair = i === 40 ? [40] : [i, 80 - i];
    const keep = pair.map((p) => puzzle[p]);
    for (const p of pair) puzzle[p] = 0;
    if (solve(puzzle.slice(), 2) === 1) clues -= pair.length;
    else pair.forEach((p, k) => (puzzle[p] = keep[k]));
  }
  return { puzzle, solution };
}

/** Today's puzzle number for a level: the same for everyone on the same local date. */
export function dailySeed(date: Date, level: Level) {
  return (date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()) * 10 + Object.keys(LEVELS).indexOf(level);
}

/** The cells that see cell i: its row, its column and its box. */
export function peers(i: number): number[] {
  const out: number[] = [];
  for (let j = 0; j < 81; j++) if (j !== i && (Math.floor(j / 9) === Math.floor(i / 9) || j % 9 === i % 9 || BOX(j) === BOX(i))) out.push(j);
  return out;
}

// ---------- Killer sudoku: no givens (or only as few as keep it to one answer); the grid is cut into cages, each with
// the sum of its numbers, and no number twice in a cage.

export type Cage = { sum: number; cells: number[] };
/** Each level's cage sizes, smallest to largest (bigger cages say less, so the puzzle is harder). */
export const CAGES: Record<Level, [number, number]> = { easy: [2, 3], medium: [2, 4], hard: [2, 5], expert: [2, 6] };

// Every set of distinct digits as a mask (bit n for digit n), by how many digits it holds and their sum.
const COMBOS: number[][][] = Array.from({ length: 10 }, () => Array.from({ length: 46 }, () => []));
for (let m = 0; m < 512; m++) {
  let k = 0, s = 0;
  for (let n = 1; n <= 9; n++) if (m & (1 << (n - 1))) [k, s] = [k + 1, s + n];
  COMBOS[k][s].push(m << 1);
}
/** The digits that can still go in a cage with `left` empty cells, `sum` still to make and `used` already in it. */
const cageCan = (left: number, sum: number, used: number) => {
  let out = 0;
  if (sum >= 0 && sum <= 45) for (const m of COMBOS[left][sum]) if (!(m & used)) out |= m;
  return out;
};
/** The digits every way of finishing such a cage needs. */
const cageNeeds = (left: number, sum: number, used: number) => {
  let out = 0x3fe;
  for (const m of COMBOS[left][sum] ?? []) if (!(m & used)) out &= m;
  return out;
};
const UNITS = Array.from({ length: 27 }, (_, u) => [...Array(81).keys()].filter((i) => (u < 9 ? Math.floor(i / 9) === u : u < 18 ? i % 9 === u - 9 : BOX(i) === u - 18)));
const count = (m: number) => {
  let k = 0;
  for (; m; m &= m - 1) k++;
  return k;
};
const NEXT = (i: number) => [i >= 9 ? i - 9 : -1, i < 72 ? i + 9 : -1, i % 9 ? i - 1 : -1, i % 9 < 8 ? i + 1 : -1].filter((j) => j >= 0);

/** Up to `limit` solutions of a killer puzzle (cages plus any givens, 0 for empty); null when the search passes
 * `budget` steps. */
export function killerSolve(cages: Cage[], givens: number[], limit = 2, budget = Infinity): number[][] | null {
  // The rule of 45: a row, column or box holds 1 to 9, so its cells outside the cages wholly inside it add up to 45 less
  // those cages: one more cage, no number twice in it as its cells share the unit.
  const all = cages.slice();
  for (const unit of UNITS) {
    const inside = cages.filter((c) => c.cells.every((i) => unit.includes(i)));
    const rest = unit.filter((i) => !inside.some((c) => c.cells.includes(i)));
    if (rest.length && rest.length < 9) all.push({ sum: 45 - inside.reduce((s, c) => s + c.sum, 0), cells: rest });
  }
  const grid = givens.slice(), found: number[][] = [];
  const rows = Array.from({ length: 9 }, () => 0), cols = rows.slice(), boxes = rows.slice();
  const cagesOf: number[][] = Array.from({ length: 81 }, () => []);
  all.forEach((c, k) => c.cells.forEach((i) => cagesOf[i].push(k)));
  const left = all.map((c) => c.cells.length), sum = all.map((c) => c.sum), used = all.map(() => 0);
  const place = (i: number, n: number, on: boolean) => {
    const b = bit(n), r = Math.floor(i / 9), c = i % 9, x = BOX(i), d = on ? 1 : -1;
    [rows[r], cols[c], boxes[x]] = [rows[r] ^ b, cols[c] ^ b, boxes[x] ^ b];
    for (const k of cagesOf[i]) {
      used[k] ^= b;
      left[k] -= d;
      sum[k] -= d * n;
    }
    grid[i] = on ? n : 0;
  };
  for (let i = 0; i < 81; i++) {
    const n = givens[i];
    if (!n) continue;
    if ((rows[Math.floor(i / 9)] | cols[i % 9] | boxes[BOX(i)] | cagesOf[i].reduce((m, k) => m | used[k], 0)) & bit(n)) return [];
    place(i, n, true);
  }
  const cand = Array.from({ length: 81 }, () => 0);
  let steps = 0;
  const search = (): boolean => {
    if (++steps > budget) return true;
    let best = -1, bestCan = 0, bestCount = 10;
    for (let i = 0; i < 81; i++) {
      cand[i] = 0;
      if (grid[i]) continue;
      let can = ~(rows[Math.floor(i / 9)] | cols[i % 9] | boxes[BOX(i)]);
      for (const k of cagesOf[i]) can &= cageCan(left[k], sum[k], used[k]);
      const n = count(can);
      if (!n) return false;
      cand[i] = can;
      if (n < bestCount) [best, bestCan, bestCount] = [i, can, n];
    }
    if (best < 0) {
      found.push(grid.slice());
      return found.length >= limit;
    }
    // A number with one place left in a row, column or box, or in a cage whose every way to make its sum needs it, goes
    // there; with none left, this branch is dead.
    const forced = (cells: number[], need: number) => {
      for (let n = 1; n <= 9 && bestCount > 1; n++) {
        if (!(need & bit(n))) continue;
        let at = -1, places = 0;
        for (const i of cells) if (cand[i] & bit(n)) [at, places] = [i, places + 1];
        if (!places) return false;
        if (places === 1) [best, bestCan, bestCount] = [at, bit(n), 1];
      }
      return true;
    };
    for (let u = 0; u < 27 && bestCount > 1; u++) {
      const done = u < 9 ? rows[u] : u < 18 ? cols[u - 9] : boxes[u - 18];
      if (!forced(UNITS[u], ~done & 0x3fe)) return false;
    }
    for (let k = 0; k < all.length && bestCount > 1; k++) if (left[k] && !forced(all[k].cells, cageNeeds(left[k], sum[k], used[k]))) return false;
    for (let n = 1; n <= 9; n++) {
      if (!(bestCan & bit(n))) continue;
      place(best, n, true);
      const done = search();
      place(best, n, false);
      if (done) return true;
    }
    return false;
  };
  search();
  return steps > budget ? null : found;
}

/** A killer puzzle with exactly one solution: a random full grid cut into cages of the level's sizes; where two answers
 * still fit, a given goes where they differ, until one does. A cut the solver can't settle quickly is cut again. */
export function killer(seed: number, level: Level): { cages: Cage[]; puzzle: number[]; solution: number[] } {
  const rand = random(seed);
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)];
  const shuffle = <T>(list: T[]) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const solution = Array.from({ length: 81 }, () => 0);
  solve(solution, 1, shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]));
  const [lo, hi] = CAGES[level];
  const has = (cells: number[], n: number) => cells.some((i) => solution[i] === n);
  for (;;) {
    const cageOf = Array.from({ length: 81 }, () => -1), groups: number[][] = [];
    for (const start of shuffle([...Array(81).keys()])) {
      if (cageOf[start] >= 0) continue;
      const size = lo + Math.floor(rand() * (hi - lo + 1)), cells = [start];
      cageOf[start] = groups.length;
      while (cells.length < size) {
        const open = cells.flatMap(NEXT).filter((j) => cageOf[j] < 0 && !has(cells, solution[j]));
        if (!open.length) break;
        const j = pick(open);
        cells.push(j);
        cageOf[j] = groups.length;
      }
      groups.push(cells);
    }
    // A cage of one cell is a given in disguise: it joins a neighbouring cage that lacks its number, where one does.
    for (const cells of groups) {
      if (cells.length !== 1) continue;
      const i = cells[0], into = NEXT(i).map((j) => groups[cageOf[j]]).filter((g) => g !== cells && g.length <= hi && !has(g, solution[i]));
      if (!into.length) continue;
      const g = pick(into);
      g.push(i);
      cageOf[i] = groups.indexOf(g);
      cells.length = 0;
    }
    const cages = groups.filter((g) => g.length).map((g) => ({ sum: g.reduce((s, i) => s + solution[i], 0), cells: g.sort((a, b) => a - b) }));
    const puzzle = Array.from({ length: 81 }, () => 0);
    for (let found = killerSolve(cages, puzzle, 2, 4000); found; found = killerSolve(cages, puzzle, 2, 4000)) {
      if (found.length < 2) return { cages, puzzle, solution };
      const i = found[0].findIndex((n, j) => n !== found[1][j]);
      puzzle[i] = solution[i];
    }
  }
}
