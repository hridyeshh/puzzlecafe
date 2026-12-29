// node --test: today's drive and the travel log's finds, on the world everyone shares.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAutodrive } from './autodrive.ts';
import { found, todaysDrive } from './today.ts';
import { type Stamp, has, todaysKind } from './travel.ts';
import { directions } from './world/route.ts';
import { makeWorld } from './world/world.ts';

const world = makeWorld(1);
const DAYS = Array.from({ length: 12 }, (_, k) => `2027-02-${String(k + 1).padStart(2, '0')}`);

test("today's drive: one a day, the same in every browser, on roads, a few km long", () => {
  const other = makeWorld(1);
  const seen = new Set<string>();
  for (const day of DAYS) {
    const drive = todaysDrive(world, day);
    assert.ok(drive, `${day} has none`);
    if (seen.size < 3) assert.deepEqual(todaysDrive(other, day), drive, `${day} differs between two builds of the world`);
    assert.equal(drive.kind, todaysKind(day)); // what the front page promised
    assert.ok(drive.m >= 5000 && drive.m < 16_000, `${day}: ${drive.m} m`);
    for (const p of [drive.start, drive.to]) {
      const road = world.area(Math.floor(p.x / 256), Math.floor(p.z / 256)).index.closest(p.x, p.z);
      assert.ok(road && Math.hypot(road.x - p.x, road.z - p.z) < 8, `${day}: not on a road`);
    }
    seen.add(`${Math.round(drive.to.x / 100)},${Math.round(drive.to.z / 100)}`);
  }
  assert.ok(seen.size >= 10, 'the days go to the same few places');
});

test("finds: what a day's drive ends at is there to be found, and a café only by stopping", () => {
  let cafes = 0;
  for (const day of DAYS) {
    const { kind, to } = todaysDrive(world, day)!;
    if (kind === 'city' || kind === 'pass') assert.ok(found(world, to.x, to.z, 20).some((f) => f.kind === kind), `${day}: no ${kind} found`);
    if (kind !== 'cafe') continue;
    cafes++;
    assert.ok(!found(world, to.x, to.z, 20).some((f) => f.kind === 'cafe'));
    assert.ok(found(world, to.x, to.z, 0).some((f) => f.kind === 'cafe'), `${day}: no café`);
  }
  assert.ok(cafes > 0);
  assert.ok(found(world, -518, 914, 20).some((f) => f.kind === 'waterfall'));
  assert.deepEqual(found(world, -20, 1368, 20), []); // a country road
});

test('the log: a place once, a drive once a day', () => {
  const s = (kind: Stamp['kind'], x: number, day = DAYS[0]): Stamp => ({ kind, name: '', day, x, z: 0 });
  const log = [s('waterfall', 0), s('today', 0)];
  assert.ok(has(log, s('waterfall', 100, DAYS[1]))); // the next step of the same falls
  assert.ok(!has(log, s('waterfall', 900)));
  assert.ok(!has(log, s('pass', 0)));
  assert.ok(has(log, s('today', 5000)));
  assert.ok(!has(log, s('today', 0, DAYS[1])));
});

test('the GPS leads along the roads themselves, and autodrive takes its sharp turns', () => {
  const { start, to } = todaysDrive(world, '2027-01-08')!;
  const path = directions(world, start.x, start.z, to.x, to.z, start.yaw);
  for (let k = 1; k < path.length; k++) assert.ok(Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]) < 60, `a gap at ${k} of ${path.length}`);
  assert.deepEqual(path.at(-1), [to.x, to.z]);
  // Westbound to a crossing whose way south is a little sharper than a right angle: it slows for the turn.
  assert.ok(createAutodrive(world).drive(-2530, 22797, -1.45, 22, [-2571, 22579])!.brake > 0);
});
