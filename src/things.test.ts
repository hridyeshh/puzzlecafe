// What people have put along the roads and about the villages: every kind has a sound shape that a car hits where it is
// drawn, stands clear of the roads, is the same every time, and the stones tell the truth.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three/webgpu';

// The drawn parts want a canvas and pictures: ones that take any call and draw nothing.
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : pen), set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => pen }), createElementNS: () => pen }, Image: class { decode = () => Promise.resolve(); } });

const { pieceOf } = await import('./pieces.ts');
const { createThings } = await import('./things.ts');
const { THING, buildTile } = await import('./tile.ts');
const { CHUNK, MANGROVE } = await import('./world/chunk.ts');
const { inRiver, waters, within } = await import('./world/cities.ts');
const { dressed: furnished } = await import('./world/towns.ts');
const { isStop } = await import('./world/pois.ts');
const { route } = await import('./world/route.ts');
const { MARKS } = await import('./world/landmarks.ts');
const { COURSE, FAR, KINDS, SOLID, stop } = await import('./world/things.ts');
const { makeWorld } = await import('./world/world.ts');

const world = makeWorld(1);
const start = world.spawn();
const [ci, cj] = [Math.floor(start.x / CHUNK), Math.floor(start.z / CHUNK)];
/** The chunks within `n` of (i, j). */
const around = (i: number, j: number, n: number) => Array.from({ length: (2 * n + 1) ** 2 }, (_, k): [number, number] => [i - n + (k % (2 * n + 1)), j - n + Math.floor(k / (2 * n + 1))]);

test('every kind of piece has a sound shape, stands on its foot, and is solid only where it is drawn', () => {
  for (const kind of KINDS) {
    const { shape, lamps } = pieceOf(kind);
    const n = shape.getAttribute('position').count;
    for (const name of ['position', 'normal', 'color', 'skin']) {
      const a = shape.getAttribute(name);
      assert.equal(a.count, n, `${kind}: ${name}`);
      assert.ok((a.array as Float32Array).every(Number.isFinite), `${kind}: ${name} is not all numbers`);
    }
    assert.ok(n % 3 === 0 && n / 3 < (FAR[kind] === 2 ? 23_000 : 16_000), `${kind}: ${n / 3} triangles`);
    shape.computeBoundingBox();
    const box = shape.boundingBox!;
    if (kind !== 'wire' && kind !== 'cable') assert.ok(box.min.y < 0.25 && box.max.y > 0.4, `${kind} spans ${box.min.y} to ${box.max.y} m`);
    const roomy = box.clone().expandByScalar(0.35);
    for (const [x, y, z, a, b, c, turn = 0] of SOLID[kind] ?? []) {
      const solid = new THREE.Box3(new THREE.Vector3(-a, -b, -c), new THREE.Vector3(a, b, c)).applyMatrix4(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z));
      assert.ok(roomy.containsBox(solid), `${kind} is solid outside its shape`);
    }
    // A lamp hangs on its piece; a floodlight (which throws no pool) may stand off it.
    for (const [x, y, z, , pool] of lamps) assert.ok(pool === false || roomy.containsPoint(new THREE.Vector3(x, y, z)) || ['screen', 'mast', 'shrine', 'plinth', 'suntower', 'observatory'].includes(kind), `${kind}: a lamp hangs off it`);
  }
});

test('stops stand on land off the roads, their pieces too, and near the start there is every sort', () => {
  const near = { d: 0, h: 0 };
  const seen = new Set<string>();
  for (const [i, j] of around(ci, cj, 14)) {
    const a = world.area(i, j);
    for (const p of a.pois) {
      if (!isStop(p.kind)) continue;
      seen.add(p.kind);
      assert.ok(world.fields.continent(p.x, p.z) > 0, `${p.kind} in the sea at ${p.x}, ${p.z}`);
      const { things, words } = stop(p, 'country', world.heightAt);
      assert.ok(things.length > 0, `nothing at ${p.kind}`);
      for (const t of things) {
        const d = world.area(Math.floor(t.x / CHUNK), Math.floor(t.z / CHUNK)).index.near(t.x, t.z, near).d;
        assert.ok(d > 4.2, `${p.kind}: ${t.kind} ${d.toFixed(1)} m from the middle of a road at ${t.x}, ${t.z}`);
      }
      for (const w of words) assert.ok(w.text && Number.isFinite(w.x + w.y + w.z + w.yaw), `${p.kind}: bad words`);
      for (const q of a.pois) if (q !== p) assert.ok(Math.hypot(q.x - p.x, q.z - p.z) > Math.max(p.pad, q.pad), `${p.kind} on a ${q.kind} at ${p.x}, ${p.z}`);
    }
  }
  for (const kind of ['dhaba', 'chai', 'bus', 'shrine', 'market', 'overlook', 'banyan', 'layby', 'post']) assert.ok(seen.has(kind), `no ${kind} within 3.5 km of the start`);
});

test('the same seed puts the same things in the same places, and each is in one tile only', () => {
  const again = makeWorld(1);
  let [n, words] = [0, 0];
  for (const [i, j] of around(ci + 2, cj + 1, 4)) {
    const here = world.things.inChunk(i, j);
    assert.deepEqual(again.things.inChunk(i, j), here);
    assert.deepEqual(again.things.trees(i, j), world.things.trees(i, j));
    n += here.things.length;
    words += here.words.length;
    for (const t of here.things) assert.ok(Math.floor(t.x / CHUNK) === i && Math.floor(t.z / CHUNK) === j, `${t.kind} is in the wrong tile`);
    // Farther off only the big ones are carried, the same ones.
    const far = world.things.inChunk(i, j, 1).things;
    assert.deepEqual(far, here.things.filter((t) => (FAR[t.kind] ?? 0) >= 1));
    assert.deepEqual(world.things.inChunk(i, j, 2).things, here.things.filter((t) => FAR[t.kind] === 2));
  }
  assert.ok(n > 60 && words > 6, `only ${n} pieces and ${words} words round the start`);
});

test('kilometre stones tell how far the city is: no nearer than it lies, no farther than a way there', () => {
  let told = 0;
  for (const [i, j] of around(ci + 10, cj, 16)) {
    const { things, words } = world.things.inChunk(i, j);
    for (const s of things) {
      if (s.kind !== 'stone') continue;
      const on = words.filter((w) => Math.hypot(w.x - s.x, w.z - s.z) < 0.3);
      for (const name of on) {
        const c = world.fields.cities.find((o) => o.name.toUpperCase() === name.text);
        if (!c) continue;
        const km = Number(on.find((w) => w.yaw === name.yaw && w !== name)!.text);
        const way = [[s.x, s.z], ...route(world.fields, s.x, s.z, c.x, c.z)];
        const m = way.slice(1).reduce((sum, [x, z], k) => sum + Math.hypot(x - way[k][0], z - way[k][1]), 0);
        const straight = Math.hypot(c.x - s.x, c.z - s.z);
        assert.ok(km > straight / 1000 - 0.6 && km < (m / 1000) * 1.1 + 1.5, `a stone says ${name.text} ${km}: ${(straight / 1000).toFixed(1)} km off, ${(m / 1000).toFixed(1)} by road`);
        told++;
      }
    }
  }
  assert.ok(told > 6, `only ${told} faces to read`);
});

test('landmarks: one of every sort round about, on levelled ground clear of roads and villages, told alike to every thread', () => {
  const near = { d: 0, h: 0 };
  const R = 14_000;
  const box = [start.x - R, start.z - R, start.x + R, start.z + R] as const;
  const all = world.landmarks.near(...box);
  assert.deepEqual(new Set(all.map((l) => l.kind)), new Set(MARKS));
  assert.deepEqual(makeWorld(1).landmarks.near(...box), all);
  // Another thread's world, told of those about a box, knows them without looking.
  const other = makeWorld(1);
  const first = all[0];
  assert.deepEqual(other.landmarks.known(first.x, first.z, 50), []);
  other.landmarks.learn(world.landmarks.told(first.x, first.z, first.x, first.z));
  assert.deepEqual(other.landmarks.known(first.x, first.z, 50), [first]);
  for (const l of all) {
    const at = `${l.kind} at ${l.x.toFixed(0)}, ${l.z.toFixed(0)}`;
    assert.ok(l.kind === 'mast' ? !l.name : l.name, at);
    assert.equal(world.fields.water(l.x, l.z) < 0, l.kind === 'palace', `${at}: water`);
    assert.ok(!world.villages.within(l.x, l.z, 200), `${at}: on a village`);
    if (l.levels.length > 0) {
      const h = l.kind === 'stepwell' ? l.h - 10.6 : l.h;
      assert.ok(Math.abs(world.heightAt(l.x, l.z) - h) < 0.4, `${at}: ground at ${world.heightAt(l.x, l.z)}, not ${h}`);
      // The far tiles' coarse ground meets it too.
      for (const res of [32, 16]) {
        const [cx, cz, step] = [Math.floor(l.x / CHUNK), Math.floor(l.z / CHUNK), CHUNK / res];
        const g = world.grid(cx, cz, res, res === 32).heights;
        const k = (Math.round((l.x - cx * CHUNK) / step) + 1) * (res + 3) + Math.round((l.z - cz * CHUNK) / step) + 1;
        assert.ok(Math.abs(g[k] - h) < (l.kind === 'stepwell' ? 12 : 2), `${at}: ${g[k]} on the ${res} grid, not ${h}`);
      }
    }
    for (const t of world.things.partsOf(l).things) {
      const d = world.area(Math.floor(t.x / CHUNK), Math.floor(t.z / CHUNK)).index.near(t.x, t.z, near).d;
      assert.ok(d > 6, `${at}: ${t.kind} ${d.toFixed(1)} m from the middle of a road`);
      assert.ok(Math.abs(t.y - world.heightAt(t.x, t.z)) < 6 || ['rotor', 'stepwell', 'palace'].includes(t.kind), `${at}: ${t.kind} ${(t.y - world.heightAt(t.x, t.z)).toFixed(1)} m over the ground`);
    }
    // A palace is reached dry-shod.
    if (l.kind === 'palace') {
      const [[ex, ez]] = l.at;
      for (let k = 0; k <= 20; k++) assert.ok(world.heightAt(l.x + ((ex - l.x) * k) / 20, l.z + ((ez - l.z) * k) / 20) > l.h - 0.7, `${at}: its causeway is under water`);
    }
  }
});

test('avenue trees stand beside their road, not on one', () => {
  const near = { d: 0, h: 0 };
  let n = 0;
  for (const [i, j] of around(ci + 8, cj - 2, 8)) {
    const t = world.things.trees(i, j);
    for (let k = 0; k < t.length; k += 6) {
      const [x, z] = [t[k] + (i + 0.5) * CHUNK, t[k + 2] + (j + 0.5) * CHUNK];
      assert.ok(world.area(i, j).index.near(x, z, near).d > 6, `a tree on the road at ${x}, ${z}`);
      n++;
    }
  }
  assert.ok(n > 40, `only ${n} avenue trees`);
});

test('tiles hand their pieces to one batch a kind, nearest first, and take them back', () => {
  const scene = new THREE.Scene();
  const view = createThings(scene, { x: start.x, z: start.z });
  const v = world.villages.near(start.x - 3000, start.z - 3000, start.x + 3000, start.z + 3000, 0)[0];
  const [i, j] = [Math.floor(v.x / CHUNK), Math.floor(v.z / CHUNK)];
  let n = 0;
  for (const [a, b] of around(i, j, 1)) {
    const tile = buildTile(world, a, b, 0);
    assert.equal(tile.things.length % THING, 0);
    n += tile.things.length / THING;
    view.set(`${a},${b}`, (a + 0.5) * CHUNK, (b + 0.5) * CHUNK, tile.things);
  }
  view.update(v.x, v.z);
  const drawn = () => scene.children.filter((m) => m.name.startsWith('piece ') && m.visible).reduce((sum, m) => sum + ((m as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).instanceCount, 0);
  assert.ok(n > 20, `only ${n} pieces about a village`);
  assert.equal(drawn(), n);
  for (const [a, b] of around(i, j, 1)) view.remove(`${a},${b}`);
  view.update(v.x, v.z);
  assert.equal(drawn(), 0);
});

test('the later cities have their own things: boats on their water all the way round, the rest clear of streets and houses', () => {
  const near = { d: 0, h: 0 };
  for (const seed of [1, 2]) {
    const w = seed === 1 ? world : makeWorld(seed);
    for (const c of w.fields.cities.filter(furnished)) {
      const { things } = w.things.quarter(c);
      const kinds = new Set(things.map((t) => t.kind));
      for (const l of w.buildings(c).landmarks()) assert.ok(kinds.has(l.kind as never), `${c.name} has no ${l.kind}`);
      assert.ok(w.buildings(c).landmarks().length === 1 && things.length > 30, `${c.name}, seed ${seed}: ${things.length} things`);
      const pools = waters(c).filter((o) => o.kind === 'lake');
      const reach = c.ring + 300;
      const houses = w.buildings(c).blocks(c.x - reach, c.z - reach, c.x + reach, c.z + reach);
      for (const t of things) {
        const at = `${c.name}, seed ${seed}: a ${t.kind} at ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`;
        if (['houseboat', 'ferry', 'freighter', 'swanboat'].includes(t.kind)) {
          for (let a = 0; a < 6.28; a += 0.2) {
            const [p, q] = [Math.cos(a) * Math.max(0, t.lean) * 100, Math.sin(a) * Math.max(0, t.lean) * 100 * COURSE];
            const [x, z] = [t.x + p * Math.sin(t.yaw) + q * Math.cos(t.yaw), t.z + p * Math.cos(t.yaw) - q * Math.sin(t.yaw)];
            assert.ok(w.heightAt(x, z) < t.y - 0.6, `${at} runs aground at ${x.toFixed(0)}, ${z.toFixed(0)}`);
          }
          continue;
        }
        const d = w.area(Math.floor(t.x / CHUNK), Math.floor(t.z / CHUNK)).index.near(t.x, t.z, near).d;
        assert.ok(d > 4.5, `${at}: ${d.toFixed(1)} m from the middle of a road`);
        assert.ok(!houses.some((b) => Math.hypot(b.x - t.x, b.z - t.z) < Math.min(b.w, b.d) / 2 + 1), `${at} is in a house`);
        const afloat = ['jetty', 'cheena', 'vallam', 'dock', 'portcrane', 'containers', 'truck'].includes(t.kind);
        assert.ok(afloat || (!inRiver(c, t.x, t.z) && !pools.some((o) => within(c, o, t.x, t.z) > -1)), `${at} is in the water`);
      }
    }
  }
});

test('ships keep to deep water all the way round, boats lie on dry sand clear of rocks, and mangroves stand in the tide', () => {
  const f = world.fields;
  const seen: Record<string, number> = {};
  // The sea west of the start, a beach by Indrapuri, and a wet country's shore.
  for (const [i, j] of [...around(-9, -11, 9), ...around(117, -20, 5), ...around(-11, 8, 3)]) {
    const { things } = world.things.inChunk(i, j);
    for (const t of things) {
      seen[t.kind] = (seen[t.kind] ?? 0) + 1;
      if (t.kind === 'dhow' || t.kind === 'trawler') {
        for (let a = 0; a < 6.28; a += 0.2) {
          const [p, q] = [Math.cos(a) * t.lean * 100, Math.sin(a) * t.lean * 100 * COURSE];
          const [x, z] = [t.x + p * Math.sin(t.yaw) + q * Math.cos(t.yaw), t.z + p * Math.cos(t.yaw) - q * Math.sin(t.yaw)];
          assert.ok(f.continent(x, z) < -0.012 && !f.wonders.at(x, z), `a ${t.kind} aground at ${x}, ${z}`);
        }
      }
      if (t.kind === 'vallam') assert.ok(t.y > 0.4 && t.y < 3, `a boat drawn up ${t.y} m over the sea at ${t.x}, ${t.z}`);
    }
    const boats = things.filter((t) => t.kind === 'vallam');
    const grown = world.chunk(i, j).plants;
    for (let k = 0; k < grown.length; k += 6) {
      const [x, y, z, kind] = [grown[k] + (i + 0.5) * CHUNK, grown[k + 1], grown[k + 2] + (j + 0.5) * CHUNK, grown[k + 5]];
      if (kind === MANGROVE) assert.ok(y > -2.5 && y < 2 && Math.abs(f.continent(x, z)) < 0.03, `a mangrove ${y} m up at ${x}, ${z}`);
      if (kind === MANGROVE) seen.mangrove = (seen.mangrove ?? 0) + 1;
      assert.ok(!boats.some((b) => Math.hypot(b.x - x, b.z - z) < 2), `something grows in a boat at ${x}, ${z}`);
    }
  }
  for (const kind of ['dhow', 'trawler', 'freighter', 'vallam', 'nets', 'fishrack', 'mangrove']) assert.ok(seen[kind] > 0, `no ${kind}`);
});
