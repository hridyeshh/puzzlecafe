// Nonogram: fill the cells the clues ask for and a picture appears (nonogramgrid.ts). Tap or drag to fill; Cross mode
// (or a right click) marks cells known empty. A drag keeps to the row or column it starts along. Progress per day.
import { clues, daily, row, col, runs } from './nonogramgrid.ts';
import { puzzlePage } from './puzzlepage.ts';

const STYLE = `
#nonogram .board { display: grid; grid-template-columns: auto repeat(var(--n), 1fr); width: 100%; user-select: none; -webkit-user-select: none; touch-action: none; }
#nonogram .board:focus-visible { outline: none; }
#nonogram .clue { display: flex; color: var(--c-ink); font: 600 clamp(10px, 2.7vw, 14px)/1.2 var(--sans); font-variant-numeric: tabular-nums; }
#nonogram .clue.c { flex-direction: column; justify-content: flex-end; align-items: center; padding-bottom: 5px; }
#nonogram .clue.r { justify-content: flex-end; align-items: center; gap: 0.45em; padding-right: 7px; white-space: nowrap; }
#nonogram .clue.met { color: #a9a79f; }
#nonogram .cell { aspect-ratio: 1; background: #fff; box-shadow: inset calc(-1 * var(--rw, 1px)) 0 0 var(--rc, #dcd8ce), inset 0 calc(-1 * var(--bw, 1px)) 0 var(--bc, #dcd8ce), inset var(--lw, 0) 0 0 var(--c-ink), inset 0 var(--tw, 0) 0 var(--c-ink); cursor: pointer; }
#nonogram .cell.c5 { --rw: 2px; --rc: var(--c-soft); } #nonogram .cell.r5 { --bw: 2px; --bc: var(--c-soft); }
#nonogram .cell.ce { --rw: 2px; --rc: var(--c-ink); } #nonogram .cell.re { --bw: 2px; --bc: var(--c-ink); }
#nonogram .cell.c0 { --lw: 2px; } #nonogram .cell.r0 { --tw: 2px; }
#nonogram .cell.f { background-color: var(--c-ink); }
#nonogram .cell.x { background: linear-gradient(45deg, #0000 calc(50% - 1px), #a9a79f 0 calc(50% + 1px), #0000 0) center / 46% 46% no-repeat, linear-gradient(-45deg, #0000 calc(50% - 1px), #a9a79f 0 calc(50% + 1px), #0000 0) center / 46% 46% no-repeat, #fff; }
#nonogram .board:focus-visible .cell.at { outline: 3px solid var(--c-focus); outline-offset: -2px; position: relative; z-index: 1; }
#nonogram .board.solved .cell { box-shadow: none; background: #d8eedc; cursor: default; transition: background-color 0.6s; }
#nonogram .board.solved .cell.f { background: var(--c-ink); }
#nonogram .board.solved .cell.at { outline: none; }
`;

export function start(params: URLSearchParams) {
  const p = puzzlePage<{ cells: number[] }>({
    id: 'nonogram', title: 'Nonogram', params, style: STYLE,
    body: `<div class="board" role="grid" tabindex="0" aria-label="Nonogram board"></div>
      <div class="tools"><button type="button" id="no-fill" aria-pressed="true">Fill</button><button type="button" id="no-cross" aria-pressed="false">Cross</button><button type="button" id="no-undo">Undo</button><button type="button" id="no-clear">Clear</button></div>`,
    keys: 'Click or drag to fill · right click crosses · arrows move, Space fills, X crosses · Z undo · Esc back to today',
  });
  const pic = daily(p.date), n = pic.n, { rows, cols } = clues(pic);
  p.root.querySelector('.meta')!.insertAdjacentHTML('beforeend', `<span>${n}×${n}</span>`);
  const cells = p.saved?.cells?.length === n * n ? p.saved.cells : Array<number>(n * n).fill(0); // 0 empty, 1 filled, 2 crossed
  let mode = 1, at = 0;
  const undo: [number, number][][] = [];
  const board = p.root.querySelector('.board') as HTMLElement;
  board.style.setProperty('--n', String(n));
  const fillButton = p.root.querySelector('#no-fill') as HTMLButtonElement, crossButton = p.root.querySelector('#no-cross') as HTMLButtonElement;

  // The board: a corner, the column clues, then each row's clue and its cells.
  const clue = (kind: string, label: string, c: number[]) => `<div class="clue ${kind}" aria-label="${label}: ${c.join(' ') || '0'}">${(c.length ? c : [0]).map((v) => `<span>${v}</span>`).join('')}</div>`;
  board.innerHTML = '<div></div>' + cols.map((c, x) => clue('c', `Column ${x + 1}`, c)).join('') + rows.map((r, y) => clue('r', `Row ${y + 1}`, r)
    + Array.from({ length: n }, (_, x) => {
      const edge = [x === 0 ? 'c0' : '', y === 0 ? 'r0' : '', x === n - 1 ? 'ce' : x % 5 === 4 ? 'c5' : '', y === n - 1 ? 're' : y % 5 === 4 ? 'r5' : ''].join(' ');
      return `<div class="cell ${edge}" role="gridcell" id="no-${y * n + x}" data-i="${y * n + x}"></div>`;
    }).join('')).join('');
  const cellEls = [...board.querySelectorAll<HTMLElement>('.cell')];
  const rowEls = [...board.querySelectorAll<HTMLElement>('.clue.r')], colEls = [...board.querySelectorAll<HTMLElement>('.clue.c')];
  const filled = () => cells.map((v) => v === 1);
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

  function draw() {
    const f = filled();
    cellEls.forEach((el, i) => {
      el.classList.toggle('f', cells[i] === 1);
      el.classList.toggle('x', cells[i] === 2 && !p.done);
      el.classList.toggle('at', i === at);
      el.setAttribute('aria-label', `Row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}: ${['empty', 'filled', 'crossed'][cells[i]]}`);
    });
    rows.forEach((r, y) => rowEls[y].classList.toggle('met', same(runs(row(f, n, y)), r)));
    cols.forEach((c, x) => colEls[x].classList.toggle('met', same(runs(col(f, n, x)), c)));
    board.setAttribute('aria-activedescendant', `no-${at}`);
    board.classList.toggle('solved', p.done);
    fillButton.setAttribute('aria-pressed', String(mode === 1));
    crossButton.setAttribute('aria-pressed', String(mode === 2));
  }
  function check() {
    const f = filled();
    if (!p.done && rows.every((r, y) => same(runs(row(f, n, y)), r)) && cols.every((c, x) => same(runs(col(f, n, x)), c))) p.win(pic.name ? `It's ${pic.name}.` : '');
    p.save({ cells }, cells.some(Boolean));
    draw();
  }
  function set(i: number, v: number, stroke: [number, number][]) {
    if (cells[i] === v) return;
    stroke.push([i, cells[i]]);
    cells[i] = v;
  }

  // A stroke: the first cell decides what the drag does (fill, cross, or clear cells like it); it keeps to one line.
  let drag: { from: number; to: number; like: number; axis: '' | 'r' | 'c'; stroke: [number, number][] } | null = null;
  const cellAt = (e: PointerEvent) => {
    const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('#nonogram .cell');
    return el ? Number(el.dataset.i) : -1;
  };
  function paint(i: number) {
    if (!drag) return;
    if (!drag.axis && i !== drag.from) drag.axis = Math.floor(i / n) === Math.floor(drag.from / n) ? 'r' : i % n === drag.from % n ? 'c' : '';
    if (drag.axis === 'r') i = Math.floor(drag.from / n) * n + (i % n);
    else if (drag.axis === 'c') i = Math.floor(i / n) * n + (drag.from % n);
    else if (i !== drag.from) return;
    const [lo, hi] = [Math.min(i, drag.from), Math.max(i, drag.from)], step = drag.axis === 'c' ? n : 1;
    for (let j = lo; j <= hi; j += step) if (drag.to === 0 ? cells[j] === drag.like : cells[j] === 0 || cells[j] === drag.like) set(j, drag.to, drag.stroke);
    at = i;
    draw();
  }
  board.addEventListener('pointerdown', (e) => {
    const i = cellAt(e);
    if (i < 0 || p.done || (e.button !== 0 && e.button !== 2)) return;
    e.preventDefault();
    board.setPointerCapture(e.pointerId);
    board.focus({ preventScroll: true });
    const want = e.button === 2 ? 2 : mode;
    drag = { from: i, to: cells[i] === want ? 0 : want, like: cells[i], axis: '', stroke: [] };
    paint(i);
  });
  board.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const i = cellAt(e);
    if (i >= 0) paint(i);
  });
  const end = () => {
    if (!drag) return;
    if (drag.stroke.length) undo.push(drag.stroke);
    drag = null;
    check();
  };
  board.addEventListener('pointerup', end);
  board.addEventListener('pointercancel', end);
  board.addEventListener('contextmenu', (e) => e.preventDefault());

  const one = (v: number) => {
    if (p.done) return;
    const stroke: [number, number][] = [];
    set(at, cells[at] === v ? 0 : v, stroke);
    undo.push(stroke);
    check();
  };
  const back = () => {
    const stroke = undo.pop();
    if (!stroke || p.done) return;
    for (const [i, v] of stroke.reverse()) cells[i] = v;
    check();
  };
  board.addEventListener('keydown', (e) => {
    const move = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -n, ArrowDown: n } as Record<string, number>)[e.key];
    if (move) {
      e.preventDefault();
      if ((move === -1 && at % n === 0) || (move === 1 && at % n === n - 1) || at + move < 0 || at + move >= n * n) return;
      at += move;
      draw();
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      one(1);
    } else if (e.key.toLowerCase() === 'x') one(2);
  });
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'z' && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      back();
    }
  });
  fillButton.addEventListener('click', () => ((mode = 1), draw()));
  crossButton.addEventListener('click', () => ((mode = 2), draw()));
  p.root.querySelector('#no-undo')!.addEventListener('click', back);
  p.root.querySelector('#no-clear')!.addEventListener('click', () => {
    if (p.done || !cells.some(Boolean)) return;
    const stroke: [number, number][] = [];
    cells.forEach((_, i) => set(i, 0, stroke));
    undo.push(stroke);
    check();
  });
  check(); // solved before: say so again
}
