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
  const map = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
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
