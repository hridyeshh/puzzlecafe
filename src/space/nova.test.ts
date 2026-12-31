import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AWAY, after, createNova } from './nova.ts';

const DAY = 86_400;
test('it is as bright as a billion Suns for a hundred days, then halves every 77', () => {
  for (const d of [15, 40, 80]) assert.ok(Math.abs(after(d * DAY).light / 1e9 - 1) < 0.1, `day ${d}`);
  const [a, b] = [after(200 * DAY).light, after((200 + 77.2) * DAY).light];
  assert.ok(Math.abs(a / b - 2) < 0.02, `${a / b}`);
  // From where the ship waits its face is about as wide as the Sun is from here: half a degree.
  const wide = ((after(60 * DAY).face * 2) / AWAY) * (180 / Math.PI);
  assert.ok(wide > 0.3 && wide < 1.5, `${wide} degrees`);
});
test('it runs from now to the wreck in under two minutes of play, white once, and ends beside what is left', () => {
  const n = createNova({ radius: 5e11, warm: 3500, light: 1e5, years: 90_000, near: 7e12, end: 5.5e7 });
  const seen: string[] = [];
  let [t, flashes, was] = [0, 0, 0];
  while (n.act !== 'done' && t < 300) {
    n.tick(1 / 60);
    t += 1 / 60;
    if (seen.at(-1) !== n.act) seen.push(n.act);
    if (n.flash > 0.5 && was <= 0.5) flashes++;
    was = n.flash;
    assert.ok(Number.isFinite(n.far + n.light + n.face + n.wide + n.pace) && n.far > 0);
  }
  assert.deepEqual(seen, ['back', 'years', 'still', 'burst', 'in', 'done']);
  assert.equal(flashes, 1);
  assert.ok(t > 60 && t < 125, `${t} s`);
  assert.ok(n.year > 90_299 && n.far === 5.5e7);
});
