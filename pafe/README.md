# PAFE

> *Smooth frames and a cool laptop, at the best picture the device can hold.*

PAFE, puzzlecafe's adaptive fidelity engine, keeps a three.js game smooth on whatever it runs on. Every frame it
measures how long the GPU and the CPU worked. Once a second it gives up the quality setting that saves the most
milliseconds for the least visible loss, takes the best one back when there is room, learns what each setting really
costs on this device, and remembers where the device settled for its next visit.

It runs puzzlecafe's driving game today and is proven there against fixed settings and against the governor it
replaced ([the proof](#the-proof)). It is built to become its own library: the engine is pure TypeScript with no DOM,
no renderer and no clock, and everything puzzlecafe-specific lives in one file.

**Engine:** [`core.ts`](core.ts) · **three.js adapter:** [`three.ts`](three.ts) · **Echo:** [`echo.ts`](echo.ts) · **In
the game:** [`fidelity.ts`](fidelity.ts) · **Benchmark:** [`scripts/`](scripts) and [`bench/`](bench)

## Table of Contents

- [What is PAFE?](#what-is-pafe)
  - [The one rule](#the-one-rule)
  - [What it deliberately doesn't do](#what-it-deliberately-doesnt-do)
- [The proof](#the-proof)
  - [The method](#the-method)
  - [Results](#results)
  - [What the results say, and what they don't](#what-the-results-say-and-what-they-dont)
  - [How the proof got here](#how-the-proof-got-here)
- [How it works](#how-it-works)
  - [The loop](#the-loop)
  - [The knobs](#the-knobs)
  - [Why the render scale is the whole chain's](#why-the-render-scale-is-the-whole-chains)
- [The echo: half the frames, made from the other half](#the-echo-half-the-frames-made-from-the-other-half)
- [Repository map](#repository-map)
- [Using it](#using-it)
  - [In puzzlecafe](#in-puzzlecafe)
  - [In another three.js app](#in-another-threejs-app)
- [Measuring it yourself](#measuring-it-yourself)
- [Tuning](#tuning)
- [Limits and what's next](#limits-and-whats-next)
- [Credits](#credits)

## What is PAFE?

A game that draws at fixed settings either wastes the GPU on a fast machine or misses frames on a slow one. The usual
web fix, the one puzzlecafe had (and the one drei's `AdaptiveDpr` takes), lowers the resolution once the frame rate
dips. By then frames are already late, and the GPU has been running flat out, which is what heats a fanless laptop
until it throttles and misses even more.

PAFE watches the GPU's own time, from timestamp queries, and keeps it under a target before frames come late. It
moves several settings ("knobs"), not just the resolution, and always moves the one with the best trade: the most
milliseconds for the least visible quality when shedding, the most quality per millisecond when adding back.

### The one rule

**The GPU's 95th-percentile frame time aims at 70% of the frame budget** (11.7 ms of a 60 fps frame's 16.7). The 30%
of headroom buys two things: room for a heavy frame without missing its refresh, and a GPU that is not running flat
out, so a laptop stays cooler. The price is a slightly softer picture when the device can't hold full quality. That
trade was chosen on purpose, and `?headroom=` moves it.

### What it deliberately doesn't do

- **No per-frame decisions.** It judges once a second, holds inside a deadband, and never judges the second right
  after a change (which pays a one-off cost for new render targets). Without that hold the first soak shed five extra
  scale steps in the second after its first shed.
- **No frame-rate drops for a picture.** The frame rate halves only when frames are actually missed with every knob
  at its floor, and it comes back first when there is room.
- **No CPU knobs yet.** puzzlecafe's knobs cost GPU time. The engine handles CPU costs too, but draw distance as a CPU
  knob needs a streaming change first.
- **No upscaler.** Temporal upscaling is a later stage. The RCAS sharpener in [`three.ts`](three.ts) waits for it.
- **No server.** Each device learns alone. A fleet prior (devices sharing what they settled on) needs players and a
  backend.

## The proof

### The method

Video codecs are compared by the Bjøntegaard delta: the bitrate one needs against another at equal quality. PAFE is
measured the same way, with GPU work in place of bitrate:

- **Quality:** every 30 s the drive freezes, the delivered frame and a native-settings frame of the same instant are
  drawn, and their SSIM (structural similarity, 1 = identical) is taken at the display's pixels.
- **Work:** the GPU's busy share of each second (GPU ms a frame times frames), from the timestamp-query timer.
- **BD-GPU:** the GPU work PAFE needs against fixed settings, averaged over the quality range both cover. Negative
  means less work for the same picture.
- **The gate:** frames on time (no frame over 1.4 times its interval) and seconds with a hitch (a frame over 25 ms).
  An engine that saves work by stuttering fails.
- **The drive:** a seeded autodrive through the countryside from golden hour (17:30 to 20:00 of game time, the
  heaviest light), Medium settings at 2880×1620, on a fanless M4 MacBook Air. 300 s per policy, 240 s of cooling before
  each.
- **The policies:** native and fixed scales of 0.85 and 0.7 (the fixed curve); PAFE at headroom 0.55, 0.7 and 0.85
  (the engine's curve); and the old governor.
- **Two passes,** the second in reverse order, each scored by itself, because one run reads about ±5% GPU busy.

### Results

Second proof, 2026-11-29 ([`bench/rep3`](bench/rep3), [`bench/rep4`](bench/rep4)):

![Picture quality against GPU work: PAFE's curve sits up and left of the fixed settings](charts/quality-vs-gpu.svg)

![Seconds with a hitch per policy: PAFE 0 to 1.9%, the old governor 3.1 and 10.7%, native 19.1 and 3.5%](charts/smoothness.svg)

| policy | pass 1 SSIM | GPU busy | frames on time | seconds with a hitch | pass 2 SSIM | GPU busy | frames on time | seconds with a hitch |
|---|---|---|---|---|---|---|---|---|
| native | 1.0000 | 67.6% | 97.3% | 19.1% | 1.0000 | 64.0% | 99.7% | 3.5% |
| fixed scale 0.85 | 0.9793 | 50.0% | 100.0% | 0.0% | 0.9790 | 52.3% | 100.0% | 0.0% |
| fixed scale 0.7 | 0.9736 | 49.9% | 100.0% | 0.0% | 0.9737 | 50.2% | 100.0% | 0.0% |
| old governor | 0.9979 | 62.0% | 99.7% | 3.1% | 0.9921 | 57.5% | 99.0% | 10.7% |
| PAFE, headroom 0.85 | 0.9964 | 57.1% | 100.0% | 1.1% | 0.9928 | 58.1% | 99.9% | 1.9% |
| **PAFE, headroom 0.7 (default)** | 0.9967 | 54.8% | 100.0% | 0.0% | 0.9893 | 51.8% | 100.0% | 0.8% |
| PAFE, headroom 0.55 | 0.9644 | 47.0% | 100.0% | 0.0% | 0.9416 | 45.7% | 100.0% | 0.0% |

| | pass 1 | pass 2 |
|---|---|---|
| BD-GPU, PAFE against fixed settings | **−3.0%** | **−5.7%** |
| PAFE at the default headroom, against fixed settings of its quality | −14.9% | −10.4% |
| the old governor, against fixed settings of its quality | −5.4% | −3.2% |
| PAFE against the old governor at the governor's quality | (outside PAFE's curve) | −1.0% |

And what the engine does during a drive: as the light gets heavier, native's GPU time climbs past the target while
PAFE steps the render scale down to stay under it, then climbs back as soon as there is room.

![PAFE holds GPU time under its target by stepping the render scale; native climbs past it](charts/controller.svg)

### What the results say, and what they don't

- **Against fixed settings, PAFE wins.** At its default headroom it delivers the same picture for 10–15% less GPU;
  over its whole range (BD-GPU) for 3–6% less.
- **Against the old governor, PAFE leads.** In pass 1 the governor barely moved (scale 0.98): PAFE gave 0.0012 less
  SSIM for 7.2 points less GPU busy. In pass 2 the governor shed to 0.92 and PAFE needed 1.0% less GPU at its quality,
  which is inside one run's noise: a tie on GPU.
- **PAFE is the smoothest policy.** 99.9–100% of frames on time in every run, hitches in 0–1.9% of seconds against
  3.1–10.7% for the governor and up to 19.1% for native.
- **GPU busy is not watts.** A lighter load lets the GPU drop its clock, so lighter settings read about the same busy
  share (fixed 0.85 and 0.7 both ~50%). Busy share understates every saving at the light end; a watts measurement
  (`sudo powermetrics --samplers gpu_power`) would show them in full.
- **One device, one scene.** The fanless M4 Air, Medium, the countryside at golden hour. Other GPUs, phones and the
  High tier are not measured yet.

### How the proof got here

1. **First proof** ([`bench/rep1`](bench/rep1), [`bench/rep2`](bench/rep2)): BD-GPU −9.6% against fixed settings,
   with the render scale shrinking only the scene pass (upscaled with RCAS in the output pass). PAFE was the smoothest
   policy, but the old governor, when it shed, was about 10% cheaper: it scaled the whole canvas.
2. **The whole-chain knob** ([`bench/profile.json`](bench/profile.json)): profiled side by side, scaling the whole chain
   saved more at every step (below), so it replaced the scene-pass scale. The fixed settings got it too, which is why
   BD-GPU fell from −9.6% to −3.0/−5.7%: the baseline got cheaper, not PAFE worse.
3. **Second proof:** the table above. A first attempt was thrown out ([`bench/rep3-busy`](bench/rep3-busy)): an iOS
   Simulator left running for four days took ~60% of the CPU and wrecked the frame times.

## How it works

### The loop

1. **Measure every frame.** Its interval (from `requestAnimationFrame`), the main thread's work, and the GPU's time
   from timestamp queries. three.js adds the passes' timestamps up, but on Apple GPUs passes overlap, so a night frame's
   15 passes summed to 101 ms while the GPU was busy for 9.4. PAFE's timer takes their union. WebGL says how long each pass
   took but not when, and the sum read 23 ms a frame at a steady 60 fps, so there PAFE goes without a GPU timer: it sheds
   when frames come late.
2. **Judge once a second.** The window's 95th-percentile GPU and CPU time against the target (headroom times the frame
   budget), with a deadband: shed when over by more than 1 ms, add back only when under by more than 1.5 ms.
3. **Shed on the overloaded resource only.** Among the knob steps that relieve it, take the one losing the least
   quality per millisecond saved, and keep going until the predicted work lands 0.5 ms under the target. An overload
   that persists sheds more (an integral term).
4. **Hold.** The second right after a change is not judged: it pays a one-off cost for new render targets.
5. **Add back carefully.** After 20 s of room, add the one step that buys the most quality per millisecond and is
   predicted to fit. Watch it for 10 s; if it overloads, undo it and ban that step for 60 s, doubling each time it
   fails again, up to 10 minutes.
6. **Learn the device.** Each single-knob change teaches that knob's real cost on this device (a multiplier on the
   profiled cost), and a speed estimate (measured over predicted work) tracks the chip as it warms.
7. **The frame rate last.** Only when frames are actually missed with every knob at its floor does the rate halve
   (60 to 30). It is the first thing restored.
8. **Remember.** After three minutes the settled levels, rate, speed and multipliers are kept per tier, backend and
   display (a laptop on its own screen and on a 4K monitor are two devices), so the next visit starts there. A device
   that settles at 60% scale or less moves a tier down for its next visit, unless the tier was picked by hand.
   A scene unlike the drive keeps levels of its own (`scene('space')`), so what a launch's smoke cost is not carried into
   space, nor back to the road. It starts from the drive's, and only the drive's are remembered.
9. **Pace.** At most one frame per ~1/60 s, so a 120 Hz screen gets frames at even intervals (uneven ones read as
   stutter), and half the frames while the car is parked with nobody at the controls.

### The knobs

Measured by [`scripts/profile.mjs`](scripts/profile.mjs) on the reference device (Medium at 2880×1620, the mean of
three scenes: the coast at midday, the countryside at golden hour, a city at night):

| knob | levels | GPU ms saved, top to bottom | SSIM at the bottom |
|---|---|---|---|
| render scale (the whole chain: `renderer.setPixelRatio`) | 1 to 0.5 in steps of 0.05 | 5.4 | 0.944 |
| shadow map | 4096, 2048, 1024 (Medium tops at 2048) | 0.6 | 0.999 |
| bloom | a quarter, an eighth of the resolution | 1.5 | 0.993 |

Qualities are kept to four decimals: at three, scale 0.9 and 0.95 tied, and the engine never adds back a step that
gains nothing, so it could not climb past 0.9.

### Why the render scale is the whole chain's

![SSIM lost against GPU ms saved per scale step: the whole chain saves more at every step](charts/scale-knob.svg)

Shrinking only the scene pass leaves bloom and the output pass at full resolution, and its upscale needs RCAS to stay
sharp, which runs in the output pass at full resolution too. At 0.9 that sharpening cost as much as the smaller scene
pass saved. Scaling the whole chain (the renderer's pixel ratio; the browser upscales the canvas) shrinks everything:
at about 4.4 ms saved it loses 0.030 SSIM, the scene pass 0.051.

## The echo: half the frames, made from the other half

The knobs above make a frame cheaper by drawing it worse. The echo ([`echo.ts`](echo.ts), 2026-12-29) makes every other
frame without drawing it at all. Between two refreshes nearly everything on screen is a still world seen by a camera
that moved, and the game knows exactly how it moved. So the last finished picture is kept with its depth, and each pixel
of the next frame looks up where that bit of the world was in it: one full-screen pass in place of the shadow map, the
mirror, the scene, the bloom and every draw call that goes with them. The car, and its shadow, move by the car's own
motion.

It is not frame interpolation: nothing waits for a later frame, so it adds no delay. The picture is moved to where the
camera is *now*, and answers the wheel as a drawn frame does.

Measured by [`scripts/echo.mjs`](scripts/echo.mjs) on the reference device (Medium at 2880×1620, every knob held,
autodrive at about 100 km/h; raw numbers in [`bench/echo.json`](bench/echo.json)):

| | coast, golden hour | rainforest, morning | city, night |
|---|---|---|---|
| a drawn frame, GPU / CPU ms | 11.9 / 4.5 | 10.9 / 4.1 | 12.5 / 4.8 |
| an echoed one | 1.2 / 0.8 | 1.1 / 2.2 | 1.0 / 0.7 |
| GPU busy while driving, echo off → on | 69% → **39%** | 65% → **37%** | 83% → **41%** |
| CPU busy (main thread) | 30% → 23% | 32% → 26% | 44% → 23% |
| frames on time | 99.8% → 99.8% | 100% → 100% | 98.6% → 100% |
| SSIM of an echoed frame against the same one drawn | 0.91 | 0.84 | 0.96 |
| the same for showing the last frame twice | 0.63 | 0.41 | 0.90 |

Against the game before its new look (the version before 2026-12-29, same drive), the GPU is busy 59% → 39% of the time
on the coast and 53% → 41% in the city: more to draw, and less work.

The engine counts the rest. Its aim of 70% is about heat, and between echoes the GPU idles, so a drawn frame may take up to
85% of its time before anything is shed (`rested` in [`core.ts`](core.ts)); more would show it late. Without this it shed
to 0.7 resolution on the coast with the GPU 34% busy; with it, it holds full resolution there at 39%.

What it does not do:

- **Draw what moves by itself.** Rain, water, leaves and far cars stand still for one frame in two (a 60th of a second).
  Frames that matter more are drawn in full: a chase with police near by, a drone close to, a cut, a fast spin, the
  first after the world shifts under the car.
- **Get everything right at the edges.** What the car or a trunk hid a moment ago is filled from beside it. The road's
  own marks inside the shadow of the car's box move with the car.
- **WebGL.** It needs WebGPU (it reads the scene's multisampled depth). WebGL 2 draws every frame, as before.
- **Prove itself in watts.** Busy share is not watts (see above). That measurement needs `sudo`.

`?echo=off` turns it off.

## Repository map

```
pafe/
├── README.md
├── core.ts          the engine: pure (no DOM, renderer, clock or randomness), so the same windows give the same levels
├── core.test.ts     13 tests against a simulated device (node --test)
├── three.ts         three.js adapter: the GPU timer (union of pass timestamps) and RCAS (for a future upscaler)
├── echo.ts          every other frame made from the last one (three.js, WebGPU)
├── fidelity.ts      puzzlecafe's side: the knobs and how each applies, telemetry, pacing, calibration, URL flags
├── scripts/
│   ├── lib.mjs      headless Chrome on the real GPU, frozen frames, SSIM (Node and playwright-core only)
│   ├── profile.mjs  what each knob level costs and does to the picture, in three scenes: the knob table
│   ├── soak.mjs     one policy, one 5-minute drive: per-second telemetry and quality samples
│   ├── echo.mjs     what the echo saves and what it does to the picture, in three places
│   ├── score.mjs    BD-GPU, the gate, and the old governor against both curves, for one pass
│   └── charts.mjs   this README's charts, drawn from bench/
├── bench/           profile.json (and profile-scene-pass.json), rep1–rep4 (one pass each), rep3-busy (discarded)
└── charts/          the SVGs above
```

## Using it

### In puzzlecafe

`src/main.ts` creates it once with the renderer, the light, the bloom node and the tier, then calls `draw()` before
each frame (pacing) and `frame()` after it (telemetry). URL flags:

| flag | does |
|---|---|
| `?debug` | the telemetry overlay (GPU ms and p95, busy share, CPU ms, frame p95 and p99, knob values, fps, last action), and `puzzlecafe.fidelity.log` in the console: one entry per second |
| `?headroom=0.55` | another target (the share of the frame budget the GPU may use) |
| `?pafe=fixed` | hold every knob, for profiling |
| `?echo=off` | draw every frame (the echo is on by default, on WebGPU) |
| `?pafe=off` | the old governor, for side-by-side soaks (to be deleted now that PAFE leads it) |
| `?fps=30`, `?fps=max` | cap at 30, or uncap for measuring |

### In another three.js app

The engine needs a spec (knobs with their costs and qualities, the frame's fixed cost, the frame rates), one window of
telemetry a second, and someone to apply the levels it returns:

```ts
import * as THREE from 'three/webgpu';
import { type Spec, createState, step, summarize } from './core.ts';
import { gpuTimer } from './three.ts';

const renderer = new THREE.WebGPURenderer({ trackTimestamp: true }); // GPU timing needs timestamp queries
const spec: Spec = {
  knobs: [{ id: 'scale', values: [0.5, 0.75, 1], cost: { gpu: [0, 2.2, 5] }, quality: [0.944, 0.974, 1] }],
  base: { gpu: 3, cpu: 4 }, // ms a frame no knob changes
  rates: [30, 60],
};
const state = createState(spec, { levels: [2], max: [2] });
const timeGpu = gpuTimer(renderer);
const intervals: number[] = [], cpu: number[] = [], gpu: number[] = [];
let windowMs = 0;

/** Call after each frame with its interval and the main thread's ms. */
function afterFrame(intervalMs: number, cpuMs: number) {
  intervals.push(intervalMs);
  cpu.push(cpuMs);
  windowMs += intervalMs;
  void timeGpu().then((ms) => ms !== null && gpu.push(ms));
  if (windowMs < 1000) return;
  const window = summarize(windowMs / 1000, intervals, cpu, gpu, 1000 / spec.rates[state.rate], false);
  if (step(spec, state, window).length) renderer.setPixelRatio(devicePixelRatio * spec.knobs[0].values[state.levels[0]]);
  intervals.length = cpu.length = gpu.length = 0;
  windowMs = 0;
}
```

`step` returns what it did (`shed scale 1→0.75`, `add …`, `rate 60→30`) and keeps its own clock. Measure your own
knobs' costs and qualities with a profile like [`scripts/profile.mjs`](scripts/profile.mjs); the engine corrects the
costs on each device, but the qualities decide the order.

## Measuring it yourself

The scripts drive headless Chrome on the real GPU through playwright-core (taken from the sibling repo `../thefaber`;
the path is in [`scripts/lib.mjs`](scripts/lib.mjs)) and the system Chrome. Always against a built bundle, never the
dev server (an edit would hot-reload the page mid-run):

```sh
npx vite build --outDir /tmp/pafe-dist --emptyOutDir
npx vite preview --outDir /tmp/pafe-dist --port 5198 --strictPort   # restart it after a rebuild

node pafe/scripts/profile.mjs --out=pafe/bench/profile.json          # ~15 min: the knob table
node pafe/scripts/soak.mjs --policy=pafe --seconds=300 --t=17.5 --extra='&place=country' --out=pafe/bench/<pass>/soak-pafe.json
node pafe/scripts/score.mjs pafe/bench/<pass>/soak-*.json            # one pass at a time
node pafe/scripts/echo.mjs --out=pafe/bench/echo.json                # ~5 min: the echo's table
node pafe/scripts/charts.mjs                                         # redraw the charts
```

Policies: `native`, `scale:0.85`, `scale:0.7`, `pafe`, `pafe:<headroom>`, `legacy`. A pass is the seven, each after
`sleep 240` to cool, about 9.5 minutes apiece. Before one, check nothing else is busy (`ps -Ao pcpu,comm -r | head`),
leave the machine alone, and run two passes in alternating order. Never score two passes together: each run is a point
on its pass's curves.

## Tuning

`TUNING` in [`core.ts`](core.ts):

| field | default | meaning |
|---|---|---|
| `headroom` | 0.7 | the share of the frame budget the p95 work aims for |
| `over`, `under` | 1, 1.5 | ms over the target before shedding, under it before adding (the deadband) |
| `land` | 0.5 | ms under the target a shed or an addition aims to land |
| `calm` | 20 | s of room on every resource before adding anything |
| `verify` | 10 | s an addition is watched before it is kept |
| `ban`, `banMax` | 60, 600 | s a failed step is off limits, doubling each time it fails again |
| `stuck` | 5 | s overloaded with every knob at its floor before the frame rate drops |
| `lateMax` | 0.05 | share of frames a resource may overrun by itself before it counts as overloaded |
| `slack` | 1.12 | without a GPU timer: overloaded once the p95 frame interval is this far over the budget |
| `ki`, `integralMax`, `decay` | 0.1, 20, 0.85 | how a persistent overload sheds more |
| `speedRate`, `learn` | 0.5, 0.5 | how fast the device-speed estimate and the learned costs follow what is seen |

## Limits and what's next

- **The proof above predates the echo** (and the look of 2026-12-29): run it again with both.
- **Watts.** Repeat the proof with `sudo powermetrics --samplers gpu_power` beside it, so the savings are measured as
  heat rather than busy share.
- **More devices and the High tier.** A Windows GPU, a phone, and High (whose ambient occlusion is not a knob).
- **One more baseline.** drei-style `AdaptiveDpr`, as a policy of its own.
- **Its own repo,** with this README, once the above holds.
- Later: temporal upscaling (where RCAS returns), draw distance as a CPU knob, and a fleet prior.

## Credits

- RCAS, the sharpener in [`three.ts`](three.ts): AMD FidelityFX Super Resolution 1 (MIT licence).
- SSIM: Wang, Bovik, Sheikh and Simoncelli, "Image quality assessment: from error visibility to structural
  similarity", 2004.
- The Bjøntegaard delta: G. Bjøntegaard, VCEG-M33, 2001.
