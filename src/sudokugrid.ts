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
