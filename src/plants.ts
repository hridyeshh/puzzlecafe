// Trees, pines, cypresses, olives, bushes, rocks and ground cover. Trunks, rocks, cacti and flowers are solid, faceted
// and vertex-coloured; crowns, pine boughs and scrub are cards cut from the plants' atlas (art-src/plants), lit as one
// ball so a crown reads as a soft mass rather than as flat cards. All are batched across tiles (createFlora): a draw per
// kind and part for the tiles round the car, which cast shadows, another for the rest at full detail, and one draw of
// billboards for every tree on the far tiles, so forests line the hills out to the fog.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, dFdx, dFdy, dot, float, fract, log2, max, mix, normalLocal, normalViewGeometry, positionLocal, select, sin, smoothstep, texture, time, uv, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { autumn, winter } from './weather.ts';
import { BROOM, BUSH, CACTUS, CYPRESS, GRASS, LAVENDER, OLIVE, PINE, ROCK, TREE } from './world/chunk.ts';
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

/** Pine boughs: `tiers` rings of fir cards drooping out from the trunk between heights y0 and y1, radius r0 to r1. */
function boughs(c: Cards, rnd: () => number, tiers: number, y0: number, y1: number, r0: number, r1: number, hex: number, shade: (y: number) => number) {
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1);
    const y = y0 + (y1 - y0) * f;
    const r = r0 + (r1 - r0) * f;
    const k = Math.round(7 - 3 * f);
    for (let i = 0; i < k; i++) {
      const a = ((i + rnd() * 0.5) / k) * Math.PI * 2 + t * 0.7;
      const out = v3(Math.cos(a), 0, Math.sin(a));
      const across = v3(-Math.sin(a), 0, Math.cos(a));
      const along = out.clone().add(v3(0, -(0.4 + rnd() * 0.25), 0)).normalize();
      const len = r * (0.95 + rnd() * 0.2);
      card(c, out.clone().multiplyScalar(0.1).add(v3(0, y + 0.2, 0)), along, across, len, len * 0.95, FIR, hex, v3(0, y - 1.2, 0), 0, shade);
    }
  }
}

// ---------- the shapes: a solid part and a part of cards per kind

const BARK_HEX = 0x5a4030;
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
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 2).fill(0).map((_, i) => (i % 2 ? 0.875 : 0.375)), 2));
  g.computeVertexNormals();
  return g;
}

/** `count` small pieces scattered over a dome of radius r at height y, for flower heads. */
const dotted = (count: number, r: number, y: number, make: () => THREE.BufferGeometry, hex: number) =>
  Array.from({ length: count }, (_, i) => {
    const a = i * 2.39996; // golden angle
    const d = r * Math.sqrt((i + 0.5) / count);
    return solid(make(), hex, Math.cos(a) * d, y + (1 - d / r) * 0.12, Math.sin(a) * d);
  });

function shapes(): Record<number, { solid: THREE.BufferGeometry | null; cards: THREE.BufferGeometry | null }> {
  const tree = cardSet();
  {
    const rnd = mulberry32(1);
    const shade = under(2.6, 6.6, 0.45);
    for (const [x, y, z, r, hex] of [[0, 4.4, 0, 2.3, 0x3f6b2a], [1.1, 5.2, 0.5, 1.6, 0x4a7a31], [-1, 5, -0.6, 1.4, 0x456f2c]]) crown(tree, rnd, x, y, z, r, 0.85, Math.round(r * 7), LEAVES, hex, 1, shade);
  }
  const pine = cardSet();
  boughs(pine, mulberry32(2), 5, 1.7, 7.2, 2.3, 0.6, 0x34582f, under(1.2, 8, 0.5));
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
    const shade = under(0, 0.9, 0.5);
    const ball = v3(0, -0.2, 0);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rnd() * 0.4;
      const out = v3(Math.cos(a), 0, Math.sin(a));
      card(bush, out.clone().multiplyScalar(0.3).add(v3(0, -0.05, 0)), v3(0, 1, 0).addScaledVector(out, 0.55).normalize(), v3(-Math.sin(a), 0, Math.cos(a)), 0.85, 1.7, SCRUB, 0x5d6f3c, ball, 1, shade);
    }
    for (const a of [0.3, 1.9]) card(bush, v3(0, -0.05, 0), v3(0, 1, 0), v3(Math.cos(a), 0, Math.sin(a)), 0.95, 1.8, SCRUB, 0x5d6f3c, ball, 1, shade);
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
        solid(new THREE.CylinderGeometry(0.06, 0.24, 7.8, 6), BARK_HEX, 0, 3.9, 0, [1, 1, 1], 0, 0, 0, BARK),
        solid(new THREE.ConeGeometry(1.2, 5.6, 7), 0x203a1d, 0, 4.6, 0),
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
    [BUSH]: { solid: solid(blob(0.38), 0x2c3a1b, 0, 0.25, 0, [1.3, 0.7, 1.3], 0.15, 0, 1), cards: cardGeometry(bush) },
    // Ground cover by the road: dry grass, yellow broom, lavender.
    [GRASS]: { solid: tuft(9, 0.6, 0x5d6b2c, 0xc2ad5c), cards: null },
    [BROOM]: {
      solid: mergeGeometries([
        solid(new THREE.IcosahedronGeometry(0.45, 1), 0x5e7034, 0, 0.3, 0, [1.1, 0.75, 1.1], 0.15, 0, 1),
        ...dotted(14, 0.42, 0.5, () => new THREE.OctahedronGeometry(0.07, 0), 0xe8c22a), // 7 cm flowers: 8 triangles do
      ]),
      cards: null,
    },
    [LAVENDER]: {
      solid: mergeGeometries([
        solid(new THREE.IcosahedronGeometry(0.32, 1), 0x7d8a6a, 0, 0.2, 0, [1.1, 0.7, 1.1], 0.12),
        ...dotted(11, 0.3, 0.42, () => new THREE.ConeGeometry(0.035, 0.3, 4), 0x8a6bc4),
      ]),
      cards: null,
    },
    // A saguaro: a ribbed column with two arms.
    [CACTUS]: {
      solid: mergeGeometries([
        solid(new THREE.CylinderGeometry(0.28, 0.32, 4.2, 8), 0x4f7a3a, 0, 2.1, 0),
        solid(new THREE.SphereGeometry(0.28, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0x5b8744, 0, 4.2, 0),
        solid(new THREE.CylinderGeometry(0.18, 0.2, 0.9, 7), 0x4f7a3a, 0.55, 2.2, 0, [1, 1, 1], 0, Math.PI / 2),
        solid(new THREE.CylinderGeometry(0.18, 0.2, 1.4, 7), 0x5b8744, 0.95, 2.85, 0),
        solid(new THREE.CylinderGeometry(0.16, 0.18, 0.7, 7), 0x4f7a3a, -0.45, 2.9, 0, [1, 1, 1], 0, Math.PI / 2),
        solid(new THREE.CylinderGeometry(0.16, 0.18, 1.1, 7), 0x5b8744, -0.75, 3.4, 0),
      ]),
      cards: null,
    },
    // Pale limestone.
    [ROCK]: {
      solid: mergeGeometries([
        solid(new THREE.DodecahedronGeometry(1, 0), 0xb3a891, 0, 0.3, 0, [1.3, 0.8, 1], 0.12),
        solid(new THREE.DodecahedronGeometry(0.55, 0), 0xa59a84, 1.1, 0.1, 0.4, [1, 0.8, 1.1], 0.12),
      ]),
      cards: null,
    },
  };
}
const SHAPES = shapes();
const KINDS = [TREE, PINE, CYPRESS, OLIVE, BUSH, ROCK, CACTUS, GRASS, BROOM, LAVENDER];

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
  const turn = attribute('iTurn', 'vec3'); // cos and sin of the yaw, shade
  const yaw = (v: THREE.Node<'vec3'>) => vec3(v.x.mul(turn.x).add(v.z.mul(turn.y)), v.y, v.z.mul(turn.x).sub(v.x.mul(turn.y)));
  material.positionNode = Fn(() => {
    normalLocal.assign(yaw(normalLocal));
    // Wind: tops sway more than trunks (with height squared), each plant in its own time.
    const up = positionLocal.y.mul(0.1);
    const sway = sin(time.mul(1.7).add(at.x.mul(0.37)).add(at.z.mul(0.21))).mul(up.mul(up)).mul(0.1);
    return yaw(positionLocal).add(vec3(sway, 0, sway.mul(0.6))).mul(at.w).add(at.xyz);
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
const SHAPE = ['position', 'normal', 'color', 'leafy', 'uv'];

/** Collider for a plant of `kind` at scale s: trunks are cylinders, rocks balls; bushes have none. */
export function plantCollider(kind: number, s: number): { shape: 'cylinder' | 'ball'; size: number; lift: number } | null {
  if (kind === TREE || kind === PINE || kind === CYPRESS || kind === OLIVE || kind === CACTUS) return { shape: 'cylinder', size: 0.3 * s, lift: 2 * s };
  if (kind === ROCK) return { shape: 'ball', size: 0.9 * s, lift: 0.3 * s };
  return null;
}

/** Instanced meshes for plant records (x, y, z, scale, yaw, kind): a solid one and one of cards per kind present. */
export function plantMeshes(records: Float32Array, cast = true, kinds = KINDS): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  for (const kind of kinds) {
    let count = 0;
    for (let i = 5; i < records.length; i += 6) if (records[i] === kind) count++;
    if (count === 0) continue;
    const at = new Float32Array(count * 4);
    const turn = new Float32Array(count * 3);
    let n = 0;
    for (let i = 0; i < records.length; i += 6) {
      if (records[i + 5] !== kind) continue;
      const [x, y, z, scale, yaw] = records.subarray(i, i + 5);
      at.set([x, y, z, scale], n * 4);
      turn.set([Math.cos(yaw), Math.sin(yaw), 0.85 + ((yaw * 7) % 1) * 0.3], n * 3);
      n++;
    }
    const instances = [new THREE.InstancedBufferAttribute(at, 4), new THREE.InstancedBufferAttribute(turn, 3)];
    for (const [shape, material] of [[SHAPES[kind].solid, solidMaterial], [SHAPES[kind].cards, cardMaterial]] as const) {
      if (!shape) continue;
      const geometry = new THREE.InstancedBufferGeometry();
      for (const name of SHAPE) geometry.setAttribute(name, shape.getAttribute(name));
      geometry.setAttribute('iAt', instances[0]);
      geometry.setAttribute('iTurn', instances[1]);
      geometry.instanceCount = count;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false; // spread over many tiles: the batch is in view somewhere
      mesh.castShadow = cast && kind !== BUSH && kind !== GRASS && kind !== BROOM && kind !== LAVENDER; // many, small, costly
      mesh.receiveShadow = true;
      meshes.push(mesh);
    }
  }
  return meshes;
}

/** Free a mesh from plantMeshes or farMesh: its instance buffers, not the shape it shares. */
export function disposePlants(mesh: THREE.Mesh) {
  for (const name of SHAPE) if (mesh.geometry.getAttribute(name)) mesh.geometry.deleteAttribute(name);
  if (mesh.geometry.index === FAR_SHAPE.index) mesh.geometry.setIndex(null);
  mesh.geometry.dispose();
}

// ---------- far trees: one card each, turned to the camera, from the same atlas (a crown, or a fir branch, whose
// outline reads as a conifer from a kilometre off)

/** Per kind: width, height, how high the card starts (m at scale 1), its atlas cell's u, colour, leafy. */
const FAR: Record<number, [number, number, number, number, number, number]> = {
  [TREE]: [5.6, 5.4, 1.4, 0, 0x44702d, 1],
  [PINE]: [4.6, 7.6, 0.4, 0.5, 0x2f532c, 0],
  [CYPRESS]: [2.1, 10.6, 0.3, 0.5, 0x29422a, 0],
  [OLIVE]: [4.6, 3.6, 1.2, 0, 0x76855a, 0],
};
const farMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, side: THREE.DoubleSide, alphaTest: 0.5 });
{
  const at = attribute('fAt', 'vec4'); // x, y, z, scale
  const box = attribute('fBox', 'vec4'); // width, height, lift (m), the cell's u
  const tint = attribute('fTint', 'vec4'); // colour, leafy
  const p = positionLocal;
  const eye = cameraPosition.xz.sub(at.xz).normalize();
  const right = vec3(eye.y.negate(), 0, eye.x);
  farMaterial.positionNode = Fn(() => {
    normalLocal.assign(vec3(eye.x, 0, eye.y).mul(0.6).add(right.mul(p.x.mul(0.9))).add(vec3(0, p.y.mul(0.6).add(0.3), 0)).normalize());
    return at.xyz.add(right.mul(p.x.mul(box.x))).add(vec3(0, box.z.add(p.y.mul(box.y)), 0));
  })();
  farMaterial.normalNode = normalViewGeometry;
  const cell = vec2(box.w.add(uv().x.mul(0.5)), uv().y.oneMinus().mul(0.5));
  const map = texture(foliage, cell);
  farMaterial.colorNode = tint.xyz
    .mul(seasons(tint.w, fract(at.x.mul(0.37).add(at.z.mul(0.71)))))
    .mul(mix(float(1), map.r.mul(2), 1.2).max(0.1))
    .mul(uv().y.mul(0.45).add(0.55));
  // A conifer far off is a cone: a fir branch's own outline reads as a little cross. Its mask only roughens the edge.
  const cone = float(1).sub(uv().y).mul(0.95).add(0.05).sub(uv().x.sub(0.5).abs().mul(2));
  farMaterial.opacityNode = select(box.w.greaterThan(0.25), smoothstep(-0.08, 0.08, cone.add(map.g.sub(0.5).mul(0.25))), opaque(map.g, cell));
}
const FAR_SHAPE = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);

/** One draw of billboards for tree records (x, y, z, scale, yaw, kind); other kinds are left out. */
export function farMesh(records: Float32Array): THREE.Mesh | null {
  let count = 0;
  for (let i = 5; i < records.length; i += 6) if (records[i] in FAR) count++;
  if (count === 0) return null;
  const at = new Float32Array(count * 4);
  const box = new Float32Array(count * 4);
  const tint = new Float32Array(count * 4);
  const c = new THREE.Color();
  let n = 0;
  for (let i = 0; i < records.length; i += 6) {
    const look = FAR[records[i + 5]];
    if (!look) continue;
    const s = records[i + 3];
    const shade = 0.85 + ((records[i + 4] * 7) % 1) * 0.3;
    c.setHex(look[4]);
    at.set([records[i], records[i + 1], records[i + 2], s], n * 4);
    box.set([look[0] * s, look[1] * s, look[2] * s, look[3]], n * 4);
    tint.set([c.r * shade, c.g * shade, c.b * shade, look[5]], n * 4);
    n++;
  }
  const geometry = new THREE.InstancedBufferGeometry();
  for (const name of ['position', 'uv']) geometry.setAttribute(name, FAR_SHAPE.getAttribute(name));
  geometry.setIndex(FAR_SHAPE.getIndex());
  geometry.setAttribute('fAt', new THREE.InstancedBufferAttribute(at, 4));
  geometry.setAttribute('fBox', new THREE.InstancedBufferAttribute(box, 4));
  geometry.setAttribute('fTint', new THREE.InstancedBufferAttribute(tint, 4));
  geometry.instanceCount = count;
  const mesh = new THREE.Mesh(geometry, farMaterial);
  mesh.frustumCulled = false;
  return mesh;
}

// ---------- batching

/** Bands of tiles drawn together: the ones round the car (casting shadows), the rest at full detail (its trees as
 * billboards), the far ones (only their trees, as billboards). */
export const NEAR = 0;
export const REST = 1;
export const FAR_BAND = 2;

/**
 * Every tile's plants in a few draws. A tile hands in its records (x, y, z from its centre, scale, yaw, kind) and its
 * band; a band is rebuilt (at most twice a second for the far one, whose thousands of trees change as tiles stream)
 * when its tiles change or the origin moves.
 */
export function createFlora(scene: THREE.Scene, origin: { x: number; z: number }) {
  const tiles = new Map<string, { x: number; z: number; records: Float32Array; band: number }>();
  const meshes: THREE.Mesh[][] = [[], [], []];
  const dirty = [false, false, false];
  let farAt = 0;
  function rebuild(band: number) {
    for (const m of meshes[band]) {
      scene.remove(m);
      disposePlants(m);
    }
    let n = 0;
    for (const t of tiles.values()) if (t.band === band) n += t.records.length;
    const all = new Float32Array(n);
    let k = 0;
    for (const t of tiles.values()) {
      if (t.band !== band) continue;
      all.set(t.records, k);
      for (let i = k; i < k + t.records.length; i += 6) {
        all[i] += t.x - origin.x;
        all[i + 2] += t.z - origin.z;
      }
      k += t.records.length;
    }
    // Beyond the tiles round the car trees are billboards; there bushes and ground cover are under a pixel or two.
    const far = band === NEAR ? null : farMesh(all);
    meshes[band] = [...(band === NEAR ? plantMeshes(all) : band === REST ? plantMeshes(all, false, [ROCK, CACTUS]) : []), ...(far ? [far] : [])];
    for (const m of meshes[band]) {
      m.matrixAutoUpdate = false;
      m.name = `flora ${band}`; // for devtools and benches
      scene.add(m);
    }
  }
  return {
    /** Tile `key`, centred on world (x, z): its plants, in `band`. */
    set(key: string, x: number, z: number, records: Float32Array, band: number) {
      const old = tiles.get(key);
      if (old) dirty[old.band] = true;
      tiles.set(key, { x, z, records, band });
      dirty[band] = true;
    },
    /** Move tile `key` to `band`. */
    band(key: string, band: number) {
      const t = tiles.get(key);
      if (!t || t.band === band) return;
      dirty[t.band] = dirty[band] = true;
      t.band = band;
    },
    remove(key: string) {
      const t = tiles.get(key);
      if (!t) return;
      tiles.delete(key);
      dirty[t.band] = true;
    },
    /** The origin moved: every band is placed again. */
    shift() {
      dirty.fill(true);
    },
    /** Rebuild what changed; `now` in ms. */
    update(now: number) {
      for (let b = 0; b < 3; b++) {
        if (!dirty[b] || (b === FAR_BAND && now - farAt < 500)) continue;
        if (b === FAR_BAND) farAt = now;
        dirty[b] = false;
        rebuild(b);
      }
    },
  };
}
