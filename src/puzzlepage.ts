// What the daily puzzles after sudoku share (ladder.ts, nonogram.ts, bridges.ts): the day played (today, or a past one
// from ?date=YYYY-MM-DD, never a day to come), the page's bar, title and end line in the `.puzzle` look of index.html,
// the clock (it runs while the page is seen, the puzzle unsolved and how to play closed), the ? and how to play
// (howto.ts), the save in localStorage, the day's summary in
// the page's log (progress.ts), and Esc back to today.
import { helping, howTo } from './howto.ts';
import { dayKey, dayName, kept, readLog, record } from './progress.ts';

/** The calendar button for a game's bar and the link under a win: that game's archive (landing.ts). */
export const archive = (id: string) => ({
  button: `<a class="help" href="?archive&game=${id}" aria-label="Archive: past days"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg></a>`,
  more: `<a class="more" href="?archive&game=${id}" hidden>Play the archive</a>`,
});

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export interface Page<T> {
  root: HTMLElement;
  date: Date;
  day: string;
  seconds: number;
  done: boolean;
  /** This day's save, if any. */
  saved: (T & { seconds: number }) | null;
  /** Keeps the game (and the time); a started game goes in the log. */
  save(data: T, started: boolean): void;
  /** Stops the clock and says so. */
  win(line?: string): void;
}

export function puzzlePage<T>(o: { id: string; title: string; params: URLSearchParams; style: string; body: string; meta?: string; keys: string }): Page<T> {
  const today = new Date(), m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(o.params.get('date') ?? '');
  const picked = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : today;
  const date = picked > today || Number.isNaN(picked.getTime()) ? today : picked, day = dayKey(date), store = `puzzlecafe.${o.id}.${day}`;
  document.head.insertAdjacentHTML('beforeend', `<style>${o.style}</style>`);
  const root = document.createElement('main');
  root.id = o.id;
  root.className = 'puzzle';
  root.innerHTML = `<div class="sheet">
    <div class="bar"><a class="back" href="${location.pathname}">← Today</a><span class="clock" aria-label="Time"></span>${archive(o.id).button}</div>
    <div class="title"><h1>${o.title}</h1><span class="meta"><span>${dayName(date)}</span>${o.meta ?? ''}</span></div>
    ${o.body}
    <p class="won" role="status" hidden></p>
    ${archive(o.id).more}
    <p class="keys">${o.keys}</p>
  </div>`;
  document.body.append(root);
  howTo(o.id, root.querySelector('.bar')!);
  const clockOut = root.querySelector('.clock') as HTMLElement, wonOut = root.querySelector('.won') as HTMLElement;
  let saved: Page<T>['saved'] = null, last: { data: T; started: boolean } | null = null;
  try {
    saved = JSON.parse(kept(store) ?? 'null');
  } catch {
    // a bad save: start afresh
  }
  const page: Page<T> = {
    root, date, day, saved, seconds: saved?.seconds ?? 0, done: false,
    save(data, started) {
      last = { data, started };
      kept(store, JSON.stringify({ ...data, seconds: Math.floor(page.seconds) }));
      if (!started || (!page.done && readLog()[day]?.[o.id]?.done)) return; // a solved day stays solved
      record(o.id, day, { s: Math.floor(page.seconds), ...(page.done ? { done: true as const } : {}) });
    },
    win(line = '') {
      page.done = true;
      wonOut.hidden = false;
      (root.querySelector('.more') as HTMLElement).hidden = false;
      wonOut.textContent = [`Solved in ${clock(page.seconds)}.`, line, day === dayKey(new Date()) ? 'A new one tomorrow.' : ''].filter(Boolean).join(' ');
      clockOut.textContent = clock(page.seconds);
    },
  };
  let tick = performance.now();
  clockOut.textContent = clock(page.seconds);
  setInterval(() => {
    const now = performance.now();
    if (!page.done && !document.hidden && !helping()) page.seconds += (now - tick) / 1000;
    tick = now;
    clockOut.textContent = clock(page.seconds);
    if (!page.done && last) page.save(last.data, last.started);
  }, 1000);
  addEventListener('keydown', (e) => e.key === 'Escape' && (location.href = location.pathname));
  return page;
}
