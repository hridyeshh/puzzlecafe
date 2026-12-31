// node --test: the solar system's places, turns and air against known values.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { BODIES, airTop, around, body, density, layerAt, lonLat, place, pressure, reach, sinceJ2000, turned, upAt } from './bodies.ts';

const AU = 149_597_870_700;
const t = sinceJ2000(new Date('2027-01-01T00:00:00Z'));
/** Right ascension and declination, degrees, as seen from the Earth's middle. */
function seen(id: string, at = t) {
  const v = place(body(id), at, new Vector3()).sub(place(body('earth'), at, new Vector3()));
  return { ra: ((Math.atan2(-v.z, v.x) * 180) / Math.PI + 360) % 360, dec: (Math.asin(v.y / v.length()) * 180) / Math.PI, au: v.length() / AU };
}

test('the Sun is where the seasons say', () => {
  const june = seen('sun', sinceJ2000(new Date('2027-06-21T14:10:00Z')));
  assert.ok(Math.abs(june.dec - 23.43) < 0.05 && Math.abs(june.ra - 90) < 0.6, JSON.stringify(june));
  const march = seen('sun', sinceJ2000(new Date('2027-03-20T20:25:00Z')));
  assert.ok(Math.abs(march.dec) < 0.2, JSON.stringify(march));
});

test('it is noon at Greenwich when the Sun is over it', () => {
  // 12:00 on 15 April, when the clock and the Sun agree.
  const at = sinceJ2000(new Date('2027-04-15T12:00:00Z'));
  const sun = place(body('earth'), at, new Vector3()).negate().normalize().applyQuaternion(turned(body('earth'), at, new Quaternion()).invert());
  const [lon, lat] = lonLat(sun);
  assert.ok(Math.abs(lon) < 0.7 && lat > 9 && lat < 10.2, `${lon.toFixed(2)}, ${lat.toFixed(2)}`);
  assert.deepEqual(lonLat(upAt(80.2, 13.7, new Vector3())).map((v) => Math.round(v * 10) / 10), [80.2, 13.7]);
});

test('the Moon is full and new when it should be', () => {
  // New moon and a total eclipse of the Sun: 2 August 2027, 10:07.
  const at = sinceJ2000(new Date('2027-08-02T10:07:00Z'));
  const [s, m] = [seen('sun', at), seen('moon', at)];
  assert.ok(Math.hypot(s.ra - m.ra, s.dec - m.dec) < 0.9, `${JSON.stringify(s)} ${JSON.stringify(m)}`);
  assert.ok(m.au * AU > 3.56e8 && m.au * AU < 4.07e8);
  // It keeps its face to us.
  const us = around(body('moon'), t, new Vector3()).negate().normalize().applyQuaternion(turned(body('moon'), t, new Quaternion()).invert());
  assert.ok(Math.hypot(...lonLat(us)) < 9);
});

test('moons are at their distances, turn one face in, and belong to their planets', () => {
  for (const b of BODIES.values()) {
    const o = BODIES.get(b.of);
    if (!o) continue;
    const d = around(b, t, new Vector3()).length();
    if (b.orbit) assert.ok(d > b.orbit[0] * (1 - b.orbit[1]) * 0.999 && d < b.orbit[0] * (1 + b.orbit[1]) * 1.001, b.id);
    assert.ok(reach(b, t) < d && d > o.radius + b.radius, b.id);
    const q = turned(b, t, new Quaternion());
    assert.ok(Math.abs(q.length() - 1) < 1e-9, b.id);
    if (!b.spin) assert.ok(new Vector3(1, 0, 0).applyQuaternion(q).angleTo(around(b, t, new Vector3()).negate()) < (b.id === 'moon' ? 0.02 : 0.2), b.id);
  }
});

test('air thins as it should', () => {
  const e = body('earth');
  assert.ok(Math.abs(pressure(e, 0) - 101_325) < 700, String(pressure(e, 0)));
  assert.ok(pressure(e, 5500) > 47_000 && pressure(e, 5500) < 56_000);
  assert.equal(layerAt(e, 30_000), 'Stratosphere');
  assert.equal(layerAt(e, 700_000), '');
  for (const b of BODIES.values()) {
    if (!b.air) continue;
    let last = Infinity;
    for (let h = b.air.rho[0][0] * 1000; h <= airTop(b); h += airTop(b) / 60) {
      const d = density(b, h);
      assert.ok(d <= last && Number.isFinite(d), `${b.id} at ${h}`);
      last = d;
    }
  }
  assert.ok(Math.abs(pressure(body('venus'), 0) / 1e5 - 92) < 4 && Math.abs(pressure(body('mars'), 0) - 800) < 80 && Math.abs(pressure(body('titan'), 0) / 1e5 - 1.5) < 0.1);
});
