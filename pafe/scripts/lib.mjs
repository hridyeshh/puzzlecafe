// Shared by the PAFE scripts: headless Chrome on the real GPU, the game at the reference viewport, frozen frames (the
// same instant drawn at different settings), and SSIM between two of them. Nothing beyond Node and playwright-core.
import { inflateSync } from 'node:zlib';

// playwright-core comes from the sibling repo thefaber (this one has none); the browser is the system Chrome.
const { chromium } = (await import('/Users/hridyesh/Desktop/everything/code/Projects/thefaber/node_modules/playwright-core/index.js')).default;

export const launch = () =>
  chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--mute-audio'],
  });

/** The game in a fresh page at the reference viewport (1920×1080 at 2×, so Medium draws 2880×1620), once it draws. */
export async function openGame(browser, query, { storageState, port = 5198 } = {}) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, storageState });
  // Seeded, so autodrive takes the same turns in every run (it picks them with Math.random).
  await context.addInitScript(() => {
    let seed = 1;
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // ?play asks to sign in first (since 2026-12-03): a local account hint lets the drive start (no backend needed).
    localStorage.setItem('puzzlecafe.account', JSON.stringify({ email: 'bench@example.invalid', name: 'Bench' }));
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`http://localhost:${port}/?play&debug&q=medium&seed=1&${query}`);
  await page.waitForFunction(() => globalThis.puzzlecafe?.fidelity?.log?.length > 2, null, { timeout: 180_000 });
  await page.addStyleTag({ content: 'body.frozen > :not(canvas) { visibility: hidden !important; }' });
  return { context, page, errors };
}

/** Keep the game from counting as idle (parked, nobody at the controls), which halves its frame rate. */
export const poke = (page) => page.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { code: 'F13' })));

/**
 * Stop the game's loop: the canvas keeps its last frame and three's clock stops. (setAnimationLoop(null) alone only
 * drops the callback: three's own requestAnimationFrame goes on advancing the clock, so water and grass moved between
 * two "frozen" frames.) Returns what to put back.
 */
export const pause = (page) =>
  page.evaluate(() => {
    const { renderer, fidelity } = globalThis.puzzlecafe;
    globalThis.pafeLoop = renderer._animation._animationLoop;
    renderer.setAnimationLoop(null);
    renderer._animation.stop();
    document.body.classList.add('frozen');
    return { levels: [...fidelity.state.levels], ratio: renderer.getPixelRatio() };
  });

/** Draw the paused instant again at these knob levels (and this pixel ratio, if given), and take it (PNG, at the display's pixels). */
export async function still(page, levels, ratio) {
  await page.evaluate(
    async ({ levels, ratio }) => {
      const { renderer, pipeline, fidelity } = globalThis.puzzlecafe;
      fidelity.spec.knobs.forEach((k, i) => fidelity.set(k.id, levels[i]));
      if (ratio && renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
      // Passes draw once per frame id: a new id each time (the clock stays put). Twice, so resized targets settle.
      for (let i = 0; i < 2; i++) {
        const nodeFrame = renderer._nodes.nodeFrame;
        renderer.info.frame = ++nodeFrame.frameId;
        pipeline.render();
      }
      await renderer.backend.device.queue.onSubmittedWorkDone();
    },
    { levels, ratio },
  );
  await page.waitForTimeout(80);
  return page.screenshot({ type: 'png' });
}

export const resume = (page, back) =>
  page.evaluate((back) => {
    const { renderer, fidelity } = globalThis.puzzlecafe;
    fidelity.spec.knobs.forEach((k, i) => fidelity.set(k.id, back.levels[i]));
    renderer.setPixelRatio(back.ratio);
    document.body.classList.remove('frozen');
    renderer._animation.start();
    renderer.setAnimationLoop(globalThis.pafeLoop);
  }, back);

/** RGBA or RGB pixels of an 8-bit, non-interlaced PNG (what Chrome's screenshots are). */
export function decodePng(buf) {
  let pos = 8;
  let width = 0;
  let height = 0;
  let bpp = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const name = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (name === 'IHDR') {
      [width, height] = [data.readUInt32BE(0), data.readUInt32BE(4)];
      bpp = { 2: 3, 6: 4 }[data[9]] ?? 0;
      if (data[8] !== 8 || data[12] !== 0 || !bpp) throw new Error('PNG: only 8-bit RGB(A), not interlaced');
    } else if (name === 'IDAT') idat.push(data);
    else if (name === 'IEND') break;
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = new Uint8Array(stride * height);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 255;
    }
    prev = cur;
  }
  return { width, height, bpp, data: out };
}

/**
 * Mean SSIM of two PNGs' luma (Rec. 709): Wang, Bovik, Sheikh & Simoncelli 2004, 11×11 Gaussian window (σ 1.5),
 * K1 0.01, K2 0.03, at full resolution (no downsampling, so an upscale's softness counts in full). 1 = identical.
 */
export function ssim(pngA, pngB) {
  const [A, B] = [decodePng(pngA), decodePng(pngB)];
  if (A.width !== B.width || A.height !== B.height) throw new Error('SSIM: sizes differ');
  const { width: w, height: h } = A;
  const n = w * h;
  const luma = ({ bpp, data }) => {
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) y[i] = 0.2126 * data[i * bpp] + 0.7152 * data[i * bpp + 1] + 0.0722 * data[i * bpp + 2];
    return y;
  };
  const taps = Array.from({ length: 11 }, (_, i) => Math.exp(-((i - 5) ** 2) / (2 * 1.5 ** 2)));
  const norm = taps.reduce((s, t) => s + t, 0);
  const kernel = taps.map((t) => t / norm);
  const tmp = new Float32Array(n);
  const blur = (src) => {
    const dst = new Float32Array(n);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let k = -5; k <= 5; k++) s += kernel[k + 5] * src[y * w + Math.min(w - 1, Math.max(0, x + k))];
        tmp[y * w + x] = s;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let k = -5; k <= 5; k++) s += kernel[k + 5] * tmp[Math.min(h - 1, Math.max(0, y + k)) * w + x];
        dst[y * w + x] = s;
      }
    }
    return dst;
  };
  const x = luma(A);
  const y = luma(B);
  const product = (p, q) => {
    const r = new Float32Array(n);
    for (let i = 0; i < n; i++) r[i] = p[i] * q[i];
    return r;
  };
  const [mx, my, sxx, syy, sxy] = [blur(x), blur(y), blur(product(x, x)), blur(product(y, y)), blur(product(x, y))];
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = [mx[i], my[i]];
    const vx = sxx[i] - ax * ax;
    const vy = syy[i] - ay * ay;
    const cxy = sxy[i] - ax * ay;
    sum += ((2 * ax * ay + C1) * (2 * cxy + C2)) / ((ax * ax + ay * ay + C1) * (vx + vy + C2));
  }
  return sum / n;
}
