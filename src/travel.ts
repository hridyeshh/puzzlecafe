// The travel log: a stamp for each day's drive finished, and for each waterfall, pass, city, landmark, café and the like come upon on
// the way, and what is met by chance: balloons at dawn, a village fair at night, a race won against the train.
// Kept in this browser. What kind of place each day's drive ends at is here too, apart from the rest of it (today.ts), so
// that the front page can say it without loading the world.
import { dayOf, kept } from './progress.ts';

/** What a day's drive may end at. */
export type Goal = 'waterfall' | 'cafe' | 'pass' | 'lake' | 'city' | 'glacier';
export type Kind = Goal | 'airport' | 'launch' | 'balloons' | 'train' | 'fair' | 'island' | 'tunnel' | 'skyway' | 'landscape' | 'landmark' | 'salt' | 'space';
const ORDER: Goal[] = ['waterfall', 'cafe', 'pass', 'lake', 'city', 'glacier'];
export const A: Record<Kind, string> = { waterfall: 'a waterfall', cafe: 'a café', pass: 'a mountain pass', lake: 'a lake', city: 'a city', glacier: 'a glacier', airport: 'the airport', launch: 'the launch site', balloons: 'balloons at dawn', train: 'a race with the train', fair: 'a village fair', island: 'an island', tunnel: 'a tunnel under the sea', skyway: 'a skyway', landscape: 'a landscape', landmark: 'a landmark', salt: 'a salt flat', space: 'a world in space' };

/** Days since 1970 of a 'YYYY-MM-DD'. */
export function dayNumber(day: string): number {
  const d = dayOf(day);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}
export const todaysKind = (day: string): Goal => ORDER[dayNumber(day) % ORDER.length];

/** `kind` 'today' is a day's drive finished; the rest are places. */
export interface Stamp {
  kind: Kind | 'today';
  name: string;
  of?: string; // a landmark's own kind (world/landmarks.ts); of a world in space, what is said of it
  day: string; // when it was got, 'YYYY-MM-DD'
  x: number;
  z: number;
}
const KEY = 'puzzlecafe.travel';
const APART = 300; // m: nearer than this, two of a kind are one place (a river falls in steps)

export function stamps(): Stamp[] {
  try {
    const all: unknown = JSON.parse(kept(KEY) ?? '[]');
    return Array.isArray(all) ? all.filter((s): s is Stamp => typeof s?.name === 'string' && typeof s.kind === 'string' && typeof s.day === 'string' && Number.isFinite(s.x) && Number.isFinite(s.z)) : [];
  } catch {
    return []; // not a log: an empty one
  }
}

/** Has `log` this one already: that day's drive, or that place? */
export const has = (log: Stamp[], s: Stamp) => log.some((o) => o.kind === s.kind && (s.kind === 'today' ? o.day === s.day : s.kind === 'space' ? o.name === s.name : Math.hypot(o.x - s.x, o.z - s.z) < APART));

/** Put `s` in the log. False if it was there. */
export function stamp(s: Stamp): boolean {
  const log = stamps(); // read again each time: another tab may be driving too
  if (has(log, s)) return false;
  kept(KEY, JSON.stringify([...log, { ...s, x: Math.round(s.x), z: Math.round(s.z) }]));
  return true;
}
