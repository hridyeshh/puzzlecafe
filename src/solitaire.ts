// Solitaire: Klondike, draw one, today's deal (one the solver can win, solitairegrid.ts). Tap a card to send it to its
// best place (home if it can go, else the next pile it fits), or drag it there; tap the stock to draw, and when it runs
// out, to turn the waste over. Our own plain card faces. Undo; once every card is face up and the stock is spent the
// rest go home by themselves. Progress kept per day (puzzlepage.ts).
import { type Deal, FOUND, SUITS, WASTE, best, canMove, daily, draw, move, rank, red, suit, won } from './solitairegrid.ts';
import { puzzlePage } from './puzzlepage.ts';

const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const NAMES = ['', 'Ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King'];
const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'];
const glyph = (k: number) => `${SUITS[k]}︎`; // the text form, not an emoji

const STYLE = `
#solitaire .table { --gap: clamp(4px, 1.4vw, 10px); --up: 44px; --down: clamp(8px, 2.4vw, 14px); display: grid; gap: 14px; touch-action: manipulation; user-select: none; -webkit-user-select: none; }
#solitaire .row { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: var(--gap); align-items: start; }
#solitaire .slot { position: relative; aspect-ratio: 5 / 7; border-radius: 8px; box-shadow: inset 0 0 0 1.5px #d6d2c7; }
#solitaire .stock { display: block; width: 100%; padding: 0; border: 0; background: none; color: var(--c-soft); font: 500 26px/1 var(--sans); cursor: pointer; }
#solitaire .again { position: absolute; inset: 0; display: grid; place-items: center; }
#solitaire .ghost { position: absolute; inset: 0; display: grid; place-items: center; color: #d6d2c7; font-size: clamp(20px, 6vw, 34px); }
#solitaire .pile { position: relative; }
#solitaire .space { aspect-ratio: 5 / 7; border-radius: 8px; }
#solitaire .pile.none .space { box-shadow: inset 0 0 0 1.5px #d6d2c7; }
#solitaire .card { position: absolute; top: 0; left: 0; width: 100%; aspect-ratio: 5 / 7; box-sizing: border-box; padding: 0; border: 0; border-radius: 8px; background: #fff; box-shadow: 0 1px 2px rgb(30 30 27 / 0.18), inset 0 0 0 1px #d6d2c7; color: var(--c-ink); font: 600 clamp(13px, 3.8vw, 19px)/1 var(--sans); text-align: left; }
#solitaire .card.up { cursor: grab; touch-action: none; }
#solitaire .card.r { color: #c8452f; }
#solitaire .card .ix { position: absolute; top: 5px; left: 5px; display: flex; flex-direction: column; align-items: center; gap: 2px; }
#solitaire .card .ix i { font-style: normal; font-size: 0.85em; }
#solitaire .card .pip { position: absolute; right: 8%; bottom: 6%; font-size: clamp(22px, 7vw, 40px); line-height: 1; }
#solitaire .card.down { background: repeating-linear-gradient(45deg, #3d7a5a 0 4px, #35704f 4px 8px); box-shadow: inset 0 0 0 2px #fff, 0 1px 2px rgb(30 30 27 / 0.2); }
#solitaire .card.lift { z-index: 5; cursor: grabbing; box-shadow: 0 10px 24px rgb(30 30 27 / 0.25), inset 0 0 0 1px #d6d2c7; }
#solitaire .card:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; z-index: 4; }
#solitaire .card.nope { animation: so-nope 0.25s; }
@keyframes so-nope { 25% { translate: -4px 0; } 75% { translate: 4px 0; } }
`;

type Save = { s: Deal; moves: number };

/** A table holding every card once. */
const whole = (d?: Deal) => !!d && d.piles?.length === 7 && d.found?.length === 4 && [...d.piles.flatMap((x) => [...x.down, ...x.up]), ...d.stock, ...d.waste,
  ...d.found.flatMap((f, k) => Array.from({ length: f }, (_, r) => k * 13 + r))].sort((a, b) => a - b).join() === [...Array(52).keys()].join();

export function start(params: URLSearchParams) {
  const p = puzzlePage<Save>({
    id: 'solitaire', title: 'Solitaire', params, style: STYLE, meta: '<span>Draw 1</span>',
    body: `<div class="table"></div>
      <div class="tools"><button type="button" id="so-undo">Undo</button></div>`,
    keys: 'Click a card to send it to its best place, or drag it · Click the stock (or D) to draw · Z undo · Esc back to today',
  });
  const kept = whole(p.saved?.s);
  let s = kept ? p.saved!.s : daily(p.date), moves = kept ? p.saved!.moves : 0, finishing = false;
  const past: string[] = [];
  const table = p.root.querySelector('.table') as HTMLElement;
  const name = (c: number) => `${NAMES[rank(c)]} of ${SUIT_NAMES[suit(c)]}`;

  function render() {
    const card = (c: number, place: number, n: number, top: string) => `<button type="button" class="card up${red(c) ? ' r' : ''}" data-place="${place}" data-n="${n}" data-c="${c}" style="top:${top}" aria-label="${name(c)}${n > 1 ? `, with ${n - 1} on it` : ''}">
      <span class="ix">${RANKS[rank(c)]}<i>${glyph(suit(c))}</i></span><span class="pip" aria-hidden="true">${glyph(suit(c))}</span></button>`;
    const stock = `<button type="button" class="slot stock" aria-label="${s.stock.length ? `Stock, ${s.stock.length} card${s.stock.length > 1 ? 's' : ''}: draw one` : s.waste.length ? 'Turn the waste over' : 'Stock empty'}">${s.stock.length ? '<span class="card down"></span>' : s.waste.length ? '<span class="again" aria-hidden="true">↻</span>' : ''}</button>`;
    const waste = `<div class="slot waste">${s.waste.length ? card(s.waste[s.waste.length - 1], WASTE, 1, '0') : ''}</div>`;
    const homes = s.found.map((f, k) => `<div class="slot found" data-drop="${FOUND + k}"><span class="ghost" aria-hidden="true">${glyph(k)}</span>${f ? card(k * 13 + f - 1, FOUND + k, 1, '0') : ''}</div>`).join('');
    const piles = s.piles.map((pl, i) => `<div class="pile${pl.down.length + pl.up.length ? '' : ' none'}" data-drop="${i}" role="group" aria-label="Pile ${i + 1}${pl.down.length ? `, ${pl.down.length} face down` : ''}">
      ${pl.down.map((_, j) => `<span class="card down" style="top:calc(${j} * var(--down))"></span>`).join('')}
      ${pl.up.map((c, j) => card(c, i, pl.up.length - j, `calc(${pl.down.length} * var(--down) + ${j} * var(--up))`)).join('')}
      <div class="space" style="margin-top:calc(${pl.down.length} * var(--down) + ${Math.max(0, pl.up.length - 1)} * var(--up))"></div></div>`).join('');
    table.innerHTML = `<div class="row">${stock}${waste}<span></span>${homes}</div><div class="row">${piles}</div>`;
  }
  function after() {
    if (!p.done && won(s)) p.win(`${moves} moves.`);
    p.save({ s, moves }, moves > 0);
    render();
    finish();
  }
  function act(next: Deal) {
    past.push(JSON.stringify({ s, moves }));
    s = next;
    moves++;
    after();
  }
  /** Every card face up and the stock spent: the rest go home one by one. */
  function finish() {
    if (finishing || p.done || s.stock.length || s.waste.length || s.piles.some((pl) => pl.down.length)) return;
    finishing = true;
    const next = () => {
      const i = s.piles.findIndex((pl, k) => pl.up.length > 0 && canMove(s, k, 1, FOUND + suit(pl.up[pl.up.length - 1])));
      if (i >= 0) {
        s = move(s, i, 1, FOUND + suit(s.piles[i].up[s.piles[i].up.length - 1]));
        moves++;
      }
      if (i < 0 || won(s)) {
        finishing = false;
        after();
      } else {
        render();
        setTimeout(next, 80);
      }
    };
    setTimeout(next, 200);
  }
  const busy = () => p.done || finishing;
  function tap(place: number, n: number, el?: HTMLElement) {
    if (busy()) return;
    const to = best(s, place, n);
    if (to !== null) return act(move(s, place, n, to));
    el?.classList.remove('nope');
    void el?.offsetWidth; // restart the shake
    el?.classList.add('nope');
  }
  const drawOne = () => {
    if (!busy() && (s.stock.length || s.waste.length)) act(draw(s));
  };
  function back() {
    const last = past.pop();
    if (!last || busy()) return;
    ({ s, moves } = JSON.parse(last) as Save);
    after();
  }
  /** The place under a point: a foundation, or a pile's column from its top down. */
  function placeAt(x: number, y: number) {
    for (const el of table.querySelectorAll<HTMLElement>('[data-drop]')) {
      const r = el.getBoundingClientRect(), place = Number(el.dataset.drop);
      if (x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 12 && (place < FOUND || y <= r.bottom + 12)) return place;
    }
    return null;
  }

  // A press on a face-up card: a drag once it moves 8 px, else a tap on release. Keyboard presses arrive as clicks.
  let drag: { place: number; n: number; els: HTMLElement[]; x: number; y: number; on: boolean; id: number } | null = null;
  table.addEventListener('pointerdown', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('.card[data-place]');
    if (!el || busy() || e.button > 0) return;
    const place = Number(el.dataset.place), n = Number(el.dataset.n);
    const els = place < FOUND ? [...table.querySelectorAll<HTMLElement>(`[data-drop="${place}"] .card.up`)].slice(-n) : [el];
    drag = { place, n, els, x: e.clientX, y: e.clientY, on: false, id: e.pointerId };
    el.setPointerCapture(e.pointerId);
  });
  table.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on && Math.hypot(dx, dy) < 8) return;
    drag.on = true;
    for (const c of drag.els) {
      c.classList.add('lift');
      c.style.transform = `translate(${dx}px, ${dy}px)`;
    }
  });
  table.addEventListener('pointerup', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.on) return tap(d.place, d.n, d.els[0]);
    const to = placeAt(e.clientX, e.clientY);
    if (to !== null && canMove(s, d.place, d.n, to)) act(move(s, d.place, d.n, to));
    else render();
  });
  table.addEventListener('pointercancel', () => {
    drag = null;
    render();
  });
  table.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t.closest('.stock')) return drawOne();
    const el = t.closest<HTMLElement>('.card[data-place]');
    if (el && e.detail === 0) tap(Number(el.dataset.place), Number(el.dataset.n), el); // Enter or Space
  });
  p.root.querySelector('#so-undo')!.addEventListener('click', back);
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'z') back();
    else if (k === 'd') drawOne();
    else return;
    e.preventDefault();
  });
  after(); // won before: say so again
}
