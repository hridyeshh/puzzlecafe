import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHUNK, KAPOK } from './chunk.ts';
import { COAST_C } from './fields.ts';
import { nodePoint } from './nodes.ts';
import { BIOMES, SIGHTS, biomeAt, findPlace, findSight } from './places.ts';
import { newFlow } from './rivers.ts';
import { makeWorld } from './world.ts';

const world = makeWorld(1);
const f = world.fields;
const start = world.spawn();
const R = 6000;
const { courses, lakes } = f.rivers.near(start.x - R, start.z - R, start.x + R, start.z + R, 0);

test('the same seed makes the same rivers, wherever they are first asked about', () => {
  const again = makeWorld(1).fields.rivers;
  again.near(30000, 30000, 31000, 31000, 0);
  const [a, b] = [newFlow(), newFlow()];
  for (let k = 0; k < 400; k++) {
    const [x, z] = [start.x - R + k * 29, start.z + R - k * 31];
    assert.deepEqual(again.at(x, z, a), f.rivers.at(x, z, b));
  }
});

test('water runs downhill, from where it rises to the sea or a lake', () => {
  assert.ok(courses.length > 30 && lakes.length > 3 && courses.some((c) => c.ice), 'hardly any water about');
  let ends = 0;
  for (const c of courses) {
    const last = c.x.length - 1;
    // By the coast it lies at the height of the land, which may roll a little.
    for (let k = 0; k < last; k++) if (f.continent(c.x[k + 1], c.z[k + 1]) > 3 * COAST_C) assert.ok(c.level[k + 1] <= c.level[k] + 1e-6, `uphill at ${c.x[k]}, ${c.z[k]}`);
    const [x, z] = [c.x[last], c.z[last]];
    if (Math.max(Math.abs(x - start.x), Math.abs(z - start.z)) > R - 200 || c.ice) continue;
    ends++;
    const on = courses.some((o) => o !== c && Math.hypot(o.x[0] - x, o.z[0] - z) < 1 && Math.abs(o.level[0] - c.level[last]) < 0.01);
    assert.ok(on || f.continent(x, z) < 0 || lakes.some((l) => Math.hypot(l.x - x, l.z - z) < l.r * 1.3), `a river stops at ${x}, ${z}`);
  }
  assert.ok(ends > 20);
});

test('roads cross water over it, and nothing is built in it', () => {
  const flow = newFlow();
  let wet = 0;
  for (let cx = Math.floor((start.x - R) / CHUNK); cx * CHUNK < start.x + R; cx++) {
    for (let cz = Math.floor((start.z - R) / CHUNK); cz * CHUNK < start.z + R; cz++) {
      const area = world.area(cx, cz);
      for (const p of area.pois) assert.ok(f.water(p.x, p.z) > 0, `${p.kind} in the water at ${p.x}, ${p.z}`);
      if ((cx + cz) % 3) continue; // an area reaches past its chunk
      for (const r of area.roads) {
        if (r.tube) continue; // a tunnel under the sea
        for (let k = 0; k < r.x.length; k += 2) {
          f.rivers.at(r.x[k], r.z[k], flow);
          if (flow.bank > 0 || flow.ice > 0) continue;
          wet++;
          assert.ok(r.h[k] > flow.level + 0.3, `a road ${(flow.level - r.h[k]).toFixed(1)} m under water at ${r.x[k]}, ${r.z[k]}`);
        }
      }
    }
  }
  assert.ok(wet > 100, 'no road crosses water');
  for (let i = -6; i <= 6; i++) {
    for (let j = -6; j <= 6; j++) {
      const [x, z] = nodePoint(1, i, j);
      if (f.continent(x, z) > COAST_C) assert.ok(f.water(x, z) > 0, `the junction at ${x}, ${z} is in the water`);
    }
  }
});

test('every kind of country and every sight can be driven to, and the rainforest is one', () => {
  for (const b of BIOMES) assert.ok(findPlace(world, b, start.x, start.z), `no ${b}`);
  for (const s of SIGHTS) assert.ok(findSight(world, s, start.x, start.z), `no ${s}`);
  const at = findPlace(world, 'rainforest', start.x, start.z)!;
  assert.equal(biomeAt(f, at.x, at.z), 'rainforest');
  const { plants } = world.chunk(Math.floor(at.x / CHUNK), Math.floor(at.z / CHUNK));
  let giants = 0;
  for (let k = 5; k < plants.length; k += 6) giants += +(plants[k] === KAPOK);
  assert.ok(giants > 80, `only ${giants} giants in its trees`);
});
