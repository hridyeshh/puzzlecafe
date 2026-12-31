// The country round the launch site as a ship sees it: two pictures and their heights, from the game's own world (seed 1).
// node art-src/space/home.mjs <scratch folder>   writes home0.ppm (24 km across), home1.ppm (160 km) and homeN.bin; make.py packs them.
// Run again when the world changes.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { makeWorld } from '../../src/world/world.ts';
import { newSample } from '../../src/world/fields.ts';
import { rand } from '../../src/world/hash.ts';

export const SIZES = [24_000, 160_000];
const N = 2048;
const JOBS = 8;
const [out, which, job] = process.argv.slice(2);
if (which === undefined) {
  // All of it, in strips, side by side.
  for (const [k] of SIZES.entries()) {
    await Promise.all(Array.from({ length: JOBS }, (_, j) => new Promise((done, fail) => spawn(process.execPath, [import.meta.filename, out, k, j], { stdio: 'inherit' }).on('exit', (c) => (c ? fail(new Error(`strip ${j}`)) : done())))));
    const strips = Array.from({ length: JOBS }, (_, j) => readFileSync(`${out}/strip${k}-${j}`));
    const rgb = N * (N / JOBS) * 3;
    writeFileSync(`${out}/home${k}.ppm`, Buffer.concat([Buffer.from(`P6 ${N} ${N} 255\n`), ...strips.map((s) => s.subarray(0, rgb))]));
    writeFileSync(`${out}/home${k}.bin`, Buffer.concat(strips.map((s) => s.subarray(rgb))));
  }
} else {
  const world = makeWorld(1);
  const f = world.fields;
  const M = SIZES[which] / N;
  const [x0, z0] = [f.launch.x - SIZES[which] / 2, f.launch.z - SIZES[which] / 2];
  const rows = N / JOBS;
  const first = rows * job;
  const pic = new Float32Array(N * rows * 3);
  const high = new Int16Array((N / 4) * (rows / 4)); // dm, every fourth
  const s = newSample();
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const [GRASS, DRY, WOOD, JUNGLE, SAND, ROCK, SNOW, SALT, TAWNY, BEACH, DEEP, SHOAL, RIVER, TOWN] = [[0.13, 0.17, 0.05], [0.27, 0.25, 0.1], [0.045, 0.075, 0.025], [0.035, 0.085, 0.02], [0.42, 0.3, 0.16], [0.23, 0.2, 0.17], [0.85, 0.87, 0.9], [0.8, 0.79, 0.76], [0.36, 0.23, 0.13], [0.55, 0.46, 0.3], [0.006, 0.03, 0.07], [0.03, 0.17, 0.2], [0.03, 0.08, 0.09], [0.24, 0.22, 0.2]];
  for (let j = 0; j < rows; j++) for (let i = 0; i < N; i++) {
    const [x, z] = [x0 + (i + 0.5) * M, z0 + (j + first + 0.5) * M];
    f.sample(x, z, s);
    const h = s.smooth + s.detail + s.peak;
    let c;
    if (s.c < 0) c = mix(SHOAL, DEEP, ss(0, 0.09, -s.c));
    else if (s.bank < 0) c = s.ice > 0 ? SNOW : RIVER;
    else {
      const grain = rand(1, Math.floor(x / 14), Math.floor(z / 14), 7);
      c = mix(GRASS, DRY, 0.25 + 0.5 * f.stand(x * 0.13, z * 0.13));
      if (s.crop > 0 || (f.woods(x, z) < 0.42 && s.alpine < 0.1 && s.jungle < 0.2 && s.arid < 0.2)) {
        // Fields: every one its own colour.
        const [u, v] = [x * 0.94 + z * 0.34, z * 0.94 - x * 0.34];
        const plot = rand(1, Math.floor(u / 170), Math.floor(v / 110), 9);
        c = mix(c, [[0.2, 0.23, 0.07], [0.34, 0.29, 0.12], [0.1, 0.16, 0.04], [0.25, 0.17, 0.09], [0.16, 0.2, 0.06]][Math.floor(plot * 5)], 0.75);
        if (Math.min(((u / 170) % 1 + 1) % 1 * 170, ((v / 110) % 1 + 1) % 1 * 110) < 7) c = mix(c, WOOD, 0.6); // hedges
      }
      const wood = ss(0.5, 0.62, f.woods(x, z)) * (0.35 + 0.65 * f.stand(x, z)) * (1 - ss(330, 430, h));
      c = mix(c, WOOD, wood * (0.7 + 0.3 * grain));
      c = mix(c, JUNGLE, s.jungle * (0.8 + 0.2 * grain));
      c = mix(c, SAND, s.arid * (0.85 + 0.15 * grain));
      c = mix(c, ROCK, Math.min(1, s.alpine * ss(90, 330, h) + s.bald));
      c = mix(c, TAWNY, s.tawny);
      c = mix(c, SNOW, s.alpine * ss(430, 520, h) * (1 - 0.7 * s.tawny));
      if (s.salt < 0) c = SALT;
      c = mix(BEACH, c, ss(0.004, 0.014, s.c));
      const city = f.cityAt(x, z, 60);
      if (city) c = mix(c, mix(TOWN, [0.5, 0.42, 0.34], grain), 0.8);
    }
    pic.set(c, (j * N + i) * 3);
    if (i % 4 === 0 && j % 4 === 0) high[(j / 4) * (N / 4) + i / 4] = Math.round(Math.max(-30, h) * 10);
  }
  if (which === '0') {
    // Roads, and the villages and houses along them.
    const z1 = z0 + first * M;
    const { roads, pois } = world.mapData(x0, z1 - 200, x0 + SIZES[0], z1 + rows * M + 200, 8);
    const dab = (x, z, r, c, a) => {
      const [ci, cj] = [(x - x0) / M - 0.5, (z - z1) / M - 0.5];
      const q = Math.ceil(r / M) + 1;
      for (let j = Math.max(0, Math.floor(cj - q)); j <= Math.min(rows - 1, Math.ceil(cj + q)); j++) for (let i = Math.max(0, Math.floor(ci - q)); i <= Math.min(N - 1, Math.ceil(ci + q)); i++) {
        const t = a * Math.min(1, Math.max(0, r / M + 0.5 - Math.hypot(i - ci, j - cj)));
        if (t > 0) for (let k = 0; k < 3; k++) pic[(j * N + i) * 3 + k] += (c[k] - pic[(j * N + i) * 3 + k]) * t;
      }
    };
    for (const r of roads) for (let k = 0; k + 1 < r.x.length; k++) {
      const [dx, dz] = [r.x[k + 1] - r.x[k], r.z[k + 1] - r.z[k]];
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (M * 0.5)));
      for (let q = 0; q < n; q++) dab(r.x[k] + (dx * q) / n, r.z[k] + (dz * q) / n, r.half + 2, r.coast ? [0.2, 0.19, 0.18] : [0.16, 0.155, 0.15], 0.8);
    }
    for (const p of pois) dab(p.x, p.z, 14, [0.45, 0.36, 0.28], 0.9);
  }
  const to8 = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055));
  writeFileSync(`${out}/strip${which}-${job}`, Buffer.concat([Buffer.from(Uint8Array.from(pic, (v) => Math.min(255, to8(v)))), Buffer.from(high.buffer)]));
}
