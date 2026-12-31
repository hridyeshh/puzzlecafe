// The shaders, made as things come into view. The loading screen waits for what the first view shows and no more; after it
// no frame waits for a shader: a thing whose own is not there yet is left out of the picture until it is, a few frames, far
// off as a rule. (three makes each on the spot, the first time it is drawn with; its compileAsync makes them for the canvas,
// not for the pass the drive is drawn in, so all were made twice.) Three things take time, and each is spread out:
// - putting a shader's text together, here on this thread (8 ms on an M4): one at a time, with rests between;
// - compiling it: the browser does, on threads of its own;
// - drawing with it for the first time, where Metal under WebGL finishes the work and the picture stands still for it
//   (0.1 s for one the computer has never seen): one at a time, with rests between.
import type * as THREE from 'three/webgpu';

const REST = 4; // times as long as the last one took: at most a fifth of the time goes to making shaders
const SHOWS = 3; // frames within which what a first draw costs has shown

/** One object in one pass: three's RenderObject. */
export interface Drawn {
  object: THREE.Object3D & { isQuadMesh?: boolean };
  scene: object;
}
/** What is used of three's insides (0.186: look here first after an update). */
export interface Inside {
  _nodes: { get(o: Drawn): { nodeBuilderState?: object }; nodeBuilderCache: Map<unknown, object>; getForRenderCacheKey(o: Drawn): unknown; needsRefresh(o: Drawn): number };
  _pipelines: { get(o: Drawn): { pipeline?: object }; getForRender(o: Drawn, promises: Promise<void>[] | null): object; updateForRender(o: Drawn): void; isReady(o: Drawn): boolean };
  backend: { isWebGPUBackend?: boolean; capabilities: { getUniformBufferLimit(): number } };
}

/** From here on `scene` is drawn without waiting for shaders. */
export function createShaders(renderer: THREE.WebGPURenderer, scene: object) {
  const { _nodes: nodes, _pipelines: lines, backend } = renderer as unknown as Inside;
  // Three writes a small instanced mesh's matrices into its shader as an array with a number of its own, so no two such
  // meshes shared one. As vertex attributes, which it uses for the big ones, they do.
  backend.capabilities.getUniformBufferLimit = () => 0;

  const patient = new Set([scene]); // the scenes that are drawn without what is not ready
  const making = new Set<Promise<void>>();
  const asked: Promise<void>[] = [];
  const drawn = new WeakSet<object>(); // the pipelines something has been drawn with
  let gently = false; // one at a time (not behind the loading screen)
  let quads = false; // full-screen passes may wait too (not while driving: their picture would be black)
  let left = 0; // things left out of this frame so far
  let short = false; // some were left out of the last one
  let build = 0; // ms, performance.now(): no new text before this
  let draw = 0; // and nothing drawn for the first time before this
  let watch = 0; // frames left to see what the last first draw cost
  let worst = 0; // ms, the longest of them
  let usual = 0; // and the last one before them
  let rest = REST;
  let made = false; // a text was made in this frame
  let told = false; // the time since the last frame has some of that in it, or of a first draw

  const late = (o: Drawn) => patient.has(o.scene) || (quads && !!o.object.isQuadMesh);
  const omit = () => (left++, false);

  const refresh = nodes.needsRefresh.bind(nodes);
  nodes.needsRefresh = (o) => {
    if (nodes.get(o).nodeBuilderState || !late(o) || nodes.nodeBuilderCache.has(nodes.getForRenderCacheKey(o))) return refresh(o);
    const from = performance.now();
    if (gently && from < build) return 0; // nothing to refresh
    const type = refresh(o); // makes its text
    const now = performance.now();
    build = now + (now - from) * rest;
    made = true;
    return type;
  };
  lines.updateForRender = (o) => {
    if (!late(o) || lines.get(o).pipeline) return void lines.getForRender(o, null); // one that had a shader and needs another gets it at once: it is in the picture
    if (!nodes.get(o).nodeBuilderState) return;
    lines.getForRender(o, asked);
    for (const p of asked.splice(0)) {
      making.add(p);
      void p.finally(() => making.delete(p));
    }
  };
  const ready = lines.isReady.bind(lines);
  lines.isReady = (o) => {
    if (!ready(o)) return omit();
    const line = lines.get(o).pipeline!;
    if (drawn.has(line)) return true;
    if (gently && !backend.isWebGPUBackend && late(o)) {
      if (watch || performance.now() < draw) return omit();
      watch = SHOWS;
    }
    drawn.add(line);
    return true;
  };

  /**
   * Draw with `view`, unseen, for the shaders: `scenes` and full-screen passes too leave out what is not ready. True once
   * nothing was. Nothing is drawn while there would be no use in it: the picture that is seen lacks something itself, which
   * comes first, or the last first draw is still being watched.
   */
  function attempt(view: () => void, scenes: object[] = []) {
    if (gently && (short || watch || performance.now() < draw)) return false;
    const before = left;
    for (const s of scenes) patient.add(s);
    quads = true;
    view();
    quads = false;
    for (const s of scenes) patient.delete(s);
    const all = left === before;
    left = before;
    return all;
  }
  return {
    attempt,
    /** Behind the loading screen: draw with `view` until nothing is left out, all shaders made at once. */
    async first(view: () => void) {
      gently = false;
      // Water shows in the first drawing, so what it mirrors comes in the second. A shader that fails never comes: not for ever.
      for (let tries = 0; tries < 4 && !attempt(view); tries++) while (making.size) await Promise.all(making);
      gently = true;
    },
    /** Until the next frame, rest no longer than the work took: nothing moves, or something waits for it. */
    hurry() {
      rest = 1;
    },
    /** Shaders took some of this frame's time, or of the time since the last: it does not tell what the picture costs. */
    get busy() {
      return made || told || watch > 0;
    },
    /** Once a frame, `ms` after the last. */
    frame(ms: number) {
      ms = Math.min(ms, 500); // longer: the page was hidden
      told = made || watch > 0;
      made = false;
      if (watch) {
        worst = Math.max(worst, ms);
        if (!--watch) {
          draw = worst > usual * 1.5 ? performance.now() + (worst - usual) * rest : 0;
          worst = 0;
        }
      } else usual = ms;
      rest = REST;
      short = left > 0;
      left = 0;
    },
  };
}
