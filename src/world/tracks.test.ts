import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REACH } from './cities.ts';
import { CHUNK } from './chunk.ts';
import { makeFields } from './fields.ts';
import { MS } from './nodes.ts';
import { makeRoads } from './roads.ts';
import { LAYOUTS, type Track, circuit, createLaps, crossed, indexAt, kerbs, layoutOf, paddock, placeTracks, trackStart } from './tracks.ts';
import { makeWorld } from './world.ts';

/** Radius of the circle through three points (Infinity when they are in a line). */
const radius = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => {
  const [a, b, c] = [Math.hypot(bx - cx, bz - cz), Math.hypot(ax - cx, az - cz), Math.hypot(ax - bx, az - bz)];
  const area2 = Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az));
  return area2 < 1e-9 ? Infinity : (a * b * c) / (2 * area2);
};

test('each layout is a closed lap of 3–5 km a car can take', () => {
  for (const l of LAYOUTS) {
    const t: Track = { id: l.id, name: l.name, x: 0, z: 0, turn: 0, mirror: false, level: 20, ring: 900 };
    const c = circuit(t);
    const n = c.x.length;
    assert.ok(c.length >= 3000 && c.length <= 5000, `${l.id}: ${c.length.toFixed(0)} m a lap`);
    assert.ok(Math.hypot(c.x[0] - c.x[n - 1], c.z[0] - c.z[n - 1]) < 10, `${l.id}: not closed`);
    for (let k = 0; k < n; k++) {
      const [p, q] = [(k - 3 + n) % n, (k + 3) % n];
      const r = radius(c.x[p], c.z[p], c.x[k], c.z[k], c.x[q], c.z[q]);
      assert.ok(r >= 15, `${l.id}: a ${r.toFixed(1)} m turn at ${k}`);
      assert.ok(Math.hypot(c.x[k], c.z[k]) <= t.ring - 120, `${l.id}: point ${k} too far out`);
    }
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const gap = Math.abs(c.along[j] - c.along[i]);
        if (Math.min(gap, c.length - gap) <= 80) continue;
        const d = Math.hypot(c.x[i] - c.x[j], c.z[i] - c.z[j]);
        assert.ok(d >= 40, `${l.id}: points ${i} and ${j} only ${d.toFixed(1)} m apart`);
      }
    }
  }
});

test('the same seed places the same tracks, clear of cities and each other, on level land', () => {
  const f = makeFields(1);
  assert.deepEqual(f.tracks, makeFields(1).tracks);
  assert.ok(f.tracks.length >= 2, `${f.tracks.length} tracks`);
  for (const t of f.tracks) {
    for (const c of f.cities) assert.ok(Math.hypot(c.x - t.x, c.z - t.z) > c.ring + REACH + t.ring, `${t.id} too near ${c.name}`);
    for (const o of f.tracks) if (o !== t) assert.ok(Math.hypot(o.x - t.x, o.z - t.z) > o.ring + t.ring + 1000, `${t.id} too near ${o.id}`);
    const c = circuit(t);
    for (let s = 0; s < 40; s++) {
      const k = Math.floor((s * c.x.length) / 40);
      const h = f.smooth(c.x[k], c.z[k]);
      assert.ok(Math.abs(h - t.level) <= 0.5, `${t.id}: ground ${h.toFixed(1)} m at its point ${k}, level ${t.level.toFixed(1)}`);
    }
  }
});

test('no land, no tracks', () => {
  assert.deepEqual(placeTracks(1, { continent: () => -1, alpine: () => 0, tea: () => 0, arid: () => 0, base: () => 0 }, []), []);
});

const world = makeWorld(1);

test("a track's roads: the circuit closed, a ring the network reaches, one lane between them", () => {
  const roads = makeRoads(world.fields);
  for (const t of world.fields.tracks) {
    const pad = t.ring + 60;
    const { roads: all, junctions } = roads.area(t.x - pad, t.z - pad, t.x + pad, t.z + pad);
    const fromMiddle = (x: number, z: number) => Math.hypot(x - t.x, z - t.z);
    const loops = all.filter((r) => r.loop);
    assert.equal(loops.length, 1, `${t.id}: ${loops.length} circuits`);
    const lap = loops[0];
    const n = lap.x.length;
    assert.ok(lap.track && lap.half === 7, `${t.id}: the circuit is a 14 m track road`);
    assert.ok(Math.hypot(lap.x[n - 1] - lap.x[0], lap.z[n - 1] - lap.z[0]) <= MS, `${t.id}: the circuit is open`);
    const onRing = all.filter((r) => r.track && !r.loop && r.x.every((x, k) => Math.abs(fromMiddle(x, r.z[k]) - t.ring) < 2));
    assert.ok(onRing.length >= 1, `${t.id}: no ring road`);
    const tees = all.filter((r) => !r.track && [0, r.x.length - 1].some((k) => Math.abs(fromMiddle(r.x[k], r.z[k]) - t.ring) < 2));
    assert.ok(tees.length >= 1, `${t.id}: no road from the network ends on the ring`);
    const lanes = all.filter((r) => r.track && !r.loop && !onRing.includes(r));
    assert.equal(lanes.length, 1, `${t.id}: ${lanes.length} access lanes`);
    const lane = lanes[0];
    const ends = [0, lane.x.length - 1].map((k) => [lane.x[k], lane.z[k]]);
    const c = circuit(t);
    const nearest = (x: number, z: number) => c.x.reduce((b, cx, k) => (Math.hypot(cx - x, c.z[k] - z) < Math.hypot(c.x[b] - x, c.z[b] - z) ? k : b), 0);
    const outer = ends.find(([x, z]) => Math.abs(fromMiddle(x, z) - t.ring) < 2);
    const inner = ends.find(([x, z]) => Math.hypot(c.x[nearest(x, z)] - x, c.z[nearest(x, z)] - z) < 8);
    assert.ok(outer && inner, `${t.id}: the lane does not run from the ring to the circuit`);
    const pit = indexAt(t, c, layoutOf(t).pit);
    const gap = Math.abs(c.along[nearest(inner[0], inner[1])] - c.along[pit]);
    assert.ok(Math.min(gap, c.length - gap) <= 150, `${t.id}: the lane meets the circuit ${gap.toFixed(0)} m from the pits`);
    for (const [x, z] of ends) assert.ok(junctions.some((j) => Math.hypot(j.x - x, j.z - z) < 1), `${t.id}: no junction at the lane's end ${x.toFixed(0)}, ${z.toFixed(0)}`);
  }
});

test("the paddock's café and bookstore stand off every road, the access lane too, however it meets the circuit", () => {
  const roads = makeRoads(world.fields);
  for (const t of world.fields.tracks) {
    const { roads: all } = roads.area(t.x - t.ring, t.z - t.ring, t.x + t.ring, t.z + t.ring);
    for (const p of paddock(t)) {
      // The terrace's front corners (11 m ahead, 14 m wide), the middle and the back corners.
      for (const [across, ahead] of [[-7, 11], [7, 11], [0, 0], [-7, -8], [7, -8]]) {
        const x = p.x + Math.cos(p.yaw) * across + Math.sin(p.yaw) * ahead;
        const z = p.z - Math.sin(p.yaw) * across + Math.cos(p.yaw) * ahead;
        for (const r of all) {
          for (let k = 0; k + 1 < r.x.length; k++) {
            const [dx, dz] = [r.x[k + 1] - r.x[k], r.z[k + 1] - r.z[k]];
            const u = Math.max(0, Math.min(1, ((x - r.x[k]) * dx + (z - r.z[k]) * dz) / (dx * dx + dz * dz || 1)));
            const d = Math.hypot(r.x[k] + dx * u - x, r.z[k] + dz * u - z) - r.half;
            assert.ok(d > 2, `${t.id}: the ${p.kind} is ${d.toFixed(1)} m from a road's edge`);
          }
        }
      }
    }
  }
});

test('nothing stands on a track', () => {
  for (const t of world.fields.tracks) {
    for (let cx = Math.floor((t.x - t.ring) / CHUNK); cx <= Math.floor((t.x + t.ring) / CHUNK); cx++) {
      for (let cz = Math.floor((t.z - t.ring) / CHUNK); cz <= Math.floor((t.z + t.ring) / CHUNK); cz++) {
        for (const p of world.area(cx, cz).pois) assert.ok(Math.hypot(p.x - t.x, p.z - t.z) > t.ring, `${t.id}: a ${p.kind} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
      }
    }
  }
});

test('a track is painted as one: its ribbons marked for track lines, and no road signs on it', () => {
  for (const t of world.fields.tracks) {
    const c = circuit(t);
    const chunks = new Set<string>();
    for (let k = 0; k < c.x.length; k += 12) chunks.add(`${Math.floor(c.x[k] / CHUNK)},${Math.floor(c.z[k] / CHUNK)}`);
    let marked = 0;
    for (const key of [...chunks].slice(0, 16)) {
      const [cx, cz] = key.split(',').map(Number);
      const ch = world.chunk(cx, cz);
      marked += ch.ribbon.mark.filter((m) => m >= 2).length;
      const [ox, oz] = [(cx + 0.5) * CHUNK, (cz + 0.5) * CHUNK];
      for (let i = 0; i < ch.signs.length; i += 5) {
        const [x, z] = [ch.signs[i] + ox, ch.signs[i + 2] + oz];
        assert.ok(Math.hypot(x - t.x, z - t.z) > t.ring, `${t.id}: a road sign at ${x.toFixed(0)}, ${z.toFixed(0)}`);
      }
    }
    assert.ok(marked > 0, `${t.id}: no ribbon marked as track`);
  }
});

test('the grid starts on the main straight, 90 m before the line, in the right lane, facing the way the race goes', () => {
  for (const t of world.fields.tracks) {
    const c = circuit(t);
    const s = trackStart(t);
    const n = c.x.length;
    const k = c.x.reduce((b, x, i) => (Math.hypot(x - s.x, c.z[i] - s.z) < Math.hypot(c.x[b] - s.x, c.z[b] - s.z) ? i : b), 0);
    const before = c.length - c.along[k];
    assert.ok(Math.abs(before - 90) <= MS, `${t.id}: ${before.toFixed(0)} m before the line`);
    const off = Math.hypot(c.x[k] - s.x, c.z[k] - s.z);
    assert.ok(off > 1 && off < 3, `${t.id}: ${off.toFixed(1)} m off the centreline`);
    const [dx, dz] = [c.x[(k + 1) % n] - c.x[k], c.z[(k + 1) % n] - c.z[k]];
    assert.ok((Math.sin(s.yaw) * dx + Math.cos(s.yaw) * dz) / Math.hypot(dx, dz) > 0.98, `${t.id}: facing the wrong way`);
    assert.ok((s.x - c.x[k]) * -dz + (s.z - c.z[k]) * dx > 0, `${t.id}: in the left lane`); // right of (dx, dz) is (-dz, dx)
    assert.equal(s.h, t.level);
  }
});

test('kerbs mark the corners, not the straights', () => {
  const t: Track = { id: 'coast', name: 'coast', x: 0, z: 0, turn: 0, mirror: false, level: 20, ring: 900 };
  const c = circuit(t);
  const n = c.x.length;
  const ranges = kerbs(c);
  assert.ok(ranges.length >= 6, `${ranges.length} kerbed corners`);
  const inside = (k: number) => ranges.some((r) => (r.from <= r.to ? k >= r.from && k <= r.to : k >= r.from || k <= r.to));
  assert.ok(!inside(0), 'a kerb on the start line');
  for (let k = 0; k < n; k++) {
    const [p, q] = [(k - 3 + n) % n, (k + 3) % n];
    if (radius(c.x[p], c.z[p], c.x[k], c.z[k], c.x[q], c.z[q]) < 40) assert.ok(inside(k), `the corner at ${k} has no kerb`);
  }
  for (const r of ranges) assert.ok(r.side === 1 || r.side === -1);
});

test('nothing grows on a track: inside its ring, plants keep 60 m from the circuit', () => {
  for (const t of world.fields.tracks) {
    const c = circuit(t);
    const chunks = new Set<string>();
    for (let k = 0; k < c.x.length; k += 24) chunks.add(`${Math.floor(c.x[k] / CHUNK)},${Math.floor(c.z[k] / CHUNK)}`);
    for (const key of [...chunks].slice(0, 8)) {
      const [cx, cz] = key.split(',').map(Number);
      const ch = world.chunk(cx, cz);
      const [ox, oz] = [(cx + 0.5) * CHUNK, (cz + 0.5) * CHUNK];
      for (let i = 0; i < ch.plants.length; i += 6) {
        const [x, z] = [ch.plants[i] + ox, ch.plants[i + 2] + oz];
        if (Math.hypot(x - t.x, z - t.z) > t.ring) continue;
        const d = Math.min(...c.x.map((cx2, k) => Math.hypot(cx2 - x, c.z[k] - z)));
        assert.ok(d > 55, `${t.id}: a plant ${d.toFixed(0)} m from the circuit at ${x.toFixed(0)}, ${z.toFixed(0)}`);
      }
    }
  }
});

/** Points 6 m before and after the start line along the racing direction, `side` m to its right. */
function aroundLine(t: Track, side = 0) {
  const c = circuit(t);
  const n = c.x.length;
  const [dx, dz] = [c.x[1] - c.x[n - 1], c.z[1] - c.z[n - 1]];
  const l = Math.hypot(dx, dz);
  const [tx, tz] = [dx / l, dz / l];
  const at = (s: number): [number, number] => [c.x[0] + tx * s - tz * side, c.z[0] + tz * s + tx * side];
  return { before: at(-6), after: at(6) };
}

test('crossing the line forward counts, backward and beside do not', () => {
  const t = world.fields.tracks[0];
  const { before, after } = aroundLine(t);
  assert.equal(crossed(t, ...before, ...after), 1);
  assert.equal(crossed(t, ...after, ...before), -1);
  const beside = aroundLine(t, 40);
  assert.equal(crossed(t, ...beside.before, ...beside.after), 0);
  assert.equal(crossed(t, ...before, ...before), 0);
});

test('a lap only counts forward and whole', () => {
  const t = world.fields.tracks[0];
  const { before, after } = aroundLine(t);
  const go = (laps: ReturnType<typeof createLaps>, now: number, way = 1) => (way > 0 ? laps.step(t, ...before, ...after, now) : laps.step(t, ...after, ...before, now));
  const a = createLaps();
  assert.equal(go(a, 0).done, null);
  assert.ok(Math.abs(a.step(t, ...after, ...after, 40).lap! - 40) < 1e-9, 'the lap runs');
  assert.equal(go(a, 95).done, 95);
  // Backward over the line in between: that lap is void, and the next forward crossing starts a new one.
  const b = createLaps();
  go(b, 0);
  go(b, 50, -1);
  assert.equal(b.step(t, ...after, ...after, 60).lap, null);
  assert.equal(go(b, 95).done, null);
  assert.equal(go(b, 190).done, 95);
  // A reset that drops the car across the line (over 20 m in one step) never counts.
  const c = createLaps();
  go(c, 0);
  const far = aroundLine(t);
  const jumpFrom: [number, number] = [far.before[0] + (far.before[0] - far.after[0]) * 3, far.before[1] + (far.before[1] - far.after[1]) * 3];
  assert.equal(c.step(t, ...jumpFrom, ...after, 95).done, null);
  // Off the track, nothing runs.
  assert.deepEqual(c.step(null, ...after, ...after, 100), { lap: null, done: null });
});
