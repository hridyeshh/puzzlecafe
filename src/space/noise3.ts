// Fractal noise in three dimensions, baked once into a tiling texture: for clouds, waves and gas on worlds that are balls,
// where flat noise has seams (../noise.ts is the drive's, in two).
import * as THREE from 'three/webgpu';
import { float, texture3D } from 'three/tsl';
import { mulberry32 } from '../world/hash.ts';

const SIZE = 64;
const CELLS = 8; // of the coarsest of its three octaves, across the tile

function bake() {
  const random = mulberry32(31);
  const sum = new Float32Array(SIZE ** 3);
  for (const [cells, much] of [[CELLS, 1], [CELLS * 2, 0.52], [CELLS * 4, 0.27]]) {
    const grads = Float32Array.from({ length: cells ** 3 * 3 }, () => random() * 2 - 1);
    const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    const step = cells / SIZE;
    // No small arrays in here (const [a, b] = …): with them it took three times as long, in the middle of a countdown.
    for (let x = 0, o = 0; x < SIZE; x++) for (let y = 0; y < SIZE; y++) for (let z = 0; z < SIZE; z++, o++) {
      const i = Math.floor(x * step), j = Math.floor(y * step), k = Math.floor(z * step);
      const u = x * step - i, v = y * step - j, w = z * step - k;
      const a = f(u), b = f(v), c = f(w);
      let n = 0;
      for (let e = 0; e < 8; e++) {
        const di = e & 1, dj = (e >> 1) & 1, dk = e >> 2;
        const g = ((((i + di) % cells) * cells + ((j + dj) % cells)) * cells + ((k + dk) % cells)) * 3;
        n += (di ? a : 1 - a) * (dj ? b : 1 - b) * (dk ? c : 1 - c) * (grads[g] * (u - di) + grads[g + 1] * (v - dj) + grads[g + 2] * (w - dk));
      }
      sum[o] += n * much * 1.5;
    }
  }
  const t = new THREE.Data3DTexture(Uint8Array.from(sum, (n) => Math.max(0, Math.min(255, 127.5 + n * 127.5))), SIZE, SIZE, SIZE);
  t.format = THREE.RedFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
let made: THREE.Data3DTexture | null = null;
/** About −1 to 1, a lump to each step of 1 in `p`, with two finer octaves on it. */
export const noise3 = (p: THREE.Node<'vec3'>): THREE.Node<'float'> => texture3D((made ??= bake()), p.div(CELLS)).level(float(0)).r.mul(2).sub(1) as unknown as THREE.Node<'float'>;
