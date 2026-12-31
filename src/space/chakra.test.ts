import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { BODIES, around, body, meet, place, sinceJ2000, turned, upAt } from './bodies.ts';
import { DECK, PADS, RING, SPIN, clearance } from './chakra.ts';
import { FOOT, type Goal, IDLE, type Input, createFlight } from './flight.ts';

const DAY = sinceJ2000(new Date('2026-12-31T06:00:00Z'));
const [EARTH, CHAKRA] = [body('earth'), body('chakra')];
const fresh = () => {
  const f = createFlight(() => BODIES.values(), () => 0);
  f.t = DAY;
  return f;
};
/** Let the autopilot fly: s of play it took, how fast it was at the end of it, and how near it came to the hull before that. */
function fly(f: ReturnType<typeof fresh>, goal: Goal) {
  f.aim(goal);
  let [s, last, near] = [0, 0, Infinity];
  const q = new Quaternion();
  for (; f.goal && !f.lost && s < 260; s += 1 / 60) {
    last = f.vel.length();
    if (f.of === CHAKRA) near = Math.min(near, clearance(f.at.clone().applyQuaternion(turned(CHAKRA, f.t, q).invert())));
    f.tick(1 / 60, IDLE);
  }
  assert.equal(f.lost, '', `lost on the way to ${goal.to.name}`);
  assert.equal(f.goal, null, `not at ${goal.to.name} after ${s} s: ${f.phase}`);
  return { s, last, near };
}
const hands = (f: ReturnType<typeof fresh>, s: number, i: Partial<Input>) => {
  for (let k = 0; k < s * 60 && !f.lost; k++) f.tick(1 / 60, { ...IDLE, ...i });
};

test('its floor pushes as hard as the ground at home, and a ship stands free on each pad', () => {
  assert.ok(Math.abs(SPIN ** 2 * RING - 9.80665) < 1e-9);
  assert.ok(Math.abs((2 * Math.PI) / SPIN - 16.3) < 0.05); // as its note says
  for (const x of PADS) for (const [a, b, c] of [[0, 0, 9], [0, 0, -9], [6.5, 0, -5], [-6.5, 0, -5], [0, 2, 0]]) assert.ok(clearance(new Vector3(x + a, DECK + FOOT + b, c)) > 2);
  assert.ok(clearance(new Vector3(30, 0, 0)) < 0 && clearance(new Vector3(0, 40, 0)) > 15 && Math.abs(clearance(new Vector3(100, 0, 0)) - 31.9) < 1e-9);
});

test('it comes by where the ship goes round, in the same plane, lit from one side', () => {
  for (const [lon, lat, h] of [[80, 13, 0], [-60, 40, 5], [170, -20, 11], [10, 0, 17]]) {
    const t = DAY + h * 3600;
    const at = upAt(lon, lat, new Vector3()).applyQuaternion(turned(EARTH, t, new Quaternion())).multiplyScalar(6.6e6);
    const vel = new Vector3(0.2, 1, -0.3).cross(at).setLength(7700);
    meet(CHAKRA, at, vel, t, 120_000);
    const there = around(CHAKRA, t, new Vector3());
    assert.ok(Math.abs(there.angleTo(at) * 6.791e6 - 120_000) < 50 && Math.abs(there.dot(at.clone().cross(vel).normalize())) < 1);
    assert.ok(around(CHAKRA, t + 10, new Vector3()).sub(there).dot(vel) > 0); // the same way round
    const pole = new Vector3(0, 1, 0).applyQuaternion(turned(CHAKRA, t, new Quaternion()));
    const sun = place(CHAKRA, t, new Vector3()).normalize().negate().angleTo(pole) * 57.3;
    const day = there.angleTo(place(CHAKRA, t, new Vector3()).negate()) * 57.3 < 95;
    assert.ok(!day || (sun > 20 && sun < 62), `the Sun ${sun}° off its axis`);
  }
});

test('off the pad at home, on to the station, out in the other ship to the Moon, back, and home', () => {
  const f = fresh();
  const up = upAt(80.2, 13.7, new Vector3());
  f.stand(EARTH, up.clone().multiplyScalar(EARTH.radius + FOOT), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up));
  const go = fly(f, { to: CHAKRA, berth: 0 });
  console.log(`up to it in ${go.s.toFixed(0)} s, touching at ${go.last.toFixed(2)} m/s`);
  assert.ok(f.down && f.of === CHAKRA && go.last < 0.5 && go.near > FOOT - 0.05, `${go.last} m/s, ${go.near} m from the hull`);
  assert.ok(go.s < 150, `${go.s} s`);
  hands(f, 1, {});
  assert.ok(f.force < 0.01 && f.at.distanceTo(new Vector3(PADS[0], DECK + FOOT, 0).applyQuaternion(turned(CHAKRA, f.t, new Quaternion()))) < 0.01);
  f.stand(CHAKRA, new Vector3(PADS[1], DECK + FOOT, 0), new Quaternion());
  const out = fly(f, { to: body('moon') });
  assert.ok(f.of.id === 'moon' && out.near > FOOT - 0.05, `${out.near} m from the hull`);
  const back = fly(f, { to: CHAKRA, berth: 1 });
  console.log(`from the Moon in ${back.s.toFixed(0)} s`);
  assert.ok(f.down && f.of === CHAKRA && back.near > FOOT - 0.05, `${back.near} m from the hull`);
  fly(f, { to: EARTH, land: { lon: 80.2, lat: 13.7 } });
  assert.ok(f.down && f.of === EARTH);
});

test('from any side it comes round the wheel, not through it', () => {
  for (const from of [[0, -400, 0], [20, -60, 5], [90, 0, 0], [-300, 10, 200], [0, 900, 0], [1500, -900, -1200]]) {
    const f = fresh();
    f.stand(CHAKRA, new Vector3(PADS[0], DECK + FOOT, 0), new Quaternion());
    f.put({ t: DAY, of: 'chakra', at: new Vector3(...from).applyQuaternion(turned(CHAKRA, DAY, new Quaternion())), vel: new Vector3(), turn: new Quaternion() });
    const { near, last } = fly(f, { to: CHAKRA, berth: 1 });
    assert.ok(near > FOOT - 0.05 && last < 0.5, `from ${from}: ${near} m from the hull, ${last} m/s`);
  }
});

test('by hand: off the deck, still beside it, a slow touch is a push and a fast one the end', () => {
  const f = fresh();
  f.stand(CHAKRA, new Vector3(PADS[0], DECK + FOOT, 0), new Quaternion());
  hands(f, 3, { rise: 1 });
  assert.ok(!f.down && f.vel.length() > 2);
  hands(f, 9, { hold: true });
  assert.ok(f.vel.length() < 0.05, `${f.vel.length()} m/s when it should be still`);
  const beside = (v: number) => {
    const q = turned(CHAKRA, f.t, new Quaternion());
    f.put({ t: f.t, of: 'chakra', at: new Vector3(90, 0, 0).applyQuaternion(q), vel: new Vector3(-v, 0, 0).applyQuaternion(q), turn: q.clone() });
    hands(f, 12, {});
    return f.at.clone().applyQuaternion(q.invert()).x;
  };
  assert.ok(beside(3) > 70 && !f.lost);
  beside(30);
  assert.equal(f.lost, 'hit');
  assert.ok(f.safe);
});
