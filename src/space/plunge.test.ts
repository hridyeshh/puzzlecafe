import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEEP } from './deep.ts';
import { IDLE, createFlight } from './flight.ts';
import { TORN, comesTo, createPlunge } from './plunge.ts';

const start = (id: string) => {
  const by = DEEP.find((p) => p.id === id)!.make().first;
  const f = createFlight(() => [by], () => 0);
  const p = createPlunge(f);
  f.put({ t: 0, of: by.id, ...comesTo(by, 0) });
  p.begin();
  return { f, p };
};
const [CLOSER, FARTHER] = [{ ...IDLE, push: 1, boost: true }, { ...IDLE, push: -1 }];

test('down to a great black hole: the last orbit holds, letting go does not, and it ends', () => {
  for (const [id, home] of [['kaal', 61_300], ['sgra', 2.4]] as const) {
    const { f, p } = start(id);
    const from = p.r;
    let time = 0;
    const run = (until: () => boolean, i = IDLE) => {
      for (let k = 0; k < 6000 && !until(); k++) {
        p.tick(1 / 30, i);
        time += 1 / 30;
        assert.ok(f.speed < 299_792_458 && Number.isFinite(f.at.length()) && p.tide < TORN, `${p.stage} at ${p.r}`);
      }
      assert.ok(until(), `${id}: still ${p.stage} at ${p.r}`);
    };
    run(() => p.stage === 'last', CLOSER);
    assert.ok(p.home > home, `${id}: ${p.home} s at home to one there`);
    const days = f.t / 86_400;
    assert.ok(days > 1, `${days} days have gone by at home`);
    // Let be, it stays; and it can still be left.
    for (let k = 0; k < 300; k++) p.tick(1 / 30, IDLE);
    assert.equal(p.stage, 'last');
    run(() => p.stage === 'round' && p.r > from * 0.4, FARTHER);
    run(() => p.stage === 'last', CLOSER);
    run(() => p.stage === 'fall', CLOSER);
    time = 0;
    run(() => p.stage === 'inside', FARTHER); // whatever the engine does
    assert.ok(p.lightRing);
    run(() => p.stage === 'end');
    assert.ok(time > 25 && time < 100, `${id}: it falls for ${time} s of play`);
  }
});

test('a small black hole pulls the ship apart long before its horizon', () => {
  const { f, p } = start('cygx1');
  for (let k = 0; k < 6000 && p.tide < TORN; k++) p.tick(1 / 30, CLOSER);
  assert.ok(p.tide >= TORN && p.stage === 'round');
  assert.ok(f.h > 5e6 && f.h < 2e7, `${f.h / 1000} km from it`);
});
