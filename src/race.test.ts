import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addTerrain, createCar, createWorld } from './physics.ts';
import { HALF, LAPS, createRace } from './race.ts';
import { CHUNK, colliderHeights } from './world/chunk.ts';
import { mulberry32 } from './world/hash.ts';
import { RUN_UP, circuit, raceLine } from './world/tracks.ts';
import { makeWorld } from './world/world.ts';

const world = makeWorld(1);

test('a race line: the run-up to the line, then the circuit lap after lap, ending on the line', () => {
  for (const t of world.fields.tracks) {
    const c = circuit(t);
    const { start, line } = raceLine(t, 3);
    let length = Math.hypot(line[0][0] - start.x, line[0][1] - start.z);
    for (let k = 1; k < line.length; k++) length += Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]);
    const want = RUN_UP + 3 * c.length;
    assert.ok(Math.abs(length - want) / want < 0.02, `${t.id}: ${length.toFixed(0)} m, want ${want.toFixed(0)}`);
    const end = line.at(-1)!;
    assert.ok(Math.hypot(end[0] - c.x[0], end[1] - c.z[0]) < 1, `${t.id}: the line ends off the start line`);
  }
});

test('a race on a track: the pack rides the circuit, nobody leaves it, and the line counts only at the end', async () => {
  const random = Math.random;
  Math.random = mulberry32(7); // fights, lanes
  try {
    const physics = await createWorld();
    const t = world.fields.tracks[0];
    const c = circuit(t);
    const { start, line } = raceLine(t, LAPS);
    const [cx, cz] = [Math.floor(start.x / CHUNK), Math.floor(start.z / CHUNK)];
    for (let dx = -4; dx <= 4; dx++) {
      for (let dz = -4; dz <= 4; dz++) {
        addTerrain(physics, colliderHeights(world.chunk(cx + dx, cz + dz).heights), (cx + dx + 0.5) * CHUNK, (cz + dz + 0.5) * CHUNK);
      }
    }
    const player = createCar(physics, start.x, start.h + 0.9, start.z, start.yaw, { half: HALF });
    const race = createRace(physics, world, { x: 0, z: 0 }, player, { line, laps: LAPS, lap: c.length, level: 'racers', pack: 5, start, reset: () => {} });
    assert.equal(race.racers.length, 5);
    const idle = { steer: 0, throttle: 0, brake: 0 };
    const run = (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) {
        race.update(1 / 60, idle);
        player.update(idle, 1 / 60);
        race.step(1 / 60);
        physics.step();
        race.snapshot();
      }
    };
    run(1);
    assert.equal(race.phase, 'grid', 'the countdown holds the pack');
    run(2.5); // the 3 s countdown
    assert.equal(race.phase, 'race');
    assert.equal(race.lapOf(race.player), 1);
    const before = race.racers.slice(1).map((r) => [r.curr[0], r.curr[2]]);
    run(20);
    const gone = race.racers.slice(1).map((r, i) => Math.hypot(r.curr[0] - before[i][0], r.curr[2] - before[i][1]));
    assert.ok(gone.filter((m) => m > 200).length >= 3, `rivals rode ${gone.map((m) => m.toFixed(0)).join(', ')} m`);
    // Past the pits, where the access lane meets the circuit: nobody has left by it.
    for (const r of race.racers.slice(1)) {
      const d = Math.min(...c.x.map((x, k) => Math.hypot(x - r.curr[0], c.z[k] - r.curr[2])));
      assert.ok(d < 25, `${r.name} is ${d.toFixed(0)} m off the circuit`);
    }
    assert.equal(race.player.place, 5, 'the player who waits is last');

    // A rider put alongside the player, to its left: a punch lands.
    const rival = race.racers[1];
    const p = player.body.translation();
    const q = player.body.rotation();
    const yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
    rival.car.body.setTranslation({ x: p.x + Math.cos(yaw) * 1.2, y: p.y, z: p.z - Math.sin(yaw) * 1.2 }, true);
    rival.car.body.setRotation(q, true);
    race.snapshot();
    rival.down = 0;
    race.player.cool = 0;
    const health = rival.health;
    race.attack('punch');
    assert.ok(rival.health < health, 'the punch did not land');

    // Over the line on lap 1 does not finish a rider; at the end of the last lap it does.
    const lapper = race.racers[2];
    lapper.car.body.setTranslation({ x: c.x[2], y: t.level + 0.9, z: c.z[2] }, true);
    race.snapshot();
    run(0.3);
    assert.equal(lapper.finished, null, 'crossing the line on lap 1 finished the race');
    lapper.seg = line.length - 2;
    lapper.car.body.setTranslation({ x: race.finish.x, y: t.level + 0.9, z: race.finish.z }, true);
    race.snapshot();
    run(0.3);
    assert.notEqual(lapper.finished, null, 'the end of the last lap did not finish the race');
  } finally {
    Math.random = random;
  }
});
