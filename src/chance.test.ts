// node --test: what is met by chance: the railway and its train, the balloons, the fairs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COUNT, createBalloons } from './balloons.ts';
import { createTrain } from './train.ts';
import { mulberry32 } from './world/hash.ts';
import { STEP, railAt } from './world/railway.ts';
import { ROAD_HALF } from './world/roads.ts';
import { FAIR } from './world/villages.ts';
import { makeWorld } from './world/world.ts';

const world = makeWorld(1);
const rail = world.railway!;

test('the railway runs on smoothly over the road and the land beside it, clear of houses and cafés', () => {
  assert.ok(rail.length > 9000);
  for (let k = 1; k < rail.x.length; k++) {
    const [dx, dz] = [rail.x[k] - rail.x[k - 1], rail.z[k] - rail.z[k - 1]];
    assert.ok(Math.abs(Math.hypot(dx, dz) - STEP) < 2.5, `a gap of ${Math.hypot(dx, dz)} at ${k}`);
    assert.ok(Math.abs(rail.h[k] - rail.h[k - 1]) < 0.05 * STEP);
  }
  for (let k = 0; k < rail.x.length; k += 12) {
    const [x, z] = [rail.x[k], rail.z[k]];
    assert.ok(rail.h[k] - world.standAt(x, z) > 5.5, `${(rail.h[k] - world.standAt(x, z)).toFixed(1)} m up at ${k}`);
    for (const h of world.villages.houses(x - 20, z - 20, x + 20, z + 20)) assert.ok(Math.hypot(h.x - x, h.z - z) > 5);
    for (const p of world.area(Math.floor(x / 256), Math.floor(z / 256)).pois) assert.ok(Math.hypot(p.x - x, p.z - z) > Math.max(6, p.pad));
  }
});

/** A drive along the railway at `speed`: the news of its train. */
function race(speed: number) {
  const train = createTrain(rail, world.rails!, mulberry32(3));
  const news: string[] = [];
  let at = 6000;
  for (let t = 0; t < 400; t += 1 / 30) {
    at += speed / 30;
    const p = railAt(rail, at);
    const n = train.step(1 / 30, p.x + 15 * Math.cos(p.yaw), p.z - 15 * Math.sin(p.yaw), p.yaw, speed);
    if (n) news.push(n.what);
    if (n?.what === 'won' || n?.what === 'lost') break;
  }
  return news;
}
test('a train comes up from behind and races: a fast car wins, a slow one loses, a parked one is left alone', () => {
  assert.deepEqual(race(50), ['coming', 'start', 'half', 'won']);
  assert.deepEqual(race(25), ['coming', 'start', 'half', 'lost']);
  assert.deepEqual(race(0), []);
});

test('balloons are up over the desert at dawn only, off to the side, and drift clear of the ground', () => {
  const desert = { height: (x: number, z: number) => 10 * Math.sin(x / 200) * Math.cos(z / 170), arid: () => 1 };
  const flock = createBalloons(desert, mulberry32(4));
  flock.step(0.1, 0, 0, 0, 12, true);
  assert.equal(flock.up.length, 0);
  for (let t = 0; t < 240; t += 0.1) {
    flock.step(0.1, 0, 0, 0, 6.5, true);
    for (const b of flock.up) assert.ok(b.y > desert.height(b.x, b.z) + 1);
  }
  assert.ok(flock.up.length > COUNT / 2 && flock.near > 200 && flock.near < 1600);
  flock.step(0.1, 0, 0, 0, 11, true);
  assert.equal(flock.up.length, 0);
});

test('a fair stands on fairly level open ground by a road, near its village', () => {
  const fairs = world.villages.fairs(-9000, -9000, 9000, 9000);
  assert.ok(fairs.length >= 2, `${fairs.length} fairs`);
  for (const g of fairs) {
    const d = world.area(Math.floor(g.x / 256), Math.floor(g.z / 256)).index.near(g.x, g.z, { d: 0, h: 0 }).d;
    assert.ok(d > FAIR + ROAD_HALF && d < FAIR + 61);
    assert.equal(world.villages.houses(g.x - FAIR, g.z - FAIR, g.x + FAIR, g.z + FAIR).filter((h) => Math.hypot(h.x - g.x, h.z - g.z) < FAIR).length, 0);
    for (let a = 0; a < 6.28; a += 0.5) assert.ok(Math.abs(world.heightAt(g.x + Math.cos(a) * FAIR, g.z + Math.sin(a) * FAIR) - world.heightAt(g.x, g.z)) < 5.5);
  }
});
