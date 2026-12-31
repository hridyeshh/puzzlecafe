import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { type Body, body, turning } from './bodies.ts';
import { makeFloor } from './floor.ts';
import { makeGround } from './ground.ts';
import { type Drive, type Floor, GRIP, PARKED, createRover } from './rover.ts';
import { N, build, deepest } from './tileworker.ts';

const GO: Drive = { ...PARKED, brake: false };
/** A car on a ball with no hills, or on a plane tilted by `lean` radians along the way it faces. */
function on(id: string, lean = 0) {
  const b = body(id);
  const [x, tilt] = [new Vector3(1, 0, 0), new Vector3(Math.cos(lean), 0, Math.sin(lean))];
  const floor = (at: Vector3, out: Floor) => {
    if (lean) out.at.copy(at).addScaledVector(out.up.copy(tilt), b.radius * tilt.x - at.dot(tilt));
    else out.at.copy(out.up.copy(at).normalize()).multiplyScalar(b.radius);
    out.wet = out.ice = false;
  };
  const r = createRover(floor, (at, out) => out.copy(at).multiplyScalar(-b.gm / at.length() ** 3));
  r.put(b, x.clone().multiplyScalar(b.radius), new Vector3(0, 0, 1));
  /** `s` seconds of it, or until `done`. */
  const run = (s: number, i: Drive, done?: () => unknown) => {
    for (let k = 0; k < s * 60; k++) if (r.tick(1 / 60, i), done?.()) return true;
    return false;
  };
  return { b, r, g: b.gm / b.radius ** 2, run };
}
const near = (is: number, want: number, off: number, what: string) => assert.ok(Math.abs(is - want) <= off, `${what}: ${is.toFixed(4)}, not ${want.toFixed(4)}`);

test('it stands still, its springs as far down as its weight asks', () => {
  for (const id of ['moon', 'mars', 'titan', 'earth', 'phobos', 'deimos', 'venus']) {
    const { r, g, run } = on(id);
    run(6, PARKED);
    const from = r.at.clone();
    run(10, PARKED);
    assert.equal(r.lost, '');
    assert.equal(r.down, 4, `${id}: all four wheels down`);
    near(from.distanceTo(r.at), 0, 0.002, `${id}: creep, m`);
    near(r.weight, g, g * 0.32, `${id}: weight on the wheels`); // the air of Venus carries a quarter
  }
  const [earth, moon] = [on('earth'), on('moon')];
  earth.run(5, PARKED);
  moon.run(5, PARKED);
  near(earth.r.wheels[0].press, 0.2, 0.01, 'pressed on Earth, m');
  near(moon.r.wheels[0].press, 0.033, 0.004, 'pressed on the Moon, m');
});

test('parked on a slope it holds; past the grip of its wheels it slides', () => {
  const [mild, steep] = [on('moon', 0.35), on('moon', 0.85)]; // 20° and 49°: the grip lets go at 38.7°
  mild.run(5, PARKED);
  steep.run(5, PARKED);
  assert.ok(mild.r.speed < 0.02, `holds at ${mild.r.speed}`);
  assert.ok(steep.r.speed > 1, `slides at ${steep.r.speed}`);
});

test('what it can ask of the ground is its weight there', () => {
  for (const id of ['moon', 'mars', 'titan']) {
    const { r, g, run } = on(id);
    run(3, PARKED);
    run(4, { ...GO, throttle: 1 });
    const v = r.speed;
    run(1, { ...GO, throttle: 1 });
    near(r.speed - v, g * GRIP * 0.95 - g * 0.04, g * 0.09, `${id}: m/s gained in a second`);
  }
  // Held down by its thrusters it grips on a world where it weighs nothing.
  const { r, run } = on('deimos');
  run(4, { ...GO, throttle: 1, rise: -1 });
  assert.ok(r.speed > 1.5, `pressed down on Deimos: ${r.speed}`);
});

test('it turns, and does not fall over', () => {
  const { r, run } = on('earth');
  run(5, { ...GO, throttle: 1 });
  assert.ok(r.speed > 25);
  run(1, { ...GO, throttle: 0.3, steer: 1 });
  const was = r.vel.clone();
  run(1, { ...GO, throttle: 0.3, steer: 1 });
  assert.equal(r.lost, '');
  const across = was.angleTo(r.vel) * r.speed;
  assert.ok(across > 5.5 && across < 8.2, `m/s² in the bend: ${across}`);
  assert.ok(new Vector3(0, 1, 0).applyQuaternion(r.turn).dot(r.up) > 0.97);
});

test('with no air, off the ground it goes by gravity alone', () => {
  const { r, g, run } = on('moon');
  run(2, PARKED);
  r.at.addScaledVector(r.up, 8);
  r.vel.set(3, 0, 9);
  const at = r.at.clone();
  run(1.5, GO);
  assert.equal(r.down, 0);
  near(r.at.z - at.z, 13.5, 0.01, 'along, m');
  near(r.at.x - at.x, 3 * 1.5 - (g * 1.5 ** 2) / 2, 0.02, 'up, m');
  near(r.force, 0, 0.001, 'g felt');
  run(9, PARKED);
  assert.equal(r.lost, '');
  assert.deepEqual([r.down, r.speed < 0.1], [4, true], 'down again, on its wheels');
});

test('its shape flies in the thick air of Titan, and not in that of Mars', () => {
  const fast = (id: string, v: number) => {
    const { r, run } = on(id);
    run(2, PARKED);
    r.vel.set(0, 0, v);
    run(0.6, GO);
    return r.weight / (r.of.gm / r.of.radius ** 2);
  };
  assert.ok(fast('titan', 12) > 0.6, 'on its wheels at 12 m/s');
  assert.ok(fast('titan', 30) < 0.15, 'off them at 30 m/s');
  assert.ok(fast('mars', 60) > 0.9, 'Mars: on them at 60 m/s');
});

test('drag is that of its nose in that air', () => {
  const { r, run } = on('earth');
  run(2, PARKED);
  r.at.addScaledVector(r.up, 40);
  r.vel.set(0, 0, 100);
  run(0.5, GO);
  near(100 - r.vel.z, (0.5 * 1.225 * 1e4 * 0.42 * 0.5) / 1400, 0.12, 'm/s lost in half a second');
});

test('fast enough on a tiny moon, it is in orbit', () => {
  const { b, r, run } = on('deimos');
  const w = turning(b);
  const round = Math.sqrt(b.gm / b.radius);
  assert.ok(round < 5, `${round} m/s`);
  // On its wheels, held down, west, against the way the moon turns; then it lets go.
  assert.ok(run(300, { ...GO, throttle: 1, rise: -1 }, () => r.speed > round * 1.03 + w * b.radius));
  const from = r.at.clone().normalize();
  let low = Infinity;
  let swept = 0;
  const was = from.clone();
  for (let k = 0; k < 60 * 400 && swept < 2 * Math.PI; k++) {
    r.tick(64 / 60, GO);
    swept += Math.acos(Math.min(1, was.dot(r.up)));
    was.copy(r.up);
    if (swept > 0.3 && swept < 6) low = Math.min(low, r.h);
  }
  assert.equal(r.lost, '');
  assert.ok(swept >= 2 * Math.PI, `went round ${swept} rad`);
  assert.ok(low > 1, `never lower than ${low} m on the way`);
  assert.ok(r.apo > 100 && r.apo < b.radius, `as high as ${r.apo} m`);
});

test('on its thrusters it rises, holds its height, goes and stops, and comes down on its wheels', () => {
  for (const id of ['moon', 'earth', 'phobos', 'titan']) {
    const { r, run } = on(id);
    run(2, PARKED);
    run(6, { ...GO, rise: 1 });
    assert.ok(r.h > 5, `${id}: up at ${r.h}`);
    run(3, GO);
    const h = r.h;
    run(4, GO);
    near(r.h, h, 0.4, `${id}: holds its height`);
    run(3, { ...GO, throttle: 1 });
    assert.ok(r.speed > 0.8);
    run(12, { ...GO, brake: true });
    assert.ok(r.speed < 0.3, `${id}: stands still at ${r.speed}`);
    assert.ok(run(120, { ...GO, rise: -1 }, () => !r.flying && r.down === 4), `${id}: down`);
  }
});

test('on its back it rights itself, and hard into the ground it breaks', () => {
  const { r, run } = on('mars');
  run(1, PARKED);
  r.at.addScaledVector(r.up, 3);
  r.turn.premultiply(r.turn.clone().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI));
  run(5, { ...GO, rise: 1 });
  run(3, GO);
  assert.ok(new Vector3(0, 1, 0).applyQuaternion(r.turn).dot(r.up) > 0.98);
  r.vel.addScaledVector(r.up, -40);
  r.flying = false;
  run(8, GO);
  assert.equal(r.lost, 'crash');
});

test('the air burns on it at the speeds it does on a ship', () => {
  const { r, run } = on('mars');
  r.at.addScaledVector(r.up, 9000);
  r.vel.set(0, 0, 3000);
  run(1 / 60, GO);
  assert.ok(r.skin > 1300 && r.skin < 2400, `${r.skin} K`);
  assert.ok(r.burn > 0.1);
});

test('its wheels roll on the ground that is drawn', () => {
  for (const id of ['moon', 'phobos', 'mars']) {
    const b: Body = body(id);
    const ground = makeGround(b);
    const floor = makeFloor(b, ground);
    const level = deepest(b);
    const ask = { id: 1, face: 2, level, i: Math.floor(2 ** level * 0.37), j: Math.floor(2 ** level * 0.61) };
    const t = build(b, ground, ask);
    const at = (i: number, j: number) => new Vector3().fromArray(t.position, (j * (N + 1) + i) * 3).add(new Vector3(...t.centre));
    const out: Floor = { at: new Vector3(), up: new Vector3(), wet: false, ice: false };
    for (let k = 0; k < 40; k++) {
      const [i, j] = [(k * 7) % N, (k * 13) % N];
      const [a, c, d] = [at(i, j), at(i + 1, j + 1), k % 2 ? at(i + 1, j) : at(i, j + 1)];
      const mid = a.clone().multiplyScalar(0.5).addScaledVector(c, 0.2).addScaledVector(d, 0.3);
      floor(mid.clone().multiplyScalar(1.0001), out);
      const off = mid.clone().sub(out.at).dot(out.up);
      near(off, 0, 0.003, `${id}: the floor under a point of the picture, m`);
    }
  }
});
