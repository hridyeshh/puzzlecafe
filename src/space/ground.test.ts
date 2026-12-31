// node --test: the ground of the solid worlds.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { BODIES, body, upAt } from './bodies.ts';
import { makeGround, newSpot } from './ground.ts';

const dem = (name: string) => new Int16Array(new Uint8Array(readFileSync(new URL(`../../public/space/${name}.bin`, import.meta.url))).buffer);
const v = new Vector3();

test('measured places are where they are', () => {
  const mars = makeGround(body('mars'), { all: dem('mars') });
  const high = (g: ReturnType<typeof makeGround>, lon: number, lat: number) => g.at(...upAt(lon, lat, v).toArray(), 200, newSpot()).h;
  assert.ok(high(mars, -133.8, 18.65) > 17_000, `Olympus Mons ${high(mars, -133.8, 18.65)}`);
  assert.ok(high(mars, 70, -42.4) < -5000, `Hellas ${high(mars, 70, -42.4)}`);
  const moon = makeGround(body('moon'), { all: dem('moon') });
  assert.ok(high(moon, -169, -53) < -4000, `the South Pole–Aitken basin ${high(moon, -169, -53)}`);
  const earth = makeGround(body('earth'), { all: dem('earth') });
  assert.ok(high(earth, 86.9, 28) > 3500, `the Himalaya ${high(earth, 86.9, 28)}`);
  assert.ok(high(earth, 145, -30) > 0 && earth.at(...upAt(-40, 30, v).toArray(), 200, newSpot()).sea === 1, 'the Atlantic');
});

test('every solid world: the same ground each time, no steps in it, and hills in proportion', () => {
  for (const b of BODIES.values()) {
    if (b.skin.gas) continue;
    const g = makeGround(b);
    const s = newSpot();
    const fine = 2;
    let [low, high, steepest] = [Infinity, -Infinity, 0];
    for (let k = 0; k < 60; k++) {
      upAt((k * 137.5) % 360, Math.asin((2 * (k + 0.5)) / 60 - 1) * 57.3, v);
      const h = g.at(v.x, v.y, v.z, fine, s).h;
      assert.equal(g.at(v.x, v.y, v.z, fine, newSpot()).h, h);
      const e = v.clone().addScaledVector(new Vector3(0, 1, 0).cross(v).normalize(), 2 / b.radius).normalize();
      steepest = Math.max(steepest, Math.abs(g.at(e.x, e.y, e.z, fine, s).h - h) / 2);
      [low, high] = [Math.min(low, h), Math.max(high, h)];
    }
    assert.ok(Number.isFinite(low) && high - low < b.radius * 0.95, `${b.id}: ${low} to ${high}`);
    assert.ok(steepest < 3, `${b.id}: a slope of ${steepest.toFixed(1)}`);
  }
});
