/**
 * PAFE, the adaptive fidelity engine: keeps a renderer's frame work under a headroom target by moving quality settings
 * ("knobs"). It gives up first what saves the most milliseconds for the least visible quality, and takes back first
 * what buys the most quality per millisecond once there is room.
 *
 * Pure: no DOM, no renderer, no clock, no randomness, nothing about any one game. The host measures every frame (its
 * interval and its CPU and GPU milliseconds), hands in one window about a second, and applies the levels it gets
 * back. The same windows always give the same levels, so it runs under node --test against a simulated device.
 *
 * Why headroom: a GPU kept just under the frame budget runs flat out, which is what heats a fanless laptop, and leaves
 * no room for a heavy frame, which then misses its refresh. Aiming the 95th-percentile work at ~70% of the budget
 * leaves room for both.
 */

export type Resource = 'gpu' | 'cpu';
export const RESOURCES: readonly Resource[] = ['gpu', 'cpu'];
const AT: Record<Resource, number> = { gpu: 0, cpu: 1 };

/** A quality setting with discrete levels, cheapest first. */
export interface Knob {
  id: string;
  /** What each level means to the host (a scale, a map size). */
  values: readonly number[];
  /** ms a frame each level adds on the reference device, per resource it loads; level 0 is the zero point. */
  cost: Partial<Record<Resource, readonly number[]>>;
  /** Perceived quality of each level, 1 = the reference image; the knobs' losses add up. */
  quality: readonly number[];
}

export interface Spec {
  knobs: readonly Knob[];
  /** ms a frame no knob changes, per resource, on the reference device. */
  base: Record<Resource, number>;
  /** Frame rates the display paces evenly, slowest first (e.g. [30, 60]). A slower rate is the last resort. */
  rates: readonly number[];
}

export interface Tuning {
  /** ρ: the share of the frame budget the p95 work aims for. */
  headroom: number;
  /** ms over the target before anything is shed, and under it before anything is added (the deadband). */
  over: number;
  under: number;
  /** ms under the target a shed or a promotion aims to land, inside the deadband. */
  land: number;
  /** s of headroom on every resource before anything is added. */
  calm: number;
  /** s a promotion is watched: overloaded within it, it is undone and its step banned. */
  verify: number;
  /** s an undone step is off limits, doubled each time it fails again, up to `banMax`. */
  ban: number;
  banMax: number;
  /** s overloaded with every knob at its floor before the frame rate drops. */
  stuck: number;
  /** Share of frames a resource may overrun the budget by itself before it counts as overloaded. */
  lateMax: number;
  /** Without a GPU timer: overloaded once the p95 frame interval is this far over the budget. */
  slack: number;
  /** ms more shed per ms·s of overload that persists (the integral), its cap, and its decay per window. */
  ki: number;
  integralMax: number;
  decay: number;
  /** How fast the device-speed estimate follows each window (0–1). */
  speedRate: number;
  /** How far one observed step moves a knob's learned cost toward what was seen (0–1). */
  learn: number;
}

export const TUNING: Tuning = {
  headroom: 0.7,
  over: 1,
  under: 1.5,
  land: 0.5,
  calm: 20,
  verify: 10,
  ban: 60,
  banMax: 600,
  stuck: 5,
  lateMax: 0.05,
  slack: 1.12,
  ki: 0.1,
  integralMax: 20,
  decay: 0.85,
  speedRate: 0.5,
  learn: 0.5,
};

const ON_TIME = 0.85; // the most of its time a frame may take and still be shown on time
/**
 * The headroom for the frames drawn in full when others are only echoes (echo.ts): the chip rests through those, so a drawn
 * one may take more of its time for the same heat.
 */
export const rested = (headroom: number, frames: number, drawn: number) => Math.min(Math.max(ON_TIME, headroom), (headroom * frames) / Math.max(1, drawn));

/** One window of telemetry, about a second. */
export interface Window {
  seconds: number;
  frames: number;
  /** p95 ms a frame per resource; gpu is null without a GPU timer. */
  load: Record<Resource, number | null>;
  /** Share of frames on which the resource by itself overran the frame budget. */
  late: Record<Resource, number>;
  /** p95 of the frame interval, ms. */
  interval: number;
  /** The OS reports serious or critical pressure (heat, mostly). */
  pressure: boolean;
}

/** Nearest-rank percentile, p in (0, 1]. */
export function percentile(xs: readonly number[], p: number): number {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1))];
}

/** A window from one second's frames: intervals, CPU ms and GPU ms (empty without a timer), all in ms. */
export function summarize(seconds: number, intervals: readonly number[], cpu: readonly number[], gpu: readonly number[], budget: number, pressure: boolean): Window {
  const late = (xs: readonly number[]) => (xs.length ? xs.filter((x) => x > budget).length / xs.length : 0);
  return {
    seconds,
    frames: intervals.length,
    load: { gpu: gpu.length ? percentile(gpu, 0.95) : null, cpu: percentile(cpu, 0.95) },
    late: { gpu: late(gpu), cpu: late(cpu) },
    interval: percentile(intervals, 0.95),
    pressure,
  };
}

/** The engine's memory between windows. `step` updates it in place. */
export interface State {
  /** s since the start, and windows with frames in them. */
  t: number;
  windows: number;
  levels: number[];
  /** Index into the spec's rates. */
  rate: number;
  min: number[];
  max: number[];
  maxRate: number;
  /** Measured over predicted work per resource: the device's speed, the scene's weight and the chip's heat in one. */
  speed: Record<Resource, number>;
  /** Learned correction of each knob's cost, [knob][gpu, cpu]: the profile is one device, this is this one. */
  mult: number[][];
  integral: Record<Resource, number>;
  /** s with headroom on every resource. */
  calm: number;
  /** s overloaded with nothing left to shed. */
  stuck: number;
  /** The promotion being watched; knob -1 is the frame rate. */
  up: { knob: number; from: number; at: number } | null;
  /** Up-steps off limits, by `knob:from`. */
  bans: Record<string, { until: number; hold: number }>;
  /** The last change, kept for two windows to learn what it really cost. */
  change: { windows: number; before: Record<Resource, number | null>; predicted: Record<Resource, number>; knobs: number[] } | null;
}

export function createState(
  spec: Spec,
  o: { levels: readonly number[]; min?: readonly number[]; max?: readonly number[]; rate?: number; maxRate?: number; speed?: Partial<Record<Resource, number>>; mult?: readonly (readonly number[])[] },
): State {
  const n = spec.knobs.length;
  const min = o.min ? [...o.min] : Array.from({ length: n }, () => 0);
  const max = o.max ? [...o.max] : spec.knobs.map((k) => k.values.length - 1);
  const maxRate = o.maxRate ?? spec.rates.length - 1;
  return {
    t: 0,
    windows: 0,
    levels: o.levels.map((l, i) => Math.min(max[i], Math.max(min[i], Math.round(l)))),
    rate: Math.min(maxRate, Math.max(0, Math.round(o.rate ?? maxRate))),
    min,
    max,
    maxRate,
    speed: { gpu: o.speed?.gpu ?? 1, cpu: o.speed?.cpu ?? 1 },
    mult: spec.knobs.map((_, i) => (o.mult?.[i]?.length === 2 ? [...o.mult[i]] : [1, 1])),
    integral: { gpu: 0, cpu: 0 },
    calm: 0,
    stuck: 0,
    up: null,
    bans: {},
    change: null,
  };
}

/** ms a frame moving knob i from level `from` to `to` adds on `res`, on this device. */
function stepCost(spec: Spec, s: State, i: number, res: Resource, from: number, to: number): number {
  const c = spec.knobs[i].cost[res];
  return c ? (c[to] - c[from]) * s.mult[i][AT[res]] * s.speed[res] : 0;
}

/** The work the profile predicts on `res` at the current levels, before the speed estimate scales it. */
function reference(spec: Spec, s: State, res: Resource): number {
  let ms = spec.base[res];
  spec.knobs.forEach((k, i) => {
    const c = k.cost[res];
    if (c) ms += c[s.levels[i]] * s.mult[i][AT[res]];
  });
  return ms;
}

const loads = (k: Knob) => RESOURCES.filter((r) => k.cost[r]);
const fmt = (k: Knob, l: number) => String(k.values[l]);

/**
 * Take in one window and move the knobs. Returns what it did, one line per change, for logs and overlays.
 * Overloaded: shed until the predicted work lands just under the target, cheapest quality per ms first, on the
 * overloaded resource only (a CPU-bound frame gains nothing from fewer pixels). In the deadband: hold. With room on
 * every resource for `calm` s: add the one step that buys the most quality per ms and fits, then watch it.
 */
export function step(spec: Spec, s: State, w: Window, k: Tuning = TUNING): string[] {
  const actions: string[] = [];
  s.t += w.seconds;
  if (w.frames === 0) return actions; // nothing drawn (a menu over the scene): hold
  const budget = 1000 / spec.rates[s.rate];
  const target = k.headroom * budget;

  // Learn from the change two windows back (the window right after it pays for new render targets and is skipped).
  if (s.change && ++s.change.windows >= 2) {
    learn(spec, s, w, k);
    s.change = null;
  }
  if (!s.change) {
    for (const res of RESOURCES) {
      const measured = w.load[res];
      const ref = reference(spec, s, res);
      // The first window sets it outright: started from the reference's 1, a slower device would be under-predicted
      // and everything shed at once.
      if (measured !== null && ref > 0) s.speed[res] += (measured / ref - s.speed[res]) * (s.windows === 0 ? 1 : k.speedRate);
    }
  }
  s.windows++;
  // Nor is that window judged: its one-off cost would shed again for work already gone (a soak shed five more scale
  // steps in the second after its first shed, with the CPU's p95 at 27 ms from the new render targets).
  if (s.change?.windows === 1) return actions;

  // Each resource: overloaded, calm (clear room) or neither.
  const excess: Record<Resource, number> = { gpu: 0, cpu: 0 };
  const over: Record<Resource, boolean> = { gpu: false, cpu: false };
  const calm: Record<Resource, boolean> = { gpu: false, cpu: false };
  for (const res of RESOURCES) {
    const measured = w.load[res];
    if (measured === null) {
      // No timer: the frame interval says only that frames are late, never how much room is left. Late frames while
      // the CPU overruns are the CPU's.
      const cpu = w.load.cpu;
      over[res] = w.interval > budget * k.slack && !(cpu !== null && cpu > budget);
      calm[res] = w.interval <= budget * 1.02;
      continue;
    }
    const e = measured - target;
    excess[res] = Math.max(0, e);
    over[res] = e > k.over || w.late[res] > k.lateMax;
    calm[res] = e < -k.under && w.late[res] === 0;
  }
  if (w.pressure) {
    // The OS says the device is strained (heat, mostly): the heavier resource sheds a little each window, even
    // inside its target, until the pressure lifts.
    const heavier = w.load.gpu === null || w.load.gpu >= (w.load.cpu ?? 0) ? 'gpu' : 'cpu';
    over[heavier] = true;
    calm.gpu = calm.cpu = false;
  }

  // A promotion that overloads its resources within `verify` s is undone, and that step banned for a while.
  if (s.up) {
    const knob = s.up.knob;
    const watched = knob < 0 ? RESOURCES : loads(spec.knobs[knob]);
    if (s.t - s.up.at <= k.verify && watched.some((r) => over[r])) {
      const key = `${knob}:${s.up.from}`;
      const hold = s.bans[key] ? Math.min(k.banMax, s.bans[key].hold * 2) : k.ban;
      s.bans[key] = { until: s.t + hold, hold };
      if (knob < 0) {
        actions.push(`undo rate ${spec.rates[s.rate]}→${spec.rates[s.up.from]} (ban ${hold} s)`);
        s.rate = s.up.from;
        s.integral = { gpu: 0, cpu: 0 };
      } else {
        const from = s.levels[knob];
        const predicted = { gpu: stepCost(spec, s, knob, 'gpu', from, s.up.from), cpu: stepCost(spec, s, knob, 'cpu', from, s.up.from) };
        s.change = { windows: 0, before: { ...w.load }, predicted, knobs: [knob] };
        s.levels[knob] = s.up.from;
        actions.push(`undo ${spec.knobs[knob].id} ${fmt(spec.knobs[knob], from)}→${fmt(spec.knobs[knob], s.up.from)} (ban ${hold} s)`);
      }
      s.up = null;
      s.calm = 0;
      return actions;
    }
    if (s.t - s.up.at > k.verify) {
      delete s.bans[`${knob}:${s.up.from}`]; // it held: a later failure starts from the shortest ban again
      s.up = null;
    }
  }

  if (RESOURCES.some((r) => over[r])) {
    s.calm = 0;
    const need: Record<Resource, number> = { gpu: 0, cpu: 0 };
    for (const res of RESOURCES) {
      if (!over[res]) continue;
      if (w.load[res] === null) {
        need[res] = Infinity; // how much is unknown: one step a window, as a probe
        continue;
      }
      need[res] = excess[res] + k.land + k.ki * s.integral[res]; // the integral counts only overload that persisted
      s.integral[res] = Math.min(k.integralMax, s.integral[res] + excess[res] * w.seconds);
    }
    // Frames actually missed, not just short of headroom: only that can cost the frame rate.
    const late = RESOURCES.some((r) => over[r] && (w.late[r] > k.lateMax || (w.load[r] ?? w.interval) > budget));
    if (shed(spec, s, w, need, actions) || !late) s.stuck = 0;
    else if ((s.stuck += w.seconds) >= k.stuck && s.rate > 0) {
      // Every knob that could help is at its floor and frames still miss their refresh: a slower, even frame rate.
      actions.push(`rate ${spec.rates[s.rate]}→${spec.rates[s.rate - 1]}`);
      s.rate--;
      s.stuck = 0;
      s.integral = { gpu: 0, cpu: 0 };
    }
    return actions;
  }

  s.stuck = 0;
  for (const res of RESOURCES) s.integral[res] *= k.decay;
  if (!RESOURCES.every((r) => calm[r])) {
    s.calm = 0; // in the deadband: hold, so nothing pulses
    return actions;
  }
  s.calm += w.seconds;
  if (s.calm >= k.calm && !s.up) promote(spec, s, w, k, target, actions);
  return actions;
}

/** Shed steps, least quality lost per ms saved first, until every overloaded resource's need is met. */
function shed(spec: Spec, s: State, w: Window, need: Record<Resource, number>, actions: string[]): boolean {
  const predicted = { gpu: 0, cpu: 0 };
  const changed: number[] = [];
  const probing = RESOURCES.some((r) => need[r] === Infinity);
  for (;;) {
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < spec.knobs.length; i++) {
      const l = s.levels[i];
      if (l <= s.min[i]) continue;
      let helps = 0;
      for (const res of RESOURCES) if (need[res] > 0) helps += Math.min(need[res], -stepCost(spec, s, i, res, l, l - 1));
      if (helps <= 0) continue;
      const score = (spec.knobs[i].quality[l] - spec.knobs[i].quality[l - 1]) / helps;
      if (score < bestScore) [best, bestScore] = [i, score];
    }
    if (best < 0) break;
    const l = s.levels[best];
    for (const res of RESOURCES) {
      const saved = -stepCost(spec, s, best, res, l, l - 1);
      predicted[res] -= saved;
      need[res] -= saved;
    }
    s.levels[best] = l - 1;
    if (!changed.includes(best)) changed.push(best);
    const knob = spec.knobs[best];
    actions.push(`shed ${knob.id} ${fmt(knob, l)}→${fmt(knob, l - 1)}`);
    if (probing || RESOURCES.every((r) => need[r] <= 0)) break;
  }
  if (changed.length) s.change = { windows: 0, before: { ...w.load }, predicted, knobs: changed };
  return changed.length > 0;
}

/** Add the one step that buys the most quality per ms of budget and is predicted to land under the target. */
function promote(spec: Spec, s: State, w: Window, k: Tuning, target: number, actions: string[]) {
  // The frame rate first: smoothness is worth more than any picture setting, and a faster rate costs no more work a
  // frame. While it is down, room is kept for it rather than spent on knobs.
  if (s.rate < s.maxRate) {
    const ban = s.bans[`-1:${s.rate}`];
    const next = k.headroom * (1000 / spec.rates[s.rate + 1]) - k.land;
    if ((!ban || s.t >= ban.until) && RESOURCES.every((r) => w.load[r] !== null && w.load[r]! <= next)) {
      actions.push(`rate ${spec.rates[s.rate]}→${spec.rates[s.rate + 1]}`);
      s.up = { knob: -1, from: s.rate, at: s.t };
      s.rate++;
      s.calm /= 2;
    }
    return;
  }
  let best = -1;
  let bestValue = 0;
  let bestCost = { gpu: 0, cpu: 0 };
  for (let i = 0; i < spec.knobs.length; i++) {
    const l = s.levels[i];
    if (l >= s.max[i]) continue;
    const ban = s.bans[`${i}:${l}`];
    if (ban && s.t < ban.until) continue;
    const gain = spec.knobs[i].quality[l + 1] - spec.knobs[i].quality[l];
    if (gain <= 0) continue;
    let fits = true;
    let share = 0;
    const cost = { gpu: 0, cpu: 0 };
    for (const res of loads(spec.knobs[i])) {
      cost[res] = stepCost(spec, s, i, res, l, l + 1);
      share += cost[res] / target;
      const measured = w.load[res];
      if (measured !== null && measured + cost[res] > target - k.land) fits = false; // no timer: a probe, watched
    }
    const value = gain / Math.max(share, 1e-6);
    if (fits && value > bestValue) [best, bestValue, bestCost] = [i, value, cost];
  }
  if (best < 0) return;
  const knob = spec.knobs[best];
  const l = s.levels[best];
  actions.push(`add ${knob.id} ${fmt(knob, l)}→${fmt(knob, l + 1)}`);
  s.change = { windows: 0, before: { ...w.load }, predicted: bestCost, knobs: [best] };
  s.up = { knob: best, from: l, at: s.t };
  s.levels[best] = l + 1;
  s.calm /= 2;
}

/**
 * Move a changed knob's learned cost toward what the change was seen to do. Only single-knob changes teach (several at
 * once cannot be told apart), and not when the scene moved the other way.
 */
function learn(spec: Spec, s: State, w: Window, k: Tuning) {
  const c = s.change!;
  if (c.knobs.length !== 1) return;
  for (const res of RESOURCES) {
    const before = c.before[res];
    const now = w.load[res];
    if (before === null || now === null || Math.abs(c.predicted[res]) < 0.3) continue;
    const ratio = (now - before) / c.predicted[res];
    if (!(ratio > 0)) continue;
    const i = c.knobs[0];
    if (spec.knobs[i].cost[res]) s.mult[i][AT[res]] = Math.min(4, Math.max(0.25, s.mult[i][AT[res]] * Math.min(2, Math.max(0.5, ratio)) ** k.learn));
  }
}

// ---------- calibration across visits

/** What a device settled on, kept between visits. */
export interface Calibration {
  /** Visits folded in. */
  n: number;
  levels: number[];
  rate: number;
  speed: Record<Resource, number>;
  mult: number[][];
}

/** Each knob's median level over a run of windows (the last minute of a session). */
export function settled(history: readonly (readonly number[])[]): number[] {
  if (history.length === 0) return [];
  return history[0].map((_, i) => percentile(history.map((h) => h[i]), 0.5));
}

/**
 * Fold one visit's settled state into what the device has learned: a Robbins–Monro step 1/(n+1), never below `floor`,
 * so the first visit counts in full and later ones still follow a hotter room or a browser update.
 */
export function calibrate(old: Calibration | null, now: Omit<Calibration, 'n'>, floor = 0.15): Calibration {
  if (!old || old.levels.length !== now.levels.length) return { ...now, n: 1 };
  const g = Math.max(1 / (old.n + 1), floor);
  const mix = (a: number, b: number) => a + (b - a) * g;
  return {
    n: old.n + 1,
    levels: old.levels.map((v, i) => mix(v, now.levels[i])),
    rate: mix(old.rate, now.rate),
    speed: { gpu: mix(old.speed.gpu, now.speed.gpu), cpu: mix(old.speed.cpu, now.speed.cpu) },
    mult: now.mult,
  };
}
