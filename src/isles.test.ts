// The islands, their bridges and tunnels, the cities' skyways, the bridges over rivers, and the country's own tunnels and
// viaducts: placed soundly, and a car gets
// over every one of them both ways, on the very colliders the tiles bring and between the walls and piers drawn round them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createAutodrive } from './autodrive.ts';
import { createIsleView } from './isleview.ts';
import { RAPIER, addFixed, addTerrain, addWalls, createCar, createWorld, steerLock } from './physics.ts';
import { addSkyway } from './skywayview.ts';
import { CHUNK, colliderHeights } from './world/chunk.ts';
import { crownOf, shedAt } from './world/earthworks.ts';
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
        addTerrain(physics, colliderHeights(d.cut ?? d.heights), 0, 0, body);
        for (const { boxes } of [d.wall, d.rail]) addWalls(physics, boxes, body);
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

const country = world.mapData(-3000, -3000, 3000, 3000, 32).roads;
const works = country.flatMap((r) => world.works.of(r) ?? []);

test('tunnels go through hills and viaducts over valleys, and the roads and stops about them keep their ground', () => {
  assert.ok(works.some((w) => w.bores.length) && works.some((w) => w.opens.length));
  const without = makeWorld(1);
  without.works.learn(country.map((r) => [r.id, null]));
  const kept = (x: number, z: number, what: string) => assert.ok(Math.abs(world.heightAt(x, z) - without.heightAt(x, z)) < 0.05, `the ground of ${what} at ${x}, ${z} has moved`);
  for (const w of works) {
    w.x.forEach((x, k) => {
      const [z, h, s] = [w.z[k], w.h[k], w.s[k]];
      const bore = w.bores.find(([from, to]) => s > from + 1 && s < to - 1);
      const open = w.opens.find(([from, to]) => s > from + 8 && s < to - 8);
      if (bore) assert.ok(world.heightAt(x, z) > h + crownOf(w.half) + 1 && Math.abs(world.heightAt(x, z, h + 2) - h) < 0.1, `${w.name}: no hill over ${x}, ${z}`);
      else if (open) assert.ok(world.heightAt(x, z) < h - 0.2, `${w.name}: no valley under ${x}, ${z}`);
      else if (![...w.opens, ...w.bores].some(([from, to]) => s >= from && s <= to)) assert.ok(Math.abs(world.heightAt(x, z) - h) < 0.5, `${w.name}: off the ground at ${x}, ${z}`);
      assert.ok(Math.abs(world.standAt(x, z, h) - h) < 0.1, `${w.name}: a car stands off its road at ${x}, ${z}`);
    });
    const [x0, z0, x1, z1] = w.box;
    for (const r of country) {
      if (r.id !== w.id && !r.deck && !world.works.of(r)) r.x.forEach((x, k) => x > x0 && x < x1 && r.z[k] > z0 && r.z[k] < z1 && kept(x, r.z[k], 'another road'));
    }
    for (const v of world.villages.near(x0, z0, x1, z1, 0)) for (const h of v.houses) kept(h.x, h.z, 'a village');
    for (const l of world.landmarks.near(x0, z0, x1, z1)) kept(l.x, l.z, l.kind);
    for (const p of world.area(Math.floor(w.x[20] / CHUNK), Math.floor(w.z[20] / CHUNK)).pois) kept(p.x, p.z, p.kind);
  }
  // Told to a world on another thread, they are the same there without being worked out.
  const other = makeWorld(1);
  other.works.learn(JSON.parse(JSON.stringify(world.works.told(country))));
  assert.deepEqual(other.works.on(country), works);
});

for (const back of [false, true]) test(`a car drives through a mountain tunnel and over a viaduct${back ? ', and back' : ''}`, async () => {
  const [long] = works.filter((w) => w.bores.length).sort((a, b) => b.bores[0][1] - b.bores[0][0] - (a.bores[0][1] - a.bores[0][0]));
  const [high] = works.filter((w) => w.opens.length);
  for (const w of [long, high]) await drive(w, 80, back, w.name);
});

const pass = world.mapData(2000, 2000, 4000, 4000, 32).roads.find((r) => r.pass && world.works.of(r)?.sheds.length)!;
for (const back of [false, true]) test(`a car drives over a pass, through the gallery on each face of it${back ? ', and back' : ''}`, async () => {
  const w = world.works.of(pass)!;
  const part = (v: number[]) => v.slice(w.first - 5, w.first + w.x.length + 5);
  await drive({ x: part(pass.x), z: part(pass.z), h: part(pass.h) }, 30, back, 'a pass with galleries');
});

test('a gallery keeps the rain off its road, and off nothing else', () => {
  const w = world.works.of(pass)!;
  const dry = w.x.filter((x, k) => world.works.sheltered(x, w.z[k]));
  const under = w.s.filter((s) => shedAt(w, s));
  assert.ok(w.sheds.length === 2 && under.length > 8 && dry.length - under.length >= 0 && dry.length - under.length <= 2, `${dry.length} points dry, ${under.length} under a roof`); // the roof's end is a point too
  w.x.forEach((x, k) => assert.ok(!world.works.sheltered(x + w.nx[k] * 12, w.z[k] + w.nz[k] * 12) || shedAt(w, w.s[k]) === undefined, `dry beside the road at ${x}, ${w.z[k]}`));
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
