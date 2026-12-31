import assert from 'node:assert/strict';
import { test } from 'node:test';
import { follow, girth } from './wormhole.ts';

test('a wormhole: straight in comes straight out, wide of it goes by, and the picture through it is whole', () => {
  // Down the middle: out of the other side, still straight ahead.
  const mid = follow(6, 1e-6);
  assert.equal(mid.side, -1);
  assert.ok(Math.abs(mid.way) < 1e-4);
  // Its edge from 6 mouths off is where a ray just misses the throat: sine = 1 / the circle there.
  const edge = Math.asin(1 / girth(6)[0]);
  assert.equal(follow(6, edge * 0.97).side, -1);
  assert.equal(follow(6, edge * 1.03).side, 1);
  // Everything beyond is seen in it: the way out turns through half a circle and more before the edge.
  assert.ok(follow(6, edge * 0.985).way > Math.PI);
  // Far from it, space is flat: the ray goes on the way it went (half a turn less its angle, from the line through the eye).
  const wide = follow(6, 1.2);
  assert.equal(wide.side, 1);
  assert.ok(Math.abs(wide.way - (Math.PI - 1.2)) < 0.03, `${wide.way}`);
  // The shader's 56 steps say the same as 3000.
  for (const a of [0.02, 0.1, edge * 0.9, edge * 1.1, 0.4, 0.8]) assert.ok(Math.abs(follow(6, a, 56).way - follow(6, a, 3000).way) < 0.045, `${a}: ${follow(6, a, 56).way} ${follow(6, a, 3000).way}`);
});
