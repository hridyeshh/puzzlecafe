// Noise baked once into a tiling texture. Perlin noise worked out per pixel (mx_noise_float: nine times for the ground,
// seven for the clouds) was most of what the GPU did, and a fanless laptop throttled within minutes. A texture read costs
// a fraction of that, and its mipmaps stop far ground shimmering.
import * as THREE from 'three/webgpu';
import { float, texture, vec2 } from 'three/tsl';
import { mulberry32 } from './world/hash.ts';

type Float = THREE.Node<'float'>;
type Vec2 = THREE.Node<'vec2'>;

const SIZE = 1024;
const CELLS = 64; // noise cells across the texture: in the red channel, and in the clouds' finest octave
const CLOUD_CELLS = 8; // and in their coarsest
const FRACTAL = 4; // the range of the fractal channels, ±2 (a four-octave sum reaches ±1.875)
const THIN = 0.85; // this noise spreads wider than a slice through mx_noise_float's 3D noise, which the old uses read

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** mx_noise_float's 2D gradients, so the bake has its spread. */
function gradient(hash: number, x: number, y: number): number {
  const u = hash < 4 ? x : y;
  const v = 2 * (hash < 4 ? y : x);
  return (hash & 1 ? -u : u) + (hash & 2 ? -v : v);
}

/** Tiling Perlin noise, `cells` lattice cells across SIZE texels. */
function perlin(cells: number, random: () => number): Float32Array {
  const hashes = Uint8Array.from({ length: cells * cells }, () => random() * 8);
  const out = new Float32Array(SIZE * SIZE);
  let at = 0;
  for (let y = 0; y < SIZE; y++) {
    const fy = ((y + 0.5) * cells) / SIZE;
    const j = Math.floor(fy);
    const j1 = (j + 1) % cells;
    const b = fy - j;
    const v = fade(b);
    for (let x = 0; x < SIZE; x++) {
      const fx = ((x + 0.5) * cells) / SIZE;
      const i = Math.floor(fx);
      const i1 = (i + 1) % cells;
      const a = fx - i;
      const u = fade(a);
      const low = lerp(gradient(hashes[j * cells + i], a, b), gradient(hashes[j * cells + i1], a - 1, b), u);
      const high = lerp(gradient(hashes[j1 * cells + i], a, b - 1), gradient(hashes[j1 * cells + i1], a - 1, b - 1), u);
      out[at++] = 0.6616 * lerp(low, high, v);
    }
  }
  return out;
}

/** Red: one octave of noise. Green: four octaves for the clouds. Blue: the first two of those. */
function bake(): THREE.DataTexture {
  const random = mulberry32(11);
  const single = perlin(CELLS, random);
  const octaves = [1, 2, 4, 8].map((m) => perlin(CLOUD_CELLS * m, random));
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const coarse = THIN * (octaves[0][i] + 0.5 * octaves[1][i]);
    const whole = coarse + THIN * (0.25 * octaves[2][i] + 0.125 * octaves[3][i]);
    data[i * 4] = (single[i] * 0.5 + 0.5) * 255;
    data[i * 4 + 1] = (whole / FRACTAL + 0.5) * 255;
    data[i * 4 + 2] = (coarse / FRACTAL + 0.5) * 255;
    data[i * 4 + 3] = 255;
  }
  return tiling(data, SIZE);
}
function tiling(data: Uint8Array, size: number): THREE.DataTexture {
  const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
const map = bake();
export const noiseMap = map; // for the test

/** Perlin noise at `p` (one cell per unit), about -1 to 1, fading to 0 where it would be finer than a pixel. */
export const noise2 = (p: Vec2): Float => texture(map, p.div(CELLS)).r.mul(2).sub(1);
/** The same without mipmaps, for coordinates that jump from pixel to pixel (a block's own number). */
export const noiseSharp = (p: Vec2): Float => texture(map, p.div(CELLS)).level(float(0)).r.mul(2).sub(1);
/** Noise that also changes with `y`, as on a rock face, whose ground plan barely moves. */
export const noise3 = (p: Vec2, y: Float): Float => noise2(p.add(vec2(y.mul(0.8), y.mul(0.6)))).mul(THIN);

// The clouds' noise: four octaves and the coarsest two. No mipmaps: the banks toward the horizon come from coordinates
// racing away there, which mipmaps would average out to clear sky.
const cloudAt = (p: Vec2) => texture(map, p.div(CLOUD_CELLS)).level(float(0));
export const cloudWhole = (p: Vec2): Float => cloudAt(p).g.sub(0.5).mul(FRACTAL);
export const cloudCoarse = (p: Vec2): Float => cloudAt(p).b.sub(0.5).mul(FRACTAL);

// The plates a drying crust breaks into, some two metres across, baked like the noise. Red: m from the nearest crack (1 at
// the most). Green: a plate's own number. Blue and alpha: the slopes of the rim pushed up along each crack.
const PLATE = 2.2; // m across one
const PLATES = 12; // of them across the texture
const PLATE_SIZE = 256;
const STEEPEST = 0.5; // the slope the last two channels can hold
function crack(): THREE.DataTexture {
  const random = mulberry32(23);
  const [px, py, own] = [0, 1, 2].map(() => Float32Array.from({ length: PLATES * PLATES }, random));
  const wrap = (v: number, n: number) => ((v % n) + n) % n;
  const [edges, tones, height] = [0, 1, 2].map(() => new Float32Array(PLATE_SIZE * PLATE_SIZE));
  const [rx, ry] = [new Float32Array(9), new Float32Array(9)]; // from the texel to the middles of the nine plates about it
  for (let y = 0, at = 0; y < PLATE_SIZE; y++) {
    for (let x = 0; x < PLATE_SIZE; x++, at++) {
      const [u, v] = [((x + 0.5) * PLATES) / PLATE_SIZE, ((y + 0.5) * PLATES) / PLATE_SIZE];
      const [i, j] = [Math.floor(u) - 1, Math.floor(v) - 1];
      let [mine, near] = [0, Infinity];
      for (let n = 0; n < 9; n++) {
        const [a, b] = [i + (n % 3), j + ((n / 3) | 0)];
        const k = wrap(b, PLATES) * PLATES + wrap(a, PLATES);
        rx[n] = a + 0.1 + 0.8 * px[k] - u;
        ry[n] = b + 0.1 + 0.8 * py[k] - v;
        const d = rx[n] * rx[n] + ry[n] * ry[n];
        if (d < near) [near, mine, tones[at]] = [d, n, own[k]];
      }
      let edge = 1;
      for (let n = 0; n < 9; n++) {
        if (n === mine) continue;
        const [ex, ey] = [rx[n] - rx[mine], ry[n] - ry[mine]];
        edge = Math.min(edge, ((rx[mine] + rx[n]) * ex + (ry[mine] + ry[n]) * ey) / (2 * Math.sqrt(ex * ex + ey * ey)));
      }
      edges[at] = edge * PLATE;
      height[at] = 0.05 * Math.exp(-((edge * PLATE) ** 2) / 0.02);
    }
  }
  const data = new Uint8Array(PLATE_SIZE * PLATE_SIZE * 4);
  const h = (x: number, y: number) => height[wrap(y, PLATE_SIZE) * PLATE_SIZE + wrap(x, PLATE_SIZE)];
  const apart = (2 * PLATE * PLATES) / PLATE_SIZE;
  const slope = (d: number) => Math.min(255, Math.max(0, Math.round(127.5 + (d / apart / STEEPEST) * 127.5)));
  for (let y = 0, at = 0; y < PLATE_SIZE; y++) {
    for (let x = 0; x < PLATE_SIZE; x++, at++) {
      data[at * 4] = Math.min(1, edges[at]) * 255;
      data[at * 4 + 1] = tones[at] * 255;
      data[at * 4 + 2] = slope(h(x + 1, y) - h(x - 1, y));
      data[at * 4 + 3] = slope(h(x, y + 1) - h(x, y - 1));
    }
  }
  return tiling(data, PLATE_SIZE);
}
const cracked = crack();
/** The plates at world `p` (m), read with these derivatives of it: m from the crack, the plate's number, the slopes along x and z. */
export function plates(p: Vec2, dx: Vec2, dy: Vec2): { edge: Float; own: Float; slope: Vec2 } {
  const across = PLATE * PLATES;
  const t = texture(cracked, p.div(across)).grad(dx.div(across), dy.div(across));
  return { edge: t.r, own: t.g, slope: t.ba.mul(2).sub(1).mul(STEEPEST) };
}
