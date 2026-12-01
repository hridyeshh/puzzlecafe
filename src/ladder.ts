// Word Ladder: from today's first word to its last, one letter at a time, every step a word (ladderwords.ts). Par is
// the fewest steps; a hint climbs one rung of a shortest way. Progress kept per day (puzzlepage.ts).
import { WORDS, daily, hint, oneApart } from './ladderwords.ts';
import { puzzlePage } from './puzzlepage.ts';

const STYLE = `
#ladder .ladder { display: grid; gap: 8px; justify-items: center; padding: 6px 0; cursor: text;
  background: linear-gradient(var(--c-line), var(--c-line)) calc(50% - 152px) 0 / 3px 100% no-repeat, linear-gradient(var(--c-line), var(--c-line)) calc(50% + 152px) 0 / 3px 100% no-repeat; }
#ladder .climbed { display: contents; }
#ladder .rung { position: relative; display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; width: min(280px, 100%); margin: 0; }
#ladder .rung i { display: grid; place-items: center; aspect-ratio: 1; border-radius: 14px; background: #fff; box-shadow: inset 0 0 0 1px var(--c-line); font: 600 clamp(24px, 7vw, 30px)/1 var(--sans); font-style: normal; text-transform: uppercase; }
#ladder .rung .new { background: #e8defa; box-shadow: none; }
#ladder :is(.start, .end) i { background: var(--c-ink); color: #fff; box-shadow: none; }
#ladder .end .new { background: #6b4fc4; }
#ladder .hinted i { background: none; box-shadow: none; outline: 1px dashed var(--c-soft); outline-offset: -1px; color: var(--c-soft); }
#ladder .typing i { box-shadow: inset 0 0 0 2px var(--c-line); }
#ladder .typing:focus-within .at { box-shadow: inset 0 0 0 2px var(--c-focus); }
#ladder .typing input { position: absolute; inset: 0; width: 100%; opacity: 0; border: 0; font-size: 16px; }
#ladder .msg { min-height: 1.5em; margin: 0; text-align: center; color: var(--c-soft); font-size: 15px; }
#ladder .msg.bad { color: #c8452f; }
`;

export function start(params: URLSearchParams) {
  const p = puzzlePage<{ words: string[]; hinted: number[] }>({
    id: 'ladder', title: 'Word Ladder', params, style: STYLE,
    body: `<div class="ladder"><div class="climbed"></div>
      <form class="rung typing" aria-label="Next word"><i></i><i></i><i></i><i></i>
        <input aria-label="Next word" maxlength="4" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" /></form>
      <div class="rung end"></div></div>
      <p class="msg" role="status"></p>
      <div class="tools"><button type="button" id="la-undo">Undo</button><button type="button" id="la-hint">Hint</button></div>`,
    keys: 'Type a word, Enter to climb · Backspace on an empty rung goes back a step · Esc back to today',
  });
  const { start: first, end, steps, way } = daily(p.date);
  p.root.querySelector('.meta')!.insertAdjacentHTML('beforeend', `<span>Par ${steps}</span>`);
  let words = p.saved?.words ?? [], hinted = p.saved?.hinted ?? [];
  if (!words.every((w, i) => WORDS.has(w) && oneApart(i ? words[i - 1] : first, w))) [words, hinted] = [[], []]; // not today's
  const $ = <E extends Element>(s: string) => p.root.querySelector(s) as E;
  const climbed = $<HTMLElement>('.climbed'), form = $<HTMLFormElement>('.typing'), input = $<HTMLInputElement>('.typing input');
  const endRung = $<HTMLElement>('.end'), msg = $<HTMLElement>('.msg'), tools = $<HTMLElement>('.tools'), typed = [...form.querySelectorAll('i')];
  const last = () => words.at(-1) ?? first;
  const tiles = (w: string, prev?: string) => [...w].map((c, i) => `<i class="${prev && prev[i] !== c ? 'new' : ''}">${c}</i>`).join('');
  const say = (text: string, bad = false) => {
    msg.textContent = text;
    msg.classList.toggle('bad', bad);
  };

  function draw() {
    const solved = last() === end, shown = solved ? words.slice(0, -1) : words;
    climbed.innerHTML = `<div class="rung start" role="img" aria-label="First word, ${first}">${tiles(first)}</div>`
      + shown.map((w, k) => `<div class="rung${hinted.includes(k) ? ' hinted' : ''}" role="img" aria-label="Step ${k + 1}, ${w}">${tiles(w, k ? words[k - 1] : first)}</div>`).join('');
    endRung.innerHTML = tiles(end, solved ? words.at(-2) ?? first : undefined);
    endRung.setAttribute('aria-label', `Last word, ${end}`);
    form.hidden = tools.hidden = solved;
    showTyped();
  }
  function showTyped() {
    const v = input.value;
    typed.forEach((t, i) => {
      t.textContent = v[i] ?? '';
      t.classList.toggle('at', i === Math.min(v.length, 3));
    });
  }
  function after() {
    if (last() === end) {
      p.win(`${words.length} steps, par ${steps}${hinted.length ? `, ${hinted.length} hint${hinted.length > 1 ? 's' : ''}` : ''}.`);
      say(words.length > steps || hinted.length ? `One shortest way: ${way.join(' → ')}` : 'On par.');
    }
    p.save({ words, hinted }, words.length > 0);
    draw();
  }
  function climb(raw: string) {
    const w = raw.toLowerCase();
    const why = w.length !== 4 ? 'Four letters.' : !oneApart(last(), w) ? `Change one letter of ${last().toUpperCase()}.`
      : !WORDS.has(w) ? `${w.toUpperCase()} isn't in our word list.` : w === first || words.includes(w) ? 'That word is already on the ladder.' : '';
    if (why) {
      input.select(); // typing again replaces it
      return say(why, true);
    }
    words.push(w);
    input.value = '';
    say('');
    after();
  }
  function back() {
    if (p.done || !words.length) return;
    words.pop();
    hinted = hinted.filter((k) => k < words.length);
    say('');
    after();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    climb(input.value);
  });
  input.addEventListener('input', () => {
    input.value = input.value.toLowerCase().replace(/[^a-z]/g, '').slice(0, 4);
    say('');
    showTyped();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && !input.value) back();
  });
  $<HTMLElement>('.ladder').addEventListener('click', () => input.focus());
  $<HTMLButtonElement>('#la-undo').addEventListener('click', back);
  $<HTMLButtonElement>('#la-hint').addEventListener('click', () => {
    const h = !p.done && hint(last(), end);
    if (!h) return;
    hinted.push(words.length);
    words.push(h);
    input.value = '';
    say('');
    after();
  });
  if (last() === end) after(); // solved before: say so again
  draw();
  if (matchMedia('(any-pointer: fine)').matches) input.focus();
}
