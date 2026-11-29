// PAFE's charts for pafe/README.md, drawn as SVG straight from the bench data (no dependencies), so they redraw
// whenever the data changes:
//
//   node pafe/scripts/charts.mjs
//
// Colors: the dataviz reference palette's first three categorical slots, in fixed order (PAFE, fixed settings, the
// old governor), validated for colour-blind separation; text stays in the inks. White cards, so they read on GitHub's
// dark theme too.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const dir = new URL('..', import.meta.url).pathname;
const C = { pafe: '#257de0', fixed: '#f47230', gov: '#00b894', old: '#9a9a9a', ink: '#1a1a1a', soft: '#666666', grid: '#e7e7e7', axis: '#c2c2c2' };
const FONT = 'system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif';
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const med = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2;
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const t = (x, y, s, o = {}) =>
  `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${o.size ?? 11}" fill="${o.fill ?? C.soft}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.weight ? ` font-weight="${o.weight}"` : ''}>${esc(s)}</text>`;
const line = (pts, color, dash) =>
  `<polyline points="${pts.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const dot = (x, y, color, shape) =>
  shape === 'diamond'
    ? `<path d="M${x.toFixed(1)} ${(y - 7).toFixed(1)}l7 7l-7 7l-7 -7z" fill="${color}" stroke="#fff" stroke-width="2"/>`
    : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${color}" stroke="#fff" stroke-width="2"/>`;

/** A white card with a title, a subtitle and a legend row ([label, color, 'line' | 'bar' | 'diamond' | 'dash']). */
function card(w, h, title, subtitle, legend, body) {
  let lx = 24;
  const items = legend
    .map(([label, color, kind = 'line']) => {
      const swatch =
        kind === 'bar' ? `<rect x="${lx}" y="64" width="12" height="10" rx="2" fill="${color}"/>`
        : kind === 'diamond' ? dot(lx + 8, 69, color, 'diamond')
        : kind === 'dash' ? line([[lx, 69], [lx + 18, 69]], color, '5 4')
        : line([[lx, 69], [lx + 18, 69]], color) + dot(lx + 9, 69, color);
      const gap = kind === 'bar' || kind === 'diamond' ? 20 : 25;
      const out = swatch + t(lx + gap, 73, label, { size: 12 });
      lx += gap + label.length * 6.4 + 22;
      return out;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FONT}"><rect width="${w}" height="${h}" rx="12" fill="#fff"/>${t(24, 32, title, { size: 16, fill: C.ink, weight: 600 })}${t(24, 51, subtitle, { size: 12.5 })}${items}${body}</svg>\n`;
}

/** Gridlines, ticks and axis titles for one panel; returns its scales. */
function axes({ x, y, w, h, xr, yr, xt, yt, xf = String, yf = String, xl, yl, title }) {
  const sx = (v) => x + ((v - xr[0]) / (xr[1] - xr[0])) * w;
  const sy = (v) => y + h - ((v - yr[0]) / (yr[1] - yr[0])) * h;
  let s = title ? t(x, y - 12, title, { size: 12.5, fill: C.ink, weight: 600 }) : '';
  for (const v of yt) s += `<line x1="${x}" x2="${x + w}" y1="${sy(v).toFixed(1)}" y2="${sy(v).toFixed(1)}" stroke="${C.grid}"/>` + t(x - 6, sy(v) + 4, yf(v), { anchor: 'end' });
  for (const v of xt) s += t(sx(v), y + h + 16, xf(v), { anchor: 'middle' });
  s += `<line x1="${x}" x2="${x + w}" y1="${y + h}" y2="${y + h}" stroke="${C.axis}"/>`;
  if (xl) s += t(x + w / 2, y + h + 34, xl, { anchor: 'middle' });
  if (yl) s += `<text transform="translate(${x - 46} ${y + h / 2}) rotate(-90)" font-size="11" fill="${C.soft}" text-anchor="middle">${esc(yl)}</text>`;
  return { sx, sy, s };
}

/** One soak run scored as pafe/scripts/score.mjs does: quality, GPU busy, seconds with a hitch. */
function run(pass, policy) {
  const r = JSON.parse(readFileSync(`${dir}bench/${pass}/soak-${policy}.json`, 'utf8'));
  const log = r.log.filter((e) => e.t > 15 && !e.idle);
  return { Q: mean(r.quality.map((q) => q.ssim)), W: 100 * mean(log.filter((e) => e.busy !== null).map((e) => e.busy)), hitch: (100 * log.filter((e) => e.f99 > 25).length) / log.length, log: r.log };
}
const PASSES = [['rep3', 'Pass 1'], ['rep4', 'Pass 2 (reverse order)']];

function quality() {
  let body = '';
  PASSES.forEach(([pass, label], i) => {
    const a = axes({ x: 80 + i * 350, y: 118, w: 290, h: 220, xr: [40, 72], yr: [0.935, 1], xt: [40, 50, 60, 70], yt: [0.94, 0.96, 0.98, 1], xf: (v) => `${v}%`, yf: (v) => v.toFixed(2), xl: 'GPU busy (share of each second)', yl: i ? '' : 'picture quality (SSIM against native)', title: label });
    const at = (p) => {
      const r = run(pass, p);
      return [a.sx(r.W), a.sy(r.Q)];
    };
    const fixed = ['scale@0.7', 'scale@0.85', 'native'].map(at).sort((u, v) => u[0] - v[0]);
    const pafe = ['pafe@0.55', 'pafe', 'pafe@0.85'].map(at).sort((u, v) => u[0] - v[0]);
    const gov = at('legacy');
    body += a.s;
    body += line(fixed, C.fixed) + line(pafe, C.pafe) + fixed.map(([x, y]) => dot(x, y, C.fixed)).join('') + pafe.map(([x, y]) => dot(x, y, C.pafe)).join('') + dot(gov[0], gov[1], C.gov, 'diamond');
    body += t(pafe[0][0] + 9, pafe[0][1] + 4, 'PAFE', { fill: C.ink }) + t(fixed[0][0] + 9, fixed[0][1] + 14, 'fixed', { fill: C.ink });
  });
  return card(760, 400, 'Picture quality against GPU work', 'Each point is one 5-minute drive: country at golden hour, Medium, fanless M4 Air. Up and left is better.', [['PAFE (headroom 0.55, 0.7, 0.85)', C.pafe], ['fixed scale (0.7, 0.85, native)', C.fixed], ['old governor', C.gov, 'diamond']], body);
}

function smoothness() {
  const rows = [['native', 'native', C.fixed], ['scale@0.85', 'scale 0.85', C.fixed], ['scale@0.7', 'scale 0.7', C.fixed], ['legacy', 'old governor', C.gov], ['pafe@0.85', 'PAFE 0.85', C.pafe], ['pafe', 'PAFE 0.7', C.pafe], ['pafe@0.55', 'PAFE 0.55', C.pafe]];
  const [bh, gap, y0] = [16, 10, 112];
  let body = '';
  PASSES.forEach(([pass, label], i) => {
    const [x0, w] = [i ? 470 : 118, 220];
    const sx = (v) => x0 + (v / 20) * w;
    const bottom = y0 + rows.length * (bh + gap);
    body += t(x0, y0 - 12, label, { size: 12.5, fill: C.ink, weight: 600 });
    for (const v of [0, 5, 10, 15, 20]) body += `<line x1="${sx(v)}" x2="${sx(v)}" y1="${y0 - 4}" y2="${bottom - gap}" stroke="${C.grid}"/>` + t(sx(v), bottom + 8, `${v}%`, { anchor: 'middle' });
    rows.forEach(([p, name, color], k) => {
      const y = y0 + k * (bh + gap);
      const v = run(pass, p).hitch;
      if (!i) body += t(x0 - 10, y + 12, name, { anchor: 'end' });
      body += `<rect x="${x0}" y="${y}" width="${Math.max(2, sx(v) - x0).toFixed(1)}" height="${bh}" rx="3" fill="${color}"/>` + t(sx(v) + 6, y + 12, `${v.toFixed(1)}%`, { fill: C.ink });
    });
  });
  return card(760, 330, 'Seconds with a hitch (a frame over 25 ms)', 'Share of each 5-minute drive, lower is smoother. PAFE had 99.9–100% of frames on time in every run.', [['PAFE', C.pafe, 'bar'], ['fixed scale', C.fixed, 'bar'], ['old governor', C.gov, 'bar']], body);
}

function knob() {
  const p = JSON.parse(readFileSync(`${dir}bench/profile.json`, 'utf8'));
  const save = (id, l) => mean(p.scenes.map((s) => med(s.saving[id][l])));
  const lost = (id, l) => 1 - Math.min(1, mean(p.scenes.map((s) => s.quality[id][l] / s.noise)));
  const levels = [[8, '0.9'], [6, '0.8'], [4, '0.7'], [2, '0.6'], [0, '0.5']];
  const a = axes({ x: 84, y: 110, w: 620, h: 230, xr: [-2, 5], yr: [0, 0.06], xt: [-2, -1, 0, 1, 2, 3, 4, 5], yt: [0, 0.02, 0.04, 0.06], xf: (v) => `${v} ms`, yf: (v) => v.toFixed(2), xl: 'GPU ms saved per frame, against scale 1', yl: 'SSIM lost' });
  let body = a.s + `<line x1="${a.sx(0)}" x2="${a.sx(0)}" y1="110" y2="340" stroke="${C.axis}"/>` + t(a.sx(4.95), a.sy(0.003), 'better ↘', { anchor: 'end' });
  for (const [id, color, side] of [['scale', C.old, -1], ['canvas', C.pafe, 1]]) {
    const pts = levels.map(([l]) => [a.sx(save(id, l)), a.sy(lost(id, l))]);
    body += line(pts, color) + pts.map(([x, y]) => dot(x, y, color)).join('');
    body += pts.map(([x, y], k) => t(x + side * 9, y + (side < 0 ? -7 : 15), levels[k][1], { anchor: side < 0 ? 'end' : undefined })).join('');
  }
  return card(760, 390, 'The render-scale knob: whole chain against scene pass', 'Each point is one scale step (labelled), the mean of three scenes. The whole chain saves more at every step.', [['whole chain (pixel ratio), kept', C.pafe], ['scene pass + RCAS upscale, replaced', C.old]], body);
}

function controller() {
  const native = run('rep4', 'native').log;
  const pafe = run('rep4', 'pafe').log;
  const a = axes({ x: 70, y: 112, w: 650, h: 170, xr: [0, 300], yr: [0, 20], xt: [], yt: [0, 5, 10, 15, 20], yf: (v) => `${v} ms`, yl: 'GPU ms (p95 each second)' });
  const b = axes({ x: 70, y: 316, w: 650, h: 74, xr: [0, 300], yr: [0.5, 1], xt: [0, 60, 120, 180, 240, 300], yt: [0.5, 0.75, 1], xf: (v) => `${v} s`, yf: (v) => v.toFixed(2), xl: 'time into the drive', yl: 'scale' });
  // Lines break where the soak paused for a quality sample.
  const segments = (log, f, sx, sy) => {
    const out = [[]];
    for (const e of log) {
      if (e.idle || f(e) === null || e.t > 300) out.push([]);
      else out.at(-1).push([sx(e.t), sy(f(e))]);
    }
    return out.filter((s) => s.length > 1);
  };
  let body = a.s + b.s + line([[a.sx(0), a.sy(11.67)], [a.sx(300), a.sy(11.67)]], C.soft, '5 4') + t(a.sx(3), a.sy(11.67) - 6, 'target: 70% of the 16.7 ms frame');
  for (const s of segments(native, (e) => e.gpu95, a.sx, a.sy)) body += line(s, C.fixed);
  for (const s of segments(pafe, (e) => e.gpu95, a.sx, a.sy)) body += line(s, C.pafe);
  const steps = [];
  for (const e of pafe.filter((x) => x.t <= 300)) {
    if (steps.length) steps.push([b.sx(e.t), steps.at(-1)[1]]);
    steps.push([b.sx(e.t), b.sy(e.values[0])]);
  }
  body += line(steps, C.pafe);
  return card(760, 450, 'How PAFE holds the GPU under its target', 'One drive each (pass 2). Top: GPU work per second. Bottom: the render scale PAFE chose meanwhile.', [['PAFE', C.pafe], ['native (nothing adapts)', C.fixed], ['target', C.soft, 'dash']], body);
}

mkdirSync(`${dir}charts`, { recursive: true });
for (const [name, svg] of Object.entries({ 'quality-vs-gpu': quality(), smoothness: smoothness(), 'scale-knob': knob(), controller: controller() })) {
  writeFileSync(`${dir}charts/${name}.svg`, svg);
  console.log(`charts/${name}.svg`, svg.length, 'bytes');
}
