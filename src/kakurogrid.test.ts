import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daily, runsAt, runsOf, solveKakuro } from './kakurogrid.ts';

test('daily puzzles: runs add up with no digit twice, every square in two runs, mirrored, one piece, one answer', () => {
  for (let d = 1; d <= 30; d++) {
    const date = new Date(2026, 11, d), { size, white, runs, solution } = daily(date);
    assert.equal(size, date.getDay() % 6 === 0 ? 8 : 7);
    for (let k = 0; k < size; k++) assert.ok(!white[k] && !white[k * size], 'top row and left column black');
    white.forEach((w, i) => i >= size && i % size > 0 && assert.equal(w, white[(size - Math.floor(i / size)) * size + size - (i % size)], 'mirrored'));
    for (const run of runs) {
      const digits = run.cells.map((i) => solution[i]);
      assert.equal(new Set(digits).size, digits.length);
      assert.ok(digits.every((v) => v >= 1 && v <= 9));
      assert.equal(digits.reduce((a, b) => a + b), run.sum);
    }
    const at = runsAt(size, runs);
    white.forEach((w, i) => assert.equal(w, at[i][0] >= 0 && at[i][1] >= 0));
    const cells = white.flatMap((w, i) => (w ? [i] : [])), seen = new Set([cells[0]]);
    for (const i of seen) for (const j of [i - 1, i + 1, i - size, i + size]) if (white[j]) seen.add(j);
    assert.equal(seen.size, cells.length, 'one piece');
    assert.deepEqual(solveKakuro(size, white, runs), [solution]);
  }
  assert.deepEqual(daily(new Date(2026, 11, 2)), daily(new Date(2026, 11, 2, 22)));
});

test('the solver: sums with one way to make them settle, open sums give two answers', () => {
  const white = [false, false, false, false, true, true, false, true, true];
  const runs = runsOf(3, white);
  assert.deepEqual(runs.map((r) => r.cells), [[4, 5], [7, 8], [4, 7], [5, 8]]);
  [3, 4, 4, 3].forEach((s, k) => (runs[k].sum = s)); // {1,2}, {1,3}, {1,3}, {1,2}
  assert.deepEqual(solveKakuro(3, white, runs), [[0, 0, 0, 0, 1, 2, 0, 3, 1]]);
  runs.forEach((r) => (r.sum = 10));
  assert.equal(solveKakuro(3, white, runs)?.length, 2);
});
