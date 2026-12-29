// The plants' atlas, public/plants/foliage.png, composed from CC0 Poly Haven maps (sources in README.md).
// Opaque, so no browser premultiplies it: red is detail (the source's luminance divided by its own mean, stored as
// 128 = 1, so the game's palette and seasons still set the colour), green is the cut-out mask. Under the mask's holes
// the detail stays mid grey, so mipmaps fade edges to neutral rather than to black.
// Run from the repo root: node art-src/plants/foliage.mjs (uses ../thefaber's playwright-core and the system Chrome).
import pw from '/Users/hridyesh/Desktop/everything/code/Projects/thefaber/node_modules/playwright-core/index.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

const BASE = 'https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k';
const SOURCES = {
  leaves: 'tree_small_02/tree_small_02_leaves_diff_1k.jpg',
  leavesA: 'tree_small_02/tree_small_02_leaves_alpha_1k.jpg',
  fir: 'fir_tree_01/fir_tree_01_twig_diff_1k.jpg',
  firA: 'fir_tree_01/fir_tree_01_twig_alpha_1k.jpg',
  bark: 'pine_tree_01/pine_tree_01_bark_diff_1k.jpg',
};
const cache = `${tmpdir()}/puzzlecafe-plants`;
mkdirSync(cache, { recursive: true });
const uri = {};
for (const [k, path] of Object.entries(SOURCES)) {
  const file = `${cache}/${path.split('/').pop()}`;
  if (!existsSync(file)) writeFileSync(file, Buffer.from(await (await fetch(`${BASE}/${path}`)).arrayBuffer()));
  uri[k] = `data:image/jpeg;base64,${readFileSync(file).toString('base64')}`;
}

const browser = await pw.chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await browser.newPage();
const png = await page.evaluate(async (uri) => {
  const W = 1024;
  const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = s; });
  const img = {};
  for (const [k, v] of Object.entries(uri)) img[k] = await load(v);
  const canvas = (w, h, fill) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
    c.imageSmoothingQuality = 'high';
    if (fill) { c.fillStyle = fill; c.fillRect(0, 0, w, h); }
    return c;
  };
  const detail = canvas(W, W, 'rgb(128,128,128)');
  const mask = canvas(W, W, '#000');
  const lin = (v) => ((v / 255 + 0.055) / 1.055) ** 2.4;
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // A crop of a source as two sprites: grey detail (mean 128 over what the mask keeps) and white coverage, both
  // carrying the mask (sharpened, which drops the faint shards the source's mask leaves round its islands).
  function sprite(src, alpha, [x, y, w, h], keep = () => true, [lo, hi] = [0.5, 0.65]) {
    const d = canvas(w, h);
    d.drawImage(img[src], x, y, w, h, 0, 0, w, h);
    const px = d.getImageData(0, 0, w, h).data;
    const a = canvas(w, h, '#fff');
    if (alpha) a.drawImage(img[alpha], x, y, w, h, 0, 0, w, h);
    const ap = a.getImageData(0, 0, w, h).data;
    const lum = new Float32Array(w * h);
    let sum = 0;
    let n = 0;
    for (let i = 0; i < w * h; i++) {
      lum[i] = 0.2126 * lin(px[i * 4]) + 0.7152 * lin(px[i * 4 + 1]) + 0.0722 * lin(px[i * 4 + 2]);
      if (ap[i * 4] / 255 > hi) { sum += lum[i]; n++; }
    }
    const mean = sum / Math.max(1, n);
    const grey = new ImageData(w, h);
    const cover = new ImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const v = Math.min(255, Math.round((128 * lum[i]) / mean));
      const k = keep(x + (i % w), y + Math.floor(i / w)) ? Math.round(255 * smooth(lo, hi, ap[i * 4] / 255)) : 0;
      grey.data.set([v, v, v, k], i * 4);
      cover.data.set([255, 255, 255, k], i * 4);
    }
    const [g, c] = [canvas(w, h), canvas(w, h)];
    g.putImageData(grey, 0, 0);
    c.putImageData(cover, 0, 0);
    return { g: g.canvas, c: c.canvas, w, h };
  }
  /** Draw sprite s with its point (px, py) at (x, y), turned by `turn`, scaled by `k`, darkened by `shade`, within `clip`. */
  function stamp(s, x, y, k, turn, [px, py], shade, clip) {
    for (const [ctx, layer] of [[detail, s.g], [mask, s.c]]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(...clip);
      ctx.clip();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.scale(k, k);
      if (ctx === detail && shade !== 1) ctx.filter = `brightness(${shade})`;
      ctx.drawImage(layer, -px, -py);
      ctx.restore();
    }
  }
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  // Broadleaf cluster (0, 0, 512, 512): leafy twigs radiating from the middle, the deepest drawn first and darker.
  // (The source's bark island below and right of the twig is kept out.)
  const twig = sprite('leaves', 'leavesA', [560, 40, 300, 610], (x, y) => x < 852 - Math.max(0, y - 575) * 1.3);
  const sheet = sprite('leaves', 'leavesA', [0, 0, 450, 1000]);
  const leafCell = [0, 0, 512, 512];
  for (let i = 0; i < 7; i++) stamp(sheet, 256 + (rnd() - 0.5) * 90, 256 + (rnd() - 0.5) * 90, 0.3 + rnd() * 0.06, rnd() * 6.28, [225, 500], 0.62 + i * 0.03, leafCell);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.28 + rnd() * 0.4;
    stamp(twig, 256 + Math.cos(a) * 55, 256 + Math.sin(a) * 55, 0.32 + rnd() * 0.08, a + Math.PI / 2, [162, 600], 0.8 + i * 0.015, leafCell);
  }
  // Fir bough (512, 0, 512, 512): its stem at the bottom middle, sprigs down both sides, shorter toward the tip; a darker
  // layer under a lighter one, so it reads as thick with needles.
  const sprig = sprite('fir', 'firA', [312, 402, 350, 400]);
  const firCell = [512, 0, 512, 512];
  for (const [layer, shade] of [[0, 0.5], [1, 0.75], [2, 1.05]]) {
    for (let i = 0; i < 17; i++) {
      const t = (i + layer * 0.33 + rnd() * 0.3) / 17.5;
      const side = i % 2 ? 1 : -1;
      stamp(sprig, 768 - side * 8, 520 - t * 410, 0.52 * (1 - 0.6 * t) * (0.85 + rnd() * 0.3), side * (0.95 - 0.4 * t + (rnd() - 0.5) * 0.3), [178, 398], shade * (0.85 + rnd() * 0.2), firCell);
      if (i % 3 === 0) stamp(sprig, 768, 530 - t * 380, 0.36, (rnd() - 0.5) * 0.5, [178, 398], shade * 0.95, firCell);
    }
    stamp(sprig, 768, 190 - layer * 20, 0.44, (rnd() - 0.5) * 0.2, [178, 398], shade, firCell);
  }
  // Hanging growth (0, 512, 256, 256): strands of leafy twigs down from the top, for willows and creepers.
  const hangCell = [0, 512, 256, 256];
  for (let i = 0; i < 15; i++) {
    let x = 16 + ((i * 7) % 15) * 16 + rnd() * 8;
    const long = 0.35 + 0.65 * rnd();
    for (let y = -10 - rnd() * 20; y < 245 * long; y += 24 + rnd() * 12) {
      x += (rnd() - 0.5) * 7;
      stamp(twig, x, 512 + y, 0.06 + rnd() * 0.03, Math.PI + (rnd() - 0.5) * 1.1, [162, 600], 0.6 + (i / 15) * 0.5, hangCell);
    }
  }
  // A small-leaved spray (256, 512, 256, 256), for birches: twigs fanning up from the foot.
  const sprayCell = [256, 512, 256, 256];
  for (let i = 0; i < 40; i++) {
    const a = (((i * 0.7549) % 1) - 0.5) * 2.1;
    const far = 20 + ((i * 0.5698) % 1) * 150;
    stamp(twig, 384 + Math.sin(a) * far, 750 - Math.cos(a) * far, 0.085 + rnd() * 0.03, a + (rnd() - 0.5) * 1.2, [162, 600], 0.6 + (i / 40) * 0.45, sprayCell);
  }
  // Broad leaves (512, 512, 512, 256), for the rainforest: the same twigs large, in a dome.
  const broadCell = [512, 512, 512, 256];
  for (let i = 0; i < 44; i++) {
    const a = (((i * 0.618) % 1) - 0.5) * Math.PI;
    const far = 0.15 + 0.75 * (i / 44);
    stamp(twig, 768 + Math.sin(a) * far * 190, 775 - Math.cos(a) * far * 130, 0.17 + rnd() * 0.05, a + (rnd() - 0.5) * 0.9, [162, 600], 0.5 + (i / 44) * 0.55, broadCell);
  }
  seed = 1234; // the scrub's own, whatever is drawn before it
  // Bark (0, 768, 256, 256), and plain (256, 768, 256, 256) for what is only painted.
  const bark = sprite('bark', null, [0, 0, 1024, 1024]);
  stamp(bark, 128, 896, 0.25, 0, [512, 512], 1, [0, 768, 256, 256]);
  detail.fillStyle = 'rgb(128,128,128)';
  detail.fillRect(256, 768, 256, 256);
  mask.fillStyle = '#fff';
  mask.fillRect(256, 768, 256, 256);
  // Scrub (512, 768, 512, 256): a low mound of small leaves.
  for (let i = 0; i < 40; i++) {
    const t = (rnd() - 0.5) * 2;
    const x = 768 + t * 200;
    const y = 1000 - Math.sqrt(1 - t * t) * 175 * (0.15 + 0.85 * (i / 40));
    stamp(sheet, x, y, 0.15 + rnd() * 0.05, rnd() * 6.28, [225, 500], 0.65 + (i / 40) * 0.35, [512, 768, 512, 256]);
  }

  const d = detail.getImageData(0, 0, W, W).data;
  const m = mask.getImageData(0, 0, W, W).data;
  const out = new ImageData(W, W);
  for (let i = 0; i < W * W; i++) out.data.set([d[i * 4], m[i * 4], 0, 255], i * 4);
  const o = canvas(W, W);
  o.putImageData(out, 0, 0);
  return o.canvas.toDataURL('image/png');
}, uri);
writeFileSync('public/plants/foliage.png', Buffer.from(png.split(',')[1], 'base64'));
await browser.close();
console.log('public/plants/foliage.png');
