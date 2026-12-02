// The account (Phase 7): every call to the backend lives here. /api is the site's own origin (Vite's proxy in dev,
// Vercel's rewrite to Railway live), so the session is a first-party HttpOnly cookie. Visitors never call: the site asks
// only when the hint (puzzlecafe.account, set at sign-in) is there.
import { type Log, SYNCED, changedDays, kept, readLog, writeLog } from './progress.ts';

export const GOOGLE_CLIENT_ID = '1091060907261-uee3ttlqgr8b8eajuk7p19iqbgk4p67i.apps.googleusercontent.com';
const HINT = 'puzzlecafe.account';
/** created: only at the sign-in that made the account (the site onboards it); never kept in the hint. */
export type Me = { email: string; name: string; created?: boolean };

/** The account as last seen at sign-in, or null. Only a hint: the cookie decides, and a 401 clears it. */
export function account(): Me | null {
  try {
    const me = JSON.parse(localStorage.getItem(HINT) ?? 'null');
    return me && typeof me.email === 'string' ? me : null;
  } catch {
    return null;
  }
}

function hint(me: Me | null) {
  try {
    if (me) localStorage.setItem(HINT, JSON.stringify(me));
    else localStorage.removeItem(HINT);
  } catch {
    // no storage: signed in for this page only
  }
}

/** Signed out or deleted: the hint, the synced copy and the log go, so the next person on this computer can't upload
 * them. ponytail: game boards (puzzlecafe.<game>.*) stay; they never upload. */
function forget() {
  hint(null);
  writeLog({});
  writeLog({}, SYNCED);
  kept(TZ, null);
}

function api(method: string, path: string, body?: unknown, keepalive = false): Promise<Response> {
  return fetch(`/api/v1${path}`, {
    method,
    keepalive,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function signIn(path: string, body: unknown): Promise<Me | null> {
  const r = await api('POST', path, body);
  if (!r.ok) return null;
  const me: Me = await r.json();
  hint({ email: me.email, name: me.name });
  return me;
}

/** Signs in with Google's ID token (from its button). */
export const googleSignIn = (credential: string) => signIn('/auth/google', { credential });

/** Redeems an emailed link's token. */
export const verifyLink = (token: string) => signIn('/auth/email/verify', { token });

/** Asks for a sign-in link; the status: 204 sent (the server never says whether the account exists), 400 a bad
 * address, 429 too many tries, 503 the email failed. */
export async function emailLink(email: string): Promise<number> {
  return (await api('POST', '/auth/email', { email })).status;
}

export async function signOut() {
  await api('POST', '/auth/logout').catch(() => {}); // offline: the cookie stays, but nothing here asks with it
  forget();
}

/** Deletes the account and every result kept with it; true once it's gone. */
export async function deleteAccount(): Promise<boolean> {
  const r = await api('DELETE', '/me');
  if (r.ok || r.status === 401) forget();
  return r.ok;
}

const changes = () => ({ days: changedDays(readLog(SYNCED), readLog()) });

/** Sends what changed since the last sync (on a first sign-in in this browser, everything) and keeps the merged log the
 * backend answers with. null when the session is gone (the hint goes too) or the network is. */
export async function sync(): Promise<Log | null> {
  const r = await api('POST', '/results', changes()).catch(() => null);
  if (r?.status === 401) hint(null);
  if (!r?.ok) return null;
  const { days } = (await r.json()) as { days: Log }, mine = readLog();
  for (const [day, games] of Object.entries(days)) { // a backend from before `late` drops it: keep ours
    for (const [game, e] of Object.entries(games)) if (mine[day]?.[game]?.late) e.late = true;
  }
  writeLog(days);
  writeLog(days, SYNCED);
  return days;
}

/** On a game's page: when the tab hides, send what changed; keepalive lets it outlive the page. A day's few entries fit
 * its 64 KB cap, and repeats are harmless, so nothing is marked as sent: the next front-page sync confirms it. */
export function watch() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && account()) void api('POST', '/results', changes(), true).catch(() => {});
  });
}

// ---------- Topic of the day (7.2) and stickynotes (7.3). Topics are for visitors too.

export type Link = { url: string; title: string; site: string };
export type Topic = {
  day: string; genre: string; genreName: string; title: string; lead: string; story: string[]; why: string[];
  image?: { url: string; width: number; height: number; caption: string; credit: string; page: string };
  readMore: Link; sources: Link[]; licence: string; minutes: number;
};

/** A day's topic (day: the reader's local day; no genre: the reader's genres in turn, or one at random), or the status:
 * 404 not written yet, 410 the day is over everywhere, 0 offline or no topics on this backend. */
export const topic = (day: string, genre = ''): Promise<Topic | number> =>
  api('GET', `/topic?day=${day}${genre ? `&genre=${encodeURIComponent(genre)}` : ''}`)
    .then((r) => (r.ok ? r.json() : r.status))
    .catch(() => 0);

/** Sends a topic to stickynotes, by the session or the morning email's token. status 200 (saved false: it was there
 * already), 409 not connected, 410 the day is over, 401 signed out, 503 stickynotes didn't answer, 0 offline. */
export async function makeNotes(body: { day: string; genre: string } | { token: string }): Promise<{ status: number; saved?: boolean }> {
  const r = await api('POST', '/notes', body).catch(() => null);
  if (r?.status === 401) hint(null);
  if (!r?.ok) return { status: r?.status ?? 0 };
  return { status: 200, saved: (await r.json()).saved };
}

/** stickynotes' consent page to send the browser to, or null (signed out, or stickynotes not set up). */
export const connectURL = (): Promise<string | null> =>
  api('GET', '/stickynotes/connect').then((r) => (r.ok ? r.json() : null)).then((o) => o?.url ?? null).catch(() => null);

/** Back from stickynotes with its one-time code: true once connected. */
export const connected = (code: string, state: string): Promise<boolean> =>
  api('POST', '/stickynotes/connect', { code, state }).then((r) => r.ok).catch(() => false);

export const disconnect = (): Promise<boolean> => api('DELETE', '/stickynotes').then((r) => r.ok).catch(() => false);

export type Settings = { genres: string[]; timeZone: string; morningEmail: boolean; emailHour: number; stickynotes: boolean };

/** The account's settings (GET /me), or with a change, saved and answered (PATCH /me); null if that failed. The answer
 * refreshes the hint, so a new name greets at once. */
export const settings = (change?: Partial<Settings & { name: string }>): Promise<(Me & Settings) | null> =>
  api(change ? 'PATCH' : 'GET', '/me', change)
    .then((r) => (r.ok ? r.json() : null))
    .then((me: (Me & Settings) | null) => {
      if (me) hint({ email: me.email, name: me.name });
      return me;
    })
    .catch(() => null);

let genreList: Promise<{ id: string; name: string }[]> | undefined;
/** The topic genres, fetched once per page (a failure isn't kept: the next call asks again). */
export function genres(): Promise<{ id: string; name: string }[]> {
  genreList ??= api('GET', '/genres').then((r) => (r.ok ? r.json() : Promise.reject(r.status)));
  return genreList.catch(() => ((genreList = undefined), []));
}

const TZ = 'puzzlecafe.tz';

/** Tells the backend this browser's time zone (a signed-in reader's day and email hour follow it), once per change. */
export function sendTimeZone() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (account() && kept(TZ) !== tz) void settings({ timeZone: tz }).then((me) => me && kept(TZ, tz));
}

declare const google: { accounts: { id: {
  initialize(o: { client_id: string; callback(r: { credential: string }): void }): void;
  renderButton(el: HTMLElement, o: Record<string, string>): void;
} } };
let gsi: Promise<void> | undefined;

/** Google's button in el; its script loads the first time. done gets the account, or null if the backend said no.
 * Rejects when the script can't load (blocked, offline). */
export async function showGoogle(el: HTMLElement, done: (me: Me | null) => void) {
  gsi ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => ok();
    s.onerror = fail;
    document.head.append(s);
  });
  await gsi;
  google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: async (r) => done(await googleSignIn(r.credential).catch(() => null)) });
  // As wide as the dialog's column (Google caps it at 400 px).
  google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: String(Math.min(400, el.clientWidth || 400)) });
}
