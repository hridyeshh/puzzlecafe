// PAFE soak: drives the game headless on autodrive under one frame-rate policy, logs its telemetry every second
// (`puzzlecafe.fidelity.log`) and, every --sample seconds, the quality it delivered: the same frozen instant drawn as
// delivered and at native settings, compared by SSIM. Against a build served by `npx vite build --outDir <dir> && npx vite preview --outDir <dir> --port 5198`
// (not the dev server: an edit to src would reload the page mid-run):
//
//   node pafe/scripts/soak.mjs --policy=pafe --seconds=360 --out=pafe/bench/soak-pafe.json
//
// Policies: pafe (the engine, headroom 0.7), pafe:0.55 (another headroom), legacy (the governor it replaced), native
// (Medium, nothing moves), scale:0.85 (native but a fixed render scale, as games without adaptation do).
// --extra adds to the URL (e.g. '&place=city'); --keep carries localStorage (the engine's calibration) between runs.
// Score a set of runs with pafe/scripts/score.mjs.
import { existsSync, writeFileSync } from 'node:fs';
import { launch, openGame, pause, resume, ssim, still } from './lib.mjs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const policy = arg('policy', 'pafe');
const seconds = Number(arg('seconds', 360));
const sample = Number(arg('sample', 30));
const out = arg('out', `pafe/bench/soak-${policy.replace(':', '@')}.json`);
const extra = arg('extra', '');
const hours = arg('t', '17.5'); // the game clock at the start (an hour of it passes every two minutes)
const keep = arg('keep', '');
const NATIVE = [10, 1, 1]; // Medium: scale 1, shadows 2048, bloom at a quarter
const SCALES = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1];

const [kind, value] = policy.split(':');
const query = { pafe: `pafe=on${value ? `&headroom=${value}` : ''}`, legacy: 'pafe=off', native: 'pafe=fixed', scale: 'pafe=fixed' }[kind];
if (!query) throw new Error(`unknown policy ${policy}`);
const browser = await launch();
const { context, page, errors } = await openGame(browser, `${query}&auto&cruise=22&weather=clear&t=${hours}${extra}`, { storageState: keep && existsSync(keep) ? keep : undefined });
if (kind === 'scale') await page.evaluate((l) => globalThis.puzzlecafe.fidelity.set('scale', l), SCALES.indexOf(Number(value)));
const native = await page.evaluate(() => Math.min(devicePixelRatio, 1.5)); // Medium's pixel ratio

const quality = [];
const began = Date.now();
let next = sample * 1000;
while (Date.now() - began < seconds * 1000) {
  await page.waitForTimeout(Math.max(0, Math.min(next, seconds * 1000) - (Date.now() - began)));
  if (Date.now() - began >= seconds * 1000) break;
  next += sample * 1000;
  const back = await pause(page);
  const t = await page.evaluate(() => globalThis.puzzlecafe.fidelity.state.t);
  const delivered = await still(page, back.levels, back.ratio);
  const reference = await still(page, NATIVE, native);
  await resume(page, back);
  quality.push({ t: Math.round(t), levels: back.levels, ratio: back.ratio, ssim: ssim(reference, delivered) });
  const e = await page.evaluate(() => globalThis.puzzlecafe.fidelity.log.at(-2));
  const f = (x) => (x === null ? '–' : x.toFixed(1));
  console.log(`${String(e.t).padStart(4)} s  gpu ${f(e.gpu)} busy ${e.busy === null ? '–' : Math.round(e.busy * 100)}%  cpu ${f(e.cpu)}  f99 ${f(e.f99)}  [${e.values}] ${e.rate} fps  ssim ${quality.at(-1).ssim.toFixed(4)}`);
}
const log = await page.evaluate(() => globalThis.puzzlecafe.fidelity.log);
if (keep) await context.storageState({ path: keep });
await browser.close();
writeFileSync(out, JSON.stringify({ policy, seconds, extra, hours, date: new Date().toISOString(), quality, errors: errors.slice(0, 40), log }));
console.log(`wrote ${out}: ${log.length} s of telemetry, ${quality.length} quality samples, ${errors.length} errors`);
