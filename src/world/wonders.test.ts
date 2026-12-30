// The landscapes by the cities (wonders.ts, wonderland.ts): each has its place, holds its water, and is found by road.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHUNK } from './chunk.ts';
import { newSample } from './fields.ts';
import { regionAt, wonderStart } from './places.ts';
import { newFlow } from './rivers.ts';
import { SOLID } from './things.ts';
import { WONDERS } from './wonders.ts';
import { type World, makeWorld } from './world.ts';

const worlds = new Map<number, World>();
const worldOf = (seed: number) => worlds.get(seed) ?? worlds.set(seed, makeWorld(seed)).get(seed)!;
const near = { d: 0, h: 0 };
const roadTo = (w: World, x: number, z: number) => w.area(Math.floor(x / CHUNK), Math.floor(z / CHUNK)).index.near(x, z, near).d;

for (const seed of [1, 2]) {
  test(`seed ${seed}: every landscape stands by its own city, on ground nothing else has`, () => {
    const w = worldOf(seed);
    const { list } = w.fields.wonders;
    assert.equal(list.length, WONDERS.length, `without ${WONDERS.filter((t) => !list.some((o) => o.id === t.id)).map((t) => t.id)}`);
    for (const o of list) {
      const c = w.fields.cities.find((p) => p.kind === o.city)!;
      const far = Math.hypot(o.x - c.x, o.z - c.z) - c.ring;
      assert.ok(far > o.r && far < 9600 + o.r, `${o.id} is ${far} m from ${c.name}`);
      for (const p of list) assert.ok(p === o || Math.hypot(p.x - o.x, p.z - o.z) > p.r + o.r, `${o.id} runs into ${p.id}`);
      for (let k = 0; k < 24; k++) {
        const [x, z] = w.fields.wonderland.out(o, Math.cos(k * 0.2618) * o.r * 0.96, Math.sin(k * 0.2618) * o.r * 0.96);
        if (o.site !== 'shore') assert.ok(roadTo(w, x, z) > 8, `a road runs over ${o.id}`);
        assert.ok(!w.villages.within(x, z, 60), `a village stands on ${o.id}`);
      }
    }
  });

  test(`seed ${seed}: a road comes by every landscape, and says so`, () => {
    const w = worldOf(seed);
    for (const o of w.fields.wonders.list) {
      const start = wonderStart(w, o.id);
      assert.ok(start, `no road to ${o.id}`);
      const [x, z] = w.fields.wonders.front(o);
      assert.ok(Math.hypot(start.x - x, start.z - z) < 420, `${o.id}'s road is ${Math.hypot(start.x - x, start.z - z)} m off`);
      if (o.site === 'open') assert.ok(o.h - w.fields.smooth(x, z) < 20, `${o.id} lies ${o.h - w.fields.smooth(x, z)} m over its road, out of sight`);
      const by = w.roadBy(x, z, o.h)!;
      assert.ok(o.site === 'shore' || Math.hypot(by.x - x, by.z - z) < 60, `${o.id}'s road is not before it`);
      const city = w.fields.cities.find((c) => c.kind === o.city)!;
      assert.ok([o.name, city.name].includes(regionAt(w.fields, by.x, by.z).name), `${regionAt(w.fields, by.x, by.z).name} by ${o.id}`); // a city's ring road keeps the city's name
      assert.equal(regionAt(w.fields, o.x, o.z).name, o.name);
    }
  });
}

test('the waters of the landscapes are held in, and a car goes under in them', () => {
  const w = worldOf(1);
  const s = newSample();
  const flow = newFlow();
  let [wet, leaks] = [0, 0];
  for (const o of w.fields.wonders.list) {
    for (let a = -o.r; a <= o.r; a += 17) {
      for (let b = -o.r; b <= o.r; b += 17) {
        const [x, z] = [o.x + a, o.z + b];
        if (Math.hypot(a, b) > o.r * 0.95) continue;
        w.fields.sample(x, z, s);
        if (s.tarn > 6) continue;
        const h = w.heightAt(x, z);
        if (s.tarn < -4) {
          wet++;
          if (h > s.brink) leaks++;
          w.fields.flowAt(x, z, flow);
          assert.ok(flow.bank < -4 && Math.abs(flow.level - s.brink) < 1e-6, `${o.id}: water at another level`);
        } else if (s.tarn > 2 && h < s.brink - 0.1) leaks++;
      }
    }
  }
  assert.ok(wet > 500 && leaks < wet * 0.02, `${leaks} leaks about ${wet} spots of water`);
});

test('what stands in a landscape is on its ground, off the road, and its tracks are dry', () => {
  const w = worldOf(1);
  const flow = newFlow();
  for (const o of w.fields.wonders.list) {
    const s = w.things.scene(o);
    assert.ok(s.things.length || s.words.length, `${o.id} has nothing at all`);
    for (const t of s.things) {
      assert.ok([t.x, t.y, t.z, t.yaw, t.s, t.lean, t.tone].every(Number.isFinite), `${o.id}: a ${t.kind} nowhere`);
      if (!SOLID[t.kind] || t.kind === 'nameboard') continue;
      assert.ok(roadTo(w, t.x, t.z) > 9, `${o.id}: a ${t.kind} on the road`);
      assert.ok(t.y - w.heightAt(t.x, t.z) < 9 || o.site !== 'open', `${o.id}: a ${t.kind} in the air`);
    }
    for (const p of s.worn) assert.ok(w.fields.flowAt(p.x1, p.z1, flow).bank > 0 && w.fields.continent(p.x1, p.z1) > 0, `${o.id}: a track into the water`);
  }
});
