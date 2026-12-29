// Dense grass around the camera: tufts of blades on a world-aligned grid, all in one instanced draw. Solid blades, not
// alpha-cut cards: a cut-out stops Apple's GPUs culling hidden fragments, so every card stacked behind another along
// the ground was shaded (cards cost 10–100 ms a frame at 2880×1620; blades cost what they cover). The grid is a window of SIDE × SIDE cells a little ahead of the camera; a cell (i, j) lives in slot
// (i mod SIDE, j mod SIDE), so moving on rewrites only the cells that came into the window. Each tuft takes the colour,
// height and slope of the ground it stands on (from the full-detail tile there) and grows only where the ground
// shader draws grass: not on sand, gravel, rock, paving, snow or a café's pad.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, cos, float, fract, max, mix, normalLocal, normalViewGeometry, positionLocal, sin, smoothstep, sqrt, step, time, uv, varying, vec3 } from 'three/tsl';
import { noiseSharp } from './noise.ts';
import { originXZ } from './streaming.ts';
import { grassTint, snowCover, wet, winter } from './weather.ts';
import { rand } from './world/hash.ts';

const CELL = 0.75; // m between tufts
const SIDE = 128; // cells a side: a 96 m window
const AHEAD = 26; // m the window's middle leads the camera by, so it covers what the camera sees out to FADE[1]
const FADE = [32, 52]; // m from the camera: full, then gone (the ground's own grass texture carries on)
const SALT = 911;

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
}

export const newGround = (): Ground => ({ y: 0, r: 0, g: 0, b: 0, nx: 0, nz: 0, cold: 0, arid: 0, soil: 0, verge: 0, wood: 0, open: 0, strand: 0, grow: 0 });

const BLADES = 12;
/** One tuft about 1 m across (scaled per tuft): BLADES blades leaning out, each one triangle, with how far up (0–1)
 * and a shade of its own in its uv. */
function tuftShape() {
  const pos: number[] = [];
  const uvs: number[] = [];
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
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

// Standard, as the ground is, so the sky lights both alike (Lambert gets no light from the environment map).
const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 1 });
{
  const at = attribute('gAt', 'vec4'); // x, y, z (local), size (0: none)
  const tint = attribute('gTint', 'vec4'); // the ground's colour, and a random number
  const up = attribute('gUp', 'vec3'); // the ground's normal (x, z), and how cold it is (where winter's snow lies)
  const world = at.xz.add(originXZ);
  const d = at.xz.sub(cameraPosition.xz).length();
  // Patches: thick in some places, a few tufts in others, as grass grows. Far off, fewer and bigger tufts.
  const patch = smoothstep(-0.35, 0.3, noiseSharp(world.mul(0.06)).add(noiseSharp(world.mul(0.21)).mul(0.4)));
  const keep = mix(float(1), float(0.4), smoothstep(12, 45, d));
  const shown = step(fract(tint.w.mul(13.7)), patch.mul(0.85).add(0.15).mul(keep));
  const lying = max(snowCover, winter).mul(up.z);
  const size = at.w.mul(shown).mul(smoothstep(FADE[1], FADE[0], d)).div(sqrt(keep)).mul(lying.mul(-0.9).add(1));
  material.positionNode = Fn(() => {
    // Lit as the ground beneath is (leaning up a little), whichever side of a card shows.
    normalLocal.assign(vec3(up.x, sqrt(float(1).sub(up.x.mul(up.x)).sub(up.y.mul(up.y)).max(0)).add(0.5), up.y).normalize());
    const a = tint.w.mul(Math.PI * 2);
    const p = positionLocal;
    const turned = vec3(p.x.mul(cos(a)).add(p.z.mul(sin(a))), p.y, p.z.mul(cos(a)).sub(p.x.mul(sin(a))));
    const h = uv().x; // 0 at the root, 1 at the tips
    const sway = sin(time.mul(1.9).add(at.x.mul(0.43)).add(at.z.mul(0.31))).mul(h.mul(h)).mul(0.06);
    return turned.add(vec3(sway, -0.03, sway.mul(0.7))).mul(size).add(at.xyz);
  })();
  material.normalNode = normalViewGeometry; // not turned over on a card's back: both sides are lit as the ground is
  // The ground's own colour and patches (as in the ground shader), the season, dark roots, the blades' detail.
  const patches = smoothstep(-0.3, 0.45, noiseSharp(world.mul(0.022)).add(noiseSharp(world.mul(0.07)).mul(0.3)));
  const mottle = noiseSharp(world.mul(0.11)).mul(0.14).add(1);
  const base = varying(tint.xyz.mul(mix(vec3(1), vec3(1.4, 1.16, 0.68), patches)).mul(mottle).mul(fract(tint.w.mul(7.1)).mul(0.25).add(0.88)));
  const rise = uv().x; // 0 at the root, 1 at the tips
  material.colorNode = base
    .mul(grassTint)
    .mul(uv().y) // the blade's own shade
    .mul(mix(float(0.55), float(1.25), rise))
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
  const up = new Float32Array(count * 3);
  const geometry = new THREE.InstancedBufferGeometry();
  const shape = tuftShape();
  for (const name of ['position', 'uv', 'normal']) geometry.setAttribute(name, shape.getAttribute(name));
  const attrs = [new THREE.InstancedBufferAttribute(at, 4), new THREE.InstancedBufferAttribute(tint, 4), new THREE.InstancedBufferAttribute(up, 3)];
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
    const x = (i + rand(SALT, i, j, 1)) * CELL;
    const z = (j + rand(SALT, i, j, 2)) * CELL;
    at[k * 4 + 3] = 0;
    if (!ground(x, z, g) || rand(SALT, i, j, 3) >= g.grow) return;
    at.set([x - origin.x, g.y, z - origin.z, 0.6 + rand(SALT, i, j, 4) * 0.5], k * 4);
    tint.set([g.r, g.g, g.b, rand(SALT, i, j, 5)], k * 4);
    up.set([g.nx, g.nz, g.cold], k * 3);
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
