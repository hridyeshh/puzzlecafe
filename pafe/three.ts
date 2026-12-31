import type * as THREE from 'three/webgpu';
import { Fn, If, float, max, min, screenSize, vec2, vec3 } from 'three/tsl';

/**
 * The finished frame at output resolution from a scene drawn below it: read bilinearly at each output pixel, then
 * sharpened with RCAS (robust contrast-adaptive sharpening, from AMD FidelityFX Super Resolution 1, MIT licence). RCAS
 * pushes a pixel away from its four neighbours by as much as their spread allows without clipping, so edges the
 * upscale softened get their contrast back without ringing or halos. It runs inside the pass that already writes the
 * output, so it costs no pass of its own.
 *
 * `look(uv)` is the finished colour (tone-mapped and graded, 0–1) at a uv. While `amount` > 0 it is read at the pixel
 * and its four neighbours (five times the look's texture reads); at 0 the neighbours are skipped. `amount` is RCAS's
 * sharpness: 1 is its strongest, exp2(-0.2) ≈ 0.87 its usual.
 *
 * ponytail: unused in puzzlecafe since its render scale became the whole chain's (2026-11-29: nothing inside the chain
 * is upscaled); kept for an upscale that is, such as temporal upscaling (stage 6).
 */
export function sharpen(look: (uv: THREE.Node<'vec2'>) => THREE.Node<'vec3'>, uv: THREE.Node<'vec2'>, amount: THREE.Node<'float'>): THREE.Node<'vec3'> {
  return Fn(() => {
    const e = vec3(look(uv)).toVar();
    If(amount.greaterThan(0), () => {
      const px = vec2(1).div(screenSize);
      const b = look(uv.sub(vec2(0, px.y)));
      const d = look(uv.sub(vec2(px.x, 0)));
      const f = look(uv.add(vec2(px.x, 0)));
      const h = look(uv.add(vec2(0, px.y)));
      const lo = min(min(b, d), min(f, h));
      const hi = max(max(b, d), max(f, h));
      // How far the centre may be pushed per channel before it would clip at 0 or 1; the lobe takes the most cautious
      // channel and never passes FSR's limit of 3/16 (more would ring).
      const hitMin = min(lo, e).div(hi.mul(4).max(1e-4));
      const hitMax = float(1).sub(max(hi, e)).div(lo.mul(4).sub(4).min(-1e-4));
      const lobes = max(hitMin.negate(), hitMax);
      const lobe = max(float(-0.1875), min(max(lobes.x, max(lobes.y, lobes.z)), 0)).mul(amount);
      e.assign(b.add(d).add(f).add(h).mul(lobe).add(e).div(lobe.mul(4).add(1)));
    });
    return e;
  })() as THREE.Node<'vec3'>;
}

interface Pool {
  device: GPUDevice;
  querySet: GPUQuerySet;
  resolveBuffer: GPUBuffer;
  resultBuffer: GPUBuffer;
  currentQueryIndex: number;
  queryOffsets: Map<string, number>;
  lastValue: number;
  isDisposed: boolean;
  _resolveQueries(): Promise<number>;
}

/**
 * The GPU's ms for each frame, from three's timestamp queries: the union of the frame's pass intervals. three itself
 * adds the passes' durations up, which on a tile-based GPU (Apple's) counts the same time several times over, since a
 * pass's vertex work overlaps the one before it: on the M4 a night frame's 15 passes added up to 101 ms while the GPU
 * was busy for 9.4 (2026-11-29). So for WebGPU this replaces the render pool's resolve (three 0.186). WebGL's timer
 * queries run one at a time, so their sum is already right and three's own is kept.
 *
 * Returns a function to call after each frame: it resolves to that frame's GPU ms, or null (no timer, or the last read
 * still in flight; reads take a frame or two, so about every other frame is measured).
 */
export function gpuTimer(renderer: THREE.WebGPURenderer): () => Promise<number | null> {
  const backend = renderer.backend as unknown as { trackTimestamp?: boolean; isWebGPUBackend?: boolean; timestampQueryPool?: { render?: Pool } };
  let patched = false;
  let busy = false;
  // WebGL's passes overlap as well, but it says only how long each took, not when: added up they read 23 ms a frame at a
  // steady 60 fps, and the engine gave up half the picture for it. Without a timer it goes by the frame interval.
  if (!backend.isWebGPUBackend) backend.trackTimestamp = false;
  return async () => {
    if (!backend.trackTimestamp || busy) return null;
    const pool = backend.timestampQueryPool?.render;
    if (!pool) return null; // made with the first frame drawn
    if (!patched && backend.isWebGPUBackend) {
      pool._resolveQueries = () => union(pool);
      patched = true;
    }
    busy = true;
    try {
      const ms = await renderer.resolveTimestampsAsync('render');
      return typeof ms === 'number' && ms > 0 ? ms : null;
    } finally {
      busy = false;
    }
  };
}

/** three's resolve, but the last frame's passes are merged into the time the GPU was busy with any of them. */
async function union(pool: Pool): Promise<number> {
  if (pool.isDisposed || pool.currentQueryIndex === 0 || pool.resultBuffer.mapState !== 'unmapped') return pool.lastValue;
  const offsets = [...pool.queryOffsets];
  const bytes = pool.currentQueryIndex * 8;
  pool.currentQueryIndex = 0;
  pool.queryOffsets.clear();
  const encoder = pool.device.createCommandEncoder();
  encoder.resolveQuerySet(pool.querySet, 0, bytes / 8, pool.resolveBuffer, 0);
  encoder.copyBufferToBuffer(pool.resolveBuffer, 0, pool.resultBuffer, 0, bytes);
  pool.device.queue.submit([encoder.finish()]);
  try {
    await pool.resultBuffer.mapAsync(1, 0, bytes); // GPUMapMode.READ
  } catch {
    return pool.lastValue; // lost the device, or disposed meanwhile
  }
  const times = new BigUint64Array(pool.resultBuffer.getMappedRange(0, bytes).slice(0));
  pool.resultBuffer.unmap();
  // Uids end in ":f<frame>"; keep the passes of the newest frame.
  const frameOf = (uid: string) => Number(uid.slice(uid.lastIndexOf(':f') + 2));
  const newest = Math.max(...offsets.map(([uid]) => frameOf(uid)));
  const passes = offsets.filter(([uid]) => frameOf(uid) === newest).map(([, at]) => [times[at], times[at + 1]] as const);
  passes.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  let total = 0n;
  let [start, end] = passes[0];
  for (const [b, e] of passes) {
    if (b > end) {
      total += end - start;
      [start, end] = [b, e];
    } else if (e > end) end = e;
  }
  total += end - start;
  return (pool.lastValue = Number(total) / 1e6);
}
