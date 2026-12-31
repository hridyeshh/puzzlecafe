import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { OURS, SIGHTS, armAt, crowd, readGalaxies, shapeOf, spotIn, told, whereIs } from './galaxies.ts';

const at = (n: string) => new URL(`../../public/space/${n}`, import.meta.url);
const raw = readFileSync(at('galaxies.bin'));
const g = readGalaxies(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const names = new Map((JSON.parse(readFileSync(at('galaxynames.json'), 'utf8')) as [number, string][]).map(([k, n]) => [n, k]));

test('the catalogue has the galaxies we name, about as far and as bright as they are', () => {
  assert.equal(g.count, 43_535);
  const missing = Object.keys(SIGHTS).filter((n) => !names.has(n));
  assert.deepEqual(missing, []);
  const m31 = names.get('Andromeda (M31)')!;
  assert.ok(Math.abs(whereIs(g, m31).length() - 0.77) < 0.01);
  assert.ok(Math.abs(g.mag[m31] + 21) < 1.2, `${g.mag[m31]}`);
  assert.equal(shapeOf(g, m31).kind, 3);
  for (let k = 0; k < g.count; k += 97) for (const v of [g.mag[k], g.wide[k], g.round[k], g.at[k * 3]]) assert.ok(Number.isFinite(v));
});

test('a disc leans as it looks from here, and its shape and stars are always the same', () => {
  let discs = 0;
  for (let k = 0; k < 4000; k += 7) {
    const s = shapeOf(g, k);
    assert.deepEqual(shapeOf(g, k), s);
    if (s.bulge === 1) continue;
    discs++;
    const seen = Math.abs(new Vector3(0, 0, 1).applyQuaternion(s.turn).dot(whereIs(g, k).normalize()));
    const q = Math.max(0.15, g.round[k]);
    assert.ok(Math.abs(Math.sqrt(0.0225 + seen * seen * (1 - 0.0225)) - q) < 0.02, `${k}: ${seen} for ${q}`);
  }
  assert.ok(discs > 200);
});

test('stars stand in the arms, inside the galaxy, and the first place is over the disc', () => {
  const s = shapeOf(g, OURS);
  assert.match(told(s), /barred spiral, 100,000 light years/);
  const p = new Vector3();
  let near = 0;
  for (let n = 1; n < 1500; n++) {
    spotIn(s, n, p).divideScalar(s.R);
    const r = Math.hypot(p.x, p.y);
    assert.ok(r < 1.1 && Math.abs(p.z) < 0.06);
    const off = [0, 1, 2, 3].map((j) => Math.abs(Math.sin((Math.atan2(p.y, p.x) - armAt(s, r, j)) / 2)));
    if (Math.min(...off) < 0.12) near++;
  }
  assert.ok(near / 1500 > 0.7, `${near / 1500} of them in arms`);
  assert.ok(spotIn(s, 0, p).z > s.R / 2);
  const c = crowd(s, 500);
  for (let k = 0; k < 500; k++) assert.ok(c[k * 5 + 3] < -5 && c[k * 5 + 3] > -13 && c[k * 5 + 4] > 3000);
});
