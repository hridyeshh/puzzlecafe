import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type V3, type V4, braked, fall, filmSlowed, frame, horizon, lastLeaning, lastOrbit, letGo, lightRing, local, on, round, slowed, velocity } from './kerr.ts';

const near = (got: number, want: number, by: number, what: string) => assert.ok(Math.abs(got - want) <= by, `${what}: ${got}, not ${want}`);
/** g(u, u): −1 for a ship. */
const length = (at: V3, u: V4, a: number) => {
  const { f, k } = frame(at, a);
  return u[1] ** 2 - u[0] ** 2 + u[2] ** 2 + u[3] ** 2 + f * (u[0] + k[0] * u[1] + k[1] * u[2] + k[2] * u[3]) ** 2;
};

test('the marks of a black hole stand where the books have them', () => {
  near(lastOrbit(0), 6, 1e-9, 'last orbit, no spin');
  near(lastOrbit(0.998), 1.237, 1e-3, 'last orbit, spin 0.998');
  near(lightRing(0), 3, 1e-9, 'light ring, no spin');
  near(horizon(0.6), 1.8, 1e-9, 'horizon');
  near(slowed(lastOrbit(0.6), 0.6), 1.7555, 0.01, 'clock on the last orbit');
  near((filmSlowed(0) * 3600) / 31_557_600, 7, 0.01, 'years at home to an hour, as in the film');
  assert.ok(filmSlowed(0.0023) > 900 && filmSlowed(0.0023) < 1100 && filmSlowed(36) < 1.1);
});

test('a round way is one a ship keeps to by itself, leaning or not', () => {
  for (const [r, lean, a] of [[10, 0.2, 0.6], [6, 0.21, 0.6], [40, 0.3, 0.9], [1500, 0.2, 0.95], [8, 0, 0]]) {
    const way = round(r, lean, a);
    const o = on(way, r, 0.7, 0.4, a);
    near(length(o.at, o.u, a), -1, 1e-9, `4-velocity at ${r}`);
    const ship = letGo(o.at, o.u, a);
    near(ship.E, way.E, 1e-9, 'its energy');
    assert.ok(Math.hypot(...local(o.at, o.u, a)) < 1);
    // Along by the constants, and let go: the same place.
    let [up, turned] = [0.7, 0.4];
    const time = (2 * Math.PI) / o.turnRate / 5;
    for (let k = 0; k < 2000; k++) {
      const { upRate, turnRate } = on(way, r, up, turned, a);
      up += (upRate * time) / 2000;
      turned += (turnRate * time) / 2000;
    }
    fall(ship, time, a);
    near(frame(ship.at, a).r, r, r * 2e-5, 'its radius after a fifth of a turn');
    const want = on(way, r, up, turned, a).at;
    near(Math.hypot(...want.map((c, i) => c - ship.at[i])), 0, r * 2e-3, 'its place');
  }
});

test('falling: past the horizon below the speed of light, in the time it takes, and to the end', () => {
  // From rest far away, no spin: it falls from r to the middle in √2/3 · r^1.5.
  const r = 2;
  const s = Math.sqrt(2 / r);
  const ship = letGo([r, 0, 0], [1 + s / (1 + s), -s, 0, 0], 0);
  near(length(ship.at, velocity(ship, 0), 0), -1, 1e-9, 'its 4-velocity');
  near(ship.E, 1, 1e-9, 'its energy');
  while (frame(ship.at, 0).r > 0.2) fall(ship, 0.0005, 0);
  near(ship.tau, (Math.SQRT2 / 3) * (2 ** 1.5 - frame(ship.at, 0).r ** 1.5), 1e-4, 'time from the horizon');
  // From just under the last orbit of a turning one, in to its inner horizon.
  const a = 0.6;
  const last = lastLeaning(0.2, a);
  assert.ok(last > lastOrbit(a) && last < lastOrbit(a) * 1.05, `the last leaning orbit: ${last}`);
  const o = on(round(last, 0.2, a), last, 0, 0, a);
  const down = letGo(o.at, braked(o.at, o.u, 0.98, a), a);
  let through = 0;
  while (frame(down.at, a).r > 0.36 && down.tau < 3000) {
    fall(down, through ? 0.001 : 0.01, a);
    if (!through && frame(down.at, a).r < horizon(a)) through = down.tau;
    assert.ok(Math.hypot(...local(down.at, velocity(down, a), a)) < 1);
  }
  near(length(down.at, velocity(down, a), a), -1, 0.01, 'its 4-velocity at the end');
  assert.ok(through > 0 && down.tau < 3000, `${through} ${down.tau}`);
  assert.ok(down.tau - through > 0.5 && down.tau - through < 1.5, `inside for ${down.tau - through}`);
});
