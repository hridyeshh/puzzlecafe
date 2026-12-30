import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PEAK, RAPIER, addFixed, addTerrain, addWalls, type Car, createCar, createWorld, type Intent, keyedSteer, steerLock, tyre } from './physics.ts';
import { CHUNK, N, RES, STEP, colliderHeights } from './world/chunk.ts';
import { CABLE, LAMP, POLE, posts } from './world/blocks.ts';
import { makeWorld } from './world/world.ts';

test('a chunk collider matches the chunk heights at its grid points', async () => {
  const world = await createWorld();
  const { heights } = makeWorld(7).chunk(3, -2);
  addTerrain(world, colliderHeights(heights), 3 * CHUNK + CHUNK / 2, -2 * CHUNK + CHUNK / 2);
  world.step(); // registers the collider with scene queries
  for (const [xi, zi] of [[5, 90], [100, 17], [64, 64], [1, 127]]) {
    const x = 3 * CHUNK + xi * STEP;
    const z = -2 * CHUNK + zi * STEP;
    const hit = world.castRay(new RAPIER.Ray({ x, y: 500, z }, { x: 0, y: -1, z: 0 }), 1000, true);
    assert.ok(hit, `no ground under ${xi},${zi}`);
    assert.ok(Math.abs(500 - hit.timeOfImpact - heights[(xi + 1) * N + zi + 1]) < 1e-3, `wrong height at ${xi},${zi}`);
  }
});

test('with no input the car holds still on a 22% slope, on a tile with props', async () => {
  const world = await createWorld();
  const M = RES + 1;
  const ramp = new Float32Array(M * M);
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) ramp[i * M + j] = j * STEP * 0.22; // rises toward +z
  // As streamed: the ground on a fixed body that also holds the tile's props, here one far-off box.
  const tile = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  addTerrain(world, ramp, 0, 0, tile);
  addFixed(world, RAPIER.ColliderDesc.cuboid(2, 2, 2).setTranslation(100, 0, 100), tile);
  const car = createCar(world, 0, (RES / 2) * STEP * 0.22 + 1, 0);
  const idle = { steer: 0, throttle: 0, brake: 0 };
  const step = () => {
    car.update(idle, 1 / 60);
    world.step();
  };
  for (let i = 0; i < 60; i++) step(); // settle on the springs
  const z = car.body.translation().z;
  for (let i = 0; i < 180; i++) step();
  assert.ok(Math.abs(car.body.translation().z - z) < 0.3, `rolled ${car.body.translation().z - z} m`);
});

test('facing down a 22% slope (stuck against a tree), holding brake backs the car up it briskly', async () => {
  const world = await createWorld();
  const M = RES + 1;
  const ramp = new Float32Array(M * M);
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) ramp[i * M + j] = j * STEP * 0.22; // rises toward +z
  addTerrain(world, ramp, 0, 0);
  const car = createCar(world, 0, (RES / 2) * STEP * 0.22 + 1, 0, Math.PI); // facing -z, downhill
  const drive = (intent: Intent, seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      car.update(intent, 1 / 60);
      world.step();
    }
  };
  drive({ steer: 0, throttle: 0, brake: 0 }, 1); // settle, held on the slope
  const z = car.body.translation().z;
  drive({ steer: 0, throttle: 0, brake: 1 }, 3);
  assert.ok(car.body.translation().z - z > 6, `backed ${(car.body.translation().z - z).toFixed(1)} m up the slope in 3 s`);
  assert.ok(car.speed() < -3, `reversing at ${car.speed().toFixed(1)} m/s`);
});

test('the car drives: throttle goes forward, +steer turns left (+x), brake stops it, holding brake reverses', async () => {
  const world = await createWorld();
  addTerrain(world, new Float32Array((RES + 1) ** 2), 0, 0); // flat ground, 256 m square
  const car = createCar(world, 0, 1, -100);
  const drive = (intent: Intent, seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      car.update(intent, 1 / 60);
      world.step();
    }
  };
  drive({ steer: 0, throttle: 0, brake: 0 }, 1); // settle on the springs
  drive({ steer: 0, throttle: 1, brake: 0 }, 4);
  assert.ok(car.speed() > 12, `speed after 4 s: ${car.speed()} m/s`);
  const p = car.body.translation();
  assert.ok(p.z > -80, `forward is +z: z ${p.z}`);
  drive({ steer: 1, throttle: 0.3, brake: 0 }, 1.5);
  assert.ok(car.body.translation().x > p.x + 1, 'steer +1 turns toward +x');
  const brake = { steer: 0, throttle: 0, brake: 1 };
  let steps = 0;
  for (; car.speed() > 0.5 && steps < 300; steps++) drive(brake, 1 / 60);
  assert.ok(steps < 300, `still moving at ${car.speed()} m/s after 5 s of braking`);
  drive(brake, 2);
  assert.ok(car.speed() < -1, `holding brake at a stop reverses: ${car.speed()} m/s`);
});

// ---------- how the car brakes and corners, on flat ground 6 km across

const DT = 1 / 60;
const KMH = 1 / 3.6;
const G = 9.81;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const speedOf = (car: Car) => Math.hypot(car.body.linvel().x, car.body.linvel().z);
/** The way the car is moving, and the way it points: their difference is its sideslip (a drift's angle). */
const courseOf = (car: Car) => Math.atan2(car.body.linvel().x, car.body.linvel().z);
const yawOf = (car: Car) => {
  const q = car.body.rotation();
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y));
};

/** A car settled on the flat at the origin, heading +z; `run` steps it with one intent. */
async function flat() {
  const world = await createWorld();
  addFixed(world, RAPIER.ColliderDesc.cuboid(3000, 0.5, 3000).setTranslation(0, -0.5, 0));
  const car = createCar(world, 0, 0.9, 0);
  const run = (intent: Intent, steps = 1) => {
    for (let i = 0; i < steps; i++) {
      car.update(intent, DT);
      world.step();
    }
  };
  run({ steer: 0, throttle: 0, brake: 0 }, 60);
  return { car, run };
}

/**
 * The fastest the car holds a circle of radius r (within 1.5 m of it), steered like autodrive (pure pursuit, steer
 * clamped to ±1) while its speed creeps up 0.25 m/s every second from `from`, on nitro with `boost`. Counter-clockwise
 * from above: a left turn.
 */
async function skidpad(r: number, from = 10, boost = 0) {
  const { car, run } = await flat();
  car.body.setLinvel({ x: 0, y: 0, z: from }, true);
  let target = from;
  let best = 0;
  let off = 0;
  for (let t = 0; t < 240 && off < 1; t += DT) {
    const { x, z } = car.body.translation();
    const v = speedOf(car);
    const yaw = yawOf(car);
    const at = Math.atan2(z, x - r) - (6 + 0.5 * v) / r; // a point ahead on the circle round (r, 0)
    const tx = r + r * Math.cos(at) - x;
    const tz = r * Math.sin(at) - z;
    const ahead = Math.hypot(tx, tz);
    const angle = Math.atan((2 * 2.65 * (tx * Math.cos(yaw) - tz * Math.sin(yaw))) / ahead ** 2);
    const dv = target - v;
    run({ steer: Math.max(-1, Math.min(1, angle / steerLock(v))), throttle: Math.max(0, Math.min(1, dv / 2)), brake: dv < -1 ? Math.min(1, -dv / 4) : 0, boost });
    if (t > 5) target += 0.25 * DT;
    if (Math.abs(Math.hypot(x - r, z) - r) < 1.5) [best, off] = [Math.max(best, v), 0];
    else if (t > 5) off += DT;
  }
  return best;
}

test('full brake from 100 km/h stops within 30 m, in a straight line', async () => {
  const { car, run } = await flat();
  const start = car.body.translation();
  car.body.setLinvel({ x: 0, y: 0, z: 100 * KMH }, true);
  let steps = 0;
  for (; car.body.linvel().z > 0.1 && steps < 600; steps++) run({ steer: 0, throttle: 0, brake: 1 });
  const { x, z } = car.body.translation();
  assert.ok(z - start.z < 30, `stopped in ${(z - start.z).toFixed(1)} m, ${(steps / 60).toFixed(2)} s`);
  assert.ok(Math.abs(x - start.x) < 0.5, `pulled ${(x - start.x).toFixed(2)} m sideways`);
});

test('a steering key held at 100 km/h pulls over 1.2 g, without spinning', async () => {
  const { car, run } = await flat();
  car.body.setLinvel({ x: 0, y: 0, z: 100 * KMH }, true);
  let steer = 0;
  let turned = 0;
  let slip = 0;
  for (let i = 0; i < 240; i++) {
    const v = speedOf(car);
    const course = courseOf(car);
    steer = keyedSteer(steer, 1, DT);
    run({ steer, throttle: Math.max(0, Math.min(1, 100 * KMH - v)), brake: 0 });
    if (i >= 180) turned += wrap(courseOf(car) - course); // over the last second
    slip = Math.max(slip, Math.abs(wrap(courseOf(car) - yawOf(car))));
  }
  const v = speedOf(car);
  assert.ok(v * turned > 1.2 * G, `${((v * turned) / G).toFixed(2)} g at ${(v / KMH).toFixed(0)} km/h: a ${(v / turned).toFixed(0)} m radius`);
  assert.ok(slip < (10 * Math.PI) / 180, `slid ${((slip * 180) / Math.PI).toFixed(1)}°`);
});

test('the car holds a 40 m circle at 80 km/h', async () => {
  const v = await skidpad(40);
  assert.ok(v > 80 * KMH, `held the circle up to ${(v / KMH).toFixed(0)} km/h (${((v * v) / 40 / G).toFixed(2)} g)`);
});

test('downforce: grip grows with speed, so on nitro a 150 m bend holds 200 km/h (148 without it)', async () => {
  const v = await skidpad(150, 40, 1);
  assert.ok(v > 200 * KMH, `held the circle up to ${(v / KMH).toFixed(0)} km/h (${((v * v) / 150 / G).toFixed(2)} g)`);
});

test('the tyres give way progressively past their peak slip, and keep most of their grip sliding', () => {
  assert.ok(Math.abs(tyre(PEAK) - 1) < 1e-9, `${tyre(PEAK)} at the peak`);
  assert.ok(tyre(PEAK / 2) > 0.7 && tyre(PEAK / 2) < 1, `${tyre(PEAK / 2).toFixed(2)} at half the peak slip`);
  for (let a = PEAK; a < 1.5; a += 0.01) assert.ok(tyre(a + 0.01) <= tyre(a), `grip rises again past ${a.toFixed(2)} rad`);
  assert.ok(tyre(2 * PEAK) > 0.9, `${tyre(2 * PEAK).toFixed(2)} at twice the peak: no sudden snap`);
  assert.ok(tyre(Math.PI / 2) > 0.75 && tyre(Math.PI / 2) < 0.85, `${tyre(Math.PI / 2).toFixed(2)} sliding sideways`);
});

/** Wheel loads (front left, front right, rear left, rear right), N. */
const loadsOf = (car: Car) => [0, 1, 2, 3].map((i) => car.vehicle.wheelSuspensionForce(i) ?? 0);

test('weight moves onto the front under braking and onto the outside wheels in a bend', async () => {
  const braking = await flat();
  braking.car.body.setLinvel({ x: 0, y: 0, z: 100 * KMH }, true);
  braking.run({ steer: 0, throttle: 0, brake: 1 }, 30);
  const [fl, fr, rl, rr] = loadsOf(braking.car);
  assert.ok(fl + fr > 1.8 * (rl + rr), `braking: front ${(fl + fr).toFixed(0)} N, rear ${(rl + rr).toFixed(0)} N`);
  const turning = await flat();
  turning.car.body.setLinvel({ x: 0, y: 0, z: 80 * KMH }, true);
  turning.run({ steer: 0.6, throttle: 0, brake: 0 }, 60); // left
  const [l0, r0, l1, r1] = loadsOf(turning.car);
  assert.ok(r0 + r1 > 2 * (l0 + l1), `turning left: right wheels ${(r0 + r1).toFixed(0)} N, left ${(l0 + l1).toFixed(0)} N`);
});

/** A car at 90 km/h a second into a left bend on 0.6 of a key, then `seconds` more with `intent`: how far its nose turns, rad, and its largest sideslip. */
async function bend(intent: Partial<Intent>, seconds: number, kmh = 90) {
  const { car, run } = await flat();
  car.body.setLinvel({ x: 0, y: 0, z: kmh * KMH }, true);
  let steer = 0;
  for (let i = 0; i < 60; i++) {
    steer = keyedSteer(steer, 0.6, DT);
    run({ steer, throttle: 0, brake: 0 });
  }
  const yaw = yawOf(car);
  let slip = 0;
  for (let i = 0; i < seconds * 60; i++) {
    run({ steer, throttle: 0, brake: 0, ...intent });
    slip = Math.max(slip, Math.abs(wrap(courseOf(car) - yawOf(car))));
  }
  return { turned: wrap(yawOf(car) - yaw), slip, car };
}

test('trail braking: braking into a bend loads the front and turns the nose in', async () => {
  const coasting = await bend({}, 0.5);
  const braking = await bend({ brake: 0.5 }, 0.5);
  const [fl, fr, rl, rr] = loadsOf(braking.car);
  assert.ok(fl + fr > 1.3 * (rl + rr), `front ${(fl + fr).toFixed(0)} N, rear ${(rl + rr).toFixed(0)} N`);
  assert.ok(braking.turned > 1.1 * coasting.turned, `the nose turned ${((braking.turned * 180) / Math.PI).toFixed(1)}° braking, ${((coasting.turned * 180) / Math.PI).toFixed(1)}° coasting`);
  assert.ok(braking.slip < Math.PI / 6, `but spun: ${((braking.slip * 180) / Math.PI).toFixed(0)}° sideslip`);
});

test('the handbrake swings the tail out: a drift, where the same bend without it holds its line', async () => {
  const held = await bend({}, 1, 60);
  const pulled = await bend({ handbrake: 1 }, 1, 60);
  assert.ok(held.slip < (5 * Math.PI) / 180, `sideslip ${((held.slip * 180) / Math.PI).toFixed(1)}° without the handbrake`);
  assert.ok(pulled.slip > (20 * Math.PI) / 180, `sideslip ${((pulled.slip * 180) / Math.PI).toFixed(1)}° with it`);
});

test('power oversteer: nitro at the limit uses up the rear tyres\' grip and steps the tail out; easy throttle holds', async () => {
  const easy = await bend({ steer: 1, throttle: 0.3 }, 1, 50);
  const floored = await bend({ steer: 1, throttle: 1, boost: 1 }, 1, 50);
  assert.ok(easy.slip < (8 * Math.PI) / 180, `sideslip ${((easy.slip * 180) / Math.PI).toFixed(1)}° on easy throttle`);
  assert.ok(floored.slip > (25 * Math.PI) / 180, `sideslip ${((floored.slip * 180) / Math.PI).toFixed(1)}° on nitro`);
});

test('the same inputs drive the same car to the same place, to the bit', async () => {
  const drive = async () => {
    const { car, run } = await flat();
    run({ steer: 0, throttle: 1, brake: 0 }, 240);
    run({ steer: 1, throttle: 0.4, brake: 0.3 }, 60);
    run({ steer: -0.5, throttle: 0, brake: 0, handbrake: 1 }, 45);
    run({ steer: 0.3, throttle: 1, brake: 0, boost: 1 }, 90);
    run({ steer: 0, throttle: 0, brake: 1 }, 120);
    const { x, y, z } = car.body.translation();
    return [x, y, z, ...Object.values(car.body.rotation())];
  };
  assert.deepEqual(await drive(), await drive());
});

test('a car at speed hits a street lamp, a power pole and a cable post rather than passing through', async () => {
  for (const [kind, size] of [[LAMP, 1], [POLE, 40], [CABLE, 12]]) {
    const world = await createWorld();
    addFixed(world, RAPIER.ColliderDesc.cuboid(500, 0.5, 500).setTranslation(0, -0.5, 0));
    const [, , r, h] = posts(kind, size)[0];
    addFixed(world, RAPIER.ColliderDesc.cylinder(h / 2, Math.max(r, 0.12)).setTranslation(0.5, h / 2, 80)); // in its way, a little off its middle
    const car = createCar(world, 0, 0.9, 0, 0);
    car.body.setLinvel({ x: 0, y: 0, z: 64 }, true); // 230 km/h
    let far = 0;
    for (let i = 0; i < 180; i++) {
      car.update({ steer: 0, throttle: 1, brake: 0, boost: 1 }, 1 / 60);
      world.step();
      far = Math.max(far, car.body.translation().z);
    }
    assert.ok(far < 80, `kind ${kind}: the car got to z ${far.toFixed(1)}, past the post at 80`);
  }
});

test('a car scraping along a guard rail slides on past the end of every piece of it', async () => {
  const M = RES + 1;
  for (const grade of [0, 0.084]) for (const bend of [0, 0.001, 0.04, -0.04]) for (const kmh of [40, 90]) {
    const world = await createWorld();
    const ramp = new Float32Array(M * M);
    for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) ramp[i * M + j] = (j * STEP - CHUNK / 2) * grade;
    addTerrain(world, ramp, 0, 0);
    const pieces: number[] = [];
    let [x, z, yaw] = [4.2, -110, 0];
    for (let k = 0; k < 28; k++, yaw += bend) { // as barriers() makes them, 8 m each
      const [dx, dz] = [Math.sin(yaw) * 4, Math.cos(yaw) * 4];
      pieces.push(x + dx, (z + dz) * grade - 0.07, z + dz, yaw, 4, 0.93, 2 * dz * grade);
      [x, z] = [x + 2 * dx, z + 2 * dz];
    }
    addWalls(world, Float32Array.from(pieces));
    const car = createCar(world, 2.4, -100 * grade + 0.8, -100, 0.05);
    const v = kmh / 3.6;
    let worst = 0;
    for (let t = 0; t < 200; t++) {
      if (t === 20) car.body.setLinvel({ x: 0.05 * v, y: v * grade, z: v }, true);
      const was = car.speed();
      car.update({ steer: t < 20 ? 0 : 0.1, throttle: t < 20 ? 0 : 0.5, brake: 0 }, 1 / 60);
      world.step();
      if (t > 20) worst = Math.max(worst, was - car.speed());
    }
    assert.ok(worst < 2 && car.speed() > v / 2, `${kmh} km/h, bend ${bend}, grade ${grade}: lost ${worst.toFixed(1)} m/s at once, ${car.speed().toFixed(1)} left`);
    world.free();
  }
});
