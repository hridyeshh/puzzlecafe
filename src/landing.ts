// The front page, option 4 on the canvas, "scene with floating cards" (docs/superpowers/specs/2026-11-28-front-page-design.md):
// today's puzzles as cards rising out of a pixel scene, the other games below, the drive behind a dialog. What this
// browser has played (progress.ts) decides the greeting, each card's state, the streak and the week.
// ?play goes straight to the drive (the map's travel links reload into it); ?<game> straight to that game.
import { type Entry, type Log, dayKey, dayName, readLog, solvedOn, streak } from './progress.ts';
import { LEVELS, type Level } from './sudokugrid.ts';

const params = new URLSearchParams(location.search);
const $ = (id: string) => document.getElementById(id) as HTMLElement;
const home = $('home');
const dialog = $('drive') as HTMLDialogElement;

/** A setting kept in localStorage, where storage allows. */
function kept(key: string, value?: string | null): string | null {
  try {
    if (value === null) localStorage.removeItem(key);
    else if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return null; // no storage: the default
  }
}

// Each game's module, which takes the page's URL. A game without one is "Soon" on the page.
const LOAD: Record<string, () => Promise<{ start(params: URLSearchParams): void }>> = {
  sudoku: () => import('./sudoku.ts'),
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
  { id: 'nonogram', title: 'Nonogram', line: '10×10 · a picture appears', tile: '#d8eedc', today: true,
    icon: px('<path d="M4 6h6v5H4zM10 7h2v1h-2zM11 7h1v3h-1zM10 9h2v1h-2zM3 11h8v1H3zM6 3h1v2H6zM8 2h1v2H8z" fill="#1e1e1b"/>') },
  { id: 'bridges', title: 'Bridges', line: 'Join every island', tile: '#e3ecf6',
    icon: px('<path d="M5 3h5v1H5zM3 5h1v5H3zM11 5h1v5h-1zM5 11h5v1H5z" fill="#56554f"/><path d="M2 2h3v3H2zM10 2h3v3h-3zM2 10h3v3H2zM10 10h3v3h-3z" fill="#1e1e1b"/>') },
  { id: 'ladder', title: 'Word Ladder', line: 'One letter at a time', tile: '#e8defa',
    icon: px('<path d="M2 2h11v3H2zM2 6h11v3H2zM2 10h11v3H2z" fill="#1e1e1b"/><path d="M3 3h9v1H3zM3 7h9v1H3z" fill="#fff"/>') },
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

function showPage() {
  const log = readLog(), now = new Date(), day = dayKey(now), back = Object.keys(log).length > 0;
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
    $('hero-text').innerHTML = `<span class="date">${dayName(now)}</span><h1>${hello}</h1><p>${line}</p>`;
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
    return `<${open} class="mini rise ${st}" style="--i: ${3 + i * 0.5}; --tile: ${g.tile}">${g.icon}<strong>${g.title}</strong><span>${note}</span></${close}>`;
  }).join('');

  // Open Road: a button on a computer; on a phone or tablet only a note, as the drive is for computers.
  const fine = matchMedia('(any-pointer: fine)').matches;
  const inside = `<img class="scene px" src="/art/scene.svg" alt="" /><span class="glass"><strong>Open Road</strong><span>${fine ? 'A quiet drive between puzzles' : 'A quiet drive between puzzles. Open this page on a computer to drive.'}</span><span class="tag">Computer only</span></span>`;
  $('road').outerHTML = fine ? `<button type="button" class="road rise" id="road" style="--i: 6">${inside}</button>` : `<div class="road" id="road">${inside}</div>`;
  if (fine) $('road').addEventListener('click', openDrive);

  if (back) showWeek(log, now);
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
  $('week').hidden = false;
  $('nav-week').hidden = false;
  if (days) $('nav').insertAdjacentHTML('beforeend', `<span class="streak">${days}-day streak</span>`);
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

// ---------- which way in

const route = params.has('play') ? 'play' : Object.keys(LOAD).find((id) => params.has(id));
if (route === 'play') {
  void drive(null);
} else if (route) {
  const { start } = await LOAD[route]();
  start(params);
  home.remove();
} else {
  showPage();
  addEventListener('pageshow', (e) => e.persisted && location.reload()); // back from a game: today's state afresh
}
