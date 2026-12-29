// The islands, their bridges and tunnels, the cities' skyways, and the bridges over rivers: placed soundly, and a car gets
// over every one of them both ways, on the very colliders the tiles bring and between the walls and piers drawn round them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createAutodrive } from './autodrive.ts';
import { createIsleView } from './isleview.ts';
import { RAPIER, addFixed, addTerrain, createCar, createWorld, steerLock } from './physics.ts';
import { addSkyway } from './skywayview.ts';
import { CHUNK, colliderHeights } from './world/chunk.ts';
import { inland } from './world/isles.ts';
import { isleStart, skywayStart } from './world/places.ts';
import { directions } from './world/route.ts';
import { skyway } from './world/skyway.ts';
import { makeWorld } from './world/world.ts';

// The drawn parts want a canvas for their textures: one that takes any call and draws nothing.
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => pen }) } });

const world = makeWorld(1);
const { isles } = world.fields;
type Line = { x: number[]; z: number[]; h: number[] };

const built = new Map<string, ReturnType<typeof world.chunk>>(); // tiles, kept from one drive to the next

/** Drive a car along `l` at `kmh` in its right lane (from its end, if `back`). Fails if it stops, falls, or hits anything hard. */
async function drive(l: Line, kmh: number, back: boolean, name: string, solids?: (physics: RAPIER.World, origin: { x: number; z: number }) => unknown) {
  const p = back ? { x: l.x.slice().reverse(), z: l.z.slice().reverse(), h: l.h.slice().reverse() } : l;
  const n = p.x.length;
  const [ox, oz] = [p.x[0], p.z[0]];
  const physics = await createWorld();
  solids?.(physics, { x: ox, z: oz });
  const have = new Set<string>();
  const bring = (x: number, z: number) => {
    for (let cx = Math.floor((x - 60) / CHUNK); cx <= Math.floor((x + 60) / CHUNK); cx++) {
      for (let cz = Math.floor((z - 60) / CHUNK); cz <= Math.floor((z + 60) / CHUNK); cz++) {
        if (have.has(`${cx},${cz}`)) continue;
        have.add(`${cx},${cz}`);
        const d = built.get(`${cx},${cz}`) ?? world.chunk(cx, cz);
        built.set(`${cx},${cz}`, d);
        const body = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation((cx + 0.5) * CHUNK - ox, 0, (cz + 0.5) * CHUNK - oz));
        addTerrain(physics, colliderHeights(d.heights), 0, 0, body);
        for (const { boxes: b } of [d.wall, d.rail]) for (let q = 0; q < b.length; q += 6) addFixed(physics, RAPIER.ColliderDesc.cuboid(0.3, b[q + 5], b[q + 4]).setTranslation(b[q], b[q + 1], b[q + 2]).setRotation({ x: 0, y: Math.sin(b[q + 3] / 2), z: 0, w: Math.cos(b[q + 3] / 2) }), body);
        if (d.decks.index.length) addFixed(physics, RAPIER.ColliderDesc.trimesh(d.decks.vertices, d.decks.index), body);
      }
    }
  };
  const dir = (k: number) => {
    const [a, b] = [Math.min(k, n - 2), Math.min(k, n - 2) + 1];
    const m = Math.hypot(p.x[b] - p.x[a], p.z[b] - p.z[a]) || 1;
    return [(p.x[b] - p.x[a]) / m, (p.z[b] - p.z[a]) / m, m];
  };
  let k = 1;
  const [dx, dz] = dir(k);
  bring(p.x[k], p.z[k]);
  const car = createCar(physics, p.x[k] - dz * 2 - ox, p.h[k] + 0.9, p.z[k] + dx * 2 - oz, Math.atan2(dx, dz));
  for (let t = 0; k < n - 1; t++) {
    const at = car.body.translation();
    const q = car.body.rotation();
    const v = car.speed();
    const where = `${name}${back ? ', back' : ''}, at ${(at.x + ox).toFixed(0)}, ${(at.z + oz).toFixed(0)}`;
    assert.ok(t < 60 * 300, `stopped on ${where}`);
    if (t % 20 === 0) bring(at.x + ox, at.z + oz);
    while (k < n - 1 && Math.hypot(p.x[k + 1] - ox - at.x, p.z[k + 1] - oz - at.z) < Math.hypot(p.x[k] - ox - at.x, p.z[k] - oz - at.z)) k++;
    assert.ok(Math.abs(at.y - 0.77 - p.h[k]) < 1.5, `off the road on ${where}`);
    let a = k;
    for (let on = 0; a < n - 1 && on < 8 + Math.abs(v) * 0.7; a++) on += dir(a)[2];
    const [ex, ez] = dir(a);
    const [tx, tz] = [p.x[a] - ez * 2 - ox - at.x, p.z[a] + ex * 2 - oz - at.z];
    const yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
    const side = (tx * Math.cos(yaw) - tz * Math.sin(yaw)) / (Math.hypot(tx, tz) || 1);
    const dv = kmh / 3.6 - v;
    car.update(t < 40 ? { steer: 0, throttle: 0, brake: 0 } : { steer: Math.max(-1, Math.min(1, Math.atan((5.3 * side) / (Math.hypot(tx, tz) || 1)) / steerLock(v))), throttle: dv > 0 ? Math.min(1, dv / 4) : 0, brake: dv < -1.5 ? 0.5 : 0 }, 1 / 60);
    const was = car.body.linvel();
    physics.step();
    const now = car.body.linvel();
    assert.ok(t < 60 || Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z) * 6.1 < 4, `hit something on ${where}`); // g
  }
  physics.free();
}

test('three islands, each with a bridge and a tunnel, clear of the mainland and of each other', () => {
  assert.equal(isles.list.length, 3);
  for (const i of isles.list) {
    assert.deepEqual(i.links.map((l) => l.kind === 'tunnel'), [false, true], `${i.name}'s links`);
    assert.ok(world.heightAt(i.x, i.z) > 5, `${i.name} is under water`);
    for (const l of i.links) {
      const end = l.x.length - 1;
      assert.ok(Math.abs(inland(i, l.x[end], l.z[end]) - 70) < 1, `${i.name}: its ${l.kind} misses the ring road`);
      assert.ok(Math.abs(world.fields.continent(l.x[0], l.z[0]) - 0.05) < 1e-3, `${i.name}: its ${l.kind} misses the coast road`);
      for (let k = 1; k <= end; k++) assert.ok(Math.abs(l.h[k] - l.h[k - 1]) / (l.s[k] - l.s[k - 1]) < 0.11, `${i.name}: its ${l.kind} is too steep`);
    }
  }
});

test('a tunnel is dry road on the seabed; a bridge is what a car on it stands on', () => {
  for (const i of isles.list) {
    const [bridge, tunnel] = i.links;
    const [b, t] = [bridge.x.length >> 1, tunnel.x.length >> 1];
    assert.ok(tunnel.h[t] < -15 && Math.abs(world.heightAt(tunnel.x[t], tunnel.z[t]) - tunnel.h[t]) < 0.1, `${i.name}: no road on the seabed`);
    assert.ok(isles.on(tunnel.x[t], tunnel.z[t])?.l === tunnel);
    assert.ok(world.heightAt(bridge.x[b], bridge.z[b]) < 0, `${i.name}: its bridge is over land`);
    assert.ok(Math.abs(world.standAt(bridge.x[b], bridge.z[b]) - bridge.h[b]) < 0.5);
    // Off the side of it into the sea: back onto it.
    assert.ok(Math.abs(world.roadBy(bridge.x[b] + 9, bridge.z[b] + 9, -3)!.h - bridge.h[b]) < 1);
  }
});

for (const l of isles.links) for (const back of [false, true]) test(`a car crosses the ${l.kind} at ${l.x[0].toFixed(0)}, ${l.z[0].toFixed(0)}${back ? ', back' : ''}`, () => drive(l, 110, back, l.kind, (physics, origin) => createIsleView(physics, isles.list.find((i) => i.links.includes(l))!, world, origin)));

for (const c of world.fields.cities) {
  const s = skyway(c);
  if (!s) continue;
  test(`${c.name}'s skyway: from street to street, round two towers and through a third, over the traffic`, async () => {
    assert.ok(s.gate && Math.max(...s.h) > 50);
    assert.ok(s.h[0] === 0 && s.h.at(-1) === 0);
    const near = { d: 0, h: 0 };
    const b = world.buildings(c);
    const line = { x: s.x, z: s.z, h: s.h.map((h) => c.level + h) };
    s.x.forEach((x, k) => {
      for (const o of b.blocks(x - 40, s.z[k] - 40, x + 40, s.z[k] + 40)) assert.ok(o.y + o.h < s.h[k] - 1.7 || Math.hypot(o.x - x, o.z - s.z[k]) > Math.hypot(o.w, o.d) / 2 + 5, `a building in the way at ${x}, ${s.z[k]}`);
      const street = world.area(Math.floor(x / CHUNK), Math.floor(s.z[k] / CHUNK)).index.near(x, s.z[k], near).d;
      assert.ok(k < 12 || k > s.x.length - 13 || street > 8 || s.h[k] > 7, `too low over a street at ${x}, ${s.z[k]}`);
    });
    const solids = (physics: RAPIER.World, o: { x: number; z: number }) => {
      const body = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(c.x - o.x, 0, c.z - o.z));
      addSkyway(c, s, () => 0, (d) => addFixed(physics, d, body));
    };
    await drive(line, 50, false, c.name, solids);
    await drive(line, 50, true, c.name, solids);
  });
}

test('autodrive stays on the skyway, turn over turn', () => {
  const c = world.fields.cities.find((o) => skyway(o))!;
  const s = skyway(c)!;
  const auto = createAutodrive(world);
  for (const t of s.towers) {
    for (let k = t.from + 5; k < t.to - 5; k += 9) {
      const [dx, dz] = [(s.x[k + 1] - s.x[k]) / 5, (s.z[k + 1] - s.z[k]) / 5];
      const i = auto.drive(s.x[k] - dz * 2, s.z[k] + dx * 2, Math.atan2(dx, dz), 11, null, 11, 0, c.level + s.h[k] + 0.8)!;
      assert.ok(i.steer < -0.05 && i.steer > -0.8, `steers ${i.steer} at ${k}`); // round to the right, all the way
    }
  }
});

test('river bridges hold a car where a side road meets them, and where the river runs under at a slant', async () => {
  for (const [x, z] of [[-2728, 1790], [3562, 9167]]) {
    const cut: Line[] = [];
    for (const r of world.area(Math.floor(x / CHUNK), Math.floor(z / CHUNK)).roads) {
      const k = r.x.findIndex((rx, j) => Math.hypot(rx - x, r.z[j] - z) < 12);
      if (k < 0) continue;
      const near = (j: number) => Math.hypot(r.x[j] - x, r.z[j] - z) < 110;
      let [a, b] = [k, k];
      while (a > 0 && near(a - 1)) a--;
      while (b < r.x.length - 1 && near(b + 1)) b++;
      if (b - a > 14) cut.push({ x: r.x.slice(a, b + 1), z: r.z.slice(a, b + 1), h: r.h.slice(a, b + 1) });
    }
    assert.ok(cut.length, `no road at ${x}, ${z}`);
    for (const l of cut) for (const back of [false, true]) await drive(l, 70, back, 'a river bridge');
  }
});

test('the GPS leads over the sea and back', () => {
  for (const i of isles.list) {
    const to = isleStart(world, i.id)!;
    const ring = [i.x + i.r * 0.6, i.z] as const;
    for (const path of [directions(world, 0, 0, ...ring), directions(world, ...ring, 0, 0), directions(world, ...ring, to.x, to.z)]) {
      assert.ok(path.length > 20, `${i.name}: no way`);
      const wet = path.filter(([x, z]) => world.fields.continent(x, z) < 0);
      assert.ok(wet.every(([x, z]) => isles.on(x, z)), `${i.name}: through the sea`);
    }
  }
  assert.ok(skywayStart(world)!.h > 0);
});
