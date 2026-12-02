// The daily 5×5 crossword: a grid from our own library (crosswords.ts), picked by the date, numbered in reading order.
// Pure: no DOM, the same date always gives the same puzzle.
import { CROSSWORDS } from './crosswords.ts';

export const SIZE = 5;

/** One puzzle: rows of letters ('#' a black square) and a clue for each answer. */
export interface Puzzle { rows: string[]; clues: Record<string, string> }

export interface Entry { n: number; across: boolean; cells: number[]; answer: string; clue: string }

/** The puzzle's entries (runs of two or more white squares), across first, each in number order; and each square's number. */
export function entries(p: Puzzle): { list: Entry[]; numbers: number[] } {
  const at = (r: number, c: number) => r >= 0 && r < SIZE && c >= 0 && c < SIZE && p.rows[r][c] !== '#';
  const numbers = Array<number>(SIZE * SIZE).fill(0), across: Entry[] = [], down: Entry[] = [];
  let n = 0;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (!at(r, c)) continue;
      const a = !at(r, c - 1) && at(r, c + 1), d = !at(r - 1, c) && at(r + 1, c);
      if (!a && !d) continue;
      numbers[r * SIZE + c] = ++n;
      for (const [is, list] of [[a, across], [d, down]] as const) {
        if (!is) continue;
        const cells: number[] = [];
        for (let k = 0; list === across ? at(r, c + k) : at(r + k, c); k++) cells.push(list === across ? r * SIZE + c + k : (r + k) * SIZE + c);
        const answer = cells.map((i) => p.rows[Math.floor(i / SIZE)][i % SIZE]).join('');
        list.push({ n, across: list === across, cells, answer, clue: p.clues[answer] ?? '' });
      }
    }
  }
  return { list: [...across, ...down], numbers };
}

/** The date's puzzle: the library in turn, one a day. */
export function daily(date: Date): Puzzle {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  return CROSSWORDS[((day % CROSSWORDS.length) + CROSSWORDS.length) % CROSSWORDS.length];
}
