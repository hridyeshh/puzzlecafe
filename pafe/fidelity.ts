import type * as THREE from 'three/webgpu';
import { type Calibration, type Knob, type Spec, TUNING, calibrate, createState, percentile, rested, settled, step, summarize } from './core.ts';
import { gpuTimer } from './three.ts';

/**
 * puzzlecafe's side of PAFE (pafe/core.ts): the knobs it may move and how each is applied, the telemetry it is fed
 * every frame (the frame's interval, its CPU ms, and its GPU ms from timestamp queries), the frame pacing, and what
 * each device settled on, kept between visits so the next one starts there.
 *
 * ?pafe=off runs the governor PAFE replaced (render scale only, judged by the frame interval); ?pafe=fixed holds every
 * knob where it starts (or where `set` puts it), for profiling. ?debug shows the telemetry.
 */

const SCALES = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1];

// Costs (ms a frame) and qualities (SSIM against native), measured by pafe/scripts/profile.mjs on the reference device:
// pafe/bench/profile.json `table`, 2026-11-29, Medium at 2880×1620, the mean of coast, country and city. The render scale is
// the whole chain's (the renderer's pixel ratio: scene pass, bloom and output pass, as the old governor scaled it). It
// replaced a scale of the scene pass alone, upscaled with RCAS in the output pass, which saved less at every level (at
// 0.9 nothing: the RCAS cost what the smaller pass saved); at ~4.4 ms saved it lost 0.051 SSIM, the whole chain 0.030
// (pafe/bench/profile-scene-pass.json and the comparison in PLAN.md). Shadow and bloom costs are the first profile's: in
// this one they were under the GPU clock's noise (±2 ms) and put 4096 below 2048, which the first had at ~1:4 like
// their texel counts.
export const KNOBS: Knob[] = [
  {
    id: 'scale',
    values: SCALES,
    cost: { gpu: [0, 0.38, 0.797, 1.249, 1.738, 2.263, 2.825, 3.422, 4.056, 4.726, 5.432] },
    quality: [0.9441, 0.9571, 0.9621, 0.9666, 0.97, 0.9736, 0.9745, 0.9763, 0.9778, 0.9788, 1],
  },
  { id: 'shadows', values: [1024, 2048, 4096], cost: { gpu: [0, 0.122, 0.587] }, quality: [0.999, 0.9996, 1] },
  { id: 'bloom', values: [0.125, 0.25], cost: { gpu: [0, 1.535] }, quality: [0.9934, 1] },
];
const BASE = { gpu: 2.614, cpu: 4.539 };

export type Mode = 'on' | 'off' | 'fixed';

/** One judged second, for ?debug and for soak tests (`puzzlecafe.fidelity.log`). */
export interface Entry {
  t: number;
  frames: number;
  /** Frame interval percentiles, ms. */
  f50: number;
  f95: number;
  f99: number;
  /** Frames that missed their refresh (over 1.4× the frame rate's interval). */
  late: number;
  /** GPU and CPU ms a frame, mean and p95 (GPU null without a timer). */
  gpu: number | null;
  gpu95: number | null;
  cpu: number;
  cpu95: number;
  /** Share of the second the GPU was busy (what heats the chip): GPU ms a frame × frames, drawn and echoed. */
  busy: number | null;
  /** Of the frames, those made from the one before (echo.ts), and their mean GPU and CPU ms. */
  echoes: number;
  echoGpu: number | null;
  echoCpu: number | null;
  /** The knobs' values (under ?pafe=off, the render scale the old governor chose), and the frame rate. */
  values: number[];
  rate: number;
  /** The engine's GPU speed estimate (measured over predicted work): creeping up at fixed settings is the chip heating. */
  speed: number;
  actions: string[];
  idle: boolean;
  pressure: boolean;
}

function store(key: string, value?: string): string | null {
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return null; // no storage: nothing kept
  }
}

export function createFidelity(o: {
  renderer: THREE.WebGPURenderer;
  light: { shadow: { mapSize: { set(x: number, y: number): unknown } } };
  glow: { setResolutionScale(scale: number): unknown };
  tier: 'low' | 'medium' | 'high';
  /** The tier was not picked by hand: a device that cannot hold it is moved down a tier for its next visit. */
  auto: boolean;
  dpr: number;
  mode: Mode;
  /** ?fps=: 30 caps the frame rate, max uncaps it for measuring (with --disable-frame-rate-limit). */
  fps: string | null;
  /** ?headroom=: the share of the frame budget the GPU may use (0.7 unless set), for tracing quality against work. */
  headroom?: number;
}) {
  const tuning = o.headroom ? { ...TUNING, headroom: o.headroom } : TUNING;
  const shadows = o.renderer.shadowMap.enabled;
  const max = [SCALES.length - 1, shadows ? { low: 0, medium: 1, high: 2 }[o.tier] : 0, 1];
  const apply = [
    (scale: number) => o.renderer.setPixelRatio(o.dpr * scale), // the canvas (CSS size kept); the browser upscales it
    (size: number) => shadows && o.light.shadow.mapSize.set(size, size),
    (scale: number) => o.glow.setResolutionScale(scale),
  ];
  const rates = [30, 60]; // set from the display's refresh once measured
  const spec: Spec = { knobs: KNOBS, base: BASE, rates };
  const backend = (o.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2'; // not 'webgl': those were learned from a timer that read twice too much (three.ts)
  // One calibration per tier, backend and display: a laptop on its own screen and on a 4K monitor are two devices.
  const key = `puzzlecafe.pafe.${o.tier}.${backend}.${Math.round(screen.width * devicePixelRatio)}x${Math.round(screen.height * devicePixelRatio)}`;
  let saved: Calibration | null = null;
  try {
    const c = JSON.parse(store(key) ?? 'null') as Calibration | null;
    if (o.mode === 'on' && c && c.levels?.length === KNOBS.length && c.mult?.length === KNOBS.length) saved = c;
  } catch {
    // not a calibration: start from the tier's ceiling
  }
  const drive = createState(spec, { levels: saved?.levels ?? max, max, rate: saved?.rate, maxRate: o.fps === '30' ? 0 : 1, speed: saved?.speed, mult: saved?.mult });
  let state = drive; // of the scene being drawn
  const scenes = new Map([['drive', drive]]);
  const applyAll = () => state.levels.forEach((l, i) => apply[i](KNOBS[i].values[l]));
  applyAll();

  // The OS's own word on strain (Chrome's Compute Pressure API, where a page may use it).
  let pressure = false;
  try {
    const Observer = (globalThis as { PressureObserver?: new (cb: (r: { state: string }[]) => void) => { observe(source: string, o?: object): Promise<void> } }).PressureObserver;
    if (Observer) {
      new Observer((records) => (pressure = ['serious', 'critical'].includes(records[records.length - 1].state))).observe('cpu', { sampleInterval: 2000 }).catch(() => undefined);
    }
  } catch {
    // not allowed here
  }

  // Frame pacing. At most one frame per ~1/60 s: on a 120 Hz screen a GPU that manages 70–110 fps shows frames at
  // uneven intervals, which reads as stutter (and keeps a fanless laptop hot). So 120 Hz draws every other refresh,
  // 144 Hz at 72 fps, 90 Hz and below every refresh; the slower rate (and a parked car) every other one of those. Timed
  // by rAF's own timestamps. The refresh interval is the median of the first 40.
  let refresh = 1000 / 60;
  let measured = false;
  const deltas: number[] = [];
  let lastRaf = 0;
  let shown = -Infinity;
  /** ms between frames at rate index r. */
  const every = (r: number) => Math.max(1, Math.ceil(9.5 / refresh)) * refresh * (r === 1 ? 1 : 2);

  const intervals: number[] = [];
  // Of the frames drawn in full, which every judgement is about, and of the echoes (echo.ts), which only count toward
  // how busy the chip is.
  const cpu: number[] = [];
  const gpu: number[] = [];
  const echoCpu: number[] = [];
  const echoGpu: number[] = [];
  let timedEcho = false; // what the last GPU read was of
  let windowMs = 0;
  let idleSeen = false;
  const timeGpu = gpuTimer(o.renderer);
  const log: Entry[] = [];
  const history: number[][] = []; // levels over the last minute, for the calibration
  const rateHistory: number[] = [];
  let sinceSave = 0;
  let last = '';

  /** Fold this visit into the device's calibration (after three minutes, past a fanless laptop's heat knee). */
  function remember(now = false) {
    if (o.mode !== 'on' || drive.t < 180 || history.length < 30) return;
    if (!now && ++sinceSave < 30) return;
    sinceSave = 0;
    const levels = settled(history);
    store(key, JSON.stringify(calibrate(saved, { levels, rate: percentile(rateHistory, 0.5), speed: drive.speed, mult: drive.mult })));
    if (o.auto && o.tier !== 'low' && levels[0] <= 2) store('puzzlecafe.qauto', o.tier === 'high' ? 'medium' : 'low'); // ≤60% of the pixels: a tier down
  }
  addEventListener('pagehide', () => remember(true));

  // ponytail: the governor PAFE replaced, behind ?pafe=off for side-by-side soaks; delete once PAFE has proven itself.
  let legacyScale = 1;
  let average = 1 / 60;
  let judged = 0;
  let legacyCalm = 0;
  let ceiling = 1;
  let ceilingUntil = 0;
  let hold = 60_000;
  function legacy(ms: number) {
    if (ms > 500) return; // the loop was paused, not slow
    const now = performance.now();
    const interval = ms / 1000;
    average += (Math.min(interval, 0.1) - average) * 0.05;
    if ((judged += interval) < 1) return;
    judged = 0;
    legacyCalm = average < 1 / 58 ? legacyCalm + 1 : 0;
    let next = legacyScale;
    if (average > 1 / 52) {
      [ceiling, ceilingUntil] = [legacyScale, now + hold];
      hold = Math.min(600_000, hold * 2);
      next = Math.max(0.5, legacyScale * 0.85);
    } else if (legacyCalm >= 4) {
      if (legacyCalm >= 600) hold = 60_000;
      next = Math.min(now < ceilingUntil ? ceiling * 0.95 : 1, legacyScale * 1.1);
    }
    if (Math.abs(next - legacyScale) < 0.01) return;
    legacyScale = next;
    o.renderer.setPixelRatio(o.dpr * legacyScale);
  }

  function judge() {
    const budget = 1000 / rates[state.rate];
    const w = summarize(windowMs / 1000, intervals, cpu, gpu, budget, pressure);
    let actions: string[] = [];
    if (o.mode === 'on' && measured && !idleSeen) {
      actions = step(spec, state, w, { ...tuning, headroom: rested(tuning.headroom, intervals.length, cpu.length) });
      if (actions.length) {
        applyAll();
        last = actions.join(', ');
      }
      if (state === drive) {
        history.push([...state.levels]);
        rateHistory.push(state.rate);
        if (history.length > 60) {
          history.shift();
          rateHistory.shift();
        }
        remember();
      }
    }
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const mean0 = (xs: number[]) => (xs.length ? mean(xs) : 0);
    const values = state.levels.map((l, i) => KNOBS[i].values[l]);
    if (o.mode === 'off') values[0] = Math.round(legacyScale * 100) / 100;
    log.push({
      t: Math.round(state.t),
      frames: intervals.length,
      f50: percentile(intervals, 0.5),
      f95: w.interval,
      f99: percentile(intervals, 0.99),
      late: intervals.filter((ms) => ms > 1.4 * (o.fps === 'max' ? refresh : every(idleSeen ? 0 : state.rate))).length,
      gpu: gpu.length ? mean(gpu) : null,
      gpu95: w.load.gpu,
      cpu: mean0(cpu),
      cpu95: w.load.cpu!,
      busy: gpu.length ? (mean(gpu) * cpu.length + mean0(echoGpu) * echoCpu.length) / windowMs : null,
      echoes: echoCpu.length,
      echoGpu: echoGpu.length ? mean(echoGpu) : null,
      echoCpu: echoCpu.length ? mean(echoCpu) : null,
      values,
      rate: rates[state.rate],
      speed: Math.round(state.speed.gpu * 1000) / 1000,
      actions,
      idle: idleSeen,
      pressure,
    });
    if (log.length > 3600) log.shift();
    if (o.mode !== 'on' || !measured || idleSeen) state.t += windowMs / 1000; // `step` keeps the clock otherwise
    intervals.length = cpu.length = gpu.length = echoCpu.length = echoGpu.length = 0;
    windowMs = 0;
    idleSeen = false;
  }

  return {
    log,
    get state() {
      return state;
    },
    spec,
    /**
     * Which scene is drawn from now on. Each keeps its own levels: what a launch's smoke cost, space need not go without,
     * nor the drive afterwards. A new one starts where the drive is, the best guess at what the device can do.
     */
    scene(name: string) {
      const next = scenes.get(name) ?? createState(spec, drive);
      if (next === state) return;
      scenes.set(name, next);
      state = next;
      applyAll();
      intervals.length = cpu.length = gpu.length = echoCpu.length = echoGpu.length = windowMs = 0;
    },
    /** Whether to draw on this refresh (rAF's timestamp); a parked car with nobody at the controls draws half as often. */
    draw(time: number, idle: boolean): boolean {
      if (lastRaf && !measured && deltas.push(time - lastRaf) >= 40) {
        refresh = percentile(deltas, 0.5);
        measured = true;
        rates[1] = Math.round(1000 / every(1));
        rates[0] = rates[1] / 2;
      }
      lastRaf = time;
      if (o.fps === 'max') return true;
      const gap = o.mode === 'off' || !measured ? (o.fps === '30' ? 28 : 10) : every(idle ? 0 : state.rate) - refresh / 2;
      if (time - shown < gap) return false;
      shown = time;
      return true;
    },
    /** After a frame: its interval and CPU ms (the GPU's arrive later, from the timestamp queries); `echo`: it was made
     * from the one before, not drawn. */
    frame(ms: number, cpuMs: number, idle: boolean, echo = false) {
      intervals.push(ms);
      (echo ? echoCpu : cpu).push(cpuMs);
      windowMs += ms;
      idleSeen ||= idle || ms > 500; // over half a second: the loop was paused (a hidden tab, a capture), not slow
      // A read spans a frame or two, so where every other frame is an echo it would only ever see one sort: take turns.
      if (echo !== timedEcho || (echo ? cpu : echoCpu).length === 0) {
        void timeGpu().then((g) => {
          if (g === null) return;
          timedEcho = echo;
          (echo ? echoGpu : gpu).push(g);
        });
      }
      if (o.mode === 'off') legacy(ms);
      if (windowMs >= 1000) judge();
    },
    /** For profiling: put knob `id` at `level` (hold it there with ?pafe=fixed). */
    set(id: string, level: number) {
      const i = KNOBS.findIndex((k) => k.id === id);
      state.levels[i] = Math.max(0, Math.min(KNOBS[i].values.length - 1, level));
      apply[i](KNOBS[i].values[state.levels[i]]);
    },
    /** Two lines for ?debug. */
    text() {
      const e = log[log.length - 1];
      if (!e) return '';
      const f = (x: number | null) => (x === null ? '–' : x.toFixed(1));
      return (
        `gpu ${f(e.gpu)} ms (p95 ${f(e.gpu95)}, busy ${e.busy === null ? '–' : Math.round(e.busy * 100)}%)  cpu ${f(e.cpu)} (p95 ${f(e.cpu95)})  frames p95 ${f(e.f95)} p99 ${f(e.f99)}\n` +
        (e.echoes ? `${e.echoes} of ${e.frames} echoed: gpu ${f(e.echoGpu)}  cpu ${f(e.echoCpu)}\n` : '') +
        `${KNOBS.map((k, i) => `${k.id} ${e.values[i]}`).join('  ')}  ${e.rate} fps  pafe ${o.mode}${e.pressure ? '  pressure' : ''}${last ? `  · ${last}` : ''}`
      );
    },
  };
}
