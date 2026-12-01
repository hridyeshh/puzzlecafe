// Nonograms, pure: a picture's clues, the line solver that proves a picture can be finished without guessing, and the
// day's picture: 10 × 10 on weekdays, 15 × 15 at the weekend, each list played through in a fixed shuffled order
// before any picture comes again. Nothing is generated; the date picks from nonogrampics.ts.
import { LARGE, SMALL } from './nonogrampics.ts';
import { random } from './sudokugrid.ts';

export interface Picture { n: number; cells: boolean[]; name: string }

export const picture = (rows: string, name = ''): Picture => {
  const lines = rows.split('/');
  return { n: lines.length, cells: [...lines.join('')].map((c) => c === '#'), name };
};

/** The runs of filled cells along a line. */
export function runs(line: boolean[]): number[] {
  const out: number[] = [];
  let run = 0;
  for (const on of [...line, false]) {
    if (on) run++;
    else if (run) [out[out.length], run] = [run, 0];
  }
  return out;
}

export const row = (cells: boolean[], n: number, r: number) => cells.slice(r * n, r * n + n);
export const col = (cells: boolean[], n: number, c: number) => Array.from({ length: n }, (_, r) => cells[r * n + c]);

/** Every arrangement of `clue` along `n` cells that agrees with `known` (-1 unknown, 0 empty, 1 filled). */
function* arrangements(clue: number[], n: number, known: number[], at = 0, k = 0, line: number[] = []): Generator<number[]> {
  if (k === clue.length) {
    for (let i = at; i < n; i++) if (known[i] === 1) return;
    yield [...line, ...Array(n - at).fill(0)];
    return;
  }
  const rest = clue.slice(k + 1).reduce((s, v) => s + v + 1, 0);
  for (let start = at; start + clue[k] + rest <= n; start++) {
    if (start > at && known[start - 1] === 1) return; // a filled cell left behind
    let fits = true;
    for (let i = start; i < start + clue[k] && fits; i++) fits = known[i] !== 0;
    if (!fits || known[start + clue[k]] === 1) continue;
    const gap = start + clue[k] < n ? [0] : [];
    yield* arrangements(clue, n, known, start + clue[k] + gap.length, k + 1, [...line, ...Array(start - at).fill(0), ...Array(clue[k]).fill(1), ...gap]);
  }
}

/** Solves by lines alone (each row and column: what every arrangement agrees on), the way a person does without
 * guessing. Returns the grid (-1 where lines can't tell), or null when the clues contradict. */
export function lineSolve(rows: number[][], cols: number[][]): number[] | null {
  const n = rows.length, g = Array(n * n).fill(-1);
  for (let changed = true; changed; ) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      for (let a = 0; a < n; a++) {
        const at = (b: number) => (pass ? b * n + a : a * n + b);
        const known = Array.from({ length: n }, (_, b) => g[at(b)]);
        let both: number[] | null = null;
        for (const line of arrangements(pass ? cols[a] : rows[a], n, known)) both = both ? both.map((v, b) => (v === line[b] ? v : -1)) : line;
        if (!both) return null;
        both.forEach((v, b) => {
          if (v >= 0 && g[at(b)] < 0) [g[at(b)], changed] = [v, true];
        });
      }
    }
  }
  return g;
}

export const clues = (p: Picture) => ({
  rows: Array.from({ length: p.n }, (_, r) => runs(row(p.cells, p.n, r))),
  cols: Array.from({ length: p.n }, (_, c) => runs(col(p.cells, p.n, c))),
});

const order = (length: number, salt: number) => {
  const rand = random(salt), list = [...Array(length).keys()];
  for (let i = length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};
const SMALL_ORDER = order(SMALL.length, 1012), LARGE_ORDER = order(LARGE.length, 1015);
const wrap = (i: number, n: number) => ((i % n) + n) % n;

/** The day's picture. Weeks count from Monday; weekdays take the small list in turn, weekends the large. */
export function daily(date: Date): Picture {
  const days = Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(1970, 0, 5)) / 864e5); // from a Monday
  const week = Math.floor(days / 7), weekday = days - week * 7;
  if (weekday < 5) {
    const [name, rows] = SMALL[SMALL_ORDER[wrap(week * 5 + weekday, SMALL.length)]];
    return picture(rows, name);
  }
  return picture(LARGE[LARGE_ORDER[wrap(week * 2 + weekday - 5, LARGE.length)]][1]);
}
