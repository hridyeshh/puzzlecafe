import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CELL, type Shelf, STILL, THICK, TALL, WIDE, createFourth, luck, middle, moment, outside, placeAt } from './fourth.ts';

const run = (f: ReturnType<typeof createFourth>, sec: number, h = STILL, each = () => {}) => {
  for (let k = 0; k < sec * 60; k++) {
    f.tick(1 / 60, h);
    each();
  }
};
const HERE: Shelf = { name: 'Here', note: '', day: '2026-12-30', hour: 16.5, x: 1, z: 2 };

test('it comes in from years on, to the hour it left, before the first shelf', () => {
  const f = createFourth(9, 36);
  assert.ok(f.w > 300_000 && f.stretch > 80);
  run(f, 14);
  assert.deepEqual([f.w, f.fold, f.stretch, f.place, f.arriving], [0, 0, 1, 0, false]);
  assert.ok(Math.abs(f.swing) < 0.02 && Math.abs(f.yaw) < 0.02);
  const m = moment(HERE, f.w);
  assert.deepEqual([m.hour, m.season, m.date.toISOString().slice(0, 16)], [16.5, 'winter', '2026-12-30T16:30']);
});

test('the hours run while asked to, the slice turns into them and back, and the shelf stays', () => {
  const f = createFourth(9);
  run(f, 14);
  const wall = { ...f.wall! };
  run(f, 2, { ...STILL, time: 1 });
  assert.ok(f.fold > 0.999 && f.sine > 0.9999, `fold ${f.fold}`);
  run(f, 3);
  assert.ok(f.fold === 0 && f.w > 10 && f.w < 60, `${f.w} h on`);
  assert.deepEqual(f.wall, wall);
  const on = f.w;
  run(f, 5, { ...STILL, time: -1, fast: true });
  run(f, 3);
  assert.ok(f.w < on - 24 * 30, `${f.w - on} h: a season is seconds away`);
  // Months on, the season is another; a tap is about an hour.
  assert.equal(moment(HERE, 24 * 150).season, 'spring');
  const was = f.w;
  run(f, 0.15, { ...STILL, time: 1 });
  run(f, 2);
  assert.ok(f.w - was > 0.1 && f.w - was < 2, `a tap: ${f.w - was} h`);
});

test('nobody goes through a shelf, and past one the next is faced', () => {
  const f = createFourth(20);
  run(f, 14);
  const clear = () => {
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++)
        for (let k = -3; k <= 3; k++)
          for (const face of [0, 1] as const) {
            const d = middle({ i, j, k, face }).map((x, a) => Math.abs(x - f.at[a]));
            const inside = d[face ? 0 : 2] < THICK + 0.2 && d[face ? 2 : 0] < WIDE && d[1] < TALL;
            assert.ok(!inside, `in shelf ${[i, j, k, face]} at ${f.at}`);
          }
  };
  run(f, 3, { ...STILL, ahead: 1 }, clear);
  assert.ok(f.at[2] > -CELL / 2 && f.at[2] < -1.9, `stopped before it, at ${f.at[2]}`);
  const first = f.place;
  run(f, 1.6, { ...STILL, side: 1 }, clear);
  run(f, 4, STILL, clear);
  assert.notEqual(f.place, first);
  // Let be, it hangs before the shelf it faces.
  const m = middle(f.wall!);
  assert.ok(Math.abs(f.at[0] - m[0]) < 0.1 && Math.abs(f.at[1] - m[1]) < 0.1 && f.at[2] - m[2] > 2.5, `at ${f.at} before ${m}`);
  // Held to one side it goes from shelf to shelf, round the ends of those in the way.
  const seen = new Set<number>();
  const x = f.at[0];
  run(f, 9, { ...STILL, side: 1 }, () => (clear(), f.wall && seen.add(f.wall.i)));
  assert.ok(f.at[0] - x > 4 * CELL && seen.size >= 4, `${f.at[0] - x} m on, past ${seen.size}`);
  for (let k = 0; k < 60; k++) run(f, 0.4, { ...STILL, ahead: 1, side: luck(k) * 2 - 1, rise: luck(k, 1) * 2 - 1, yaw: luck(k, 2) * 2 - 1, fast: luck(k, 3) > 0.5 }, clear);
});

test('every place has a shelf near by, and no two side by side are the same', () => {
  for (const n of [4, 8, 23, 64]) {
    const seen = new Set<number>();
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++) {
        seen.add(placeAt({ i, j, k: -1, face: 0 }, n));
        assert.notEqual(placeAt({ i, j, k: -1, face: 0 }, n), placeAt({ i: i + 1, j, k: -1, face: 0 }, n));
        assert.notEqual(placeAt({ i, j, k: -1, face: 0 }, n), placeAt({ i, j: j + 1, k: -1, face: 0 }, n));
      }
    assert.equal(seen.size, n, `${seen.size} of ${n}`);
  }
});

test('a book pushed goes, once the hours stand still', () => {
  const f = createFourth(9);
  run(f, 14);
  run(f, 2, { ...STILL, time: 1 });
  f.tick(1 / 60, { ...STILL, push: true });
  assert.deepEqual([f.pushing, f.push], [true, 0]);
  const at = () => f.w;
  run(f, 2.5);
  const w = at();
  run(f, 4);
  assert.ok(f.push > 0.999 && Math.abs(at() - w) < 1e-6);
  assert.ok(Math.hypot(...middle(f.wall!).map((x, a) => x - f.at[a])) < 1.2);
});

test('noon is bright, midnight is not, and dawn is red', () => {
  const [noon, night, dawn] = [outside(12, 0.5), outside(0, 0.5), outside(6, 0.25)];
  assert.ok(noon.edge[1] > 0.9 && night.edge[1] < 0.1 && dawn.edge[0] > 2 * dawn.edge[2]);
  assert.ok(outside(12, 0.02).land[2] > outside(12, 0.5).land[2] * 2, 'snow in winter');
});
