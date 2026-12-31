// node --test: the launch site, on seed 1's coast.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { found } from './today.ts';
import { airportAt, airportFrame } from './world/airport.ts';
import { BOARD, HALLS, LANDING, PAD, PAD1, launchRoads, launchStart, launchTrees, reachOf } from './world/launch.ts';
import { makeWorld } from './world/world.ts';

const world = makeWorld(1);
const l = world.fields.launch!;
const { pad } = l;

test('the launch site: near where a first drive starts, level, by the sea, reached by road, with no dead end', () => {
  assert.ok(l, 'seed 1 has one');
  const spawn = world.spawn();
  const away = Math.hypot(l.x - spawn.x, l.z - spawn.z);
  assert.ok(away > 3000 && away < 5500, `${Math.round(away)} m from the start`);
  for (const [cu, cv, r] of [[0, 0, PAD], [LANDING.u, LANDING.v, LANDING.r], [PAD1.u, PAD1.v, PAD1.r], ...HALLS.map((h) => [h.u, h.v, Math.hypot(h.w, h.d) / 2])]) {
    for (let a = 0; a < Math.PI * 2; a += 0.5) {
      const [x, z] = airportAt(pad, cu + Math.cos(a) * r, cv + Math.sin(a) * r);
      assert.ok(Math.abs(world.heightAt(x, z) - l.level) < 0.3, `${world.heightAt(x, z)} not ${l.level}`);
    }
  }
  // Rockets go out over water: most of the first 5 km.
  const wet = Array.from({ length: 50 }, (_, k) => world.fields.continent(...airportAt(pad, k * 100, 0)) < 0).filter(Boolean).length;
  assert.ok(wet > 25, `${wet * 100} m of sea in the first 5 km`);
  const roads = world.mapData(l.x - 1200, l.z - 1200, l.x + 1200, l.z + 1200, 16).roads;
  const ends = roads.map((r) => [[r.x[0], r.z[0]], [r.x.at(-1)!, r.z.at(-1)!]]);
  const joins = (x: number, z: number) => ends.flat().filter(([ex, ez]) => Math.hypot(ex - x, ez - z) < 2.5).length;
  roads.forEach((r, k) => r.track && ends[k].forEach(([x, z]) => assert.ok(joins(x, z) > 1, `a dead end at ${airportFrame(pad, x, z).map(Math.round)}`)));
  assert.ok(roads.some((r, k) => !r.track && ends[k].some(([x, z]) => Math.abs(Math.hypot(x - l.x, z - l.z) - l.ring) < 3)), 'no road leads to it');
  const [bx, bz] = airportAt(pad, BOARD.u, BOARD.v);
  const p = world.area(Math.floor(bx / 256), Math.floor(bz / 256)).index.closest(bx, bz);
  assert.ok(p && Math.hypot(p.x - bx, p.z - bz) < 1, 'a car can stop to board on the road');
  assert.deepEqual(found(world, l.x, l.z, 20).map((f) => f.name), [l.name]);
  const start = launchStart(l);
  assert.ok(Math.abs(world.heightAt(start.x, start.z) - start.h) < 0.4);
});

test('the launch centre: every place in the ring, on no road, and in no other; no tree in a road or a building', () => {
  const roads = launchRoads();
  /** Does the box about (u, v), `du` and `dv` m either way, touch the road? */
  const on = (u: number, v: number, du: number, dv: number) =>
    roads.find(({ from, to, half }) => u + du > Math.min(from[0], to[0]) - half && u - du < Math.max(from[0], to[0]) + half && v + dv > Math.min(from[1], to[1]) - half && v - dv < Math.max(from[1], to[1]) + half);
  HALLS.forEach((h, k) => {
    const [du, dv] = [h.face % 2 ? h.w / 2 : h.d / 2, h.face % 2 ? h.d / 2 : h.w / 2];
    assert.ok(!on(h.u, h.v, du, dv), `${h.name} stands on the road ${on(h.u, h.v, du, dv)?.from}`);
    for (const o of HALLS.slice(0, k)) {
      const [ou, ov] = [o.face % 2 ? o.w / 2 : o.d / 2, o.face % 2 ? o.d / 2 : o.w / 2];
      assert.ok(Math.abs(o.u - h.u) >= ou + du || Math.abs(o.v - h.v) >= ov + dv, `${h.name} runs into ${o.name}`);
    }
    for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const [x, z] = airportAt(pad, h.u + i * du, h.v + j * dv);
      assert.ok(Math.hypot(x - l.x, z - l.z) < l.ring - 12, `${h.name} reaches past the ring road`);
    }
  });
  for (const t of launchTrees()) {
    assert.ok(!on(t.u, t.v, 1.5, 1.5), `a tree in the road at ${t.u}, ${t.v}`);
    const inside = HALLS.find((h) => Math.abs(h.u - t.u) < reachOf(h)[0] && Math.abs(h.v - t.v) < reachOf(h)[1]);
    assert.ok(!inside || t.kind === 'banyan', `a tree in the ${inside?.name}`);
  }
});
