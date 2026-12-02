import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Deal, FOUND, WASTE, best, canMove, daily, draw, move, solve, won } from './solitairegrid.ts';

/** Plays a solver's moves through the real rules, drawing round to each waste card; true when that wins. */
function replay(s: Deal) {
  for (const m of solve(s) ?? []) {
    for (let k = 0; m.from === WASTE && s.waste[s.waste.length - 1] !== m.card; k++) {
      assert.ok(k < 60, 'card never came round');
      s = draw(s);
    }
    assert.ok(canMove(s, m.from, m.n, m.to), JSON.stringify(m));
    s = move(s, m.from, m.n, m.to);
  }
  return won(s);
}

test('daily deals: the Klondike layout, every card once, and the solver wins them by the rules', () => {
  for (let d = 1; d <= 30; d++) {
    const s = daily(new Date(2026, 11, d));
    s.piles.forEach((p, i) => assert.deepEqual([p.down.length, p.up.length], [i, 1]));
    assert.equal(s.stock.length, 24);
    assert.deepEqual([...s.piles.flatMap((p) => [...p.down, ...p.up]), ...s.stock].sort((a, b) => a - b), [...Array(52).keys()]);
    assert.ok(replay(s));
  }
  assert.deepEqual(daily(new Date(2026, 11, 2)), daily(new Date(2026, 11, 2, 22)));
});

test('rules: alternate colours down, kings to empty piles, aces home, the waste turns over', () => {
  // ♠ 0–12, ♥ 13–25, ♦ 26–38, ♣ 39–51 (rank = c % 13 + 1)
  const s: Deal = { piles: [{ down: [5], up: [20] }, { down: [], up: [6] }, { down: [], up: [] }, { down: [7], up: [51] }, { down: [], up: [] }, { down: [], up: [] }, { down: [], up: [] }], stock: [1, 2], waste: [0], found: [0, 0, 0, 0] };
  assert.ok(canMove(s, 1, 1, 0)); // 7♠ on 8♥
  assert.ok(!canMove(s, 0, 1, 1)); // 8♥ on 7♠
  assert.ok(canMove(s, 3, 1, 2) && !canMove(s, 1, 1, 2)); // K♣ to an empty pile, 7♠ not
  assert.equal(best(s, WASTE, 1), FOUND); // A♠ home
  assert.equal(best(s, 1, 1), 0);
  assert.equal(best(s, 3, 1), 4); // K♣ to the next empty pile, turning the 8♠ over
  assert.deepEqual(move(s, 3, 1, 4).piles[3], { down: [], up: [7] });
  const once = draw(draw(s)), again = draw(draw(once));
  assert.deepEqual([once.stock, once.waste], [[], [0, 2, 1]]);
  assert.deepEqual([again.stock, again.waste], [[1, 2], [0]]); // turned over, the first card drawn comes first again
});
