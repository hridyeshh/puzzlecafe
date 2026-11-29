// PAFE knob profiling: what each level of each knob costs the GPU and what it does to the picture, measured on this
// device (the reference: the fanless M4 Air, Medium at 2880×1620) in three scenes. Writes the measurements and prints
// the cost and quality tables for pafe/fidelity.ts. Against a build served by `npx vite build --outDir <dir> && npx vite preview --outDir <dir> --port 5198`
// (not the dev server: an edit to src would reload the page mid-run):
//
//   node pafe/scripts/profile.mjs --out=pafe/bench/profile.json
//
// Cost: each level against every knob at its best, in turn and twice, from the GPU timer's per-second means after a
// second to settle (the scene is still: parked, the clock running). Quality: SSIM of the same frozen instant at that
// level against the best, at the display's pixels. The render scale is the whole chain's (the pixel ratio).
import { writeFileSync } from 'node:fs';
import { launch, openGame, pause, poke, resume, ssim, still } from './lib.mjs';

const out = process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? 'pafe/bench/profile.json';
const SCENES = [
  ['coast at midday', 't=12&weather=clear'],
  ['country at golden hour', 'place=country&t=17.6&weather=clear'],
  ['city at night', 'place=city&t=21&weather=clear'],
];
const SCALES = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1];
const BEST = [10, 2, 1]; // scale 1, shadows 4096, bloom at a quarter
const TIMED = { scale: [8, 6, 4, 2, 0], shadows: [1, 0], bloom: [0] };
const KNOB = { scale: 0, shadows: 1, bloom: 2 };

const wait = async (page, ms) => {
  for (let left = ms; left > 0; left -= 1000) {
    await poke(page);
    await page.waitForTimeout(Math.min(1000, left));
  }
};
const setLevels = (page, levels) => page.evaluate((levels) => levels.forEach((l, i) => globalThis.puzzlecafe.fidelity.set(globalThis.puzzlecafe.fidelity.spec.knobs[i].id, l)), levels);
/** Mean GPU and CPU ms a frame over ~2 s at these levels, after 1.2 s to settle. */
async function time(page, levels) {
  await setLevels(page, levels);
  await wait(page, 1200);
  const from = await page.evaluate(() => globalThis.puzzlecafe.fidelity.log.length);
  await wait(page, 2200);
  const entries = await page.evaluate((from) => globalThis.puzzlecafe.fidelity.log.slice(from), from);
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return { gpu: mean(entries.map((e) => e.gpu).filter((g) => g !== null)), cpu: mean(entries.map((e) => e.cpu)) };
}

const browser = await launch();
const scenes = [];
for (const [name, query] of SCENES) {
  const { context, page, errors } = await openGame(browser, `pafe=fixed&${query}`);
  await setLevels(page, BEST);
  await wait(page, 8000);
  const saving = {};
  const best = [];
  for (let round = 0; round < 2; round++) {
    for (const [id, levels] of Object.entries(TIMED)) {
      for (const level of levels) {
        const ref = await time(page, BEST);
        const at = BEST.slice();
        at[KNOB[id]] = level;
        const t = await time(page, at);
        best.push(ref);
        ((saving[id] ??= {})[level] ??= []).push(ref.gpu - t.gpu);
      }
    }
  }
  const back = await pause(page);
  const ref = await still(page, BEST);
  const noise = ssim(ref, await still(page, BEST));
  const quality = { scale: {}, shadows: {}, bloom: {} };
  const shot = async (id, level) => {
    const at = BEST.slice();
    at[KNOB[id]] = level;
    return ssim(ref, await still(page, at));
  };
  for (let l = 0; l < 10; l++) quality.scale[l] = await shot('scale', l);
  for (const l of [0, 1]) quality.shadows[l] = await shot('shadows', l);
  quality.bloom[0] = await shot('bloom', 0);
  await resume(page, back);
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  scenes.push({ name, query, saving, quality, noise, gpu: mean(best.map((b) => b.gpu)), cpu: mean(best.map((b) => b.cpu)), errors: errors.slice(0, 5) });
  console.log(name, JSON.stringify(scenes.at(-1)));
  await context.close();
}
await browser.close();

// Tables. Savings are against the best; costs count up from each knob's cheapest level.
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const med = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2;
};
const save = (id, l) => mean(scenes.map((s) => med(s.saving[id][l])));
// The render scale's GPU work as a + b·r²: b from every timed level of every scene (least squares through the origin).
let num = 0;
let den = 0;
for (const s of scenes) {
  for (const l of TIMED.scale) {
    const x = 1 - SCALES[l] ** 2;
    num += med(s.saving.scale[l]) * x;
    den += x * x;
  }
}
const b = num / den;
const cost = {
  scale: SCALES.map((r) => b * (r * r - 0.25)),
  shadows: [0, save('shadows', 0) - save('shadows', 1), save('shadows', 0)],
  bloom: [0, save('bloom', 0)],
};
const q = (id, l) => Math.min(1, mean(scenes.map((s) => s.quality[id][l] / s.noise)));
const quality = {
  scale: [...SCALES.slice(0, 10).map((_, l) => q('scale', l)), 1],
  shadows: [q('shadows', 0), q('shadows', 1), 1],
  bloom: [q('bloom', 0), 1],
};
const base = { gpu: mean(scenes.map((s) => s.gpu)) - cost.scale[10] - cost.shadows[2] - cost.bloom[1], cpu: mean(scenes.map((s) => s.cpu)) };
const r3 = (xs) => xs.map((x) => Math.round(x * 1000) / 1000);
// Qualities to 4 places: at 3, nearby levels tie (0.9 and 0.95 both 0.982), and the engine never climbs a step that gains nothing.
const r4 = (xs) => xs.map((x) => Math.round(x * 1e4) / 1e4);
const table = { b, cost: Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, r3(v)])), quality: Object.fromEntries(Object.entries(quality).map(([k, v]) => [k, r4(v)])), base: { gpu: r3([base.gpu])[0], cpu: r3([base.cpu])[0] } };
writeFileSync(out, JSON.stringify({ date: '2026-11-29', device: 'reference', scenes, table }, null, 1));
console.log(JSON.stringify(table, null, 1));
