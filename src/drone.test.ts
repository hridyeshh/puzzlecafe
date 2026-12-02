import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDrone } from './drone.ts';
import { CORN_HALF, inField } from './world/corn.ts';
import { mulberry32 } from './world/hash.ts';

test('the drone turns up ahead near a field, waits for a car left behind, keeps to the field, and is caught by one that keeps under it', () => {
  const field = { x: 0, z: 0, yaw: 0.4 };
  const drone = createDrone(() => 10, mulberry32(3));
  const { d } = drone;
  assert.equal(drone.step(1 / 60, field, 0, -2000, 0, 25), null, 'far off: nothing');
  assert.equal(drone.step(1 / 60, field, 0, -420, 0, 25), 'seen');
  assert.ok(d.z > -420 + 60 && Math.abs(d.x) < 1 && d.y > 10 + 5, 'just ahead of the car, up over the corn');

  // Left behind: it slows to wait, and stays over the field.
  let car = [0, -420];
  for (let i = 0; i < 60 * 40; i++) drone.step(1 / 60, field, car[0], car[1], 0, 0);
  assert.ok(d.speed < 6, `waiting, at ${d.speed.toFixed(1)} m/s`);
  assert.ok(inField(field, d.x, d.z, -30), 'still over the field');

  // Chased at 30 m/s straight at it: it darts and weaves, never far out of the field, and is caught.
  let caught = -1;
  for (let i = 0; i < 60 * 120 && caught < 0; i++) {
    const [dx, dz] = [d.x - car[0], d.z - car[1]];
    const l = Math.hypot(dx, dz) || 1;
    const step = Math.min(l, 30 / 60);
    car = [car[0] + (dx / l) * step, car[1] + (dz / l) * step];
    if (drone.step(1 / 60, field, car[0], car[1], Math.atan2(dx, dz), 30) === 'caught') caught = i / 60;
    assert.ok(inField(field, d.x, d.z, -60), `strayed to ${d.x.toFixed(0)}, ${d.z.toFixed(0)}`);
  }
  assert.ok(caught > 3, `caught after ${caught.toFixed(1)} s`);
  for (let i = 0; i < 60 * 10; i++) drone.step(1 / 60, field, car[0], car[1], 0, 0);
  assert.ok(d.phase === 'caught' && d.speed === 0 && d.y < 10 + 1, 'down in the corn');

  // Drive away and it is gone; come back and it turns up again.
  drone.step(1 / 60, field, 0, -(CORN_HALF + 800), 0, 25);
  assert.equal(d.phase, 'off');
  assert.equal(drone.step(1 / 60, field, 0, -400, 0, 25), 'seen');
});
