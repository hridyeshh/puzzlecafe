// How a great star ends, watched from a quarter of a light year off with the clock run on: thousands of years in ten
// seconds, a held breath, the flash, the hundred days it outshines a galaxy, its fading (half as bright every 77 days, as
// cobalt turns to iron), and the wreck that flies out past the ship. Pure: space.ts plays it.
const [DAY, YEAR, SUN_R] = [86_400, 31_557_600, 695_700_000];
export const AWAY = 0.25 * 9.4607e15; // m: near enough to see it grow, far enough to live
export const BLAST = 9e6; // m/s: how fast the outside of it flies
export const LAST = 300 * YEAR; // s after which the ship goes in to see what is left

const smooth = (k: number) => {
  const x = Math.max(0, Math.min(1, k));
  return x * x * (3 - 2 * x);
};
/** `t` s after its heart gave way: how bright it is (Suns), how warm its face (K) and how wide (m), and how wide the wreck is (m). */
export function after(t: number) {
  const d = Math.max(0.02, t / DAY);
  const warm = Math.max(5600, Math.min(60_000, 26_000 * d ** -0.6));
  const over = 1 / (1 + Math.exp((d - 105) / 6)); // the gas goes clear when it is cool enough, in a few days
  const light = 2.5e9 * Math.exp(-d / 3) + 1e9 * over + 1.3e8 * Math.exp(-Math.max(0, d - 100) / 111.3) * (1 - over);
  return { light, warm, face: Math.sqrt(light) * (5772 / warm) ** 2 * SUN_R * Math.min(1, d / 0.3) ** 0.5, wide: BLAST * t };
}
/** Whether a star of so many Suns' weight ends like this. */
export const bursts = (suns: number) => suns > 8;
/** About how many years it has left: a red one next to none, as stars go. */
export const yearsLeft = (warm: number, n: number) => (warm < 4600 ? 40_000 + (n % 60) * 1000 : 400_000 + (n % 900) * 5000);

type Act = 'back' | 'years' | 'still' | 'burst' | 'in' | 'done';
const LONG: Record<Act, number> = { back: 5, years: 10, still: 3.4, burst: Infinity, in: 7, done: Infinity };
/** From `near` m off, back to where it is safe, and in the end to `end` m from what is left. */
export function createNova(o: { radius: number; warm: number; light: number; years: number; near: number; end: number }) {
  const s = {
    act: 'back' as Act,
    age: 0, // s of play in this act
    far: o.near, // m from it
    year: 0, // years gone by since the ship came
    t: -1, // s since its heart gave way; less than 0 before
    pace: 1, // s of its clock to one of play
    flash: 0, // 0–1: how much of the picture is white
    light: o.light, warm: o.warm, face: o.radius, wide: 0,
    /** `bias`: the clock, as the player has set it. */
    tick(dt: number, bias = 1) {
      s.age += dt;
      const k = s.age / LONG[s.act];
      if (s.act === 'back') s.far = o.near * (AWAY / o.near) ** smooth(k);
      if (s.act === 'years') {
        const was = s.year;
        s.year = o.years * smooth(k);
        s.pace = ((s.year - was) * YEAR) / dt;
        // It breathes, and coughs up dust that hides it: slowly, whatever the clock does.
        const swell = 0.6 * Math.sin(s.age * 2.1) + 0.4 * Math.sin(s.age * 3.7 + 1);
        s.face = o.radius * (1 + 0.09 * swell);
        s.warm = o.warm * (1 - 0.05 * swell);
      }
      if (s.act === 'still') [s.pace, s.face, s.warm] = [1, o.radius, o.warm];
      if (s.act === 'burst') {
        // The longer ago it is, the faster the clock can go: what there is to see takes as long as it is old.
        s.pace = Math.max(0.35 * DAY, s.t / 7) * bias;
        s.t = Math.min(LAST, s.t + s.pace * dt);
        s.year = o.years + s.t / YEAR;
        Object.assign(s, after(s.t));
        s.flash = s.age < 0.7 ? smooth(s.age / 0.7) : Math.exp(-(s.age - 0.7) / 1.6);
        if (s.t >= LAST) next('in');
      } else if (s.act === 'in') {
        s.pace = 1;
        s.flash = 0;
        s.far = AWAY * (o.end / AWAY) ** smooth(k);
      }
      if (s.age >= LONG[s.act]) next(({ back: 'years', years: 'still', still: 'burst', in: 'done' } as Partial<Record<Act, Act>>)[s.act] ?? s.act);
    },
  };
  function next(a: Act) {
    s.act = a;
    s.age = 0;
    if (a === 'burst') s.t = 0;
    if (a === 'done') s.far = o.end;
  }
  return s;
}
export type Nova = ReturnType<typeof createNova>;
