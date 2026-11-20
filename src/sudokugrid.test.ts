import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS, type Level, dailySeed, generate, peers, solve } from './sudokugrid.ts';

const valid = (g: number[]) => g.every((n, i) => n >= 1 && n <= 9 && peers(i).every((j) => g[j] !== n));

test('every level gives a puzzle with exactly one solution, which the generator returns', () => {
  for (const level of Object.keys(LEVELS) as Level[]) {
    for (const seed of [1, 2, 3]) {
      const { puzzle, solution } = generate(seed, level);
      assert.ok(valid(solution), `${level} ${seed}: the solution breaks a rule`);
      assert.ok(puzzle.every((n, i) => n === 0 || n === solution[i]), 'clues come from the solution');
      const grid = puzzle.slice();
      assert.equal(solve(grid, 2), 1, `${level} ${seed}: not exactly one solution`);
      assert.deepEqual(grid, solution);
      const clues = puzzle.filter(Boolean).length;
      assert.ok(clues <= LEVELS[level] + 6, `${level} ${seed}: ${clues} clues, aiming for ${LEVELS[level]}`);
    }
  }
});

test('the same seed makes the same puzzle; the daily seed changes with the date and the level', () => {
  assert.deepEqual(generate(42, 'hard'), generate(42, 'hard'));
  assert.notDeepEqual(generate(42, 'hard').puzzle, generate(43, 'hard').puzzle);
  const day = new Date(2026, 10, 17);
  assert.equal(dailySeed(day, 'easy'), dailySeed(new Date(2026, 10, 17, 23, 59), 'easy'));
  assert.notEqual(dailySeed(day, 'easy'), dailySeed(new Date(2026, 10, 18), 'easy'));
  assert.notEqual(dailySeed(day, 'easy'), dailySeed(day, 'hard'));
});

test('a grid with a clash has no solution', () => {
  const g = Array.from({ length: 81 }, () => 0);
  g[0] = 5;
  g[1] = 5;
  assert.equal(solve(g, 2), 0);
});
