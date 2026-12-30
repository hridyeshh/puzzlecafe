// Dense grass around the camera: tufts of blades on a world-aligned grid, all in one instanced draw. Solid blades, not
// alpha-cut cards: a cut-out stops Apple's GPUs culling hidden fragments, so every card stacked behind another along
// the ground was shaded (cards cost 10–100 ms a frame at 2880×1620; blades cost what they cover). The grid is a window of SIDE × SIDE cells a little ahead of the camera; a cell (i, j) lives in slot
// (i mod SIDE, j mod SIDE), so moving on rewrites only the cells that came into the window. Each tuft takes the colour,
// height and slope of the ground it stands on (from the full-detail tile there) and grows only where the ground
// shader draws grass: not on sand, gravel, rock, paving, snow or a café's pad.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, cos, float, fract, max, mix, normalGeometry, normalLocal, normalViewGeometry, positionLocal, select, sin, smoothstep, sqrt, step, time, uniformArray, uv, varying, vec3 } from 'three/tsl';
import { noiseSharp } from './noise.ts';
import { originXZ } from './streaming.ts';
import { rowsOf } from './terrain.ts';
import { grassTint, snowCover, wet, winter } from './weather.ts';
import { LIE, PLOUGHED, ROW, contours, cropOf } from './world/farmland.ts';
import { rand } from './world/hash.ts';

const CELL = 0.75; // m between tufts
const SIDE = 128; // cells a side: a 96 m window
const AHEAD = 26; // m the window's middle leads the camera by, so it covers what the camera sees out to FADE[1]
const FADE = [32, 52]; // m from the camera: full, then gone (the ground's own grass texture carries on)
const SALT = 911;

/** What a tuft looks like, for grass and then for each crop by its number (world/farmland.ts): how tall, what its blades
 * are broader by (times 4 cm either side), how far they spread, and 1 where they open at the top, as a hedge's leaves and a
 * head of flowers do; what its colour is times at the root, and how much it sways; the same at the tips. */
const LOOKS: number[][][] = [
  [[1, 0, 1, 0], [0.55, 0.55, 0.55, 1], [1.25, 1.25, 1.25]],
  [[2.1, 0.1, 0.8, 0], [0.5, 0.52, 0.55, 0.7], [1.35, 1.3, 1.25]], // wheat
  [[2.4, 0.25, 1, 1], [0.12, 0.3, 0.6, 0.5], [1.35, 1.35, 1]], // mustard
  [[1.5, 0.1, 0.8, 0], [0.45, 0.5, 0.55, 0.8], [1.35, 1.25, 1.1]], // paddy
  [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0]], // ploughed
  [[0.6, 0.2, 0.7, 0], [0.6, 0.6, 0.6, 0.2], [1.2, 1.2, 1.2]], // stubble
  [[5, 0.9, 1.4, 0], [0.4, 0.42, 0.5, 0.4], [1.3, 1.25, 1.1]], // cane
  [[1.1, 1.1, 1.1, 1], [0.3, 0.32, 0.3, 0.3], [1.4, 1.35, 1.2]], // pulses
  [[1.9, 1.7, 1.15, 1], [0.22, 0.24, 0.26, 0.06], [1.75, 1.45, 1]], // tea
  [[1.45, 1.1, 1.2, 1], [0.3, 0.75, 0.14, 0.35], [1.3, 1.15, 1.35]], // lavender
];

/** What the grass reads of the ground at a point (see streaming's `ground`). */
export interface Ground {
  y: number;
  r: number;
  g: number;
  b: number;
  nx: number;
  nz: number;
  cold: number;
  arid: number; // 0–1 each: desert, bare soil or gravel, under trees
  soil: number;
  verge: number; // 0–1: a road or its gravel shoulder
  wood: number;
  open: number; // 0–1: open land, not a city's paving, a pad or the water's edge
  strand: number; // by water: a half at its edge, 1 out in it, 0 past its shore
  grow: number; // 0–1: how much grass the ground takes
  crop: number; // the code of the plot it is in (world/farmland.ts); 0: none
}

export const newGround = (): Ground => ({ y: 0, r: 0, g: 0, b: 0, nx: 0, nz: 0, cold: 0, arid: 0, soil: 0, verge: 0, wood: 0, open: 0, strand: 0, grow: 0, crop: 0 });

const BLADES = 12;
/** One tuft about 1 m across (scaled per tuft): BLADES blades leaning out, each one triangle, with how far up (0–1)
 * and a shade of its own in its uv. */
function tuftShape() {
  const pos: number[] = [];
  const uvs: number[] = [];
  const widths: number[] = []; // which way a blade is wide, from its middle: up on one side, down on the other
  for (let b = 0; b < BLADES; b++) {
    const a = b * 2.39996 + (b % 3) * 0.4; // the golden angle, roughly
    const r = 0.08 + 0.3 * Math.sqrt((b + 0.5) / BLADES);
    const [ox, oz] = [Math.cos(a) * r, Math.sin(a) * r];
    const face = a + 1.1 + (b % 4) * 0.5; // which way the blade's face turns
    const [wx, wz] = [Math.cos(face) * 0.04, Math.sin(face) * 0.04];
    const tall = 0.32 + ((b * 37) % 10) * 0.025;
    const lean = 0.25 + ((b * 53) % 7) * 0.04;
    const shade = 0.8 + ((b * 71) % 9) * 0.04;
    pos.push(ox - wx, 0, oz - wz, ox + wx, 0, oz + wz, ox + Math.cos(a) * lean * tall, tall, oz + Math.sin(a) * lean * tall);
    uvs.push(0, shade, 0, shade, 1, shade);
    const slant = b % 2 ? 0.035 : -0.035;
    widths.push(-wx, -slant, -wz, wx, slant, wz, 0, 0, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(widths, 3)); // (its normal is the ground's)
  return g;
}

// Standard, as the ground is, so the sky lights both alike (Lambert gets no light from the environment map).
const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 1 });
{
  const at = attribute('gAt', 'vec4'); // x, y, z (local), size (0: none)
  const tint = attribute('gTint', 'vec4'); // the ground's colour, and a random number
  const up = attribute('gUp', 'vec4'); // the ground's normal (x, z), how cold it is (where winter's snow lies), and the crop
  const looks = uniformArray<'vec4'>(LOOKS.flat().map((v) => new THREE.Vector4(v[0], v[1], v[2], v[3] ?? 0)), 'vec4');
  const look = (k: number) => looks.element(up.w.add(0.5).toInt().mul(3).add(k));
  const crop = up.w.greaterThan(0.5);
  const rise = mix(uv().x, uv().x.oneMinus(), look(0).w); // 0 at the root, 1 at the top
  const world = at.xz.add(originXZ);
  const d = at.xz.sub(cameraPosition.xz).length();
  // Patches: thick in some places, a few tufts in others, as grass grows. Far off, fewer and bigger tufts.
  const patch = smoothstep(-0.35, 0.3, noiseSharp(world.mul(0.06)).add(noiseSharp(world.mul(0.21)).mul(0.4)));
  const keep = mix(float(1), float(0.4), smoothstep(12, 45, d));
  const shown = step(fract(tint.w.mul(13.7)), select(crop, float(1), patch.mul(0.85).add(0.15)).mul(keep));
  const edge = mix(float(FADE[0] + 3), float(FADE[1]), fract(tint.w.mul(29.3))); // m off at which a crop's tuft goes, each at its own
  const lying = max(snowCover, winter).mul(up.z);
  const size = at.w.mul(shown).mul(select(crop, smoothstep(edge, edge.sub(5), d), smoothstep(FADE[1], FADE[0], d))).mul(lying.mul(-0.9).add(1));
  material.positionNode = Fn(() => {
    // Lit as the ground beneath is (leaning up a little), whichever side of a card shows.
    normalLocal.assign(vec3(up.x, sqrt(float(1).sub(up.x.mul(up.x)).sub(up.y.mul(up.y)).max(0)).add(0.5), up.y).normalize());
    const a = tint.w.mul(Math.PI * 2);
    const shape = look(0).toVar();
    const p = positionLocal.add(normalGeometry.mul(shape.y)).toVar();
    p.y.assign(mix(p.y, uv().y.mul(0.43).sub(p.y), shape.w));
    const turned = vec3(p.x.mul(cos(a)).add(p.z.mul(sin(a))).mul(shape.z), p.y.mul(shape.x), p.z.mul(cos(a)).sub(p.x.mul(sin(a))).mul(shape.z));
    const sway = sin(time.mul(1.9).add(at.x.mul(0.43)).add(at.z.mul(0.31))).mul(rise.mul(rise)).mul(0.06).mul(look(1).w);
    const wide = size.div(sqrt(keep)).toVar(); // the fewer, the bigger; a crop's no taller
    return turned.add(vec3(sway, -0.03, sway.mul(0.7))).mul(vec3(wide, select(crop, size, wide), wide)).add(at.xyz);
  })();
  material.normalNode = normalViewGeometry; // not turned over on a card's back: both sides are lit as the ground is
  // The ground's own colour and patches (as in the ground shader), the season, dark roots, the blades' detail.
  const patches = smoothstep(-0.3, 0.45, noiseSharp(world.mul(0.022)).add(noiseSharp(world.mul(0.07)).mul(0.3)));
  const mottle = noiseSharp(world.mul(0.11)).mul(0.14).add(1);
  const base = varying(tint.xyz.mul(mottle).mul(select(crop, vec3(1), mix(vec3(1), vec3(1.4, 1.16, 0.68), patches))) // the mottle first: what a select's one side works out, three does not work out again after it
    .mul(fract(tint.w.mul(7.1)).mul(0.25).add(0.88)).mul(mix(look(1).xyz, look(2).xyz, rise)));
  material.colorNode = base
    .mul(grassTint)
    .mul(uv().y) // the blade's own shade
    .mul(wet.mul(-0.2).add(1));
}

/**
 * Grass for the camera to stand in. `ground(x, z, out)` reads the ground at world (x, z) into `out`, false where no
 * full-detail tile is in yet; `origin` is the floating origin (the world position of local 0, 0).
 */
export function createGrass(ground: (x: number, z: number, out: Ground) => boolean, origin: { x: number; z: number }) {
  const count = SIDE * SIDE;
  const at = new Float32Array(count * 4);
  const tint = new Float32Array(count * 4);
  const up = new Float32Array(count * 4);
  const geometry = new THREE.InstancedBufferGeometry();
  const shape = tuftShape();
  for (const name of ['position', 'uv', 'normal']) geometry.setAttribute(name, shape.getAttribute(name));
  const attrs = [new THREE.InstancedBufferAttribute(at, 4), new THREE.InstancedBufferAttribute(tint, 4), new THREE.InstancedBufferAttribute(up, 4)];
  for (const [k, a] of attrs.entries()) geometry.setAttribute(['gAt', 'gTint', 'gUp'][k], a.setUsage(THREE.DynamicDrawUsage));
  geometry.instanceCount = count;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false; // always around the camera
  mesh.receiveShadow = true; // solid, so only the blades in sight are shaded: shadows cost no more than on the ground
  mesh.matrixAutoUpdate = false;

  const g = newGround();
  let i0 = Number.NaN; // the window's lowest cell
  let j0 = Number.NaN;
  let dirty = false;
  const mod = (a: number) => ((a % SIDE) + SIDE) % SIDE;

  /** Work out cell (i, j) into its slot. */
  function fill(i: number, j: number) {
    const k = mod(i) * SIDE + mod(j);
    let x = (i + rand(SALT, i, j, 1)) * CELL;
    let z = (j + rand(SALT, i, j, 2)) * CELL;
    at[k * 4 + 3] = 0;
    if (!ground(x, z, g) || rand(SALT, i, j, 3) >= g.grow) return;
    const crop = cropOf(g.crop);
    let size = 0.6 + rand(SALT, i, j, 4) * 0.5;
    if (crop) {
      if (crop === PLOUGHED) return;
      const rows = rowsOf(g.crop);
      size = (0.9 + rand(SALT, i, j, 4) * 0.2) * (rows === 4 ? 0.55 : 1);
      // Onto the nearest row, as the ground shader draws them.
      const ny = Math.sqrt(Math.max(0.05, 1 - g.nx * g.nx - g.nz * g.nz));
      const fall = Math.hypot(g.nx, g.nz) / ny;
      let [dx, dz] = [0, 0];
      if (rows === 3 && fall >= 0.06) {
        const phase = g.y * contours(fall);
        const down = (phase - Math.round(phase)) / contours(fall) / fall / Math.hypot(g.nx, g.nz);
        [dx, dz] = [g.nx * down, g.nz * down];
      } else {
        const [ax, az] = rows === 2 ? [-Math.sin(LIE), Math.cos(LIE)] : [Math.cos(LIE), Math.sin(LIE)];
        const apart = rows === 3 ? 2 * ROW : ROW;
        const phase = (x * ax + z * az) / apart;
        const by = (Math.round(phase) - phase) * apart;
        [dx, dz] = [ax * by, az * by];
      }
      [x, z] = [x + dx, z + dz];
      g.y -= (g.nx * dx + g.nz * dz) / ny;
    }
    at.set([x - origin.x, g.y, z - origin.z, size], k * 4);
    tint.set([g.r, g.g, g.b, rand(SALT, i, j, 5)], k * 4);
    up.set([g.nx, g.nz, g.cold, crop], k * 4);
  }

  return {
    mesh,
    /** Follow the camera at local (x, z), looking along (fx, fz). */
    update(x: number, z: number, fx: number, fz: number) {
      const f = Math.hypot(fx, fz) || 1;
      const ni = Math.floor((x + origin.x + (fx / f) * AHEAD) / CELL) - SIDE / 2;
      const nj = Math.floor((z + origin.z + (fz / f) * AHEAD) / CELL) - SIDE / 2;
      if (Number.isNaN(i0) || Math.abs(ni - i0) >= 2 || Math.abs(nj - j0) >= 2) {
        for (let i = ni; i < ni + SIDE; i++) {
          const kept = i >= i0 && i < i0 + SIDE; // false while i0 is NaN
          for (let j = nj; j < nj + SIDE; j++) if (!kept || j < j0 || j >= j0 + SIDE) fill(i, j);
        }
        [i0, j0] = [ni, nj];
        dirty = true;
      }
      if (!dirty) return;
      for (const a of attrs) a.needsUpdate = true;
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
    /** Floating origin: the world moved back by (sx, sz). */
    shift(sx: number, sz: number) {
      for (let k = 0; k < count; k++) {
        at[k * 4] -= sx;
        at[k * 4 + 2] -= sz;
      }
      dirty = true;
    },
  };
}
