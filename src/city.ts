// Prakashi as drawn. Its buildings: one box and one shader for all of them, instanced per tile like the village houses
// (see plants.ts for why not InstancedMesh): sandstone, ochre, brick, indigo-washed and soot-dark walls streaked with
// grime, arched windows, many lit at night, shop shutters on the ground floor, and a neon strip under the roof of some.
// Its props, likewise per tile: water tanks, wooden water towers, aerials and dishes on the roofs, neon blade signs over
// the streets, temple spires crowning the Art Deco towers, mandirs. Then its set pieces (createCityView): the black river
// and its floating lamps, the ghats, the barrages, temple spires in scaffolding, broadcast towers, and the light-forms
// turning in the sky.
import * as THREE from 'three/webgpu';
import {
  Fn,
  abs,
  attribute,
  color,
  cos,
  float,
  floor,
  fract,
  fwidth,
  hash,
  length,
  max,
  min,
  mix,
  mod,
  normalLocal,
  normalize,
  positionLocal,
  positionView,
  sin,
  smoothstep,
  step,
  texture,
  time,
  transformNormalToView,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl';
// @ts-expect-error: three ships no types for it
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { night, skyLight } from './daylight.ts';
import { Faces } from './deckwork.ts';
import { mirrorable, reflecting, ripples, water as reflective } from './mirror.ts';
import { noise2 } from './noise.ts';
import { RAPIER, addFixed, addWalls } from './physics.ts';
import { piece } from './plants.ts';
import { loadModel } from './props.ts';
import { AERIAL, BUNTING, type Blocks, CABLE, CANOPY, CROWN, DHABA, DISH, DOME, FLAGS, GARDEN, HUT, KINDS, LAMP, LAUNDRY, MANDIR, MANDIR_FOOT, MAST, PAD, PALACE, POLE, POOL, SCREEN, SIGN, STUPA, TANK, TOMB, TORAN, WATER_TOWER, WINDCATCHER } from './world/blocks.ts';
import { BLOCK, type City, DAM, GHAT, type Water, cityGround, plan, themeOf, urban, viaduct, waters } from './world/cities.ts';
import { mulberry32 } from './world/hash.ts';
import { skyway } from './world/skyway.ts';
import { addSkyway } from './skywayview.ts';

const SINK = 4; // m the walls reach below the ground, where a coarse tile's ground dips under a building's front
const FLOOR = 3.2; // m, as in world/blocks.ts
const BAY = 2.4; // m between windows

/** A box from y = 0 to 1 and x, z from -0.5 to 0.5, each face with its own normal: four walls, a roof, and the underside, which only shows under a pitched roof's eaves. */
function shape() {
  const pos: number[] = [];
  const nor: number[] = [];
  const face = (n: number[], corners: number[][]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pos.push(...corners[i]);
      nor.push(...n);
    }
  };
  face([0, 0, 1], [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5]]);
  face([0, 0, -1], [[0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, -0.5], [0.5, 1, -0.5]]);
  face([1, 0, 0], [[0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [0.5, 1, 0.5]]);
  face([-1, 0, 0], [[-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1, 0.5], [-0.5, 1, -0.5]]);
  face([0, 1, 0], [[-0.5, 1, 0.5], [0.5, 1, 0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5]]);
  face([0, -1, 0], [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
const SHAPE = shape();
const ATTRIBUTES = ['position', 'normal'];

/**
 * How each city is drawn (its theme's id): eight wall colours, picked by a building's 0–1 tone (the first four are the
 * old or plain ones, the rest stand further out); how much neon; how much of its walls are ribbon glass rather than
 * arched windows; its paving (lawns, in the garden cities); its river by day and at night; its haze by day and at
 * night, and how thick; the colour of its street lamps; how many of its balconies carry planters; its flat roofs, and the
 * four colours of its pitched ones, of tiles or (`tin`) of corrugated sheet.
 */
interface Look { walls: number[]; neon: number; glass: number; paving: number; water: [number, number]; smog: [number, number]; haze: number; lamp: number; green: number; flat?: number; roofs?: number[]; tin?: true }
export const LOOKS: Record<string, Look> = {
  prakashi: { walls: [0xc9a77a, 0xc58b4e, 0xd2a08c, 0xd6cdbb, 0x8e5038, 0x6c7a9c, 0x8c8780, 0x5f5650], neon: 1, glass: 0, paving: 0x6e675f, water: [0x18241f, 0x030407], smog: [0x8a7a9a, 0x3a2c55], haze: 1, lamp: 0xff9a3a, green: 0 },
  indrapuri: { walls: [0xe6dccb, 0xd9c9a8, 0xb5573f, 0xefe9dc, 0xc9b89a, 0x9fb7a0, 0xdfe3e0, 0xa9b0a8], neon: 0.1, glass: 0.5, paving: 0x748c5c, water: [0x2a4a40, 0x061014], smog: [0xc8cfa4, 0x25352c], haze: 0.3, lamp: 0xffe2b0, green: 0.8 },
  saptadweep: { walls: [0x6f7a80, 0x4e5a63, 0x7d6f66, 0x8a9499, 0x3f4a55, 0x2f5560, 0x5a5f66, 0x33383f], neon: 2, glass: 0.6, paving: 0x4a4d52, water: [0x24423f, 0x04090d], smog: [0x6f7f8a, 0x14283a], haze: 0.8, lamp: 0xbfe0ff, green: 0 },
  gulabgarh: { walls: [0xd98c7a, 0xe0a089, 0xc97b6b, 0xe8b9a0, 0xd4937a, 0xcf8a80, 0xe2c2a8, 0xb8705f], neon: 0, glass: 0, paving: 0xb89a7e, water: [0x3a5a58, 0x081014], smog: [0xd9b090, 0x3a2a2a], haze: 0.25, lamp: 0xffc27a, green: 0 },
  sutanuti: { walls: [0xd8cfae, 0xc9b77f, 0xb9c2a8, 0xe0d8c4, 0x9c4a3a, 0x7f8f86, 0xa8a08c, 0x5c5a52], neon: 1.4, glass: 0, paving: 0x5f5d58, water: [0x4a4a3c, 0x0a0a0c], smog: [0xb09a78, 0x3a2f24], haze: 1, lamp: 0xffb060, green: 0 },
  udyanapuri: { walls: [0xcfd8dc, 0xa9bcc6, 0xe4e8e6, 0x8fa7b3, 0xb7c9c2, 0x7d98a8, 0xdde4e2, 0x9aa9ad], neon: 0.4, glass: 1, paving: 0x6d8762, water: [0x2f5550, 0x06121a], smog: [0xa8c0b0, 0x1f3040], haze: 0.35, lamp: 0xdff0ff, green: 0.5 },
  himmarg: { walls: [0xece7dc, 0xe4dccb, 0xd9cfba, 0xf2efe8, 0xcbbfa6, 0xe8e0d0, 0x9c3b2e, 0xd6ccb8], neon: 0, glass: 0, paving: 0x8c8273, water: [0x5a7a88, 0x0a141c], smog: [0xcfd8e4, 0x1c2638], haze: 0, lamp: 0xffd9a0, green: 0 },
  // Limewash, mustard, indigo and rose under old clay tiles gone black with the rains; the green lagoon.
  kayalpuram: { walls: [0xe9e2d0, 0xd9a647, 0x7d9bb0, 0xf0eadc, 0xcf8f7c, 0xa3b894, 0xc98f52, 0x9a5f46], neon: 0.25, glass: 0, paving: 0x8f7d63, water: [0x2c4a42, 0x050c10], smog: [0xc8caae, 0x262c30], haze: 0.3, lamp: 0xffc070, green: 0.15, roofs: [0x93502f, 0x7a4433, 0x5e4639, 0xa3633f] },
  // A hill station's bungalows and shops, stone below and painted boards above, under sheets of painted tin.
  kurinji: { walls: [0xe8e0cf, 0xc9d2c4, 0xd9bd92, 0xe4dcc8, 0xa9bac0, 0xb98a68, 0x8a9a84, 0x8f6d55], neon: 0.3, glass: 0, paving: 0x77806a, water: [0x35524a, 0x060e12], smog: [0xc4ccc8, 0x26303a], haze: 0.5, lamp: 0xffd090, green: 0.45, roofs: [0x7d463a, 0x55705f, 0x7f8486, 0x5f7280], tin: true },
  // Everything washed with lime, roofs and all, against the sun.
  lavanpur: { walls: [0xf4efe4, 0xefe6d4, 0xf7f3ea, 0xeadfca, 0xe6d3b4, 0xf2ead9, 0xdcbf98, 0xf5f0e6], neon: 0, glass: 0, paving: 0xd9cdb8, water: [0x4a6a68, 0x081014], smog: [0xe6ded2, 0x2a2c3a], haze: 0.12, lamp: 0xffd9a0, green: 0, flat: 0xd8cdb8 },
};
// The look of the city the car is in or nearest: cities stand kilometres apart, so one at a time.
const WALLS = Array.from({ length: 8 }, () => uniform(new THREE.Color()));
const neonAmount = uniform(1);
const glassAmount = uniform(0);
const greenAmount = uniform(0);
const lampColour = uniform(new THREE.Color());
const flatRoof = uniform(new THREE.Color());
const ROOFS = Array.from({ length: 4 }, () => uniform(new THREE.Color()));
const tinned = uniform(0);
/** Draw buildings as city `kind`'s. */
export function setCityLook(kind: string) {
  const look = LOOKS[kind] ?? LOOKS.prakashi;
  look.walls.forEach((hex, i) => WALLS[i].value.setHex(hex));
  neonAmount.value = look.neon;
  glassAmount.value = look.glass;
  greenAmount.value = look.green;
  lampColour.value.setHex(look.lamp);
  flatRoof.value.setHex(look.flat ?? 0x4a4541);
  look.roofs?.forEach((hex, i) => ROOFS[i].value.setHex(hex));
  tinned.value = look.tin ? 1 : 0;
  return look;
}
setCityLook('prakashi');

const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.88 });
{
  const at = attribute('iAt', 'vec4'); // x, y, z, yaw
  const size = attribute('iSize', 'vec4'); // w, h, d, style
  const p = attribute('position', 'vec3');
  const n = attribute('normal', 'vec3');
  // The style: a 0–1 tone, plus ROOM for a stair room on a roof (plain walls, a door), TIER for a tower's upper tier or
  // ROOF for a pitched roof.
  const kind = floor(size.w.div(2));
  const style = size.w.sub(kind.mul(2));
  const [isRoom, isTier, isRoof] = [step(0.5, kind).mul(step(kind, 1.5)), step(1.5, kind).mul(step(kind, 2.5)), step(2.5, kind)];
  // A pitched roof is the box with its top drawn in to a ridge along its longer side: as long as the house where it ends in
  // gables, shorter where it slopes down on all four sides. `run`: how far in each side leans.
  const gabled = step(hash(style.mul(91.7)), 0.45);
  const wide = step(size.z, size.x);
  const ridge = mix(max(vec2(size.x.sub(size.z), size.z.sub(size.x)), vec2(0)), vec2(size.x.mul(wide), size.z.mul(wide.oneMinus())), gabled);
  const across = mix(size.xz, ridge, isRoof.mul(p.y));
  const sink = isRoof.oneMinus().mul(SINK);
  const local = vec3(p.x.mul(across.x), p.y.mul(size.y.add(sink)).sub(sink), p.z.mul(across.y));
  const run = abs(n.x).mul(size.x.sub(ridge.x)).add(abs(n.z).mul(size.z.sub(ridge.y))).mul(0.5);
  const leaning = mix(n, vec3(n.x.mul(size.y), n.y.add(run), n.z.mul(size.y)).normalize(), isRoof);
  const yaw = (v: THREE.Node<'vec3'>) => vec3(v.x.mul(cos(at.w)).add(v.z.mul(sin(at.w))), v.y, v.z.mul(cos(at.w)).sub(v.x.mul(sin(at.w))));
  material.positionNode = Fn(() => {
    normalLocal.assign(yaw(leaning));
    return yaw(local).add(at.xyz);
  })();

  const roof = step(0.5, n.y);
  const spot = varying(local);
  const along = mix(spot.x, spot.z, step(0.5, abs(n.x))).add(style.mul(7)); // m along the wall
  const up = spot.y;
  const storey = floor(up.div(FLOOR));
  const bay = floor(along.div(BAY));
  const [u, v] = [fract(along.div(BAY)), fract(up.div(FLOOR))];
  const wall = roof.oneMinus().mul(step(up, size.y.sub(0.7))).mul(isRoom.oneMinus()).mul(isRoof.oneMinus()); // below the parapet
  // Windows with arched heads, as in the havelis (a tier's start a floor up the tower, so it has them from its foot), a
  // sill under each; shops on the ground floor.
  const [cu, cv] = [u.sub(0.51).div(0.21), v.sub(0.62).div(0.18)];
  const opening = wall.mul(step(isTier.oneMinus(), storey));
  const arched = step(0.3, v).mul(step(cu.mul(cu).add(cv.mul(cv).mul(step(0, cv))), 1));
  // Glass cities: ribbon windows right across the wall, a mullion between bays; which buildings have them is by tone.
  const ribbon = step(0.28, v).mul(step(v, 0.86)).mul(step(0.04, u)).mul(step(hash(style.mul(513.7)), glassAmount));
  const pane = opening.mul(max(arched.mul(ribbon.oneMinus()), ribbon));
  const sill = opening.mul(step(abs(cu), 1.3)).mul(step(0.24, v)).mul(step(v, 0.3));
  const shop = wall.mul(isTier.oneMinus()).mul(step(storey, 0.5)).mul(step(0.08, fract(along.div(4)))).mul(step(fract(along.div(4)), 0.92)).mul(step(0.25, up)).mul(step(up, 2.7));
  const slab = opening.mul(step(1, storey)).mul(step(v, 0.07)); // floor edges and balcony slabs
  const door = isRoom.mul(step(0.5, n.z)).mul(step(abs(spot.x), 0.5)).mul(step(up, 2.1));
  // Walls: sandstone, ochre, pale rose and weathered cream in the old city; brick, an indigo wash, grey concrete and soot
  // further out. Darker toward the street, and streaked with grime down from the roofs.
  const tone = mix(
    mix(mix(WALLS[0], WALLS[1], step(0.2, style)), mix(WALLS[2], WALLS[3], step(0.45, style)), step(0.35, style)),
    mix(mix(WALLS[4], WALLS[5], step(0.72, style)), mix(WALLS[6], WALLS[7], step(0.92, style)), step(0.8, style)),
    step(0.6, style),
  );
  const streak = step(0.62, hash(floor(along.div(0.8)).add(style.mul(77)))).mul(smoothstep(size.y.sub(9), size.y, up)).mul(0.22);
  const grime = min(float(1), up.div(8).mul(0.3).add(0.7)).mul(streak.oneMinus());
  const body = mix(mix(tone.mul(grime), color(0x2a2522), slab.mul(0.55)), tone.mul(0.62), sill);
  // Green cities: planters along the balconies, on some floors of some buildings, spilling over the slab's edge.
  const tuft = hash(floor(along.div(0.42)).mul(1.31).add(storey.mul(17.7)));
  const planter = opening.mul(step(1, storey)).mul(step(v, tuft.mul(0.16).add(0.07))).mul(step(hash(storey.mul(5.3).add(bay.mul(3.1)).add(style.mul(211))), greenAmount.mul(0.75)));
  const leaf = mix(color(0x2a5f30), color(0x5f9a40), tuft);
  // A pitched roof: courses of clay tiles, each lipped over the next, or ribs of sheet running down it; blackened and
  // streaked by the rains. Boards close its gables, and the eaves are dark beneath.
  const slope = up.mul(run.div(size.y).pow(2).add(1).sqrt()); // m up it
  const near = smoothstep(0.1, 0.025, max(fwidth(along), fwidth(slope))); // is a tile more than a few pixels?
  const own = hash(style.mul(619.3));
  const dye = mix(mix(ROOFS[0], ROOFS[1], step(0.4, own)), mix(ROOFS[2], ROOFS[3], step(0.82, own)), step(0.62, own));
  const tiles = smoothstep(0.62, 1, fract(slope.div(0.36))).mul(0.42).add(abs(sin(along.mul(Math.PI / 0.27))).oneMinus().mul(0.3));
  const ribs = sin(along.mul((Math.PI * 2) / 0.3)).mul(0.13).add(smoothstep(0.96, 1, fract(slope.div(2.4))).mul(0.35));
  const stain = noise2(vec2(along.mul(0.42), slope.mul(0.16)).add(style.mul(53)));
  const covering = mix(dye.mul(mix(tiles, ribs, tinned).mul(near).oneMinus()), dye.mul(mix(color(0x5a5a4e), color(0x8a5a3c), tinned)).add(0.012), smoothstep(0, 0.7, stain).mul(0.75));
  const boards = mix(color(0x4f3b2b), tone, 0.35).mul(step(0.86, fract(along.div(0.22))).mul(near).mul(-0.5).add(1));
  const pitched = mix(mix(covering, boards, step(run, 0.01)), color(0x2b211a), step(n.y, -0.5));
  material.colorNode = mix(mix(mix(mix(mix(mix(body, color(0x161b20), pane), leaf, planter), color(0x3b3632), shop), color(0x2c4846), door), flatRoof, roof), pitched, isRoof);
  material.roughnessNode = mix(mix(float(0.88), float(0.25), pane), float(0.5), isRoof.mul(tinned));
  // Night: rooms lit warm, a few with cold tube lights, a few flickering; shops lit; a neon strip under some roofs.
  const room = hash(storey.mul(37).add(bay.mul(11)).add(style.mul(9973)));
  const lamp = mix(color(0xffaf5a), color(0xcfeeff), step(0.88, hash(room.mul(7.31))));
  const flicker = mix(float(1), sin(time.mul(23).add(room.mul(91))).mul(0.4).add(0.6), step(0.97, room));
  const lit = pane.mul(step(0.4, room)).mul(flicker);
  const shopLit = shop.mul(step(0.45, hash(bay.add(style.mul(331)))));
  const neon = wall.mul(step(0.7, style)).mul(step(size.y.sub(1.6), up)).mul(step(up, size.y.sub(1.15)));
  const neonColour = mix(color(0xff2fa0), color(0x2ff0ff), step(0.85, style));
  material.emissiveNode = lamp
    .mul(lit.mul(0.85).add(shopLit.mul(0.6)).add(door.mul(0.5)))
    .mul(night)
    .add(neonColour.mul(neon).mul(night.mul(2).add(0.2)).mul(neonAmount));
}

/** One mesh for a tile's city buildings: records of x, y, z (from the tile centre; y its ground), yaw, w, h, d, style. */
export function blockMesh(records: Float32Array): THREE.Mesh {
  const count = records.length / 8;
  const at = new Float32Array(count * 4);
  const size = new Float32Array(count * 4);
  let reach = 0;
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < count; i++) {
    const [x, y, z, yaw, w, h, d, style] = records.subarray(i * 8, i * 8 + 8);
    at.set([x, y, z, yaw], i * 4);
    size.set([w, h, d, style], i * 4);
    reach = Math.max(reach, Math.hypot(x, z) + Math.hypot(w, d) / 2);
    low = Math.min(low, y - SINK);
    high = Math.max(high, y + h);
  }
  const geometry = new THREE.InstancedBufferGeometry();
  for (const name of ATTRIBUTES) geometry.setAttribute(name, SHAPE.getAttribute(name));
  geometry.setAttribute('iAt', new THREE.InstancedBufferAttribute(at, 4));
  geometry.setAttribute('iSize', new THREE.InstancedBufferAttribute(size, 4));
  geometry.instanceCount = count;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (low + high) / 2, 0), Math.hypot(reach, (high - low) / 2));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Free a mesh from blockMesh: its instance buffers, not the shape it shares. */
export function disposeBlocks(mesh: THREE.Mesh) {
  for (const name of ATTRIBUTES) mesh.geometry.deleteAttribute(name);
  mesh.geometry.dispose();
}

// ---------- the city's props (world/blocks.ts): what stands on its roofs and in its streets, one faceted vertex-coloured
// shape per kind, instanced per tile like the plants; `glow` lights a shape at night (temples from below, aerial tips)

/** A shape's parts merged, with `glow` per vertex from its height y. */
function kit(parts: THREE.BufferGeometry[], glow: (y: number, x: number, z: number) => number) {
  const g = mergeGeometries(parts);
  const p = g.getAttribute('position');
  g.setAttribute('glow', new THREE.BufferAttribute(Float32Array.from({ length: p.count }, (_, i) => glow(p.getY(i), p.getX(i), p.getZ(i))), 1));
  return g;
}
const SANDSTONE = 0xd8bb8c;
/** A temple spire crowning a tower: a foot of radius 1, the body 3.3 high, an amalaka and a finial, lit from below. */
const crown = (lit: (y: number) => number) =>
  kit(
    [
      piece(shikhara(1, 3.3, 0, 0, 0, 16, 16), SANDSTONE, 0, 0, 0),
      piece(new THREE.SphereGeometry(0.3, 12, 5), 0xc9a978, 0, 3.32, 0, [1, 0.45, 1]),
      piece(new THREE.SphereGeometry(0.12, 8, 4), 0xd8a640, 0, 3.47, 0),
      piece(new THREE.ConeGeometry(0.05, 0.42, 6), 0xd8a640, 0, 3.75, 0),
    ],
    lit,
  );
/**
 * Poles either side of a street 1 wide (the shader scales it to the street's width, about 12 m) and what hangs between:
 * `wires` sagging lines, and on the lowest a row of `flags` pennants in `colours`; a lantern at its middle.
 */
function span(pole: number, wires: number, flags: number, size: number, colours: number[]) {
  const parts: THREE.BufferGeometry[] = [-0.5, 0.5].map((x) => piece(new THREE.CylinderGeometry(0.006, 0.008, 0.56, 5), pole, x, 0.28, 0));
  const hang = (w: number) => (x: number) => 0.55 - w * 0.022 - (0.035 + w * 0.02) * (1 - 4 * x * x);
  for (let w = 0; w < wires; w++) {
    const y = hang(w);
    for (let i = 0; i < 10; i++) {
      const [x0, x1] = [-0.5 + i / 10, -0.4 + i / 10];
      parts.push(piece(new THREE.BoxGeometry(Math.hypot(0.1, y(x1) - y(x0)), 0.0028, 0.0028), 0x18181a, (x0 + x1) / 2, (y(x0) + y(x1)) / 2, (w - wires / 2) * 0.007, [1, 1, 1], 0, Math.atan2(y(x1) - y(x0), 0.1)));
    }
  }
  const low = hang(wires - 1);
  for (let k = 0; k < flags; k++) {
    const x = -0.46 + (0.92 * (k + 0.5)) / flags;
    parts.push(piece(new THREE.BoxGeometry(size, size * 0.8, 0.0012), colours[k % colours.length], x, low(x) - size * 0.45, (wires / 2 - 1) * 0.007));
  }
  parts.push(piece(new THREE.BoxGeometry(0.02, 0.026, 0.02), 0xffd28a, 0, hang(0)(0) - 0.016, -wires * 0.0035));
  return kit(parts, (y, x) => (Math.abs(x) < 0.011 && y > hang(0)(0) - 0.031 && y < hang(0)(0) - 0.002 ? 3 : 0));
}
const KIT: Record<number, THREE.BufferGeometry> = {
  // Black plastic water tanks, as on every roof in India.
  [TANK]: kit([piece(new THREE.CylinderGeometry(0.75, 0.75, 1.4, 8), 0x1e1f21, 0, 0.7, 0), piece(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 6), 0x2c2d30, 0, 1.46, 0)], () => 0),
  // An old wooden water tower on legs, as on the tenements of the concepts.
  [WATER_TOWER]: kit(
    [
      ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sz]) => piece(new THREE.CylinderGeometry(0.07, 0.09, 3, 4), 0x3a3029, sx * 1.05, 1.5, sz * 1.05)),
      piece(new THREE.BoxGeometry(3, 0.15, 3), 0x4a3a2c, 0, 3.05, 0),
      piece(new THREE.CylinderGeometry(1.45, 1.45, 3.2, 10), 0x7a5536, 0, 4.75, 0),
      ...[3.9, 5.5].map((y) => piece(new THREE.CylinderGeometry(1.48, 1.48, 0.08, 10, 1, true), 0x2b2522, 0, y, 0)),
      piece(new THREE.ConeGeometry(1.6, 1.1, 10), 0x5b4532, 0, 6.9, 0),
    ],
    () => 0,
  ),
  // A mast with cross bars and a red light on top.
  [AERIAL]: kit(
    [
      piece(new THREE.CylinderGeometry(0.035, 0.05, 6, 4), 0x5d6166, 0, 3, 0),
      ...[4.6, 5.2, 5.7].map((y) => piece(new THREE.BoxGeometry(2, 0.04, 0.04), 0x6d7176, 0, y, 0)),
      piece(new THREE.BoxGeometry(0.14, 0.14, 0.14), 0xff2a1a, 0, 6.07, 0),
    ],
    (y) => (y > 5.99 ? 2 : 0),
  ),
  [DISH]: kit([piece(new THREE.CylinderGeometry(0.04, 0.05, 1.1, 4), 0x5d6166, 0, 0.55, 0), piece(new THREE.SphereGeometry(0.55, 8, 3, 0, Math.PI * 2, 0, 0.75).rotateX(-1.1), 0xd8d8d2, 0, 1.2, 0.1)], () => 0),
  [CROWN]: crown((y) => (1 - Math.min(1, y / 3.3)) ** 1.5 * 0.7 + 0.1),
  // A street temple 1 high: a plinth, a porch in front, a spire with four spirelets, an amalaka, a saffron flag.
  [MANDIR]: kit(
    [
      piece(new THREE.BoxGeometry(2 * MANDIR_FOOT, 0.07, 2 * MANDIR_FOOT), 0xb59a74, 0, 0.035, 0),
      piece(new THREE.BoxGeometry(0.34, 0.2, 0.22), 0xe2d3b4, 0, 0.17, 0.2),
      piece(new THREE.BoxGeometry(0.4, 0.035, 0.28), 0xc9b48e, 0, 0.285, 0.2),
      piece(shikhara(0.19, 0.74, 0, 0, 0, 14, 16), 0xe4cfa6, 0, 0.07, -0.04),
      ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sz]) => piece(shikhara(0.065, 0.28, 0, 0, 0, 6, 8), 0xdcc59a, sx * 0.14, 0.07, sz * 0.14 - 0.04)),
      piece(new THREE.SphereGeometry(0.06, 10, 4), 0xc9a978, 0, 0.82, -0.04, [1, 0.45, 1]),
      piece(new THREE.CylinderGeometry(0.004, 0.004, 0.2, 4), 0x5a4a3a, 0, 0.92, -0.04),
      piece(new THREE.BoxGeometry(0.11, 0.055, 0.004), 0xff7a1a, 0.055, 0.99, -0.04),
    ],
    (y) => (y < 0.3 ? 0.9 : (1 - Math.min(1, y / 0.85)) ** 1.5 * 0.7 + 0.08),
  ),
  // A dome on a drum, a finial on top: the old domes of Indrapuri, Gulabgarh's chhatris, Sutanuti's colonial crowns.
  [DOME]: kit(
    [
      piece(new THREE.CylinderGeometry(1, 1.05, 0.9, 16), 0xd9cdb8, 0, 0.45, 0),
      piece(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xe8dcc8, 0, 0.9, 0, [1, 1.15, 1]),
      piece(new THREE.ConeGeometry(0.07, 0.7, 6), 0xd8a640, 0, 2.35, 0),
    ],
    (y) => 0.12 + (1 - Math.min(1, y / 2.4)) * 0.3,
  ),
  // Trees and shrubs on a roof: the vertical forests.
  [GARDEN]: kit(
    [
      piece(new THREE.BoxGeometry(3.4, 0.3, 3.4), 0x4a3f33, 0, 0.15, 0),
      piece(new THREE.SphereGeometry(1.5, 7, 5), 0x3f7a3a, -0.5, 1.7, 0.3, [1, 0.85, 1], 0.25),
      piece(new THREE.SphereGeometry(1.1, 7, 5), 0x5a9440, 0.9, 1.2, -0.7, [1, 0.8, 1], 0.25),
      piece(new THREE.SphereGeometry(0.8, 6, 4), 0x2f6634, 0.6, 0.8, 1, [1, 0.7, 1], 0.25),
      piece(new THREE.CylinderGeometry(0.1, 0.14, 1.2, 5), 0x4a3828, -0.5, 0.6, 0.3),
    ],
    () => 0,
  ),
  // A landing pad for the drones: a disc on a stem, lights round its rim.
  [PAD]: kit(
    [
      piece(new THREE.CylinderGeometry(0.25, 0.35, 0.8, 8), 0x6d7176, 0, 0.4, 0),
      piece(new THREE.CylinderGeometry(1.3, 1.2, 0.14, 20), 0x8a9096, 0, 0.87, 0),
      ...Array.from({ length: 8 }, (_, k) => piece(new THREE.BoxGeometry(0.1, 0.1, 0.1), 0x40e0ff, Math.cos((k * Math.PI) / 4) * 1.22, 1, Math.sin((k * Math.PI) / 4) * 1.22)),
    ],
    (y) => (y > 0.94 ? 2.5 : 0),
  ),
  // A wind tower: tall, slotted at the top to catch the breeze.
  [WINDCATCHER]: kit(
    [
      piece(new THREE.BoxGeometry(1.3, 3.6, 1.3), 0xd9a08a, 0, 1.8, 0),
      piece(new THREE.BoxGeometry(1.5, 0.18, 1.5), 0xc48872, 0, 3.69, 0),
      ...[0, 1, 2, 3].flatMap((k) => [-0.3, 0, 0.3].map((o) => piece(new THREE.BoxGeometry(0.16, 0.9, 0.04).rotateY((k * Math.PI) / 2), 0x3a2a26, k % 2 ? (k === 1 ? 0.66 : -0.66) : o, 3, k % 2 ? o : k === 0 ? 0.66 : -0.66))),
    ],
    () => 0,
  ),
  // A pole strung with prayer flags, in their five colours, down to the roof's edge.
  [FLAGS]: kit(
    [
      piece(new THREE.CylinderGeometry(0.03, 0.04, 3, 4), 0x5a4a3a, 0, 1.5, 0),
      ...Array.from({ length: 10 }, (_, k) => piece(new THREE.BoxGeometry(0.34, 0.26, 0.01), [0x2f6fd0, 0xf2f2ee, 0xd8322a, 0x2f9a4a, 0xf0c020][k % 5], 0.3 + k * 0.4, 2.75 - k * 0.24, 0)),
    ],
    () => 0,
  ),
  // A chorten 1 high: whitewashed steps, a dome, a gilded spire of rings.
  [STUPA]: kit(
    [
      piece(new THREE.BoxGeometry(2 * MANDIR_FOOT, 0.1, 2 * MANDIR_FOOT), 0xe9e4d8, 0, 0.05, 0),
      piece(new THREE.BoxGeometry(0.48, 0.1, 0.48), 0xf2efe6, 0, 0.15, 0),
      piece(new THREE.BoxGeometry(0.36, 0.1, 0.36), 0xf2efe6, 0, 0.25, 0),
      piece(new THREE.SphereGeometry(0.17, 12, 8), 0xf6f3ea, 0, 0.42, 0, [1, 1.05, 1]),
      piece(new THREE.BoxGeometry(0.12, 0.07, 0.12), 0xb8862c, 0, 0.62, 0),
      piece(new THREE.ConeGeometry(0.06, 0.3, 8), 0xd8a640, 0, 0.8, 0),
      piece(new THREE.SphereGeometry(0.025, 6, 4), 0xd8a640, 0, 0.97, 0),
    ],
    (y) => 0.1 + (1 - Math.min(1, y)) * 0.25,
  ),
  // A domed pavilion 1 high on a plinth, open on four pillars: an old tomb in a garden, a chhatri.
  [TOMB]: kit(
    [
      piece(new THREE.BoxGeometry(2 * MANDIR_FOOT, 0.1, 2 * MANDIR_FOOT), 0xb5573f, 0, 0.05, 0),
      ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sz]) => piece(new THREE.BoxGeometry(0.06, 0.42, 0.06), 0xc9765c, sx * 0.19, 0.31, sz * 0.19)),
      piece(new THREE.BoxGeometry(0.5, 0.06, 0.5), 0xc9765c, 0, 0.55, 0),
      piece(new THREE.SphereGeometry(0.21, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), 0xefe9dc, 0, 0.58, 0, [1, 1.3, 1]),
      piece(new THREE.ConeGeometry(0.02, 0.14, 6), 0xd8a640, 0, 0.92, 0),
    ],
    (y) => (y < 0.56 && y > 0.1 ? 0.7 : 0.12),
  ),
  // A tower's needle, red lights up it.
  [MAST]: kit(
    [
      piece(new THREE.CylinderGeometry(0.5, 1, 1.2, 8), 0x5d6166, 0, 0.6, 0),
      piece(new THREE.CylinderGeometry(0.06, 0.3, 6, 6), 0x7d8388, 0, 4.2, 0),
      ...[2.4, 4.4, 7.25].map((y) => piece(new THREE.BoxGeometry(0.2, 0.2, 0.2), 0xff2a1a, 0, y, 0)),
    ],
    (y) => (Math.abs(y - 2.4) < 0.11 || Math.abs(y - 4.4) < 0.11 || y > 7.14 ? 2.5 : 0),
  ),
  // A billboard screen 1 high: a frame, and a picture in bands of colour that glows at night.
  [SCREEN]: kit(
    [
      piece(new THREE.BoxGeometry(1.7, 1, 0.12), 0x1a1c20, 0, 0.5, 0),
      ...[0xff3fa4, 0x34d8ff, 0xffb02e, 0x7a5cff].map((hex, k) => piece(new THREE.BoxGeometry(1.56, 0.215, 0.02), hex, 0, 0.16 + k * 0.226, 0.07)),
    ],
    () => 1.6,
  ),
  // A line of washing 1 long: saris and shirts on a cord.
  [LAUNDRY]: kit(
    [
      piece(new THREE.BoxGeometry(1, 0.006, 0.006), 0x2a2a2a, 0, 0, 0.12),
      ...[0xd8322a, 0xf0c020, 0xf2f2ee, 0x2f6fd0, 0xe86a9a, 0x3fa46a].map((hex, k) => piece(new THREE.BoxGeometry(0.12, k % 2 ? 0.2 : 0.3, 0.004), hex, -0.4 + k * 0.16, k % 2 ? -0.1 : -0.15, 0.12)),
    ],
    () => 0,
  ),
  // Utility poles and their tangle of wires across an old lane, a few saffron pennants on the lowest; prayer flags
  // across a mountain town's streets.
  [CABLE]: span(0x3a3029, 6, 7, 0.026, [0xff8a1e, 0xffc233, 0xd8322a]),
  [BUNTING]: span(0x6b5a48, 2, 20, 0.036, [0x2f6fd0, 0xf2f2ee, 0xd8322a, 0x2f9a4a, 0xf0c020]),
  // A toran: pennants of mirror-work and embroidery hung side by side across the street.
  [TORAN]: span(0x6b5a48, 1, 18, 0.046, [0xc8322a, 0xf0a020, 0x2f7f6a, 0xd8508f, 0x2f5fa8, 0xf2e6c8]),
  // A bhunga: a round mud house of the salt country, limewashed, painted round and set with bits of mirror, its thatch
  // tied down in rings.
  [HUT]: kit(
    [
      piece(new THREE.CylinderGeometry(3.3, 3.5, 0.7, 16), 0xd6c4a4, 0, 0, 0),
      piece(new THREE.CylinderGeometry(2.7, 2.75, 2.2, 16), 0xf6f0e2, 0, 1.4, 0),
      ...[[0.62, 0xa23b2a], [2.12, 0xc77a2c], [2.3, 0x2f5f8a]].map(([y, hex]) => piece(new THREE.CylinderGeometry(2.78, 2.79, 0.14, 16, 1, true), hex, 0, y, 0)),
      ...Array.from({ length: 13 }, (_, k) => {
        const a = ((k + 1.5) * Math.PI * 2) / 15; // round the wall but for the door
        return piece(new THREE.BoxGeometry(0.34, 0.34, 0.08).rotateZ(Math.PI / 4).rotateY(a), [0xa23b2a, 0x2f5f8a, 0xc77a2c][k % 3], Math.sin(a) * 2.72, 1.36, Math.cos(a) * 2.72);
      }),
      piece(new THREE.BoxGeometry(1.25, 1.95, 0.16), 0x2f5f8a, 0, 1.25, 2.68),
      piece(new THREE.BoxGeometry(0.95, 1.75, 0.2), 0x3a2519, 0, 1.2, 2.7),
      piece(new THREE.CylinderGeometry(1.5, 3.55, 1.7, 16, 1), 0xa58752, 0, 3.05, 0),
      piece(new THREE.ConeGeometry(1.62, 1.5, 16), 0x9a7a45, 0, 4.55, 0),
      ...[[2.9, 2.75], [2.2, 3.35]].map(([r, y]) => piece(new THREE.CylinderGeometry(r - 0.02, r + 0.1, 0.09, 16, 1, true), 0x6f5532, 0, y, 0)),
      piece(new THREE.ConeGeometry(0.16, 0.6, 6), 0x7a5c34, 0, 5.4, 0),
    ],
    (y, x, z) => (z > 2.7 && Math.abs(x) < 0.5 && y < 2.2 ? 9 : z > 2.4 && Math.abs(x) < 1.4 && y < 2.6 ? 0.25 : 0),
  ),
  // A street lamp: a post, an arm out over the road, a head that glows at night.
  [LAMP]: kit(
    [piece(new THREE.CylinderGeometry(0.07, 0.1, 7, 6), 0x3a3d42, 0, 3.5, 0), piece(new THREE.BoxGeometry(0.08, 0.08, 2), 0x3a3d42, 0, 7, 0.95), piece(new THREE.BoxGeometry(0.34, 0.1, 0.6), 0xfff0cf, 0, 6.9, 1.75)],
    (y, _x, z) => (z > 1.4 && y < 6.96 ? 3 : 0),
  ),
  // A solar canopy over a wide street: four posts on the pavements, a tilted roof of dark panels.
  [CANOPY]: kit(
    [
      ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sz]) => piece(new THREE.CylinderGeometry(0.11, 0.14, 7.2, 6), 0xd5d9dc, sx * 5.3, 3.6, sz * 6)),
      ...[-6, 6].map((z) => piece(new THREE.BoxGeometry(11.2, 0.22, 0.22), 0xd5d9dc, 0, 7.1, z)),
      piece(new THREE.BoxGeometry(11.6, 0.1, 15), 0xc4cace, 0, 7.3, 0, [1, 1, 1], 0, 0.05),
      piece(new THREE.BoxGeometry(11.2, 0.06, 14.6), 0x1b3358, 0, 7.39, 0, [1, 1, 1], 0, 0.05),
      ...[-4.9, -2.45, 0, 2.45, 4.9].map((z) => piece(new THREE.BoxGeometry(11.2, 0.03, 0.08), 0x8fa3b8, 0, 7.43, z, [1, 1, 1], 0, 0.05)),
    ],
    () => 0,
  ),
  // A power pole and its three wires to the next, 1 away along +z (the shader scales it to the gap, about 40 m).
  [POLE]: kit(
    [
      piece(new THREE.CylinderGeometry(0.0028, 0.0038, 0.21, 6), 0x4a3a2c, 0, 0.105, 0),
      piece(new THREE.BoxGeometry(0.052, 0.004, 0.004), 0x4a3a2c, 0, 0.2, 0),
      ...[-0.023, 0, 0.023].flatMap((x) =>
        Array.from({ length: 8 }, (_, i) => {
          const y = (z: number) => 0.203 - 0.022 * (1 - (2 * z - 1) ** 2);
          const [z0, z1] = [i / 8, (i + 1) / 8];
          return piece(new THREE.BoxGeometry(0.0012, 0.0012, Math.hypot(0.125, y(z1) - y(z0))).rotateX(-Math.atan2(y(z1) - y(z0), 0.125)), 0x1a1a1c, x, (y(z0) + y(z1)) / 2, (z0 + z1) / 2);
        }),
      ),
    ],
    () => 0,
  ),
  // A dhaba, open to the road along +z: a tin roof on posts, a counter, a yellow board, a string of bulbs, charpoys out front.
  [DHABA]: kit(
    [
      piece(new THREE.BoxGeometry(6.4, 0.15, 5), 0x8f8676, 0, 0.075, 0),
      piece(new THREE.BoxGeometry(6.4, 2.8, 0.2), 0xcdbfa3, 0, 1.4, -2.4),
      ...[-3.1, 3.1].map((x) => piece(new THREE.BoxGeometry(0.2, 2.8, 2.6), 0xcdbfa3, x, 1.4, -1.1)),
      ...[-3.1, 3.1].map((x) => piece(new THREE.CylinderGeometry(0.07, 0.07, 2.9, 5), 0x5a4a3a, x, 1.45, 2.3)),
      piece(new THREE.BoxGeometry(7, 0.1, 5.8).rotateX(0.09), 0x7c8087, 0, 3.05, 0),
      piece(new THREE.BoxGeometry(2.6, 1, 0.7), 0x9c4a32, -1.4, 0.5, 1.2),
      piece(new THREE.BoxGeometry(4.2, 0.7, 0.08), 0xf2c230, 0, 3.5, 2.62),
      ...Array.from({ length: 7 }, (_, k) => piece(new THREE.BoxGeometry(0.12, 0.14, 0.12), 0xffe0a0, -2.7 + k * 0.9, 2.74, 2.5)),
      ...[[1.6, 3.6], [-1.8, 4.2]].map(([x, z]) => piece(new THREE.BoxGeometry(1.9, 0.45, 0.9), 0x8a6a48, x, 0.25, z)),
    ],
    (y, _x, z) => (z > 2.4 && z < 2.6 && y > 2.6 && y < 2.9 ? 3 : z > 2.55 && y > 3.1 ? 0.5 : 0),
  ),
};
/** m each kind stands tall per unit of its size, for culling. */
const REACH_UP: Record<number, number> = { [SIGN]: 1, [CROWN]: 4, [MANDIR]: 1, [DOME]: 3, [STUPA]: 1, [TOMB]: 1, [SCREEN]: 1, [LAUNDRY]: 1, [CABLE]: 1, [BUNTING]: 1, [TORAN]: 1, [POLE]: 0.25, [POOL]: 0.1 };
// Placed by per-instance attributes rather than InstancedMesh, as the plants are, so every tile shares one shader.
const kitMaterial = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85 });
const neonMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.5 });
const poolMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
poolMaterial.polygonOffset = true;
poolMaterial.polygonOffsetFactor = poolMaterial.polygonOffsetUnits = -4;
{
  const at = attribute('iAt', 'vec4'); // x, y, z, size
  const turn = attribute('iTurn', 'vec3'); // cos and sin of the yaw, shade
  const yaw = (v: THREE.Node<'vec3'>) => vec3(v.x.mul(turn.x).add(v.z.mul(turn.y)), v.y, v.z.mul(turn.x).sub(v.x.mul(turn.y)));
  kitMaterial.positionNode = Fn(() => {
    normalLocal.assign(yaw(normalLocal));
    return yaw(positionLocal).mul(at.w).add(at.xyz);
  })();
  kitMaterial.colorNode = vec4(vec3(turn.z), 1); // the material multiplies by the vertex colour
  kitMaterial.emissiveNode = vertexColor().mul(attribute('glow', 'float')).mul(night.mul(1.4));

  // Neon blade signs, s m tall: letters stacked down the blade, each under a headline as in Devanagari (made-up ones,
  // strokes from a hash), in amber, red, teal or pink, a lit border; faint by day, blazing at night.
  const p = attribute('position', 'vec3');
  neonMaterial.positionNode = Fn(() => {
    normalLocal.assign(yaw(normalLocal));
    return yaw(vec3(p.x, p.y.mul(at.w), p.z)).add(at.xyz);
  })();
  const pick = fract(turn.z.mul(17.3));
  const hue = mix(mix(color(0xffa63a), color(0xff4038), step(0.3, pick)), mix(color(0x34f0d8), color(0xff4fc8), step(0.75, pick)), step(0.5, pick));
  const gy = uv().y.mul(max(float(1), floor(at.w.div(0.8))));
  const [row, cy, cx] = [floor(gy), fract(gy), uv().x];
  const inner = step(0.14, cx).mul(step(cx, 0.86)).mul(step(0.12, cy)).mul(step(cy, 0.9));
  const head = step(0.74, cy).mul(step(cy, 0.82));
  const stem = step(0.55, hash(row.mul(13.1).add(floor(cx.mul(4)).mul(3.7)).add(turn.z.mul(97)))).mul(step(abs(fract(cx.mul(4)).sub(0.5)), 0.18)).mul(step(0.18, cy)).mul(step(cy, 0.78));
  const bar = step(0.6, hash(row.mul(7.9).add(turn.z.mul(31)))).mul(step(abs(cy.sub(0.45)), 0.04));
  const glyph = inner.mul(head.max(stem).max(bar));
  const frame = step(cx, 0.06).max(step(0.94, cx)).max(step(uv().y, 0.015)).max(step(0.985, uv().y));
  neonMaterial.colorNode = mix(color(0x15110f), hue.mul(0.5), glyph.max(frame));
  neonMaterial.emissiveNode = hue.mul(glyph.max(frame.mul(0.6))).mul(night.mul(3).add(0.15));

  // The pools of light under the street lamps: discs on the road, added to it at night in the city's lamp colour,
  // fading out before the last tiles that carry them.
  poolMaterial.positionNode = p.add(at.xyz);
  const fall = smoothstep(0.5, 0, uv().sub(0.5).length());
  poolMaterial.colorNode = lampColour.mul(fall.mul(fall)).mul(night.mul(0.2)).mul(smoothstep(650, 380, positionView.z.negate()));
}
const SIGN_SHAPE = new THREE.BoxGeometry(0.22, 1, 0.95).translate(0, 0.5, 0); // s m tall: the shader stretches it
const KIT_ATTRIBUTES = ['position', 'normal', 'color', 'glow'];
const SIGN_ATTRIBUTES = ['position', 'normal', 'uv'];
const POOL_SHAPE = new THREE.CircleGeometry(7, 20).rotateX(-Math.PI / 2);
/** The kinds drawn in a material of their own, from a shape with uv rather than the kit's colours. */
const OWN: Record<number, [THREE.BufferGeometry, THREE.Material]> = { [SIGN]: [SIGN_SHAPE, neonMaterial], [POOL]: [POOL_SHAPE, poolMaterial] };

/** Instanced meshes for a tile's city props: records of x, y, z (from the tile centre), yaw, size, kind; one per kind. */
export function propMeshes(records: Float32Array): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  for (let kind = 0; kind < KINDS; kind++) {
    let count = 0;
    for (let i = 5; i < records.length; i += 6) if (records[i] === kind) count++;
    if (count === 0) continue;
    const at = new Float32Array(count * 4);
    const turn = new Float32Array(count * 3);
    let [n, reach, low, high] = [0, 0, Infinity, -Infinity];
    for (let i = 0; i < records.length; i += 6) {
      if (records[i + 5] !== kind) continue;
      const [x, y, z, yaw, s] = records.subarray(i, i + 5);
      at.set([x, y, z, s], n * 4);
      turn.set([Math.cos(yaw), Math.sin(yaw), 0.85 + ((Math.abs(x * 7.3 + z * 3.1) % 1) * 0.3)], n * 3);
      reach = Math.max(reach, Math.hypot(x, z) + (kind === POLE ? s : 0)); // a pole's wires run on to the next
      low = Math.min(low, y);
      high = Math.max(high, y + (REACH_UP[kind] ?? 8) * s);
      n++;
    }
    const own = OWN[kind];
    const shape = own ? own[0] : KIT[kind];
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(shape.index);
    for (const name of own ? SIGN_ATTRIBUTES : KIT_ATTRIBUTES) geometry.setAttribute(name, shape.getAttribute(name));
    geometry.setAttribute('iAt', new THREE.InstancedBufferAttribute(at, 4));
    geometry.setAttribute('iTurn', new THREE.InstancedBufferAttribute(turn, 3));
    geometry.instanceCount = count;
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (low + high) / 2, 0), Math.hypot(reach + 10, (high - low) / 2));
    const mesh = new THREE.Mesh(geometry, own ? own[1] : kitMaterial);
    mesh.castShadow = [WATER_TOWER, CROWN, MANDIR, DOME, STUPA, TOMB, GARDEN, CANOPY, DHABA, HUT].includes(kind); // tanks, aerials and signs: many and small
    mesh.receiveShadow = true;
    meshes.push(mesh);
  }
  return meshes;
}

/** Free a mesh from propMeshes: its instance buffers, not the shape it shares. */
export function disposeProps(mesh: THREE.Mesh) {
  mesh.geometry.setIndex(null);
  for (const name of [...KIT_ATTRIBUTES, ...SIGN_ATTRIBUTES]) if (mesh.geometry.getAttribute(name)) mesh.geometry.deleteAttribute(name);
  mesh.geometry.dispose();
}

// ---------- the set pieces, built once in the city's own frame (its middle at the origin, so float32 holds them)

const Y = new THREE.Vector3(0, 1, 0);

/** Position and normal only, as plain triangles, so parts made different ways merge. */
function plain(g: THREE.BufferGeometry) {
  const flat = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(flat.attributes)) if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name);
  return flat;
}

/** Merge plain triangle geometries. */
function merge(parts: THREE.BufferGeometry[]) {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const g of parts.map(plain)) {
    pos.push(...g.getAttribute('position').array);
    nor.push(...g.getAttribute('normal').array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); // for materials that read one
  return out;
}

const WARM = 0xffa64d;

// Sandstone of the ghats: each step and slab its own shade, dark and wet at the waterline, little oil lamps on the steps
// at night.
// Spires: sandstone, lit from below at night by floodlights (lift: 0 at the foot, 1 at the top).
const spireStone = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, side: THREE.DoubleSide });
{
  const lift = attribute('lift', 'float');
  spireStone.colorNode = color(0xc8a47a).mul(lift.mul(0.15).add(0.85));
  spireStone.emissiveNode = color(0xffb46a).mul(night.mul(0.55)).mul(lift.oneMinus().pow(1.5).mul(0.8).add(0.12));
}
const scaffold = new THREE.MeshStandardNodeMaterial({ color: 0x3a3029, roughness: 0.8, side: THREE.DoubleSide });
const steel = new THREE.MeshStandardNodeMaterial({ color: 0x55585c, roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide });
// Concrete of the barrages: sluice gates as dark bands.
const concrete = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 });
concrete.colorNode = mix(color(0x7a756e), color(0x3c3936), step(0.82, fract(uv().x.mul(18))));
// Lamp heads, barrage lights: warm, bright at night.
const lights = new THREE.MeshBasicNodeMaterial();
lights.userData.glows = true;
lights.colorNode = color(WARM).mul(night.mul(4).add(0.5));
// The expressway's sodium lamps.
const sodium = new THREE.MeshBasicNodeMaterial();
sodium.userData.glows = true;
sodium.colorNode = color(0xff8a2a).mul(night.mul(5).add(0.4));
// Banners on the lamp posts: maroon cloth with a gold ring and bar, lit at night.
const banner = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, side: THREE.DoubleSide });
{
  const ring = smoothstep(0.035, 0.015, abs(length(uv().sub(vec2(0.5, 0.62)).mul(vec2(1, 0.33))).sub(0.12)));
  const bar = step(abs(uv().x.sub(0.5)), 0.03).mul(step(0.2, uv().y)).mul(step(uv().y, 0.5));
  const gold = ring.max(bar);
  banner.colorNode = mix(color(0x5a1018), color(0xd8a640), gold);
  banner.emissiveNode = mix(color(0x3a0a10), color(0xffc860), gold).mul(night.mul(0.8));
}
// Aviation lights, blinking red.
const beacons = new THREE.MeshBasicNodeMaterial();
beacons.userData.glows = true;
beacons.colorNode = color(0xff2a1a).mul(step(0.5, fract(time.mul(0.7))).mul(night.mul(5).add(1)));
// The state broadcast on the towers' screens: rows of glyphs that change, scanlines, and now and then a burst of static
// where someone hijacks it.
const screen = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
screen.userData.glows = true;
{
  const cell = floor(uv().mul(vec2(22, 9)));
  const glyph = step(0.55, hash(cell.x.mul(17).add(cell.y.mul(131)).add(floor(time.mul(1.5)).mul(7))));
  const lines = fract(uv().y.mul(90)).mul(0.35).add(0.65);
  const hijack = step(0.9, fract(time.mul(0.045)));
  const noise = hash(floor(uv().mul(vec2(160, 90))).dot(vec2(1, 157)).add(floor(time.mul(24)).mul(3.1)));
  const state = mix(color(0x2a0d05), color(0xff8a2a), glyph).mul(lines);
  screen.colorNode = mix(state, vec3(noise).mul(color(0xbfeaff)), hijack).mul(night.mul(1.6).add(0.5));
}
// The light-forms: additive lines, cyan white, faint by day and glowing at night, shimmering. They are seen through the
// haze from far off, so no fog.
const lightForm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
lightForm.colorNode = vec3(0.18, 0.66, 1).mul(night.mul(0.55).add(0.08)).mul(sin(time.mul(0.9).add(positionLocal.x.mul(0.02))).mul(0.15).add(0.85));

/** A tower of the Nagara style: a curving body, fluted (eight projections) and banded in tiers, from y to y + h. */
function shikhara(r: number, h: number, x: number, y: number, z: number, rows = 84, around = 48) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const tier = Math.abs(((t * 14) % 1) - 0.5) < 0.12 ? 0.965 : 1;
    pts.push(new THREE.Vector2(r * (1 - 0.72 * t ** 1.7) * tier, t * h));
  }
  pts.push(new THREE.Vector2(0.001, h));
  const g = new THREE.LatheGeometry(pts, around);
  const p = g.getAttribute('position');
  for (let k = 0; k < p.count; k++) {
    const f = 1 + 0.07 * Math.cos(8 * Math.atan2(p.getX(k), p.getZ(k)));
    p.setXYZ(k, p.getX(k) * f + x, p.getY(k) + y, p.getZ(k) * f + z);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * A temple spire of foot radius r and height h in its own frame (foot at the origin): procedural stone, unless `profile`
 * is given (a generated model stands there instead: its radius in metres at each fraction of its height), then the
 * scaffolding around it and floodlights at the scaffolding's top.
 */
function spireParts(r: number, h: number, profile?: (t: number) => number) {
  const PLINTH = 4.6;
  const body = 0.84 * h - PLINTH;
  let solid: THREE.BufferGeometry | null = null;
  if (!profile) {
    const stone: THREE.BufferGeometry[] = [
      new THREE.BoxGeometry(2.5 * r, 3, 2.5 * r).translate(0, 1.5, 0),
      new THREE.BoxGeometry(2.1 * r, 1.6, 2.1 * r).translate(0, 3.8, 0),
      shikhara(r, body, 0, PLINTH, 0),
    ];
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) stone.push(shikhara(r * 0.32, body * 0.36, sx * r * 0.82, PLINTH, sz * r * 0.82, 30, 20));
    // The amalaka (a ribbed, flattened stone disc), the kalasha (a pot) and a finial.
    const top = PLINTH + body;
    const crown = r * 0.28 * 1.3;
    const amalaka = new THREE.SphereGeometry(crown, 32, 10);
    const ap = amalaka.getAttribute('position');
    for (let k = 0; k < ap.count; k++) {
      const f = 1 + 0.1 * Math.cos(24 * Math.atan2(ap.getX(k), ap.getZ(k)));
      ap.setXYZ(k, ap.getX(k) * f, ap.getY(k) * 0.4 + top + crown * 0.3, ap.getZ(k) * f);
    }
    amalaka.computeVertexNormals();
    stone.push(amalaka, new THREE.SphereGeometry(crown * 0.35, 14, 8).translate(0, top + crown * 0.95, 0), new THREE.ConeGeometry(crown * 0.12, crown * 1.4, 8).translate(0, top + crown * 1.9, 0));
    solid = merge(stone);
    const pos = solid.getAttribute('position');
    solid.setAttribute('lift', new THREE.Float32BufferAttribute(Array.from({ length: pos.count }, (_, k) => Math.min(1, Math.max(0, pos.getY(k) / h))), 1));
  }

  // Scaffolding around the body: twelve poles leaning in with it, rings every 3 m, braces in every other bay; floodlights
  // at the top; cables down to the ground.
  const cage = new Faces();
  const radius = profile
    ? (y: number) => profile(y / h) * 1.08 + 0.8
    : (y: number) => r * (1 - 0.72 * Math.min(1, Math.max(0, (y - PLINTH) / body)) ** 1.7) * 1.12 + 0.9;
  const P = (k: number, y: number) => new THREE.Vector3(Math.cos((k * Math.PI) / 6) * radius(y), y, Math.sin((k * Math.PI) / 6) * radius(y));
  const [y0, y1] = profile ? [h * 0.22, h * 0.86] : [PLINTH + body * 0.16, PLINTH + body * 0.92];
  const anchor = (profile ? profile(0.03) : r) * 2.6;
  const rings: number[] = [];
  for (let y = y0; y <= y1; y += 3) rings.push(y);
  for (let k = 0; k < 12; k++) {
    for (let j = 0; j + 1 < rings.length; j++) {
      cage.beam(P(k, rings[j]), P(k, rings[j + 1]), 0.16);
      if ((j + k) % 2 === 0) cage.beam(P(k, rings[j]), P(k + 1, rings[j + 1]), 0.1);
    }
    for (const y of rings) cage.beam(P(k, y), P(k + 1, y), 0.12);
    if (k % 3 === 1) cage.beam(P(k, rings[rings.length - 1]), P(k, 0).setLength(anchor).setY(0), 0.07);
  }
  const lamps = new Faces();
  for (let k = 0; k < 12; k += 3) {
    const p = P(k, rings[rings.length - 1]);
    lamps.beam(p, p.clone().add(new THREE.Vector3(0, 0.7, 0)), 0.7);
  }
  return { solid, cage: cage.geometry(), lamps: lamps.geometry() };
}

/** A broadcast tower of height h, foot at the origin, its loudspeakers and screen facing +z. */
function towerParts(h: number) {
  const frame = new Faces();
  const half = (y: number) => 4 - (3 * y) / h;
  const corner = (sx: number, sz: number, y: number) => new THREE.Vector3(sx * half(y), y, sz * half(y));
  const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  for (const [sx, sz] of corners) frame.beam(corner(sx, sz, 0), corner(sx, sz, h), 0.35);
  for (let y = 6; y < h; y += 6) {
    corners.forEach(([sx, sz], k) => {
      const [tx, tz] = corners[(k + 1) % 4];
      frame.beam(corner(sx, sz, y), corner(tx, tz, y), 0.2);
      frame.beam(corner(sx, sz, y - 6), corner(tx, tz, y), 0.12);
      frame.beam(corner(tx, tz, y - 6), corner(sx, sz, y), 0.12);
    });
  }
  frame.beam(new THREE.Vector3(0, h, 0), new THREE.Vector3(0, h + 9, 0), 0.25);
  const horns: THREE.BufferGeometry[] = [new THREE.BoxGeometry(3.2, 0.3, 3.2).translate(0, h, 0)];
  for (const y of [h - 2, h - 4.6]) {
    for (let k = 0; k < 4; k++) horns.push(new THREE.ConeGeometry(0.75, 2.4, 12, 1, true).rotateX(-Math.PI / 2).translate(0, y, 1.6).rotateY((k * Math.PI) / 2));
  }
  const panel = new THREE.PlaneGeometry(8, 4.5).translate(0, h * 0.42, half(h * 0.42) + 0.6);
  return { frame: merge([frame.geometry(), ...horns]), panel, beacon: new THREE.BoxGeometry(0.5, 0.5, 0.5).translate(0, h + 9.3, 0) };
}

/** A pointed arch w wide and h tall, flat, facing +z, the middle of its foot at the origin. */
function arch(w: number, h: number) {
  const s = new THREE.Shape();
  const spring = h - w * 0.62; // where the sides start to curve in
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, spring);
  s.quadraticCurveTo(w / 2, h - w * 0.12, 0, h);
  s.quadraticCurveTo(-w / 2, h - w * 0.12, -w / 2, spring);
  s.closePath();
  return new THREE.ShapeGeometry(s, 8);
}

/** Line strokes w wide in the xy plane, one quad per segment. */
function strokes(lines: [number, number][][], w: number) {
  const f = new Faces();
  for (const line of lines) {
    for (let k = 0; k + 1 < line.length; k++) {
      const [[ax, ay], [bx, by]] = [line[k], line[k + 1]];
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const [nx, ny] = [(-(by - ay) / l) * (w / 2), ((bx - ax) / l) * (w / 2)];
      f.quad([ax - nx, ay - ny, 0], [bx - nx, by - ny, 0], [bx + nx, by + ny, 0], [ax + nx, ay + ny, 0]);
    }
  }
  return f.geometry();
}
const circle = (r: number, x = 0, y = 0, n = Math.max(24, Math.round(r * 0.6))): [number, number][] =>
  Array.from({ length: n + 1 }, (_, k) => [x + Math.cos((k / n) * Math.PI * 2) * r, y + Math.sin((k / n) * Math.PI * 2) * r]);
/** Petals: pointed arches from radius r0 to a tip at r1, n of them. */
const petals = (n: number, r0: number, r1: number): [number, number][][] =>
  Array.from({ length: n }, (_, k) => {
    const [a, w] = [(k / n) * Math.PI * 2, Math.PI / n];
    return Array.from({ length: 13 }, (_, i) => {
      const t = i / 12; // across the petal, one side to the other
      const s = Math.sin(t * Math.PI); // out toward the tip in the middle
      const ang = a - w + 2 * w * t;
      const rr = r0 + (r1 - r0) * s ** 0.7;
      return [Math.cos(ang) * rr, Math.sin(ang) * rr] as [number, number];
    });
  });
/** An equilateral triangle of circumradius r, pointing up (or down), its middle lifted by dy. */
const triangle = (r: number, up: boolean, dy: number): [number, number][] =>
  [0, 1, 2, 3].map((k) => {
    const a = (up ? Math.PI / 2 : -Math.PI / 2) + (k * Math.PI * 2) / 3;
    return [Math.cos(a) * r, Math.sin(a) * r + dy];
  });

/** A light-form of radius r: layers of strokes, each turning at its own rate in its plane. */
function lightFormLayers(kind: number, r: number): { geometry: THREE.BufferGeometry; spin: number }[] {
  const w = Math.max(1.2, r * 0.008);
  if (kind === 0) {
    // After the Sri Yantra: circles with spokes ending in small circles, a lotus of eight, nested triangles, a point.
    const spokes = Array.from({ length: 8 }, (_, k) => {
      const a = (k * Math.PI) / 4;
      return [[Math.cos(a) * r * 0.93, Math.sin(a) * r * 0.93], [Math.cos(a) * r * 1.25, Math.sin(a) * r * 1.25]] as [number, number][];
    });
    const ends = Array.from({ length: 8 }, (_, k) => circle(r * 0.05, Math.cos((k * Math.PI) / 4) * r * 1.3, Math.sin((k * Math.PI) / 4) * r * 1.3, 20));
    const tri = [0.55, 0.43, 0.31].map((s, k) => triangle(r * s, true, r * [-0.03, 0.05, 0.1][k])).concat([0.55, 0.45, 0.35, 0.22].map((s, k) => triangle(r * s, false, r * [0.03, -0.04, -0.09, 0][k])));
    return [
      { geometry: strokes([circle(r), circle(r * 0.93), ...spokes, ...ends], w * 1.2), spin: 0 },
      { geometry: strokes([circle(r * 0.6), ...petals(8, r * 0.6, r * 0.88)], w), spin: 0.05 },
      { geometry: strokes([...tri, circle(r * 0.03, 0, 0, 12)], w), spin: -0.03 },
    ];
  }
  if (kind === 1) {
    // A lotus: sixteen petals round eight.
    return [
      { geometry: strokes([circle(r), circle(r * 0.96), circle(r * 0.55)], w * 1.2), spin: 0 },
      { geometry: strokes(petals(16, r * 0.55, r * 0.94), w), spin: 0.04 },
      { geometry: strokes([circle(r * 0.3), ...petals(8, r * 0.3, r * 0.53), circle(r * 0.08, 0, 0, 16)], w), spin: -0.07 },
    ];
  }
  // A wheel: rings, twenty-four spokes, small circles round the rim.
  const spokes = Array.from({ length: 24 }, (_, k) => {
    const a = (k * Math.PI) / 12;
    return [[Math.cos(a) * r * 0.22, Math.sin(a) * r * 0.22], [Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9]] as [number, number][];
  });
  const beads = Array.from({ length: 24 }, (_, k) => circle(r * 0.03, Math.cos((k * Math.PI) / 12 + 0.13) * r * 0.95, Math.sin((k * Math.PI) / 12 + 0.13) * r * 0.95, 12));
  return [
    { geometry: strokes([circle(r), circle(r * 0.9), ...beads], w * 1.2), spin: -0.02 },
    { geometry: strokes([...spokes, circle(r * 0.22), circle(r * 0.1)], w), spin: 0.09 },
  ];
}

/** A generated model's own material as a node material that glows warm at night, more toward its foot (`lift` 0–1 up it). */
function nightLit(source: THREE.MeshStandardMaterial, under: number, over: number) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: source.roughness, metalness: source.metalness });
  for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'] as const) m[key] = source[key];
  const lift = attribute('position', 'vec3').y; // the model stands 1 unit tall
  if (source.map) m.emissiveNode = texture(source.map).rgb.mul(color(0xffb070)).mul(night).mul(lift.oneMinus().pow(1.5).mul(under).add(over));
  return m;
}

/** The radius of a model 1 unit tall at each fraction of its height (its widest vertex in each of 50 bands). */
function outline(g: THREE.BufferGeometry): (t: number) => number {
  const bands = new Float32Array(50);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const b = Math.min(49, Math.max(0, Math.floor(p.getY(i) * 50)));
    bands[b] = Math.max(bands[b], Math.hypot(p.getX(i), p.getZ(i)));
  }
  return (t) => bands[Math.min(49, Math.max(0, Math.floor(t * 50)))];
}

/**
 * The city's generated models (image-to-3D, art-src/prakashi/): the spire and the palace, each centred, standing on
 * y = 0 and 1 unit tall, in their own materials lit warm at night.
 */
export async function loadCityModels() {
  const [spire, palace] = await Promise.all(
    ['/prakashi/shikhara.glb', '/prakashi/palace.glb'].map(async (url) => {
      const { geometry, material } = await loadModel(url);
      const [min, max] = [geometry.boundingBox!.min.clone(), geometry.boundingBox!.max.clone()]; // translate remeasures the box in place
      const h = max.y - min.y;
      geometry.translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2).scale(1 / h, 1 / h, 1 / h);
      geometry.computeBoundingSphere();
      return { geometry, material };
    }),
  );
  return {
    spire: { geometry: spire.geometry, material: nightLit(spire.material, 0.9, 0.12), outline: outline(spire.geometry) },
    palace: { geometry: palace.geometry, far: await coarse(palace.geometry, 0.08), material: nightLit(palace.material, 0.45, 0.12) },
  };
}

/** A coarse copy of a model for far off: the same vertices, about `ratio` of its triangles (meshoptimizer's sloppy
 * simplifier, which ignores the seams of its texture). */
async function coarse(g: THREE.BufferGeometry, ratio: number): Promise<THREE.BufferGeometry> {
  await MeshoptSimplifier.ready;
  const index = Uint32Array.from(g.getIndex()!.array);
  const [kept] = MeshoptSimplifier.simplifySloppy(index, g.getAttribute('position').array as Float32Array, 3, null, Math.floor((index.length * ratio) / 3) * 3, 0.05);
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
  out.setIndex(new THREE.BufferAttribute(kept, 1));
  out.boundingSphere = g.boundingSphere;
  return out;
}
export type CityModels = Awaited<ReturnType<typeof loadCityModels>>;

/**
 * The city's set pieces, in a group in the city's frame that follows the floating origin (`origin`), with their
 * colliders (the ghats' parapet, the barrages, the spires' plinths, the towers' feet) on one fixed body.
 */
export function createCityView(physics: RAPIER.World, c: City, buildings: Blocks, origin: { x: number; z: number }, models: CityModels | null) {
  const group = new THREE.Group();
  const look = LOOKS[c.kind] ?? LOOKS.prakashi;
  const old = themeOf(c).old;
  const ghatStone = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, side: THREE.DoubleSide }); // its shading knows this city's water level
  const body = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const solid = (desc: RAPIER.ColliderDesc) => addFixed(physics, desc, body);
  const box = (hx: number, hy: number, hz: number, x: number, y: number, z: number, yaw: number) =>
    solid(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }));
  const [ox, oz] = [c.ox - c.x, c.oz - c.z];
  /** City-frame point at angle a (from beta) and radius rho about the river's centre, at height y. */
  const P = (a: number, rho: number, y: number) => [ox + Math.cos(c.beta + a) * rho, y, oz + Math.sin(c.beta + a) * rho];
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, shadows = true) => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = m.receiveShadow = shadows;
    if (material === water || material === still) reflective(m);
    else mirrorable(m);
    group.add(m);
    return m;
  };

  /** The city's water: dark and glassy, a ripple in its gloss; `glint`: how much its ripples catch the city's lights at night. */
  const makeWater = (glint: number, swell = 1) => {
    const water = new THREE.MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0 });
    water.envNode = reflecting(skyLight, 0.9, 0.6);
    water.colorNode = mix(color(look.water[0]), color(look.water[1]), night); // murky by day, black at night
    const p = positionLocal.xz;
    const tilt = ripples(p).mul(0.05 * swell).toVar();
    water.normalNode = transformNormalToView(normalize(vec3(tilt.x.negate(), 1, tilt.y.negate())));
    if (glint) water.emissiveNode = mix(lampColour, mix(color(0xff4fa0), color(0x34f0d8), noise2(p.mul(0.05)).mul(0.5).add(0.5)), Math.min(1, look.neon * 0.5)).mul(smoothstep(0.03 * swell, 0.08 * swell, tilt.x.abs().add(tilt.y.abs()))).mul(night.mul(glint));
    return water;
  };
  const water = makeWater(0); // the river: black, its own lamps and reflections on it
  const still = makeWater(0.22, 0.4); // canals, lakes, the well: calmer
  // What runs on rails here, up and down a line about the arc's centre: each car `offsets[i]` radians along from the first.
  const runners: { cars: THREE.Object3D[]; offsets: number[]; rho: number; y: number; a0: number; a1: number; a: number; way: number; speed: number }[] = [];

  // The river.
  if (c.river) {
    const f = new Faces();
    const [r0, r1] = [c.arc - c.half - 14, c.arc + c.half - GHAT + 6];
    const n = 280;
    for (let k = 0; k < n; k++) {
      const [a0, a1] = [-c.span - 0.004 + ((2 * c.span + 0.008) * k) / n, -c.span - 0.004 + ((2 * c.span + 0.008) * (k + 1)) / n];
      for (let i = 0; i < 4; i++) {
        const [ra, rb] = [r0 + ((r1 - r0) * i) / 4, r0 + ((r1 - r0) * (i + 1)) / 4];
        f.quad(P(a0, ra, c.water), P(a1, ra, c.water), P(a1, rb, c.water), P(a0, rb, c.water));
      }
    }
    add(f.geometry(), water, false).receiveShadow = true;
  }

  // The city's other waters (world/cities.ts): canals and lakes are that same water over the basins the land makes for
  // them; a frozen lake is ice that holds a car; a stepwell is stone steps down four sides to a square of water.
  /** City-frame point of (u, v) in water w's frame, at height y. */
  const inFrame = (w: Water, u: number, v: number, y: number) => [ox + w.cos * u - w.sin * v, y, oz + w.sin * u + w.cos * v];
  /** Water w's outline, `grow` m wider all round, as a flat sheet at height y. */
  const sheet = (w: Water, grow: number, y: number) => {
    const [a, b] = [w.hu + grow, w.hv + grow];
    const r = Math.min(w.round + (w.round ? grow : 0), a, b);
    const rim: number[][] = [];
    [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([su, sv], q) => {
      for (let i = 0; i <= (r > 0 ? 6 : 0); i++) {
        const t = ((q + i / 6) * Math.PI) / 2;
        rim.push(inFrame(w, w.u + su * (a - r) + Math.cos(t) * r, w.v + sv * (b - r) + Math.sin(t) * r, y));
      }
    });
    const middle = inFrame(w, w.u, w.v, y);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(rim.flatMap((p, i) => [...middle, ...rim[(i + 1) % rim.length], ...p]), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(rim.flatMap(() => [0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    return g;
  };
  for (const w of waters(c)) {
    const top = c.level - w.top;
    const turn = -Math.atan2(w.sin, w.cos);
    if (w.kind === 'ice') {
      // Grey-blue ice, cracked, snow lying on it in drifts; a slab under it for the car.
      const ice = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
      const p = positionLocal.xz;
      const crack = smoothstep(0.035, 0, noise2(p.mul(0.09)).abs()).mul(0.5).add(smoothstep(0.02, 0, noise2(p.mul(0.31).add(7)).abs()).mul(0.3));
      const drift = smoothstep(0.1, 0.5, noise2(p.mul(0.035)));
      ice.colorNode = mix(mix(color(0x9fc4d6), color(0xe9f3f7), drift), color(0x4f7f96), crack);
      ice.roughnessNode = mix(float(0.12), float(0.85), drift);
      add(sheet(w, 1, top), ice, false).receiveShadow = true;
      const [x, , z] = inFrame(w, w.u, w.v, 0);
      box(w.hu, 0.15, w.hv, x, top - 0.15, z, turn);
    } else if (w.kind === 'well') {
      const stone = new THREE.MeshStandardNodeMaterial({ color: 0xd9a08a, roughness: 0.9, side: THREE.DoubleSide });
      stone.emissiveNode = color(0xd9a08a).mul(night.mul(0.1));
      const STEPS = 12;
      const [run, rise] = [w.bank / STEPS, w.bed / STEPS];
      const steps = new Faces();
      for (let side = 0; side < 4; side++) {
        // In the side's own frame: p out from the well's middle, q along the side.
        const [cs, sn] = [Math.cos((side * Math.PI) / 2), Math.sin((side * Math.PI) / 2)];
        const to = (p: number, q: number, y: number) => inFrame(w, w.u + p * cs - q * sn, w.v + p * sn + q * cs, y);
        for (let i = 0; i < STEPS; i++) {
          const [a0, a1] = [w.hu - i * run, w.hu - (i + 1) * run];
          const [y0, y1] = [c.level - i * rise + 0.05, c.level - (i + 1) * rise + 0.05];
          steps.quad(to(a1, -a1, y0), to(a0, -a0, y0), to(a0, a0, y0), to(a1, a1, y0)); // the tread
          steps.quad(to(a1, -a1, y1), to(a1, -a1, y0), to(a1, a1, y0), to(a1, a1, y1)); // the riser below it
        }
      }
      add(steps.geometry(), stone);
      const wet = w.hu - (w.top / w.bed) * w.bank + 0.4; // where the water meets the steps
      add(sheet({ ...w, hu: wet, hv: wet }, 0, top), still, false);
      // A domed kiosk at each corner of its rim.
      const kiosks: THREE.BufferGeometry[] = [];
      for (const [su, sv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const [x, , z] = inFrame(w, w.u + su * (w.hu + 2.2), w.v + sv * (w.hv + 2.2), 0);
        const put = (g: THREE.BufferGeometry) => kiosks.push(g.rotateY(turn).translate(x, c.level, z));
        for (const [px, pz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) put(new THREE.BoxGeometry(0.3, 2.6, 0.3).translate(px * 1.1, 1.3, pz * 1.1));
        put(new THREE.BoxGeometry(3, 0.3, 3).translate(0, 2.75, 0));
        put(new THREE.SphereGeometry(1.4, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 2.9, 0));
      }
      add(merge(kiosks), stone);
    } else add(sheet(w, 3, top), still, false).receiveShadow = true;
  }

  // The ghats: fourteen broad steps from below the water up to the city, and a parapet along their top.
  const STEPS = 14;
  const run = GHAT / STEPS;
  const rise = (c.level - c.water + 1) / STEPS;
  const foot = c.arc + c.half - GHAT;
  if (c.river) {
    const f = new Faces();
    const n = Math.ceil((2 * c.span * (c.arc + c.half)) / 4);
    const along = (a: number) => (a + c.span) * (c.arc + c.half);
    for (let k = 0; k < n; k++) {
      const [a0, a1] = [-c.span + (2 * c.span * k) / n, -c.span + (2 * c.span * (k + 1)) / n];
      const [u0, u1] = [along(a0), along(a1)];
      for (let i = 0; i < STEPS; i++) {
        const [r0, r1] = [foot + i * run, foot + (i + 1) * run];
        const [y0, y1] = [c.water - 1 + i * rise, c.water - 1 + (i + 1) * rise];
        const [v0, v1] = [i * run, (i + 1) * run];
        f.quad(P(a0, r0, y0), P(a1, r0, y0), P(a1, r0, y1), P(a0, r0, y1), [[u0, v0], [u1, v0], [u1, v0], [u0, v0]]);
        f.quad(P(a0, r0, y1), P(a1, r0, y1), P(a1, r1, y1), P(a0, r1, y1), [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
      }
    }
    const u = uv().x;
    const v = uv().y;
    const tread = step(0.5, attribute('normal', 'vec3').y);
    const stair = floor(v.div(run));
    const tone = hash(stair.mul(13).add(floor(u.div(3.1)))).mul(0.14).add(0.86);
    const wet = smoothstep(c.water + 0.6, c.water - 0.2, positionLocal.y);
    ghatStone.colorNode = mix(color(0xb99c76).mul(tone), color(0x3f362c), wet.mul(0.75)).mul(mix(float(0.74), float(1), tread));
    // At night the palaces' windows and the lamps light the steps warm, more toward the top; oil lamps, one in about
    // eight 2 m cells of a step, above the water. A quay open to the avenue has neither windows over it nor oil lamps.
    const bare = themeOf(c).quay > 0;
    const cell = floor(u.div(2));
    const here = step(0.88, hash(cell.mul(7.7).add(stair.mul(131.3)))).mul(tread).mul(step(c.water + 0.3, positionLocal.y));
    const spot = smoothstep(0.32, 0.1, length(vec2(fract(u.div(2)).sub(0.5).mul(2), fract(v.div(run)).sub(0.5).mul(run))));
    const glow = smoothstep(c.water, c.level, positionLocal.y).mul(0.1).add(0.03);
    ghatStone.emissiveNode = color(WARM).mul(bare ? glow.mul(0.06) : spot.mul(here).mul(6).add(glow)).mul(night);
    add(f.geometry(), ghatStone);

    // The parapet along the ghats' top, solid, so no car goes down them into the river.
    const wall = new Faces();
    const m = Math.ceil((2 * c.span * (c.arc + c.half)) / 6);
    const [ra, rb] = [c.arc + c.half + 0.15, c.arc + c.half + 0.55];
    const [lo, hi] = [c.level - 0.3, c.level + 0.9];
    const pieces: number[] = [];
    for (let k = 0; k < m; k++) {
      const [a0, a1] = [-c.span + (2 * c.span * k) / m, -c.span + (2 * c.span * (k + 1)) / m];
      wall.quad(P(a1, ra, lo), P(a0, ra, lo), P(a0, ra, hi), P(a1, ra, hi));
      wall.quad(P(a0, rb, lo), P(a1, rb, lo), P(a1, rb, hi), P(a0, rb, hi));
      wall.quad(P(a0, ra, hi), P(a1, ra, hi), P(a1, rb, hi), P(a0, rb, hi));
      const mid = (a0 + a1) / 2;
      const [x, , z] = P(mid, (ra + rb) / 2, 0);
      pieces.push(x, c.level + 0.3, z, -(c.beta + mid), ((a1 - a0) * (ra + rb)) / 4, 0.75, 0);
    }
    addWalls(physics, pieces, body);
    add(wall.geometry(), ghatStone);
  }

  // Chhatris on the ghats: small domed pavilions on four pillars, one every ~90 m, halfway down.
  if (old) {
    const parts: THREE.BufferGeometry[] = [];
    const n = Math.floor((2 * c.span * (c.arc + c.half)) / 90);
    const i = Math.floor(STEPS * 0.55);
    const y = c.water - 1 + (i + 1) * rise;
    for (let k = 0; k < n; k++) {
      const a = -c.span + (2 * c.span * (k + 0.5)) / n;
      const [x, , z] = P(a, foot + (i + 0.5) * run, 0);
      const yaw = -(c.beta + a);
      const piece = (g: THREE.BufferGeometry) => parts.push(g.rotateY(yaw).translate(x, y, z));
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) piece(new THREE.BoxGeometry(0.35, 2.8, 0.35).translate(sx * 1.4, 1.4, sz * 1.4));
      piece(new THREE.BoxGeometry(3.6, 0.35, 3.6).translate(0, 2.95, 0));
      piece(new THREE.SphereGeometry(1.75, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 3.1, 0));
      piece(new THREE.ConeGeometry(0.18, 0.9, 8).translate(0, 5.2, 0));
    }
    const g = merge(parts);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.getAttribute('position').count * 2)).fill(0.4), 2));
    add(g, ghatStone);
  }

  // The barrages that hold the river at both ends: concrete walls with lights along their crest, none under the
  // expressway's ramps, which pass over them.
  const deck = buildings.deck();
  const underDeck = (x: number, z: number) => !!deck && deck.x.some((dx, k) => Math.hypot(dx - c.x - x, deck.z[k] - c.z - z) < deck.half + 6);
  for (const end of c.river ? [-1, 1] : []) {
    const a = end * (c.span + DAM.past / c.arc);
    const [r0, r1] = [c.arc - c.half - 20, c.arc + c.half + 5];
    const [bottom, crest] = [c.water - 5, c.level + DAM.crest];
    const [x, , z] = P(a, (r0 + r1) / 2, 0);
    const yaw = -(c.beta + a);
    add(new THREE.BoxGeometry(r1 - r0, crest - bottom, DAM.thick).rotateY(yaw).translate(x, (bottom + crest) / 2, z), concrete);
    box((r1 - r0) / 2, (crest - bottom) / 2, DAM.thick / 2, x, (bottom + crest) / 2, z, yaw);
    const heads: THREE.BufferGeometry[] = [];
    for (let rho = r0 + 6; rho < r1; rho += 12) {
      const [lx, , lz] = P(a, rho, 0);
      if (underDeck(lx, lz)) continue;
      heads.push(new THREE.BoxGeometry(0.6, 0.4, 0.6).translate(lx, crest + 2.2, lz), new THREE.BoxGeometry(0.15, 2, 0.15).translate(lx, crest + 1, lz));
    }
    add(merge(heads), lights, false);
  }

  // The spires: the generated model scaled to each one's height (or procedural stone), in scaffolding.
  for (const s of buildings.spires()) {
    const model = models?.spire;
    const wide = model ? s.r / model.outline(0.02) : 1; // the model's foot to the spire's radius; its height stretched to s.h
    const parts = spireParts(s.r, s.h, model && ((t) => model.outline(t) * wide));
    const place = (m: THREE.Mesh) => {
      m.position.set(s.x - c.x, c.level, s.z - c.z);
      m.rotation.y = s.yaw;
      return m;
    };
    if (model) place(add(model.geometry, model.material)).scale.set(wide, s.h, wide);
    else if (parts.solid) place(add(parts.solid, spireStone));
    place(add(parts.cage, scaffold));
    place(add(parts.lamps, lights, false));
    box(s.r * 0.8, 2.4, s.r * 0.8, s.x - c.x, c.level + 2.4, s.z - c.z, s.yaw);
  }

  // The palaces on the ghats: the generated model, instanced (or boxes in the buildings' shader), solid.
  const runs: { near: THREE.InstancedMesh; far: THREE.InstancedMesh; middle: THREE.Vector3 }[] = [];
  {
    const palaces = buildings.palaces();
    if (models) {
      // In runs of twelve along the river, each its own mesh, so only the near ones draw (and cast shadows); far off,
      // a coarse copy of the model.
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      for (let i = 0; i < palaces.length; i += 12) {
        const run = palaces.slice(i, i + 12);
        const [near, far] = [models.palace.geometry, models.palace.far].map((g) => new THREE.InstancedMesh(g, models.palace.material, run.length));
        for (const mesh of [near, far]) {
          run.forEach((p, k) => mesh.setMatrixAt(k, m.compose(new THREE.Vector3(p.x - c.x, c.level, p.z - c.z), q.setFromAxisAngle(Y, p.yaw), new THREE.Vector3(p.h, p.h, p.h))));
          mesh.receiveShadow = true;
          mesh.computeBoundingSphere();
          group.add(mesh);
        }
        near.castShadow = true;
        runs.push({ near, far, middle: near.boundingSphere!.center.clone() });
      }
    } else if (palaces.length) {
      group.add(blockMesh(Float32Array.from(palaces.flatMap((p) => [p.x - c.x, c.level, p.z - c.z, p.yaw, PALACE.w * p.h, p.h, PALACE.d * p.h, 0.3]))));
    }
    for (const p of palaces) box((PALACE.w * p.h) / 2, p.h / 2, (PALACE.d * p.h) / 2, p.x - c.x, c.level + p.h / 2, p.z - c.z, p.yaw);
  }

  // The broadcast towers.
  for (const t of buildings.towers()) {
    const parts = towerParts(t.h);
    for (const [geometry, material, shadows] of [[parts.frame, steel, true], [parts.panel, screen, false], [parts.beacon, beacons, false]] as const) {
      const m = add(geometry, material, shadows);
      m.position.set(t.x - c.x, c.level, t.z - c.z);
      m.rotation.y = t.yaw;
    }
    box(4.2, 3, 4.2, t.x - c.x, c.level + 3, t.z - c.z, t.yaw);
  }

  // The expressway on stilts (its asphalt comes with the tiles, and the tiles' guardrails keep cars on it): its surface
  // is solid here; a concrete slab, piers down to the riverbed or the ground every ~32 m, and sodium lamps with banners
  // on the river side every ~36 m.
  if (deck) {
    const n = deck.x.length;
    const L = (k: number, side: number, d: number, y: number) => [deck.x[k] - c.x + deck.nx[k] * side * d, y, deck.z[k] - c.z + deck.nz[k] * side * d];
    const verts = new Float32Array(n * 6);
    const idx: number[] = [];
    for (let k = 0; k < n; k++) {
      verts.set(L(k, -1, deck.half + 0.6, deck.h[k]), k * 6);
      verts.set(L(k, 1, deck.half + 0.6, deck.h[k]), k * 6 + 3);
      if (k + 1 < n) idx.push(2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 1, 2 * k + 3, 2 * k + 2);
    }
    solid(RAPIER.ColliderDesc.trimesh(verts, Uint32Array.from(idx)));
    const slab = new Faces();
    const posts = new Faces();
    const heads = new Faces();
    const flags = new Faces();
    const pier: THREE.BufferGeometry[] = [];
    // The river side: where the across direction points toward the river's centre.
    const riverSide = (k: number) => Math.sign(deck.nx[k] * (c.ox - deck.x[k]) + deck.nz[k] * (c.oz - deck.z[k])) || 1;
    let along = 0;
    let [nextPier, nextLamp] = [16, 18];
    for (let k = 0; k + 1 < n; k++) {
      const [h0, h1] = [deck.h[k], deck.h[k + 1]];
      for (const side of [-1, 1]) {
        const d = deck.half + 0.6;
        slab.quad(L(k, side, d, h0 - 1.4), L(k + 1, side, d, h1 - 1.4), L(k + 1, side, d, h1 + 0.02), L(k, side, d, h0 + 0.02));
        slab.quad(L(k, side, deck.half, h0 + 0.02), L(k + 1, side, deck.half, h1 + 0.02), L(k + 1, side, d, h1 + 0.02), L(k, side, d, h0 + 0.02));
      }
      slab.quad(L(k, -1, deck.half + 0.6, h0 - 1.4), L(k, 1, deck.half + 0.6, h0 - 1.4), L(k + 1, 1, deck.half + 0.6, h1 - 1.4), L(k + 1, -1, deck.half + 0.6, h1 - 1.4));
      along += Math.hypot(deck.x[k + 1] - deck.x[k], deck.z[k + 1] - deck.z[k]);
      const [wx, wz] = [deck.x[k], deck.z[k]];
      const ground = cityGround(c, wx, wz, c.level);
      if (along >= nextPier) {
        nextPier += 32;
        const top = h0 - 1.4;
        if (top - ground > 1.5) {
          const yaw = Math.atan2(deck.x[k + 1] - wx, deck.z[k + 1] - wz);
          pier.push(new THREE.BoxGeometry(3.4, top - ground, 2.2).rotateY(yaw).translate(wx - c.x, (top + ground) / 2, wz - c.z));
        }
      }
      if (along >= nextLamp) {
        nextLamp += 36;
        const side = riverSide(k);
        const foot = new THREE.Vector3(...L(k, side, deck.half + 0.35, h0));
        const top = foot.clone().setY(h0 + 9);
        const arm = new THREE.Vector3(...L(k, side, deck.half - 1.6, h0 + 9));
        posts.beam(foot, top, 0.2);
        posts.beam(top, arm, 0.12);
        heads.beam(arm.clone().setY(h0 + 8.95), arm.clone().setY(h0 + 8.6), 0.5);
        // A banner on the pole, facing along the road, a glyph on it.
        const [bx, bz] = [foot.x - deck.nx[k] * side * 0.45, foot.z - deck.nz[k] * side * 0.45];
        const corner = (u: number, y: number) => [bx - deck.nx[k] * side * u, y, bz - deck.nz[k] * side * u];
        flags.quad(corner(0, h0 + 4.4), corner(0.8, h0 + 4.4), corner(0.8, h0 + 6.8), corner(0, h0 + 6.8), [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
    }
    add(slab.geometry(), concrete);
    if (pier.length) add(merge(pier), concrete);
    add(posts.geometry(), steel);
    add(heads.geometry(), sodium, false);
    if (old) add(flags.geometry(), banner, false); // Prakashi's banners
  }

  const sky = skyway(c);
  if (sky) addSkyway(c, sky, add, solid);

  // Floating lamps: thousands of little flames drifting on the river, more near the ghats they were set down from, each
  // with its reflection: a streak on the water reaching toward the eye.
  const right = uniform(new THREE.Vector3(1, 0, 0));
  const up = uniform(new THREE.Vector3(0, 1, 0));
  const eye = uniform(new THREE.Vector3());
  if (old) {
    const COUNT = Math.round(1.7 * 2 * c.span * c.arc); // ~1,700 per km of river
    const random = mulberry32(31);
    const data = new Float32Array(COUNT * 4);
    for (let i = 0; i < COUNT; i++) {
      const near = random() ** 2;
      data.set([-c.span + random() * 2 * c.span, c.half - GHAT + 3 - near * (2 * c.half - GHAT - 16), random(), 0.55 + random() * 0.35], i * 4);
    }
    const lamp = attribute('iLamp', 'vec4'); // angle, across, phase, size
    const a = mod(lamp.x.add(time.mul(0.00009)).add(c.span), 2 * c.span).sub(c.span);
    const rho = lamp.y.add(c.arc).add(sin(time.mul(0.07).add(lamp.z.mul(6.28))).mul(1.5));
    const [cx, cz] = [cos(a.add(c.beta)).mul(rho).add(ox), sin(a.add(c.beta)).mul(rho).add(oz)];
    const corner = attribute('position', 'vec3').xy; // a 1 × 1 quad's corners (positionLocal is the moved position once positionNode is set)
    const flicker = sin(time.mul(11).add(lamp.z.mul(50))).mul(0.15).add(0.85);
    const flame = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    flame.positionNode = vec3(cx, c.water + 0.05, cz).add(right.mul(corner.x.mul(lamp.w))).add(up.mul(corner.y.add(0.5).mul(lamp.w)));
    flame.colorNode = color(0xffa040).mul(smoothstep(0.5, 0.12, length(corner))).mul(flicker).mul(night.mul(3).add(0.4));
    const streak = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const toEye = normalize(vec2(eye.x.sub(cx), eye.z.sub(cz)));
    const out = corner.y.add(0.5); // 0 at the lamp, 1 toward the eye
    streak.positionNode = vec3(cx.add(toEye.x.mul(out.mul(7))).sub(toEye.y.mul(corner.x.mul(0.6))), c.water + 0.02, cz.add(toEye.y.mul(out.mul(7))).add(toEye.x.mul(corner.x.mul(0.6))));
    streak.colorNode = color(0xff9a3a).mul(out.oneMinus().pow(1.5)).mul(smoothstep(0.5, 0.1, abs(corner.x))).mul(flicker).mul(night.mul(1.4));
    for (const material of [streak, flame]) {
      const g = new THREE.InstancedBufferGeometry();
      const quad = new THREE.PlaneGeometry(1, 1);
      g.setIndex(quad.index);
      g.setAttribute('position', quad.getAttribute('position'));
      g.setAttribute('iLamp', new THREE.InstancedBufferAttribute(data, 4));
      g.instanceCount = COUNT;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...P(0, c.arc, c.water)), c.arc * c.span + c.half + 10);
      add(g, material, false);
    }
  }

  // Light-forms in the sky: a yantra over the river, a lotus and a wheel either side, each turning slowly about its
  // upright and its layers turning in their plane.
  // The yantra over the river always faces you (turn 0), as in the concepts; the lotus and the wheel turn about.
  const forms: { group: THREE.Group; layers: { mesh: THREE.Mesh; spin: number }[]; turn: number }[] = [];
  for (const [kind, a, rho, height, r, turn] of !old ? [] : [[0, 0.18, c.arc, 260, 200, 0], [1, -0.3, c.arc + c.half + 520, 260, 140, -0.05], [2, 0.34, c.arc - c.half - 330, 420, 115, 0.06]]) {
    const g = new THREE.Group();
    const [x, , z] = P(a, rho, 0);
    g.position.set(x, c.level + height, z);
    g.rotation.y = Math.atan2(-(x - ox), -(z - oz)); // facing the city to begin with
    const layers = lightFormLayers(kind, r).map(({ geometry, spin }) => {
      const mesh = new THREE.Mesh(geometry, lightForm);
      mesh.renderOrder = 1; // after the sky
      g.add(mesh);
      return { mesh, spin };
    });
    group.add(g);
    forms.push({ group: g, layers, turn });
  }

  // Prakashi's river at night: boats moored along the ghats' foot, each with a lantern; the palaces' windows and the
  // yantra reflected on the water, as streaks that reach toward the eye; and across the river, beyond the sand, the
  // industry that feeds the city: chimneys with red beacons, tanks, sheds under sodium lights.
  const glint = uniform(new THREE.Vector3()); // where the yantra's reflection starts, in the city's frame
  if (old) {
    const random = mulberry32(53);
    const hulls: THREE.BufferGeometry[] = [];
    const lanterns: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 70; k++) {
      const a = -c.span * 0.95 + random() * 1.9 * c.span;
      const [x, , z] = P(a, foot - 3 - random() * 12, 0);
      const yaw = -(c.beta + a) + (random() - 0.5) * 0.5;
      const long = 5 + random() * 3;
      hulls.push(new THREE.SphereGeometry(1, 8, 5).scale(long / 2, 0.45, 0.85).rotateY(yaw).translate(x, c.water + 0.1, z));
      if (random() < 0.5) hulls.push(new THREE.BoxGeometry(long * 0.4, 0.9, 1.3).rotateY(yaw).translate(x, c.water + 0.9, z)); // a canopy
      lanterns.push(new THREE.BoxGeometry(0.18, 0.22, 0.18).translate(x + Math.cos(yaw) * long * 0.4, c.water + 0.85, z - Math.sin(yaw) * long * 0.4));
    }
    add(merge(hulls), new THREE.MeshStandardNodeMaterial({ color: 0x3a2a20, roughness: 0.85 }));
    add(merge(lanterns), lights, false);

    // The windows' glow on the water along the ghats: broken into columns, fading out from the bank.
    const band = new Faces();
    const n = 160;
    for (let k = 0; k < n; k++) {
      const [a0, a1] = [-c.span + (2 * c.span * k) / n, -c.span + (2 * c.span * (k + 1)) / n];
      band.quad(P(a0, foot - 46, c.water + 0.03), P(a1, foot - 46, c.water + 0.03), P(a1, foot - 1, c.water + 0.03), P(a0, foot - 1, c.water + 0.03), [[k, 0], [k + 1, 0], [k + 1, 1], [k, 1]]);
    }
    const shine = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const column = hash(floor(uv().x.mul(9))).mul(sin(time.mul(1.3).add(uv().x.mul(40)).add(uv().y.mul(9))).mul(0.3).add(0.7));
    shine.colorNode = color(WARM).mul(uv().y.pow(2.5)).mul(column).mul(night.mul(0.55));
    add(band.geometry(), shine, false);

    // The yantra's reflection: a long blue streak on the water from under it toward the eye.
    const quad = new THREE.PlaneGeometry(1, 1);
    const streak = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const corner = attribute('position', 'vec3').xy;
    const toEye = normalize(vec2(eye.x.sub(glint.x), eye.z.sub(glint.z)));
    const out = corner.y.add(0.5);
    streak.positionNode = vec3(glint.x.add(toEye.x.mul(out.mul(260))).sub(toEye.y.mul(corner.x.mul(70))), c.water + 0.04, glint.z.add(toEye.y.mul(out.mul(260))).add(toEye.x.mul(corner.x.mul(70))));
    const ripple = sin(out.mul(90).sub(time.mul(1.7))).mul(0.35).add(0.65);
    streak.colorNode = vec3(0.18, 0.66, 1).mul(smoothstep(0.5, 0.05, abs(corner.x))).mul(sin(out.mul(Math.PI))).mul(ripple).mul(night.mul(0.22));
    const m = add(quad, streak, false);
    m.frustumCulled = false;

    // The far bank's industry.
    const works: THREE.BufferGeometry[] = [];
    const tips: THREE.BufferGeometry[] = [];
    const lamps: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 26; k++) {
      const a = -c.span * 0.8 + random() * 1.6 * c.span;
      const [x, , z] = P(a, c.arc - c.half - 150 - random() * 260, 0);
      if (Math.hypot(x, z) > c.ring - 120) continue;
      const yaw = random() * Math.PI;
      if (k % 3 === 0) {
        const [r, h] = [2.5 + random() * 2, 60 + random() * 60];
        works.push(new THREE.CylinderGeometry(r * 0.6, r, h, 10).translate(x, c.level + h / 2, z));
        tips.push(new THREE.BoxGeometry(0.8, 0.8, 0.8).translate(x, c.level + h + 0.6, z));
        box(r, h / 2, r, x, c.level + h / 2, z, 0);
      } else if (k % 3 === 1) {
        const r = 9 + random() * 7;
        works.push(new THREE.CylinderGeometry(r, r, 13, 16).translate(x, c.level + 6.5, z));
        lamps.push(new THREE.BoxGeometry(0.5, 0.4, 0.5).translate(x + r, c.level + 13.4, z));
        box(r * 0.8, 6.5, r * 0.8, x, c.level + 6.5, z, 0);
      } else {
        const [w, d, h] = [30 + random() * 30, 16 + random() * 10, 9 + random() * 5];
        works.push(new THREE.BoxGeometry(w, h, d).rotateY(yaw).translate(x, c.level + h / 2, z));
        lamps.push(new THREE.BoxGeometry(0.5, 0.4, 0.5).translate(x, c.level + h + 0.3, z));
        box(w / 2, h / 2, d / 2, x, c.level + h / 2, z, yaw);
      }
    }
    if (works.length) {
      add(merge(works), new THREE.MeshStandardNodeMaterial({ color: 0x4a4744, roughness: 0.9 }));
      if (tips.length) add(merge(tips), beacons, false);
      if (lamps.length) add(merge(lamps), sodium, false);
    }
  }

  // The expressways of the other river cities. Saptadweep's is a sea link: two pylons astride it, cables fanning down
  // to its edges. Sutanuti's is a cantilever bridge: steel trusses either side, rising to two towers.
  if (deck && !old) {
    const n = deck.x.length;
    const L = (k: number, side: number, d: number, y: number) => new THREE.Vector3(deck.x[k] - c.x + deck.nx[k] * side * d, deck.h[k] + y, deck.z[k] - c.z + deck.nz[k] * side * d);
    const f = new Faces();
    const [k0, k1] = [Math.floor(n * 0.28), Math.floor(n * 0.72)];
    const edge = deck.half + 0.9;
    if (c.kind === 'saptadweep') {
      for (const k of [Math.floor(n * 0.36), Math.floor(n * 0.64)]) {
        const top = L(k, 0, 0, 72);
        for (const side of [-1, 1]) {
          f.beam(L(k, side, edge + 4, -14), L(k, side, 2, 40), 2.4);
          f.beam(L(k, side, 2, 40), top, 2);
          for (let j = 2; j <= 16; j++) for (const way of [-1, 1]) if (k + way * j * 2 > 0 && k + way * j * 2 < n) f.beam(L(k, side, 1, 40 + j * 1.9), L(k + way * j * 2, side, edge, 0.4), 0.22);
        }
      }
      add(f.geometry(), new THREE.MeshStandardNodeMaterial({ color: 0xd9dde0, roughness: 0.6, side: THREE.DoubleSide }));
    } else {
      // The top chord: low at the ends and in the middle, high at the two towers.
      const towers = [k0 + Math.floor((k1 - k0) * 0.27), k0 + Math.floor((k1 - k0) * 0.73)];
      const high = (k: number) => 9 + 34 * Math.max(0, 1 - Math.min(...towers.map((t) => Math.abs(k - t))) / ((k1 - k0) * 0.27)) ** 1.6;
      for (let k = k0; k < k1; k += 2) {
        for (const side of [-1, 1]) {
          const [a, b, ta, tb] = [L(k, side, edge, 0.3), L(k + 2, side, edge, 0.3), L(k, side, edge, high(k)), L(k + 2, side, edge, high(k + 2))];
          f.beam(a, ta, 0.5);
          f.beam(ta, tb, 0.6);
          f.beam((k / 2) % 2 ? a : ta, (k / 2) % 2 ? tb : b, 0.35);
        }
        f.beam(L(k, -1, edge, high(k)), L(k, 1, edge, high(k)), 0.4);
      }
      add(f.geometry(), new THREE.MeshStandardNodeMaterial({ color: 0x8a8f94, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }));
    }
  }

  // Each city's own landmarks (world/blocks.ts keeps buildings clear of them), solid.
  const floodlit = (hex: number, glow = 0.3) => {
    const m = new THREE.MeshStandardNodeMaterial({ color: hex, roughness: 0.8 });
    m.emissiveNode = color(hex).mul(night.mul(glow));
    return m;
  };
  for (const l of buildings.landmarks()) {
    const { r } = l;
    const put = (parts: THREE.BufferGeometry[], material: THREE.Material, shadows = true) => {
      const m = add(merge(parts), material, shadows);
      m.position.set(l.x - c.x, c.level, l.z - c.z);
      m.rotation.y = l.yaw;
      return m;
    };
    const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    if (l.kind === 'dome') {
      // A great old tomb: a square of red sandstone on a plinth, a tall portal with a pointed arch in each face and
      // two tiers of smaller arches either side of it, a marble dome on a drum, chhatris at the corners. The arches
      // glow at night.
      const [red, cream] = c.kind === 'gulabgarh' ? [0xd98c7a, 0xf0d6c4] : [0x9c4f3c, 0xe2c9a8];
      const [y0, wide, tall] = [3, 1.0 * r, 0.34 * r]; // the body: its foot, width and height
      const top = y0 + tall;
      const faces = (make: () => THREE.BufferGeometry) => [0, 1, 2, 3].map((k) => make().rotateY((k * Math.PI) / 2));
      put([new THREE.BoxGeometry(1.5 * r, y0, 1.5 * r).translate(0, y0 / 2, 0), new THREE.BoxGeometry(wide, tall, wide).translate(0, y0 + tall / 2, 0), new THREE.CylinderGeometry(0.34 * r, 0.36 * r, 0.16 * r, 24).translate(0, top + 0.08 * r, 0)], floodlit(red));
      const drumTop = top + 0.16 * r;
      const R = 0.38 * r;
      put(
        [
          // the portals, a little proud of the walls and taller than them; a band round the top of the body
          ...faces(() => new THREE.BoxGeometry(0.4 * r, tall + 0.06 * r, 0.03 * r).translate(0, y0 + (tall + 0.06 * r) / 2, wide / 2 + 0.015 * r)),
          new THREE.BoxGeometry(wide + 0.3, 0.014 * r, wide + 0.3).translate(0, top, 0),
          new THREE.SphereGeometry(R, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.62).scale(1, 1.15, 1).translate(0, drumTop + 0.423 * R, 0),
          new THREE.ConeGeometry(0.03 * r, 0.22 * r, 8).translate(0, drumTop + 0.423 * R + 1.15 * R + 0.1 * r, 0),
          ...corners.map(([sx, sz]) => new THREE.SphereGeometry(0.075 * r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(sx * 0.41 * r, top + 0.11 * r, sz * 0.41 * r)),
          ...corners.map(([sx, sz]) => new THREE.BoxGeometry(0.17 * r, 0.012 * r, 0.17 * r).translate(sx * 0.41 * r, top + 0.105 * r, sz * 0.41 * r)),
        ],
        floodlit(cream, 0.45),
      );
      put(corners.flatMap(([sx, sz]) => corners.map(([px, pz]) => new THREE.BoxGeometry(0.016 * r, 0.1 * r, 0.016 * r).translate((sx * 0.41 + px * 0.06) * r, top + 0.05 * r, (sz * 0.41 + pz * 0.06) * r))), floodlit(red));
      const arches = new THREE.MeshStandardNodeMaterial({ color: 0x2a1a14, roughness: 0.9 });
      arches.emissiveNode = color(WARM).mul(night.mul(0.55));
      put(
        faces(() =>
          merge([
            arch(0.26 * r, tall - 0.02 * r).translate(0, y0 + 0.01 * r, wide / 2 + 0.031 * r),
            ...[-1, 1].flatMap((side) => [0.02, 0.18].map((up) => arch(0.1 * r, 0.12 * r).translate(side * 0.34 * r, y0 + up * r, wide / 2 + 0.01 * r))),
          ]),
        ),
        arches,
        false,
      );
      box(0.75 * r, y0 / 2, 0.75 * r, l.x - c.x, c.level + y0 / 2, l.z - c.z, l.yaw);
      box(wide / 2, 12, wide / 2, l.x - c.x, c.level + 12, l.z - c.z, l.yaw);
    } else if (l.kind === 'solar') {
      // A solar tower: a tall concrete stem, a receiver blazing at its top, and a field of mirrors turned to it.
      const h = 2.2 * r;
      put([new THREE.CylinderGeometry(0.07 * r, 0.13 * r, h, 14).translate(0, h / 2, 0)], concrete);
      const receiver = new THREE.MeshBasicNodeMaterial();
      receiver.userData.glows = true;
      receiver.colorNode = color(0xfff2c8).mul(night.oneMinus().mul(6).add(0.6)); // it blazes by day, as the real ones do
      put([new THREE.CylinderGeometry(0.09 * r, 0.09 * r, 0.22 * r, 14).translate(0, h + 0.11 * r, 0)], receiver, false);
      const mirrors: THREE.BufferGeometry[] = [];
      const posts: THREE.BufferGeometry[] = [];
      for (let ring = 0; ring < 5; ring++) {
        const rho = (0.32 + ring * 0.16) * r;
        const count = Math.floor((2 * Math.PI * rho) / 5.5);
        for (let k = 0; k < count; k++) {
          const a = ((k + (ring % 2) / 2) / count) * Math.PI * 2;
          const [x, z] = [Math.cos(a) * rho, Math.sin(a) * rho];
          mirrors.push(new THREE.BoxGeometry(3.6, 2.8, 0.08).rotateX(-0.5 - ring * 0.08).rotateY(Math.atan2(-x, -z)).translate(x, 2.6, z));
          posts.push(new THREE.BoxGeometry(0.16, 2.4, 0.16).translate(x, 1.2, z));
        }
      }
      put(mirrors, new THREE.MeshStandardNodeMaterial({ color: 0xcfe2f2, roughness: 0.08, metalness: 1 }), false);
      put(posts, steel, false);
      box(0.13 * r, h / 2, 0.13 * r, l.x - c.x, c.level + h / 2, l.z - c.z, 0);
    } else if (l.kind === 'glasshouse') {
      // A glasshouse in a garden: a long vaulted hall and a dome over its crossing, lit from within at night.
      const glass = new THREE.MeshStandardNodeMaterial({ color: 0xbfe0d8, roughness: 0.08, metalness: 0.35, side: THREE.DoubleSide });
      glass.emissiveNode = color(0xffe2a8).mul(night.mul(0.55));
      const vault = (long: number, wide: number) => new THREE.CylinderGeometry(wide, wide, long, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate(0, 4, 0);
      put([vault(1.7 * r, 0.3 * r), vault(1.1 * r, 0.24 * r).rotateY(Math.PI / 2), new THREE.SphereGeometry(0.42 * r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 4 + 0.16 * r, 0)], glass);
      const ribs: THREE.BufferGeometry[] = [new THREE.BoxGeometry(1.7 * r, 4, 0.6 * r).translate(0, 2, 0), new THREE.BoxGeometry(0.48 * r, 4, 1.1 * r).translate(0, 2, 0)];
      for (let k = -4; k <= 4; k++) ribs.push(new THREE.TorusGeometry(0.305 * r, 0.25, 4, 16, Math.PI).rotateY(Math.PI / 2).translate(k * 0.2 * r, 4, 0));
      put(ribs, floodlit(0xe9ece6, 0.15));
      box(0.85 * r, 8, 0.3 * r, l.x - c.x, c.level + 8, l.z - c.z, l.yaw);
    } else if (l.kind === 'gompa') {
      // A monastery: whitewashed tiers stepping back up, each under a dark red band, rows of small dark windows that
      // glow at night, a red and gold door, a gilded roof on the last; prayer flags strung from its top to the ground.
      const white: THREE.BufferGeometry[] = [];
      const bands: THREE.BufferGeometry[] = [];
      const panes: THREE.BufferGeometry[] = [];
      let y = 0;
      for (let t = 0; t < 6; t++) {
        const [w, d, h] = [(1.5 - t * 0.2) * r, (1 - t * 0.12) * r, (0.22 - t * 0.012) * r];
        const back = -t * 0.05 * r;
        white.push(new THREE.BoxGeometry(w, h, d).translate(0, y + h / 2, back));
        bands.push(new THREE.BoxGeometry(w + 0.3, 0.035 * r, d + 0.3).translate(0, y + h, back));
        // Windows: a row high on the front and on each side of every tier.
        const pane = (x: number, z: number, turn: number) => panes.push(new THREE.BoxGeometry(1.2, 1.9, 0.16).rotateY(turn).translate(x, y + h * 0.62, z + back));
        for (let k = 0, n = Math.floor(w / 4.6); k < n; k++) pane((k - (n - 1) / 2) * 4.6, d / 2, 0);
        for (let k = 0, n = Math.floor(d / 4.6); k < n; k++) for (const side of [-1, 1]) pane((side * w) / 2, (k - (n - 1) / 2) * 4.6, Math.PI / 2);
        y += h + 0.035 * r;
      }
      put(white, floodlit(0xf0ece2, 0.35));
      put(bands, floodlit(0x7a2a22, 0.3));
      const windows = new THREE.MeshStandardNodeMaterial({ color: 0x1c1512, roughness: 0.9 });
      windows.emissiveNode = color(WARM).mul(night.mul(0.7));
      put(panes, windows, false);
      put([new THREE.BoxGeometry(0.2 * r, 0.13 * r, 0.5).translate(0, 0.065 * r, 0.5 * r)], floodlit(0x7a2a22, 0.4)); // the door
      put(
        [
          new THREE.BoxGeometry(0.24 * r, 0.012 * r, 0.7).translate(0, 0.136 * r, 0.5 * r), // its lintel
          new THREE.ConeGeometry(0.22 * r, 0.16 * r, 4).rotateY(Math.PI / 4).translate(0, y + 0.08 * r, -0.25 * r),
          new THREE.ConeGeometry(0.02 * r, 0.14 * r, 6).translate(0, y + 0.22 * r, -0.25 * r),
        ],
        floodlit(0xd8a640, 0.6),
      );
      const flags: THREE.BufferGeometry[] = [];
      for (const [sx, sz] of corners) {
        for (let k = 1; k < 40; k++) {
          const t = k / 40;
          const sag = y * (1 - t) - 4 * Math.sin(t * Math.PI);
          flags.push(piece(new THREE.BoxGeometry(0.9, 0.7, 0.02).rotateY(Math.atan2(sx, sz)), [0x2f6fd0, 0xf2f2ee, 0xd8322a, 0x2f9a4a, 0xf0c020][k % 5], sx * t * 0.95 * r, Math.max(1.5, sag), sz * t * 0.95 * r - 0.25 * r * (1 - t)));
        }
      }
      const cloth = add(mergeGeometries(flags), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }), false);
      cloth.position.set(l.x - c.x, c.level, l.z - c.z);
      cloth.rotation.y = l.yaw;
      box(0.75 * r, y / 2, 0.5 * r, l.x - c.x, c.level + y / 2, l.z - c.z, l.yaw);
    }
  }

  // A walled city's wall (Gulabgarh, after Jaipur's): pink stone with merlons along its top, a round bastion at each
  // end of every stretch, so each street passes between two of them as through a gate; lit warm from below at night.
  {
    const { radius, arcs } = buildings.wall();
    const [TALL, THICK, STEP] = [6.5, 1.6, 3];
    const stone = new THREE.MeshStandardNodeMaterial({ color: 0xd98c7a, roughness: 0.9, side: THREE.DoubleSide });
    stone.emissiveNode = color(0xd98c7a).mul(night.mul(0.22));
    const wall = new Faces();
    const bastions: THREE.BufferGeometry[] = [];
    const W = (t: number, r: number, y: number) => [Math.cos(t) * r, c.level + y, Math.sin(t) * r];
    for (const [t0, t1] of arcs) {
      const n = Math.max(1, Math.round(((t1 - t0) * radius) / STEP));
      for (let k = 0; k < n; k++) {
        const [a, b] = [t0 + ((t1 - t0) * k) / n, t0 + ((t1 - t0) * (k + 1)) / n];
        const top = TALL + (k % 2 ? 0.9 : 0); // every other stretch a merlon
        const [r0, r1] = [radius - THICK / 2, radius + THICK / 2];
        wall.quad(W(a, r1, -1), W(b, r1, -1), W(b, r1, top), W(a, r1, top));
        wall.quad(W(b, r0, -1), W(a, r0, -1), W(a, r0, top), W(b, r0, top));
        wall.quad(W(a, r0, top), W(a, r1, top), W(b, r1, top), W(b, r0, top));
        if (k % 2) for (const t of [a, b]) wall.quad(W(t, r0, TALL), W(t, r1, TALL), W(t, r1, top), W(t, r0, top));
        if (k % 3 === 0) {
          const [x, , z] = W((a + b) / 2 + (t1 - t0) / n, radius, 0); // one box for three stretches
          box(THICK / 2, TALL / 2 + 0.5, STEP * 1.6, x, c.level + TALL / 2, z, -(a + b) / 2 - (t1 - t0) / n);
        }
      }
      for (const t of [t0, t1]) {
        const [x, , z] = W(t, radius, 0);
        bastions.push(new THREE.CylinderGeometry(2.6, 3, TALL + 2.4, 12).translate(x, c.level + (TALL + 2.4) / 2, z), new THREE.ConeGeometry(3, 2.2, 12).translate(x, c.level + TALL + 3.5, z));
        box(2.2, TALL / 2 + 1, 2.2, x, c.level + TALL / 2, z, 0);
      }
    }
    if (arcs.length) {
      add(wall.geometry(), stone);
      add(merge(bastions), stone);
    }
  }

  /** A carriage `long` m by `wide` by `tall`: `low` below its windows and `high` above, the windows lit at night. */
  const carriage = (long: number, wide: number, tall: number, low: number, high: number) => {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0.1 });
    const y = positionLocal.y.div(tall);
    const glass = step(0.5, y).mul(step(y, 0.82)).mul(step(abs(positionLocal.z), long / 2 - 0.6)).mul(step(0.14, fract(positionLocal.z.div(1.6))));
    m.colorNode = mix(mix(color(low), color(high), step(0.44, y)), color(0x151a1f), glass);
    m.emissiveNode = color(0xffe2a8).mul(glass).mul(night);
    const car = new THREE.Mesh(new THREE.BoxGeometry(wide, tall, long).translate(0, tall / 2, 0), m);
    car.castShadow = true;
    return car;
  };
  /** Put `count` copies of `lead` on a line of radius rho from angle a0 to a1, each `offsets[i]` on from the first, shuttling at `speed` m/s. */
  const shuttle = (lead: THREE.Mesh, offsets: number[], rho: number, y: number, a0: number, a1: number, speed: number) => {
    const cars = offsets.map((_, i) => (i ? lead.clone() : lead));
    group.add(...cars);
    runners.push({ cars, offsets, rho, y, a0, a1: a1 - Math.max(...offsets), a: a0, way: 1, speed });
  };

  // A railway on stilts along a wide avenue near the middle, over the road: frames astride it every 30 m carry the
  // deck, and a train runs up and down it. (Saptadweep's trains on viaducts; Udyanapuri's metro.)
  if (viaduct(c) >= 0) {
    const rho = plan(c).rho0 + viaduct(c) * BLOCK;
    const built = (a: number) => {
      const [x, , z] = P(a, rho, 0);
      return Math.hypot(x, z) < c.ring - 200 && urban(c, x + c.x, z + c.z) > 0.25;
    };
    const gap = 30 / rho;
    let [a0, a1] = [0, 0];
    while (built(a0 - gap)) a0 -= gap;
    while (built(a1 + gap)) a1 += gap;
    if (a1 - a0 > 12 * gap) {
      const [DECK, HALF] = [9, 6]; // m up, and from the avenue's middle to each leg (on the pavements)
      const frames: THREE.BufferGeometry[] = [];
      const slab = new Faces();
      for (let a = a0; a < a1 + gap / 2; a += gap) {
        const yaw = -(c.beta + a);
        for (const side of [-1, 1]) {
          const [x, , z] = P(a, rho + side * HALF, 0);
          frames.push(new THREE.BoxGeometry(0.9, DECK - 1, 0.9).rotateY(yaw).translate(x, c.level + (DECK - 1) / 2, z));
          box(0.45, (DECK - 1) / 2, 0.45, x, c.level + (DECK - 1) / 2, z, yaw);
        }
        const [x, , z] = P(a, rho, 0);
        frames.push(new THREE.BoxGeometry(2 * HALF + 0.9, 1, 1.1).rotateY(yaw).translate(x, c.level + DECK - 0.5, z));
        if (a + gap > a1 + gap / 2) continue;
        const [b, y0, y1] = [a + gap, c.level + DECK, c.level + DECK + 0.9];
        slab.quad(P(a, rho - 2.6, y1), P(b, rho - 2.6, y1), P(b, rho + 2.6, y1), P(a, rho + 2.6, y1));
        slab.quad(P(a, rho - 2.6, y0), P(a, rho + 2.6, y0), P(b, rho + 2.6, y0), P(b, rho - 2.6, y0));
        for (const side of [-1, 1]) slab.quad(P(a, rho + side * 2.6, y0), P(b, rho + side * 2.6, y0), P(b, rho + side * 2.6, y1), P(a, rho + side * 2.6, y1));
      }
      add(merge(frames), concrete);
      add(slab.geometry(), new THREE.MeshStandardNodeMaterial({ color: 0x8a857e, roughness: 0.9, side: THREE.DoubleSide }));
      const lead = c.kind === 'saptadweep' ? carriage(13, 2.9, 3.2, 0x6a2f7a, 0xe6e2da) : carriage(13, 2.9, 3.2, 0x2f8a5a, 0xf0f0ec);
      shuttle(lead, [0, 1, 2, 3, 4].map((i) => (i * 14) / rho), rho, c.level + DECK + 0.9, a0 + 0.004, a1 - 0.004, 17);
    }
  }

  // Sutanuti's trams: a line along the top of the ghats, rails, poles on the parapet with arms out to the wire, and
  // three two-car trams in cream over blue shuttling along it together.
  if (c.kind === 'sutanuti') {
    const rho = c.arc + c.half + 1.7;
    const [a0, a1] = [-c.span + 0.03, c.span - 0.03];
    const n = Math.ceil(((a1 - a0) * rho) / 30);
    const rails = new Faces();
    const wires = new Faces();
    let last: THREE.Vector3 | null = null;
    for (let k = 0; k <= n; k++) {
      const [a, b] = [a0 + ((a1 - a0) * k) / n, a0 + ((a1 - a0) * Math.min(n, k + 1)) / n];
      const y = c.level + 0.05;
      if (k < n) for (const off of [-0.72, 0.72]) rails.quad(P(a, rho + off - 0.06, y), P(b, rho + off - 0.06, y), P(b, rho + off + 0.06, y), P(a, rho + off + 0.06, y));
      const foot = new THREE.Vector3(...P(a, rho - 1.4, c.level));
      const tip = new THREE.Vector3(...P(a, rho, c.level + 5.4));
      wires.beam(foot, foot.clone().setY(c.level + 5.8), 0.14);
      wires.beam(foot.clone().setY(c.level + 5.4), tip, 0.07);
      if (last) wires.beam(last, tip, 0.045);
      last = tip;
    }
    add(rails.geometry(), steel, false);
    add(wires.geometry(), steel, false);
    const lead = carriage(9.5, 2.3, 2.9, 0x1f3a6b, 0xf0e9d8);
    lead.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.5, 0.08).translate(0, 4.15, 0), steel)); // its pole up to the wire
    const apart = (a1 - a0) * 0.3;
    shuttle(lead, [0, 1, 2].flatMap((j) => [j * apart, j * apart + 10 / rho]), rho, c.level + 0.1, a0, a1, 9);
  }

  // Udyanapuri's traffic has moved into the sky: lanes of drones crossing over the city, white ahead and red behind.
  if (c.kind === 'udyanapuri') {
    const COUNT = 900;
    const random = mulberry32(71);
    const data = new Float32Array(COUNT * 4);
    for (let i = 0; i < COUNT; i++) data.set([Math.floor(random() * 6), random(), random() - 0.5, random()], i * 4); // lane, along, across, which way
    const drone = attribute('iLamp', 'vec4');
    const angle = drone.x.mul(Math.PI / 6);
    const way = step(0.5, drone.w).mul(2).sub(1);
    const reach = c.ring * 2.2;
    const along = mod(drone.y.mul(reach).add(time.mul(way).mul(22)), reach).sub(reach / 2);
    const side = drone.z.mul(26).add(way.mul(16)); // each way keeps to its side of the lane
    const centre = vec3(cos(angle).mul(along).sub(sin(angle).mul(side)), drone.x.mul(22).add(c.level + 150).add(way.mul(5)), sin(angle).mul(along).add(cos(angle).mul(side)));
    const corner = attribute('position', 'vec3').xy;
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    material.positionNode = centre.add(right.mul(corner.x.mul(3.6))).add(up.mul(corner.y.mul(3.6)));
    // Seen from ahead a drone shows white, from behind red: by which way it flies relative to the eye.
    const toward = vec2(eye.x.sub(centre.x), eye.z.sub(centre.z)).dot(vec2(cos(angle), sin(angle)).mul(way)).sign();
    material.colorNode = mix(color(0xff3020), color(0xf2f6ff), toward.mul(0.5).add(0.5)).mul(smoothstep(0.5, 0.1, length(corner))).mul(night.mul(3.4).add(0.6));
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.setIndex(quad.index);
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('iLamp', new THREE.InstancedBufferAttribute(data, 4));
    g.instanceCount = COUNT;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, c.level + 200, 0), reach);
    add(g, material, false);
  }

  const at = new THREE.Vector3();
  const placed = { x: NaN, z: NaN }; // the origin the body was last moved for: moving it touches every collider
  if (forms[0]) glint.value.set(forms[0].group.position.x, 0, forms[0].group.position.z);
  return {
    group,
    /** Take it out of the world: its colliders, and its own geometry and materials (not the models or the materials every city shares). */
    dispose() {
      physics.removeRigidBody(body);
      const shared = new Set<unknown>([models?.spire.geometry, models?.palace.geometry, models?.palace.far, models?.spire.material, models?.palace.material, material, spireStone, scaffold, steel, concrete, lights, sodium, banner, beacons, screen, lightForm]);
      group.traverse((o) => {
        const { geometry, material: m } = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
        if (geometry && !shared.has(geometry)) geometry.dispose();
        if (m && !shared.has(m)) m.dispose();
      });
      group.removeFromParent();
    },
    /** Follow the floating origin, face the lamps to `camera`, turn the light-forms by `dt`. */
    update(camera: THREE.Camera, dt: number) {
      group.position.set(c.x - origin.x, 0, c.z - origin.z);
      if (placed.x !== origin.x || placed.z !== origin.z) {
        [placed.x, placed.z] = [origin.x, origin.z];
        body.setTranslation({ x: group.position.x, y: 0, z: group.position.z }, false);
      }
      group.visible = Math.hypot(camera.position.x - group.position.x, camera.position.z - group.position.z) < c.ring + 6500;
      if (!group.visible) return;
      camera.updateMatrixWorld();
      right.value.setFromMatrixColumn(camera.matrixWorld, 0);
      up.value.setFromMatrixColumn(camera.matrixWorld, 1);
      eye.value.copy(camera.getWorldPosition(at)).sub(group.position);
      for (const r of runs) r.far.visible = !(r.near.visible = r.middle.distanceTo(eye.value) < 450);
      for (const r of runners) {
        r.a += (r.way * r.speed * dt) / r.rho;
        if (r.a >= r.a1) [r.a, r.way] = [r.a1, -1];
        else if (r.a <= r.a0) [r.a, r.way] = [r.a0, 1];
        r.cars.forEach((car, i) => {
          const a = c.beta + r.a + r.offsets[i];
          car.position.set(ox + Math.cos(a) * r.rho, r.y, oz + Math.sin(a) * r.rho);
          car.rotation.y = -a;
        });
      }
      for (const f of forms) {
        f.group.rotation.y = f.turn ? f.group.rotation.y + dt * f.turn : Math.atan2(eye.value.x - f.group.position.x, eye.value.z - f.group.position.z);
        for (const l of f.layers) l.mesh.rotation.z += dt * l.spin;
      }
    },
    /** Draw everything wherever it is (true), for compiling the shaders behind the landing page; or cull again (false). */
    warm(on: boolean) {
      group.visible = true;
      group.traverse((o) => (o.frustumCulled = !on));
    },
  };
}
