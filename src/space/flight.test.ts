import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { BODIES, body, density, lonLat, sinceJ2000, turned, upAt } from './bodies.ts';
import { FOOT, type Goal, IDLE, type Input, SKIDS, createFlight, parking, tiny } from './flight.ts';
import { build } from './systems.ts';

const DAY = sinceJ2000(new Date('2026-12-31T06:00:00Z'));
const HOME = { lon: 80.2, lat: 13.7 };
const fresh = () => {
  const f = createFlight(() => BODIES.values(), () => 0);
  f.t = DAY;
  return f;
};
/** Let the autopilot fly; how many seconds of play it took. */
function fly(f: ReturnType<typeof fresh>, goal: Goal, most = 260): number {
  f.aim(goal);
  let s = 0;
  while (f.goal && !f.lost && s < most) {
    f.tick(1 / 60, IDLE);
    s += 1 / 60;
  }
  assert.equal(f.lost, '', `lost on the way to ${goal.to.name}`);
  assert.equal(f.goal, null, `not at ${goal.to.name} after ${most} s: ${f.phase}`);
  return s;
}
const hands = (f: ReturnType<typeof fresh>, s: number, i: Partial<Input>) => {
  for (let k = 0; k < s * 60 && !f.lost; k++) f.tick(1 / 60, { ...IDLE, ...i });
};

test('off the pad, to the Moon, down on it, home, and down on the pad again', () => {
  const f = fresh();
  const up = upAt(HOME.lon, HOME.lat, new Vector3());
  f.stand(body('earth'), up.clone().multiplyScalar(body('earth').radius + FOOT), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up));
  assert.ok(f.down && Math.abs(f.force - 1) < 0.02, `${f.force} g on the ground`);
  fly(f, { to: body('earth') });
  assert.ok(f.peri > 300_000 && f.apo < 450_000, `${f.peri} to ${f.apo}`);
  assert.ok(Math.abs(f.speed - 7680) < 60, `${f.speed} m/s in orbit`);
  const t = f.t;
  const s = fly(f, { to: body('moon') });
  assert.ok(f.t - t > 3 * 3600 && f.t - t < 6 * 3600, `the Moon in ${(f.t - t) / 3600} h`); // 3.5 at 1 g, end to end
  assert.ok(s > 40 && s < 120, `${s} s of play`);
  fly(f, { to: body('moon'), land: { lon: 23.47, lat: 0.67 } });
  hands(f, 0.2, {});
  assert.ok(f.down && Math.abs(f.force - 0.166) < 0.003, `${f.force} g on the Moon`);
  fly(f, { to: body('earth') });
  let hottest = 0;
  f.aim({ to: body('earth'), land: HOME });
  for (let k = 0; f.goal && !f.lost && k < 60 * 260; k++) {
    f.tick(1 / 60, IDLE);
    hottest = Math.max(hottest, f.skin);
  }
  assert.ok(f.down, `${f.lost} ${f.phase}`);
  assert.ok(hottest > 1500 && hottest < 2600, `${hottest} K coming in`); // the Shuttle's nose: 1900
  const [lon, lat] = lonLat(f.down!.at.clone().normalize());
  assert.ok(Math.hypot(lon - HOME.lon, lat - HOME.lat) * 111_000 < 60, `down at ${lon}, ${lat}`);
});

test('every kind of world can be reached, landed on and left', () => {
  for (const id of ['venus', 'mars', 'enceladus', 'titan', 'pluto', 'phobos', 'eros', 'bennu', 'apophis']) {
    const b = body(id);
    const f = fresh();
    f.orbit(body('earth'));
    fly(f, { to: b });
    assert.equal(f.of, b);
    if (tiny(b)) assert.ok(f.at.length() < (b.radius + parking(b)) * 2 && f.speed < 2, `${id}: ${f.at.length()} m off at ${f.speed} m/s`);
    else assert.ok(f.peri > parking(b) * 0.8 - 1500 && f.apo < parking(b) * 1.2 + 1500, `${id}: ${f.peri} to ${f.apo}`);
    fly(f, { to: b, land: { lon: 40, lat: 12 } });
    assert.ok(f.down, id);
    fly(f, { to: b });
  }
  for (const id of ['sun', 'jupiter', 'neptune']) {
    const f = fresh();
    f.orbit(body('earth'));
    fly(f, { to: body(id) });
    assert.equal(f.of.id, id);
  }
});

test('the widest stars and the hottest can be reached from their worlds, and are looked at', () => {
  for (const star of [{ id: 'wide', warm: 3500, light: 49_000, wide: 510, heavy: 14 }, { id: 'hot', warm: 12_100, light: 76_000, wide: 62, heavy: 21 }]) {
    const { bodies } = build({ ...star, name: star.id, note: '', at: new Vector3(1, 0, 0), seed: 6 });
    const f = createFlight(() => bodies, () => 0);
    f.t = 8.2e8;
    f.orbit(bodies.find((b) => b.of === star.id)!);
    fly(f, { to: bodies[0] });
    assert.ok(f.of === bodies[0] && f.skin < 1900, `${star.id}: round ${f.of.id}, ${f.skin} K`);
    assert.ok(new Vector3(0, 0, 1).applyQuaternion(f.turn).dot(f.at) < -0.98 * f.at.length());
  }
});

test('from far outside, a star and the black hole beside it pull as one', () => {
  const { bodies } = build({ id: 'blue', name: 'blue', note: '', at: new Vector3(1, 0, 0), warm: 31_000, light: 400_000, wide: 22, heavy: 40, seed: 6, alone: true });
  const star = bodies[0];
  bodies.push({ ...star, id: 'mate', of: 'blue', gm: star.gm / 2, radius: 60_000, orbit: [3.6e10, 0, 0, 0, 0, 0, 360 / 5.6] });
  const f = createFlight(() => bodies, () => 0);
  f.t = 8.2e8;
  const r = 3.7e12;
  f.put({ t: f.t, of: 'blue', at: new Vector3(r, 0, 0), vel: new Vector3(0, 0, -Math.sqrt((1.5 * star.gm) / r)), turn: new Quaternion() });
  assert.ok(Math.abs(f.apo - f.peri) < r * 0.002, `${f.peri} to ${f.apo}`);
  hands(f, 30, {});
  assert.ok(Math.abs(f.at.length() / r - 1) < 0.002, `${f.at.length() / r}`);
});

test('left alone, an orbit stays as it is, and the clock runs', () => {
  const f = fresh();
  f.orbit(body('earth'));
  const [h, t] = [f.h, f.t];
  for (let k = 0; k < 60_000 && f.t - t < 5500; k++) f.tick(1 / 60, IDLE);
  assert.ok(f.t - t >= 5500 && Math.abs(f.h - h) < 4000, `${f.h - h} m in ${f.t - t} s`);
});

test('by hand: it hovers, flies like an aeroplane, and stands still when asked', () => {
  const f = fresh();
  const up = upAt(HOME.lon, HOME.lat, new Vector3());
  f.stand(body('earth'), up.clone().multiplyScalar(body('earth').radius + FOOT), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up));
  hands(f, 3, { rise: 1 });
  assert.ok(!f.down && f.h > 10 && f.h < 120, `${f.h} m up`);
  hands(f, 4, {});
  const h = f.h;
  hands(f, 5, {});
  assert.ok(Math.abs(f.h - h) < 3 && f.speed < 3, `drifts ${f.h - h} m, ${f.speed} m/s`);
  hands(f, 1, { push: 1, pitch: 0.4 });
  hands(f, 14, { push: 1 });
  assert.ok(f.speed > 90 && !f.lost && f.h > 60, `${f.speed} m/s at ${f.h} m`);
  const before = new Vector3(0, 0, 1).applyQuaternion(f.turn);
  hands(f, 3, { push: 1, yaw: 1 });
  const east = new Vector3(0, 0, 1).applyQuaternion(f.turn).cross(before).dot(f.up);
  assert.ok(east < -0.3, `yaw 1 is to the left: ${east}`);
  hands(f, 12, { hold: true });
  assert.ok(f.speed < 1, `${f.speed} m/s held still`);
});

test('it can be lost: into a giant, into the ground; and there is always somewhere to go back to', () => {
  const f = fresh();
  f.orbit(body('jupiter'));
  f.vel.multiplyScalar(0.2);
  hands(f, 200, { push: -0.01 });
  assert.ok(['heat', 'crush'].includes(f.lost), f.lost);
  assert.ok(f.h < 400_000 && density(f.of, f.h) > 1e-7);
  f.put(f.safe!);
  assert.ok(!f.lost && f.of.id === 'jupiter' && f.h > 1e6);
  const g = fresh();
  g.orbit(body('moon'));
  hands(g, 1.6, { pitch: -1 });
  hands(g, 200, { push: 1, boost: true });
  assert.equal(g.lost, 'crash');
});

test('it stands as the ground lies, all its skids on it', () => {
  const moon = body('moon');
  const mid = upAt(20, 10, new Vector3());
  const along = new Vector3(0, 1, 0).cross(mid).normalize();
  const slope = (_: unknown, p: Vector3) => p.clone().sub(mid).dot(along) * moon.radius * 0.2;
  const f = createFlight(() => BODIES.values(), slope);
  for (const nose of [along, along.clone().cross(mid)]) {
    const { at, turn } = f.footing(moon, mid.clone(), nose);
    const lean = new Vector3(0, 1, 0).applyQuaternion(turn).angleTo(mid);
    assert.ok(Math.abs(Math.tan(lean) - 0.2) < 0.01, `leans ${lean} on a slope of one in five`);
    for (const [x, z] of SKIDS) {
      const foot = new Vector3(x, -FOOT, z).applyQuaternion(turn).add(at);
      const off = foot.length() - moon.radius - slope(0, foot.clone().normalize());
      assert.ok(Math.abs(off) < 0.05, `a skid ${off} m off the ground`);
    }
  }
});

test('the ground turns with its world', () => {
  const f = fresh();
  const b = body('mars');
  const up = upAt(10, 20, new Vector3());
  f.stand(b, up.clone().multiplyScalar(b.radius + FOOT), new Quaternion());
  hands(f, 1, {});
  const own = f.at.clone().applyQuaternion(turned(b, f.t, new Quaternion()).invert()).normalize();
  assert.ok(own.distanceTo(up) < 1e-9);
});
