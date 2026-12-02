// Solitaire (Klondike, draw one, as many passes through the stock as you like), pure: the day's deal, the rules, where
// a tap sends a card, and a solver that makes sure the deal can be won. Cards 0..51: suit Math.floor(c / 13) (♠ ♥ ♦ ♣),
// rank c % 13 + 1 (ace 1 … king 13).
import { random } from './sudokugrid.ts';

export const SUITS = ['♠', '♥', '♦', '♣'];
export const suit = (c: number) => Math.floor(c / 13);
export const rank = (c: number) => (c % 13) + 1;
export const red = (c: number) => suit(c) === 1 || suit(c) === 2;

export interface Pile { down: number[]; up: number[] }
/** The table: seven piles, the stock (top last), the waste (top last), and each suit's foundation as its top rank. */
export interface Deal { piles: Pile[]; stock: number[]; waste: number[]; found: number[] }
/** Places: piles 0–6, foundations 7–10 (suit = place − 7), the waste 11. */
export const FOUND = 7, WASTE = 11;
/** n cards from one place to another; card is the first (lowest in the pile) of them. */
export interface Move { from: number; n: number; to: number; card: number }

const clone = (s: Deal): Deal => ({ piles: s.piles.map((p) => ({ down: p.down.slice(), up: p.up.slice() })), stock: s.stock.slice(), waste: s.waste.slice(), found: s.found.slice() });
const empty = (p: Pile) => !p.down.length && !p.up.length;

export function deal(rand: () => number): Deal {
  const deck = [...Array(52).keys()];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const piles = Array.from({ length: 7 }, (_, i) => ({ down: deck.splice(0, i), up: deck.splice(0, 1) }));
  return { piles, stock: deck, waste: [], found: [0, 0, 0, 0] };
}

/** The cards that would move: the top n of a pile, or the top of the waste or of a foundation. */
export function moving(s: Deal, from: number, n: number): number[] {
  if (from < FOUND) return n >= 1 && n <= s.piles[from].up.length ? s.piles[from].up.slice(-n) : [];
  if (n !== 1) return [];
  if (from === WASTE) return s.waste.slice(-1);
  const f = s.found[from - FOUND];
  return f ? [(from - FOUND) * 13 + f - 1] : [];
}

/** Whether card c (and anything on it) may go to place `to`. */
function fits(s: Deal, c: number, to: number) {
  if (to >= FOUND) return to < WASTE && suit(c) === to - FOUND && rank(c) === s.found[to - FOUND] + 1;
  const p = s.piles[to], top = p.up[p.up.length - 1];
  return top === undefined ? !p.down.length && rank(c) === 13 : red(top) !== red(c) && rank(top) === rank(c) + 1;
}

export function canMove(s: Deal, from: number, n: number, to: number) {
  const cards = moving(s, from, n);
  return cards.length > 0 && from !== to && (to < FOUND || n === 1) && fits(s, cards[0], to);
}

/** The table after a move (assumed allowed); a pile's newly bare card turns face up. */
export function move(s: Deal, from: number, n: number, to: number): Deal {
  const t = clone(s), cards = moving(s, from, n);
  if (from < FOUND) {
    const p = t.piles[from];
    p.up.splice(-n);
    if (!p.up.length && p.down.length) p.up.push(p.down.pop()!);
  } else if (from === WASTE) t.waste.pop();
  else t.found[from - FOUND]--;
  if (to >= FOUND) t.found[to - FOUND]++;
  else t.piles[to].up.push(...cards);
  return t;
}

/** A card from the stock onto the waste; with the stock empty, the waste turns over to be the stock again. */
export function draw(s: Deal): Deal {
  const t = clone(s);
  if (t.stock.length) t.waste.push(t.stock.pop()!);
  else [t.stock, t.waste] = [t.waste.reverse(), []];
  return t;
}

export const won = (s: Deal) => s.found.every((f) => f === 13);

/** Where a tap sends these cards: home to its foundation if it can go, else onto the next pile it fits (an empty pile
 * only for a king that leaves something behind), or null. */
export function best(s: Deal, from: number, n: number): number | null {
  if (n === 1) {
    const cards = moving(s, from, 1);
    if (cards.length && canMove(s, from, 1, FOUND + suit(cards[0]))) return FOUND + suit(cards[0]);
  }
  const order = [...Array(7).keys()].map((k) => (from < FOUND ? (from + 1 + k) % 7 : k)); // starting right of its own pile
  for (const p of order) if (s.piles[p].up.length && canMove(s, from, n, p)) return p;
  const bare = from < FOUND && n === s.piles[from].up.length && !s.piles[from].down.length; // a king already alone
  if (!bare) for (const p of order) if (canMove(s, from, n, p)) return p;
  return null;
}

/** A way to win from here, or null when none turns up within `budget` positions. With one card drawn at a time and
 * endless passes, any stock or waste card can be drawn round to, so the solver treats them all as open (a move "from the
 * waste" means: draw until that card is on top, then move it). */
export function solve(start: Deal, budget = 5000): Move[] | null {
  const seen = new Set<string>(), path: Move[] = [];
  let count = 0;
  const key = (s: Deal) => s.found.join() + s.piles.map((p) => p.down.length + String.fromCharCode(...p.up.map((c) => 65 + c))).join('|');
  const play = (s: Deal, m: Move) => {
    if (m.from !== WASTE) return move(s, m.from, m.n, m.to);
    const t = clone(s);
    t.waste.splice(t.waste.indexOf(m.card), 1);
    if (m.to >= FOUND) t.found[m.to - FOUND]++;
    else t.piles[m.to].up.push(m.card);
    return t;
  };
  /** Pile tops and every talon card, with where they are. */
  const tops = (s: Deal) => [...s.piles.flatMap((p, i) => (p.up.length ? [[i, p.up[p.up.length - 1]]] : [])), ...s.waste.map((c) => [WASTE, c])];
  // Home without waiting: no card of the other colour one lower is left to need it (an ace or two always).
  const safe = (s: Deal, c: number) => rank(c) <= 2 || (red(c) ? [0, 3] : [1, 2]).every((o) => s.found[o] >= rank(c) - 1);
  const moves = (s: Deal) => {
    const out: Move[] = [], first = s.piles.findIndex(empty);
    const targets = [...Array(7).keys()].filter((b) => !empty(s.piles[b]) || b === first); // one empty pile is as good as another
    const onto = (from: number, n: number, c: number) => {
      for (const b of targets) if (b !== from && fits(s, c, b)) out.push({ from, n, to: b, card: c });
    };
    for (const [from, c] of tops(s)) if (fits(s, c, FOUND + suit(c))) out.push({ from, n: 1, to: FOUND + suit(c), card: c });
    s.piles.forEach((p, a) => p.down.length && p.up.length && onto(a, p.up.length, p.up[0])); // a whole run, turning a card over
    for (const c of s.waste) onto(WASTE, 1, c);
    const kingWaits = s.waste.some((c) => rank(c) === 13) || s.piles.some((p) => p.down.length && p.up.length && rank(p.up[0]) === 13);
    if (kingWaits) s.piles.forEach((p, a) => !p.down.length && p.up.length && rank(p.up[0]) !== 13 && onto(a, p.up.length, p.up[0])); // emptying a pile
    s.piles.forEach((p, a) => { // part of a run, when the card it uncovers can go home
      for (let k = 1; k < p.up.length; k++) {
        const under = p.up[p.up.length - k - 1];
        if (rank(under) === s.found[suit(under)] + 1) onto(a, k, p.up[p.up.length - k]);
      }
    });
    return out;
  };
  const search = (s: Deal): boolean => {
    const before = path.length;
    for (let again = true; again; ) {
      again = false;
      for (const [from, c] of tops(s)) {
        if (!safe(s, c) || !fits(s, c, FOUND + suit(c))) continue;
        const m = { from, n: 1, to: FOUND + suit(c), card: c };
        s = play(s, m);
        path.push(m);
        again = true;
        break;
      }
    }
    if (won(s)) return true;
    const k = key(s);
    if (!seen.has(k) && ++count <= budget) {
      seen.add(k);
      for (const m of moves(s)) {
        path.push(m);
        if (search(play(s, m))) return true;
        path.pop();
      }
    }
    path.length = before;
    return false;
  };
  const s0 = clone(start);
  [s0.waste, s0.stock] = [[...s0.stock, ...s0.waste], []];
  return search(s0) ? path : null;
}

/** Today's deal, one the solver can win: the same for everyone on a date. */
export function daily(date: Date): Deal {
  const rand = random((date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()) * 10 + 9);
  for (;;) {
    const d = deal(rand);
    if (solve(d)) return d;
  }
}
