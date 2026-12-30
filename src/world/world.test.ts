import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHUNK, N } from './chunk.ts';
import { APPROACH, CROWN, DHABA, LAMP, MANDIR, POLE } from './blocks.ts';
import { DAM, THEMES, inRiver, riverAt, sunk, themeOf, urban, waters, within } from './cities.ts';
import { type Cornfield, inField } from './corn.ts';
import { BUND, TEA, cropOf } from './farmland.ts';
import { COAST_C } from './fields.ts';
import { GRID } from './nodes.ts';
import { biomeAt, cityStart } from './places.ts';
import { type Near, ROAD_HALF, RoadIndex } from './roads.ts';
import { progress, route } from './route.ts';
import { brineIn } from './salt.ts';
import { FRAGMENTS, fragmentAt } from './story.ts';
import { makeWorld } from './world.ts';

const world = makeWorld(1);
const start = world.spawn();
const cx = Math.floor(start.x / CHUNK);
const cz = Math.floor(start.z / CHUNK);
const around = (r: number) => {
  const out: [number, number][] = [];
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) out.push([cx + dx, cz + dz]);
  return out;
};

test('the same seed builds the same world; another seed does not', () => {
  const again = makeWorld(1);
  for (const [x, z] of [[start.x, start.z], [start.x + 300, start.z - 170], [-5000, 7000]]) {
    assert.equal(world.heightAt(x, z), again.heightAt(x, z));
  }
  assert.notEqual(world.heightAt(start.x + 300, start.z - 170), makeWorld(2).heightAt(start.x + 300, start.z - 170));
});

test('neighbouring chunks share their edge heights exactly', () => {
  for (const [ax, az] of around(1)) {
    const left = world.chunk(ax, az).heights;
    const right = world.chunk(ax + 1, az).heights;
    for (let j = 0; j < N; j++) assert.equal(left[(N - 2) * N + j], right[N + j], `seam at chunk ${ax},${az}`);
  }
});

test('the car spawns on the coast road, and no road runs into the sea', () => {
  assert.ok(world.area(cx, cz).roads.some((r) => r.coast), 'no coast road at the spawn');
  for (const [ax, az] of around(2)) {
    for (const r of world.area(ax, az).roads) {
      if (r.span || r.tube) continue; // the islands' bridges and tunnels
      for (let k = 0; k < r.x.length; k++) {
        assert.ok(world.fields.continent(r.x[k], r.z[k]) > COAST_C - 1e-3, `road in the sea at ${r.x[k]}, ${r.z[k]}`);
      }
    }
  }
});

test('every country road ends at a crossroads, on the coast road or on a ring, as high as the land there', () => {
  const f = world.fields;
  let n = 0;
  for (const [x, z] of [[-9000, 24000], [7600, -2500], [16000, 9000], [33000, -5000]]) { // where shore nodes with no shore ahead lie
    for (const r of world.mapData(x - 3000, z - 3000, x + 3000, z + 3000, 24).roads) {
      if (r.coast || r.city || r.track || r.deck || r.tube) continue;
      n++;
      for (const k of [0, r.x.length - 1]) {
        const [a, b] = [r.x[k], r.z[k]];
        const node = [0, 1, 2].some((p) => [0, 1, 2].some((q) => Math.hypot(...f.nodes.nodeAt(Math.floor(a / GRID) + p - 1, Math.floor(b / GRID) + q - 1).map((v, i) => v - [a, b][i])) < 1));
        assert.ok(node || f.open(a, b) < COAST_C + 0.002, `a road ends nowhere at ${a.toFixed(0)}, ${b.toFixed(0)}`);
        assert.ok(Math.abs(r.h[k] - f.smooth(a, b)) < 12, `a road ends ${(r.h[k] - f.smooth(a, b)).toFixed(0)} m off the land at ${a.toFixed(0)}, ${b.toFixed(0)}`);
      }
    }
  }
  assert.ok(n > 200, `${n} roads`);
});

test('no coast road loops so small that the road folds into a blob', () => {
  for (const [ax, az] of around(3)) {
    for (const r of world.area(ax, az).roads) {
      const n = r.x.length;
      if (!r.coast || Math.hypot(r.x[0] - r.x[n - 1], r.z[0] - r.z[n - 1]) > 1e-6) continue; // closed loops only
      const span = Math.max(Math.max(...r.x) - Math.min(...r.x), Math.max(...r.z) - Math.min(...r.z));
      assert.ok(span >= 150, `a ${span.toFixed(0)} m coast loop at ${r.x[0]}, ${r.z[0]}`);
    }
  }
});

test('roads sit on the terrain: the height at the centreline is the road height', () => {
  for (const [ax, az] of around(1)) {
    for (const r of world.chunk(ax, az).roads) {
      for (let k = 0; k < r.x.length; k += 3) {
        const off = world.heightAt(r.x[k], r.z[k]) - r.h[k];
        assert.ok(Math.abs(off) < 1e-3, `road ${off.toFixed(3)} m off the terrain at ${r.x[k]}, ${r.z[k]}`);
      }
    }
  }
});

test('POIs stand on land, clear of junctions, with every kind somewhere near the spawn', () => {
  const kinds = new Set<string>();
  for (const [ax, az] of around(6)) {
    const { pois, junctions } = world.area(ax, az);
    for (const p of pois) {
      kinds.add(p.kind);
      if (p.kind !== 'hoarding') assert.ok(world.fields.continent(p.x, p.z) > 0, `${p.kind} in the sea at ${p.x}, ${p.z}`);
      for (const j of junctions) assert.ok(Math.hypot(j.x - p.x, j.z - p.z) > 40, `${p.kind} on a junction at ${p.x}, ${p.z}`);
    }
  }
  for (const kind of ['bookstore', 'cafe', 'hoarding', 'station', 'chai', 'shrine']) assert.ok(kinds.has(kind), `no ${kind} near the spawn`);
});

test('villages stand on land near the spawn, the same every time, clear of roads, with nothing growing through them', () => {
  const box = [start.x - 3000, start.z - 3000, start.x + 3000, start.z + 3000] as const;
  const houses = world.villages.houses(...box);
  assert.ok(houses.length > 20, `only ${houses.length} houses within 3 km of the spawn`);
  assert.deepEqual(makeWorld(1).villages.houses(...box), houses);
  const near = { d: 0, h: 0 };
  for (const h of houses) {
    assert.ok(world.fields.continent(h.x, h.z) > 0.04, `a house in the sea at ${h.x}, ${h.z}`);
    const d = world.area(Math.floor(h.x / CHUNK), Math.floor(h.z / CHUNK)).index.near(h.x, h.z, near).d;
    assert.ok(d > 18 + Math.hypot(h.w, h.d) / 2, `a house ${d.toFixed(1)} m from a road at ${h.x}, ${h.z}`);
  }
  const h = houses[0];
  const [cx, cz] = [Math.floor(h.x / CHUNK), Math.floor(h.z / CHUNK)];
  const p = world.chunk(cx, cz).plants;
  for (let i = 0; i < p.length; i += 6) {
    const d = Math.hypot(p[i] + (cx + 0.5) * CHUNK - h.x, p[i + 2] + (cz + 0.5) * CHUNK - h.z);
    assert.ok(d > Math.hypot(h.w, h.d) / 2, `a plant inside the house at ${h.x}, ${h.z}`);
  }
});

test('mountain passes climb in hairpins at road grades, with the land rising under them and no other road near', () => {
  const passes: [number, number, number][] = [];
  const [ci, cj] = [Math.floor(start.x / GRID), Math.floor(start.z / GRID)];
  for (let i = ci - 6; i <= ci + 6; i++) for (let j = cj - 6; j <= cj + 6; j++) for (const dir of [0, 1]) if (world.fields.passes.at(i, j, dir)) passes.push([i, j, dir]);
  assert.ok(passes.length > 0, 'no pass within 6 km of the spawn');
  const p = world.fields.passes.at(...passes[0])!;
  const [mx, mz] = [p.ox + (p.ax * p.len) / 2, p.oz + (p.az * p.len) / 2];
  const { roads } = world.area(Math.floor(mx / CHUNK), Math.floor(mz / CHUNK));
  const road = roads.find((r) => r.pass && r.x.some((x, k) => Math.hypot(x - mx, r.z[k] - mz) < 40))!;
  let turned = 0;
  for (let k = 1; k + 1 < road.x.length; k++) {
    const a = Math.atan2(road.z[k] - road.z[k - 1], road.x[k] - road.x[k - 1]);
    const b = Math.atan2(road.z[k + 1] - road.z[k], road.x[k + 1] - road.x[k]);
    turned += Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
    // Over the pass itself (its ends meet the nodes as any road does), the grade holds near 8.5% and the land is there.
    const u = (road.x[k] - p.ox) * p.ax + (road.z[k] - p.oz) * p.az;
    if (u < 0 || u > p.len) continue;
    const grade = Math.abs(road.h[k + 1] - road.h[k]) / Math.hypot(road.x[k + 1] - road.x[k], road.z[k + 1] - road.z[k]);
    assert.ok(grade < 0.11, `${(grade * 100).toFixed(1)}% at ${road.x[k]}, ${road.z[k]}`);
    const land = world.fields.smooth(road.x[k], road.z[k]);
    assert.ok(Math.abs(land - road.h[k]) < 6, `road ${(road.h[k] - land).toFixed(1)} m off the land at ${road.x[k]}, ${road.z[k]}`);
    for (const r of roads) if (r !== road) assert.ok(r.x.every((x, m) => Math.hypot(x - road.x[k], r.z[m] - road.z[k]) > 40), 'another road crosses the pass');
  }
  // Each face turns through n half turns (n - 1 hairpins and a quarter turn at each end).
  assert.ok(turned > 0.9 * 2 * p.n * Math.PI, `only ${((turned * 180) / Math.PI).toFixed(0)}° of bends`);
  for (const [cx, cz] of [[Math.floor(mx / CHUNK), Math.floor(mz / CHUNK)]]) {
    for (const r of world.chunk(cx, cz).roads) {
      for (let k = 0; k < r.x.length; k += 3) assert.ok(Math.abs(world.heightAt(r.x[k], r.z[k]) - r.h[k]) < 1e-3, 'road off the terrain on the pass');
    }
  }
});

test('Prakashi: one place every time, level, with its river; country roads end on its ring; streets and buildings clear of the river and each other', () => {
  const c = world.fields.cities[0];
  assert.ok(c, 'no city within 30 km');
  assert.deepEqual(makeWorld(1).fields.cities[0], c);
  assert.equal(c.kind, 'prakashi');
  assert.ok(Math.hypot(c.x - 12309, c.z - 17014) < 1, 'Prakashi has moved');
  // Level ground, and the river deep in the middle of its course.
  const P = (a: number, rho: number) => [c.ox + Math.cos(c.beta + a) * rho, c.oz + Math.sin(c.beta + a) * rho] as const;
  assert.ok(Math.abs(world.fields.smooth(...P(0, c.arc + c.half + 40)) - c.level) < 1e-6, 'the riverfront is not level');
  assert.ok(world.heightAt(...P(0, c.arc)) < c.water - 3, 'no river');
  assert.ok(inRiver(c, ...P(0.1, c.arc)) && !inRiver(c, ...P(c.span + 0.02, c.arc)), 'the river runs past its barrages');

  const { roads } = world.mapData(c.x - c.ring - 600, c.z - c.ring - 600, c.x + c.ring + 600, c.z + c.ring + 600, 16);
  const streets = roads.filter((r) => r.city && !r.span); // the skyway has its own tests (isles.test.ts)
  let ends = 0;
  for (const r of roads) {
    for (let k = 0; k < r.x.length; k++) {
      const d = Math.hypot(r.x[k] - c.x, r.z[k] - c.z);
      if (r.span) continue;
      if (!r.city) assert.ok(d > c.ring - 1, `a country road inside the ring at ${r.x[k]}, ${r.z[k]}`);
      else if (r.deck) assert.ok(r.h[k] >= c.level - 1e-6 && (!inRiver(c, r.x[k], r.z[k]) || r.h[k] > c.water + 10), `the expressway low over the river at ${r.x[k]}, ${r.z[k]}`);
      else {
        assert.ok(d < c.ring + 1 && !inRiver(c, r.x[k], r.z[k]), `a street out of the city or in the river at ${r.x[k]}, ${r.z[k]}`);
        assert.ok(Math.abs(r.h[k] - c.level) < 1e-6, `a street off the level at ${r.x[k]}, ${r.z[k]}`);
      }
    }
    if (!r.city && [0, r.x.length - 1].some((k) => Math.abs(Math.hypot(r.x[k] - c.x, r.z[k] - c.z) - c.ring) < 2)) ends++;
  }
  assert.ok(streets.length > 100 && ends > 0, `${streets.length} streets, ${ends} country roads on the ring`);
  const deck = streets.find((r) => r.deck)!;
  assert.ok(deck && deck.x.some((x, k) => inRiver(c, x, deck.z[k])), 'no expressway over the river');
  for (const k of [0, deck.x.length - 1]) assert.ok(Math.abs(deck.h[k] - c.level) < 1e-6, 'the expressway does not come down to the streets');
  // Its ramps pass over the barrages: there its slab (1.4 m deep, 4.6 m to the side) clears their crest.
  const river = { across: 0, past: 0 };
  for (let k = 0; k < deck.x.length; k++) {
    if (Math.abs(riverAt(c, deck.x[k], deck.z[k], river).past - DAM.past) > DAM.thick / 2 + 4.6) continue;
    assert.ok(deck.h[k] - 1.4 > c.level + DAM.crest + 0.3, `the expressway runs into a barrage at ${deck.x[k]}, ${deck.z[k]}`);
  }

  // Buildings: plenty, on the city's side of the river, clear of the streets; nothing grows in the middle.
  const blocks = world.buildings(c).blocks(c.x - c.ring, c.z - c.ring, c.x + c.ring, c.z + c.ring).filter((b) => !b.out);
  assert.ok(blocks.length > 2000, `only ${blocks.length} buildings`);
  const index = new RoadIndex(streets);
  const near = { d: 0, h: 0 };
  const at = { across: 0, past: 0 };
  for (const b of blocks) {
    const clear = index.near(b.x, b.z, near).d - ROAD_HALF - Math.hypot(b.w, b.d) / 2;
    assert.ok(clear > 2.4, `a building ${clear.toFixed(1)} m into a street at ${b.x}, ${b.z}`);
    assert.ok(riverAt(c, b.x, b.z, at).across > c.half, `a building on the ghats or in the river at ${b.x}, ${b.z}`);
  }
  const palaces = world.buildings(c).palaces();
  assert.ok(palaces.length > 10, `only ${palaces.length} palaces on the ghats`);
  for (const p of palaces) assert.ok(riverAt(c, p.x, p.z, at).across > c.half && at.across < c.half + 15 && at.past < 0, `a palace off the riverfront at ${p.x}, ${p.z}`);
  const [cx, cz] = [Math.floor(c.x / CHUNK), Math.floor(c.z / CHUNK)];
  assert.equal(world.chunk(cx, cz).plants.length, 0, 'plants in the city');
  assert.ok(world.blocks(cx, cz).length > 0, 'no buildings in the middle chunk');
});

test('Prakashi thins out over its outskirts to open land, with trees in it; towers carry their spires, mandirs stand in the streets', () => {
  const c = world.fields.cities[0];
  const box = [c.x - c.ring, c.z - c.ring, c.x + c.ring, c.z + c.ring] as const;
  const blocks = world.buildings(c).blocks(...box).filter((b) => !b.out);
  const feet = blocks.filter((b) => b.y === 0);
  const density = (lo: number, hi: number) => feet.filter((b) => Math.hypot(b.x - c.x, b.z - c.z) >= lo && Math.hypot(b.x - c.x, b.z - c.z) < hi).length / (hi * hi - lo * lo);
  assert.ok(density(0, c.ring / 2) > 8 * density(0.85 * c.ring, c.ring), 'the city ends in a wall of buildings, not in outskirts');

  const props = world.buildings(c).props(...box);
  const crowns = props.filter((p) => p.kind === CROWN);
  assert.ok(crowns.length > 10, `only ${crowns.length} towers`);
  for (const p of crowns) assert.ok(blocks.some((b) => b.x === p.x && b.z === p.z && Math.abs(b.y + b.h - p.y) < 1e-6), `a spire off its tower at ${p.x}, ${p.z}`);
  assert.ok(props.filter((p) => p.kind === MANDIR).length > 50, 'few mandirs');

  // Open land inside the ring grows trees and scrub, never through a building.
  let grown = 0;
  for (let cx = Math.floor(box[0] / CHUNK); cx <= Math.floor(box[2] / CHUNK) && grown < 3; cx++) {
    for (let cz = Math.floor(box[1] / CHUNK); cz <= Math.floor(box[3] / CHUNK) && grown < 3; cz++) {
      const [mx, mz] = [(cx + 0.5) * CHUNK, (cz + 0.5) * CHUNK];
      const u = urban(c, mx, mz);
      if (Math.hypot(mx - c.x, mz - c.z) > c.ring - 200 || u < 0.1 || u > 0.4) continue;
      const p = world.chunk(cx, cz).plants;
      if (p.length === 0) continue;
      grown++;
      const near = world.buildings(c).blocks(cx * CHUNK - 20, cz * CHUNK - 20, (cx + 1) * CHUNK + 20, (cz + 1) * CHUNK + 20);
      for (let i = 0; i < p.length; i += 6) {
        const [x, z] = [p[i] + mx, p[i + 2] + mz];
        assert.ok(near.every((b) => Math.hypot(x - b.x, z - b.z) > Math.hypot(b.w, b.d) / 2), `a plant inside a building at ${x}, ${z}`);
      }
    }
  }
  assert.ok(grown > 0, 'nothing grows in the outskirts');
});

test('every themed city: placed on its kind of land, apart from the others, level, with streets that join the country roads, buildings clear of them, and its landmarks', () => {
  const cities = world.fields.cities;
  assert.deepEqual(cities.map((c) => c.kind), THEMES.map((t) => t.id), 'a city is missing on seed 1');
  for (const c of cities) {
    const t = themeOf(c);
    for (const o of cities) if (o !== c) assert.ok(Math.hypot(o.x - c.x, o.z - c.z) > o.ring + c.ring + 3000, `${c.name} is up against ${o.name}`);
    if (t.land === 'desert' || t.land === 'mountains') assert.equal(biomeAt(world.fields, c.x, c.z), t.land, `${c.name} is not in the ${t.land}`);
    assert.ok(Math.abs(world.heightAt(c.x + 0.6 * c.ring * Math.cos(c.beta), c.z + 0.6 * c.ring * Math.sin(c.beta)) - c.level) < 0.5, `${c.name} is not level`);
    const { roads } = world.mapData(c.x - c.ring - 600, c.z - c.ring - 600, c.x + c.ring + 600, c.z + c.ring + 600, 16);
    const streets = roads.filter((r) => r.city && !r.span);
    const ends = roads.filter((r) => !r.city && [0, r.x.length - 1].some((k) => Math.abs(Math.hypot(r.x[k] - c.x, r.z[k] - c.z) - c.ring) < 2)).length;
    assert.ok(streets.length > 100 && ends > 0, `${c.name}: ${streets.length} streets, ${ends} country roads on the ring`);
    assert.equal(!!streets.find((r) => r.deck), t.river && t.deck, `${c.name}: expressway`);
    for (const r of streets) {
      assert.ok(r.x.length >= 2 && r.x.every(Number.isFinite) && r.z.every(Number.isFinite), `${c.name}: a broken street`);
      for (let k = 0; k < r.x.length; k++) {
        assert.ok(Math.hypot(r.x[k] - c.x, r.z[k] - c.z) < c.ring + 1 || r.deck, `${c.name}: a street out of the city`);
        if (!r.deck) assert.ok(!inRiver(c, r.x[k], r.z[k]), `${c.name}: a street in the river`);
      }
    }
    const b = world.buildings(c);
    const box = [c.x - c.ring, c.z - c.ring, c.x + c.ring, c.z + c.ring] as const;
    const blocks = b.blocks(...box).filter((k) => !k.out);
    assert.ok(blocks.length > 1500, `${c.name}: only ${blocks.length} buildings`);
    const index = new RoadIndex(streets);
    const near = { d: 0, h: 0 };
    for (const k of blocks) if (k.y === 0) assert.ok(index.near(k.x, k.z, near).d - ROAD_HALF - Math.hypot(k.w, k.d) / 2 > 2.4, `${c.name}: a building in a street at ${k.x}, ${k.z}`);
    for (const l of b.landmarks()) {
      assert.ok(index.near(l.x, l.z, near).d - ROAD_HALF > l.r, `${c.name}: its ${l.kind} stands in a street`);
      for (const k of blocks) assert.ok(Math.hypot(k.x - l.x, k.z - l.z) > l.free, `${c.name}: a building in the square round its ${l.kind}`);
      assert.ok(l.free > l.r + 6, `${c.name}: its ${l.kind} has no square round it`);
    }
    if (t.shrines > 0.005) assert.ok(b.props(...box).some((p) => p.kind === t.shrine), `${c.name}: no shrines`);
    assert.ok(cityStart(world, c.kind), `${c.name}: nowhere to start`);
  }
  assert.deepEqual(world.buildings(cities[1]).landmarks().map((l) => l.kind), ['dome']);
});

test('the GPS finds a way by road from the spawn to every city, each hop an existing road, and following it uses it up', () => {
  const f = world.fields;
  let reached = 0;
  for (const c of f.cities) {
    const path = route(f, start.x, start.z, c.x, c.z);
    assert.deepEqual(path[path.length - 1], [c.x, c.z]);
    if (path.length === 1) continue; // across the sea: no road leads there (travel by the map)
    reached++;
    for (let k = 0; k + 2 < path.length; k++) assert.ok(Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]) < 2.2 * GRID, `${c.name}: a hop with no road`);
    const flown = Math.hypot(c.x - start.x, c.z - start.z);
    const { left } = progress(path, start.x, start.z);
    assert.ok(left >= flown && left < 4 * flown, `${c.name}: ${Math.round(left)} m by road for ${Math.round(flown)} m`);
    let rest = path;
    for (const [x, z] of path) rest = progress(rest, x, z).path;
    assert.equal(rest.length, 1, 'the route is not used up at its end');
  }
  assert.ok(reached >= 5, `roads lead to only ${reached} cities`);
});

test('each city tells its story by place: the arrival first, then the middle, and the rest only once', () => {
  for (const c of world.fields.cities) {
    const heard = new Set<string>();
    assert.equal(fragmentAt(c, [], c.x + c.ring + 50, c.z, heard), null, 'a story outside the city');
    const first = fragmentAt(c, [], c.x, c.z, heard)!;
    assert.equal(first.id, `${c.kind}/arrive`);
    heard.add(first.id);
    const next = fragmentAt(c, [], c.x, c.z, heard)!;
    assert.equal(next.id, `${c.kind}/middle`);
    heard.add(next.id);
    assert.equal(fragmentAt(c, [], c.x, c.z, heard), null, 'the same place speaks twice');
    assert.ok(FRAGMENTS.filter((o) => o.city === c.kind).length >= 4, `${c.name} has little to say`);
  }
});

test("the cities' waters lie clear of streets and buildings and are wet; streets have lamps off the asphalt; the roads in have poles, houses and a dhaba, and no café", () => {
  let [houses, dhabas] = [0, 0];
  for (const c of world.fields.cities) {
    const t = themeOf(c);
    const reach = c.ring + APPROACH;
    const box = [c.x - reach, c.z - reach, c.x + reach, c.z + reach] as const;
    const { roads, pois } = world.mapData(...box, 16);
    const streets = roads.filter((r) => r.city && !r.deck);
    const blocks = world.buildings(c).blocks(...box);
    const props = world.buildings(c).props(...box);
    const pools = waters(c);
    assert.equal(pools.length > 0, t.water !== '', `${c.name}: waters`);
    for (const w of pools) {
      // Its middle, and (a canal's may lie under an avenue's causeway) the lowest ground along it.
      const at = (du: number): [number, number] => [c.ox + w.cos * (w.u + du) - w.sin * w.v, c.oz + w.sin * (w.u + du) + w.cos * w.v];
      assert.ok(Math.hypot(at(0)[0] - c.x, at(0)[1] - c.z) < c.ring - w.hv, `${c.name}: a ${w.kind} out of the city`);
      let low = Infinity;
      let where = at(0);
      for (let du = -Math.max(0, w.hu - 30); du <= Math.max(0, w.hu - 30); du += 20) {
        const h = world.heightAt(...at(du));
        if (h < low) [low, where] = [h, at(du)];
      }
      assert.ok(low < c.level - w.top - 0.4, `${c.name}: its ${w.kind} is dry (${(c.level - low).toFixed(1)} m down)`);
      assert.equal(sunk(c, ...where, low + 0.77), w.kind !== 'ice', `${c.name}: a car on the bed of its ${w.kind}`);
      assert.ok(!sunk(c, ...where, c.level + 0.8), `${c.name}: a car over its ${w.kind} is called sunk`);
      for (const b of blocks) assert.ok(within(c, w, b.x, b.z) < -Math.hypot(b.w, b.d) / 2, `${c.name}: a building in its ${w.kind}`);
      if (w.kind !== 'canal') for (const r of streets) for (let k = 0; k < r.x.length; k++) assert.ok(within(c, w, r.x[k], r.z[k]) < -14, `${c.name}: a street through its ${w.kind}`);
    }
    for (const r of streets) for (const h of r.h) assert.equal(h, c.level, `${c.name}: a street off the level`);
    const index = new RoadIndex(roads, true);
    const near = { d: 0, h: 0 };
    const lamps = props.filter((p) => p.kind === LAMP);
    assert.ok(lamps.length > 200, `${c.name}: ${lamps.length} street lamps`);
    for (const p of lamps) assert.ok(index.near(p.x, p.z, near).d - ROAD_HALF > 0.4, `${c.name}: a lamp on the asphalt at ${p.x}, ${p.z}`);
    if (t.span >= 0) assert.ok(props.some((p) => p.kind === t.span), `${c.name}: nothing strung across its streets`);
    // A walled city's wall stands clear of every street and has an opening for each it crosses.
    const { radius, arcs } = world.buildings(c).wall();
    assert.equal(arcs.length > 8, t.wall > 0, `${c.name}: ${arcs.length} stretches of wall`);
    for (const [t0, t1] of arcs) {
      assert.ok(t1 > t0, `${c.name}: a stretch of wall runs backwards`);
      for (let a = t0; a <= t1; a += 2 / radius) assert.ok(index.near(c.x + Math.cos(a) * radius, c.z + Math.sin(a) * radius, near).d - ROAD_HALF > 2, `${c.name}: its wall across a street`);
    }
    if (t.wall) for (const b of blocks.filter((k) => !k.out)) assert.ok(Math.abs(Math.hypot(b.x - c.x, b.z - c.z) - radius) > Math.hypot(b.w, b.d) / 2 + 2, `${c.name}: a building in its wall`);
    // The roads in.
    for (const b of blocks.filter((k) => k.out)) {
      houses++;
      assert.ok(Math.hypot(b.x - c.x, b.z - c.z) > c.ring + 20, `${c.name}: an approach house inside the ring`);
      assert.ok(index.near(b.x, b.z, near).d - ROAD_HALF > Math.hypot(b.w, b.d) / 2 + 2, `${c.name}: an approach house on a road`);
    }
    assert.ok(props.some((p) => p.kind === POLE), `${c.name}: no power lines on the roads in`);
    for (const p of props.filter((k) => k.kind === POLE)) assert.ok(p.out && p.s > 10 && p.s < 60, `${c.name}: a pole's wires run ${p.s} m`);
    dhabas += props.filter((p) => p.kind === DHABA).length;
    for (const p of pois) assert.ok(Math.hypot(p.x - c.x, p.z - c.z) > c.ring + APPROACH, `${c.name}: a ${p.kind} among its approach houses`);
  }
  assert.ok(houses > 30 && dhabas > 0, `${houses} approach houses, ${dhabas} dhabas`);
});

test('no grid node and no house inside a track\'s ring', () => {
  const f = world.fields;
  assert.ok(f.tracks.length > 0);
  for (const t of f.tracks) {
    for (let i = Math.floor((t.x - t.ring - 200) / GRID) - 1; i <= Math.floor((t.x + t.ring + 200) / GRID) + 1; i++) {
      for (let j = Math.floor((t.z - t.ring - 200) / GRID) - 1; j <= Math.floor((t.z + t.ring + 200) / GRID) + 1; j++) {
        if (!f.nodes.land(i, j)) continue;
        const [x, z] = f.nodes.nodeAt(i, j);
        assert.ok(Math.hypot(x - t.x, z - t.z) > t.ring + 200, `${t.id}: a grid node at ${x.toFixed(0)}, ${z.toFixed(0)}`);
      }
    }
    for (const h of world.villages.houses(t.x - t.ring, t.z - t.ring, t.x + t.ring, t.z + t.ring)) {
      assert.ok(Math.hypot(h.x - t.x, h.z - t.z) > t.ring, `${t.id}: a house at ${h.x.toFixed(0)}, ${h.z.toFixed(0)}`);
    }
    assert.equal(f.trackAt(t.x, t.z), t);
    assert.equal(f.trackAt(t.x + t.ring + 2000, t.z), null);
  }
});

test('cornfields grow out in the farmland, each on a road and far from any city, with no trees in the corn', () => {
  const found = new Set<Cornfield>();
  for (let x = -30000; x <= 30000; x += 3000) for (let z = -30000; z <= 30000; z += 3000) found.add(world.cornfield(x, z, 2200)!);
  found.delete(null!);
  assert.ok(found.size >= 10, `${found.size} fields`);
  for (const c of found) {
    assert.ok(!world.fields.cityAt(c.x, c.z, 1000), 'not by a city');
    assert.ok(world.area(Math.floor(c.x / CHUNK), Math.floor(c.z / CHUNK)).index.dist(c.x, c.z) < 1, 'its middle on a road');
    assert.deepEqual(world.cornfield(c.x + 50, c.z - 50, 300), c, 'the same field again');
    const farms = world.farms(c.x - 1, c.z - 1, c.x + 1, c.z + 1);
    assert.equal(farms.length, 1, 'named on the map once');
    assert.match(farms[0].name, /^[A-Z][a-z]+ Farm$/);
  }
  const named = world.farms(-40000, -40000, 40000, 40000);
  for (const a of named) for (const b of named) if (a !== b && a.name === b.name) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 30000, `two ${a.name}s near`);
  const near = [...found].sort((a, b) => Math.hypot(a.x - start.x, a.z - start.z) - Math.hypot(b.x - start.x, b.z - start.z))[0];
  const [fx, fz] = [Math.floor(near.x / CHUNK), Math.floor(near.z / CHUNK)];
  const p = world.chunk(fx, fz).plants;
  for (let i = 0; i < p.length; i += 6) assert.ok(!inField(near, (fx + 0.5) * CHUNK + p[i], (fz + 0.5) * CHUNK + p[i + 2]), 'a plant in the corn');
});

test('worked land: every crop is grown, each plot the same from any side and at any detail, clear of roads, water, houses and steep ground', () => {
  const { farmland, fields } = world;
  const plots = farmland.plots(start.x - 8000, start.z - 8000, start.x + 8000, start.z + 8000);
  const other = makeWorld(1);
  for (let crop = 1; crop <= TEA; crop++) {
    const sown = plots.filter((p) => p.crop === crop);
    assert.ok(sown.length > 10, `${sown.length} plots of crop ${crop}`);
    for (const p of [sown[0], sown[sown.length >> 1]]) {
      const alpine = fields.alpine(p.x, p.z);
      assert.ok(crop === TEA ? alpine > 0 : alpine <= 0.1, `crop ${crop} at ${p.x}, ${p.z}: ${alpine} up the mountains`);
      const [px, pz] = [Math.floor(p.x / CHUNK), Math.floor(p.z / CHUNK)];
      const d = world.chunk(px, pz);
      assert.deepEqual(other.chunk(px, pz).plot, d.plot, 'another world of the seed, come to from elsewhere');
      const east = world.chunk(px + 1, pz).plot;
      const far = world.grid(px, pz, 32, true).plot; // every 8 m: too coarse for the bunds
      const step = CHUNK / (N - 3);
      for (let i = 1; i < N - 1; i++) {
        for (let j = 1; j < N - 1; j++) {
          const k = i * N + j;
          const where = `crop ${d.plot[k]} at ${px * CHUNK + (i - 1) * step}, ${pz * CHUNK + (j - 1) * step}`;
          if (i === N - 2) assert.equal(d.plot[k], east[N + j], `a seam: ${where}`);
          if (!d.plot[k]) continue;
          assert.ok(d.roadDist[k] >= 12 && d.bank[k] >= 14, `${where}: ${d.roadDist[k]} m from a road, ${d.bank[k]} from water`);
          const slope = Math.hypot(d.heights[k + N] - d.heights[k - N], d.heights[k + 1] - d.heights[k - 1]) / (2 * step);
          assert.ok(slope <= (cropOf(d.plot[k]) === TEA ? 0.75 : 0.22) + 1e-6, `${where}: a slope of ${slope}`);
          if ((i - 1) % 4 || (j - 1) % 4) continue;
          const f = far[((i - 1) / 4 + 1) * 35 + (j - 1) / 4 + 1];
          assert.ok(f === d.plot[k] || f === 0, `${where}: ${f} from afar`); // steeper, or nearer a road, by the coarse grid
        }
      }
      for (let i = 0; i < d.plants.length; i += 6) {
        const [x, z] = [(px + 0.5) * CHUNK + d.plants[i], (pz + 0.5) * CHUNK + d.plants[i + 2]];
        const [code, edge] = farmland.at(x, z);
        const k = (Math.round((x - px * CHUNK) / step) + 1) * N + Math.round((z - pz * CHUNK) / step) + 1;
        assert.ok(cropOf(code) === TEA || edge < BUND + step || !d.plot[k], `a tree in crop ${code} at ${x}, ${z}`);
      }
    }
  }
});

test('a salt flat is level from edge to edge, roads cross it on a bank, brine stays on it, and its birds and works keep off the road', () => {
  const w = makeWorld(1);
  const { pans } = w.fields;
  const p = pans.near(-24000, -24000, 24000, 24000).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
  assert.ok(p, 'no salt flat within 24 km');
  const near: Near = { d: 0, h: 0 };
  const [cx, cz] = [Math.floor(p.x / CHUNK), Math.floor(p.z / CHUNK)];
  const crossed = w.area(cx, cz).index;
  let roads = 0;
  for (let k = 0; k < 400; k++) {
    const [a, r] = [k * 2.4, p.r * 0.7 * Math.sqrt(k / 400)];
    const [x, z] = [p.x + Math.cos(a) * r, p.z + Math.sin(a) * r];
    const { index } = w.area(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    const { d, h } = index.near(x, z, near);
    const yard = w.area(Math.floor(x / CHUNK), Math.floor(z / CHUNK)).pois.some((o) => Math.hypot(o.x - x, o.z - z) < o.pad + 21) || w.landmarks.levels(x, z, x, z).length > 0; // level with the road
    if (d > 40 && !yard) assert.ok(Math.abs(w.heightAt(x, z) - p.level) < 0.02, `${(w.heightAt(x, z) - p.level).toFixed(2)} m off its level at ${x.toFixed(0)}, ${z.toFixed(0)}`);
    else if (d < 4 && ++roads) assert.ok(h > p.level + 0.3 && h < p.level + 0.8, `a road ${(h - p.level).toFixed(2)} m over the salt`);
  }
  assert.ok(crossed && roads > 0, 'no road crosses it');
  // The brine covers the salt and nothing past its edge; the same edge whichever chunk asks.
  const brim = { salt: 0, pan: 0 };
  let [things, flocks] = [0, 0];
  for (let i = cx - 6; i <= cx + 6; i++) {
    for (let j = cz - 6; j <= cz + 6; j++) {
      const mesh = brineIn(pans.near(i * CHUNK, j * CHUNK, (i + 1) * CHUNK, (j + 1) * CHUNK), i * CHUNK, j * CHUNK, CHUNK);
      for (const v of mesh?.index ?? []) {
        const [x, z] = [mesh!.position[v * 3] + (i + 0.5) * CHUNK, mesh!.position[v * 3 + 2] + (j + 0.5) * CHUNK];
        assert.ok(Math.abs(pans.at(x, z, brim).salt - mesh!.flow[v * 4 + 3]) < 0.01 && brim.salt < 60, `brine ${brim.salt.toFixed(0)} m off the salt`);
      }
      flocks += w.things.flocks(i, j).length;
      for (const t of w.things.inChunk(i, j).things) {
        if (!['saltpans', 'saltheap', 'salthut', 'flamingo', 'wader'].includes(t.kind)) continue;
        things++;
        assert.ok(pans.at(t.x, t.z, brim).salt < 0, `${t.kind} off the salt`);
        assert.ok(w.area(i, j).index.near(t.x, t.z, near).d > 13, `${t.kind} on a road`);
      }
    }
  }
  assert.ok(things > 40 && flocks > 0, `${things} pieces and ${flocks} flocks on it`);
});
