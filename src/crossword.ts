// Crossword: today's 5×5 grid (crosswordgrid.ts). Tap a square and type; a second tap (or Space) turns between across
// and down. Phones type through a hidden input, so their own keyboard comes up. Check marks wrong squares, Reveal fills
// the current one. Progress kept per day (puzzlepage.ts).
import { SIZE, daily, entries } from './crosswordgrid.ts';
import { puzzlePage } from './puzzlepage.ts';

const STYLE = `
#crossword .cw { position: relative; display: grid; gap: 12px; }
#crossword .clue { display: grid; grid-template-columns: 44px 1fr 44px; align-items: center; min-height: 64px; border-radius: 16px; background: #fce4ec; }
#crossword .clue p { margin: 0; padding: 8px 4px; font-size: 16px; line-height: 1.35; text-align: center; }
#crossword .clue b { margin-right: 6px; }
#crossword .clue button { height: 100%; min-height: 44px; border: 0; background: none; font: 600 22px/1 var(--sans); color: var(--c-ink); cursor: pointer; }
#crossword .board { display: grid; grid-template-columns: repeat(${SIZE}, 1fr); gap: 2px; padding: 2px; border-radius: 14px; background: var(--c-ink); touch-action: manipulation; user-select: none; -webkit-user-select: none; }
#crossword .sq { position: relative; display: grid; place-items: center; aspect-ratio: 1; background: #fff; font: 600 clamp(26px, 9vw, 40px)/1 var(--sans); text-transform: uppercase; cursor: pointer; }
#crossword .sq:first-child { border-top-left-radius: 12px; } #crossword .sq:nth-child(${SIZE}) { border-top-right-radius: 12px; }
#crossword .sq:nth-child(${SIZE * SIZE - SIZE + 1}) { border-bottom-left-radius: 12px; } #crossword .sq:last-child { border-bottom-right-radius: 12px; }
#crossword .sq.black { background: var(--c-ink); cursor: default; }
#crossword .sq small { position: absolute; top: 4px; left: 5px; font: 600 11px/1 var(--sans); color: var(--c-soft); }
#crossword .sq.word { background: #fce4ec; }
#crossword .sq.at { background: #f5b3c8; }
#crossword .sq.wrong { color: #c8452f; }
#crossword .sq.wrong::after { content: ''; position: absolute; inset: auto 20% 14%; height: 2px; background: #c8452f; }
#crossword .sq.shown { color: var(--c-focus); }
#crossword .board.solved .sq:not(.black) { background: #e4f2e6; color: var(--c-ink); }
#crossword .type { position: absolute; top: 0; left: 0; width: 1px; height: 1px; opacity: 0; border: 0; padding: 0; font-size: 16px; }
#crossword .lists { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
#crossword .lists h2 { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: var(--c-soft); text-transform: uppercase; letter-spacing: 0.06em; }
#crossword .lists ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 2px; }
#crossword .lists li { display: flex; gap: 8px; padding: 6px 8px; border-radius: 10px; font-size: 15px; line-height: 1.35; cursor: pointer; }
#crossword .lists li b { min-width: 1.2em; }
#crossword .lists li.on { background: #fce4ec; }
#crossword .lists li.done { color: var(--c-quiet); }
#crossword .msg { min-height: 1.5em; margin: 0; text-align: center; color: var(--c-soft); font-size: 15px; }
@media (max-width: 420px) { #crossword .lists { grid-template-columns: 1fr; } }
`;

type Save = { letters: string; revealed: number[] };

export function start(params: URLSearchParams) {
  const p = puzzlePage<Save>({
    id: 'crossword', title: 'Crossword', params, style: STYLE,
    body: `<div class="cw">
        <div class="clue"><button type="button" class="prev" aria-label="Previous clue">‹</button><p aria-live="polite"></p><button type="button" class="next" aria-label="Next clue">›</button></div>
        <div class="board" role="grid" aria-label="Crossword grid"></div>
        <input class="type" aria-label="Letter" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="next" />
        <p class="msg" role="status"></p>
        <div class="lists"><section><h2>Across</h2><ol class="across"></ol></section><section><h2>Down</h2><ol class="down"></ol></section></div>
      </div>
      <div class="tools"><button type="button" id="cw-check">Check</button><button type="button" id="cw-reveal">Reveal square</button><button type="button" id="cw-clear">Clear</button></div>`,
    keys: 'Type to fill · Arrows move · Space or a second tap turns the direction · Tab next clue · Esc back to today',
  });
  const puzzle = daily(p.date), { list, numbers } = entries(puzzle);
  const answer = puzzle.rows.join(''), white = (i: number) => answer[i] !== '#';
  p.root.querySelector('.meta')!.insertAdjacentHTML('beforeend', `<span>${SIZE}×${SIZE}</span>`);
  const $ = <E extends Element>(s: string) => p.root.querySelector(s) as E;
  const board = $<HTMLElement>('.board'), input = $<HTMLInputElement>('.type'), clueOut = $<HTMLElement>('.clue p'), msg = $<HTMLElement>('.msg');

  const saved = p.saved?.letters?.length === SIZE * SIZE ? p.saved : null;
  const letters = [...(saved?.letters ?? '.'.repeat(SIZE * SIZE))].map((c, i) => (white(i) && c !== '.' ? c : ''));
  let revealed = saved?.revealed ?? [], wrong = new Set<number>();
  let at = [...answer].findIndex((c) => c !== '#'), across = true;

  board.innerHTML = [...answer].map((c, i) => c === '#' ? '<div class="sq black" aria-hidden="true"></div>'
    : `<div class="sq" role="gridcell" data-i="${i}">${numbers[i] ? `<small>${numbers[i]}</small>` : ''}<span></span></div>`).join('');
  const squares = [...board.children] as HTMLElement[];
  for (const [cls, dir] of [['.across', true], ['.down', false]] as const) {
    $<HTMLElement>(cls).innerHTML = list.map((e, k) => e.across === dir ? `<li data-k="${k}"><b>${e.n}</b><span>${e.clue}</span></li>` : '').join('');
  }
  const items = [...p.root.querySelectorAll<HTMLElement>('.lists li')];

  const entryOf = (i: number, dir: boolean) => list.findIndex((e) => e.across === dir && e.cells.includes(i));
  const current = () => entryOf(at, across);
  const full = () => letters.every((c, i) => !white(i) || c);
  const say = (t: string) => (msg.textContent = t);

  function draw() {
    const k = current(), e = list[k];
    squares.forEach((s, i) => {
      if (!white(i)) return;
      s.querySelector('span')!.textContent = letters[i];
      s.classList.toggle('at', i === at && !p.done);
      s.classList.toggle('word', e.cells.includes(i) && !p.done);
      s.classList.toggle('wrong', wrong.has(i));
      s.classList.toggle('shown', revealed.includes(i));
      s.setAttribute('aria-label', `${letters[i] || 'blank'}${numbers[i] ? `, ${numbers[i]}` : ''}`);
    });
    clueOut.innerHTML = `<b>${e.n}${e.across ? 'A' : 'D'}</b>${e.clue}`;
    items.forEach((li) => {
      const j = Number(li.dataset.k);
      li.classList.toggle('on', j === k);
      li.classList.toggle('done', list[j].cells.every((i) => letters[i]));
    });
    board.classList.toggle('solved', p.done);
  }
  function saveAndCheck() {
    if (!p.done && full()) {
      if (letters.join('') === answer.replace(/#/g, '')) {
        p.win(revealed.length ? `${revealed.length} square${revealed.length > 1 ? 's' : ''} revealed.` : '');
        say('');
        input.blur();
        p.root.querySelector('.won')!.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // below the clues on a phone
      } else say('Not quite. Check marks the wrong squares.');
    }
    p.save({ letters: letters.map((c, i) => (white(i) ? c || '.' : '#')).join(''), revealed }, letters.some(Boolean));
    draw();
  }
  function go(i: number, dir = across) {
    at = i;
    across = entryOf(i, dir) >= 0 ? dir : !dir;
    draw();
  }
  /** To entry k (wrapping), at its first empty square. */
  function toEntry(k: number) {
    const e = list[(k + list.length) % list.length];
    go(e.cells.find((i) => !letters[i]) ?? e.cells[0], e.across);
  }
  function put(ch: string) {
    if (p.done) return;
    letters[at] = ch;
    wrong.delete(at);
    const k = current(), e = list[k], pos = e.cells.indexOf(at);
    const next = e.cells.slice(pos + 1).find((i) => !letters[i]) ?? e.cells.find((i) => !letters[i]);
    if (next !== undefined) at = next;
    else if (!full()) { // this word is done: on to the next one with a gap
      for (let s = 1; s < list.length; s++) {
        if (list[(k + s) % list.length].cells.some((i) => !letters[i])) {
          toEntry(k + s);
          break;
        }
      }
    }
    say('');
    saveAndCheck();
  }
  function erase() {
    if (p.done) return;
    if (!letters[at]) {
      const e = list[current()], pos = e.cells.indexOf(at);
      if (pos > 0) at = e.cells[pos - 1];
    }
    letters[at] = '';
    wrong.delete(at);
    say('');
    saveAndCheck();
  }
  function step(dr: number, dc: number) {
    let r = Math.floor(at / SIZE), c = at % SIZE;
    for (let n = 0; n < SIZE; n++) {
      r += dr;
      c += dc;
      if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return;
      if (white(r * SIZE + c)) return go(r * SIZE + c, dc !== 0);
    }
  }
  const focus = () => input.focus({ preventScroll: true });

  // Typing: the input keeps one space, so a phone's backspace has something to delete.
  const reset = () => {
    input.value = ' ';
    input.setSelectionRange(1, 1);
  };
  input.addEventListener('input', (e) => {
    if ((e as InputEvent).inputType?.startsWith('delete')) erase();
    else for (const ch of input.value.toLowerCase().replace(/[^a-z]/g, '')) put(ch);
    reset();
  });
  input.addEventListener('keydown', (e) => {
    const moves: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    if (e.key in moves) {
      const [dr, dc] = moves[e.key];
      if ((dc !== 0) !== across) go(at, dc !== 0); // first turn to that direction
      else step(dr, dc);
    } else if (e.key === 'Backspace') erase();
    else if (e.key === ' ' || e.key === 'Enter') go(at, !across);
    else if (e.key === 'Tab') toEntry(current() + (e.shiftKey ? -1 : 1));
    else return;
    e.preventDefault();
  });
  board.addEventListener('click', (e) => {
    const s = (e.target as Element).closest<HTMLElement>('[data-i]');
    if (!s) return;
    const i = Number(s.dataset.i);
    go(i, i === at ? !across : across);
    focus();
  });
  p.root.querySelector('.lists')!.addEventListener('click', (e) => {
    const li = (e.target as Element).closest<HTMLElement>('li');
    if (!li) return;
    toEntry(Number(li.dataset.k));
    focus();
  });
  $<HTMLButtonElement>('.prev').addEventListener('click', () => { toEntry(current() - 1); focus(); });
  $<HTMLButtonElement>('.next').addEventListener('click', () => { toEntry(current() + 1); focus(); });
  $<HTMLButtonElement>('#cw-check').addEventListener('click', () => {
    if (p.done) return;
    wrong = new Set(letters.flatMap((c, i) => (c && c !== answer[i] ? [i] : [])));
    say(wrong.size ? `${wrong.size} square${wrong.size > 1 ? 's' : ''} wrong.` : letters.some(Boolean) ? 'All good so far.' : '');
    draw();
  });
  $<HTMLButtonElement>('#cw-reveal').addEventListener('click', () => {
    if (p.done || letters[at] === answer[at]) return;
    if (!revealed.includes(at)) revealed = [...revealed, at];
    put(answer[at]);
  });
  $<HTMLButtonElement>('#cw-clear').addEventListener('click', () => {
    if (p.done) return;
    letters.forEach((_, i) => { if (!revealed.includes(i)) letters[i] = ''; });
    wrong.clear();
    say('');
    toEntry(0);
    saveAndCheck();
  });

  reset();
  toEntry(0);
  if (full()) saveAndCheck(); // solved before: say so again
  if (matchMedia('(any-pointer: fine)').matches && !p.done) focus();
}
