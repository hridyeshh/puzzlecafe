import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type Land, type Spot, calls, createBirds } from './birds.ts';
import { createPlanes } from './planes.ts';
import { mulberry32 } from './world/hash.ts';

const spot = (s: Partial<Spot>): Spot => ({ hour: 12, biome: 'country', town: 0, woods: 0.3, sea: 0, wild: 0, rain: 0, winter: 0, ...s });

test('each place and hour has its birds: a dawn chorus in the woods, gulls by the sea, koels and peacocks on the farmland, owls at night', () => {
  const [dawn, noon] = [calls(spot({ hour: 6, woods: 0.9 })), calls(spot({ hour: 13, woods: 0.9 }))];
  assert.ok(dawn.chorus! > 2 && noon.chorus! === 0 && dawn.thrush! > 5 * noon.thrush!, 'the chorus is at dawn');
  const coast = calls(spot({ biome: 'coast', sea: 1 }));
  assert.ok(coast.gull! > 1 && coast.koel === 0 && calls(spot({ biome: 'coast', sea: 1, hour: 1 })).gull === 0);
  const farm = calls(spot({ hour: 6.5 }));
  assert.ok(farm.koel! > 1 && farm.peacock! > 1 && farm.gull === 0 && farm.owl === 0);
  const night = calls(spot({ hour: 23 }));
  assert.ok(night.owl! > 0.5 && night.koel === 0 && night.robin === 0);
  assert.ok(calls(spot({ biome: 'rainforest', wild: 1, hour: 7 })).parakeets! > 2);
  assert.ok(calls(spot({ hour: 6, woods: 0.9, town: 1 })).chorus! < 0.2 * dawn.chorus!, 'hardly any in a city');
  for (let hour = 0; hour < 24; hour += 0.5) for (const n of Object.values(calls(spot({ hour, sea: 0.7, wild: 0.5, woods: 0.6 })))) assert.ok(n >= 0 && n < 20);
});

/** A straight road along z with hills none, no water, no sea. */
const road: Land = { height: () => 0, road: (_x, z) => ({ x: 0, z, h: 0, tx: 0, tz: 1, half: 4 }), water: () => null, shore: () => 1 };

for (const speed of [9, 25, 45, 63]) {
  test(`a flock on the road lifts off ahead of a car at ${speed} m/s, clear of it, and flies away`, () => {
    let flushed = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const birds = createBirds(road, mulberry32(seed));
      const car = { x: 2, y: 0.8, z: 0, yaw: 0, speed };
      let up = 0;
      for (let t = 0; t < 60; t += 1 / 60) {
        car.z += speed / 60;
        if (birds.step(1 / 60, car, 'country', true)) {
          flushed++;
          up = t;
        }
        for (const f of birds.flocks) {
          if (f.state === 'rest' && f.t < 0.1) assert.ok(Math.hypot(f.x - car.x, f.z - car.z) > 150, 'settles far off');
          for (const b of f.birds) {
            const hit = Math.abs(b.x - car.x) < 1.2 && Math.abs(b.z - car.z) < 2.6 && b.y < 1.7;
            assert.ok(!hit, `seed ${seed}: a bird was hit ${(t - up).toFixed(2)} s after take-off`);
          }
        }
        if (up && t - up > 12 && t - up < 12.02) for (const f of birds.flocks) if (f.state === 'up') assert.ok(f.birds.every((b) => b.y > 8 && b.y < 40), 'up and away');
      }
    }
    assert.ok(flushed >= 10, `only ${flushed} flocks rose`);
  });
}

test('birds sit on water beside the road and rise as the car goes by; gulls wheel over the shore by day and leave at night', () => {
  const lake: Land = { ...road, road: () => null, water: (x, z) => (x > 20 && x < 120 && z % 900 > 300 ? 3 : null), shore: (x) => (x < -40 ? -0.02 : 0.2) };
  const birds = createBirds(lake, mulberry32(4));
  const car = { x: 0, y: 12, z: 0, yaw: 0, speed: 22 };
  let [rose, wheeled] = [0, 0];
  for (let t = 0; t < 240; t += 1 / 30) {
    car.z += 22 / 30;
    if (birds.step(1 / 30, car, 'coast', true)?.kind === 'egret') rose++;
    for (const f of birds.flocks) if (f.kind === 'gull') for (const b of f.birds) wheeled += Math.hypot(b.x - f.x, b.z - f.z) < 60 && b.y > 5 && b.y < 50 ? 1 : -1000;
  }
  assert.ok(rose >= 2, `${rose} flocks off the water`);
  assert.ok(wheeled > 1000);
  for (let t = 0; t < 3; t += 1 / 30) birds.step(1 / 30, car, 'coast', false);
  assert.ok(!birds.flocks.some((f) => f.kind === 'gull'), 'gone at night');
});

test('a landing plane clears the land, crosses in front of the car high enough to see, and is gone; none over towers', () => {
  const hills = { height: (x: number, z: number) => 12 * Math.sin(x / 300) + 10 * Math.cos(z / 260), shut: () => false };
  for (let seed = 1; seed <= 20; seed++) {
    const planes = createPlanes(hills, mulberry32(seed));
    const car = { x: 0, z: 0, yaw: 0.4, speed: 22 };
    if (!planes.land(car.x, car.z, car.yaw, car.speed)) continue;
    let seen = 0;
    for (let t = 0; t < 90 && planes.low; t += 1 / 60) {
      car.x += (Math.sin(car.yaw) * car.speed) / 60;
      car.z += (Math.cos(car.yaw) * car.speed) / 60;
      planes.step(1 / 60, car.x, 0, car.z, car.yaw, car.speed);
      const p = planes.low;
      if (!p) break;
      assert.ok(p.y - hills.height(p.x, p.z) > 20, `seed ${seed}: ${(p.y - hills.height(p.x, p.z)).toFixed(0)} m up`);
      const [rx, rz] = [p.x - car.x, p.z - car.z];
      const [ahead, side] = [rx * Math.sin(car.yaw) + rz * Math.cos(car.yaw), rx * Math.cos(car.yaw) - rz * Math.sin(car.yaw)];
      if (ahead > 0 && Math.abs(side) < ahead * 0.95 && p.y / Math.hypot(ahead, side) < 0.42 && ahead < 900) seen += 1 / 60;
    }
    assert.ok(seen > 3, `seed ${seed}: in view for ${seen.toFixed(1)} s`);
    assert.equal(planes.low, null);
  }
  assert.equal(createPlanes({ height: () => 0, shut: () => true }, mulberry32(1)).land(0, 0, 0, 20), false);
  const planes = createPlanes(hills, mulberry32(2));
  for (let t = 0; t < 900; t += 0.1) {
    planes.step(0.1, 0, 0, 0, 0, 0);
    assert.ok(planes.high.length <= 2 && !planes.low, 'none lands while the car is parked');
  }
});
