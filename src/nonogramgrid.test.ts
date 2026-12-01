import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clues, daily, lineSolve, picture, runs } from './nonogramgrid.ts';
import { LARGE, SMALL } from './nonogrampics.ts';

test('runs and the line solver', () => {
  assert.deepEqual(runs([true, true, false, true, false]), [2, 1]);
  assert.deepEqual(runs([false, false]), []);
  // a 2 × 2 with one filled cell a row and a column: two answers, so lines alone can't finish it
  assert.ok(lineSolve([[1], [1]], [[1], [1]])!.includes(-1));
  assert.equal(lineSolve([[2], [0]], [[2], [0]]), null, 'contradicting clues');
});

test('every picture is square, the right size, and finishes by lines alone (so it has one answer)', () => {
  for (const [list, n] of [[SMALL.map(([, rows]) => rows), 10], [LARGE.map(([, rows]) => rows), 15]] as const) {
    for (const rows of list) {
      const p = picture(rows);
      assert.equal(p.n, n);
      assert.equal(p.cells.length, n * n, rows);
      const { rows: r, cols: c } = clues(p);
      assert.deepEqual(lineSolve(r, c), p.cells.map(Number), rows);
    }
  }
});

test('weekdays are small, weekends large; each list plays through before a picture comes again', () => {
  const smalls: string[] = [], larges: string[] = [];
  for (let d = 0; d < 7 * 30; d++) {
    const date = new Date(2026, 11, 7 + d), p = daily(date), key = p.cells.map(Number).join('');
    assert.equal(p.n, date.getDay() % 6 === 0 ? 15 : 10);
    (p.n === 10 ? smalls : larges).push(key);
  }
  assert.equal(new Set(smalls.slice(0, SMALL.length)).size, SMALL.length);
  assert.equal(new Set(larges.slice(0, LARGE.length)).size, LARGE.length);
  assert.deepEqual(daily(new Date(2026, 11, 2)), daily(new Date(2026, 11, 2, 23, 30)));
});
