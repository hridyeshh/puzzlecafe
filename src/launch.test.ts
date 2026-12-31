// node --test: the launch site, on seed 1's coast.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { found } from './today.ts';
import { airportAt, airportFrame } from './world/airport.ts';
import { BOARD, LANDING, PAD, launchStart } from './world/launch.ts';
import { makeWorld } from './world/world.ts';

const world = makeWorld(1);
const l = world.fields.launch!;

test('the launch site: near where a first drive starts, level, by the sea, reached by road, with no dead end', () => {
  assert.ok(l, 'seed 1 has one');
  const spawn = world.spawn();
  const away = Math.hypot(l.x - spawn.x, l.z - spawn.z);
  assert.ok(away > 3000 && away < 5500, `${Math.round(away)} m from the start`);
  for (const [cu, cv, r] of [[0, 0, PAD], [LANDING.u, LANDING.v, LANDING.r]]) {
    for (let a = 0; a < Math.PI * 2; a += 0.5) {
      const [x, z] = airportAt(l, cu + Math.cos(a) * r, cv + Math.sin(a) * r);
      assert.ok(Math.abs(world.heightAt(x, z) - l.level) < 0.3, `${world.heightAt(x, z)} not ${l.level}`);
    }
  }
  // Rockets go out over water: most of the first 5 km.
  const wet = Array.from({ length: 50 }, (_, k) => world.fields.continent(...airportAt(l, k * 100, 0)) < 0).filter(Boolean).length;
  assert.ok(wet > 25, `${wet * 100} m of sea in the first 5 km`);
  const roads = world.mapData(l.x - 900, l.z - 900, l.x + 900, l.z + 900, 16).roads;
  const ends = roads.map((r) => [[r.x[0], r.z[0]], [r.x.at(-1)!, r.z.at(-1)!]]);
  const joins = (x: number, z: number) => ends.flat().filter(([ex, ez]) => Math.hypot(ex - x, ez - z) < 2.5).length;
  roads.forEach((r, k) => r.track && ends[k].forEach(([x, z]) => assert.ok(joins(x, z) > 1, `a dead end at ${airportFrame(l, x, z).map(Math.round)}`)));
  assert.ok(roads.some((r, k) => !r.track && ends[k].some(([x, z]) => Math.abs(Math.hypot(x - l.x, z - l.z) - l.ring) < 3)), 'no road leads to it');
  const [bx, bz] = airportAt(l, BOARD.u, BOARD.v);
  const p = world.area(Math.floor(bx / 256), Math.floor(bz / 256)).index.closest(bx, bz);
  assert.ok(p && Math.hypot(p.x - bx, p.z - bz) < 1, 'a car can stop to board on the road');
  assert.deepEqual(found(world, l.x, l.z, 20).map((f) => f.name), [l.name]);
  const start = launchStart(l);
  assert.ok(Math.abs(world.heightAt(start.x, start.z) - start.h) < 0.4);
});
