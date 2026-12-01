import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EVERYDAY, WORDS, daily, hint, ladder, oneApart } from './ladderwords.ts';

test('a month of daily ladders: everyday ends, the shortest way is the par even through rare words', () => {
  const seen = new Set<string>();
  for (let d = 1; d <= 31; d++) {
    const date = new Date(2026, 11, d), { start, end, steps, way } = daily(date);
    assert.equal(steps, date.getDay() === 0 || date.getDay() === 6 ? 5 : 4);
    assert.ok(EVERYDAY.has(start) && EVERYDAY.has(end));
    assert.equal(way[0], start);
    assert.equal(way.at(-1), end);
    assert.equal(way.length - 1, steps);
    for (let i = 1; i < way.length; i++) assert.ok(oneApart(way[i - 1], way[i]) && EVERYDAY.has(way[i]), `${way.join(' ')}`);
    assert.equal(ladder(start, end, WORDS)!.length - 1, steps, 'no shorter way through rare words');
    seen.add(`${start} ${end}`);
  }
  assert.ok(seen.size > 28, 'days differ');
  assert.deepEqual(daily(new Date(2026, 11, 2)), daily(new Date(2026, 11, 2, 23)));
});

test('hints step toward the end, from rare words too', () => {
  assert.equal(oneApart('cold', 'cord'), true);
  assert.equal(oneApart('cold', 'cold'), false);
  assert.equal(oneApart('cold', 'warm'), false);
  let w = 'cold';
  for (let i = 0; i < 4; i++) w = hint(w, 'warm')!;
  assert.equal(w, 'warm');
  assert.ok(WORDS.has('qaid') && !EVERYDAY.has('qaid'));
  assert.equal(hint('qaid', 'said'), 'said');
});
