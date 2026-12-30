// Trees, pines, cypresses, olives, bushes, rocks and ground cover. Trunks, rocks, cacti and flowers are solid, faceted
// and vertex-coloured; crowns, pine boughs and scrub are cards cut from the plants' atlas (art-src/plants), lit as one
// ball so a crown reads as a soft mass rather than as flat cards. All are batched across tiles (createFlora) by how far
// each plant is, not which tile it is on: within about 110 m the plants themselves, a draw per kind and part, of which
// the nearest cast shadows; past that one draw of pictures of them, taken from eight sides at load (takePictures), so
// forests line the hills out to the fog for two triangles a tree.
import * as THREE from 'three/webgpu';
import { Fn, atan, attribute, cameraPosition, cameraViewMatrix, dFdx, dFdy, dot, float, floor, fract, log2, max, mix, mod, normalLocal, normalViewGeometry, normalWorldGeometry, positionLocal, positionWorld, property, select, sin, smoothstep, sqrt, step, texture, time, uniform, uniformArray, uv, varying, vec2, vec3, vec4, vertexColor } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROCK as ROCK_MAP, readGround } from './groundmaps.ts';
import { mirrorable } from './mirror.ts';
import { ROCK as STONE_COLOUR } from './terrain.ts';
import { autumn, winter } from './weather.ts';
import { BANANA, BANYAN, BROOM, BUSH, CACTUS, CHUNK, CYPRESS, DAISY, FERN, GRASS, GULMOHAR, KAPOK, LAVENDER, LEAFY, MANGROVE, OLIVE, PALM, PINE, POPPY, REED, ROCK, STONE, TREE, TREEFERN } from './world/chunk.ts';
import { mulberry32 } from './world/hash.ts';

/**
 * The plants' atlas (art-src/plants/README.md): red is detail (0.5 for 1), green the cut-out mask. Data, not colour;
 * row 0 at v = 0.
 */
export const foliage = new THREE.Texture();
foliage.flipY = false;
foliage.anisotropy = 4;
const sheet = new Image();
sheet.src = '/plants/foliage.png';
/** Resolves once the atlas is in. */
export const foliageReady = sheet.decode().then(() => {
  foliage.image = sheet;
  foliage.needsUpdate = true;
});
/** An atlas cell: u, v, width, height in uv. */
type Cell = readonly [number, number, number, number];
const LEAVES: Cell = [0, 0, 0.5, 0.5];
const FIR: Cell = [0.5, 0, 0.5, 0.5];
const BARK: Cell = [0, 0.75, 0.25, 0.25];
const PLAIN: Cell = [0.25, 0.75, 0.25, 0.25];
const SCRUB: Cell = [0.5, 0.75, 0.5, 0.25];
const CREEPER: Cell = [0, 0.5, 0.25, 0.25];

/**
 * A primitive turned (`tilt`, about z), scaled and moved into place, then painted, ready to merge. `lumpy` pushes its
 * vertices in and out for an organic outline; it darkens toward its base, a cheap ambient occlusion. Faces stay flat.
 * `leafy` parts turn with the seasons. With a `cell`, its uv is moved into that cell of the plants' atlas.
 */
export function piece(g: THREE.BufferGeometry, hex: number, x: number, y: number, z: number, scale = [1, 1, 1], lumpy = 0, tilt = 0, leafy = 0, cell: Cell | null = null) {
  const out = (g.index ? g.toNonIndexed() : g).scale(scale[0], scale[1], scale[2]).rotateZ(tilt).translate(x, y, z);
  const p = out.getAttribute('position');
  out.computeBoundingBox();
  const { min, max } = out.boundingBox!;
  const c = new THREE.Color(hex);
  const colours = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const [px, py, pz] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 + lumpy * Math.sin(px * 2.9 + py * 1.7) * Math.cos(pz * 2.3 - py * 2.1); // same point, same push: no cracks
    p.setXYZ(i, x + (px - x) * k, y + (py - y) * k, z + (pz - z) * k);
    const shade = 0.6 + (0.4 * (py - min.y)) / (max.y - min.y || 1);
    colours.set([c.r * shade, c.g * shade, c.b * shade], i * 3);
  }
  out.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  out.setAttribute('leafy', new THREE.BufferAttribute(new Float32Array(p.count).fill(leafy), 1));
  if (cell) {
    const from = out.getAttribute('uv');
    const to = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const [u, v] = cell === PLAIN || !from ? [0.5, 0.5] : [from.getX(i), from.getY(i)];
      to.set([cell[0] + u * cell[2], cell[1] + (1 - v) * cell[3]], i * 2);
    }
    out.setAttribute('uv', new THREE.BufferAttribute(to, 2));
  }
  out.computeVertexNormals();
  return out;
}
/** uv for `n` vertices, all on the atlas's plain cell. */
const plainUv = (n: number) => new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => (i % 2 ? 0.875 : 0.375)), 2);
/** A solid part of a plant: painted, its uv on the atlas's plain cell (or `cell`, for bark). */
const solid = (g: THREE.BufferGeometry, hex: number, x: number, y: number, z: number, scale = [1, 1, 1], lumpy = 0, tilt = 0, leafy = 0, cell: Cell = PLAIN) =>
  piece(g, hex, x, y, z, scale, lumpy, tilt, leafy, cell);
const blob = (r: number) => new THREE.IcosahedronGeometry(r, 0);

// ---------- cards

type V = THREE.Vector3;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
interface Cards {
  pos: number[];
  nor: number[];
  col: number[];
  uv: number[];
  leafy: number[];
}
const cardSet = (): Cards => ({ pos: [], nor: [], col: [], uv: [], leafy: [] });
/**
 * A card in `cell`: the cell's foot at `foot`, running `len` m along `along` and `w` m wide across `across`. Its normals
 * point away from `ball`, so the cards of one crown are lit as one round mass; `shade(y)` darkens it toward the base.
 */
function card(c: Cards, foot: V, along: V, across: V, len: number, w: number, cell: Cell, hex: number, ball: V, leafy: number, shade: (y: number) => number) {
  const col = new THREE.Color(hex);
  const corner = (a: number, l: number) => foot.clone().addScaledVector(across, a * w).addScaledVector(along, l * len);
  const quad: [number, number][] = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]];
  for (const i of [0, 1, 2, 0, 2, 3]) {
    const [a, l] = quad[i];
    const p = corner(a, l);
    const n = p.clone().sub(ball).normalize();
    const s = shade(p.y);
    c.pos.push(p.x, p.y, p.z);
    c.nor.push(n.x, n.y, n.z);
    c.col.push(col.r * s, col.g * s, col.b * s);
    c.uv.push(cell[0] + (a + 0.5) * cell[2], cell[1] + (1 - l) * cell[3]);
    c.leafy.push(leafy);
  }
}
function cardGeometry(c: Cards) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(c.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c.col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(c.uv, 2));
  g.setAttribute('leafy', new THREE.Float32BufferAttribute(c.leafy, 1));
  return g;
}
const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Darker toward the foot of what spans `low` to `high` m. */
const under = (low: number, high: number, dark = 0.5) => (y: number) => dark + (1 - dark) * ease(low, high, y);

/** A leafy crown: `n` cards in a ball of radius r at (x, y, z), squashed by `sy`, facing every way. */
function crown(c: Cards, rnd: () => number, x: number, y: number, z: number, r: number, sy: number, n: number, cell: Cell, hex: number, leafy: number, shade: (y: number) => number) {
  const ball = v3(x, y - r * 0.3, z); // lit from a little below the middle: the top catches the sky
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const d = r * (0.35 + 0.45 * rnd());
    const s = Math.sqrt(1 - u * u);
    const centre = v3(x + s * Math.cos(a) * d, y + u * d * sy, z + s * Math.sin(a) * d);
    const [yaw, tilt, roll] = [rnd() * Math.PI * 2, (rnd() - 0.5) * 1.3, rnd() * Math.PI * 2];
    const facing = v3(-Math.sin(yaw), 0, Math.cos(yaw));
    const across0 = v3(Math.cos(yaw), 0, Math.sin(yaw));
    const along0 = v3(0, Math.cos(tilt), 0).addScaledVector(facing, Math.sin(tilt));
    const along = along0.clone().multiplyScalar(Math.cos(roll)).addScaledVector(across0, Math.sin(roll));
    const across = across0.clone().multiplyScalar(Math.cos(roll)).addScaledVector(along0, -Math.sin(roll));
    const size = r * (0.85 + 0.35 * rnd());
    card(c, centre.addScaledVector(along, -size / 2), along, across, size, size * (cell[2] / cell[3]), cell, hex, ball, leafy, shade);
  }
}

/**
 * Fir boughs: `tiers` rings of them out from the trunk between heights y0 and y1, radius r0 to r1, drooping low down and
 * reaching up near the top, no two alike; and a leader to finish the tip.
 */
function boughs(c: Cards, rnd: () => number, tiers: number, y0: number, y1: number, r0: number, r1: number, hex: number, shade: (y: number) => number) {
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1);
    const y = y0 + (y1 - y0) * f;
    const r = r0 + (r1 - r0) * f ** 0.9;
    const k = Math.round(7 - 3 * f);
    for (let i = 0; i < k; i++) {
      const a = ((i + rnd() * 0.6) / k) * Math.PI * 2 + t * 0.7;
      const out = v3(Math.cos(a), 0, Math.sin(a));
      const roll = (rnd() - 0.5) * 0.7; // turned a little about its own length, so none is edge on from every side
      const along = out.clone().add(v3(0, 0.25 * f - 0.5 + rnd() * 0.25, 0)).normalize();
      const across = v3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(Math.cos(roll)).add(v3(0, Math.sin(roll), 0));
      const len = r * (0.85 + rnd() * 0.35);
      card(c, out.clone().multiplyScalar(0.05).add(v3(0, y + 0.25 + rnd() * 0.2, 0)), along, across, len, len * 1.05, FIR, hex, v3(0, y - 1.2, 0), 0, shade);
    }
  }
  for (const a of [0.4, 1.97]) card(c, v3(0, y1 - 0.5, 0), v3(0, 1, 0), v3(Math.cos(a), 0, Math.sin(a)), 1.7, 1.5, FIR, hex, v3(0, y1 - 1.5, 0), 0, shade);
}

// ---------- the shapes: a solid part and a part of cards per kind

const BARK_HEX = 0x51453a;
const OLIVE_BARK = 0x6b5a48;
const CYPRESS_PROFILE = [[0, 0], [0.5, 0.25], [0.8, 1.5], [0.9, 3.2], [0.8, 5.5], [0.55, 8], [0.25, 10], [0, 11]];
const cypressRadius = (h: number) => {
  for (let i = 1; i < CYPRESS_PROFILE.length; i++) {
    const [[r0, h0], [r1, h1]] = [CYPRESS_PROFILE[i - 1], CYPRESS_PROFILE[i]];
    if (h <= h1) return r0 + ((r1 - r0) * (h - h0)) / (h1 - h0);
  }
  return 0;
};

/** A tuft of grass: thin blades leaning out, each drawn from both sides, dark at the root and golden at the tip. */
function tuft(blades: number, height: number, root: number, tip: number) {
  const pos: number[] = [];
  const col: number[] = [];
  const [cr, ct] = [new THREE.Color(root), new THREE.Color(tip)];
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + (b % 3) * 0.7;
    const [ox, oz] = [Math.cos(a) * 0.06, Math.sin(a) * 0.06];
    const [wx, wz] = [-Math.sin(a) * 0.035, Math.cos(a) * 0.035]; // half the blade's width
    const tall = height * (0.75 + ((b * 37) % 10) / 40);
    const tri = [[ox - wx, 0, oz - wz], [ox + wx, 0, oz + wz], [ox + Math.cos(a) * 0.35 * tall, tall, oz + Math.sin(a) * 0.35 * tall]];
    for (const order of [[0, 1, 2], [1, 0, 2]]) {
      for (const i of order) {
        pos.push(...tri[i]);
        const c = i === 2 ? ct : cr;
        col.push(c.r, c.g, c.b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('leafy', new THREE.BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1));
  g.setAttribute('uv', plainUv(pos.length / 3));
  g.computeVertexNormals();
  return g;
}

type Shapes = Record<number, { solid: THREE.BufferGeometry | null; cards: THREE.BufferGeometry | null }>;
function shapes(): Shapes {
  const tree = cardSet();
  {
    const rnd = mulberry32(1);
    const shade = under(2.6, 6.6, 0.45);
    for (const [x, y, z, r, hex] of [[0, 4.4, 0, 2.3, 0x3f6b2a], [1.1, 5.2, 0.5, 1.6, 0x4a7a31], [-1, 5, -0.6, 1.4, 0x456f2c]]) crown(tree, rnd, x, y, z, r, 0.85, Math.round(r * 9), LEAVES, hex, 1, shade);
  }
  const pine = cardSet();
  // Its body: whole firs cut from the bough itself, which has a fir's outline, crossed and dark; the boughs stand out from it.
  for (const a of [0.2, 1.25, 2.3]) card(pine, v3(0, 0.7, 0), v3(0, 1, 0), v3(Math.cos(a), 0, Math.sin(a)), 7.2, 4.6, FIR, 0x2a4322, v3(0, 2, 0), 0, under(0.4, 8, 0.6));
  boughs(pine, mulberry32(2), 11, 1.2, 7.1, 2.1, 0.6, 0x456839, under(0.4, 8, 0.5));
  const cypress = cardSet();
  {
    const rnd = mulberry32(3);
    const shade = under(0.5, 11, 0.55);
    for (let i = 0; i < 34; i++) {
      const h = 0.9 + (i / 34) * 9.6;
      const r = cypressRadius(h);
      const a = i * 2.39996 + rnd() * 0.3;
      const out = v3(Math.cos(a), 0, Math.sin(a));
      const along = v3(0, 1, 0).addScaledVector(out, 0.35).normalize();
      card(cypress, out.clone().multiplyScalar(r * 0.55).add(v3(0, h - 0.7, 0)), along, v3(-Math.sin(a), 0, Math.cos(a)), 1.6, Math.max(0.7, r * 1.4), FIR, 0x2c4526, v3(0, h - 0.5, 0), 0, shade);
    }
  }
  const olive = cardSet();
  {
    const rnd = mulberry32(4);
    const shade = under(2, 4.6, 0.5);
    for (const [x, y, z, r] of [[0.6, 3.2, 0.2, 1.3], [-0.8, 3, -0.4, 1.1], [0.1, 3.7, -0.7, 1.2], [-0.3, 3.5, 0.9, 1], [1.2, 2.8, -0.6, 0.9]]) crown(olive, rnd, x, y, z, r, 0.75, 8, LEAVES, 0x7d8c5c, 0, shade);
  }
  const bush = cardSet();
  {
    const rnd = mulberry32(5);
    const shade = under(-0.4, 0.9, 0.6);
    const ball = v3(0, -0.6, 0);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rnd() * 0.4;
      const out = v3(Math.cos(a), 0, Math.sin(a));
      const tall = 1.05 + rnd() * 0.35;
      card(bush, out.clone().multiplyScalar(0.25).add(v3(0, -0.25, 0)), v3(0, 1, 0).addScaledVector(out, 0.45).normalize(), v3(-Math.sin(a), 0, Math.cos(a)), tall, tall * 1.5, SCRUB, 0x66793f, ball, 1, shade);
    }
    for (const a of [0.3, 1.9]) card(bush, v3(0, -0.25, 0), v3(0, 1, 0), v3(Math.cos(a), 0, Math.sin(a)), 1.5, 2, SCRUB, 0x66793f, ball, 1, shade);
  }
  return {
    [TREE]: {
      solid: mergeGeometries([
        solid(new THREE.CylinderGeometry(0.18, 0.3, 3.6, 7), BARK_HEX, 0, 1.8, 0, [1, 1, 1], 0, 0, 0, BARK),
        solid(new THREE.CylinderGeometry(0.06, 0.12, 2, 5), BARK_HEX, 0.55, 3.9, 0.2, [1, 1, 1], 0, -0.6, 0, BARK),
        solid(blob(1.4), 0x2c4a1e, 0, 4.5, 0, [1, 0.8, 1], 0.1, 0, 1),
        solid(blob(0.9), 0x2f4f20, 1, 5.1, 0.4, [1, 1, 1], 0.1, 0, 1),
      ]),
      cards: cardGeometry(tree),
    },
    [PINE]: {
      solid: mergeGeometries([
        solid(new THREE.CylinderGeometry(0.04, 0.22, 7, 6), BARK_HEX, 0, 3.5, 0, [1, 1, 1], 0, 0, 0, BARK),
        solid(new THREE.ConeGeometry(0.3, 5.2, 5), 0x1f3519, 0, 4.2, 0), // so no sky shows down its middle
      ]),
      cards: cardGeometry(pine),
    },
    // Tall dark flames, the coast's signature.
    [CYPRESS]: {
      solid: mergeGeometries([
        solid(new THREE.CylinderGeometry(0.12, 0.2, 1.2, 5), BARK_HEX, 0, 0.6, 0, [1, 1, 1], 0, 0, 0, BARK),
        solid(new THREE.LatheGeometry(CYPRESS_PROFILE.map(([r, h]) => new THREE.Vector2(r * 0.7, h)), 7), 0x1f331b, 0, 0.5, 0),
      ]),
      cards: cardGeometry(cypress),
    },
    // A short forked trunk under a loose, silvery canopy.
    [OLIVE]: {
      solid: mergeGeometries([
        solid(new THREE.CylinderGeometry(0.14, 0.28, 2.2, 6), OLIVE_BARK, 0.15, 1.1, 0, [1, 1, 1], 0, 0.22, 0, BARK),
        solid(new THREE.CylinderGeometry(0.08, 0.15, 1.7, 5), OLIVE_BARK, -0.25, 2.3, 0.1, [1, 1, 1], 0, -0.5, 0, BARK),
        solid(blob(0.8), 0x4f5a3a, 0.2, 3.2, 0, [1.4, 0.7, 1.2], 0.1),
      ]),
      cards: cardGeometry(olive),
    },
    // Scrub: a low mound of small leaves round a dark core.
    [BUSH]: { solid: solid(blob(0.42), 0x3a4a24, 0, 0.3, 0, [1.3, 1, 1.3], 0.15, 0, 1), cards: cardGeometry(bush) },
    // Ground cover by the road: dry grass, yellow broom, lavender.
    [GRASS]: { solid: tuft(9, 0.6, 0x5d6b2c, 0xc2ad5c), cards: null },
    [BROOM]: { solid: stems(46, 0.62, 0.34, [0x55692c, 0x64793a], [0xe8c22a, 0xf2d24a], 5, 70), cards: null },
    [LAVENDER]: { solid: stems(38, 0.5, 0.26, [0x76836a, 0x68775c], [0x8a6bc4, 0x7658ad], 3, 71), cards: null },
    [CACTUS]: { solid: saguaro(), cards: null },
    [ROCK]: { solid: mergeGeometries([boulder(1, 2, 72, [1.3, 0.85, 1], 0, 0.3, 0), boulder(0.55, 1, 73, [1, 0.8, 1.1], 1.1, 0.12, 0.4)]), cards: null },
  };
}

/** A boulder: a ball with flats cut into it and its edges worn round, textured by the rock material. */
function boulder(r: number, detail: number, seed: number, scale: number[], x: number, y: number, z: number) {
  const rnd = mulberry32(seed);
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('uv').deleteAttribute('normal'));
  const flats = Array.from({ length: 11 }, () => ({ n: v3(rnd() * 2 - 1, rnd() * 1.6 - 0.8, rnd() * 2 - 1).normalize(), at: 0.62 + rnd() * 0.3 }));
  const p = g.getAttribute('position');
  const v = v3(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const { n, at } of flats) {
      const over = v.dot(n) - at;
      if (over > 0) v.addScaledVector(n, -over * 0.92); // not quite flat
    }
    v.multiplyScalar(1 + 0.05 * Math.sin(v.x * 5 + v.y * 3.1) * Math.cos(v.z * 4.3 - v.y * 2.7));
    p.setXYZ(i, v.x * r * scale[0] + x, v.y * r * scale[1] + y, v.z * r * scale[2] + z);
  }
  g.computeVertexNormals();
  const col = new Float32Array(p.count * 3);
  const shade = under(y - r * scale[1] * 0.6, y + r * scale[1] * 0.4, 0.55); // darker toward the ground
  for (let i = 0; i < p.count; i++) col.set(STONE_COLOUR.map((c) => c * shade(p.getY(i))), i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('leafy', new THREE.BufferAttribute(new Float32Array(p.count), 1));
  g.setAttribute('uv', plainUv(p.count));
  return g.toNonIndexed();
}
/** A clump of upright stems with flowers up their tops: broom, lavender. */
function stems(count: number, height: number, spread: number, greens: number[], petals: number[], blooms: number, seed: number) {
  const rnd = mulberry32(seed);
  const tris: [V, V, V, number][] = [];
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996;
    const d = Math.sqrt((i + 0.5) / count);
    const out = v3(Math.cos(a), 0, Math.sin(a));
    const side = v3(-Math.sin(a), 0, Math.cos(a));
    const foot = out.clone().multiplyScalar(d * spread * 0.45).add(v3(0, -0.12, 0));
    const tip = out.clone().multiplyScalar(d * spread * (1.3 + rnd() * 0.5)).add(v3(0, height * (1.05 - 0.45 * d * d) * (0.8 + rnd() * 0.35), 0));
    tris.push([foot.clone().addScaledVector(side, 0.016), foot.clone().addScaledVector(side, -0.016), tip, greens[i % greens.length]]);
    for (let k = 0; k < blooms; k++) {
      const at = foot.clone().lerp(tip, 0.62 + (0.4 * (k + rnd())) / blooms);
      const u = rnd() * Math.PI * 2;
      const e = v3(Math.cos(u), 0.3, Math.sin(u)).multiplyScalar(0.032);
      tris.push([at.clone().sub(e), at.clone().add(e), at.clone().add(v3(e.z * 0.5, 0.055, -e.x * 0.5)), petals[k % petals.length]]);
    }
  }
  return leaves(tris, 0.3);
}
/** A saguaro: ribbed columns, two arms turning up. */
function saguaro() {
  const [light, dark] = [new THREE.Color(0x7c9a58), new THREE.Color(0x2f4d27)];
  const limb = (path: V[], r: number, ribs: number, rings: number) => {
    const curve = new THREE.CatmullRomCurve3(path);
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const across = v3(0, 0, 1);
    for (let i = 0; i <= rings; i++) {
      const t = i < rings - 1 ? (i / (rings - 2)) * 0.86 : i < rings ? 0.95 : 1; // closer together where the top rounds off
      const along = curve.getTangent(t);
      const u = across.clone();
      const w = along.clone().cross(u).normalize();
      const at = curve.getPoint(t);
      const round = r * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.86) / 0.14) ** 2)) * (0.86 + 0.14 * Math.min(1, t * 5)); // a domed top
      for (let k = 0; k < ribs * 2; k++) {
        const a = (k / (ribs * 2)) * Math.PI * 2;
        const q = at.clone().addScaledVector(u, Math.cos(a) * round * (k % 2 ? 0.8 : 1)).addScaledVector(w, Math.sin(a) * round * (k % 2 ? 0.8 : 1));
        pos.push(q.x, q.y, q.z);
        const c = k % 2 ? dark : light;
        col.push(c.r, c.g, c.b);
        const [m, n] = [i * ribs * 2 + k, i * ribs * 2 + ((k + 1) % (ribs * 2))];
        if (i < rings) idx.push(m, m + ribs * 2, n, n, m + ribs * 2, n + ribs * 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    g.setAttribute('leafy', new THREE.BufferAttribute(new Float32Array(pos.length / 3), 1));
    g.setAttribute('uv', plainUv(pos.length / 3));
    return g.toNonIndexed();
  };
  return mergeGeometries([
    limb([v3(0, -0.3, 0), v3(0, 1.4, 0), v3(0.02, 3, 0), v3(0, 4.6, 0)], 0.32, 9, 6),
    limb([v3(0.1, 1.9, 0), v3(0.6, 1.95, 0.04), v3(0.92, 2.4, 0.06), v3(0.96, 3.6, 0.04)], 0.2, 6, 7),
    limb([v3(-0.1, 2.5, 0), v3(-0.52, 2.55, 0), v3(-0.78, 2.95, -0.04), v3(-0.8, 3.9, -0.02)], 0.18, 6, 7),
  ]);
}

// ---------- the small things underfoot (cover.ts): solid, as cut-out cards lying thick on the ground cost too much

/** Solid triangles, each with its colour, seen from both sides unless `one`; for what is made of leaves and blades. */
function leaves(tris: [V, V, V, number][], leafy: number) {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  for (const [a, b, d, hex] of tris) {
    const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
    if (n.y < 0) n.negate(); // leaves are lit from above whichever way they are wound
    c.setHex(hex);
    for (const order of [[a, b, d], [b, a, d]]) {
      for (const p of order) {
        pos.push(p.x, p.y, p.z);
        nor.push(n.x * 0.6, n.y * 0.6 + 0.4, n.z * 0.6);
        const s = 0.55 + 0.45 * Math.min(1, Math.max(0, p.y / 0.35)); // dark down among the stalks
        col.push(c.r * s, c.g * s, c.b * s);
      }
    }
  }
  const n = pos.length / 3;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('leafy', new THREE.BufferAttribute(new Float32Array(n).fill(leafy), 1));
  g.setAttribute('uv', plainUv(n));
  return g;
}
/** A fern 1.2 m across: fronds arching out from the middle, each a spine of leaflets shorter toward the tip. */
function fern() {
  const rnd = mulberry32(30);
  const tris: [V, V, V, number][] = [];
  for (let f = 0; f < 7; f++) {
    const a = (f / 7) * Math.PI * 2 + rnd() * 0.5;
    const out = v3(Math.cos(a), 0, Math.sin(a));
    const side = v3(-Math.sin(a), 0, Math.cos(a));
    const long = 0.55 + rnd() * 0.2;
    const at = (t: number) => out.clone().multiplyScalar(0.05 + long * t).add(v3(0, 0.05 + (0.95 * t - 0.78 * t * t) * (0.75 + 0.1 * f), 0));
    const hex = f % 2 ? 0x4f7a30 : 0x426b29;
    for (let k = 1; k <= 6; k++) {
      const t = k / 7;
      const w = 0.24 * Math.sin(Math.PI * (0.18 + 0.82 * t)) * (1.1 - 0.3 * t);
      for (const s of [-1, 1]) tris.push([at(t - 0.07), at(t + 0.07), at(t + 0.1).addScaledVector(side, w * s).add(v3(0, -0.03, 0)), hex]);
    }
    tris.push([at(0.84).addScaledVector(side, -0.035), at(0.84).addScaledVector(side, 0.035), at(1.02), hex]);
  }
  return leaves(tris, 0.5);
}
/** Broad leaves from the ground, 0.7 m tall: each two halves folded along its rib. */
function leafyPlant() {
  const rnd = mulberry32(31);
  const tris: [V, V, V, number][] = [];
  for (let f = 0; f < 9; f++) {
    const a = f * 2.39996 + rnd() * 0.4;
    const out = v3(Math.cos(a), 0, Math.sin(a));
    const side = v3(-Math.sin(a), 0, Math.cos(a));
    const [long, lift] = [0.5 + rnd() * 0.3, 0.25 + rnd() * 0.5];
    const foot = v3(0, 0.02, 0);
    const mid = out.clone().multiplyScalar(long * 0.55).add(v3(0, lift, 0));
    const tip = out.clone().multiplyScalar(long).add(v3(0, lift * 0.8, 0));
    const hex = [0x46702b, 0x3a6127, 0x557d35][f % 3];
    for (const s of [-1, 1]) {
      const edge = mid.clone().addScaledVector(side, 0.14 * s).add(v3(0, 0.05, 0));
      tris.push([foot, mid, edge, hex], [mid, tip, edge, hex]);
    }
  }
  return leaves(tris, 1);
}
/** A handful of flowers on stalks: petals round a middle. */
function flowers(petal: number, middle: number, r: number, height: number, stems: number, seed: number) {
  const rnd = mulberry32(seed);
  const tris: [V, V, V, number][] = [];
  for (let i = 0; i < stems; i++) {
    const a = i * 2.39996 + rnd();
    const d = 0.08 + 0.3 * Math.sqrt(rnd());
    const h = height * (0.65 + rnd() * 0.5);
    const foot = v3(Math.cos(a) * d, 0, Math.sin(a) * d);
    const head = foot.clone().add(v3(Math.cos(a) * 0.08, h, Math.sin(a) * 0.08));
    tris.push([foot.clone().add(v3(0.012, 0, 0)), foot.clone().add(v3(-0.012, 0, 0)), head, 0x5d7a35]);
    for (let p = 0; p < 5; p++) {
      const [u, w] = [(p / 5) * Math.PI * 2, ((p + 0.85) / 5) * Math.PI * 2];
      tris.push([head, head.clone().add(v3(Math.cos(u) * r, r * 0.35, Math.sin(u) * r)), head.clone().add(v3(Math.cos(w) * r, r * 0.35, Math.sin(w) * r)), petal]);
    }
    tris.push([head.clone().add(v3(-r * 0.3, r * 0.2, 0)), head.clone().add(v3(r * 0.3, r * 0.2, 0.01)), head.clone().add(v3(0, r * 0.2, r * 0.35)), middle]);
  }
  return leaves(tris, 0);
}
/** Reeds: tall thin blades and a few brown heads, for the water's edge. */
function reeds() {
  const rnd = mulberry32(33);
  const tris: [V, V, V, number][] = [];
  for (let i = 0; i < 14; i++) {
    const a = i * 2.39996;
    const d = 0.35 * Math.sqrt((i + 0.5) / 14);
    const h = 1.1 + rnd() * 0.8;
    const foot = v3(Math.cos(a) * d, -0.3, Math.sin(a) * d);
    const tip = foot.clone().add(v3(Math.cos(a) * 0.3, h + 0.3, Math.sin(a) * 0.3));
    const w = v3(-Math.sin(a + 0.6) * 0.022, 0, Math.cos(a + 0.6) * 0.022);
    tris.push([foot.clone().add(w), foot.clone().sub(w), tip, i % 3 ? 0x7d8a45 : 0x97965a]);
    if (i % 4 === 0) tris.push([tip.clone().add(v3(0.03, -0.32, 0)), tip.clone().add(v3(-0.03, -0.32, 0)), tip.clone().add(v3(0, 0.02, 0)), 0x5a3a22]);
  }
  return leaves(tris, 0);
}
/** A long leaf in leaflets, off `base` toward `out`, `long` m of it, rising and then drooping, `w` m to a side. */
function frond(tris: [V, V, V, number][], base: V, out: V, long: number, rise: number, droop: number, w: number, n: number, hex: number) {
  const side = v3(-out.z, 0, out.x);
  const at = (t: number) => base.clone().addScaledVector(out, long * t * (1 - 0.18 * t * t)).add(v3(0, rise * t - droop * t * t, 0));
  for (let k = 0; k < n; k++) {
    const t = 0.1 + (0.9 * k) / n;
    const wide = w * Math.sin(Math.PI * (0.2 + 0.75 * t));
    const step = 0.95 / n;
    for (const s of [-1, 1]) tris.push([at(t), at(t + step), at(t + step * 1.7).addScaledVector(side, wide * s).add(v3(0, -0.32 * wide, 0)), hex]);
  }
  tris.push([at(0).addScaledVector(side, -0.03), at(0).addScaledVector(side, 0.03), at(1), hex]);
}
/** The rainforest's plants: a giant on buttress roots hung with creepers, a palm, a tree fern and a banana. */
function rainforest(): Shapes {
  const rnd = mulberry32(50);
  const roots: [V, V, V, number][] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd() * 0.5;
    const [out, side] = [v3(Math.cos(a), 0, Math.sin(a)), v3(-Math.sin(a), 0, Math.cos(a))];
    const [reach, high] = [2 + rnd() * 1.1, 3 + rnd() * 1.6];
    const [foot, elbow, top] = [out.clone().multiplyScalar(reach).add(v3(0, -0.5, 0)), out.clone().multiplyScalar(0.55 + reach * 0.24).add(v3(0, high * 0.42, 0)), out.clone().multiplyScalar(0.6).add(v3(0, high, 0))];
    for (const s of [-1, 1]) {
      const thick = (p: V, m: number) => p.clone().addScaledVector(side, m * s);
      roots.push([thick(v3(0, -0.5, 0), 0.22), foot, thick(elbow, 0.1), 0x6d6250], [thick(v3(0, -0.5, 0), 0.22), thick(elbow, 0.1), thick(top, 0.12), 0x766b58]);
    }
  }
  const limb = (a: number, y: number, long: number, lean: number) =>
    solid(new THREE.CylinderGeometry(0.12, 0.34, long, 6).translate(0, long / 2, 0).rotateZ(-lean).rotateY(-a), 0x6f6453, 0, y, 0, [1, 1, 1], 0, 0, 0, BARK);
  const roof = cardSet();
  {
    const shade = under(14.5, 23.5, 0.42);
    crown(roof, rnd, 0, 22, 0, 4, 0.55, 9, LEAVES, 0x35602a, 0, shade);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd() * 0.5;
      const d = 4.9 + rnd() * 1.4;
      crown(roof, rnd, Math.cos(a) * d, 18.6 + rnd() * 2.4, Math.sin(a) * d, 3 + rnd() * 0.7, 0.55, 8, LEAVES, [0x2f5a24, 0x3b6c2c, 0x2a5222][i % 3], 0, shade);
    }
    for (let i = 0; i < 11; i++) {
      const [a, d, long] = [i * 2.39996 + rnd() * 0.5, 1.5 + rnd() * 5.5, 4 + rnd() * 6];
      card(roof, v3(Math.cos(a) * d, 18.4 - long, Math.sin(a) * d), v3(0, 1, 0), v3(-Math.sin(a + 0.7), 0, Math.cos(a + 0.7)), long, 1.7 + rnd(), CREEPER, 0x3a6428, v3(0, 12, 0), 0, under(8, 18, 0.7));
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4; // creepers up the trunk
      card(roof, v3(Math.cos(a) * 0.95, 2.2 + rnd() * 3, Math.sin(a) * 0.95), v3(-Math.cos(a) * 0.03, 1, -Math.sin(a) * 0.03), v3(-Math.sin(a), 0, Math.cos(a)), 7.5, 1.9, CREEPER, 0x35602a, v3(0, 5, 0), 0, () => 0.75);
    }
  }
  const palm: [V, V, V, number][] = [];
  const top = v3(1.25, 9.1, 0.3);
  for (let i = 0; i < 15; i++) {
    const a = i * 2.39996 + rnd() * 0.3;
    const old = i / 15; // the lower ones hang
    frond(palm, top, v3(Math.cos(a), 0, Math.sin(a)), 3.4 + rnd() * 0.7, 2.6 - 2.5 * old, 2.6 + 1.3 * old, 0.62, 9, i > 12 ? 0x8a7b42 : i % 2 ? 0x4c7c2c : 0x3f6b26);
  }
  const trunk = new THREE.CatmullRomCurve3([v3(0, -0.4, 0), v3(0.12, 2.5, 0.05), v3(0.55, 5.8, 0.15), top]);
  const tall: [V, V, V, number][] = [];
  for (let i = 0; i < 12; i++) {
    const a = i * 2.39996 + rnd() * 0.3;
    frond(tall, v3(0.1, 2.75, 0), v3(Math.cos(a), 0, Math.sin(a)), 2 + rnd() * 0.5, 1.5 - (0.9 * i) / 12, 1.7, 0.42, 9, i % 2 ? 0x4f8030 : 0x437129);
  }
  const banana: [V, V, V, number][] = [];
  for (const [x, z, size, n] of [[0, 0, 1, 7], [0.75, 0.35, 0.68, 5]]) {
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + x;
      const [out, side] = [v3(Math.cos(a), 0, Math.sin(a)), v3(-Math.sin(a), 0, Math.cos(a))];
      const [long, lift] = [(1.7 + rnd() * 0.6) * size, (1.9 - 0.13 * i) * size];
      const at = (t: number) => v3(x, 1.25 * size, z).addScaledVector(out, long * t * (0.45 + 0.55 * t)).add(v3(0, lift * t - 1.35 * size * t * t, 0));
      const hex = [0x5f9434, 0x4f8530, 0x6ba03a][i % 3];
      for (let k = 0; k < 4; k++) {
        const [t, u] = [0.16 + 0.21 * k, 0.16 + 0.21 * (k + 1)];
        const w = (q: number) => 0.36 * size * Math.sin(Math.PI * Math.min(1, q * 0.86 + 0.12));
        for (const s of [-1, 1]) {
          const edge = (q: number) => at(q).addScaledVector(side, w(q) * s).add(v3(0, 0.09 * size, 0));
          banana.push([at(t), at(u), edge(u), hex], [at(t), edge(u), edge(t), hex]);
        }
      }
    }
  }
  return {
    [KAPOK]: {
      solid: mergeGeometries([
        solid(new THREE.CylinderGeometry(0.5, 0.92, 18, 9), 0x776c59, 0, 8.6, 0, [1, 1, 1], 0.02, 0, 0, BARK),
        leaves(roots, 0),
        ...[0.3, 1.7, 2.9, 4.1, 5.3].map((a, i) => limb(a, 13.6 + (i % 3) * 1.1, 6.6, 0.95)),
        solid(blob(2.6), 0x21401a, 0, 20.6, 0, [1.5, 0.45, 1.5], 0.1),
      ]),
      cards: cardGeometry(roof),
    },
    [PALM]: { solid: mergeGeometries([solid(new THREE.TubeGeometry(trunk, 9, 0.17, 6), 0x85775f, 0, 0, 0, [1, 1, 1], 0, 0, 0, BARK), leaves(palm, 0)]), cards: null },
    [TREEFERN]: { solid: mergeGeometries([solid(new THREE.CylinderGeometry(0.11, 0.19, 3.1, 6), 0x3f3125, 0.05, 1.3, 0, [1, 1, 1], 0, -0.03, 0, BARK), leaves(tall, 0)]), cards: null },
    [BANANA]: { solid: mergeGeometries([solid(new THREE.CylinderGeometry(0.08, 0.15, 1.6, 6), 0x77803f, 0, 0.6, 0), solid(new THREE.CylinderGeometry(0.05, 0.1, 1.1, 6), 0x77803f, 0.75, 0.4, 0.35), leaves(banana, 0)]), cards: null },
  };
}

/** A stem from a to b, r0 thick at its foot and r1 at its top. */
function stem(a: V, b: V, r0: number, r1: number, hex: number, sides = 6) {
  const way = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r1, r0, way.length(), sides, 1, true).toNonIndexed();
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), way.clone().normalize()));
  const middle = a.clone().add(b).multiplyScalar(0.5);
  return solid(g, hex, middle.x, middle.y, middle.z, [1, 1, 1], 0, 0, 0, BARK);
}
/**
 * Wide trees: a banyan, whose hanging roots have come down and become props; a flame tree, a flat umbrella in flower;
 * and a mangrove, standing over the tide on its stilts.
 */
function spreading(): Shapes {
  const rnd = mulberry32(61);
  const round = (i: number, n: number, d: number, y: number, jitter = 0.4) => {
    const a = ((i + rnd() * jitter) / n) * Math.PI * 2;
    return v3(Math.cos(a) * d, y, Math.sin(a) * d);
  };
  // The banyan: 12 m high, 19 m across.
  const [figBark, figRoof] = [0x7b6f5e, cardSet()];
  const fig: THREE.BufferGeometry[] = [solid(new THREE.CylinderGeometry(0.75, 1.35, 5.2, 9), figBark, 0, 2.2, 0, [1, 1, 1], 0.05, 0, 0, BARK), solid(blob(2.2), 0x1f3a19, 0, 9.3, 0, [2.2, 0.5, 2.2], 0.1)];
  const figShade = under(4.5, 12.5, 0.4);
  for (let i = 0; i < 7; i++) {
    fig.push(stem(round(i, 7, 1.25, -0.4), round(i, 7, 0.62, 3.6 + rnd()), 0.34, 0.22, 0x6f6454)); // stems grown into the trunk
    const [elbow, tip] = [round(i, 7, 2.7, 5.4 + rnd() * 0.5), round(i, 7, 6.2 + rnd(), 7.2 + rnd() * 0.8)];
    fig.push(stem(v3(elbow.x * 0.18, 3.7, elbow.z * 0.18), elbow, 0.42, 0.3, figBark), stem(elbow, tip, 0.3, 0.13, figBark));
    const drop = elbow.clone().lerp(tip, 0.25 + rnd() * 0.5);
    fig.push(stem(v3(drop.x + rnd() * 0.3, -0.4, drop.z), drop, 0.1 + rnd() * 0.1, 0.06, 0x877a67, 5));
    if (i % 2) fig.push(stem(v3(tip.x, 2.4 + rnd() * 2, tip.z), tip.clone().setY(tip.y - 0.2), 0.015, 0.05, 0x877a67, 4)); // not down yet
    crown(figRoof, rnd, tip.x, tip.y + 1.1, tip.z, 3.5 + rnd() * 0.6, 0.58, 9, LEAVES, [0x3c6a2c, 0x33602a, 0x467632][i % 3], 0, figShade);
  }
  crown(figRoof, rnd, 0, 10, 0, 4.6, 0.55, 11, LEAVES, 0x3f6f2e, 0, figShade);
  for (let i = 0; i < 6; i++) card(figRoof, round(i, 6, 4 + rnd() * 2.4, 3.6 + rnd()), v3(0, 1, 0), round(i, 6, 1, 0), 3.4, 1.5, CREEPER, 0x7d7a55, v3(0, 7, 0), 0, () => 0.75); // roots in curtains
  // The flame tree: 8 m high, 12 m across.
  const flameRoof = cardSet();
  const flame: THREE.BufferGeometry[] = [stem(v3(0, -0.4, 0), v3(0.15, 3.1, 0), 0.34, 0.24, 0x7d7266, 8)];
  const flameShade = under(4.6, 8.4, 0.5);
  for (let i = 0; i < 6; i++) {
    const tip = round(i, 6, 3.4 + rnd() * 0.8, 6 + rnd() * 0.6);
    flame.push(stem(v3(0.15, 2.9, 0), tip, 0.2, 0.07, 0x7d7266, 5));
    crown(flameRoof, rnd, tip.x, tip.y + 0.7, tip.z, 2.5, 0.38, 5, LEAVES, 0x5b8a35, 0, flameShade);
    crown(flameRoof, rnd, tip.x, tip.y + 1.15, tip.z, 2.4, 0.3, 5, LEAVES, i % 2 ? 0xd9431c : 0xe2571f, 0, flameShade);
  }
  crown(flameRoof, rnd, 0, 7.6, 0, 2.9, 0.34, 7, LEAVES, 0xdd4a1d, 0, flameShade);
  crown(flameRoof, rnd, 0, 7, 0, 2.7, 0.34, 5, LEAVES, 0x557f33, 0, flameShade);
  // The mangrove: 5 m high.
  const tideRoof = cardSet();
  const tide: THREE.BufferGeometry[] = [stem(v3(0, 1.3, 0), v3(0.25, 3.6, 0.1), 0.17, 0.11, 0x5d5348)];
  for (let i = 0; i < 9; i++) {
    const [knee, foot] = [round(i, 9, 0.75, 1.15), round(i, 9, 1.5 + rnd() * 0.5, -1.2)];
    tide.push(stem(v3(0, 1.75 + rnd() * 0.4, 0), knee, 0.06, 0.05, 0x5d5348, 4), stem(foot, knee, 0.045, 0.05, 0x4f463c, 4));
  }
  for (let i = 0; i < 5; i++) {
    const p = round(i, 5, 1.2, 3.7 + rnd() * 0.6);
    crown(tideRoof, rnd, p.x, p.y, p.z, 1.5, 0.7, 6, LEAVES, [0x4a7234, 0x3d652d, 0x567d3a][i % 3], 0, under(2.4, 5.2, 0.45));
  }
  crown(tideRoof, rnd, 0.2, 4.7, 0, 1.5, 0.6, 6, LEAVES, 0x54803a, 0, under(2.4, 5.2, 0.45));
  return {
    [BANYAN]: { solid: mergeGeometries(fig), cards: cardGeometry(figRoof) },
    [GULMOHAR]: { solid: mergeGeometries(flame), cards: cardGeometry(flameRoof) },
    [MANGROVE]: { solid: mergeGeometries(tide), cards: cardGeometry(tideRoof) },
  };
}

const COVER: Shapes = {
  [FERN]: { solid: fern(), cards: null },
  [LEAFY]: { solid: leafyPlant(), cards: null },
  [DAISY]: { solid: flowers(0xf4f1e6, 0xe2b52a, 0.055, 0.3, 7, 40), cards: null },
  [POPPY]: { solid: flowers(0xc8321c, 0x241a18, 0.07, 0.42, 5, 41), cards: null },
  [REED]: { solid: reeds(), cards: null },
  [STONE]: { solid: boulder(1, 1, 74, [1.25, 0.6, 1], 0, 0.12, 0), cards: null },
};
const SHAPES: Shapes = { ...shapes(), ...rainforest(), ...spreading(), ...COVER };

// ---------- materials. Instances are placed by per-instance attributes rather than InstancedMesh: three.js builds
// shaders once per InstancedMesh (its cache key holds the object's uuid), which stalled every new chunk for ~50 ms.

/** Mipmaps average the mask toward grey, which would thin cut-outs with distance; push it back up by the mip level. */
function opaque(mask: THREE.Node<'float'>, at: THREE.Node<'vec2'>) {
  const texel = at.mul(1024);
  const mip = max(float(0), log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))).mul(0.5));
  return mask.mul(mip.mul(0.25).add(1));
}
/** The seasons on leafy parts: orange to red in autumn, each plant its own (`own`, 0–1), a dull brown in winter. */
const seasons = (leafy: THREE.Node<'float'>, own: THREE.Node<'float'>) =>
  mix(vec3(1), vec3(1.9, mix(0.55, 1.05, own), 0.3), autumn.mul(leafy)).mul(mix(vec3(1), vec3(1.05, 0.85, 0.62), winter.mul(leafy).mul(0.8)));

const solidMaterial = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9 });
const cardMaterial = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, alphaTest: 0.5 });
for (const [material, cut] of [[solidMaterial, false], [cardMaterial, true]] as const) {
  const at = attribute('iAt', 'vec4'); // x, y, z, scale
  const turn = attribute('iTurn', 'vec4'); // cos and sin of the yaw, shade, m from the camera at which it is gone (0: never)
  const yaw = (v: THREE.Node<'vec3'>) => vec3(v.x.mul(turn.x).add(v.z.mul(turn.y)), v.y, v.z.mul(turn.x).sub(v.x.mul(turn.y)));
  material.positionNode = Fn(() => {
    normalLocal.assign(yaw(normalLocal));
    // Wind: tops sway more than trunks (with height squared), each plant in its own time.
    const up = positionLocal.y.mul(0.1);
    const sway = sin(time.mul(1.7).add(at.x.mul(0.37)).add(at.z.mul(0.21))).mul(up.mul(up)).mul(0.1);
    const shown = select(turn.w.greaterThan(0), smoothstep(turn.w, turn.w.mul(0.8), at.xz.sub(cameraPosition.xz).length()), float(1));
    return yaw(positionLocal).add(vec3(sway, 0, sway.mul(0.6))).mul(at.w.mul(shown)).add(at.xyz);
  })();
  // A little variety (lighter and darker, warmer or cooler), the atlas's detail (bark, leaves), and the seasons.
  const map = texture(foliage, uv());
  const shade = vec3(turn.z.mul(1.03), turn.z, turn.z.mul(0.95));
  material.colorNode = vec4(shade.mul(seasons(attribute('leafy', 'float'), fract(turn.z.mul(7.3)))).mul(mix(float(1), map.r.mul(2), 1.2).max(0.1)), 1);
  if (cut) {
    material.normalNode = normalViewGeometry; // a crown's ball normals, not turned over on a card's back
    material.opacityNode = opaque(map.g, uv());
  }
}
// Boulders and stones: the ground's rock texture from the side each face looks to, on its place in the world, so no two
// are alike.
const rockMaterial = new THREE.MeshStandardNodeMaterial({ vertexColors: true });
rockMaterial.positionNode = solidMaterial.positionNode;
{
  const tilt = property('vec3', 'rockTilt');
  const dull = property('float', 'rockDull');
  rockMaterial.colorNode = Fn(() => {
    const up = normalWorldGeometry.toVar();
    const at = positionWorld.mul(2).toVar(); // finer than on a cliff; a power of two, for the origin's jumps
    const [dx, dy] = [at.dFdx().toVar(), at.dFdy().toVar()];
    const side = up.abs().toVar();
    const top = step(max(side.x, side.z), side.y).toVar();
    const east = step(side.z, side.x).toVar();
    const flat = (v: THREE.Node<'vec3'>) => mix(mix(v.xy, v.zy, east), v.xz, top);
    const r = readGround(ROCK_MAP, { uv: flat(at), dx: flat(dx), dy: flat(dy) }).toVar();
    dull.assign(r.w);
    tilt.assign(up.add(mix(mix(vec3(r.y, r.z, 0), vec3(0, r.z, r.y), east), vec3(r.y, 0, r.z), top)).normalize());
    const shade = attribute('iTurn', 'vec4').z;
    return vec3(shade).mul(mix(float(1), r.x, 1.25).max(0.1)); // of the vertex colours
  })();
  rockMaterial.roughnessNode = dull;
  rockMaterial.normalNode = cameraViewMatrix.mul(vec4(tilt, 0)).xyz.normalize();
}
const STONY = new Set([ROCK, STONE]);
const SHAPE = ['position', 'normal', 'color', 'leafy', 'uv'];

/** Collider for a plant of `kind` at scale s: trunks are cylinders, rocks balls; bushes have none. */
export function plantCollider(kind: number, s: number): { shape: 'cylinder' | 'ball'; size: number; lift: number } | null {
  if (kind === TREE || kind === PINE || kind === CYPRESS || kind === OLIVE || kind === CACTUS || kind === GULMOHAR || kind === MANGROVE) return { shape: 'cylinder', size: 0.3 * s, lift: 2 * s };
  if (kind === KAPOK || kind === BANYAN) return { shape: 'cylinder', size: 1.15 * s, lift: 2 * s };
  if (kind === PALM || kind === TREEFERN) return { shape: 'cylinder', size: 0.2 * s, lift: 2 * s };
  if (kind === ROCK) return { shape: 'ball', size: 0.9 * s, lift: 0.3 * s };
  return null;
}

/** Plants of one kind in one draw (its solid part) or two (its cards): `room` instances, `iAt` and `iTurn` shared. */
export function plantBatch(kind: number, room: number) {
  const at = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const turn = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const meshes: THREE.Mesh[] = [];
  for (const [shape, material] of [[SHAPES[kind].solid, STONY.has(kind) ? rockMaterial : solidMaterial], [SHAPES[kind].cards, cardMaterial]] as const) {
    if (!shape) continue;
    const geometry = new THREE.InstancedBufferGeometry();
    for (const name of SHAPE) geometry.setAttribute(name, shape.getAttribute(name));
    geometry.setAttribute('iAt', at);
    geometry.setAttribute('iTurn', turn);
    geometry.instanceCount = 0; // until it is filled (three's own default is endless)
    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false;
    mesh.frustumCulled = false; // all round the camera: some of the batch is in view
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = !SMALL.has(kind);
    mesh.receiveShadow = true;
    mesh.name = 'flora near'; // for devtools and benches
    meshes.push(mesh);
  }
  return { at, turn, room, meshes, count: 0 };
}
const SMALL = new Set([BANANA, TREEFERN, BUSH, GRASS, BROOM, LAVENDER, FERN, LEAFY, DAISY, POPPY, REED, STONE]); // many, small: their shadows cost more than they show

/** Free a batch's instances, not the shape it shares. */
function dropBatch(meshes: THREE.Mesh[]) {
  for (const m of meshes) {
    m.removeFromParent();
    for (const name of SHAPE) m.geometry.deleteAttribute(name);
    m.geometry.dispose();
  }
}

/** m from the camera within which a kind is drawn as itself. */
const REACH: Record<number, number> = { [TREE]: 120, [PINE]: 120, [CYPRESS]: 120, [OLIVE]: 120, [BUSH]: 74, [ROCK]: 90, [CACTUS]: 110, [KAPOK]: 140, [BANYAN]: 140, [GULMOHAR]: 120, [MANGROVE]: 110, [PALM]: 120, [TREEFERN]: 88, [BANANA]: 76, [GRASS]: 70, [BROOM]: 70, [LAVENDER]: 70 };
const SHADED = 78; // m from the camera within which a plant casts a shadow: the shadow map reaches 60 m from the car
const MOVED = 6; // m the camera goes before the plants near it are picked out again

// ---------- pictures: a kind seen from VIEWS sides, colour in one atlas, normal and `leafy` in another, a row a kind

const PICTURED = [TREE, PINE, CYPRESS, OLIVE, BUSH, ROCK, CACTUS, KAPOK, PALM, BANYAN, GULMOHAR, MANGROVE];
const VIEWS = 8;
const PX = 192; // a picture's side: a tree 110 m off is some 150 px tall on a 1620-line canvas
const PAD = 0.03; // of a cell left empty round a picture, so mipmaps do not bleed one into the next
const ROWS = PICTURED.length;
const rowOf = new Map(PICTURED.map((kind, row) => [kind, row]));
/** Per row: width, height, the foot's height (m at scale 1), and m from the camera where the picture takes over. */
const boxes = PICTURED.map((kind) => {
  let [r, lo, hi] = [0, Infinity, -Infinity];
  for (const g of [SHAPES[kind].solid, SHAPES[kind].cards]) {
    const p = g?.getAttribute('position');
    for (let i = 0; p && i < p.count; i++) {
      r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i)));
      lo = Math.min(lo, p.getY(i));
      hi = Math.max(hi, p.getY(i));
    }
  }
  return new THREE.Vector4(r * 2, hi - lo, lo, REACH[kind] - 20);
});
const atlas = () => new THREE.RenderTarget(VIEWS * PX, ROWS * PX, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
const [pictures, reliefs] = [atlas(), atlas()];

/** Take the pictures: every kind turned to each side, all in one grid under one flat camera. Once, when the plants' atlas is in. */
export function takePictures(renderer: THREE.WebGPURenderer) {
  const parts = PICTURED.flatMap((kind, row) =>
    Array.from({ length: VIEWS }, (_, view) =>
      [SHAPES[kind].solid, SHAPES[kind].cards].flatMap((shape, cut) => {
        if (!shape) return [];
        const g = shape.clone().rotateY((-view / VIEWS) * Math.PI * 2);
        const p = g.getAttribute('position');
        const box = boxes[row];
        const [w, h] = [1 - 2 * PAD, 1 - 2 * PAD];
        for (let i = 0; i < p.count; i++) p.setXYZ(i, view + 0.5 + (p.getX(i) / box.x) * w, row + PAD + ((p.getY(i) - box.z) / box.y) * h, p.getZ(i) / box.x);
        g.setAttribute('cut', new THREE.BufferAttribute(new Float32Array(p.count).fill(cut), 1));
        return [g];
      }),
    ).flat(),
  );
  const sheet = new THREE.Mesh(mergeGeometries(parts));
  sheet.frustumCulled = false;
  const scene = new THREE.Scene().add(sheet);
  const camera = new THREE.OrthographicCamera(0, VIEWS, ROWS, 0, 0, 4);
  camera.position.z = 2;
  const map = texture(foliage, uv());
  const mask = select(attribute('cut', 'float').greaterThan(0.5), opaque(map.g, uv()), float(1));
  const n = attribute('normal', 'vec3').normalize();
  const looks: [THREE.RenderTarget, THREE.Node<'vec3'>][] = [
    [pictures, sqrt(vertexColor().rgb.mul(mix(float(1), map.r.mul(2), 1.2).max(0.1)))], // as its square root: 8 bits go further in the darks
    [reliefs, vec3(n.xy.mul(0.5).add(0.5), attribute('leafy', 'float'))],
  ];
  const was = { target: renderer.getRenderTarget(), colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
  renderer.setClearColor(0x000000, 0); // nothing at all round the outline: a read divides by the coverage
  for (const [target, look] of looks) {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 });
    material.colorNode = look;
    material.opacityNode = mask;
    sheet.material = material;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    (renderer.backend as unknown as { generateMipmaps(of: THREE.Texture): void }).generateMipmaps(target.texture); // three's WebGL2 makes them before the samples are resolved: of nothing
    material.dispose();
  }
  renderer.setRenderTarget(was.target);
  renderer.setClearColor(was.colour, was.alpha);
  sheet.geometry.dispose();
}

/** The floating origin's world x, z less the point the pictures' positions are kept from (see createFlora). */
const pictureShift = uniform(new THREE.Vector2());
const pictureMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, alphaTest: 0.5 });
{
  const at = attribute('fAt', 'vec4'); // x, y, z, scale
  const own = attribute('fOwn', 'vec4'); // yaw (0–1 of a turn), shade, row / 255, a number of its own
  const row = own.z.mul(255).round();
  const box = uniformArray<'vec4'>(boxes, 'vec4').element(row.toInt());
  const foot = vec3(at.x.sub(pictureShift.x), at.y, at.z.sub(pictureShift.y));
  const off = cameraPosition.xz.sub(foot.xz);
  const d = off.length();
  const eye = off.div(d.max(0.01)); // toward the camera, on the level
  const right = vec3(eye.y, 0, eye.x.negate());
  const shown = varying(smoothstep(box.w, box.w.add(14), d)); // it gives way to the plant itself, a scatter of pixels at a time
  const p = positionLocal;
  pictureMaterial.positionNode = Fn(() => {
    const size = at.w.mul(step(box.w, d));
    return foot.add(right.mul(p.x.mul(box.x).mul(size))).add(vec3(0, box.z.add(p.y.mul(box.y)).mul(size), 0));
  })();
  // Which side is seen, and how far on toward the next: the two dissolve into each other as the camera goes round.
  const turn = varying(atan(eye.x, eye.y).div(Math.PI * 2).sub(own.x).add(2).mul(VIEWS));
  const seat = varying(vec2(row, own.w));
  const grain = (salt: number) => fract(sin(dot(floor(uv().mul(56)).add(seat.y.mul(91)), vec2(12.9898, 78.233 + salt))).mul(43758.5453));
  const view = mod(floor(turn).add(step(grain(0), smoothstep(0.3, 0.7, fract(turn)))), VIEWS);
  const spot = uv().mul(1 - 2 * PAD).add(PAD);
  const cell = vec2(view.add(spot.x).div(VIEWS), float(1).sub(seat.x.add(spot.y).div(ROWS)));
  const flat = vec2(spot.x.div(VIEWS), spot.y.negate().div(ROWS)); // no jump from side to side: its derivatives pick the mipmap
  // What a read averages in from outside the outline is black and clear: over its coverage, only the plant is left.
  const look = (t: THREE.Texture) => {
    const v = texture(t, cell).grad(dFdx(flat), dFdy(flat)).toVar();
    return vec4(v.rgb.div(v.a.max(0.02)), v.a);
  };
  const picture = look(pictures.texture).toVar();
  const relief = look(reliefs.texture).toVar();
  const texel = flat.mul(vec2(VIEWS * PX, ROWS * PX));
  const mip = max(float(0), log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))).mul(0.5));
  pictureMaterial.opacityNode = picture.a.mul(mip.mul(0.25).add(1)).mul(step(grain(7), shown));
  const shade = varying(own.y.mul(0.3).add(0.85));
  pictureMaterial.colorNode = picture.rgb.mul(picture.rgb).mul(vec3(shade.mul(1.03), shade, shade.mul(0.95))).mul(seasons(relief.b, fract(shade.mul(7.3))));
  const [r3, e3] = [varying(right), varying(vec3(eye.x, 0, eye.y))];
  const lean = relief.rg.mul(2).sub(1);
  const out = sqrt(float(1).sub(dot(lean, lean)).max(0.02));
  pictureMaterial.normalNode = cameraViewMatrix.mul(vec4(r3.mul(lean.x).add(vec3(0, lean.y, 0)).add(e3.mul(out)), 0)).xyz.normalize();
}
const CARD = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);

/** One draw of pictures, `room` of them at most. */
function pictureBatch(room: number) {
  const at = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const own = new THREE.InstancedBufferAttribute(new Uint8Array(room * 4), 4, true).setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.InstancedBufferGeometry();
  for (const name of ['position', 'uv', 'normal']) geometry.setAttribute(name, CARD.getAttribute(name));
  geometry.setIndex(CARD.getIndex());
  geometry.setAttribute('fAt', at);
  geometry.setAttribute('fOwn', own);
  geometry.instanceCount = 0;
  const mesh = new THREE.Mesh(geometry, pictureMaterial);
  mesh.frustumCulled = false; // out to the fog all round
  mesh.matrixAutoUpdate = false;
  mesh.name = 'flora far';
  return { at, own, room, mesh };
}
/** The plants among `records` that are pictured, as a picture batch's two arrays; x and z moved by (dx, dz). */
function pictureRecords(records: Float32Array, dx: number, dz: number) {
  let n = 0;
  for (let i = 5; i < records.length; i += 6) if (rowOf.has(records[i])) n++;
  const at = new Float32Array(n * 4);
  const own = new Uint8Array(n * 4);
  let k = 0;
  for (let i = 0; i < records.length; i += 6) {
    const row = rowOf.get(records[i + 5]);
    if (row === undefined) continue;
    const yaw = records[i + 4];
    at.set([records[i] + dx, records[i + 1], records[i + 2] + dz, records[i + 3]], k * 4);
    own.set([(yaw / (Math.PI * 2)) * 255, ((yaw * 7) % 1) * 255, row, ((yaw * 31) % 1) * 255], k * 4);
    k++;
  }
  return { at, own };
}

/** One of everything, for compiling the shaders before any plant is in sight. */
export function floraSamples(): { meshes: THREE.Mesh[]; dispose(): void } {
  const batches = [TREE, ROCK].map((kind) => plantBatch(kind, 1));
  for (const m of batches.flatMap((b) => b.meshes)) {
    (m.geometry as THREE.InstancedBufferGeometry).instanceCount = 1;
    m.visible = true;
  }
  const far = pictureBatch(1);
  far.mesh.geometry.instanceCount = 1;
  return {
    meshes: [...batches.flatMap((b) => b.meshes), far.mesh],
    dispose() {
      for (const b of batches) dropBatch(b.meshes);
      dropPictures(far.mesh);
    },
  };
}
function dropPictures(mesh: THREE.Mesh) {
  mesh.removeFromParent();
  for (const name of ['position', 'uv', 'normal']) mesh.geometry.deleteAttribute(name); // shared
  mesh.geometry.setIndex(null);
  mesh.geometry.dispose();
}

// ---------- batching

/**
 * Every tile's plants in a few draws. A tile hands in its records (x, y, z from its centre, scale, yaw, kind). As the
 * camera moves, the plants near it are picked out of the tiles round it, nearest first; every pictured plant is also in
 * the one draw of pictures, which shrinks to nothing where the plant itself stands. That draw is rebuilt at most twice a
 * second, when tiles came or went.
 */
export function createFlora(scene: THREE.Scene, origin: { x: number; z: number }) {
  interface Patch {
    x: number;
    z: number;
    records: Float32Array;
    pictures: ReturnType<typeof pictureRecords>;
  }
  const tiles = new Map<string, Patch>();
  const near = new Map<number, ReturnType<typeof plantBatch>>();
  let far = pictureBatch(16384);
  scene.add(mirrorable(far.mesh));
  // Pictures' positions are kept from a fixed point near the car (float32 holds half a millimetre 4 km off), so the
  // origin's jumps only change a uniform.
  const from = { x: origin.x, z: origin.z };
  let picturesStale = false;
  let picturesAt = -Infinity;
  let picked = { x: Infinity, z: Infinity }; // the camera's world place when the near plants were last picked
  const lists = new Map<number, number[]>(); // per kind: distance², x, y, z (local), scale, yaw per plant

  /** The plants within reach of the camera at world (x, z), nearest first, into their batches. */
  function pick(x: number, z: number) {
    picked = { x, z };
    for (const l of lists.values()) l.length = 0;
    const span = CHUNK / 2 + 330;
    for (const t of tiles.values()) {
      if (Math.abs(t.x - x) > span || Math.abs(t.z - z) > span) continue;
      const r = t.records;
      const [cx, cz] = [x - t.x, z - t.z];
      for (let i = 0; i < r.length; i += 6) {
        const d = (r[i] - cx) ** 2 + (r[i + 2] - cz) ** 2;
        const reach = REACH[r[i + 5]];
        if (d > reach * reach) continue;
        let l = lists.get(r[i + 5]);
        if (!l) lists.set(r[i + 5], (l = []));
        l.push(d, r[i] + t.x - origin.x, r[i + 1], r[i + 2] + t.z - origin.z, r[i + 3], r[i + 4]);
      }
    }
    for (const [kind, l] of lists) {
      const n = l.length / 6;
      let batch = near.get(kind);
      if (!batch || batch.room < n) {
        if (batch) dropBatch(batch.meshes);
        batch = plantBatch(kind, Math.max(256, 2 ** Math.ceil(Math.log2(n + 1))));
        near.set(kind, batch);
        scene.add(...batch.meshes.map(mirrorable));
        const made = batch;
        // Only the nearest go into the shadow map: the list is in order, so its first few.
        for (const m of batch.meshes) {
          const g = m.geometry as THREE.InstancedBufferGeometry;
          m.onBeforeShadow = () => void (g.instanceCount = shaded.get(kind) ?? 0);
          m.onAfterShadow = () => void (g.instanceCount = made.count);
        }
      }
      const order = Array.from({ length: n }, (_, k) => k * 6).sort((a, b) => l[a] - l[b]);
      const [at, turn] = [batch.at.array, batch.turn.array];
      let cast = 0;
      order.forEach((i, k) => {
        const yaw = l[i + 5];
        at[k * 4] = l[i + 1];
        at[k * 4 + 1] = l[i + 2];
        at[k * 4 + 2] = l[i + 3];
        at[k * 4 + 3] = l[i + 4];
        turn[k * 4] = Math.cos(yaw);
        turn[k * 4 + 1] = Math.sin(yaw);
        turn[k * 4 + 2] = 0.85 + ((yaw * 7) % 1) * 0.3;
        turn[k * 4 + 3] = rowOf.has(kind) ? 0 : REACH[kind] - MOVED; // a pictured one gives way to its picture instead
        if (l[i] < SHADED * SHADED) cast++;
      });
      batch.count = n;
      shaded.set(kind, cast);
      for (const a of [batch.at, batch.turn]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * 4);
        a.needsUpdate = true;
      }
      for (const m of batch.meshes) {
        (m.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
        m.visible = n > 0;
      }
    }
  }
  const shaded = new Map<number, number>(); // per kind, how many of its nearest cast shadows

  /** Every pictured plant, the tiles nearest the camera first (what is behind them is then mostly hidden). */
  function developAll(x: number, z: number) {
    if (Math.hypot(from.x - origin.x, from.z - origin.z) > 4096) {
      Object.assign(from, origin);
      for (const t of tiles.values()) t.pictures = pictureRecords(t.records, t.x - from.x, t.z - from.z);
    }
    pictureShift.value.set(origin.x - from.x, origin.z - from.z);
    const order = [...tiles.values()].filter((t) => t.pictures.at.length > 0).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    const n = order.reduce((sum, t) => sum + t.pictures.at.length / 4, 0);
    if (far.room < n) {
      dropPictures(far.mesh);
      far = pictureBatch(2 ** Math.ceil(Math.log2(n)));
      scene.add(mirrorable(far.mesh));
    }
    let k = 0;
    for (const t of order) {
      far.at.array.set(t.pictures.at, k);
      far.own.array.set(t.pictures.own, k);
      k += t.pictures.at.length;
    }
    for (const a of [far.at, far.own]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, k);
      a.needsUpdate = true;
    }
    (far.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    far.mesh.visible = n > 0;
  }

  return {
    /** Tile `key`, centred on world (x, z): its plants. */
    set(key: string, x: number, z: number, records: Float32Array) {
      tiles.set(key, { x, z, records, pictures: pictureRecords(records, x - from.x, z - from.z) });
      picturesStale = true;
      if (Math.abs(x - picked.x) < CHUNK && Math.abs(z - picked.z) < CHUNK) picked.x = Infinity; // it is near: pick again
    },
    remove(key: string) {
      if (tiles.delete(key)) picturesStale = true;
    },
    /** The origin moved. */
    shift() {
      pictureShift.value.set(origin.x - from.x, origin.z - from.z);
      picked.x = Infinity;
    },
    /** Pick out and rebuild what changed, for a camera at world (x, z); `now` in ms. */
    update(now: number, x: number, z: number) {
      if (Math.hypot(x - picked.x, z - picked.z) > MOVED) pick(x, z);
      if (picturesStale && now - picturesAt > 500) {
        picturesStale = false;
        picturesAt = now;
        developAll(x, z);
      }
    },
  };
}
