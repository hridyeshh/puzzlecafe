// The front page, option 4 on the canvas, "scene with floating cards" (docs/superpowers/specs/2026-11-28-front-page-design.md):
// today's puzzles as cards rising out of a pixel scene, the other games below, the drive behind a dialog. What this
// browser has played (progress.ts) decides the greeting, each card's state, the streak and the week.
// ?play goes straight to the drive (the map's travel links reload into it); ?<game> straight to that game; ?archive
// to every past day (signed in); ?signin opens the sign-in dialog, ?signin=<token> redeems an emailed link.
import { type Me, account, connected, deleteAccount, disconnect, emailLink, genres, sendTimeZone, settings, showGoogle, signOut, sync, verifyLink, watch } from './account.ts';
import { type Entry, type Log, dayKey, dayName, kept, readLog, solvedOn, streak } from './progress.ts';
import { LEVELS, type Level } from './sudokugrid.ts';
import { GEAR, NO_CONSENT, PENDING, type Then, consent, esc, showTopic, strip, today } from './topic.ts';

const params = new URLSearchParams(location.search);
const $ = (id: string) => document.getElementById(id) as HTMLElement;
const home = $('home');
const dialog = $('drive') as HTMLDialogElement;

// Each game's module, which takes the page's URL. A game without one is "Soon" on the page.
const LOAD: Record<string, () => Promise<{ start(params: URLSearchParams): void }>> = {
  sudoku: () => import('./sudoku.ts'),
  killer: () => import('./sudoku.ts'), // the same board; ?killer makes it the killer one
  nonogram: () => import('./nonogram.ts'),
  bridges: () => import('./bridges.ts'),
  ladder: () => import('./ladder.ts'),
};

interface Game { id: string; title: string; line: string; tile: string; icon: string; today?: true }
const px = (body: string) => `<svg viewBox="0 0 15 15" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
const keptLevel = kept('puzzlecafe.sudoku.level');
const level: Level = keptLevel && keptLevel in LEVELS ? (keptLevel as Level) : 'medium';
// The pixel icons are the canvas's (O4Landing), The Mini's drawn to match.
const GAMES: Game[] = [
  { id: 'sudoku', title: 'Sudoku', line: `${level[0].toUpperCase()}${level.slice(1)} · ${LEVELS[level]} givens`, tile: '#dce6fb', today: true,
    icon: px('<rect x="1" y="1" width="13" height="13" fill="#fff"/><path d="M1 1h13v1H1zM1 13h13v1H1zM1 1h1v13H1zM13 1h1v13h-1zM5 1h1v13H5zM9 1h1v13H9zM1 5h13v1H1zM1 9h13v1H1z" fill="#1e1e1b"/><path d="M3 3h1v1H3zM11 11h1v1h-1z" fill="#2f62d8"/><path d="M7 7h1v1H7z" fill="#1e1e1b"/>') },
  { id: 'killer', title: 'Killer Sudoku', line: 'Cages that add up', tile: '#fbebc0', today: true,
    icon: px('<rect x="1" y="1" width="13" height="13" fill="#fff"/><path d="M1 1h13v1H1zM1 13h13v1H1zM1 1h1v13H1zM13 1h1v13h-1z" fill="#1e1e1b"/><path d="M5 1h1v13H5zM9 1h1v13H9zM1 5h13v1H1zM1 9h13v1H1z" fill="#c9c4b8"/><path d="M2 2h7v1H2zM2 2h1v3H2zM2 4h7v1H2zM8 2h1v3H8zM10 6h3v1h-3zM10 6h1v7h-1zM12 6h1v7h-1zM10 12h3v1h-3z" fill="#c2410c"/>') },
  { id: 'ladder', title: 'Word Ladder', line: 'One letter at a time', tile: '#e8defa', today: true,
    icon: px('<path d="M2 2h11v3H2zM2 6h11v3H2zM2 10h11v3H2z" fill="#1e1e1b"/><path d="M3 3h9v1H3zM3 7h9v1H3z" fill="#fff"/>') },
  { id: 'bridges', title: 'Bridges', line: 'Join every island', tile: '#e3ecf6',
    icon: px('<path d="M5 3h5v1H5zM3 5h1v5H3zM11 5h1v5h-1zM5 11h5v1H5z" fill="#56554f"/><path d="M2 2h3v3H2zM10 2h3v3h-3zM2 10h3v3H2zM10 10h3v3h-3z" fill="#1e1e1b"/>') },
  { id: 'nonogram', title: 'Nonogram', line: '10×10 · a picture appears', tile: '#d8eedc',
    icon: px('<path d="M4 6h6v5H4zM10 7h2v1h-2zM11 7h1v3h-1zM10 9h2v1h-2zM3 11h8v1H3zM6 3h1v2H6zM8 2h1v2H8z" fill="#1e1e1b"/>') },
  { id: 'loop', title: 'Loop', line: 'One line, no ends', tile: '#fde2d6',
    icon: px('<path d="M3 3h9v1H3zM11 3h1v5h-1zM7 7h5v1H7zM7 7h1v5H7zM3 11h5v1H3zM3 3h1v9H3z" fill="#1e1e1b"/>') },
  { id: 'kakuro', title: 'Kakuro', line: 'A crossword of sums', tile: '#f0e6d2',
    icon: px('<rect x="1" y="1" width="13" height="13" fill="#fff"/><path d="M1 1h13v4H1zM1 1h4v13H1zM9 5h1v9H9zM5 9h9v1H5zM13 5h1v9h-1zM5 13h9v1H5z" fill="#1e1e1b"/>') },
  { id: 'solitaire', title: 'Solitaire', line: "Today's deal", tile: '#e6efd0',
    icon: px('<rect x="2" y="4" width="7" height="9" fill="#1e1e1b"/><rect x="3" y="5" width="5" height="7" fill="#fff"/><rect x="6" y="2" width="7" height="9" fill="#1e1e1b"/><rect x="7" y="3" width="5" height="7" fill="#fff"/><path d="M9 4h1v1H9zM8 5h3v1H8zM9 6h1v1H9z" fill="#c8452f"/>') },
  { id: 'mini', title: 'The Mini', line: 'A 5×5 crossword', tile: '#fce4ec',
    icon: px('<rect x="1" y="1" width="13" height="13" fill="#fff"/><path d="M1 1h13v1H1zM1 4h13v1H1zM1 7h13v1H1zM1 10h13v1H1zM1 13h13v1H1zM1 1h1v13H1zM4 1h1v13H4zM7 1h1v13H7zM10 1h1v13h-1zM13 1h1v13h-1zM2 2h2v2H2zM11 11h2v2h-2z" fill="#1e1e1b"/>') },
];

// Where each Open Road start goes (cities at the hour their concept art was set).
const PLACES: Record<string, string> = {
  'Where I left off': 'continue', Coast: '', Countryside: 'place=country', Mountains: 'place=mountains', Desert: 'place=desert',
  Prakashi: 'place=prakashi&t=19.5', Indrapuri: 'place=indrapuri&t=8', Saptadweep: 'place=saptadweep&t=20', Gulabgarh: 'place=gulabgarh&t=17',
  Sutanuti: 'place=sutanuti&t=18.2', Udyanapuri: 'place=udyanapuri&t=19.6', Himmarg: 'place=himmarg&t=15',
};

// ---------- the page

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const WORDS = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
type State = 'new' | 'started' | 'solved' | 'soon';

function showPage(log = readLog()) {
  const now = new Date(), day = dayKey(now), back = Object.keys(log).length > 0, name = account()?.name.split(' ')[0];
  const entry = (g: Game): Entry | undefined => log[day]?.[g.id];
  const state = (g: Game): State => (!(g.id in LOAD) ? 'soon' : entry(g)?.done ? 'solved' : entry(g) ? 'started' : 'new');
  const href = (g: Game) => `?${g.id}${entry(g)?.level ? `&level=${encodeURIComponent(entry(g)!.level!)}` : ''}`;
  const daily = GAMES.filter((g) => g.today);
  const next = back ? daily.find((g) => state(g) === 'new' || state(g) === 'started') : undefined;
  home.classList.toggle('back', back);

  // The heading: a welcome, or the day and what is left on the table.
  if (back) {
    const ready = daily.filter((g) => state(g) !== 'soon'), left = ready.filter((g) => state(g) !== 'solved'), done = ready.length - left.length;
    const hour = now.getHours(), hello = hour >= 5 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 18 ? 'Good afternoon' : 'Good evening';
    const line = !left.length ? 'All done for today. See you tomorrow.'
      : !done ? (ready.length === 1 ? `Today's ${ready[0].title.toLowerCase()} is on the table.` : `${WORDS[ready.length]} on the table today.`)
      : left.length === 1 ? `${WORDS[done]} done. The ${left[0].title.toLowerCase()} is still on the table.`
      : `${WORDS[done]} done. ${WORDS[left.length]} still on the table.`;
    $('hero-text').innerHTML = `<span class="date">${dayName(now)}</span><h1>${hello}${name ? `, ${esc(name)}` : ''}</h1><p>${line}</p>`;
  } else {
    $('hero-text').innerHTML = '<h1>A quiet table for <em>daily</em> puzzles</h1><p>New every morning, the same for everyone. No download.</p>';
  }

  // Today's three, rising out of the scene; returning, the next one to play rises a little further.
  const PILL: Record<State, string> = { new: 'Play', started: 'Continue', solved: 'View', soon: 'Soon' };
  $('today-cards').innerHTML = daily.map((g, i) => {
    const st = state(g), e = entry(g);
    const note = st === 'started' ? `${clock(e!.s)} so far` : st === 'solved' ? `Solved in ${clock(e!.s)}` : g.line;
    const [open, close] = st === 'soon' ? ['div', 'div'] : [`a href="${href(g)}"`, 'a'];
    return `<${open} class="card rise ${st}${g === next ? ' next' : ''}" style="--i: ${i}; --tile: ${g.tile}">
      <span class="tile">${g.icon}${st === 'solved' ? '<span class="badge">Solved</span>' : ''}</span>
      <span class="foot"><span class="words"><strong>${g.title}</strong><span class="note">${note}</span></span><span class="pill ${st}">${PILL[st]}</span></span></${close}>`;
  }).join('');

  // Everything else on the table.
  $('shelf').innerHTML = GAMES.filter((g) => !g.today).map((g, i) => {
    const st = state(g), e = entry(g);
    const note = st === 'soon' ? 'Soon' : !back ? g.line : st === 'solved' ? `Solved · ${clock(e!.s)}` : st === 'started' ? `${clock(e!.s)} so far` : 'New today';
    const [open, close] = st === 'soon' ? ['div', 'div'] : [`a href="${href(g)}"`, 'a'];
    return `<${open} class="mini rise ${st}" style="--i: ${4 + i * 0.5}; --tile: ${g.tile}">${g.icon}<strong>${g.title}</strong><span>${note}</span></${close}>`;
  }).join('');

  // Open Road, the star game, first after today's cards: a button on a computer; on a phone or tablet only a note, as
  // the drive is for computers.
  const fine = matchMedia('(any-pointer: fine)').matches;
  const inside = `<img class="scene" src="/art/road.webp" alt="" /><span class="glass"><strong>Open Road</strong><span>${fine ? 'A quiet drive between puzzles' : 'A quiet drive between puzzles. Open this page on a computer to drive.'}</span><span class="tag">Computer only</span></span>`;
  $('road').outerHTML = fine ? `<button type="button" class="road rise" id="road" style="--i: 3">${inside}</button>` : `<div class="road" id="road">${inside}</div>`;
  if (fine) $('road').addEventListener('click', openDrive);

  $('week').hidden = !back;
  if (back) showWeek(log, now);
  showAccount(back);
  home.classList.add('on');
}

/** The streak, and the last seven days, each a link to that day's sudoku. */
function showWeek(log: Log, now: Date) {
  const days = streak(log, now), month = dayKey(now).slice(0, 7);
  const solved = Object.keys(log).filter((d) => d.startsWith(month)).reduce((n, d) => n + solvedOn(log, d), 0);
  $('week-note').textContent = [days ? `${days}-day streak` : '', `${solved} solved this month`].filter(Boolean).join(' · ');
  $('days').innerHTML = Array.from({ length: 7 }, (_, k) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + k), key = dayKey(d), n = solvedOn(log, key), today = k === 6;
    const name = today ? 'Today' : d.toLocaleDateString('en-GB', { weekday: 'short' });
    return `<a class="${today ? 'now' : n ? '' : 'none'}" href="?sudoku${today ? '' : `&date=${key}`}" aria-label="${dayName(d)}: ${n ? `${n} solved` : 'nothing solved'}. Play its sudoku"><i aria-hidden="true">${n || ''}</i><span aria-hidden="true">${name}</span></a>`;
  }).join('');
  $('nav').querySelector('.streak')?.remove();
  if (days) $('nav-me').insertAdjacentHTML('beforebegin', `<span class="streak">${days}-day streak</span>`);
}

// ---------- Open Road

function openDrive() {
  const options = [
    { name: 'Start in', values: [...(kept('puzzlecafe.save') ? ['Where I left off'] : []), ...Object.keys(PLACES).slice(1)] },
    { name: 'Chase mode', values: ['Off', 'Easy', 'Normal', 'Hard'], key: 'puzzlecafe.chase' },
    { name: 'Graphics', values: ['Auto', 'Low', 'Medium', 'High'], key: 'puzzlecafe.q' },
  ];
  $('drive-options').innerHTML = options.map((o) => {
    const keptValue = o.key ? kept(o.key) : null;
    const pick = Math.max(0, o.values.findIndex((v) => v.toLowerCase() === keptValue));
    return `<fieldset><legend>${o.name}</legend>${o.values.map((v, j) => `<label><input type="radio" name="${o.name}" value="${v}"${j === pick ? ' checked' : ''} />${v}</label>`).join('')}</fieldset>`;
  }).join('');
  dialog.showModal();
}
$('drive-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const picked = Object.fromEntries([...new FormData(e.target as HTMLFormElement)].map(([k, v]) => [k, String(v)]));
  const chase = picked['Chase mode'].toLowerCase();
  kept('puzzlecafe.chase', chase);
  kept('puzzlecafe.q', picked.Graphics === 'Auto' ? null : picked.Graphics.toLowerCase());
  void drive(['play', PLACES[picked['Start in']], `chase=${chase}`].filter(Boolean).join('&'));
});
$('drive-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (e) => e.target === dialog && dialog.close()); // a click on the backdrop

/** The drive (main.ts) behind a veil, which goes once the game is up. */
async function drive(search: string | null) {
  dialog.close();
  $('veil').classList.add('on');
  if (search !== null) history.replaceState(null, '', `?${search}`);
  try {
    await import('./main.ts');
  } catch (error) {
    $('veil-note').textContent = `The road would not load (${error instanceof Error ? error.message : error}). Reload the page to try again.`;
    throw error;
  }
  home.remove();
  $('veil').remove();
  document.body.classList.add('driving');
}

// ---------- accounts (Phase 7): the nav's button, the dialogs, the emailed link. Visitors never call the backend.

const signin = $('signin') as HTMLDialogElement, acct = $('account') as HTMLDialogElement;

/** The nav's Sign in pill or, signed in, its Settings gear; signed in, the archive links; returning signed out, the keep
 * panel. */
function showAccount(back: boolean) {
  const me = account(), b = $('nav-me');
  b.innerHTML = me ? GEAR : 'Sign in';
  b.className = me ? 'me' : 'signin';
  if (me) b.setAttribute('aria-label', 'Settings');
  else b.removeAttribute('aria-label');
  b.hidden = false;
  $('week-all').hidden = !me;
  $('keep').hidden = !!me || !back;
}

function openSignin(note = '') {
  $('signin-ask').hidden = false;
  $('signin-sent').hidden = true;
  $('signin-note').textContent = note;
  if (!signin.open) signin.showModal();
  showGoogle($('signin-google'), (me) => signedIn(me, "Google sign-in didn't work. Try again, or use your email.")).catch(() => {
    $('signin-google').hidden = $('signin-or').hidden = true; // blocked or offline: the email alone
  });
}

/** What a sign-in goes on to: on the front page, refresh; on a topic page, what the reader was doing. */
let afterSignin = refresh;

/** After any sign-in: the time zone, then (on the front page) upload this browser's log and re-render from the merged
 * answer (not storage, which can be blocked), in place. */
async function signedIn(me: Me | null, failed: string) {
  if (!me) return openSignin(failed);
  signin.close();
  sendTimeZone();
  await afterSignin();
}

async function refresh() {
  const log = await sync(); // null: offline, or the session is gone (and with it the hint)
  home.classList.add('quiet');
  showPage(log ?? readLog());
}

let sentTo = '', ticker = 0;

/** Emails a link to address; sent, the dialog shows where it went and holds "send it again" for a minute. */
async function sendLink(address: string, button: HTMLButtonElement) {
  button.disabled = true;
  const status = await emailLink(address).catch(() => 0);
  button.disabled = false;
  if (status !== 204) {
    $('signin-note').textContent = status === 400 ? "That doesn't look like an email address."
      : status === 429 ? 'Too many tries. Wait a minute, then try again.' : "The email couldn't be sent. Try again in a minute.";
    return;
  }
  sentTo = address;
  $('signin-to').textContent = address;
  $('signin-gmail').hidden = !/@(gmail|googlemail)\.com$/i.test(address);
  $('signin-ask').hidden = true;
  $('signin-sent').hidden = false;
  $('signin-note').textContent = '';
  const again = $('signin-resend') as HTMLButtonElement, until = Date.now() + 60_000;
  const tick = () => {
    const left = Math.ceil((until - Date.now()) / 1000);
    again.disabled = left > 0;
    again.textContent = left > 0 ? `send it again in ${clock(left)}` : 'send it again';
    if (left <= 0) clearInterval(ticker);
  };
  clearInterval(ticker);
  tick();
  ticker = window.setInterval(tick, 1000);
}

$('signin-form').addEventListener('submit', (e) => {
  e.preventDefault();
  void sendLink(($('signin-email') as HTMLInputElement).value.trim(), (e as SubmitEvent).submitter as HTMLButtonElement);
});
$('signin-resend').addEventListener('click', (e) => void sendLink(sentTo, e.currentTarget as HTMLButtonElement));
$('signin-again').addEventListener('click', () => openSignin());
$('signin-close').addEventListener('click', () => signin.close());
$('keep-signin').addEventListener('click', () => openSignin());
$('nav-me').addEventListener('click', () => (account() ? openAccount() : openSignin()));

/** Settings (the account dialog); with topics on the backend (7.2), the topic's genres, the morning email and
 * stickynotes too. */
async function openAccount() {
  $('account-email').textContent = account()!.email;
  $('account-acts').hidden = false;
  $('account-confirm').hidden = true;
  $('account-note').textContent = '';
  if (!acct.open) acct.showModal();
  const [me, list] = await Promise.all([settings(), genres()]);
  if (!me?.genres || !list.length) return; // signed out meanwhile, or a backend without topics yet
  $('prefs-genres').innerHTML = list.map((g) => `<label><input type="checkbox" name="genre" value="${esc(g.id)}"${me.genres.includes(g.id) ? ' checked' : ''} />${esc(g.name)}</label>`).join('');
  ($('prefs-mail') as HTMLInputElement).checked = me.morningEmail;
  const hour = $('prefs-hour') as HTMLSelectElement;
  hour.innerHTML ||= Array.from({ length: 24 }, (_, h) => `<option value="${h}">${String(h).padStart(2, '0')}:00</option>`).join('');
  hour.value = String(me.emailHour);
  $('prefs-sticky').hidden = !me.stickynotes;
  $('prefs-nosticky').hidden = me.stickynotes;
  $('prefs').hidden = false;
}
$('prefs').addEventListener('change', async () => {
  const picked = [...$('prefs').querySelectorAll<HTMLInputElement>('[name=genre]:checked')].map((i) => i.value);
  const me = await settings({ genres: picked, morningEmail: ($('prefs-mail') as HTMLInputElement).checked, emailHour: Number(($('prefs-hour') as HTMLSelectElement).value) });
  $('account-note').textContent = me ? 'Saved.' : "That didn't save. Try again in a minute.";
});
$('prefs-unlink').addEventListener('click', async () => {
  const ok = await disconnect();
  $('prefs-sticky').hidden = ok;
  $('prefs-nosticky').hidden = !ok;
  $('account-note').textContent = ok ? 'stickynotes is disconnected.' : "That didn't work. Try again in a minute.";
});
$('prefs-link').addEventListener('click', async (e) => {
  const go = e.currentTarget as HTMLButtonElement;
  go.disabled = true;
  const ok = await consent(null); // inside the click: the new tab opens before the await
  go.disabled = false;
  $('account-note').textContent = ok ? 'Finish connecting in the new tab.' : NO_CONSENT;
});
$('account-out').addEventListener('click', async () => {
  await signOut();
  location.replace('/'); // a first visit again
});
$('account-delete').addEventListener('click', () => {
  $('account-acts').hidden = true;
  $('account-confirm').hidden = false;
});
$('account-gone').addEventListener('click', async () => {
  if (await deleteAccount().catch(() => false)) location.replace('/');
  else $('account-note').textContent = "The account couldn't be deleted just now. Try again in a minute.";
});
$('account-keep').addEventListener('click', () => acct.close());
$('account-close').addEventListener('click', () => acct.close());
for (const d of [signin, acct]) d.addEventListener('click', (e) => e.target === d && d.close()); // the backdrop

// ---------- the archive (?archive=YYYY-MM): every day since the first daily, each game's result, signed in.

const FIRST_DAY = '2026-11-17'; // sudoku's first daily

function showArchive() {
  const today = dayKey(new Date()), asked = params.get('archive') ?? '';
  const month = /^\d{4}-\d{2}$/.test(asked) && asked >= FIRST_DAY.slice(0, 7) && asked <= today.slice(0, 7) ? asked : today.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const prev = dayKey(new Date(y, m - 2, 1)).slice(0, 7), next = dayKey(new Date(y, m, 1)).slice(0, 7);
  const ready = GAMES.filter((g) => g.id in LOAD);
  const page = document.createElement('main');
  page.className = 'puzzle';
  document.body.append(page);
  const render = (log: Log) => {
    const days: string[] = [];
    for (const d = new Date(y, m, 0); d.getMonth() === m - 1; d.setDate(d.getDate() - 1)) {
      const k = dayKey(d);
      if (k <= today && k >= FIRST_DAY) days.push(k);
    }
    const row = (k: string) => {
      const d = new Date(y, m - 1, Number(k.slice(8)));
      return `<li><b>${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${d.getDate()}</b>${ready.map((g) => {
        const e = log[k]?.[g.id];
        return `<a href="?${g.id}&date=${k}">${g.title}${e ? ` · ${clock(e.s)}${e.done ? ' ✓' : ' so far'}` : ''}</a>`;
      }).join('')}</li>`;
    };
    page.innerHTML = `<div class="sheet">
      <div class="bar"><a class="back" href="/">← Today</a><span class="meta">
        ${prev >= FIRST_DAY.slice(0, 7) ? `<a class="back" href="?archive=${prev}" aria-label="Previous month">‹</a>` : ''}
        <span>${new Date(y, m - 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</span>
        ${next <= today.slice(0, 7) ? `<a class="back" href="?archive=${next}" aria-label="Next month">›</a>` : ''}</span></div>
      <h1>Archive</h1>
      ${account() ? `<ul class="days-list">${days.map(row).join('')}</ul>`
        : '<p class="ask">Sign in to open any past day. <a href="/?signin">Sign in</a></p>'}
    </div>`;
  };
  render(readLog());
  if (account()) void sync().then((log) => log && render(log)); // someone may arrive from a bookmark
}

// ---------- which way in

const route = params.has('play') ? 'play' : params.has('archive') ? 'archive'
  : params.has('topic') || params.has('notes') || (params.has('stickynotes_code') && kept(PENDING)) ? 'topic'
  : Object.keys(LOAD).find((id) => params.has(id));
if (route === 'play') {
  void drive(null);
} else if (route === 'archive') {
  showArchive();
  home.remove();
} else if (route === 'topic') {
  home.remove();
  let genre = params.get('topic') ?? '', day = params.get('day') ?? '';
  const token = params.get('notes'), code = params.get('stickynotes_code'), then: Then = {};
  if (token) [, , day = '', genre = ''] = token.split('.'); // n.<user>.<day>.<genre>.<until>.<mac>: Make notes in the email
  if (token) then.token = token;
  if (code !== null) { // back from stickynotes' consent page: the topic waiting for its notes
    [day = '', genre = ''] = (kept(PENDING) ?? '').split(' ');
    kept(PENDING, null);
    if (await connected(code, params.get('state') ?? '')) then.notes = true;
    else then.note = "stickynotes didn't connect. Press Make notes to try again.";
  }
  if (token || code !== null) history.replaceState(null, '', day ? `?topic=${encodeURIComponent(genre)}&day=${day}` : '?topic');
  void showTopic(genre, day, (note, done) => {
    afterSignin = async () => done();
    openSignin(note);
  }, then);
  document.querySelector('.reading #nav-me')?.addEventListener('click', () => void openAccount()); // showTopic's nav
} else if (route) {
  const { start } = await LOAD[route]();
  start(params);
  home.remove();
  if (account()) watch(); // what the game records reaches the backend when the tab hides
} else {
  showPage();
  addEventListener('pageshow', (e) => e.persisted && location.reload()); // back from a game: today's state afresh
  const token = params.get('signin');
  if (token !== null) {
    history.replaceState(null, '', location.pathname); // the token leaves the address bar
    if (!token) openSignin();
    else {
      openSignin('Signing you in…');
      $('signin-ask').hidden = true;
      void signedIn(await verifyLink(token).catch(() => null), 'That link has expired or was already used.');
    }
  } else if (account()) {
    void refresh();
  }
  if (params.has('settings')) { // the morning email's "change these emails"
    history.replaceState(null, '', location.pathname);
    if (account()) void openAccount();
    else {
      afterSignin = async () => { await refresh(); await openAccount(); };
      openSignin('Sign in to change your topic and emails.');
    }
  }
  void today().then((t) => { // today's topic, once there is one: the strip under the cards
    if (typeof t === 'number') return;
    $('topic-strip').innerHTML = strip(t);
    $('topic').hidden = false;
  });
  const code = params.get('stickynotes_code');
  if (code !== null) { // back from stickynotes' consent page, connected from Settings (no topic waiting)
    history.replaceState(null, '', location.pathname);
    const ok = await connected(code, params.get('state') ?? '');
    if (account()) {
      await openAccount();
      $('account-note').textContent = ok ? 'stickynotes is connected.' : "stickynotes didn't connect. Try again.";
    }
  }
}
sendTimeZone();
