// Topic of the day (Phase 7.2), option A on the Phase 7 canvas (https://claude.ai/artifact/DB4sKAdP5Uaj2crYCKo7dm): the
// front page's strip, the reading column, a page for an old link. "Make notes" sends the topic to stickynotes (7.3),
// asking to connect once in a sheet. The text comes from the backend (Gemini, checked against Wikipedia): all of it is
// escaped, and only https links are kept.
import { type Topic, account, connectURL, makeNotes, topic } from './account.ts';
import { dayKey, dayName, dayOf, kept } from './progress.ts';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const safe = (url: string) => (url.startsWith('https://') ? esc(url) : '#');
const out = (url: string, text: string) => `<a href="${safe(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;

const DOT: Record<string, string> = {
  history: '#c2410c', space: '#3f7fdb', science: '#7c5cd6', nature: '#4e9a5a', technology: '#2a9d8f', art: '#d16ba5',
  film: '#8a5a44', music: '#c2185b', museums: '#6b7280', sports: '#e2762e', finance: '#b8860b', games: '#4f46e5', food: '#65a30d',
};
const dot = (genre: string) => DOT[genre] ?? '#3f7fdb';
const VISITOR = 'puzzlecafe.topic'; // a visitor's topic for the day, "YYYY-MM-DD genre", so a reload shows the same one
export const PENDING = 'puzzlecafe.notes'; // "YYYY-MM-DD genre" while the reader is away connecting stickynotes

/** Today's topic for this reader: a signed-in reader's genres in turn (the backend's pick); a visitor's random one,
 * kept for the day. A number when there is none (account.ts `topic`). */
export async function today(): Promise<Topic | number> {
  const day = dayKey(new Date()), [d, g] = (kept(VISITOR) ?? '').split(' ');
  const t = await topic(day, !account() && d === day ? g : '');
  if (typeof t !== 'number' && !account()) kept(VISITOR, `${day} ${t.genre}`);
  return t;
}

const link = (t: Topic) => `?topic=${encodeURIComponent(t.genre)}&day=${t.day}`;

/** The front page's strip (TopicHome on the canvas). */
export function strip(t: Topic): string {
  return `<a class="strip" href="${link(t)}">${t.image ? `<img src="${safe(t.image.url)}" alt="" width="168" height="112" loading="lazy" />` : ''}
    <span class="words"><span class="meta"><b style="--dot: ${dot(t.genre)}"><i></i>Topic of the day · ${esc(t.genreName)}</b><span>${t.minutes} min read</span></span>
    <strong>${esc(t.title)}</strong><span class="lead">${esc(t.lead)}</span></span><span class="pill">Read</span></a>`;
}

/** The nav's Settings button (signed in): a gear in the line icons' style. */
export const GEAR = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1e1e1b" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>';
const nav = () => `<nav class="top" aria-label="Main"><span class="pillnav"><a class="mark" href="/">puzzlecafe</a>${account()
  ? `<button type="button" id="nav-me" class="me" aria-label="Settings">${GEAR}</button>` : ''}</span></nav>`;
const FOOT = `<footer><p class="credits">puzzlecafe · a <a href="https://thefaber.in" target="_blank" rel="noopener">thefaber</a> production ·
  <a href="/privacy.html">What we keep</a></p><div class="grass" aria-hidden="true"><img class="scene px" src="/art/scene.svg" alt="" /></div></footer>`;
const SUDOKU = '<svg viewBox="-5 -5 34 34" fill="none" stroke="#1e1e1b" stroke-width="1.6" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/></svg>';
const WEEK = '<svg viewBox="-5 -5 34 34" fill="none" stroke="#1e1e1b" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
const MOON = `<svg width="56" height="56" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
  <g fill="#e5b636"><rect x="6" y="2" width="4" height="1"/><rect x="4" y="3" width="3" height="1"/><rect x="3" y="4" width="3" height="1"/><rect x="3" y="5" width="2" height="6"/><rect x="3" y="11" width="3" height="1"/><rect x="4" y="12" width="3" height="1"/><rect x="6" y="13" width="5" height="1"/><rect x="10" y="12" width="3" height="1"/><rect x="11" y="11" width="2" height="1"/></g>
  <g fill="#f3d27a"><rect x="5" y="5" width="2" height="6"/><rect x="6" y="4" width="1" height="1"/><rect x="6" y="11" width="2" height="1"/><rect x="7" y="12" width="3" height="1"/></g></svg>`;

export interface Then {
  token?: string; // the morning email's Make notes: save with it once the topic shows
  notes?: boolean; // back from connecting stickynotes: save
  note?: string; // something to say under Make notes
}

/** ?topic[=genre][&day=]: the topic; an old link's page (410); "on its way" (not written yet, or offline). signin asks
 * the reader to sign in (landing.ts's dialog) and calls done once they have. */
export async function showTopic(genre: string, day: string, signin: (note: string, done: () => void) => void, then: Then = {}) {
  const page = document.createElement('main');
  page.className = 'reading';
  page.innerHTML = nav();
  document.body.append(page);
  const t = genre || day ? await topic(day || dayKey(new Date()), genre) : await today();
  if (typeof t === 'number') return showGone(page, t === 410 ? day : '');
  document.title = `${t.title} · puzzlecafe`;
  const img = t.image, paras = (ps: string[]) => ps.map((p) => `<p>${esc(p)}</p>`).join('');
  const report = `mailto:storyteller@puzzlecafe.in?subject=${encodeURIComponent(`A mistake in ${t.day} ${t.genreName}: ${t.title}`)}`;
  page.insertAdjacentHTML('beforeend', `<article class="col">
    <p class="kicker"><span class="chip" style="--dot: ${dot(t.genre)}"><i></i>${esc(t.genreName)}</span><span>Topic of the day · ${dayName(dayOf(t.day))}</span></p>
    <h1>${esc(t.title)}</h1>
    <p class="lead">${esc(t.lead)}</p>
    <p class="meta">${t.minutes} min read</p>
    ${img ? `<figure><img src="${safe(img.url)}" alt="${esc(img.caption)}" width="${img.width}" height="${img.height}" /><figcaption>${esc(img.caption)} ${out(img.page, img.credit)}</figcaption></figure>` : ''}
    <h2>The story</h2>${paras(t.story)}
    <h2>Why it matters</h2>${paras(t.why)}
    <section class="keepit" aria-label="Keep this topic">
      <div><h2>Keep it after today</h2><p>stickynotes turns it into notes in a notebook called Fun fact · Topic of the day.</p></div>
      <div class="acts"><button type="button" id="notes"><img src="/art/stickynotes.png" alt="" width="32" height="32" /><span>Make notes</span></button>
        ${out(t.readMore.url, `Read more at ${t.readMore.site}`).replace('<a ', '<a class="ghost" ')}</div>
      <p class="note" id="notes-note" role="status"></p>
    </section>
    <section class="sources" aria-label="Sources"><h3>Sources</h3><ol>${t.sources.map((s) => `<li>${out(s.url, s.title)}, ${esc(s.site)}</li>`).join('')}</ol>
      <p>${esc(t.licence)} Every claim was checked against these sources before it went up. <a href="${esc(report)}">Report a mistake</a></p></section>
  </article>
  <section class="col table" aria-label="Back to the table"><h2>Back to the table</h2><div class="pair">
    <a class="mini" href="?sudoku" style="--tile: #fde7d6">${SUDOKU}<strong>Today's sudoku</strong><span>New every morning</span></a>
    <a class="mini" href="/#week" style="--tile: #d8eedc">${WEEK}<strong>Your week</strong><span>Every day you played</span></a></div></section>
  ${FOOT}`);

  const button = page.querySelector('#notes') as HTMLButtonElement, note = page.querySelector('#notes-note') as HTMLElement;
  note.textContent = then.note ?? '';
  const save = async (token?: string): Promise<void> => {
    if (!token && !account()) return signin('Sign in, then connect stickynotes once.', () => void save());
    button.disabled = true;
    note.textContent = 'Making notes…';
    const r = await makeNotes(token ? { token } : { day: t.day, genre: t.genre });
    button.disabled = r.status === 200;
    note.textContent = '';
    if (r.status === 200) {
      button.querySelector('span')!.textContent = r.saved ? 'Saved to stickynotes' : 'Already in stickynotes';
      note.innerHTML = `In your notebook ${out('https://www.stickynotes.in', 'Fun fact · Topic of the day')}.`;
    } else if (r.status === 401) {
      signin('Sign in again, then Make notes.', () => void save());
    } else if (r.status === 409 && !token) {
      ask(t);
    } else {
      note.textContent = r.status === 409 ? 'Connect stickynotes first: sign in here and press Make notes.'
        : r.status === 410 ? "This topic's day is over, so it can't be saved now."
        : r.status === 503 ? "stickynotes didn't answer. Try again in a minute." : "That didn't work. Try again in a minute.";
    }
  };
  button.addEventListener('click', () => void save());
  if (then.token || then.notes) void save(then.token);
}

export const NO_CONSENT = "Connecting to stickynotes isn't set up here yet.";

/** stickynotes' consent page in a new tab; call it inside a click, since the tab opens before the await (a popup
 * blocker refuses one opened after it); blocked, this tab goes. The consent page sends the browser back to
 * ?stickynotes_code=… (landing.ts): with pending ("YYYY-MM-DD genre", kept in localStorage, which tabs share) that
 * topic gets its notes, without it Settings opens. false: no consent link (a local backend has no
 * STICKYNOTES_CLIENT_SECRET, and stickynotes only ever sends readers back to the live site). */
export async function consent(pending: string | null): Promise<boolean> {
  const tab = window.open('', '_blank');
  const url = await connectURL();
  if (!url || !url.startsWith('https://')) {
    tab?.close();
    return false;
  }
  kept(PENDING, pending);
  if (tab) {
    tab.opener = null;
    tab.location.href = url;
  } else {
    location.assign(url); // popups blocked
  }
  return true;
}

/** The connect sheet (ConnectA on the canvas): on to stickynotes' consent page, which sends the browser back to
 * ?stickynotes_code=… (landing.ts), where the topic waiting in PENDING gets its notes. */
function ask(t: Topic) {
  const sheet = document.getElementById('connect') as HTMLDialogElement, note = sheet.querySelector('.note') as HTMLElement;
  note.textContent = '';
  sheet.showModal();
  (sheet.querySelector('#connect-go') as HTMLButtonElement).onclick = async (e) => {
    const go = e.currentTarget as HTMLButtonElement;
    go.disabled = true;
    const ok = await consent(`${t.day} ${t.genre}`);
    go.disabled = false;
    if (!ok) {
      note.textContent = NO_CONSENT;
      return;
    }
    sheet.close();
    (document.getElementById('notes-note') as HTMLElement).textContent = 'Finish connecting in the new tab.';
  };
  (sheet.querySelector('#connect-no') as HTMLButtonElement).onclick = () => sheet.close();
  sheet.onclick = (e) => e.target === sheet && sheet.close(); // the backdrop
}

/** An old link's page (TopicExpired on the canvas), with today's topic; or, with no day, today's isn't written yet. */
async function showGone(page: HTMLElement, day: string) {
  const now = day ? await today() : 0;
  const card = typeof now === 'number' ? '' : `<a class="today" href="${link(now)}">
    <b class="chip" style="--dot: ${dot(now.genre)}"><i></i>Today · ${esc(now.genreName)}</b><strong>${esc(now.title)}</strong><span class="go">Read today's topic</span></a>`;
  page.insertAdjacentHTML('beforeend', `<div class="col gone">${MOON}<p class="label">Topic of the day</p>
    ${day ? `<h1>This was the topic for ${dayOf(day).getDate()} ${dayOf(day).toLocaleDateString('en-GB', { month: 'long' })}.</h1>
      <p>Each topic stays for one day.${card ? " Today's is ready." : ''}</p>`
      : "<h1>Today's topic is on its way.</h1><p>Come back in a little while. The puzzles are ready now.</p>"}
    ${card}<a class="ghost" href="?sudoku">Play today's sudoku</a>
    ${day ? "<p class=\"small\">Made notes from it? They're still in your stickynotes notebook.</p>" : ''}</div>${FOOT}`);
}
