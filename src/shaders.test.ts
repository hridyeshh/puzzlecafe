// node --test: which things are drawn while their shaders are being made (shaders.ts), on a stand-in for three's insides.
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import type * as THREE from 'three/webgpu';
import { type Drawn, createShaders } from './shaders.ts';

let now = 0; // ms
mock.method(performance, 'now', () => now);
const [scene, space] = [{}, {}];
const thing = (of: object = scene, isQuadMesh = false) => ({ object: { isQuadMesh }, scene: of }) as unknown as Drawn;

function stand() {
  const [texts, lines] = [new Map<Drawn, { nodeBuilderState?: object }>(), new Map<Drawn, { pipeline?: { made: boolean } }>()];
  const get = <T extends object>(m: Map<Drawn, T>, o: Drawn) => m.get(o) ?? (m.set(o, {} as T), m.get(o)!);
  const under: (() => void)[] = []; // shaders the browser is compiling
  const three = {
    _nodes: { get: (o: Drawn) => get(texts, o), nodeBuilderCache: new Map(), getForRenderCacheKey: (o: Drawn) => o, needsRefresh: (o: Drawn) => ((get(texts, o).nodeBuilderState ??= {}), 2) },
    _pipelines: {
      get: (o: Drawn) => get(lines, o),
      getForRender(o: Drawn, promises: Promise<void>[] | null) {
        const line = (get(lines, o).pipeline ??= { made: !promises });
        if (promises && !line.made) promises.push(new Promise((done) => under.push(() => ((line.made = true), done()))));
        return line;
      },
      updateForRender: ((o) => void o) as (o: Drawn) => void,
      isReady: (o: Drawn) => !!get(lines, o).pipeline?.made,
    },
    backend: { capabilities: { getUniformBufferLimit: () => 65_536 } },
  };
  const shaders = createShaders(three as unknown as THREE.WebGPURenderer, scene);
  /** One frame with `list` in it, `ms` after the last: which of them were drawn. */
  const draw = (list: Drawn[]) => list.map((o) => (three._nodes.needsRefresh(o), three._pipelines.updateForRender(o), three._pipelines.isReady(o)));
  const frame = (list: Drawn[], ms = 16) => ((now += ms), shaders.frame(ms), draw(list));
  const compiled = () => under.splice(0).forEach((done) => done());
  return { shaders, draw, frame, compiled };
}

test('behind the loading screen everything in the first view is made; later things are left out until they are', async () => {
  const { shaders, draw, frame, compiled } = stand();
  const [a, b, c] = [thing(), thing(), thing()];
  let drawn: boolean[] = [];
  let over = false;
  const first = shaders.first(() => (drawn = draw([a, b]))).then(() => (over = true));
  await new Promise(setImmediate);
  assert.deepEqual([...drawn, over], [false, false, false]);
  compiled();
  await first;
  assert.deepEqual(drawn, [true, true]);
  assert.deepEqual(frame([a, b, c]), [true, true, false], 'the new one is still being compiled');
  compiled();
  assert.deepEqual(frame([a, b, c]), [true, true, true]);
  assert.deepEqual(frame([thing({})]), [true], 'a picture made once, elsewhere, is never left blank');
  assert.deepEqual(frame([thing({}, true)]), [true], 'nor is a full-screen pass');
});

test('drawn with for the first time one at a time, with a rest after one that held the picture up', async () => {
  const { shaders, frame, compiled } = stand();
  await shaders.first(() => {});
  const list = [thing(), thing(), thing()];
  frame(list);
  compiled();
  const count = Array.from({ length: 9 }, () => frame(list).filter(Boolean).length);
  assert.deepEqual(count, [1, 1, 1, 2, 2, 2, 3, 3, 3]);
  // Now one that holds the picture up: four times as long nothing else, and two seconds at most (the page was hidden).
  for (const [held, rest] of [[90, (90 - 16) * 4], [60_000, (500 - 16) * 4]]) {
    const [d, e] = [thing(), thing()];
    while (!frame([d, e]).some(Boolean)) compiled();
    frame([d, e], held);
    let t = 0;
    while (!frame([d, e])[1]) t += 16;
    assert.ok(t >= rest && t < rest + 64, `${t} ms after one of ${held}, not ${rest}`);
  }
});

test('a frame that shaders took time of, or that comes right after it, is marked', async () => {
  const { shaders, frame, compiled } = stand();
  await shaders.first(() => {});
  const list = [thing()];
  const busy = () => (frame(list), shaders.busy);
  assert.deepEqual([busy(), busy(), busy()], [true, true, false], 'its text, then the time that took, then only the wait for the browser');
  compiled();
  assert.deepEqual([busy(), busy(), busy(), busy(), busy()], [true, true, true, true, false], 'drawn with for the first time, and watched');
});

test('what is drawn unseen waits for what is seen, and says when nothing of it is missing', async () => {
  const { shaders, draw, frame, compiled } = stand();
  await shaders.first(() => {});
  const [seen, ship, haze] = [thing(), thing(space), thing({}, true)];
  let tries = 0;
  const attempt = () => shaders.attempt(() => (tries++, draw([ship, haze])), [space]);
  frame([seen]);
  shaders.frame(16);
  assert.equal(attempt(), false);
  assert.equal(tries, 0, 'the picture that is seen lacks something');
  compiled();
  let ready = false;
  for (let i = 0; i < 20 && !ready; i++) {
    shaders.frame(16);
    ready = attempt();
    draw([seen]);
    compiled();
  }
  assert.ok(ready && tries > 2);
  assert.deepEqual(draw([ship, haze]), [true, true]);
});
