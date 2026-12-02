import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Log, changedDays, dayKey, readLog, record, solvedOn, streak } from './progress.ts';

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
  const filled: Log = { ...gap, '2026-11-27': { loop: { s: 90, done: true, late: true } } };
  assert.equal(streak(filled, today), 1, 'a day solved late fills the calendar, not the streak');
  const across: Log = { '2026-12-01': { sudoku: done }, '2026-11-30': { sudoku: done } };
  assert.equal(streak(across, new Date(2026, 11, 1)), 2, 'across a month end');
  assert.equal(solvedOn(run, '2026-11-28'), 1);
  assert.equal(solvedOn(notYet, '2026-11-28'), 0);
});

test('changedDays sends what the base lacks or differs on, compared field by field', () => {
  const log: Log = { '2026-11-28': { sudoku: { s: 372, done: true, level: 'medium' }, killer: { s: 40 } } };
  assert.deepEqual(changedDays({}, log), log);
  const reordered: Log = { '2026-11-28': { killer: { s: 40 }, sudoku: { level: 'medium', done: true, s: 372 } } };
  assert.deepEqual(changedDays(reordered, log), {}, 'key order is not a change');
  assert.deepEqual(changedDays({ '2026-11-28': { ...log['2026-11-28'], killer: { s: 39 } } }, log), { '2026-11-28': { killer: { s: 40 } } });
  assert.deepEqual(changedDays({ '2026-11-28': { ...log['2026-11-28'], sudoku: { s: 372, level: 'medium' } } }, log), { '2026-11-28': { sudoku: log['2026-11-28'].sudoku } });
  assert.deepEqual(changedDays({ '2026-11-28': { ...log['2026-11-28'], sudoku: { s: 372, done: true, level: 'hard' } } }, log), { '2026-11-28': { sudoku: log['2026-11-28'].sudoku } });
  assert.deepEqual(changedDays({ ...log, '2026-11-27': { sudoku: { s: 9 } } }, log), {}, 'an entry only in the base is never deleted');
});

test('record never un-solves a day; a later solve replaces an earlier one; a past day first played now stays late', () => {
  const store = new Map<string, string>(), day = dayKey(new Date());
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
  record('sudoku', day, { s: 372, done: true, level: 'medium' });
  record('sudoku', day, { s: 20, level: 'hard' });
  assert.deepEqual(readLog()[day].sudoku, { s: 372, done: true, level: 'medium' });
  record('sudoku', day, { s: 300, done: true, level: 'hard' });
  assert.deepEqual(readLog()[day].sudoku, { s: 300, done: true, level: 'hard' });
  record('loop', day, { s: 10 });
  record('loop', day, { s: 15 });
  assert.deepEqual(readLog()[day].loop, { s: 15 }, 'unsolved: the latest wins');
  record('loop', '2026-11-29', { s: 10 });
  record('loop', '2026-11-29', { s: 15, done: true });
  assert.deepEqual(readLog()['2026-11-29'].loop, { s: 15, done: true, late: true });
  assert.deepEqual(changedDays({ ...readLog(), '2026-11-29': { loop: { s: 15, done: true } } }, readLog()), { '2026-11-29': { loop: { s: 15, done: true, late: true } } });
});
