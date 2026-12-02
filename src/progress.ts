// What this browser has played: one summary per daily puzzle per day, written by each game, read by the front page
// (greeting, card states, streak, the week). Until accounts (Phase 7) this is "signed in". Each game keeps its own
// detailed save besides; this is only what the page needs.

// seconds spent, solved, the level played; late: first played after its day (it shows in the calendars, never in the streak)
export type Entry = { s: number; done?: true; level?: string; late?: true };
export type Log = Record<string, Record<string, Entry>>; // 'YYYY-MM-DD' (local) → game id → entry

const KEY = 'puzzlecafe.days';

/** The first day of the dailies on the live site: every game's calendar starts here. */
export const LAUNCH = '2026-12-01';

/** The local date as YYYY-MM-DD. */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "Saturday, 28 November" */
export function dayName(d: Date): string {
  return `${d.toLocaleDateString('en-GB', { weekday: 'long' })}, ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
}

/** "YYYY-MM-DD" (a topic's day, a link's) as a local Date. */
export const dayOf = (key: string) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));

/** A setting kept in localStorage, where storage allows: kept(key) reads, kept(key, value) writes, kept(key, null)
 * forgets. */
export function kept(key: string, value?: string | null): string | null {
  try {
    if (value === null) localStorage.removeItem(key);
    else if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return null; // no storage: the default
  }
}

/** The log as the backend last confirmed it (account.ts): what changed since is what the next sync sends. */
export const SYNCED = 'puzzlecafe.synced';

export function readLog(key = KEY): Log {
  try {
    const log = JSON.parse(localStorage.getItem(key) ?? '{}');
    return log && typeof log === 'object' ? log : {};
  } catch {
    return {}; // no storage, or not ours: a first visit
  }
}

export function writeLog(log: Log, key = KEY) {
  try {
    localStorage.setItem(key, JSON.stringify(log));
  } catch {
    // no storage: nothing kept
  }
}

/** A solved day never un-solves (the backend keeps the same rule); otherwise the latest entry wins. An entry first
 * written after its day is late, and stays late. */
export function record(game: string, day: string, entry: Entry) {
  const log = readLog(), was = log[day]?.[game];
  if (was?.done && !entry.done) return;
  const late = was ? was.late : day < dayKey(new Date());
  (log[day] ??= {})[game] = late ? { ...entry, late: true } : entry;
  writeLog(log);
}

/** The entries of log that base lacks or differs on, field by field (key order differs between browser and server).
 * Entries only in base are not returned: nothing is ever deleted. */
export function changedDays(base: Log, log: Log): Log {
  const out: Log = {};
  for (const [day, games] of Object.entries(log)) {
    for (const [game, e] of Object.entries(games)) {
      const b = base[day]?.[game];
      if (!b || b.s !== e.s || !b.done !== !e.done || !b.late !== !e.late || (b.level ?? '') !== (e.level ?? '')) (out[day] ??= {})[game] = e;
    }
  }
  return out;
}

/** How many dailies were solved on a day. */
export function solvedOn(log: Log, day: string): number {
  return Object.values(log[day] ?? {}).filter((e) => e.done).length;
}

/** Days in a row with a daily solved on its day (late ones don't count), ending today, or yesterday while today has none
 * yet. */
export function streak(log: Log, today: Date): number {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const onTime = (day: string) => Object.values(log[day] ?? {}).some((e) => e.done && !e.late);
  if (!onTime(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (onTime(dayKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
