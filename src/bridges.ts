// Bridges: join every island, each taking as many bridges as its number (bridgesgrid.ts). Tap the water between two
// islands, or drag from an island toward another, for none, one or two bridges; a bridge can't cross another.
import { daily, joined } from './bridgesgrid.ts';
import { puzzlePage } from './puzzlepage.ts';

const STYLE = `
#bridges .board { width: 100%; aspect-ratio: 1; box-sizing: border-box; border-radius: 18px; background: #fff; box-shadow: 0 24px 50px rgb(30 30 27 / 0.1), inset 0 0 0 1px var(--c-line); transition: background-color 0.6s; }
#bridges .board.solved { background: #e3ecf6; }
#bridges svg { display: block; width: 100%; height: 100%; touch-action: manipulation; user-select: none; -webkit-user-select: none; }
#bridges .dot { fill: #e3e1da; }
#bridges .bridge { stroke: var(--c-ink); stroke-width: 0.07; stroke-linecap: round; }
#bridges .bridge.block { stroke: #c8452f; }
#bridges .hit { stroke: transparent; stroke-width: 0.62; pointer-events: stroke; cursor: pointer; outline: none; }
@media (hover: hover) { #bridges .hit:hover { stroke: rgb(47 98 216 / 0.1); } }
#bridges .hit:focus-visible { stroke: rgb(47 98 216 / 0.28); }
#bridges .isle { cursor: grab; }
#bridges .isle circle { fill: #fff; stroke: var(--c-ink); stroke-width: 0.06; }
#bridges .isle text { fill: var(--c-ink); font: 600 0.42px var(--sans); text-anchor: middle; dominant-baseline: central; pointer-events: none; }
#bridges .isle.met circle { fill: var(--c-ink); }
#bridges .isle.met text { fill: #fff; }
#bridges .isle.over circle { stroke: #c8452f; }
#bridges .isle.over text { fill: #c8452f; }
`;

export function start(params: URLSearchParams) {
  const p = puzzlePage<{ bridges: number[] }>({
    id: 'bridges', title: 'Bridges', params, style: STYLE,
    body: `<div class="board"></div>
      <div class="tools"><button type="button" id="br-undo">Undo</button><button type="button" id="br-clear">Clear</button></div>`,
    keys: 'Click between two islands, or drag from one toward another · Tab to a bridge, Space to change it · Z undo · Esc back to today',
  });
  const { size, islands, edges } = daily(p.date);
  p.root.querySelector('.meta')!.insertAdjacentHTML('beforeend', `<span>${islands.length} islands</span>`);
  const bridges = p.saved?.bridges?.length === edges.length ? p.saved.bridges : edges.map(() => 0);
  const undo: [number, number][] = [];
  const board = p.root.querySelector('.board') as HTMLElement;
  const flat = (k: number) => islands[edges[k].a].y === islands[edges[k].b].y;
  // Each island's edge on each side, for drags: right, left, down, up.
  const side = islands.map(() => [-1, -1, -1, -1]);
  edges.forEach((e, k) => {
    side[e.a][flat(k) ? 0 : 2] = k;
    side[e.b][flat(k) ? 1 : 3] = k;
  });
  const name = (i: number) => `the ${islands[i].n} at row ${islands[i].y + 1}, column ${islands[i].x + 1}`;
  const ends = (k: number) => [islands[edges[k].a], islands[edges[k].b]];

  board.innerHTML = `<svg viewBox="-0.5 -0.5 ${size} ${size}" role="group" aria-label="Bridges board">
    ${Array.from({ length: size * size }, (_, i) => `<circle class="dot" cx="${i % size}" cy="${Math.floor(i / size)}" r="0.035"/>`).join('')}
    <g class="drawn"></g>
    ${edges.map((_, k) => { const [a, b] = ends(k); return `<line class="hit" data-k="${k}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" tabindex="0" role="button"/>`; }).join('')}
    ${islands.map((s, i) => `<g class="isle" data-i="${i}"><circle cx="${s.x}" cy="${s.y}" r="0.4"/><text x="${s.x}" y="${s.y}">${s.n}</text></g>`).join('')}
  </svg>`;
  const drawn = board.querySelector('.drawn') as SVGGElement, hits = [...board.querySelectorAll<SVGLineElement>('.hit')], isles = [...board.querySelectorAll<SVGGElement>('.isle')];
  const sum = (i: number) => edges.reduce((s, e, k) => s + (e.a === i || e.b === i ? bridges[k] : 0), 0);

  function draw(blocked: number[] = []) {
    drawn.innerHTML = edges.map((_, k) => {
      const [a, b] = ends(k), o = flat(k) ? [0, 0.12] : [0.12, 0], cls = `bridge${blocked.includes(k) ? ' block' : ''}`;
      const line = (d: number) => `<line class="${cls}" x1="${a.x + o[0] * d}" y1="${a.y + o[1] * d}" x2="${b.x + o[0] * d}" y2="${b.y + o[1] * d}"/>`;
      return bridges[k] === 1 ? line(0) : bridges[k] === 2 ? line(-1) + line(1) : '';
    }).join('');
    isles.forEach((el, i) => {
      el.classList.toggle('met', sum(i) === islands[i].n);
      el.classList.toggle('over', sum(i) > islands[i].n);
      el.setAttribute('aria-label', `${islands[i].n}, ${sum(i)} bridge${sum(i) === 1 ? '' : 's'} so far`);
    });
    hits.forEach((h, k) => h.setAttribute('aria-label', `Between ${name(edges[k].a)} and ${name(edges[k].b)}: ${['no bridge', 'one bridge', 'two bridges'][bridges[k]]}`));
    board.classList.toggle('solved', p.done);
  }
  function check() {
    if (!p.done && islands.every((s, i) => sum(i) === s.n) && joined(islands.length, edges, (k) => bridges[k] > 0)) p.win();
    p.save({ bridges }, bridges.some(Boolean));
    draw();
  }
  let flash = 0;
  function change(k: number) {
    if (p.done || k < 0) return;
    const next = (bridges[k] + 1) % 3, inTheWay = next ? edges[k].cross.filter((m) => bridges[m]) : [];
    if (inTheWay.length) { // a bridge already crosses here: show it for a moment
      draw(inTheWay);
      clearTimeout(flash);
      flash = window.setTimeout(() => draw(), 700);
      return;
    }
    undo.push([k, bridges[k]]);
    bridges[k] = next;
    check();
  }

  hits.forEach((h, k) => {
    h.addEventListener('click', () => change(k));
    h.addEventListener('keydown', (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      change(k);
    });
  });
  // A drag from an island: the side it goes most toward picks the bridge.
  let from: { i: number; x: number; y: number } | null = null;
  isles.forEach((el, i) => el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    from = { i, x: e.clientX, y: e.clientY };
  }));
  addEventListener('pointerup', (e) => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y, i = from.i;
    from = null;
    if (Math.hypot(dx, dy) < 12) return;
    change(side[i][Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 1) : dy > 0 ? 2 : 3]);
  });
  const back = () => {
    const last = undo.pop();
    if (!last || p.done) return;
    bridges[last[0]] = last[1];
    check();
  };
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'z' && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      back();
    }
  });
  p.root.querySelector('#br-undo')!.addEventListener('click', back);
  p.root.querySelector('#br-clear')!.addEventListener('click', () => {
    if (p.done) return;
    bridges.forEach((v, k) => v && undo.push([k, v]));
    bridges.fill(0);
    check();
  });
  check(); // solved before: say so again
}
