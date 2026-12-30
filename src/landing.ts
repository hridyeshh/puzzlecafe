// The front page, option 4 on the canvas, "scene with floating cards" (docs/superpowers/specs/2026-11-28-front-page-design.md):
// today's puzzles as cards rising out of a pixel scene, the other games below, the drive behind a dialog. What this
// browser has played (progress.ts) decides the greeting, each card's state, the streak and the week.
// ?play goes straight to the drive (the map's travel links reload into it); ?<game> straight to that game; ?archive
// to every past day (signed in); ?day=YYYY-MM-DD to that day's table of games (Your week); ?signin opens the sign-in dialog, ?signin=<token> redeems an emailed link.
import { type Me, account, connected, deleteAccount, disconnect, emailLink, genres, sendTimeZone, settings, showGoogle, signOut, sync, verifyLink, watch } from './account.ts';
import { type Entry, LAUNCH, type Log, dayKey, dayName, dayOf, kept, readLog, solvedOn, streak } from './progress.ts';
import { LEVELS, type Level } from './sudokugrid.ts';
import { A, stamps, todaysKind } from './travel.ts';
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
  crossword: () => import('./crossword.ts'),
  loop: () => import('./loop.ts'),
  kakuro: () => import('./kakuro.ts'),
  solitaire: () => import('./solitaire.ts'),
};

interface Game { id: string; title: string; line: string; tile: string; icon: string; today?: true }
const px = (body: string) => `<svg viewBox="0 0 15 15" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
const keptLevel = kept('puzzlecafe.sudoku.level');
const level: Level = keptLevel && keptLevel in LEVELS ? (keptLevel as Level) : 'medium';
// The pixel icons are the canvas's (O4Landing), the crossword's drawn to match.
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
  { id: 'crossword', title: 'Crossword', line: 'A 5×5 crossword', tile: '#fce4ec', today: true,
    icon: px('<rect x="1" y="1" width="13" height="13" fill="#fff"/><path d="M1 1h13v1H1zM1 4h13v1H1zM1 7h13v1H1zM1 10h13v1H1zM1 13h13v1H1zM1 1h1v13H1zM4 1h1v13H4zM7 1h1v13H7zM10 1h1v13h-1zM13 1h1v13h-1zM2 2h2v2H2zM11 11h2v2h-2z" fill="#1e1e1b"/>') },
];

// Each game's floating things on its card: what it is played with, bobbing round the icon (index.html, .fl).
const FLOATS: Record<string, [cls: string, items: string[]]> = {
  sudoku: ['f-dg', ['5', '3', '9']], killer: ['f-cage', ['12', '7', '15']], ladder: ['f-lt', ['W', 'A', 'R']],
  crossword: ['f-cw', ['C', 'A', 'T']], bridges: ['f-isle', ['2', '3', '1']], nonogram: ['f-px', ['', '', '']],
  loop: ['f-loop', ['', '', '']], kakuro: ['f-kk', ['16', '7', '23']], solitaire: ['f-card', ['A♥︎', 'K♠︎', '7♦︎']],
};
const TILE_SPOTS = [[10, 14], [80, 18], [76, 70]], MINI_SPOTS = [[52, 14], [68, 38], [80, 10]], COVER_SPOTS = [[10, 10], [70, 12], [68, 70]];
const floats = (g: Game, spots: number[][]) => {
  const [cls, items] = FLOATS[g.id] ?? ['', []];
  return `<span class="floats" aria-hidden="true">${items.map((t, k) => `<i class="fl ${cls}" style="--k: ${k}; --x: ${spots[k][0]}%; --y: ${spots[k][1]}%"><b${/[♥♦]/.test(t) ? ' class="r"' : ''}>${t}</b></i>`).join('')}</span>`;
};

// Where each Open Road start goes (cities at the hour their concept art was set).
const PLACES: Record<string, string> = {
  'Today’s drive': 'place=today', 'Where I left off': 'continue', Coast: '', Countryside: 'place=country', Mountains: 'place=mountains', Desert: 'place=desert',
  Prakashi: 'place=prakashi&t=19.5', Indrapuri: 'place=indrapuri&t=8', Saptadweep: 'place=saptadweep&t=20', Gulabgarh: 'place=gulabgarh&t=17',
  Sutanuti: 'place=sutanuti&t=18.2', Udyanapuri: 'place=udyanapuri&t=19.6', Himmarg: 'place=himmarg&t=15',
  Kayalpuram: 'place=kayalpuram&t=17.4', Kurinji: 'place=kurinji&t=7.6', Lavanpur: 'place=lavanpur&t=18', Airport: 'place=airport&t=17',
  Motidweep: 'place=motidweep&t=10', Agnidweep: 'place=agnidweep&t=17.5', Stambha: 'place=stambha&t=16.5', 'Undersea tunnel': 'place=tunnel&t=11', Skyway: 'place=skyway-udyanapuri&t=18.6',
};

// ---------- the page

const hello = (h = new Date().getHours()) => (h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 18 ? 'Good afternoon' : 'Good evening');
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const WORDS = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
type State = 'new' | 'started' | 'solved' | 'soon';

/** What this browser has played, shown only signed in: games need an account, so signed out the table starts fresh.
 * The log itself stays and goes up to the account at sign-in (sync). */
const shown = (): Log => (account() ? readLog() : {});

function showPage(log = shown()) {
  const now = new Date(), day = dayKey(now), back = Object.keys(log).length > 0 || !!account(), name = account()?.name.split(' ')[0];
  const entry = (g: Game): Entry | undefined => log[day]?.[g.id];
  const state = (g: Game): State => (!(g.id in LOAD) ? 'soon' : entry(g)?.done ? 'solved' : entry(g) ? 'started' : 'new');
  const href = (g: Game) => `?${g.id}${entry(g)?.level ? `&level=${encodeURIComponent(entry(g)!.level!)}` : ''}`;
  const daily = GAMES.filter((g) => g.today);
  home.classList.toggle('back', back);

  // The heading: a welcome, or the day and what is left on the table.
  if (back) {
    const ready = daily.filter((g) => state(g) !== 'soon'), left = ready.filter((g) => state(g) !== 'solved'), done = ready.length - left.length;
    const line = !left.length ? 'All done for today. See you tomorrow.'
      : !done ? (ready.length === 1 ? `Today's ${ready[0].title.toLowerCase()} is on the table.` : `${WORDS[ready.length]} on the table today.`)
      : left.length === 1 ? `${WORDS[done]} done. The ${left[0].title.toLowerCase()} is still on the table.`
      : `${WORDS[done]} done. ${WORDS[left.length]} still on the table.`;
    $('hero-text').innerHTML = `<span class="date">${dayName(now)}</span><h1>${hello(now.getHours())}${name ? `, ${esc(name)}` : ''}</h1><p>${line}</p>`;
  } else {
    $('hero-text').innerHTML = '<h1>A quiet table for <em>daily</em> puzzles</h1><p>New every morning, the same for everyone. No download.</p>';
  }

  // Today's cards, rising out of the scene, all level.
  const PILL: Record<State, string> = { new: 'Play', started: 'Continue', solved: 'View', soon: 'Soon' };
  $('today-cards').innerHTML = daily.map((g, i) => {
    const st = state(g), e = entry(g);
    const note = st === 'started' ? `${clock(e!.s)} so far` : st === 'solved' ? `Solved in ${clock(e!.s)}` : g.line;
    const [open, close] = st === 'soon' ? ['div', 'div'] : [`a href="${href(g)}"`, 'a'];
    return `<${open} class="card rise ${st}" style="--i: ${i}; --tile: ${g.tile}">
      <span class="tile">${st === 'soon' ? '' : floats(g, TILE_SPOTS)}${g.icon}${st === 'solved' ? '<span class="badge">Solved</span>' : ''}</span>
      <span class="foot"><span class="words"><strong>${g.title}</strong><span class="note">${note}</span></span><span class="pill ${st}">${PILL[st]}</span></span></${close}>`;
  }).join('');

  // Everything else on the table.
  $('shelf').innerHTML = GAMES.filter((g) => !g.today).map((g, i) => {
    const st = state(g), e = entry(g);
    const note = st === 'soon' ? 'Soon' : !back ? g.line : st === 'solved' ? `Solved · ${clock(e!.s)}` : st === 'started' ? `${clock(e!.s)} so far` : 'New today';
    const [open, close] = st === 'soon' ? ['div', 'div'] : [`a href="${href(g)}"`, 'a'];
    return `<${open} class="mini rise ${st}" style="--i: ${4 + i * 0.5}; --tile: ${g.tile}">${st === 'soon' ? '' : floats(g, MINI_SPOTS)}${g.icon}<strong>${g.title}</strong><span>${note}</span></${close}>`;
  }).join('');

  // Open Road, the star game, first after today's cards: a button on a computer; on a phone or tablet only a note, as
  // the drive is for computers.
  const fine = matchMedia('(any-pointer: fine)').matches;
  const got = account() ? stamps() : [];
  const driveLine = got.some((s) => s.kind === 'today' && s.day === day) ? `Today’s drive is done · ${got.length} in your travel log` : `Today’s drive ends at ${A[todaysKind(day)]}`;
  const inside = `<img class="scene" src="/art/road.webp" alt="" /><span class="glass"><strong>Open Road</strong><span>${fine ? driveLine : 'A quiet drive between puzzles. Open this page on a computer to drive.'}</span><span class="tag">Computer only</span></span>`;
  $('road').outerHTML = fine ? `<button type="button" class="road rise" id="road" style="--i: 3">${inside}</button>` : `<div class="road" id="road">${inside}</div>`;
  if (fine) $('road').addEventListener('click', () => (account() ? openDrive() : signInToPlay(async () => openDrive())));

  $('week').hidden = !back;
  if (back) showWeek(log, now);
  showAccount(back);
  home.classList.add('on');
}

/** The streak, and the last seven days, each a link to that day's table (showDay). */
function showWeek(log: Log, now: Date) {
  const days = streak(log, now), month = dayKey(now).slice(0, 7);
  const solved = Object.keys(log).filter((d) => d.startsWith(month)).reduce((n, d) => n + solvedOn(log, d), 0);
  $('week-note').textContent = [days ? `${days}-day streak` : '', `${solved} solved this month`].filter(Boolean).join(' · ');
  $('days').innerHTML = Array.from({ length: 7 }, (_, k) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + k), key = dayKey(d), n = solvedOn(log, key), today = k === 6;
    const name = today ? 'Today' : d.toLocaleDateString('en-GB', { weekday: 'short' });
    return `<a class="${today ? 'now' : n ? '' : 'none'}" href="?day=${key}" aria-label="${dayName(d)}: ${n ? `${n} solved` : 'nothing solved'}. Pick a puzzle"><i aria-hidden="true">${n || ''}</i><span aria-hidden="true">${name}</span></a>`;
  }).join('');
  $('nav').querySelector('.streak')?.remove();
  if (days) $('nav-me').insertAdjacentHTML('beforebegin', `<span class="streak">${days}-day streak</span>`);
}

// ---------- Open Road

function openDrive() {
  const done = stamps().some((s) => s.kind === 'today' && s.day === dayKey(new Date())); // then where you left off comes first
  const options: { name: string; values: string[]; key?: string; pick?: number }[] = [
    { name: 'Start in', values: Object.keys(PLACES).filter((p) => p !== 'Where I left off' || kept('puzzlecafe.save')), pick: done ? 1 : 0 },
    { name: 'Chase mode', values: ['Off', 'Easy', 'Normal', 'Hard'], key: 'puzzlecafe.chase' },
    { name: 'Graphics', values: ['Auto', 'Low', 'Medium', 'High'], key: 'puzzlecafe.q' },
  ];
  $('drive-options').innerHTML = options.map((o) => {
    const keptValue = o.key ? kept(o.key) : null;
    const pick = o.pick ?? Math.max(0, o.values.findIndex((v) => v.toLowerCase() === keptValue));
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

/** Shows one of the sign-in dialog's panels: signin-ask, signin-sent, or onboarding's signin-name and signin-topics. */
function step(id: string) {
  for (const p of ['signin-ask', 'signin-sent', 'signin-name', 'signin-topics']) $(p).hidden = p !== id;
  $('signin-hello').hidden = id !== 'signin-name' && id !== 'signin-topics';
  $('signin-note').textContent = '';
}

function openSignin(note = '') {
  step('signin-ask');
  $('signin-note').textContent = note;
  if (!signin.open) signin.showModal();
  showGoogle($('signin-google'), (me) => signedIn(me, "Google sign-in didn't work. Try again, or use your email.")).catch(() => {
    $('signin-google').hidden = $('signin-or').hidden = true; // blocked or offline: the email alone
  });
}

/** Every game is for signed-in players: sign in (a new account through onboarding), then then(). */
function signInToPlay(then: () => Promise<void>) {
  afterSignin = then;
  openSignin('Sign in to play. Your streak and times come with you, on every device.');
}
// Signed out, a game's link on the front page (cards, shelf, footer) opens sign-in here, then goes on into the game.
home.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="?"]');
  if (!a || account() || !Object.keys(LOAD).some((id) => new URLSearchParams(a.search).has(id))) return;
  e.preventDefault();
  signInToPlay(async () => location.assign(a.href));
});

/** What a sign-in goes on to: on the front page, refresh; on a topic page, what the reader was doing. */
let afterSignin = refresh;

/** After any sign-in: the time zone, then (on the front page) upload this browser's log and re-render from the merged
 * answer (not storage, which can be blocked), in place. */
async function signedIn(me: Me | null, failed: string) {
  if (!me) return openSignin(failed);
  sendTimeZone();
  if (me.created) return onboard(me);
  signin.close();
  await afterSignin();
}

// ---------- onboarding: a new account, signed in, goes on in the same dialog to what we call it, then its topics.

const first = $('signin-first') as HTMLInputElement;
let saving: Promise<unknown> = Promise.resolve();
const preview = () => ($('signin-hello').textContent = `${hello()}${first.value.trim() ? `, ${first.value.trim().split(' ')[0]}` : ''}`);

function onboard(me: Me) {
  step('signin-name');
  $('signin-who').textContent = me.email;
  first.value = me.name.split(' ')[0]; // Google's first name to start with; the emailed link has none
  preview();
  // However it closes (done, ×, the backdrop), the page catches up once what was typed is saved.
  signin.addEventListener('close', () => void saving.then(afterSignin), { once: true });
  if (!signin.open) signin.showModal();
  first.focus();
}
first.addEventListener('input', preview);
$('signin-name').addEventListener('submit', async (e) => {
  e.preventDefault();
  saving = settings({ name: first.value.trim() }); // "" is fine: then just "Good morning"
  step('signin-topics');
  const list = await genres();
  if (!list.length) return signin.close(); // a backend without topics yet
  const box = $('signin-genres');
  if (!box.childElementCount) box.innerHTML = list.map((g) => `<label><input type="checkbox" name="genre" value="${esc(g.id)}" />${esc(g.name)}</label>`).join('');
  box.dispatchEvent(new Event('change', { bubbles: true }));
});
$('signin-topics').addEventListener('change', () => {
  const n = $('signin-topics').querySelectorAll(':checked').length;
  $('topics-count').textContent = n ? `${n} picked` : 'None picked: a different topic each day.';
});
$('topics-back').addEventListener('click', () => {
  step('signin-name');
  first.focus();
});
$('signin-topics').addEventListener('submit', async (e) => {
  e.preventDefault();
  const go = (e as SubmitEvent).submitter as HTMLButtonElement, picked = [...$('signin-topics').querySelectorAll<HTMLInputElement>(':checked')].map((i) => i.value);
  go.disabled = true;
  saving = settings({ name: first.value.trim(), genres: picked }); // the name again: safe to retry if step 2's failed
  const ok = await saving;
  go.disabled = false;
  if (ok) signin.close();
  else $('signin-note').textContent = "That didn't save. Try again, or change it later in Settings.";
});

async function refresh() {
  const log = await sync(); // null: offline, or the session is gone (and with it the hint)
  home.classList.add('quiet');
  showPage(log ?? shown()); // a gone session (sync cleared the hint) shows a fresh table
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

/** The settings, asked for at page load and kept from each save, so the dialog opens filled in. */
let prefsMe: ReturnType<typeof settings> | undefined;
const preloadPrefs = () => { prefsMe = settings(); void genres(); };

/** Settings (the account dialog); with topics on the backend (7.2), the topic's genres, the morning email and
 * stickynotes too. */
async function openAccount() {
  $('account-email').textContent = account()!.email;
  $('account-acts').hidden = false;
  $('account-confirm').hidden = true;
  $('account-note').textContent = '';
  if (!acct.open) acct.showModal();
  const [me, list] = await Promise.all([(prefsMe ??= settings()), genres()]);
  if (!me) prefsMe = undefined; // the next open asks again
  if (!me?.genres || !list.length) return; // signed out meanwhile, or a backend without topics yet
  ($('prefs-name') as HTMLInputElement).value = me.name;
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
  // The time zone too: the backend refuses the morning email to an account without one (sendTimeZone's may have failed).
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const me = await settings({ name: ($('prefs-name') as HTMLInputElement).value.trim(), genres: picked, morningEmail: ($('prefs-mail') as HTMLInputElement).checked, emailHour: Number(($('prefs-hour') as HTMLSelectElement).value), timeZone });
  prefsMe = undefined; // saved or not, the next open shows what the backend has
  if (me) prefsMe = Promise.resolve(me);
  $('account-note').textContent = me ? 'Saved.' : "That didn't save. Try again in a minute.";
  if (me && home.isConnected) { // the greeting, with the name just saved (not on a topic's page)
    home.classList.add('quiet');
    showPage();
  }
});
$('prefs').addEventListener('submit', (e) => e.preventDefault()); // Enter in the name: saved by its change, no reload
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
  const game = GAMES.find((g) => g.id === params.get('game') && g.id in LOAD);
  if (game) return showCalendar(game);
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

const STAR = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z" fill="currentColor"/></svg>';

/** One game's calendar (?archive=YYYY-MM&game=<id>): every day since the launch, solved, started or not played, each a
 * way into that day's puzzle. Past days are for signed-in players; one played late fills its square, never the streak. */
function showCalendar(g: Game) {
  const today = dayKey(new Date()), asked = params.get('archive') ?? '', first = LAUNCH.slice(0, 7);
  const month = /^\d{4}-\d{2}$/.test(asked) && asked >= first && asked <= today.slice(0, 7) ? asked : today.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const prev = dayKey(new Date(y, m - 2, 1)).slice(0, 7), next = dayKey(new Date(y, m, 1)).slice(0, 7);
  const page = document.createElement('main');
  page.className = 'puzzle calendar';
  page.style.setProperty('--tile', g.tile);
  document.body.append(page);
  const arrow = (to: string, ok: boolean, label: string, ch: string) => (ok ? `<a class="round" href="?archive=${to}&game=${g.id}" aria-label="${label}">${ch}</a>` : `<span class="round off" aria-hidden="true">${ch}</span>`);
  const render = (log: Log) => {
    const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7, days = new Date(y, m, 0).getDate();
    const cell = (d: number) => {
      const k = `${month}-${String(d).padStart(2, '0')}`;
      if (k < LAUNCH) return '<span class="day"></span>';
      if (k > today) return '<span class="day later" aria-hidden="true"><i></i></span>';
      const e = log[k]?.[g.id], st = e?.done ? 'done' : e ? 'started' : '';
      return `<a class="day ${st}${k === today ? ' now' : ''}" href="?${g.id}${k === today ? '' : `&date=${k}`}" aria-label="${dayName(dayOf(k))}: ${e?.done ? `solved in ${clock(e.s)}` : e ? 'started' : 'not played'}"><span class="sq">${st === 'done' ? STAR : ''}</span><span class="n">${d}</span></a>`;
    };
    page.innerHTML = `<div class="sheet">
      <div class="bar"><a class="back" href="?${g.id}">← ${g.title}</a></div>
      <div class="head"><span class="ico">${g.icon}</span><div><h1>${g.title} archive</h1><p>Play puzzles since ${dayName(dayOf(LAUNCH)).split(', ')[1]} ${LAUNCH.slice(0, 4)}.</p></div></div>
      ${account() ? `<div class="months">${arrow(prev, prev >= first, 'Previous month', '‹')}<h2>${new Date(y, m - 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>${arrow(next, next <= today.slice(0, 7), 'Next month', '›')}</div>
      <div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w) => `<b aria-hidden="true">${w}</b>`).join('')}${'<span class="day"></span>'.repeat(lead)}${Array.from({ length: days }, (_, i) => cell(i + 1)).join('')}</div>
      <p class="key"><span class="sq done"></span>Solved <span class="sq started"></span>Started <span class="sq"></span>Not played</p>`
        : '<p class="ask">Sign in to play any past day of any game. <a href="/?signin">Sign in</a></p>'}
    </div>`;
  };
  render(readLog());
  if (account()) void sync().then((log) => log && render(log));
}

/** A day's table (?day=YYYY-MM-DD, from Your week): every game as a cover on shelves, three to a shelf, each with that
 * day's state; a cover opens that day's puzzle (a past day signed out asks to sign in on the way, see the routing). */
function showDay() {
  const today = dayKey(new Date()), asked = params.get('day') ?? '';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked <= today ? asked : today, d = dayOf(day);
  const games = [...GAMES.filter((g) => g.today), ...GAMES.filter((g) => !g.today)].filter((g) => g.id in LOAD);
  const page = document.createElement('main');
  page.className = 'puzzle table';
  document.body.append(page);
  const render = (log: Log) => {
    const slot = (g: Game, i: number) => {
      const e = log[day]?.[g.id], st = e?.done ? 'solved' : e ? 'started' : 'new';
      const note = st === 'solved' ? `Solved · ${clock(e!.s)}` : st === 'started' ? `${clock(e!.s)} so far` : day === today ? g.line : 'Not played';
      const href = `?${g.id}${day === today ? '' : `&date=${day}`}${e?.level ? `&level=${encodeURIComponent(e.level)}` : ''}`;
      return `<a class="slot rise ${st}" href="${href}" style="--i: ${i}; --tile: ${g.tile}">
        <span class="cover">${floats(g, COVER_SPOTS)}${g.icon}<span class="pill ${st}" aria-hidden="true">${({ new: 'Play', started: 'Continue', solved: 'View' })[st]}</span></span>
        <span class="plank" aria-hidden="true"></span><span class="label"><strong>${g.title}</strong><span>${note}</span></span></a>`;
    };
    const rows: string[] = [];
    for (let i = 0; i < games.length; i += 3) rows.push(`<div class="row">${games.slice(i, i + 3).map((g, k) => slot(g, i + k)).join('')}</div>`);
    const solved = games.filter((g) => log[day]?.[g.id]?.done).length;
    const ask = day < today && !account();
    page.innerHTML = `<div class="sheet">
      <div class="bar"><a class="back" href="/">← Today</a><span class="meta">${solved} of ${games.length} solved</span></div>
      <div class="lede"><span>${dayName(d)}</span><h1>${day === today ? "Today's" : `${d.toLocaleDateString('en-GB', { weekday: 'long' })}'s`} table</h1>
        <p>${ask ? 'Pick any puzzle, then sign in to play a past day.' : 'Pick any puzzle.'}</p></div>
      <div class="rows">${rows.join('')}</div>
    </div>`;
  };
  render(shown());
  if (account()) void sync().then((log) => log && render(log));
}

// ---------- which way in

// A topic's link carries its day too (?topic=<genre>&day=<day>), so topic is asked before the day's table of games.
const route = params.has('play') ? 'play' : params.has('archive') ? 'archive'
  : params.has('topic') || params.has('notes') || (params.has('stickynotes_code') && kept(PENDING)) ? 'topic'
  : params.has('day') ? 'day'
  : Object.keys(LOAD).find((id) => params.has(id));
if ((route === 'play' || (route && route in LOAD)) && !account()) {
  document.documentElement.classList.remove('to-drive'); // ?play hid the page behind the veil
  showPage();
  signInToPlay(async () => location.reload()); // then on into the game the link asked for
} else if (route === 'play') {
  void drive(null);
} else if (route === 'archive') {
  showArchive();
  home.remove();
} else if (route === 'day') {
  showDay();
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
    preloadPrefs();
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
      prefsMe = undefined; // stickynotes changed since the preload
      await openAccount();
      $('account-note').textContent = ok ? 'stickynotes is connected.' : "stickynotes didn't connect. Try again.";
    }
  }
}
sendTimeZone();
