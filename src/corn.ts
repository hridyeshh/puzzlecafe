// A cornfield's corn around the camera, as the grass is (grass.ts): plants in rows on a window of cells in the field's
// own frame (along its rows, across them) a little ahead of the camera, all in one instanced draw, solid leaves rather
// than cut-out cards. Out past the window the ground shader paints the field's tops (streaming.ts). The plants part
// for the car: within a few metres of it they lean away. Only drawn near a field; nothing at all elsewhere.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, cos, float, max, mix, normalLocal, normalViewGeometry, positionLocal, sin, smoothstep, step, time, uniform, uv, vec3, vertexColor } from 'three/tsl';
import type { Ground } from './grass.ts';
import { cornAt } from './streaming.ts';
import { grassTint, wet } from './weather.ts';
import { CORN_HALF, type Cornfield, fieldFrame, fromField } from './world/corn.ts';
import { rand } from './world/hash.ts';

const ALONG = 0.5; // m between plants along a row
const ROW = 0.9; // m between rows
const SIDE_U = 200; // cells along the rows: a 100 m window
const SIDE_V = 112; // rows across it: 101 m
const AHEAD = 24; // m the window's middle leads the camera by
const FADE = [38, 50]; // m from the camera: full, then gone (the ground's painted tops carry on)
const SALT = 1301;
const TALL = 2.5; // m, a plant to its tassel

/**
 * One plant, about TALL m: a stalk (two crossed strips), six leaves arching out and drooping, alternately to either
 * side, an ear, and a tassel. Vertex colours; uv.x is how far up (0–1), for the wind and the parting.
 */
function plantShape() {
  const pos: number[] = [];
  const col: number[] = [];
  const rgb = (hex: number) => new THREE.Color(hex);
  const tri = (a: number[], b: number[], c: number[], ca: THREE.Color, cb = ca, cc = cb) => {
    pos.push(...a, ...b, ...c);
    for (const k of [ca, cb, cc]) col.push(k.r, k.g, k.b);
  };
  const stalk = rgb(0x5e7d2e);
  for (const a of [0, Math.PI / 2]) {
    const [x, z] = [Math.cos(a), Math.sin(a)];
    const [b, t] = [0.03, 0.012];
    const top = TALL - 0.25;
    tri([-x * b, 0, -z * b], [x * b, 0, z * b], [x * t, top, z * t], stalk);
    tri([-x * b, 0, -z * b], [x * t, top, z * t], [-x * t, top, -z * t], stalk);
  }
  const [leaf, mid, tip] = [rgb(0x557f2a), rgb(0x6b9233), rgb(0x9da64c)];
  [0.45, 0.75, 1.05, 1.35, 1.65, 1.95].forEach((h, k) => {
    const a = k * Math.PI + (k % 3) * 0.45; // alternate sides, a little round
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const [wx, wz] = [-dz, dx]; // across the leaf
    const len = 1.05 - Math.abs(h - 1.2) * 0.4;
    // The midrib: out, rising, then drooping past the middle.
    const at = (t: number) => [dx * len * t, h + len * (0.45 * t - 0.75 * t * t), dz * len * t];
    const w = (t: number) => 0.08 * (1 - 0.8 * t);
    const edge = (t: number, s: number) => {
      const m = at(t);
      return [m[0] + wx * w(t) * s, m[1], m[2] + wz * w(t) * s];
    };
    tri(edge(0, -1), edge(0, 1), edge(0.5, 1), leaf, leaf, mid);
    tri(edge(0, -1), edge(0.5, 1), edge(0.5, -1), leaf, mid, mid);
    tri(edge(0.5, -1), edge(0.5, 1), at(1), mid, mid, tip);
  });
  const ear = rgb(0xa8a85a);
  tri([0.02, 1.05, 0], [0.09, 1.3, 0.03], [0.03, 1.5, 0.02], ear);
  tri([0.02, 1.05, 0], [0.03, 1.5, 0.02], [-0.03, 1.3, 0.05], ear);
  const tassel = rgb(0xcbb06a);
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3;
    const [x, z] = [Math.cos(a), Math.sin(a)];
    tri([-z * 0.015, TALL - 0.3, x * 0.015], [z * 0.015, TALL - 0.3, -x * 0.015], [x * 0.16, TALL, z * 0.16], stalk, stalk, tassel);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((y, i) => (i % 3 === 1 ? [Math.max(0, y) / TALL, 0] : [])), 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** The car's local x, z, where the corn parts. */
const carAt = uniform(new THREE.Vector2(1e9, 1e9));
const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.85, vertexColors: true });
{
  const at = attribute('cAt', 'vec4'); // x, y, z (local), size (0: none)
  const pick = attribute('cPick', 'float'); // a random number
  const d = at.xz.sub(cameraPosition.xz).length();
  // Farther off, fewer plants: what is left still hides the ground at a grazing angle.
  const shown = step(pick, mix(float(1), float(0.55), smoothstep(14, 40, d)));
  const size = at.w.mul(shown).mul(smoothstep(FADE[1], FADE[0], d));
  material.positionNode = Fn(() => {
    const p = positionLocal;
    // Lit as if each plant were a rough column: a leaf facing the sun is the brighter side.
    normalLocal.assign(vec3(p.x.mul(3), 1, p.z.mul(3)).normalize());
    const a = pick.mul(Math.PI * 2);
    const turned = vec3(p.x.mul(cos(a)).add(p.z.mul(sin(a))), p.y, p.z.mul(cos(a)).sub(p.x.mul(sin(a))));
    const h = uv().x; // 0 at the root, 1 at the tassel
    const sway = sin(time.mul(1.3).add(at.x.mul(0.21)).add(at.z.mul(0.17))).mul(h.mul(h)).mul(0.12);
    // Parting for the car: pushed away from it, harder the nearer and the higher up.
    const away = at.xz.sub(carAt);
    const near = away.length();
    const push = smoothstep(3.4, 0.8, near).mul(h).mul(1.5);
    const dir = away.div(max(near, 0.01));
    const bend = vec3(dir.x.mul(push).add(sway), push.mul(h).mul(-0.45), dir.y.mul(push).add(sway.mul(0.7)));
    return turned.mul(size).add(bend.mul(step(0.001, size))).add(at.xyz);
  })();
  material.normalNode = normalViewGeometry; // both sides of a leaf lit alike
  material.colorNode = vertexColor()
    .mul(pick.mul(0.25).add(0.88))
    .mul(mix(vec3(1), grassTint, 0.5)) // the season, a little
    .mul(wet.mul(-0.2).add(1));
}

/**
 * The corn for the camera to drive through. `ground(x, z, out)` reads the ground at world (x, z) (see grass.ts); corn
 * grows where grass would, so not on the road, its verge, a pad or rock. `origin` is the floating origin.
 */
export function createCorn(ground: (x: number, z: number, out: Ground) => boolean, origin: { x: number; z: number }) {
  const count = SIDE_U * SIDE_V;
  const at = new Float32Array(count * 4);
  const pick = new Float32Array(count);
  const geometry = new THREE.InstancedBufferGeometry();
  const shape = plantShape();
  for (const name of ['position', 'color', 'uv', 'normal']) geometry.setAttribute(name, shape.getAttribute(name));
  const attrs = [new THREE.InstancedBufferAttribute(at, 4), new THREE.InstancedBufferAttribute(pick, 1)];
  geometry.setAttribute('cAt', attrs[0].setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('cPick', attrs[1].setUsage(THREE.DynamicDrawUsage));
  geometry.instanceCount = count;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'corn';
  mesh.frustumCulled = false; // always around the camera
  // No shadows on it or from it: receiving them cost 0.5 ms of its 1.5 ms (2026-12-03, parked in the corn at 3840×2160)
  // for the car's, which hardly shows down among the plants; a field of casters would cost far more.
  mesh.matrixAutoUpdate = false;
  mesh.visible = false;

  const g: Ground = { y: 0, r: 0, g: 0, b: 0, nx: 0, nz: 0, cold: 0, grow: 0 };
  let field: Cornfield | null = null;
  let i0 = Number.NaN; // the window's lowest cell along the rows
  let j0 = Number.NaN; // and across
  let dirty = false;
  const modU = (a: number) => ((a % SIDE_U) + SIDE_U) % SIDE_U;
  const modV = (a: number) => ((a % SIDE_V) + SIDE_V) % SIDE_V;

  /** Work out cell (i, j) into its slot. */
  function fill(i: number, j: number) {
    const k = modU(i) * SIDE_V + modV(j);
    at[k * 4 + 3] = 0;
    if (!field) return;
    const u = (i + 0.3 * rand(SALT, i, j, 1)) * ALONG;
    const v = (j + 0.12 * (rand(SALT, i, j, 2) - 0.5)) * ROW;
    if (Math.max(Math.abs(u), Math.abs(v)) > CORN_HALF) return;
    const [x, z] = fromField(field, u, v);
    if (!ground(x, z, g) || rand(SALT, i, j, 3) >= g.grow * 1.6 - 0.3) return; // thins out at the edges of what grows
    at.set([x - origin.x, g.y - 0.05, z - origin.z, 0.85 + rand(SALT, i, j, 4) * 0.3], k * 4);
    pick[k] = rand(SALT, i, j, 5);
  }

  return {
    mesh,
    /** Which field (if any) is nearest; its corn replaces the last one's. */
    field(f: Cornfield | null) {
      if (f?.x === field?.x && f?.z === field?.z) return; // each tile it reaches into sends its own copy
      field = f;
      cornAt.value.set(f ? f.x : 1e9, f ? f.z : 1e9, Math.sin(f?.yaw ?? 0), Math.cos(f?.yaw ?? 0));
      i0 = j0 = Number.NaN;
      at.fill(0);
      dirty = true;
    },
    /** Follow the camera at local (x, z), looking along (fx, fz); the corn parts around the car at local (cx, cz). */
    update(x: number, z: number, fx: number, fz: number, cx: number, cz: number) {
      carAt.value.set(cx, cz);
      const f = Math.hypot(fx, fz) || 1;
      const [u, v] = field ? fieldFrame(field, x + origin.x + (fx / f) * AHEAD, z + origin.z + (fz / f) * AHEAD) : [0, 0];
      // Drawn only while the window can reach into the field.
      mesh.visible = !!field && Math.max(Math.abs(u), Math.abs(v)) < CORN_HALF + 70;
      if (!mesh.visible) return;
      const ni = Math.floor(u / ALONG) - SIDE_U / 2;
      const nj = Math.floor(v / ROW) - SIDE_V / 2;
      if (Number.isNaN(i0) || Math.abs(ni - i0) >= 2 || Math.abs(nj - j0) >= 2) {
        for (let i = ni; i < ni + SIDE_U; i++) {
          const kept = i >= i0 && i < i0 + SIDE_U; // false while i0 is NaN
          for (let j = nj; j < nj + SIDE_V; j++) if (!kept || j < j0 || j >= j0 + SIDE_V) fill(i, j);
        }
        [i0, j0] = [ni, nj];
        dirty = true;
      }
      if (!dirty) return;
      for (const a of attrs) a.needsUpdate = true;
      dirty = false;
    },
    /** The ground changed (a tile came in): grow the window again. */
    refresh() {
      i0 = j0 = Number.NaN;
    },
    /** Floating origin: the world moved back by (sx, sz). */
    shift(sx: number, sz: number) {
      for (let k = 0; k < count; k++) {
        at[k * 4] -= sx;
        at[k * 4 + 2] -= sz;
      }
      dirty = true;
    },
    /** Is world (x, z) in the corn (in the field, off its road)? */
    thick(x: number, z: number) {
      if (!field) return false;
      const [u, v] = fieldFrame(field, x, z);
      return Math.max(Math.abs(u), Math.abs(v)) < CORN_HALF && ground(x, z, g) && g.grow > 0.3;
    },
  };
}
