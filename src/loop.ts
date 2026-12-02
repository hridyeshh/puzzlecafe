// Loop: draw one closed line along the dotted grid (loopgrid.ts) so each number counts the sides of its square the line
// runs along. Tap a side for a line, again for a cross (sure it stays empty), again to clear; numbers go grey when met
// and red when over. Each side's tap zone is the diamond between it and the two squares' middles, so a tap goes to the
// nearest side. Undo, Clear; progress kept per day (puzzlepage.ts).
import { EDGES, SIDES, SIZE, daily, ends, solved } from './loopgrid.ts';
import { puzzlePage } from './puzzlepage.ts';

const M = 0.5; // room round the dots, in squares: the outer sides' tap zones reach into it
const STYLE = `
#loop .board { width: 100%; aspect-ratio: 1; box-sizing: border-box; border-radius: 18px; background: #fff; box-shadow: 0 24px 50px rgb(30 30 27 / 0.1), inset 0 0 0 1px var(--c-line); transition: background-color 0.6s; }
#loop .board.solved { background: #fde2d6; }
#loop svg { display: block; width: 100%; height: 100%; touch-action: manipulation; user-select: none; -webkit-user-select: none; }
#loop .dot { fill: var(--c-ink); }
#loop .clue { fill: var(--c-ink); font: 600 0.5px var(--sans); text-anchor: middle; dominant-baseline: central; pointer-events: none; }
#loop .clue.met { fill: #b4b2aa; }
#loop .clue.over { fill: #c8452f; }
#loop .line { stroke: var(--c-ink); stroke-width: 0.11; stroke-linecap: round; }
#loop .cross { stroke: var(--c-quiet); stroke-width: 0.05; stroke-linecap: round; }
#loop .hit { fill: transparent; cursor: pointer; outline: none; }
@media (hover: hover) { #loop .hit:hover { fill: rgb(47 98 216 / 0.08); } }
#loop .hit:focus-visible { fill: rgb(47 98 216 / 0.22); }
#loop .solved .hit { cursor: default; fill: transparent; }
`;

export function start(params: URLSearchParams) {
  const p = puzzlePage<{ lines: number[] }>({
    id: 'loop', title: 'Loop', params, style: STYLE,
    body: `<div class="board"></div>
      <div class="tools"><button type="button" id="lp-undo">Undo</button><button type="button" id="lp-clear">Clear</button></div>`,
    keys: 'Click a side for a line, again for a cross, again to clear · Tab to a side, Space to change it · Z undo · Esc back to today',
  });
  const { clues } = daily(p.date);
  p.root.querySelector('.meta')!.insertAdjacentHTML('beforeend', `<span>${SIZE}×${SIZE}</span>`);
  const lines = p.saved?.lines?.length === EDGES ? p.saved.lines : Array<number>(EDGES).fill(0); // 0 empty, 1 line, 2 cross
  const undo: [number, number][][] = [];
  const board = p.root.querySelector('.board') as HTMLElement;
  const flat = (e: number) => ends(e)[0][0] === ends(e)[1][0];
  const name = (e: number) => {
    const [[r, c]] = ends(e);
    if (flat(e)) return r < SIZE ? `Top of row ${r + 1}, column ${c + 1}` : `Bottom of row ${SIZE}, column ${c + 1}`;
    return c < SIZE ? `Left of row ${r + 1}, column ${c + 1}` : `Right of row ${r + 1}, column ${SIZE}`;
  };
  const diamond = (e: number) => {
    const [[r, c]] = ends(e);
    return flat(e) ? `${c},${r} ${c + 0.5},${r - 0.5} ${c + 1},${r} ${c + 0.5},${r + 0.5}` : `${c},${r} ${c + 0.5},${r + 0.5} ${c},${r + 1} ${c - 0.5},${r + 0.5}`;
  };

  board.innerHTML = `<svg viewBox="${-M} ${-M} ${SIZE + 2 * M} ${SIZE + 2 * M}" role="group" aria-label="Loop board">
    ${clues.map((k, i) => (k < 0 ? '' : `<text class="clue" data-i="${i}" x="${(i % SIZE) + 0.5}" y="${Math.floor(i / SIZE) + 0.5}">${k}</text>`)).join('')}
    ${Array.from({ length: (SIZE + 1) ** 2 }, (_, v) => `<circle class="dot" cx="${v % (SIZE + 1)}" cy="${Math.floor(v / (SIZE + 1))}" r="0.06"/>`).join('')}
    <g class="drawn"></g>
    ${lines.map((_, e) => `<polygon class="hit" points="${diamond(e)}" tabindex="0" role="button"/>`).join('')}
  </svg>`;
  const drawn = board.querySelector('.drawn') as SVGGElement, hits = [...board.querySelectorAll<SVGPolygonElement>('.hit')];
  const numbers = [...board.querySelectorAll<SVGTextElement>('.clue')].map((el) => [Number(el.dataset.i), el] as const);

  function draw() {
    drawn.innerHTML = lines.map((v, e) => {
      const [[r1, c1], [r2, c2]] = ends(e), x = (c1 + c2) / 2, y = (r1 + r2) / 2, d = 0.09;
      return v === 1 ? `<line class="line" x1="${c1}" y1="${r1}" x2="${c2}" y2="${r2}"/>`
        : v === 2 && !p.done ? `<path class="cross" d="M${x - d} ${y - d}l${2 * d} ${2 * d}m0 ${-2 * d}l${-2 * d} ${2 * d}"/>` : '';
    }).join('');
    for (const [i, el] of numbers) {
      const n = SIDES[i].filter((e) => lines[e] === 1).length;
      el.classList.toggle('met', n === clues[i]);
      el.classList.toggle('over', n > clues[i]);
    }
    hits.forEach((h, e) => h.setAttribute('aria-label', `${name(e)}: ${['empty', 'line', 'cross'][lines[e]]}`));
    board.classList.toggle('solved', p.done);
  }
  function check() {
    if (!p.done && solved(clues, lines)) p.win();
    p.save({ lines }, lines.some(Boolean));
    draw();
  }
  function change(e: number) {
    if (p.done) return;
    undo.push([[e, lines[e]]]);
    lines[e] = (lines[e] + 1) % 3;
    check();
  }
  hits.forEach((h, e) => {
    h.addEventListener('click', () => change(e));
    h.addEventListener('keydown', (ev) => {
      if (ev.key !== ' ' && ev.key !== 'Enter') return;
      ev.preventDefault();
      change(e);
    });
  });
  const back = () => {
    const last = undo.pop();
    if (!last || p.done) return;
    for (const [e, v] of last) lines[e] = v;
    check();
  };
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'z' && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      back();
    }
  });
  p.root.querySelector('#lp-undo')!.addEventListener('click', back);
  p.root.querySelector('#lp-clear')!.addEventListener('click', () => {
    if (p.done || !lines.some(Boolean)) return;
    undo.push(lines.flatMap((v, e) => (v ? [[e, v] as [number, number]] : [])));
    lines.fill(0);
    check();
  });
  check(); // solved before: say so again
}
