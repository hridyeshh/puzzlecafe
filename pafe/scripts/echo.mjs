// What the echo (../echo.ts) saves and what it does to the picture, in a few places. For each: GPU and CPU ms of drawn and
// echoed frames, whole game steps back to back; the echoed frame against the same instant drawn (SSIM), beside what
// showing the last frame twice would score; and the game driven live with the echo on and off. Needs the game served on
// --port (as for soak.mjs; the dev server will do if no source file changes meanwhile):
//
//   node pafe/scripts/echo.mjs --port=5198 --seconds=20 --out=pafe/bench/echo.json
//
// --only=coast does one place.
import { writeFileSync } from 'node:fs';
import { launch, openGame, ssim } from './lib.mjs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const port = Number(arg('port', 5198));
const seconds = Number(arg('seconds', 20));
const VIEWS = {
  coast: 'at=-251,619,-0.56&weather=clear&t=17.5',
  rainforest: 'place=rainforest&weather=clear&t=10.5',
  city: 'place=prakashi&weather=clear&t=21',
};
const only = arg('only', '');
const mid = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? null;
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const browser = await launch();
const views = [];
for (const [name, query] of Object.entries(VIEWS)) {
  if (only && name !== only) continue;
  const view = { name, query, ssim: [], drive: {} };

  // Stepped by hand, at full size with every knob held.
  const { page, context } = await openGame(browser, `pafe=fixed&fps=max&auto&cruise=30&${query}`, { port });
  await page.waitForTimeout(5000);
  const costs = await page.evaluate(async (n) => {
    const { renderer, pipeline, echo, fidelity } = globalThis.puzzlecafe;
    fidelity.frame = () => {}; // its own reads of the timer would get in the way
    const loop = renderer._animation._animationLoop;
    renderer.setAnimationLoop(null);
    renderer._animation.stop();
    document.body.classList.add('frozen');
    const nf = renderer._nodes.nodeFrame;
    let t = performance.now() + 5;
    const step = () => {
      nf.frameId++;
      nf.time += 1 / 60;
      nf.deltaTime = 1 / 60;
      renderer.info.frame = nf.frameId;
      loop((t += 1000 / 60));
    };
    const done = () => renderer.backend.device.queue.onSubmittedWorkDone();
    const out = { drawn: [], echoed: [], drawnCpu: [], echoedCpu: [] };
    for (let i = 0; i < n; i++) {
      const fit = echo.fits();
      const a = performance.now();
      step();
      const cpu = performance.now() - a;
      const gpu = await renderer.resolveTimestampsAsync('render');
      const made = fit && !echo.fits();
      if (i <= 5) continue;
      (made ? out.echoed : out.drawn).push(gpu);
      (made ? out.echoedCpu : out.drawnCpu).push(cpu);
    }
    globalThis.rig = {
      // On until the frame just drawn is one the next may be made from.
      async on(n) {
        for (let i = 0; i < n || (!echo.fits() && i < n + 6); i++) {
          step();
          if (i % 4 === 3) await done();
        }
        await done();
        return echo.fits();
      },
      async next() {
        step();
        await done();
      },
      async truth() {
        renderer.info.frame = ++nf.frameId;
        pipeline.render();
        await done();
      },
      speed: () => Math.round(globalThis.puzzlecafe.car.speed() * 3.6),
    };
    return out;
  }, 60);
  view.drawn = { gpu: mid(costs.drawn), cpu: mid(costs.drawnCpu) };
  view.echoed = { gpu: mid(costs.echoed), cpu: mid(costs.echoedCpu) };
  const shot = async () => {
    await page.waitForTimeout(60);
    return page.screenshot({ type: 'png' });
  };
  for (let k = 0; k < 2; k++) {
    if (!(await page.evaluate(() => rig.on(50)))) continue;
    const before = await shot();
    await page.evaluate(() => rig.next());
    const made = await shot();
    await page.evaluate(() => rig.truth());
    const truth = await shot();
    view.ssim.push({ speed: await page.evaluate(() => rig.speed()), echo: ssim(made, truth), repeat: ssim(before, truth) });
  }
  await context.close();

  // Live, with every knob held: off, on, on, off, so the machine warming up weighs on both alike. From the 6th second.
  for (const way of ['off', 'on', 'on', 'off']) {
    const live = await openGame(browser, `pafe=fixed&auto&cruise=30&echo=${way}&${query}`, { port });
    await live.page.waitForTimeout((6 + seconds / 2) * 1000);
    const log = (await live.page.evaluate(() => globalThis.puzzlecafe.fidelity.log)).slice(6);
    await live.context.close();
    (view.drive[way] ??= []).push(...log);
  }
  for (const [way, log] of Object.entries(view.drive)) {
    const frames = log.reduce((n, e) => n + e.frames, 0);
    view.drive[way] = {
      seconds: log.length,
      busy: mean(log.filter((e) => e.busy !== null).map((e) => e.busy)),
      cpu: mean(log.map((e) => (e.cpu * (e.frames - e.echoes) + (e.echoCpu ?? 0) * e.echoes) / 1000)),
      echoed: log.reduce((n, e) => n + e.echoes, 0) / frames,
      onTime: 1 - log.reduce((n, e) => n + e.late, 0) / frames,
      fps: frames / log.length,
    };
  }
  views.push(view);
  const f = (x, d = 2) => (x === null || x === undefined ? '–' : x.toFixed(d));
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  const { on, off } = view.drive;
  console.log(`${name}: drawn gpu ${f(view.drawn.gpu)} cpu ${f(view.drawn.cpu)}   echoed gpu ${f(view.echoed.gpu)} cpu ${f(view.echoed.cpu)}`);
  console.log(`  ssim against the frame drawn: ${view.ssim.map((s) => `${f(s.echo, 3)} (repeated ${f(s.repeat, 3)}) at ${s.speed} km/h`).join(', ')}`);
  console.log(`  driving: gpu busy ${pct(off.busy)} → ${pct(on.busy)}, cpu busy ${pct(off.cpu)} → ${pct(on.cpu)}, on time ${pct(off.onTime)} → ${pct(on.onTime)}, ${f(off.fps, 0)} → ${f(on.fps, 0)} fps, ${pct(on.echoed)} echoed`);
}
await browser.close();
const out = arg('out', '');
if (out) writeFileSync(out, JSON.stringify({ date: new Date().toISOString(), views }, null, 1));
