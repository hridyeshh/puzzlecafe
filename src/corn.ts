// A cornfield's corn around the camera, as the grass is (grass.ts): plants in rows on a window of cells in the field's
// own frame (along its rows, across them) a little ahead of the camera, all in one instanced draw, solid leaves rather
// than cut-out cards. Past them the field stands grown out to its far edge from wherever it is seen, and nothing grows
// up out of the ground as the car comes: the same plants all along its edges (its sides and both sides of the road),
// and behind them the shell, one surface at the height of the corn's tops. Farther still, where the ground is not in
// at full detail, the ground shader paints the tops (streaming.ts).
// The plants part for the car: within a few metres of it they lean away. Only drawn near a field; nothing elsewhere.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, color, cos, max, mix, normalLocal, normalViewGeometry, normalWorld, positionLocal, positionWorld, sin, smoothstep, step, time, uniform, uv, vec3, vertexColor } from 'three/tsl';
import type { Ground } from './grass.ts';
import { noise2 } from './noise.ts';
import { cornAt, originXZ } from './streaming.ts';
import { grassTint, wet } from './weather.ts';
import { CORN_HALF, type Cornfield, fieldFrame, fromField } from './world/corn.ts';
import { smoothstep as ease } from './world/fields.ts';
import { rand } from './world/hash.ts';

const ALONG = 0.5; // m between plants along a row
const ROW = 0.9; // m between rows
const SIDE_U = 200; // cells along the rows: a 100 m window
const SIDE_V = 112; // rows across it: 101 m
const AHEAD = 24; // m the window's middle leads the camera by
const CUT = 50; // m from the camera: no plants past this, inside the shell
const SALT = 1301;
const TALL = 2.5; // m, a plant to its tassel
const STEP = 2; // m between the shell's points
const N = (2 * CORN_HALF) / STEP + 3; // the shell's points a side: a ring past each edge, sunk, walls the field in
const TOP = 2.3; // m: the shell's top, the corn's, and up to 0.45 m more, so its skyline is ragged
const HOLE = [40, 46]; // m from the camera: the shell under the ground (the plants stand there), then up in full
const BUDGET = 4000; // shell points read from the ground a frame, so a new field costs no frame
const EDGES = 60000; // most plants along a field's edges (past that, the rest are left out)
const EDGE_BUDGET = 3000; // shell points a frame looked at for an edge to plant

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
/**
 * The plants' material: `near` for the window round the camera (out to CUT), else for the field's edges past it. Both
 * draw the same plants where they have them, so the one hands over to the other without a seam.
 */
function plantMaterial(near: boolean) {
  const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.85, vertexColors: true });
  const at = attribute('cAt', 'vec4'); // x, y, z (local), size (0: none)
  const pick = attribute('cPick', 'float'); // a random number
  const d = at.xz.sub(cameraPosition.xz).length();
  // Every plant at its full height, near or far: none grows up out of the ground, or pops up, as the car comes.
  const size = at.w.mul(near ? step(d, CUT) : step(CUT, d));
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
  return material;
}
const material = plantMaterial(true);
const edgeMaterial = plantMaterial(false);

/** The camera, in the shell's own coordinates (from the field's middle). */
const holeAt = uniform(new THREE.Vector2(1e9, 1e9));
const shellMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 });
{
  const p = positionLocal;
  shellMaterial.positionNode = vec3(p.x, p.y.sub(smoothstep(HOLE[1], HOLE[0], p.xz.sub(holeAt).length()).mul(TOP + 2.5)), p.z);
  const w = positionWorld.xz.add(originXZ);
  const up = attribute('lift', 'float'); // m above the ground
  // Its walls stand behind the edges' plants: dark deep in the corn, the leaves lit higher up, tassels along the top.
  const leaves = mix(color(0x23361a), color(0x4f7a2a), smoothstep(0.2, 2.2, up));
  const tassels = smoothstep(2, 2.45, up).mul(noise2(w.mul(1.3)).mul(0.5).add(0.5));
  const sides = mix(vec3(1), grassTint, 0.5).mul(mix(leaves, color(0xc4ad62), tassels.mul(0.6)));
  // Its top the green-gold the ground paints a field with farther off (streaming.ts).
  const tops = color(0x8d9a42).mul(noise2(w.mul(0.045)).mul(0.18).add(1)).mul(grassTint);
  shellMaterial.colorNode = mix(sides, tops, smoothstep(0.75, 0.95, normalWorld.y))
    .mul(noise2(w.mul(0.7)).mul(0.1).add(1))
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

  // The shell: a grid in the field's frame, N × N points STEP m apart round its middle, read from the ground a few
  // thousand a frame (again after a tile comes in, for the points it holds) and drawn where a cell's four are read.
  const H = (N - 1) / 2;
  const spots = new Float32Array(N * N * 3); // x, z from the field's middle; y as the ground's
  const normals = new Float32Array(N * N * 3);
  const lift = new Float32Array(N * N); // m above the ground
  const floor = new Float32Array(N * N); // the ground's height
  const thick = new Float32Array(N * N); // how thick the corn is (0–1)
  const index = new Uint32Array((N - 1) * (N - 1) * 6);
  const ok = new Uint8Array(N * N); // which points are read
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.BufferAttribute(spots, 3).setUsage(THREE.DynamicDrawUsage));
  body.setAttribute('normal', new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage));
  body.setAttribute('lift', new THREE.BufferAttribute(lift, 1).setUsage(THREE.DynamicDrawUsage));
  body.setIndex(new THREE.BufferAttribute(index, 1).setUsage(THREE.DynamicDrawUsage));
  body.setDrawRange(0, 3); // one empty triangle, so its shader is made before the drive with the rest
  body.boundingSphere = new THREE.Sphere(new THREE.Vector3(), CORN_HALF * 2);
  const shell = new THREE.Mesh(body, shellMaterial);
  shell.name = 'corn shell';
  shell.visible = false;
  let cursor = N * N; // the next point to read; N * N: all read that can be
  let grown = false; // points read since the shell was last put together

  // The plants along the field's edges, past the window: planted round each shell point on one once the shell is put
  // together, a few thousand points a frame, and sent all at once.
  const edgeAt = new Float32Array(EDGES * 4);
  const edgePick = new Float32Array(EDGES);
  const edgeGeometry = new THREE.InstancedBufferGeometry();
  for (const name of ['position', 'color', 'uv', 'normal']) edgeGeometry.setAttribute(name, shape.getAttribute(name));
  const edgeAttrs = [new THREE.InstancedBufferAttribute(edgeAt, 4), new THREE.InstancedBufferAttribute(edgePick, 1)];
  edgeGeometry.setAttribute('cAt', edgeAttrs[0]);
  edgeGeometry.setAttribute('cPick', edgeAttrs[1]);
  edgeGeometry.instanceCount = 1; // an empty plant, so its shader is made before the drive with the rest
  const edges = new THREE.Mesh(edgeGeometry, edgeMaterial);
  edges.name = 'corn edges';
  edges.frustumCulled = false;
  edges.matrixAutoUpdate = false;
  edges.visible = false;
  let edgeCursor = N * N; // the next shell point to look at; N * N: none to look at
  let edgeCount = 0; // plants planted this time round

  const g: Ground = { y: 0, r: 0, g: 0, b: 0, nx: 0, nz: 0, cold: 0, grow: 0 };
  let field: Cornfield | null = null;
  let i0 = Number.NaN; // the window's lowest cell along the rows
  let j0 = Number.NaN; // and across
  let dirty = false;
  const modU = (a: number) => ((a % SIDE_U) + SIDE_U) % SIDE_U;
  const modV = (a: number) => ((a % SIDE_V) + SIDE_V) % SIDE_V;

  /** The field's plant cell (i, j), if a plant grows there, into slot k of `into` and `picks`; whether one does. */
  function plant(i: number, j: number, into: Float32Array, picks: Float32Array, k: number) {
    const u = (i + 0.3 * rand(SALT, i, j, 1)) * ALONG;
    const v = (j + 0.12 * (rand(SALT, i, j, 2) - 0.5)) * ROW;
    if (Math.max(Math.abs(u), Math.abs(v)) > CORN_HALF) return false;
    const [x, z] = fromField(field!, u, v);
    if (!ground(x, z, g) || rand(SALT, i, j, 3) >= g.grow * 1.6 - 0.3) return false; // thins out at the edges of what grows
    into.set([x - origin.x, g.y - 0.05, z - origin.z, 0.85 + rand(SALT, i, j, 4) * 0.3], k * 4);
    picks[k] = rand(SALT, i, j, 5);
    return true;
  }

  /** Work out the window's cell (i, j) into its slot. */
  function fill(i: number, j: number) {
    const k = modU(i) * SIDE_V + modV(j);
    at[k * 4 + 3] = 0;
    if (field) plant(i, j, at, pick, k);
  }

  /** If shell point k is on an edge (corn there, but the shell down), plant the cells whose spots are nearest it. */
  function edge(k: number) {
    if (!ok[k] || thick[k] <= 0.05 || lift[k] > 0) return;
    const [i, j] = [Math.floor(k / N), k % N];
    const [u, v] = [(i - H) * STEP, (j - H) * STEP];
    for (let pi = Math.ceil((u - STEP / 2) / ALONG); pi * ALONG < u + STEP / 2; pi++) {
      for (let pj = Math.ceil((v - STEP / 2) / ROW); pj * ROW < v + STEP / 2; pj++) {
        if (edgeCount < EDGES && plant(pi, pj, edgeAt, edgePick, edgeCount)) edgeCount++;
      }
    }
  }

  /** Read the shell's point k from the ground, if the tile under it is in: where it is, and how thick the corn is there
   * (none past the field's edge, on the road, its verge or rock). */
  function point(k: number) {
    const [i, j] = [Math.floor(k / N), k % N];
    const [u, v] = [(i - H) * STEP, (j - H) * STEP];
    const [x, z] = fromField(field!, u, v);
    if (!ground(x, z, g)) return;
    thick[k] = Math.max(Math.abs(u), Math.abs(v)) <= CORN_HALF ? ease(0.2, 0.7, g.grow) : 0;
    floor[k] = g.y;
    spots.set([x - field!.x, g.y, z - field!.z], k * 3);
    ok[k] = 1;
    grown = true;
  }

  /** Put the shell together from the points read: lit by the slope at each, drawn where a cell's four are read. */
  function finish() {
    // Up at a point with thick corn all round it, else just under the ground: so it stops a step in from where the corn
    // does, and the edges' plants stand in front of its walls.
    const corn = (i: number, j: number) => i >= 0 && i < N && j >= 0 && j < N && ok[i * N + j] === 1 && thick[i * N + j] > 0.5;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const k = i * N + j;
        if (!ok[k]) continue;
        let all = true;
        for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) all &&= corn(a, b);
        lift[k] = all ? TOP + 0.45 * rand(SALT, i, j, 6) : -1.5;
        spots[k * 3 + 1] = floor[k] + lift[k];
      }
    }
    const [s, c] = [Math.sin(field!.yaw), Math.cos(field!.yaw)];
    const y = (i: number, j: number, k: number) => (i >= 0 && i < N && j >= 0 && j < N && ok[i * N + j] ? spots[(i * N + j) * 3 + 1] : spots[k * 3 + 1]);
    let [lo, hi, n] = [Infinity, -Infinity, 0];
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const k = i * N + j;
        if (!ok[k]) continue;
        lo = Math.min(lo, spots[k * 3 + 1]);
        hi = Math.max(hi, spots[k * 3 + 1]);
        // The slope along the rows and across them, turned into the world's x and z.
        const du = (y(i + 1, j, k) - y(i - 1, j, k)) / (2 * STEP);
        const dv = (y(i, j + 1, k) - y(i, j - 1, k)) / (2 * STEP);
        const [nx, nz] = [-du * s - dv * c, -du * c + dv * s];
        const l = Math.hypot(nx, 1, nz);
        normals.set([nx / l, 1 / l, nz / l], k * 3);
        if (i + 1 < N && j + 1 < N && ok[k + 1] && ok[k + N] && ok[k + N + 1]) {
          index.set([k, k + N, k + 1, k + N, k + N + 1, k + 1], n); // facing up
          n += 6;
        }
      }
    }
    body.setDrawRange(0, n);
    for (const a of [body.index!, body.attributes.position, body.attributes.normal, body.attributes.lift]) a.needsUpdate = true;
    body.boundingSphere!.center.set(0, (lo + hi) / 2, 0);
    body.boundingSphere!.radius = Math.hypot(CORN_HALF * Math.SQRT2 + 2 * STEP, (hi - lo) / 2 + TOP);
    [edgeCursor, edgeCount] = [0, 0]; // and plant its edges again
  }

  return {
    mesh,
    shell,
    edges,
    /** Which field (if any) is nearest; its corn replaces the last one's. */
    field(f: Cornfield | null) {
      if (f?.x === field?.x && f?.z === field?.z) return; // each tile it reaches into sends its own copy
      field = f;
      cornAt.value.set(f ? f.x : 1e9, f ? f.z : 1e9, Math.sin(f?.yaw ?? 0), Math.cos(f?.yaw ?? 0));
      i0 = j0 = Number.NaN;
      at.fill(0);
      dirty = true;
      ok.fill(0);
      [cursor, grown] = [0, false];
      body.setDrawRange(0, 0);
      if (f) shell.position.set(f.x - origin.x, 0, f.z - origin.z);
      [edgeCursor, edgeCount, edgeGeometry.instanceCount] = [N * N, 0, 0];
    },
    /** Follow the camera at local (x, z), looking along (fx, fz); the corn parts around the car at local (cx, cz). */
    update(x: number, z: number, fx: number, fz: number, cx: number, cz: number) {
      carAt.value.set(cx, cz);
      // The shell: read some more of it, and put it together once each point that can be is read.
      if (field && cursor < N * N) {
        for (let reads = 0; cursor < N * N && reads < BUDGET; cursor++) {
          if (ok[cursor]) continue;
          reads++;
          point(cursor);
        }
        if (cursor === N * N && grown) {
          grown = false;
          finish();
        }
      }
      shell.visible = !!field && body.drawRange.count > 0;
      // The edges: look at some more of the shell's points, and send the plants once all are looked at.
      if (field && edgeCursor < N * N) {
        for (const end = Math.min(N * N, edgeCursor + EDGE_BUDGET); edgeCursor < end; edgeCursor++) edge(edgeCursor);
        if (edgeCursor === N * N) {
          edgeGeometry.instanceCount = edgeCount;
          for (const a of edgeAttrs) a.needsUpdate = true;
        }
      }
      edges.visible = !!field && edgeGeometry.instanceCount > 0;
      holeAt.value.set(x - shell.position.x, z - shell.position.z);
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
    /** The ground changed (a tile came in): grow the window again, and read what is new of the shell. */
    refresh() {
      i0 = j0 = Number.NaN;
      cursor = 0;
    },
    /** Floating origin: the world moved back by (sx, sz). */
    shift(sx: number, sz: number) {
      for (let k = 0; k < count; k++) {
        at[k * 4] -= sx;
        at[k * 4 + 2] -= sz;
      }
      dirty = true;
      shell.position.x -= sx;
      shell.position.z -= sz;
      for (let k = 0; k < EDGES; k++) {
        edgeAt[k * 4] -= sx;
        edgeAt[k * 4 + 2] -= sz;
      }
      edgeAttrs[0].needsUpdate = true;
    },
    /** Is world (x, z) in the corn (in the field, off its road)? */
    thick(x: number, z: number) {
      if (!field) return false;
      const [u, v] = fieldFrame(field, x, z);
      return Math.max(Math.abs(u), Math.abs(v)) < CORN_HALF && ground(x, z, g) && g.grow > 0.3;
    },
  };
}
