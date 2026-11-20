// Sudoku, the parlour's third disk: a 9 × 9 board on the cabinet's CRT. Today's puzzle (the same for everyone on a
// date) or a random one; pencil notes; mistakes shown or not; undo; progress kept per puzzle in localStorage.
import { type Level, LEVELS, dailySeed, generate, peers } from './sudokugrid.ts';

const STYLE = `
#sudoku { --tube: #f4ead2; --dim: rgb(244 234 210 / 0.6); --line: rgb(244 234 210 / 0.22); --accent: #7ee0a1; --bad: #ff6b6b;
  --crt: #07090c; --cell: #0e1218; --given: #f4ead2; --mine: #7ee0a1; --pick: rgb(126 224 161 / 0.22);
  position: fixed; inset: 0; z-index: 9; overflow-y: auto; background: var(--crt); color: var(--tube); font: 22px/1.2 'VT323', ui-monospace, monospace;
  display: grid; place-items: center; padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
#sudoku::after { content: ''; position: fixed; inset: 0; pointer-events: none; background: repeating-linear-gradient(to bottom, transparent 0 2px, rgb(0 0 0 / 0.22) 2px 3px), radial-gradient(ellipse at center, transparent 60%, rgb(0 0 0 / 0.55)); }
#sudoku .wrap { display: grid; gap: 16px; width: min(560px, 100%); }
#sudoku header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 16px; }
#sudoku h1 { margin: 0; font: 400 clamp(16px, 4vw, 24px)/1.2 'Press Start 2P', ui-monospace, monospace; color: var(--accent); text-transform: uppercase; }
#sudoku .meta { color: var(--dim); text-transform: uppercase; letter-spacing: 0.06em; font-variant-numeric: tabular-nums; }
#sudoku .board { display: grid; grid-template-columns: repeat(9, 1fr); aspect-ratio: 1; width: 100%; border: 3px solid var(--tube); background: var(--line); gap: 1px; }
#sudoku .board button { all: unset; box-sizing: border-box; position: relative; display: grid; place-items: center; background: var(--cell); font: 400 clamp(22px, 6vw, 34px)/1 'VT323', ui-monospace, monospace; color: var(--mine); cursor: pointer; }
#sudoku .board button:nth-child(9n+3), #sudoku .board button:nth-child(9n+6) { box-shadow: 2px 0 0 var(--tube); z-index: 1; }
#sudoku .board button:nth-child(n+19):nth-child(-n+27), #sudoku .board button:nth-child(n+46):nth-child(-n+54) { border-bottom: 2px solid var(--tube); }
#sudoku .board .given { color: var(--given); }
#sudoku .board .see { background: color-mix(in srgb, var(--cell), white 6%); }
#sudoku .board .same { color: #ffd166; }
#sudoku .board .on { background: var(--pick); }
#sudoku .board .bad { color: var(--bad); }
#sudoku .board button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
#sudoku .notes { position: absolute; inset: 2px; display: grid; grid-template-columns: repeat(3, 1fr); font-size: clamp(9px, 2.2vw, 13px); color: var(--dim); }
#sudoku .notes i { display: grid; place-items: center; font-style: normal; }
#sudoku .pad { display: grid; grid-template-columns: repeat(9, 1fr); gap: 6px; }
#sudoku .tools { display: flex; flex-wrap: wrap; gap: 8px; }
#sudoku .pad button, #sudoku .tools button { padding: 8px 4px; border: 1px solid var(--line); background: var(--cell); color: var(--tube); font: inherit; cursor: pointer; text-transform: uppercase; letter-spacing: 0.04em; }
#sudoku .pad button { font-size: 28px; }
#sudoku .pad button:disabled { opacity: 0.25; cursor: default; }
#sudoku .tools button { flex: 1 1 auto; padding-inline: 12px; }
#sudoku :is(.pad, .tools) button:hover:not(:disabled) { border-color: var(--tube); }
#sudoku .tools [aria-pressed='true'] { background: var(--accent); border-color: var(--accent); color: var(--crt); }
#sudoku .won { margin: 0; padding: 12px 14px; border: 2px solid var(--accent); color: var(--accent); text-align: center; }
#sudoku .keys { margin: 0; color: var(--dim); font-size: 18px; }
@media (pointer: coarse) { #sudoku .keys { display: none; } }
`;

const LEVEL_NAMES = Object.keys(LEVELS) as Level[];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** A setting or a game kept in localStorage, where storage allows. */
function kept(key: string, value?: string): string | null {
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function startSudoku({ daily, level: asked, showMistakes }: { daily: boolean; level: string; showMistakes: boolean }) {
  const level: Level = (LEVEL_NAMES as string[]).includes(asked) ? (asked as Level) : 'medium';
  const seed = daily ? dailySeed(new Date(), level) : Math.floor(Math.random() * 2 ** 31);
  const { puzzle, solution } = generate(seed, level);
  const store = `puzzlecafe.sudoku.${seed}`;
  // Progress: the numbers written in, the notes (a bitmask per cell), the time spent.
  let cells = puzzle.slice(), notes = Array.from({ length: 81 }, () => 0), seconds = 0;
  try {
    const saved = JSON.parse(kept(store) ?? 'null') as { cells: number[]; notes: number[]; seconds: number } | null;
    if (saved?.cells?.length === 81 && saved.cells.every((n, i) => !puzzle[i] || n === puzzle[i])) ({ cells, notes, seconds } = saved);
  } catch {
    // a bad save: start afresh
  }
  const undo: { i: number; cell: number; note: number }[] = [];
  let at = Math.max(0, cells.findIndex((n) => !n)), noting = false;
  const solved = () => cells.every((n, i) => n === solution[i]);
  let done = solved();

  document.head.insertAdjacentHTML('beforeend', `<style>${STYLE}</style>`);
  const root = document.createElement('main');
  root.id = 'sudoku';
  root.innerHTML = `<div class="wrap">
    <header><h1>Sudoku</h1><span class="meta" id="su-meta"></span></header>
    <div class="board" role="grid" aria-label="Sudoku board"></div>
    <div class="pad" aria-label="Numbers">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-n="${n}">${n}</button>`).join('')}</div>
    <div class="tools">
      <button type="button" id="su-notes" aria-pressed="false">Notes (N)</button>
      <button type="button" id="su-erase">Erase</button>
      <button type="button" id="su-undo">Undo (Z)</button>
      ${daily ? '' : '<button type="button" id="su-new">New puzzle</button>'}
      <button type="button" id="su-leave">Back to the parlour</button>
    </div>
    <p class="won" id="su-won" hidden></p>
    <p class="keys">1–9 fill · N notes · arrows move · Backspace clear · Z undo · Esc back to the parlour</p>
  </div>`;
  document.body.append(root);
  const board = root.querySelector('.board') as HTMLElement;
  const buttons = Array.from({ length: 81 }, (_, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'gridcell');
    b.addEventListener('click', () => select(i));
    board.append(b);
    return b;
  });
  const pad = [...root.querySelectorAll<HTMLButtonElement>('.pad button')];
  const meta = root.querySelector('#su-meta') as HTMLElement;
  const won = root.querySelector('#su-won') as HTMLElement;
  const notesButton = root.querySelector('#su-notes') as HTMLButtonElement;
  const showTime = () => (meta.textContent = `${daily ? "Today's" : 'Random'} · ${level} · ${clock(seconds)}`);
  const showWon = () => {
    won.hidden = false;
    won.textContent = `Solved in ${clock(seconds)}. ${daily ? 'A new one tomorrow.' : 'Another?'}`;
  };

  function save() {
    kept(store, JSON.stringify({ cells, notes, seconds: Math.floor(seconds) }));
  }
  function draw() {
    const pick = cells[at];
    const seen = new Set(peers(at));
    buttons.forEach((b, i) => {
      const n = cells[i];
      const wrong = showMistakes && n && !puzzle[i] && n !== solution[i];
      b.className = [puzzle[i] ? 'given' : '', i === at ? 'on' : seen.has(i) ? 'see' : '', pick && n === pick && i !== at ? 'same' : '', wrong ? 'bad' : ''].filter(Boolean).join(' ');
      b.innerHTML = n ? String(n) : notes[i] ? `<span class="notes">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => `<i>${notes[i] & (1 << k) ? k : ''}</i>`).join('')}</span>` : '';
      b.setAttribute('aria-label', `Row ${Math.floor(i / 9) + 1}, column ${(i % 9) + 1}: ${n || 'empty'}${puzzle[i] ? ', given' : ''}`);
      b.tabIndex = i === at ? 0 : -1;
    });
    for (const p of pad) p.disabled = cells.filter((n) => n === Number(p.dataset.n)).length >= 9; // all nine placed
    notesButton.setAttribute('aria-pressed', String(noting));
    showTime();
  }
  function select(i: number) {
    at = i;
    draw();
    buttons[i].focus({ preventScroll: true });
  }
  function write(n: number) { // n 0 erases
    if (done || puzzle[at]) return;
    if (noting && n && cells[at]) return;
    undo.push({ i: at, cell: cells[at], note: notes[at] });
    if (noting && n) notes[at] ^= 1 << n;
    else {
      cells[at] = cells[at] === n ? 0 : n;
      notes[at] = 0;
      if (cells[at]) for (const j of peers(at)) notes[j] &= ~(1 << n); // a number placed clears it from its peers' notes
    }
    if (solved()) {
      done = true;
      showWon();
    }
    save();
    draw();
  }
  function back() {
    const last = undo.pop();
    if (!last || done) return;
    cells[last.i] = last.cell;
    notes[last.i] = last.note;
    at = last.i;
    save();
    draw();
  }
  const toggleNotes = () => {
    noting = !noting;
    draw();
  };
  const leave = () => (location.href = location.pathname); // the parlour again
  pad.forEach((p) => p.addEventListener('click', () => write(Number(p.dataset.n))));
  notesButton.addEventListener('click', toggleNotes);
  root.querySelector('#su-erase')!.addEventListener('click', () => write(0));
  root.querySelector('#su-undo')!.addEventListener('click', back);
  root.querySelector('#su-leave')!.addEventListener('click', leave);
  root.querySelector('#su-new')?.addEventListener('click', () => location.reload());
  addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      back();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const move = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 } as Record<string, number>)[e.key];
    if (move) {
      e.preventDefault();
      const col = at % 9;
      if ((move === -1 && col === 0) || (move === 1 && col === 8)) return;
      if (at + move >= 0 && at + move < 81) select(at + move);
    } else if (/^[1-9]$/.test(e.key)) write(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') write(0);
    else if (e.key.toLowerCase() === 'n') toggleNotes();
    else if (e.key.toLowerCase() === 'z') back();
    else if (e.key === 'Escape') leave();
  });
  // The clock runs while the page is in view and the puzzle is unsolved.
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    if (!done && !document.hidden) seconds += (now - last) / 1000;
    last = now;
    showTime();
    if (!done) save();
  }, 1000);
  if (done) showWon();
  draw();
  buttons[at].focus({ preventScroll: true });
}
