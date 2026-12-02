import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EDGES, MIN_CLUES, SIDES, SIZE, across, daily, down, fine, solveLoop, solved } from './loopgrid.ts';

test('daily puzzles: half or more clued, the answer meets them, one closed line, exactly one answer', () => {
  for (let d = 1; d <= 30; d++) {
    const { clues, solution } = daily(new Date(2026, 11, d));
    assert.equal(clues.length, SIZE * SIZE);
    assert.ok(clues.filter((k) => k >= 0).length >= MIN_CLUES);
    clues.forEach((k, i) => k >= 0 && assert.equal(SIDES[i].reduce((n, e) => n + solution[e], 0), k));
    assert.ok(solved(clues, solution));
    assert.deepEqual(solveLoop(clues), [solution]);
  }
  assert.deepEqual(daily(new Date(2026, 11, 2)), daily(new Date(2026, 11, 2, 22)));
});

test('solved wants one closed line meeting the numbers', () => {
  const blank = Array<number>(SIZE * SIZE).fill(-1);
  const square = Array<number>(EDGES).fill(0);
  for (const e of SIDES[0]) square[e] = 1; // round the top-left square
  assert.ok(solved(blank, square));
  assert.ok(!solved([2, ...blank.slice(1)], square));
  const two = square.slice();
  for (const e of SIDES[SIZE * SIZE - 1]) two[e] = 1; // a second loop
  assert.ok(!solved(blank, two));
  const open = square.slice();
  open[across(0, 0)] = 0;
  assert.ok(!solved(blank, open));
  assert.ok(!solved(blank, Array<number>(EDGES).fill(0)));
  assert.equal(down(0, 1), SIDES[0][1]);
});

test('regions: no holes, no corner-only touches', () => {
  const r = (rows: string[]) => Uint8Array.from(rows.map((row) => row.padEnd(SIZE, '.')).join('').padEnd(SIZE * SIZE, '.'), (ch) => (ch === '#' ? 1 : 0));
  assert.ok(fine(r(['##', '#'])));
  assert.ok(!fine(r(['#', '.#']))); // corner only
  assert.ok(!fine(r(['###', '#.#', '###']))); // a hole
});
