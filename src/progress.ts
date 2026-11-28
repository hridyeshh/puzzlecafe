// What this browser has played: one summary per daily puzzle per day, written by each game, read by the front page
// (greeting, card states, streak, the week). Until accounts (Phase 7) this is "signed in". Each game keeps its own
// detailed save besides; this is only what the page needs.

export type Entry = { s: number; done?: true; level?: string }; // seconds spent, solved, the level played
export type Log = Record<string, Record<string, Entry>>; // 'YYYY-MM-DD' (local) → game id → entry

const KEY = 'puzzlecafe.days';

/** The local date as YYYY-MM-DD. */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "Saturday, 28 November" */
export function dayName(d: Date): string {
  return `${d.toLocaleDateString('en-GB', { weekday: 'long' })}, ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
}

export function readLog(): Log {
  try {
    const log = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return log && typeof log === 'object' ? log : {};
  } catch {
    return {}; // no storage, or not ours: a first visit
  }
}

export function record(game: string, day: string, entry: Entry) {
  const log = readLog();
  (log[day] ??= {})[game] = entry;
  try {
    localStorage.setItem(KEY, JSON.stringify(log));
  } catch {
    // no storage: nothing kept
  }
}

/** How many dailies were solved on a day. */
export function solvedOn(log: Log, day: string): number {
  return Object.values(log[day] ?? {}).filter((e) => e.done).length;
}

/** Days in a row with a solved daily, ending today, or yesterday while today has none yet. */
export function streak(log: Log, today: Date): number {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!solvedOn(log, dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (solvedOn(log, dayKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
