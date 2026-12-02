// Kakuro: fill the white squares with 1 to 9 so each run adds up to the sum in the black square before it (the across
// sum above the diagonal, the down sum below), no digit twice in a run (kakurogrid.ts). Tap a square, then a number;
// Notes pencils in candidates, Check marks wrong squares. A sum turns grey when its run is full and adds up, red when
// it can't. Progress kept per day (puzzlepage.ts).
import { daily, runsAt } from './kakurogrid.ts';
import { puzzlePage } from './puzzlepage.ts';

const STYLE = `
#kakuro .board { display: grid; gap: 1px; aspect-ratio: 1; width: 100%; box-sizing: border-box; overflow: hidden; border: 2px solid var(--c-ink); border-radius: 14px; background: #d6d2c7; box-shadow: 0 24px 50px rgb(30 30 27 / 0.1); touch-action: manipulation; user-select: none; -webkit-user-select: none; }
#kakuro .blk { position: relative; background: var(--c-ink); color: #fff; font: 600 clamp(10px, 2.9vw, 14px)/1 var(--sans); font-variant-numeric: tabular-nums; }
#kakuro .blk.sum { background: linear-gradient(to top right, transparent calc(50% - 0.75px), #5e5d57 calc(50% - 0.75px), #5e5d57 calc(50% + 0.75px), transparent calc(50% + 0.75px)) var(--c-ink); }
#kakuro .blk b { position: absolute; font-weight: 600; }
#kakuro .blk .a { top: 12%; right: 12%; }
#kakuro .blk .d { bottom: 12%; left: 12%; }
#kakuro .blk .ok { color: #8d8b84; }
#kakuro .blk .no { color: #ff8f7a; }
#kakuro .blk .lit { color: #f3c64a; }
#kakuro .board button { all: unset; position: relative; display: grid; place-items: center; box-sizing: border-box; background: #fff; color: var(--c-focus); font: 500 clamp(20px, 5.6vw, 30px)/1 var(--sans); cursor: pointer; }
#kakuro .board .see { background: #f4f3ef; }
#kakuro .board .on { background: #dce6fb; }
#kakuro .board .bad { color: #c8452f; }
#kakuro .board button:focus-visible { outline: 3px solid var(--c-focus); outline-offset: -3px; }
#kakuro .board.solved button { background: #f0e6d2; color: var(--c-ink); cursor: default; }
#kakuro .notes { position: absolute; inset: 2px; display: grid; grid-template-columns: repeat(3, 1fr); color: var(--c-soft); font-size: clamp(8px, 2.2vw, 11px); font-weight: 500; }
#kakuro .notes i { display: grid; place-items: center; font-style: normal; }
#kakuro .msg { min-height: 1.5em; margin: 0; text-align: center; color: var(--c-soft); font-size: 15px; font-variant-numeric: tabular-nums; }
#kakuro .pad { display: grid; grid-template-columns: repeat(10, 1fr); gap: 6px; }
#kakuro .pad button { min-height: 52px; padding: 0; border: 0; border-radius: 14px; background: #fff; box-shadow: inset 0 0 0 1px var(--c-line); color: var(--c-ink); font: 500 24px var(--sans); cursor: pointer; }
#kakuro .pad button:disabled { opacity: 0.3; cursor: default; }
@media (hover: hover) { #kakuro .pad button:hover:not(:disabled) { box-shadow: inset 0 0 0 1px var(--c-soft); } }
@media (max-width: 520px) { #kakuro .pad { grid-template-columns: repeat(5, 1fr); } }
@media (max-width: 420px) { #kakuro .board.big { width: calc(100% + 20px); margin-inline: -10px; } }
`;

type Save = { cells: number[]; notes: number[] };

export function start(params: URLSearchParams) {
  const p = puzzlePage<Save>({
    id: 'kakuro', title: 'Kakuro', params, style: STYLE,
    body: `<div class="board" role="grid" aria-label="Kakuro board"></div>
      <p class="msg" role="status"></p>
      <div class="pad" aria-label="Numbers">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-n="${n}">${n}</button>`).join('')}<button type="button" data-n="0" aria-label="Erase">⌫</button></div>
      <div class="tools"><button type="button" id="kk-notes" aria-pressed="false">Notes</button><button type="button" id="kk-undo">Undo</button><button type="button" id="kk-check">Check</button></div>`,
    keys: '1–9 fill · N notes · arrows move · Backspace clear · Z undo · Esc back to today',
  });
  const { size, white, runs, solution } = daily(p.date), at = runsAt(size, runs), all = size * size;
  p.root.querySelector('.meta')!.insertAdjacentHTML('beforeend', `<span>${size}×${size}</span>`);
  const $ = <E extends Element>(s: string) => p.root.querySelector(s) as E;
  const board = $<HTMLElement>('.board'), msg = $<HTMLElement>('.msg'), notesButton = $<HTMLButtonElement>('#kk-notes');
  const pad = [...p.root.querySelectorAll<HTMLButtonElement>('.pad button')];
  const fits = (a?: number[]) => a?.length === all && a.every((v, i) => white[i] || !v);
  const cells = fits(p.saved?.cells) ? p.saved!.cells : Array<number>(all).fill(0);
  const notes = fits(p.saved?.notes) ? p.saved!.notes : Array<number>(all).fill(0);
  const undo: { i: number; cell: number; note: number }[] = [];
  let cur = cells.findIndex((v, i) => white[i] && !v), noting = false, wrong = new Set<number>(), said = '';
  if (cur < 0) cur = white.indexOf(true);

  // Each run's sum sits in the black square just before it.
  const sumAt = new Map<number, string>();
  runs.forEach((run, k) => {
    const h = run.cells[0] - (run.across ? 1 : size);
    sumAt.set(h, (sumAt.get(h) ?? '') + `<b class="${run.across ? 'a' : 'd'}" data-k="${k}">${run.sum}</b>`);
  });
  board.style.gridTemplate = `repeat(${size}, 1fr) / repeat(${size}, 1fr)`;
  board.classList.toggle('big', size > 7);
  board.innerHTML = white.map((w, i) => (w ? '<button type="button" role="gridcell"></button>'
    : `<div class="blk${sumAt.has(i) ? ' sum' : ''}" aria-hidden="true">${sumAt.get(i) ?? ''}</div>`)).join('');
  const squares = [...board.children] as HTMLElement[], sums = [...board.querySelectorAll<HTMLElement>('.blk b')];
  const runName = (k: number) => `${runs[k].across ? 'across' : 'down'} ${runs[k].sum} in ${runs[k].cells.length}`;
  /** ok: full and adds up; no: a digit twice, or it can't add up; else ''. */
  const state = (k: number) => {
    const digits = runs[k].cells.map((i) => cells[i]).filter(Boolean), total = digits.reduce((a, b) => a + b, 0);
    if (new Set(digits).size < digits.length || total > runs[k].sum) return 'no';
    return digits.length < runs[k].cells.length ? '' : total === runs[k].sum ? 'ok' : 'no';
  };

  function draw() {
    const mine = at[cur].filter((k) => k >= 0), seen = new Set(mine.flatMap((k) => runs[k].cells));
    squares.forEach((s, i) => {
      if (!white[i]) return;
      s.className = [i === cur && !p.done ? 'on' : seen.has(i) && !p.done ? 'see' : '', wrong.has(i) ? 'bad' : ''].filter(Boolean).join(' ');
      s.innerHTML = cells[i] ? String(cells[i]) : notes[i] ? `<span class="notes">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<i>${notes[i] & (1 << d) ? d : ''}</i>`).join('')}</span>` : '';
      s.tabIndex = i === cur ? 0 : -1;
      s.setAttribute('aria-label', `Row ${Math.floor(i / size)}, column ${i % size}: ${cells[i] || 'empty'}; ${at[i].filter((k) => k >= 0).map(runName).join(', ')}`);
    });
    for (const el of sums) {
      const k = Number(el.dataset.k);
      el.className = [runs[k].across ? 'a' : 'd', state(k), mine.includes(k) && !p.done ? 'lit' : ''].filter(Boolean).join(' ');
    }
    msg.textContent = p.done ? '' : said || mine.map(runName).join(' · ').replace(/^./, (ch) => ch.toUpperCase());
    for (const b of pad) b.disabled = p.done;
    notesButton.setAttribute('aria-pressed', String(noting));
    board.classList.toggle('solved', p.done);
  }
  function check() {
    if (!p.done && cells.every((v, i) => v === solution[i])) p.win();
    p.save({ cells, notes }, cells.some(Boolean) || notes.some(Boolean));
    draw();
  }
  function select(i: number) {
    cur = i;
    said = '';
    draw();
    squares[i].focus({ preventScroll: true });
  }
  function write(n: number) { // n 0 erases
    if (p.done || (noting && n && cells[cur])) return;
    undo.push({ i: cur, cell: cells[cur], note: notes[cur] });
    if (noting && n) notes[cur] ^= 1 << n;
    else {
      cells[cur] = cells[cur] === n ? 0 : n;
      notes[cur] = 0;
      if (cells[cur]) for (const k of at[cur]) if (k >= 0) for (const j of runs[k].cells) notes[j] &= ~(1 << n); // placed: off its runs' notes
    }
    wrong.delete(cur);
    said = '';
    check();
  }
  function back() {
    const last = undo.pop();
    if (!last || p.done) return;
    cells[last.i] = last.cell;
    notes[last.i] = last.note;
    cur = last.i;
    check();
  }
  function step(dr: number, dc: number) {
    for (let r = Math.floor(cur / size) + dr, c = (cur % size) + dc; r >= 0 && c >= 0 && r < size && c < size; r += dr, c += dc) {
      if (white[r * size + c]) return select(r * size + c);
    }
  }
  const toggleNotes = () => {
    noting = !noting;
    draw();
  };

  squares.forEach((s, i) => white[i] && s.addEventListener('click', () => select(i)));
  pad.forEach((b) => b.addEventListener('click', () => write(Number(b.dataset.n))));
  notesButton.addEventListener('click', toggleNotes);
  $<HTMLButtonElement>('#kk-undo').addEventListener('click', back);
  $<HTMLButtonElement>('#kk-check').addEventListener('click', () => {
    if (p.done) return;
    wrong = new Set(cells.flatMap((v, i) => (v && v !== solution[i] ? [i] : [])));
    said = wrong.size ? `${wrong.size} square${wrong.size > 1 ? 's' : ''} wrong.` : cells.some(Boolean) ? 'All good so far.' : '';
    draw();
  });
  addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      back();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const move = ({ ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] } as Record<string, [number, number]>)[e.key];
    if (move) step(...move);
    else if (/^[1-9]$/.test(e.key)) write(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') write(0);
    else if (e.key.toLowerCase() === 'n') toggleNotes();
    else if (e.key.toLowerCase() === 'z') back();
    else return;
    e.preventDefault();
  });
  check(); // solved before: say so again
  if (matchMedia('(any-pointer: fine)').matches && !p.done) squares[cur].focus({ preventScroll: true });
}
