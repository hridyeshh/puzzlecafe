// Word Ladder, pure: today's first and last word, and the shortest ways between them. A step changes one letter and
// lands on a word. Ladders start and end on everyday words and the way shown steps through them too; any word in the
// list counts as a move.
import { random } from './sudokugrid.ts';
import { ALL, COMMON } from './words4.ts';

export const WORDS = new Set(ALL.split(' '));
export const EVERYDAY = new Set(COMMON.split(' '));
const EVERYDAY_LIST = COMMON.split(' ');

/** a and b differ in exactly one letter. */
export function oneApart(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && ++d > 1) return false;
  return d === 1;
}

function* next(word: string, words: Set<string>) {
  for (let i = 0; i < word.length; i++) {
    for (let c = 97; c <= 122; c++) {
      const w = word.slice(0, i) + String.fromCharCode(c) + word.slice(i + 1);
      if (w !== word && words.has(w)) yield w;
    }
  }
}

/** Every word reachable from `from` through `words` within `upTo` steps, with its least number of steps. */
export function distances(from: string, words = EVERYDAY, upTo = Infinity) {
  const seen = new Map([[from, 0]]);
  for (const [w, d] of seen) {
    if (d >= upTo) break;
    for (const n of next(w, words)) if (!seen.has(n)) seen.set(n, d + 1);
  }
  return seen;
}

/** One shortest ladder from `from` (any word) to `to` through `words`, both ends included; null when there is none. */
export function ladder(from: string, to: string, words = EVERYDAY): string[] | null {
  const back = new Map<string, string>([[from, '']]);
  for (const w of back.keys()) {
    if (w === to) {
      const way = [to];
      while (back.get(way[0])) way.unshift(back.get(way[0])!);
      return way;
    }
    for (const n of next(w, words)) if (!back.has(n)) back.set(n, w);
  }
  return null;
}

/** Today's ladder: two everyday words `steps` apart (4 on weekdays, 5 at the weekend), with no shorter way even through
 * rare words, and one shortest way through everyday ones. */
export function daily(date: Date) {
  const rand = random((date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()) * 10 + 7);
  const steps = date.getDay() % 6 === 0 ? 5 : 4;
  for (;;) {
    const start = EVERYDAY_LIST[Math.floor(rand() * EVERYDAY_LIST.length)];
    const far = [...distances(start, EVERYDAY, steps)].filter(([, d]) => d === steps).map(([w]) => w);
    if (!far.length) continue;
    const end = far[Math.floor(rand() * far.length)];
    if (distances(start, WORDS, steps).get(end) !== steps) continue; // a rare word would cut it short
    return { start, end, steps, way: ladder(start, end)! };
  }
}

/** The next word on a shortest way from `word` to `end`, through everyday words where they reach. */
export function hint(word: string, end: string): string | null {
  return (ladder(word, end) ?? ladder(word, end, WORDS))?.[1] ?? null;
}
