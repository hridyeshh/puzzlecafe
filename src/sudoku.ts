// Sudoku and Killer Sudoku: a 9 × 9 board in the front page's café look (the page around it is `.puzzle` in index.html).
// ?killer plays the killer one: cages with sums, few or no givens. Today's puzzle, the same for everyone on a date and
// level; a past day's (?sudoku&date=YYYY-MM-DD); or a random one (?sudoku=random). Pencil notes, mistakes shown or not, undo; progress kept per puzzle in localStorage, and each
// daily's summary in the page's log (progress.ts).
import { helping, howTo } from './howto.ts';
import { dayKey, dayName, readLog, record } from './progress.ts';
import { archive } from './puzzlepage.ts';
import { type Cage, type Level, LEVELS, dailySeed, generate, killer, peers } from './sudokugrid.ts';

const STYLE = `
#sudoku .board { display: grid; grid-template-columns: repeat(9, 1fr); gap: 1px; aspect-ratio: 1; width: 100%; box-sizing: border-box; overflow: hidden; border: 2px solid var(--c-ink); border-radius: 14px; background: #d6d2c7; box-shadow: 0 24px 50px rgb(30 30 27 / 0.1); }
#sudoku .board button { all: unset; position: relative; display: grid; place-items: center; box-sizing: border-box; background: #fff; color: var(--c-focus); font: 500 clamp(22px, 6vw, 32px)/1 var(--sans); cursor: pointer; }
#sudoku .board button:nth-child(9n+3), #sudoku .board button:nth-child(9n+6) { box-shadow: 2px 0 0 var(--c-ink); z-index: 1; }
#sudoku .board button:nth-child(n+19):nth-child(-n+27), #sudoku .board button:nth-child(n+46):nth-child(-n+54) { border-bottom: 2px solid var(--c-ink); }
#sudoku .board .given { color: var(--c-ink); font-weight: 600; }
#sudoku .board .see { background: #f4f3ef; }
#sudoku .board .same { background: #fbebc0; }
#sudoku .board .on { background: #dce6fb; }
#sudoku .board .bad { color: #c8452f; }
#sudoku .board button:focus-visible { outline: 3px solid var(--c-focus); outline-offset: -3px; }
#sudoku .notes { position: absolute; inset: 2px; display: grid; grid-template-columns: repeat(3, 1fr); color: var(--c-soft); font-size: clamp(9px, 2.2vw, 12px); font-weight: 500; }
#sudoku .notes i { display: grid; place-items: center; font-style: normal; }
#sudoku .pad { display: grid; grid-template-columns: repeat(9, 1fr); gap: 6px; }
#sudoku .pad button { min-height: 52px; padding: 0; border: 0; border-radius: 14px; background: #fff; box-shadow: inset 0 0 0 1px var(--c-line); color: var(--c-ink); font: 500 26px var(--sans); cursor: pointer; }
#sudoku .pad button:disabled { opacity: 0.3; cursor: default; }
@media (hover: hover) { #sudoku .pad button:hover:not(:disabled) { box-shadow: inset 0 0 0 1px var(--c-soft); } }
#sudoku .cages button::before { content: ''; position: absolute; inset: var(--t, -1px) var(--r, -1px) var(--b, -1px) var(--l, -1px); border: 1px dashed transparent; pointer-events: none; }
#sudoku .cages .ct { --t: 3px; } #sudoku .cages .ct::before { border-top-color: var(--c-soft); }
#sudoku .cages .cr { --r: 3px; } #sudoku .cages .cr::before { border-right-color: var(--c-soft); }
#sudoku .cages .cb { --b: 3px; } #sudoku .cages .cb::before { border-bottom-color: var(--c-soft); }
#sudoku .cages .cl { --l: 3px; } #sudoku .cages .cl::before { border-left-color: var(--c-soft); }
#sudoku .sum { position: absolute; top: 1px; left: 1px; z-index: 1; padding: 0 2px; background: inherit; color: var(--c-ink); font: 600 clamp(9px, 2.4vw, 12px)/1.15 var(--sans); }
#sudoku .head .notes { top: 13px; }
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

export function start(params: URLSearchParams) {
  const id = params.has('killer') ? 'killer' : 'sudoku';
  const daily = params.get(id) !== 'random';
  const asked = params.get('level') ?? kept(`puzzlecafe.${id}.level`) ?? 'medium';
  const level: Level = (LEVEL_NAMES as string[]).includes(asked) ? (asked as Level) : 'medium';
  if (params.has('level')) kept(`puzzlecafe.${id}.level`, level);
  // The day: today, or a past one from the week (never a day to come).
  const today = new Date(), m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.get('date') ?? '');
  const picked = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : today;
  const date = picked > today || Number.isNaN(picked.getTime()) ? today : picked, day = dayKey(date);
  const seed = daily ? dailySeed(date, level) + (id === 'killer' ? 5 : 0) : Math.floor(Math.random() * 2 ** 31);
  const { puzzle, solution, cages } = id === 'killer' ? killer(seed, level) : { ...generate(seed, level), cages: [] as Cage[] };
  const store = `puzzlecafe.${id}.${seed}`;
  // Killer: each cell's cage, the cage's dashed edges around it, and the sum in the cage's first cell.
  const cageOf: Cage[] = [];
  for (const c of cages) for (const i of c.cells) cageOf[i] = c;
  const edge = (i: number, j: number, inside: boolean, name: string) => (!inside || cageOf[j] !== cageOf[i] ? name : '');
  const edges = cages.length ? Array.from({ length: 81 }, (_, i) => [edge(i, i - 9, i >= 9, 'ct'), edge(i, i + 1, i % 9 < 8, 'cr'), edge(i, i + 9, i < 72, 'cb'), edge(i, i - 1, i % 9 > 0, 'cl'), cageOf[i].cells[0] === i ? 'head' : ''].join(' ')) : [];
  // Progress: the numbers written in, the notes (a bitmask per cell), the time spent.
  let cells = puzzle.slice(), notes = Array.from({ length: 81 }, () => 0), seconds = 0;
  try {
    const saved = JSON.parse(kept(store) ?? 'null') as { cells: number[]; notes: number[]; seconds: number } | null;
    if (saved?.cells?.length === 81 && saved.cells.every((n, i) => !puzzle[i] || n === puzzle[i])) ({ cells, notes, seconds } = saved);
  } catch {
    // a bad save: start afresh
  }
  const undo: { i: number; cell: number; note: number }[] = [];
  let at = Math.max(0, cells.findIndex((n) => !n)), noting = false, showMistakes = kept('puzzlecafe.sudoku.mistakes') !== 'hide';
  const solved = () => cells.every((n, i) => n === solution[i]);
  let done = solved();

  document.head.insertAdjacentHTML('beforeend', `<style>${STYLE}</style>`);
  const root = document.createElement('main');
  root.id = 'sudoku';
  root.className = 'puzzle';
  root.innerHTML = `<div class="sheet">
    <div class="bar"><a class="back" href="${location.pathname}">← Today</a><span class="clock" id="su-clock" aria-label="Time"></span>${daily ? archive(id).button : ''}</div>
    <div class="title">
      <h1>${id === 'killer' ? 'Killer Sudoku' : 'Sudoku'}</h1>
      <span class="meta"><span>${daily ? dayName(date) : 'A random one'}</span><select id="su-level" aria-label="Level">${LEVEL_NAMES.map((l) => `<option value="${l}"${l === level ? ' selected' : ''}>${l[0].toUpperCase()}${l.slice(1)}</option>`).join('')}</select></span>
    </div>
    <div class="board${cages.length ? ' cages' : ''}" role="grid" aria-label="Sudoku board"></div>
    <div class="pad" aria-label="Numbers">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-n="${n}">${n}</button>`).join('')}</div>
    <div class="tools">
      <button type="button" id="su-notes" aria-pressed="false">Notes</button>
      <button type="button" id="su-erase">Erase</button>
      <button type="button" id="su-undo">Undo</button>
      <button type="button" id="su-mistakes" aria-pressed="${showMistakes}">Show mistakes</button>
      ${daily ? '' : '<button type="button" id="su-new">New puzzle</button>'}
    </div>
    <p class="won" id="su-won" role="status" hidden></p>
    ${daily ? archive(id).more : ''}
    <p class="keys">1–9 fill · N notes · arrows move · Backspace clear · Z undo · Esc back to today</p>
  </div>`;
  document.body.append(root);
  howTo(id, root.querySelector('.bar')!);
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
  const clockOut = root.querySelector('#su-clock') as HTMLElement;
  const won = root.querySelector('#su-won') as HTMLElement;
  const notesButton = root.querySelector('#su-notes') as HTMLButtonElement;
  const mistakesButton = root.querySelector('#su-mistakes') as HTMLButtonElement;
  const levelPick = root.querySelector('#su-level') as HTMLSelectElement;
  const showTime = () => (clockOut.textContent = clock(seconds));
  const showWon = () => {
    won.hidden = false;
    root.querySelector<HTMLElement>('.more')?.removeAttribute('hidden');
    won.textContent = `Solved in ${clock(seconds)}. ${!daily ? 'Another?' : day === dayKey(new Date()) ? 'A new one tomorrow.' : ''}`;
  };

  function save() {
    kept(store, JSON.stringify({ cells, notes, seconds: Math.floor(seconds) }));
    // The page's log: a daily counts once something is written in; a solved day stays solved whatever level comes next.
    if (!daily || !(done || cells.some((n, i) => n !== puzzle[i]) || notes.some(Boolean))) return;
    if (!done && readLog()[day]?.[id]?.done) return;
    record(id, day, { s: Math.floor(seconds), level, ...(done ? { done: true as const } : {}) });
  }
  function draw() {
    const pick = cells[at];
    const seen = new Set([...peers(at), ...(cageOf[at]?.cells ?? [])]);
    buttons.forEach((b, i) => {
      const n = cells[i];
      const wrong = showMistakes && n && !puzzle[i] && n !== solution[i];
      b.className = [puzzle[i] ? 'given' : '', i === at ? 'on' : seen.has(i) ? 'see' : '', pick && n === pick && i !== at ? 'same' : '', wrong ? 'bad' : '', edges[i] ?? ''].filter(Boolean).join(' ');
      b.innerHTML = (cageOf[i]?.cells[0] === i ? `<b class="sum">${cageOf[i].sum}</b>` : '') + (n ? String(n) : notes[i] ? `<span class="notes">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => `<i>${notes[i] & (1 << k) ? k : ''}</i>`).join('')}</span>` : '');
      b.setAttribute('aria-label', `Row ${Math.floor(i / 9) + 1}, column ${(i % 9) + 1}: ${n || 'empty'}${puzzle[i] ? ', given' : ''}${cageOf[i] ? `, in a cage of ${cageOf[i].cells.length} adding to ${cageOf[i].sum}` : ''}`);
      b.tabIndex = i === at ? 0 : -1;
    });
    for (const p of pad) p.disabled = cells.filter((n) => n === Number(p.dataset.n)).length >= 9; // all nine placed
    notesButton.setAttribute('aria-pressed', String(noting));
    mistakesButton.setAttribute('aria-pressed', String(showMistakes));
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
  const leave = () => (location.href = location.pathname); // the front page again
  pad.forEach((p) => p.addEventListener('click', () => write(Number(p.dataset.n))));
  notesButton.addEventListener('click', toggleNotes);
  mistakesButton.addEventListener('click', () => {
    showMistakes = !showMistakes;
    kept('puzzlecafe.sudoku.mistakes', showMistakes ? 'show' : 'hide');
    draw();
  });
  levelPick.addEventListener('change', () => {
    kept('puzzlecafe.sudoku.level', levelPick.value);
    location.search = `?${id}${daily ? '' : '=random'}${params.get('date') ? `&date=${day}` : ''}&level=${levelPick.value}`;
  });
  root.querySelector('#su-erase')!.addEventListener('click', () => write(0));
  root.querySelector('#su-undo')!.addEventListener('click', back);
  root.querySelector('#su-new')?.addEventListener('click', () => location.reload());
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLSelectElement) return; // the level list takes its own keys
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
  // The clock runs while the page is in view, the puzzle unsolved and how to play closed.
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    if (!done && !document.hidden && !helping()) seconds += (now - last) / 1000;
    last = now;
    showTime();
    if (!done) save();
  }, 1000);
  if (done) showWon();
  draw();
  buttons[at].focus({ preventScroll: true });
}
