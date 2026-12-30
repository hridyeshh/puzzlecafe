// What grows and lies on the ground round the camera, past the grass: ferns and broad leaves under trees, stones on scree
// and in the desert, drifts of flowers in the meadows, reeds by the water. Like the grass (grass.ts) it is worked out on
// a window of world-aligned cells that moves with the camera, from the ground each stands on, so it costs no memory out
// of sight and is the same every time the car comes by; unlike it, each kind is a draw of its own, as plants.ts makes.
import type * as THREE from 'three/webgpu';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { type Ground, newGround } from './grass.ts';
import { plantBatch } from './plants.ts';
import { snowCover, winter } from './weather.ts';
import { DAISY, FERN, LEAFY, POPPY, REED, STONE } from './world/chunk.ts';
import { smoothstep } from './world/fields.ts';
import { mulberry32, rand } from './world/hash.ts';

const CELL = 1; // m between candidates
const SIDE = 80; // cells a side
const AHEAD = 22; // m the window's middle leads the camera by
const GONE = 56; // m from the camera at which all of it has shrunk away
const SALT = 1207;
const KINDS = [FERN, LEAFY, DAISY, POPPY, REED, STONE];
const drift = new SimplexNoise({ random: mulberry32(SALT) }); // where flowers grow, and which

/** What stands at world (x, z) on ground g, and how big; `lying`: how deep snow lies where it does; r(n) is the cell's n-th random number. */
function choose(x: number, z: number, g: Ground, lying: number, r: (n: number) => number): [kind: number, size: number] | null {
  if (g.open <= 0 || g.crop) return null; // a crop is weeded
  const roll = r(3);
  const steep = 1 - Math.sqrt(Math.max(0, 1 - g.nx * g.nx - g.nz * g.nz));
  // Stones: a few anywhere, more on scree, gravel and in the desert.
  const stones = (0.006 + 0.16 * smoothstep(0.08, 0.3, steep) + 0.05 * g.arid + 0.03 * g.soil) * g.open * (1 - smoothstep(0.2, 0.6, g.verge)); // none on a road
  // Reeds stand along the water's edge, in beds.
  if (g.strand > 0.36 && g.verge < 0.05) {
    const bed = drift.noise(x / 40 + 200, z / 40);
    if (g.strand > 0.6) return null;
    if (roll > 1 - 0.75 * smoothstep(0.1, 0.45, bed) * smoothstep(0.36, 0.44, g.strand)) return [REED, 0.8 + r(4) * 0.7];
    if (roll > stones * 2) return null;
  }
  if (roll < stones) return [STONE, 0.07 + 0.3 * r(4) ** 4 + 0.12 * r(5) * steep];
  if (steep > 0.35 || g.soil > 0.4 || r(6) < 1.3 * lying * g.cold) return null; // snow buries what is low
  const under = g.wood * g.open;
  if (roll < stones + 0.2 * under) return [FERN, 0.7 + r(4) * 0.7];
  if (roll < stones + 0.27 * under) return [LEAFY, 0.5 + r(4) * 0.6];
  // Flowers come in drifts some 30 m across, one kind mostly to a drift.
  const patch = drift.noise(x / 34, z / 34) + 0.4 * drift.noise(x / 9, z / 9);
  const chance = 0.32 * smoothstep(0.35, 0.8, patch) * g.grow * (1 - g.wood);
  if (roll > 1 - chance) return [drift.noise(x / 60 + 90, z / 60) + (r(4) - 0.5) * 0.5 > 0 ? DAISY : POPPY, 0.8 + r(5) * 0.6];
  return null;
}

/** Cover for the camera to stand in; `ground` and `origin` as for createGrass. */
export function createCover(scene: THREE.Scene, ground: (x: number, z: number, out: Ground) => boolean, origin: { x: number; z: number }) {
  const count = SIDE * SIDE;
  const kind = new Uint8Array(count); // per slot; 0: nothing
  const at = new Float32Array(count * 4); // x, y, z (world), size
  const batches = new Map(KINDS.map((k) => [k, plantBatch(k, 1024)]));
  for (const b of batches.values()) scene.add(...b.meshes);
  const g = newGround();
  let i0 = Number.NaN; // the window's lowest cell
  let j0 = Number.NaN;
  let dirty = false;
  let lying = 0; // snow, in quarters
  const mod = (a: number) => ((a % SIDE) + SIDE) % SIDE;

  function fill(i: number, j: number) {
    const k = mod(i) * SIDE + mod(j);
    const x = (i + rand(SALT, i, j, 1)) * CELL;
    const z = (j + rand(SALT, i, j, 2)) * CELL;
    kind[k] = 0;
    if (!ground(x, z, g)) return;
    const what = choose(x, z, g, lying, (n) => rand(SALT, i, j, n));
    if (!what) return;
    kind[k] = what[0];
    at.set([x, g.y - 0.02, z, what[1]], k * 4);
  }
  /** Each kind's plants out of the window into its batch. */
  function send() {
    for (const [k, b] of batches) {
      const [to, turn] = [b.at.array, b.turn.array];
      let n = 0;
      for (let s = 0; s < count && n < b.room; s++) {
        if (kind[s] !== k) continue;
        const [x, y, z, size] = at.subarray(s * 4, s * 4 + 4);
        const yaw = ((x * 7.13 + z * 3.71) % (Math.PI * 2)) + Math.PI * 2;
        to[n * 4] = x - origin.x;
        to[n * 4 + 1] = y;
        to[n * 4 + 2] = z - origin.z;
        to[n * 4 + 3] = size;
        turn[n * 4] = Math.cos(yaw);
        turn[n * 4 + 1] = Math.sin(yaw);
        turn[n * 4 + 2] = 0.8 + ((yaw * 7) % 1) * 0.4;
        turn[n * 4 + 3] = GONE;
        n++;
      }
      for (const a of [b.at, b.turn]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * 4);
        a.needsUpdate = true;
      }
      for (const m of b.meshes) {
        (m.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
        m.visible = n > 0;
      }
    }
  }

  return {
    /** Follow the camera at local (x, z), looking along (fx, fz). */
    update(x: number, z: number, fx: number, fz: number) {
      const f = Math.hypot(fx, fz) || 1;
      const ni = Math.floor((x + origin.x + (fx / f) * AHEAD) / CELL) - SIDE / 2;
      const nj = Math.floor((z + origin.z + (fz / f) * AHEAD) / CELL) - SIDE / 2;
      const deep = Math.round(4 * Math.max(snowCover.value, winter.value)) / 4;
      if (deep !== lying) [lying, i0] = [deep, Number.NaN]; // all of it again
      if (Number.isNaN(i0) || Math.abs(ni - i0) >= 4 || Math.abs(nj - j0) >= 4) {
        for (let i = ni; i < ni + SIDE; i++) {
          const kept = i >= i0 && i < i0 + SIDE; // false while i0 is NaN
          for (let j = nj; j < nj + SIDE; j++) if (!kept || j < j0 || j >= j0 + SIDE) fill(i, j);
        }
        [i0, j0] = [ni, nj];
        dirty = true;
      }
      if (dirty) send();
      dirty = false;
    },
    /** The ground in world box [x0, x1) × [z0, z1) changed (a tile came in): redo the window's cells there. */
    refresh(x0: number, z0: number, x1: number, z1: number) {
      if (Number.isNaN(i0)) return;
      for (let i = Math.max(i0, Math.floor(x0 / CELL)); i < Math.min(i0 + SIDE, Math.ceil(x1 / CELL)); i++) {
        for (let j = Math.max(j0, Math.floor(z0 / CELL)); j < Math.min(j0 + SIDE, Math.ceil(z1 / CELL)); j++) fill(i, j);
      }
      dirty = true;
    },
    /** The origin moved. */
    shift() {
      dirty = true;
    },
  };
}
