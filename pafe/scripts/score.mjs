// The PAFE benchmark: scores soak runs (pafe/scripts/soak.mjs) the way video codecs are compared, by Bjøntegaard
// delta: how much GPU work one policy needs against another at equal perceived quality.
//
//   node pafe/scripts/score.mjs pafe/bench/soak-*.json
//
// Per run: quality Q (mean SSIM of the frames delivered against native frames of the same instants), GPU work W (mean
// share of each second the GPU was busy: what heats the chip), smoothness (share of frames on time; seconds with a
// frame over 25 ms). BD-GPU compares the engine's runs (pafe, pafe:<headroom>) with fixed settings (native,
// scale:<r>), each a curve of ln W against Q, averaged over the Q range both cover (piecewise linear between runs;
// codecs fit cubics through four points). Negative: the engine needs less GPU for the same picture. The old governor
// (legacy) is put against both curves.
import { readFileSync } from 'node:fs';

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const rows = process.argv.slice(2).map((file) => {
  const r = JSON.parse(readFileSync(file, 'utf8'));
  const log = r.log.filter((e) => e.t > 15 && !e.idle); // past the start; not the seconds a quality sample paused
  const frames = log.reduce((n, e) => n + e.frames, 0);
  const minutes = [];
  for (let m = 0; m * 60 < (log.at(-1)?.t ?? 0); m++) minutes.push(Math.round(100 * mean(log.filter((e) => e.t > m * 60 && e.t <= (m + 1) * 60 && e.busy !== null).map((e) => e.busy))));
  return {
    policy: r.policy,
    Q: mean(r.quality.map((q) => q.ssim)),
    W: mean(log.filter((e) => e.busy !== null).map((e) => e.busy)),
    gpu: mean(log.filter((e) => e.gpu !== null).map((e) => e.gpu)),
    cpu: mean(log.map((e) => e.cpu)),
    fps: frames / log.length,
    onTime: 1 - log.reduce((n, e) => n + e.late, 0) / frames,
    hitchy: log.filter((e) => e.f99 > 25).length / log.length,
    scale: mean(log.map((e) => e.values[0])),
    changes: log.slice(1).filter((e, i) => e.values.some((v, k) => v !== log[i].values[k]) || e.rate !== log[i].rate).length,
    minutes,
  };
});

const pct = (x) => `${(100 * x).toFixed(1)}%`;
console.log('| policy | quality (SSIM) | GPU busy | GPU ms/frame | CPU ms | fps | frames on time | seconds with a hitch | mean scale | changes | GPU busy by minute |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) {
  console.log(`| ${r.policy} | ${r.Q.toFixed(4)} | ${pct(r.W)} | ${r.gpu.toFixed(2)} | ${r.cpu.toFixed(2)} | ${r.fps.toFixed(1)} | ${pct(r.onTime)} | ${pct(r.hitchy)} | ${r.scale.toFixed(2)} | ${r.changes} | ${r.minutes.join(' ')} |`);
}

/** ln W at quality q along a curve of [Q, ln W] points sorted by Q (piecewise linear). */
function at(curve, q) {
  for (let i = 0; i < curve.length - 1; i++) {
    const [[q0, w0], [q1, w1]] = [curve[i], curve[i + 1]];
    if (q <= q1) return w0 + ((w1 - w0) * (q - q0)) / (q1 - q0 || 1);
  }
  return curve.at(-1)[1];
}
const curve = (rs) => rs.map((r) => [r.Q, Math.log(r.W)]).sort((a, b) => a[0] - b[0]);
const fixed = curve(rows.filter((r) => r.policy === 'native' || r.policy.startsWith('scale:')));
const engine = curve(rows.filter((r) => r.policy === 'pafe' || r.policy.startsWith('pafe:')));
if (fixed.length >= 2 && engine.length >= 1) {
  const lo = Math.max(fixed[0][0], engine[0][0]);
  const hi = Math.min(fixed.at(-1)[0], engine.at(-1)[0]);
  if (engine.length >= 2 && hi > lo) {
    let sum = 0;
    for (let i = 0; i <= 200; i++) {
      const q = lo + ((hi - lo) * i) / 200;
      sum += at(engine, q) - at(fixed, q);
    }
    console.log(`\nBD-GPU (engine against fixed settings, SSIM ${lo.toFixed(4)}–${hi.toFixed(4)}): ${pct(Math.exp(sum / 201) - 1)}`);
  }
  for (const r of rows.filter((x) => x.policy.startsWith('pafe') || x.policy === 'legacy')) {
    if (r.Q < fixed[0][0] || r.Q > fixed.at(-1)[0]) continue;
    console.log(`${r.policy}: ${pct(r.W / Math.exp(at(fixed, r.Q)) - 1)} GPU against fixed settings of the same quality (SSIM ${r.Q.toFixed(4)})`);
  }
  // The old governor against the engine directly, where its quality falls inside the engine's curve.
  for (const r of rows.filter((x) => x.policy === 'legacy')) {
    if (engine.length < 2 || r.Q < engine[0][0] || r.Q > engine.at(-1)[0]) console.log(`legacy: SSIM ${r.Q.toFixed(4)}, outside the engine's curve (${engine[0][0].toFixed(4)}–${engine.at(-1)[0].toFixed(4)})`);
    else console.log(`the engine at the old governor's quality (SSIM ${r.Q.toFixed(4)}): ${pct(Math.exp(at(engine, r.Q)) / r.W - 1)} GPU against it`);
  }
}
