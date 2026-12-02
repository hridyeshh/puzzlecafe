import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CROSSWORDS } from './crosswords.ts';
import { SIZE, daily, entries } from './crosswordgrid.ts';

test('every library grid: 5×5, every answer clued, no clue left over, no answer twice', () => {
  for (const p of CROSSWORDS) {
    const name = p.rows.join(' ');
    assert.equal(p.rows.length, SIZE, name);
    assert.ok(p.rows.every((r) => r.length === SIZE && /^[a-z#]+$/.test(r)), name);
    const { list } = entries(p), answers = list.map((e) => e.answer);
    assert.ok(list.every((e) => e.answer.length >= 3 && e.clue), `${name}: an unclued or short answer`);
    assert.deepEqual([...answers].sort(), Object.keys(p.clues).sort(), `${name}: clues and answers differ`);
    assert.equal(new Set(answers).size, answers.length, `${name}: an answer twice`);
  }
});

test('numbering in reading order, across before down', () => {
  const { list, numbers } = entries({ rows: ['##sub', 'those', 'roles', 'apart', 'per##'], clues: {} });
  assert.deepEqual(numbers.slice(0, 7), [0, 0, 1, 2, 3, 4, 5]);
  assert.deepEqual(list.map((e) => `${e.n}${e.across ? 'a' : 'd'} ${e.answer}`),
    ['1a sub', '4a those', '6a roles', '7a apart', '8a per', '1d solar', '2d user', '3d best', '4d trap', '5d hope']);
});

test('one puzzle a day, the same all day, the library in turn', () => {
  assert.equal(daily(new Date(2026, 11, 2)), daily(new Date(2026, 11, 2, 23, 59)));
  const days = Array.from({ length: CROSSWORDS.length }, (_, d) => daily(new Date(2026, 0, 1 + d)));
  assert.equal(new Set(days).size, CROSSWORDS.length);
});
