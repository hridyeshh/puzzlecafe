import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Log, dayKey, solvedOn, streak } from './progress.ts';

test('dayKey is the local date', () => {
  assert.equal(dayKey(new Date(2026, 10, 28, 23, 59)), '2026-11-28');
  assert.equal(dayKey(new Date(2026, 10, 29, 0, 0)), '2026-11-29');
  assert.equal(dayKey(new Date(2026, 0, 31)), '2026-01-31');
  assert.equal(dayKey(new Date(2026, 1, 1)), '2026-02-01');
  assert.equal(dayKey(new Date(2027, 0, 1)), '2027-01-01');
});

test('streak counts days in a row with a solved daily, from today or, before today has one, from yesterday', () => {
  const today = new Date(2026, 10, 28, 10);
  const done = { s: 300, done: true } as const;
  assert.equal(streak({}, today), 0);
  const run: Log = { '2026-11-28': { sudoku: done }, '2026-11-27': { killer: done }, '2026-11-26': { sudoku: done } };
  assert.equal(streak(run, today), 3);
  const notYet: Log = { '2026-11-28': { sudoku: { s: 40 } }, '2026-11-27': { sudoku: done }, '2026-11-26': { sudoku: done } };
  assert.equal(streak(notYet, today), 2, 'today only started: the run up to yesterday still stands');
  const gap: Log = { '2026-11-28': { sudoku: done }, '2026-11-26': { sudoku: done } };
  assert.equal(streak(gap, today), 1);
  const across: Log = { '2026-12-01': { sudoku: done }, '2026-11-30': { sudoku: done } };
  assert.equal(streak(across, new Date(2026, 11, 1)), 2, 'across a month end');
  assert.equal(solvedOn(run, '2026-11-28'), 1);
  assert.equal(solvedOn(notYet, '2026-11-28'), 0);
});
