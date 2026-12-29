import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Spec, type State, type Window, rested, TUNING, calibrate, createState, percentile, settled, step, summarize } from './core.ts';

// A game like puzzlecafe on its reference device: render scale (GPU work ∝ r²), shadow map size (GPU, a little CPU),
// draw distance (CPU draw calls and GPU triangles).
const SCALES = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1];
const SPEC: Spec = {
  knobs: [
    { id: 'scale', values: SCALES, cost: { gpu: SCALES.map((r) => 8 * (r * r - 0.25)) }, quality: SCALES.map((r) => 1 - 0.4 * (1 - r) ** 1.5) },
    { id: 'shadows', values: [1024, 2048, 4096], cost: { gpu: [0, 0.6, 1.8], cpu: [0, 0.1, 0.2] }, quality: [0.9, 0.97, 1] },
    { id: 'far', values: [5, 6, 7], cost: { gpu: [0, 0.8, 1.7], cpu: [0, 1.2, 2.6] }, quality: [0.92, 0.97, 1] },
  ],
  base: { gpu: 4, cpu: 3 },
  rates: [30, 60],
};
const TOP = [10, 2, 2];

/** A simulated device: how much slower than the reference per resource, per knob, and over time (heat, scenes). */
interface Device {
  gpu: number;
  cpu: number;
  knobGpu?: number[];
  slow?: (t: number) => number;
  timer?: boolean;
}

function noise(seed: number) {
  let x = seed;
  return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * 0.06 - 0.03;
}

/** One window as the host would summarize it: p95 a little over the mean, vsync quantizing late frames. */
function measure(s: State, d: Device, jitter: () => number): Window {
  let gpu = SPEC.base.gpu;
  let cpu = SPEC.base.cpu;
  s.levels.forEach((l, i) => {
    gpu += (SPEC.knobs[i].cost.gpu?.[l] ?? 0) * (d.knobGpu?.[i] ?? 1);
    cpu += SPEC.knobs[i].cost.cpu?.[l] ?? 0;
  });
  const g95 = gpu * d.gpu * (d.slow?.(s.t) ?? 1) * (1.08 + jitter());
  const c95 = cpu * d.cpu * (1.08 + jitter());
  const budget = 1000 / SPEC.rates[s.rate];
  const worst = Math.max(g95, c95);
  return {
    seconds: 1,
    frames: 60,
    load: { gpu: d.timer === false ? null : g95, cpu: c95 },
    late: { gpu: g95 > budget ? 0.5 : 0, cpu: c95 > budget ? 0.5 : 0 },
    interval: worst <= budget ? budget : Math.ceil(worst / budget) * budget,
    pressure: false,
  };
}

function run(s: State, d: Device, seconds: number, seed = 7) {
  const jitter = noise(seed);
  const log: { t: number; levels: number[]; rate: number; gpu: number | null; cpu: number; actions: string[] }[] = [];
  for (let i = 0; i < seconds; i++) {
    const w = measure(s, d, jitter);
    const actions = step(SPEC, s, w);
    log.push({ t: s.t, levels: [...s.levels], rate: s.rate, gpu: w.load.gpu, cpu: w.load.cpu!, actions });
  }
  return log;
}

const target = TUNING.headroom * (1000 / 60);
const changes = (log: ReturnType<typeof run>) => log.reduce((n, e) => n + e.actions.length, 0);
const share = (xs: boolean[]) => xs.filter(Boolean).length / xs.length;

test('percentile and summarize', () => {
  assert.equal(percentile([5, 1, 3, 2, 4], 0.5), 3);
  assert.equal(percentile([5, 1, 3, 2, 4], 0.95), 5);
  assert.equal(percentile([], 0.95), 0);
  const w = summarize(1, [16, 17, 40], [5, 6, 20], [], 16.7, false);
  assert.equal(w.frames, 3);
  assert.equal(w.load.gpu, null);
  assert.equal(w.load.cpu, 20);
  assert.equal(w.interval, 40);
  assert.equal(w.late.cpu, 1 / 3);
});

test('a slower device sheds to the headroom target within seconds, then holds', () => {
  const s = createState(SPEC, { levels: TOP });
  const log = run(s, { gpu: 1.6, cpu: 1 }, 300);
  const settledLog = log.slice(10);
  assert.ok(share(settledLog.map((e) => e.gpu! <= target + TUNING.over)) >= 0.95, 'GPU under its target');
  assert.ok(changes(log.slice(60)) <= 2, `held still: ${changes(log.slice(60))} changes in 4 min`);
  // Close to the best quality any combination of levels gets under the target on this device (brute force).
  const quality = (l: number[]) => l.reduce((q, v, i) => q + SPEC.knobs[i].quality[v], 0);
  let best = 0;
  for (let a = 0; a < 11; a++) {
    for (let b = 0; b < 3; b++) {
      for (let c = 0; c < 3; c++) {
        const gpu = (SPEC.base.gpu + SPEC.knobs[0].cost.gpu![a] + SPEC.knobs[1].cost.gpu![b] + SPEC.knobs[2].cost.gpu![c]) * 1.6 * 1.08;
        if (gpu <= target) best = Math.max(best, quality([a, b, c]));
      }
    }
  }
  assert.ok(quality(s.levels) >= best - 0.03, `quality ${quality(s.levels).toFixed(3)} against the best ${best.toFixed(3)}`);
});

test('the window right after a change is not judged: it pays for the new render targets', () => {
  const s = createState(SPEC, { levels: TOP });
  const w = (gpu: number): Window => ({ seconds: 1, frames: 60, load: { gpu, cpu: 3 }, late: { gpu: gpu > 1000 / 60 ? 0.5 : 0, cpu: 0 }, interval: 1000 / 60, pressure: false });
  assert.ok(step(SPEC, s, w(14)).length > 0, 'over its target: shed');
  const after = [...s.levels];
  assert.deepEqual(step(SPEC, s, w(22)), [], 'the spike right after, late frames and all: held');
  assert.deepEqual(s.levels, after);
  assert.ok(step(SPEC, s, w(14)).length > 0, 'still over a window later: shed again');
});

test('a CPU-bound frame keeps its pixels', () => {
  const s = createState(SPEC, { levels: TOP });
  const log = run(s, { gpu: 0.6, cpu: 3 }, 120);
  assert.ok(log.every((e) => e.levels[0] === 10), 'render scale untouched');
  assert.ok(s.levels[2] < 2, 'draw distance shed');
  assert.ok(log.slice(15).every((e) => e.cpu <= target + TUNING.over), 'CPU under its target');
});

test('a chip slowing as it heats is followed down, staying under target', () => {
  const s = createState(SPEC, { levels: TOP });
  const log = run(s, { gpu: 0.95, cpu: 1, slow: (t) => 1 + 0.35 * Math.min(1, t / 300) }, 420);
  assert.ok(share(log.slice(10).map((e) => e.gpu! <= target + TUNING.over)) >= 0.95);
  const quality = (l: number[]) => l.reduce((q, v, i) => q + SPEC.knobs[i].quality[v], 0);
  assert.ok(quality(s.levels) < quality(log[5].levels), 'gave quality back to the heat');
});

test('quality comes back when the scene lightens, never past the ceiling', () => {
  const max = [9, 2, 2];
  const s = createState(SPEC, { levels: max, max });
  const log = run(s, { gpu: 1, cpu: 1, slow: (t) => (t < 120 ? 1.5 : 0.75) }, 500);
  const heavy = log[115].levels;
  assert.ok(heavy.some((l, i) => l < max[i]), 'shed under the heavy scene');
  assert.ok(s.levels.every((l, i) => l >= heavy[i] && l <= max[i]), `came back: ${s.levels}`);
  assert.ok(log.every((e) => e.levels.every((l, i) => l <= max[i])));
  assert.ok(share(log.slice(10).map((e) => e.gpu! <= target + TUNING.over)) >= 0.95);
});

test('a promotion that overloads is undone, banned, and its cost learned', () => {
  // The profile says shadows are cheap; on this device they cost ten times as much.
  const s = createState(SPEC, { levels: [8, 0, 2], max: [8, 2, 2] });
  const log = run(s, { gpu: 0.8, cpu: 1, knobGpu: [1, 10, 1] }, 200);
  const undo = log.findIndex((e) => e.actions.some((a) => a.startsWith('undo shadows')));
  assert.ok(undo >= 0, 'undone');
  const retry = log.findIndex((e, i) => i > undo && e.actions.some((a) => a.startsWith('add shadows 1024')));
  assert.ok(retry < 0 || log[retry].t - log[undo].t >= TUNING.ban, 'not retried inside its ban');
  assert.ok(s.mult[1][0] > 1, `learned it costs more: ${s.mult[1][0]}`);
});

test('without a GPU timer it sheds a step at a time and probes up, never raising the rate', () => {
  const s = createState(SPEC, { levels: TOP });
  const log = run(s, { gpu: 1.5, cpu: 1, timer: false }, 240);
  assert.ok(log.every((e) => e.actions.filter((a) => a.startsWith('shed')).length <= 1));
  assert.ok(log.every((e) => e.rate === 1));
  const late = log.slice(30).filter((e) => e.actions.length === 0).length;
  assert.ok(late > 150, 'mostly holds once frames are on time');
});

test('the frame rate drops only once every knob that helps is at its floor', () => {
  const s = createState(SPEC, { levels: TOP });
  const log = run(s, { gpu: 4, cpu: 1 }, 60);
  const drop = log.find((e) => e.actions.some((a) => a.startsWith('rate 60→30')));
  assert.ok(drop, 'dropped to 30');
  assert.deepEqual(drop.levels, [0, 0, 0]);
  assert.equal(s.rate, 0);
});

test('short of headroom with nothing left to shed, but on time: the frame rate stays', () => {
  const s = createState(SPEC, { levels: TOP });
  const log = run(s, { gpu: 0.6, cpu: 4.2 }, 120);
  assert.ok(log.every((e) => e.rate === 1 && e.levels[0] === 10));
  assert.ok(log.slice(10).every((e) => e.cpu > target + TUNING.over && e.cpu < 1000 / 60), 'over its target, under the budget');
});

test('the same windows give the same levels', () => {
  const a = run(createState(SPEC, { levels: TOP }), { gpu: 1.3, cpu: 1.2, slow: (t) => 1 + t / 600 }, 200, 3);
  const b = run(createState(SPEC, { levels: TOP }), { gpu: 1.3, cpu: 1.2, slow: (t) => 1 + t / 600 }, 200, 3);
  assert.deepEqual(a, b);
});

test('calibration: the first visit counts in full, later ones by a shrinking step with a floor', () => {
  const at = (levels: number[]) => ({ levels, rate: 1, speed: { gpu: 1, cpu: 1 }, mult: [[1, 1]] });
  let c = calibrate(null, at([8]));
  assert.deepEqual([c.n, c.levels[0]], [1, 8]);
  c = calibrate(c, at([4]));
  assert.deepEqual([c.n, c.levels[0]], [2, 6]);
  c = calibrate(c, at([9]));
  assert.equal(c.levels[0], 7);
  for (let i = 0; i < 20; i++) c = calibrate(c, at([0]));
  const before = c.levels[0];
  c = calibrate(c, at([10]));
  assert.ok(Math.abs(c.levels[0] - (before + (10 - before) * 0.15)) < 1e-9, 'never steps by less than the floor');
  assert.deepEqual(settled([[1, 4], [3, 4], [2, 9]]), [2, 4]);
});

test('frames between echoes may take more of their time, but never so much that they come late', () => {
  assert.equal(rested(0.7, 60, 60), 0.7); // no echoes: the headroom as set
  assert.equal(rested(0.7, 60, 30), 0.85); // every other one: twice as much would be as cool, but not on time
  assert.ok(Math.abs(rested(0.7, 60, 54) - 0.7 / 0.9) < 1e-9); // a few: as busy overall as with none
  assert.equal(rested(0.9, 60, 30), 0.9); // ?headroom= set higher stands
});
