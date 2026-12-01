import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daily, edgesOf, joined, solveBridges } from './bridgesgrid.ts';

test('daily puzzles: numbers met, nothing crosses, all joined, exactly one answer', () => {
  for (let d = 1; d <= 30; d++) {
    const { islands, edges, solution, size } = daily(new Date(2026, 11, d));
    assert.ok(islands.length >= 16);
    assert.ok(islands.every((s) => s.n >= 1 && s.n <= 8 && s.x < size && s.y < size));
    islands.forEach((s, i) => assert.equal(edges.reduce((sum, e, k) => sum + (e.a === i || e.b === i ? solution[k] : 0), 0), s.n));
    edges.forEach((e, k) => solution[k] && e.cross.forEach((m) => assert.equal(solution[m], 0, 'bridges cross')));
    assert.ok(joined(islands.length, edges, (k) => solution[k] > 0));
    assert.deepEqual(solveBridges(islands, edges), [solution]);
  }
  assert.deepEqual(daily(new Date(2026, 11, 2)), daily(new Date(2026, 11, 2, 22)));
});

test('edges see along rows and columns only, the nearest island, and know their crossings', () => {
  // a plus: left-right across the middle, top-bottom down it, and a corner island seeing only along its row
  const edges = edgesOf(5, [{ x: 0, y: 2 }, { x: 4, y: 2 }, { x: 2, y: 0 }, { x: 2, y: 4 }, { x: 4, y: 0 }]);
  const pair = (a: number, b: number) => edges.findIndex((e) => e.a === a && e.b === b);
  assert.equal(edges.length, 4);
  assert.deepEqual(edges[pair(0, 1)].cross, [pair(2, 3)]);
  assert.ok(pair(2, 4) >= 0 && pair(4, 1) >= 0);
});
