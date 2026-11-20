import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noiseMap } from './noise.ts';

const { data, width: size } = noiseMap.image as { data: Uint8Array; width: number };
const at = (x: number, y: number, channel: number) => data[(y * size + x) * 4 + channel];

test('the baked noise tiles without a seam, in every channel', () => {
  for (const channel of [0, 1, 2]) {
    for (let i = 0; i < size; i += 7) {
      // Fine channels change by at most a few levels per texel; a seam would jump by dozens.
      assert.ok(Math.abs(at(0, i, channel) - at(size - 1, i, channel)) < 12, `x edge, channel ${channel}, row ${i}`);
      assert.ok(Math.abs(at(i, 0, channel) - at(i, size - 1, channel)) < 12, `y edge, channel ${channel}, column ${i}`);
    }
  }
});

test('red has the spread of mx_noise_float, about 0.32 on -1 to 1', () => {
  let sum = 0;
  let squares = 0;
  const n = size * size;
  for (let i = 0; i < n; i++) {
    const v = (data[i * 4] / 255) * 2 - 1;
    sum += v;
    squares += v * v;
  }
  const mean = sum / n;
  assert.ok(Math.abs(mean) < 0.02, `mean ${mean}`);
  const spread = Math.sqrt(squares / n - mean * mean);
  assert.ok(spread > 0.28 && spread < 0.36, `spread ${spread}`);
});
