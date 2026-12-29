// node --test: the airport's site and roads, and the planes that use it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GEAR, type Strip, createPlanes } from './planes.ts';
import { found } from './today.ts';
import { RUNWAY, airportAt, airportFrame, planeRound } from './world/airport.ts';
import { mulberry32 } from './world/hash.ts';
import { makeWorld } from './world/world.ts';

const world = makeWorld(1);
const a = world.fields.airport!;

test('the airport: level, its runway a road, reached from the country by road', () => {
  assert.ok(a, 'seed 1 has one');
  const roads = world.mapData(a.x - 900, a.z - 900, a.x + 900, a.z + 900, 16).roads;
  for (let u = RUNWAY.from; u <= RUNWAY.to; u += 40) {
    for (const v of [-RUNWAY.half + 1, 0, RUNWAY.half - 1]) {
      const [x, z] = airportAt(a, u, RUNWAY.v + v);
      assert.ok(Math.abs(world.heightAt(x, z) - a.level) < 0.3, `${u}, ${v}: ${world.heightAt(x, z)} not ${a.level}`);
    }
    const p = world.area(Math.floor(airportAt(a, u, RUNWAY.v)[0] / 256), Math.floor(airportAt(a, u, RUNWAY.v)[1] / 256)).index.closest(...airportAt(a, u, RUNWAY.v));
    assert.ok(p && p.half === RUNWAY.half);
  }
  // Every road on it goes on into others at both ends, and an inland road ends on its ring.
  const ends = roads.map((r) => [[r.x[0], r.z[0]], [r.x.at(-1)!, r.z.at(-1)!]]);
  const joins = (x: number, z: number) => ends.flat().filter(([ex, ez]) => Math.hypot(ex - x, ez - z) < 2.5).length;
  roads.forEach((r, k) => r.track && ends[k].forEach(([x, z]) => assert.ok(joins(x, z) > 1, `a dead end at ${airportFrame(a, x, z).map(Math.round)}`)));
  assert.ok(roads.some((r, k) => !r.track && ends[k].some(([x, z]) => Math.abs(Math.hypot(x - a.x, z - a.z) - a.ring) < 3)), 'no road leads to it');
  assert.deepEqual(found(world, a.x, a.z, 20).map((f) => f.name), [a.name]);
});

/** The planes with a car parked at (u, v) of the airport: every step's plane until it is gone. */
function watch(u: number, v: number) {
  const [x, z] = airportAt(a, u, v);
  const strip: Strip = {
    path: planeRound().map((p) => airportAt(a, ...p)), yaw: a.yaw, level: a.level,
    on: (cx, cz) => Math.abs(airportFrame(a, cx, cz)[1] - RUNWAY.v) < 26,
  };
  const planes = createPlanes({ height: () => 0, shut: () => false, strip: () => strip }, mulberry32(1));
  const seen: { u: number; v: number; up: number; phase: string }[] = [];
  for (let t = 0; t < 600; t += 1 / 30) {
    planes.step(1 / 30, x, a.level, z, 0, 0);
    if (!planes.low && seen.length) return seen;
    if (!planes.low) continue;
    const [pu, pv] = airportFrame(a, planes.low.x, planes.low.z);
    seen.push({ u: pu, v: pv, up: planes.low.y - a.level - GEAR, phase: planes.low.round!.phase });
  }
  return assert.fail('it never left');
}

test('a plane lands on the runway, taxis back and takes off before the runway ends', () => {
  const seen = watch(0, 100);
  assert.ok(seen[0].up > 100);
  assert.ok(seen.every((p) => p.up > -0.1));
  const ground = seen.filter((p) => p.up < 0.2);
  assert.ok(ground.length > 30 * 60, 'over a minute on the ground');
  for (const p of ground) assert.ok(p.u > RUNWAY.from - 5 && p.u < RUNWAY.to + 5 && p.v > RUNWAY.v - 2 && p.v < -60, `at ${p.u.toFixed(0)}, ${p.v.toFixed(0)}`);
  assert.ok(seen.at(-1)!.up > 100);
});

test('with a car on the runway it goes round instead, low over it', () => {
  const seen = watch(-300, RUNWAY.v);
  const low = Math.min(...seen.map((p) => p.up));
  assert.ok(low > 4 && low < 25, `${low.toFixed(1)} m up`);
  assert.ok(!seen.some((p) => p.phase === 'taxi'));
});
