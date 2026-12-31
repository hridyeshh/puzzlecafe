// Past the end of the fall: shelves without end, in four directions. Three are space, the fourth is time. What you see is a
// slice of it, as any place is a slice of its own history: turn the slice, so that the way along a shelf runs through its hours
// instead of its width, and everything that stays put is drawn out long, day after day. Pure: tesseract.ts draws it, space.ts
// has the hands. Lengths are metres; an hour is a metre of the fourth.

export const CELL = 6; // m from one shelf to the next, every way
/** Half of a shelf's width and height, and half its depth. */
export const [WIDE, TALL, THICK] = [1.75, 2.1, 0.2];
export const DAY = 24;
const YEAR = 8766; // h
const LONGEST = 90; // how far a slice turned all the way into time draws things out: 1 would be not turned, and no end a quarter turn
const NEAR = 2.75; // m from a shelf: where you hang while its hours go by

/** A place you have been. */
export interface Shelf {
  name: string;
  note: string;
  day: string; // when it was found, 'YYYY-MM-DD'
  hour?: number; // of that day, if it is known
  x: number;
  z: number;
}
/** One shelf of them all: across the way to z (`face` 0) or to x (1), on the far side of cell (i, j, k). */
export interface Wall { i: number; j: number; k: number; face: 0 | 1 }

export const middle = ({ i, j, k, face }: Wall): [number, number, number] => [(i + face * 0.5) * CELL, j * CELL, (k + (1 - face) * 0.5) * CELL];
const mod = (a: number, n: number) => ((a % n) + n) % n;
/** Which of `n` places stands at a shelf: in the order they were found along x, and none beside itself. The one first faced is the first. */
export function placeAt({ i, j, k, face }: Wall, n: number): number {
  const step = Math.max(1, Math.round(Math.sqrt(n)));
  return mod(i + j * step + (k + 1) * Math.max(1, Math.round(n * 0.62)) + face * Math.max(1, n >> 1), n);
}
/** 0 up to 1, the same for the same numbers. */
export function luck(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
}

export const SEASONS = ['winter', 'spring', 'summer', 'autumn'] as const;
/** What time it is on a shelf, `w` hours on from when its place was found. */
export function moment(s: Shelf, w: number) {
  const [y, m, d] = s.day.split('-').map(Number);
  const found = s.hour ?? luck(Math.round(s.x), Math.round(s.z)) * 24;
  const date = new Date(Date.UTC(y, m - 1, d) + (found + w) * 3.6e6);
  const hour = mod(found + w, 24);
  const year = mod((date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / 3.6e6 / YEAR, 1);
  return { date, hour, year, season: SEASONS[Math.floor(((date.getUTCMonth() + 1) % 12) / 3)] };
}

type RGB = [number, number, number];
const smooth = (a: number, b: number, v: number) => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const blend = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** The light outside at an hour (0–24) and a time of year (0–1): how high the sun is (−1–1), and the colour overhead, along the edge of the land and on it. */
export function outside(hour: number, year: number): { high: number; above: RGB; edge: RGB; land: RGB } {
  const high = 0.92 * Math.cos(((hour - 12) / 12) * Math.PI) + 0.14 * Math.cos((year - 0.47) * 2 * Math.PI);
  const day = smooth(-0.12, 0.42, high);
  const low = Math.exp(-(((high - 0.03) / 0.17) ** 2)); // the sun about the edge
  const above = blend(blend([0.012, 0.022, 0.07], [0.3, 0.56, 1.05], day), [0.42, 0.24, 0.5], low * 0.6);
  const edge = blend(blend([0.03, 0.045, 0.11], [0.95, 1.02, 1.08], day), [1.9, 0.68, 0.2], low * 0.85);
  // The land by season: bare and white, then green, then gold, then red.
  const q = mod(year * 4 + 0.35, 4);
  const tints: RGB[] = [[0.86, 0.9, 0.98], [0.3, 0.5, 0.16], [0.52, 0.5, 0.18], [0.66, 0.3, 0.1]];
  const tint = blend(tints[Math.floor(q)], tints[(Math.floor(q) + 1) % 4], smooth(0.7, 1, q % 1));
  const lit = blend(blend([0.03, 0.04, 0.09], [0.8, 0.8, 0.76], day), [1.0, 0.5, 0.26], low * 0.6);
  return { high, above, edge, land: [tint[0] * lit[0], tint[1] * lit[1], tint[2] * lit[2]] };
}

interface Hands {
  ahead: number;
  side: number; // to the right
  rise: number;
  time: number; // −1 earlier, 1 later
  fast: boolean;
  yaw: number; // to the left
  pitch: number; // up
  push: boolean;
}
export const STILL: Hands = { ahead: 0, side: 0, rise: 0, time: 0, fast: false, yaw: 0, pitch: 0, push: false };

export function createFourth(places: number, years = 2) {
  const s = {
    at: [0, 0, 0] as [number, number, number],
    w: Math.max(2, years) * YEAR, // h from when each place was found: it comes in from as far on as it has got late at home
    yaw: 0, // 0 looks along −z; to the left is more
    pitch: 0,
    /** 0: the slice is space alone. 1: turned into time as far as it goes. */
    fold: 1,
    stretch: LONGEST, // how far out things that stay put are drawn, along the shelf
    sine: 1, // hours for a metre along the shelf
    along: 0 as 0 | 2, // which way of the three is the one that turns: x or z
    later: 1 as 1 | -1, // and which way along it is later: always to the right of who faces the shelf
    wall: { i: 0, j: 0, k: -1, face: 0 } as Wall | null, // the shelf faced
    place: 0,
    swing: 0.8, // the eye turned along the hours while they go by
    pushing: false,
    push: 0, // 0–1: how far out the book is
    arriving: true,
  };
  let speed = 0; // h/s
  let held = 0; // s the hours have been let run
  let idle = 0; // s since a hand moved it
  const v = [0, 0, 0];

  function face() {
    let best = 0.35;
    s.wall = null;
    const [c, si] = [Math.cos(s.pitch), Math.sin(s.pitch)];
    const nose = [-Math.sin(s.yaw) * c, si, -Math.cos(s.yaw) * c];
    const [ci, cj, ck] = s.at.map((x) => Math.round(x / CELL));
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++)
        for (let k = ck - 1; k <= ck + 1; k++)
          for (const f of [0, 1] as const) {
            const wall = { i, j, k, face: f };
            const d = middle(wall).map((x, a) => x - s.at[a]);
            const r = Math.hypot(...d);
            const across = Math.abs(nose[f ? 0 : 2]); // face on, not along it
            const good = (d[0] * nose[0] + d[1] * nose[1] + d[2] * nose[2]) / r - r * 0.05 - (across < 0.5 ? 1 : 0);
            if (r < 8 && good > best) [best, s.wall] = [good, wall];
          }
    if (!s.wall) return;
    s.place = placeAt(s.wall, places);
    const a = s.wall.face ? 0 : 2;
    const from = Math.sign(s.at[a] - middle(s.wall)[a]) || 1; // the side it is seen from
    s.along = s.wall.face ? 2 : 0;
    s.later = (s.wall.face ? -from : from) as 1 | -1;
  }

  return Object.assign(s, {
    tick(dt: number, h: Hands) {
      if (s.pushing) h = STILL;
      if (h.push && s.wall && !s.arriving) s.pushing = true;

      // The fourth way: slow at first, then days and then weeks to the second.
      if (s.arriving) {
        s.w *= Math.exp(-dt * 1.55);
        speed = -s.w * 1.55;
        if (s.w < 0.05) [s.arriving, s.w, speed] = [false, 0, 0];
      } else {
        held = h.time && s.wall ? held + dt : 0;
        const want = held ? h.time * Math.min(288, 2.2 * Math.exp(held * 0.95)) * (h.fast ? 5 : 1) : 0;
        speed += (want - speed) * (1 - Math.exp(-dt * (held ? 6 : 4)));
        if (!held && Math.abs(speed) < 0.3) speed = 0;
        s.w += speed * dt;
      }
      const go = s.arriving ? s.w > 5 : held > 0.12 || Math.abs(speed) > 5;
      s.fold = Math.max(0, Math.min(1, s.fold + (go ? dt / 1.1 : -dt / 1.5)));
      const eased = s.fold * s.fold * (3 - 2 * s.fold);
      s.stretch = LONGEST ** eased;
      s.sine = Math.sqrt(1 - 1 / s.stretch ** 2);
      const swing = eased * -0.86 * (speed < 0 ? -1 : 1);
      if (go || !s.fold) s.swing += (swing - s.swing) * (1 - Math.exp(-dt * 2.6));
      else s.swing *= Math.exp(-dt * 2.6);

      // The other three.
      s.yaw += h.yaw * 1.5 * dt;
      s.pitch = Math.max(-1.35, Math.min(1.35, s.pitch + h.pitch * 1.2 * dt));
      const yaw = s.yaw + s.swing;
      const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(s.pitch), Math.cos(s.pitch)];
      const fast = h.fast ? 11 : 4.6;
      const want = [(-sy * cp * h.ahead + cy * h.side) * fast, (sp * h.ahead + h.rise) * fast, (-cy * cp * h.ahead - sy * h.side) * fast];
      for (let a = 0; a < 3; a++) {
        v[a] += (want[a] - v[a]) * (1 - Math.exp(-dt * 2.4));
        if (a === s.along) {
          s.at[a] += (v[a] / s.stretch) * dt;
          s.w += s.later * v[a] * s.sine * dt;
        } else s.at[a] += v[a] * dt;
      }
      if (s.fold < 0.02 && !s.pushing) face();
      idle = h.ahead || h.side || h.rise || h.yaw || h.pitch ? 0 : idle + dt;
      const busy = s.fold > 0.02 || s.pushing;
      if (s.wall && (busy || idle > 0.5)) {
        // Drawn up before the shelf whose hours these are, and turned to it; let be, it drifts there by itself.
        const m = middle(s.wall);
        const n = s.wall.face ? 0 : 2;
        const from = Math.sign(s.at[n] - m[n]) || 1;
        const k = 1 - Math.exp(-dt * (s.pushing ? 3.4 : busy ? 2.2 : 1.1));
        s.at[s.along] += (m[s.along] - s.at[s.along]) * k;
        s.at[1] += (m[1] - s.at[1]) * k;
        s.at[n] += (m[n] + from * (NEAR - 1.9 * smooth(0.35, 1, s.push)) - s.at[n]) * k;
        const to = n === 2 ? (from > 0 ? 0 : Math.PI) : from > 0 ? Math.PI / 2 : -Math.PI / 2;
        s.yaw += Math.atan2(Math.sin(to - s.yaw), Math.cos(to - s.yaw)) * k;
        s.pitch -= s.pitch * k;
      }
      if (s.pushing && s.fold < 0.05) s.push = Math.min(1, s.push + dt / 3);

      // Not through a shelf.
      const cell = s.at.map((x) => Math.round(x / CELL));
      for (const f of [0, 1] as const) {
        const [n, a] = f ? [0, 2] : [2, 0];
        const plane = (Math.floor(s.at[n] / CELL) + 0.5) * CELL;
        const [dn, da, dy] = [s.at[n] - plane, Math.abs(s.at[a] - cell[a] * CELL) - WIDE, Math.abs(s.at[1] - cell[1] * CELL) - TALL];
        const gap = s.pushing ? 0.5 : 0.9;
        if (Math.abs(dn) >= gap || da >= 0.3 || dy >= 0.3) continue;
        const out = [gap - Math.abs(dn), 0.3 - da, 0.3 - dy];
        const least = out.indexOf(Math.min(...out));
        const b = [n, a, 1][least];
        // Along the shelves and into the end of another: round it, by the nearer way.
        if (b === s.along && b === n && want[n] * dn < -0.5) s.at[a] += (Math.sign(s.at[a] - cell[a] * CELL) || -1) * 3.4 * dt;
        s.at[b] += (Math.sign([dn, s.at[a] - cell[a] * CELL, s.at[1] - cell[1] * CELL][least]) || 1) * out[least];
        v[b] = 0;
      }
    },
    /** How fast the hours go by, h/s. */
    speed: () => speed,
  });
}
export type Fourth = ReturnType<typeof createFourth>;
