// Streams tiles around the car: workers build them nearest first, here they become meshes, props, plants and colliders.
import * as THREE from 'three/webgpu';
import { Fn, If, attribute, cameraPosition, cameraViewMatrix, color, cos, float, fract, fwidth, luminance, max, mix, normalWorldGeometry, positionWorld, property, select, smoothstep, step, time, uniform, uv, vec2, vec3, vec4, vertexColor } from 'three/tsl';
import { RAPIER, addFixed, addTerrain } from './physics.ts';
import { blockMesh, disposeBlocks, disposeProps, propMeshes } from './city.ts';
import { disposeHouses, houseMesh } from './houses.ts';
import { night, skyLight } from './daylight.ts';
import { MIRRORED, reflecting, ripples, water } from './mirror.ts';
import { noise2, noiseSharp } from './noise.ts';
import type { Ground } from './grass.ts';
import { ASPHALT, GRASS, LITTER, MOSS, MUD, PEBBLES, type Plane, ROCK as ROCK_MAP, SAND, SCREE, SNOW, STRATA, STRAW, ownColour, readGround, warmth } from './groundmaps.ts';
import { createFlora, plantCollider } from './plants.ts';
import { makeProp, makeSign } from './props.ts';
import { ARID, COLD, GRAVEL, ICE, RED_ROCK, ROCK, SOIL, STRAND, TOWN, type TileMesh, VERGE, WOOD, terrainIndex } from './terrain.ts';
import { LODS, type Tile } from './tile.ts';
import { grassTint, snowCover, wet, winter } from './weather.ts';
import { FOOT, posts } from './world/blocks.ts';
import { CHUNK, RES, type RoadMesh, STEP } from './world/chunk.ts';
import { CORN_HALF, type Cornfield } from './world/corn.ts';
import type { Fair } from './world/villages.ts';
import { smoothstep as ease } from './world/fields.ts';
import { FALLS } from './world/rivers.ts';
import { ROAD_HALF, TRACK_HALF } from './world/roads.ts';

/** World position and heading of a petrol station. */
export interface Station {
  x: number;
  z: number;
  yaw: number;
}

interface Loaded {
  cx: number;
  cz: number;
  lod: number;
  group: THREE.Group; // placed at the tile centre
  body: RAPIER.RigidBody | null; // fixed, at the tile centre, holding its colliders: a rebase moves one body, not thousands of colliders
  owned: THREE.BufferGeometry[]; // geometries only this tile uses
  falls: { x: number; z: number }[]; // its waterfalls, in world metres
  homes: THREE.Mesh | null; // the tile's village houses
  town: THREE.Mesh | null; // the tile's city buildings
  kit: THREE.Mesh[]; // their props: rooftop tanks and towers, aerials, signs, crowns, mandirs
  stations: Station[];
  casters: THREE.Object3D[]; // what casts shadows when the tile is near
  surface: TileMesh | null; // the full-detail ground, for the grass; null once let go
  pads: { x: number; z: number; r: number }[]; // cafés', stations' and bookstores' pads (world x, z, radius)
  corn: Cornfield[]; // the cornfields reaching into it
  fairs: Fair[];
}

type Float = THREE.Node<'float'>;
type Vec3 = THREE.Node<'vec3'>;
const rgb = (c: number[]) => vec3(c[0], c[1], c[2]);

/** The floating origin's world x, z, for shaders that anchor noise to the world. */
export const originXZ = uniform(new THREE.Vector2());
/** The city: its middle (world x, z), the radius of its ring (negative: no city) and its level. */
export const townAt = uniform(new THREE.Vector4(0, 0, -1, 0));
/** That city's paving. */
export const paving = uniform(new THREE.Color(0x6e675f));
/** The cornfield nearest the camera: its middle (world x, z) and the sin and cos of its rows' heading; far off: none. */
export const cornAt = uniform(new THREE.Vector4(1e9, 1e9, 0, 1));

/** What one read of a ground texture gives where it is mapped along world axis `plane` (0 from above, 1 from the east, 2
 * from the north): its shade over its mean, its roughness, and which way its relief tips the world normal. */
function surface(layer: THREE.Node<'int'>, plane: Float, dx: Vec3, dy: Vec3) {
  const flat = (v: Vec3) => select(plane.lessThan(0.5), v.xz, select(plane.lessThan(1.5), v.zy, v.xy));
  const at: Plane = { uv: flat(positionWorld).toVar(), dx: flat(dx).toVar(), dy: flat(dy).toVar() };
  // From some way off the same picture is read larger, so it neither repeats visibly nor averages out to a flat colour.
  // Rock has both near by: its faces want ledges and hollows as well as grain.
  const far = smoothstep(30, 90, positionWorld.sub(cameraPosition).length()).toVar();
  const rocky = layer.equal(ROCK_MAP).or(layer.equal(STRATA)).toVar();
  const v = vec4(1, 0, 0, 0.8).toVar();
  If(far.lessThan(0.99), () => {
    v.assign(readGround(layer, at));
  });
  If(far.greaterThan(0.01).or(rocky), () => {
    const large = readGround(layer, at, select(rocky, float(8), float(4))).toVar();
    const both = vec4(v.x.mul(mix(float(1), large.x, 0.8)), v.yz.add(large.yz), v.w);
    v.assign(mix(select(rocky, both, v), large, far));
  });
  const tip = select(plane.lessThan(0.5), vec3(v.y, 0, v.z), select(plane.lessThan(1.5), vec3(0, v.z, v.y), vec3(v.y, v.z, 0)));
  return { shade: v.x, rough: v.w, tip };
}

// The ground: at each pixel, the layers of it (the textures in groundmaps.ts) that lie there, from the top down: snow, a
// city's river sand and paving, rock, a road's gravel, a cornfield's soil, sand, scree, a wood's litter and moss, grass
// green and dry. Only the two that weigh most are read, blended by which of them stands prouder, so gravel shows between
// tufts instead of fading into them; most pixels read one. The tile's vertex colours set the land's hue, noise anchored
// to the world (hence the origin) its drier and greener patches.
const ground = new THREE.MeshStandardNodeMaterial();
{
  const tilt = property('vec3', 'groundTilt'); // the world normal with the textures' relief, and the roughness, worked out with the colour
  const dull = property('float', 'groundDull');
  ground.colorNode = Fn(() => {
    const p = positionWorld.xz.add(originXZ).toVar();
    const y = positionWorld.y;
    const dx = positionWorld.dFdx().toVar();
    const dy = positionWorld.dFdy().toVar();
    const lie = attribute('lie', 'vec4').toVar(); // cold, arid, town, soil (terrain.ts)
    const grown = attribute('grown', 'vec4').toVar(); // wood, verge, strand, ice
    const land = vertexColor().rgb.toVar();
    const up = normalWorldGeometry.toVar();
    // Golden dry grass over most of it, broken into clumps of green and dry about 15 m across, and lighter and darker.
    const mid = noise2(p.mul(0.07)).toVar();
    const broad = noise2(p.mul(0.022)).toVar();
    const lush = smoothstep(1.7, 2.3, land.g.div(land.r.max(1e-3))).toVar(); // a rainforest's floor: green to the tops of its slopes
    const patches = smoothstep(-0.3, 0.45, broad.add(mid.mul(0.3))).mul(lush.oneMinus()).toVar();
    const mottle = noise2(p.mul(0.11)).mul(0.14).add(1).toVar();
    // Steep ground is rock: by the smooth normal, and by the triangle's own (from screen-space derivatives), so a cliff a
    // single tall triangle wide in a far tile is rock too, not a blend of the grass above it and the sand below. Cliff
    // faces are lit by their own facets rather than normals smoothed into the level ground around them.
    const facet = dx.cross(dy).normalize().toVar();
    const sheer = smoothstep(0.75, 0.55, facet.y.abs()).toVar();
    const steep = max(smoothstep(0.86, 0.68, up.y.add(mid.mul(0.05)).add(lush.mul(0.2))), sheer).toVar();
    const base = mix(up, facet.mul(facet.dot(up).sign()), sheer).normalize().toVar();
    const grass = land.mul(mix(vec3(1), vec3(1.4, 1.16, 0.68), patches)).mul(mottle).mul(grassTint).toVar();
    // A cornfield: bare soil between the rows near the camera, where the corn itself stands (corn.ts), and the green-gold
    // of its tops farther off, where the plants are not drawn.
    const rel = p.sub(cornAt.xy);
    const rows = max(rel.x.mul(cornAt.z).add(rel.y.mul(cornAt.w)).abs(), rel.x.mul(cornAt.w).sub(rel.y.mul(cornAt.z)).abs());
    const field = smoothstep(CORN_HALF + 1, CORN_HALF - 2, rows).toVar();

    // The heaviest two: how much each shows, and its colour with its layer and plane packed in w. `third` is taken off
    // both, so nothing jumps where the second and the third change places.
    const [first, second, third, left] = [float(0).toVar(), float(0).toVar(), float(0).toVar(), float(1).toVar()];
    const [a, b] = [vec4(0).toVar(), vec4(0).toVar()];
    const put = (share: Float, colour: Vec3, layer: number | Float, plane = 0) => {
      const w = left.mul(share).toVar();
      const it = vec4(colour, (typeof layer === 'number' ? float(layer) : layer).add(plane * 16)).toVar();
      const [top, next] = [w.greaterThan(first).toVar(), w.greaterThan(second).toVar()];
      third.assign(select(next, second, max(third, w)));
      b.assign(select(top, a, select(next, it, b)));
      second.assign(select(top, first, select(next, w, second)));
      a.assign(select(top, it, a));
      first.assign(max(first, w));
    };
    /** Lays `share` of the ground with what `lay` puts down, on top of all that comes after; costs a pixel without it nothing. */
    const over = (share: Float, lay: () => void) => If(share.greaterThan(0.004), () => {
      lay();
      left.mulAssign(share.oneMinus());
    });

    // Snow lies on level enough ground: after snowfall and all winter where it is cold, always on the highest peaks.
    const lying = max(max(snowCover, winter).mul(lie.x), smoothstep(405, 455, y.add(mid.mul(24)))).mul(smoothstep(0.55, 0.9, up.y)).toVar();
    over(lying, () => put(lying, vec3(0.92, 0.94, 0.97), SNOW));
    // A glacier: its own colours (terrain.ts), bluer where it is split and steep, old snow on its level parts.
    over(grown.w, () => {
      const cut = smoothstep(0.93, 0.62, up.y).toVar();
      const firn = grown.w.mul(cut.oneMinus()).toVar();
      put(firn, land.mul(mid.mul(0.06).add(1)), SNOW);
      put(grown.w.sub(firn), land.mul(vec3(0.42, 0.74, 0.92)), ROCK_MAP);
    });
    // In a city it is paved where the city is built up, patchy where it thins out, and sand down by its river.
    const ring = smoothstep(townAt.z.add(25), townAt.z.sub(5), p.sub(townAt.xy).length()).mul(step(0, townAt.z));
    const sands = ring.mul(smoothstep(townAt.w.sub(0.3), townAt.w.sub(1.2), y)).toVar();
    over(sands, () => put(sands, color(0xb39d78).rgb, SAND));
    const paved = smoothstep(0.12, 0.4, lie.z.add(mid.mul(0.12))).toVar();
    over(paved, () => put(paved, paving.rgb, ASPHALT));
    over(steep, () => {
      const stone = mix(rgb(ROCK), rgb(RED_ROCK), smoothstep(0.4, 0.6, lie.y)).mul(mottle).mul(mid.mul(0.16).add(1)).toVar();
      const banded = mix(float(ROCK_MAP), float(STRATA), step(0.5, lie.y)).toVar(); // a desert's cliffs are banded
      // Mapped from all three sides, weighted by which way the ground faces, so a cliff is not smeared.
      const facing = base.abs().pow(vec3(8)).toVar();
      const side = facing.div(facing.x.add(facing.y).add(facing.z)).mul(steep).toVar();
      put(side.x, stone, banded, 1);
      put(side.y, stone, ROCK_MAP);
      put(side.z, stone, banded, 2);
    });
    over(grown.y, () => put(grown.y, rgb(GRAVEL), SCREE));
    // By a river or a lake, pebbles, giving way to grass in tongues; dark and wet at the water, mud on its bed.
    const strand = smoothstep(0.06, 0.26, grown.z.add(mid.mul(0.1))).mul(step(0.01, grown.z)).toVar();
    over(strand, () => {
      const bed = smoothstep(0.6, 0.85, grown.z).toVar();
      const soaked = smoothstep(0.4, 0.47, grown.z).mul(-0.45).add(1).toVar();
      put(strand.mul(bed.oneMinus()), color(0x8b8374).mul(mottle).mul(soaked), PEBBLES);
      put(strand.mul(bed), color(0x3c3a2a).rgb, MUD);
    });
    over(field, () => {
      const tops = smoothstep(22, 60, positionWorld.sub(cameraPosition).length()).toVar();
      put(field.mul(tops.oneMinus()), color(0x55452f).rgb, MUD);
      put(field.mul(tops), color(0x8d9a42).mul(mottle).mul(grassTint).rgb, GRASS);
    });
    over(lie.w, () => put(lie.w, land, SAND));
    const loose = smoothstep(0.93, 0.87, up.y.add(mid.mul(0.05))).mul(lush.oneMinus()).mul(0.8).toVar(); // stones come down off the crags
    over(loose, () => put(loose, mix(rgb(ROCK), rgb(RED_ROCK), lie.y).mul(mottle).mul(0.8), SCREE));
    over(grown.x, () => {
      const litter = smoothstep(-0.25, 0.2, mid.sub(lush.mul(0.4))).toVar();
      put(grown.x.mul(litter), ownColour(LITTER).mul(0.55).mul(mottle), LITTER);
      put(grown.x.mul(litter.oneMinus()), grass.mul(0.7), MOSS);
    });
    const dry = smoothstep(0.3, 0.7, patches).toVar();
    put(dry.oneMinus(), grass, GRASS);
    put(dry, grass, STRAW);

    /** Reads slot `s`: its colour, roughness and relief. */
    const read = (s: THREE.Node<'vec4'>) => {
      const plane = s.w.add(0.5).div(16).floor().toVar();
      const layer = s.w.sub(plane.mul(16)).add(0.5).toInt().toVar();
      const r = surface(layer, plane, dx, dy);
      const shade = mix(float(1), r.shade, select(layer.equal(SNOW), 0.45, 1.25)).max(0.08).toVar(); // a little more contrast than the pictures have; snow's few marks would show how it repeats
      return { colour: s.rgb.mul(shade).mul(warmth(layer, shade)), shade, rough: r.rough, tip: r.tip };
    };
    const top = read(a);
    const [colour, shade, rough, tip] = [top.colour.toVar(), top.shade.toVar(), top.rough.toVar(), top.tip.toVar()];
    const t = second.sub(third).div(first.add(second).sub(third.mul(2)).max(1e-4)).toVar(); // 0 to a half
    If(t.greaterThan(0.1), () => { // below this the second never shows, however proud it stands
      const under = read(b);
      const prouder = under.shade.sub(shade).clamp(-1, 1);
      const k = t.add(t.mul(t.oneMinus()).mul(2).mul(prouder)).sub(0.5).mul(2.5).add(0.5).clamp(0, 1).toVar();
      colour.assign(mix(colour, under.colour, k));
      rough.assign(mix(rough, under.rough, k));
      tip.assign(mix(tip, under.tip, k));
    });
    const shore = smoothstep(0.9, 0.25, y).toVar(); // wet at the waterline; rain darkens and slicks it all
    dull.assign(rough.mul(wet.mul(-0.35).add(1)).mul(shore.mul(-0.6).add(1)));
    tilt.assign(base.add(tip).normalize());
    return colour.mul(shore.mul(-0.38).add(1)).mul(wet.mul(-0.22).add(1));
  })();
  ground.roughnessNode = dull;
  ground.normalNode = cameraViewMatrix.mul(vec4(tilt, 0)).xyz.normalize();
}

// Asphalt with a dashed centre line and solid edge lines, painted from uv (x: dash periods, y: metres across). A mark of
// 2 and up is a race track's (chunk.ts): no centre line, a white line just in from each edge.
const roadDull = property('float', 'roadDull'); // its roughness, worked out with its colour
const road = new THREE.MeshStandardNodeMaterial();
road.polygonOffset = true;
road.polygonOffsetFactor = -2;
road.polygonOffsetUnits = -2;
{
  const tilt = property('vec3', 'roadTilt');
  const dull = roadDull;
  road.colorNode = Fn(() => {
    const p = positionWorld.xz.add(originXZ).toVar();
    const plane: Plane = { uv: positionWorld.xz, dx: positionWorld.dFdx().xz.toVar(), dy: positionWorld.dFdy().xz.toVar() };
    const across = uv().y.abs().toVar();
    const aa = fwidth(across).toVar();
    const edges = float(1).sub(smoothstep(aa.negate().add(0.075), aa.add(0.075), across.sub(ROAD_HALF - 0.3).abs()));
    const dashAa = fwidth(uv().x).toVar();
    const dash = float(1).sub(smoothstep(dashAa.negate().add(0.15), dashAa.add(0.15), fract(uv().x).sub(0.5).abs()));
    const centre = float(1).sub(smoothstep(aa.negate().add(0.06), aa.add(0.06), across)).mul(dash);
    // Asphalt about 7% reflective like the real thing (darker reads as a black hole in low sun): its stones and cracks,
    // laid in lighter and darker lengths, polished and darkened by the wheels in each lane.
    const wear = noise2(p.mul(0.45)).toVar();
    const lengths = noise2(p.mul(0.05)).toVar();
    const v = readGround(ASPHALT, plane).toVar();
    const sound = smoothstep(0.25, -0.35, lengths.add(wear.mul(0.3))).toVar(); // the picture's cracks show only along some lengths
    v.x.assign(max(v.x, sound.mul(0.72)));
    const track = smoothstep(0.5, 0.1, across.sub(1.2).abs()).max(smoothstep(0.5, 0.1, across.sub(2.8).abs())).toVar();
    const tar = color(0x565350).mul(v.x).mul(wear.mul(0.05).add(lengths.mul(0.12)).add(1)).mul(track.mul(-0.12).add(1));
    // Paint, worn off the hollows between the stones first.
    const mark = attribute('mark', 'float').toVar();
    const racing = step(1.5, mark).toVar();
    const kerbside = float(1).sub(smoothstep(aa.negate().add(0.125), aa.add(0.125), across.sub(TRACK_HALF - 0.4).abs()));
    const paint = mix(max(edges, centre), kerbside, racing).mul(mark.sub(racing.mul(2))).mul(smoothstep(0.35, 0.75, v.x.add(wear.mul(0.35)))).mul(0.9).toVar();
    const colour = mix(tar, color(0xe9e6dc), paint).toVar();
    const rough = v.w.add(0.1).sub(track.mul(0.1)).sub(paint.mul(0.2)).toVar();
    const tip = vec3(v.y, 0, v.z).mul(paint.mul(-0.6).add(1)).toVar();
    // Its edge crumbles into the verge: the same gravel as the ground beside it, read at the same place.
    const half = attribute('halfWidth', 'float');
    const rim = half.sub(across).add(noise2(p.mul(0.9)).mul(0.3)).add(wear.mul(0.2));
    const crumbled = smoothstep(0.5, 0.02, rim).mul(step(0.5, half)).mul(mark.min(1)).toVar();
    If(crumbled.greaterThan(0.02), () => {
      const g = readGround(SCREE, plane).toVar();
      const shade = mix(float(1), g.x, 1.25).max(0.08).toVar();
      const k = crumbled.add(crumbled.mul(crumbled.oneMinus()).mul(2).mul(shade.sub(v.x).clamp(-1, 1))).sub(0.5).mul(2.5).add(0.5).clamp(0, 1).toVar();
      colour.assign(mix(colour, rgb(GRAVEL).mul(shade).mul(warmth(SCREE, shade)), k));
      rough.assign(mix(rough, g.w, k));
      tip.assign(mix(tip, vec3(g.y, 0, g.z), k));
    });
    // In the rain it darkens and shines, and water stands in its dips and wheel tracks; snow turns to slush at its edges.
    const standing = smoothstep(0.1, 0.4, wear.add(lengths).add(track.mul(0.25)).sub(v.x.mul(0.12))).mul(wet).toVar();
    const slush = snowCover.mul(smoothstep(2.5, 4, across)).mul(0.6).toVar();
    dull.assign(mix(mix(rough, float(0.3), wet.mul(0.8)), float(0.04), standing));
    tilt.assign(normalWorldGeometry.add(tip.mul(standing.oneMinus())).normalize());
    return mix(colour.mul(wet.mul(-0.35).add(1)).mul(standing.mul(-0.25).add(1)), color(0xd8dde3), slush);
  })();
  road.roughnessNode = dull;
  road.normalNode = cameraViewMatrix.mul(vec4(tilt, 0)).xyz.normalize();
}

// Dry-stone walls: blocks in a running bond from uv (metres along, up), each its own shade, with darker joints.
const stone = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.92 });
{
  const row = uv().y.div(0.45);
  const course = uv().x.div(1.05).add(row.floor().mul(0.5));
  const inside = vec2(fract(course), fract(row));
  const edge = inside.x.min(inside.y).min(inside.x.oneMinus()).min(inside.y.oneMinus());
  const block = vec2(course.floor(), row.floor()).mul(3.7);
  const tone = noiseSharp(block).mul(0.2).add(0.9).mul(noise2(uv().mul(6)).mul(0.08).add(1));
  // Each block's face from its own part of the rock texture.
  const grit = readGround(ROCK_MAP, { uv: uv().add(block), dx: uv().dFdx(), dy: uv().dFdy() }, 0.25);
  const far = smoothstep(0.08, 0.5, fwidth(row)); // the joints fade before they are too fine to draw
  stone.colorNode = mix(color(0x4a4339), color(0xc9bba0).mul(tone), mix(smoothstep(0.02, 0.1, edge.add(grit.x.sub(1).mul(0.03))), float(0.82), far)).mul(mix(float(1), grit.x, 1.1).max(0.1));
}
// Galvanised steel guardrails: the W-beam's two grooves shaded from uv.y (metres up its face; posts are all 0).
const steel = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, metalness: 0.45, roughness: 0.45 });
steel.colorNode = color(0xa9afb5).mul(cos(uv().y.mul((Math.PI * 2) / 0.175)).mul(0.14).add(0.88));
// Rivers and lakes: ripples carried along by the current, white water where it runs fast or falls, clear over the
// pebbles by the shore and dark where it is deep, with the sky and the banks mirrored in it.
const stream = new THREE.MeshStandardNodeMaterial({ metalness: 0, transparent: true });
const streamDull = property('float', 'streamDull');
const streamClear = property('float', 'streamClear'); // its opacity
{
  const flow = attribute('flow', 'vec4'); // the way it runs (x, z), m/s, m from the shore (below 0 in the water)
  const run = attribute('run', 'vec2'); // m along it, m across it
  const tilt = property('vec2', 'streamTilt');
  stream.colorNode = Fn(() => {
    const p = positionWorld.xz.add(originXZ).toVar();
    const speed = flow.z.toVar();
    const along = flow.xy.toVar();
    // The current's own streaks: noise drawn out along it and sliding down it, in two layers that take turns, so it never
    // stretches out of shape.
    const [down, across] = [run.x.toVar(), run.y.toVar()];
    const turns = [0, 0.5].map((k) => {
      const t = fract(time.mul(0.3).add(k)).toVar();
      const gone = t.sub(0.5).mul(speed).mul(3.3).toVar(); // m carried so far in its turn
      const weight = float(1).sub(t.mul(2).sub(1).abs()).toVar();
      return {
        streak: noise2(vec2(across.mul(0.55), down.sub(gone).mul(0.13).add(k * 17))).mul(weight),
        ripple: ripples(p.sub(along.mul(gone)).add(k * 53)).mul(weight),
      };
    });
    const grain = turns[0].streak.add(turns[1].streak).toVar();
    const deep = smoothstep(0.5, -5, flow.w).toVar();
    const edge = smoothstep(-1.6, 0.4, flow.w.add(noise2(p.mul(0.7)).mul(0.7))).toVar();
    const froth = noise2(p.mul(1.1).sub(along.mul(time.mul(0.5)))).mul(0.5).add(noise2(p.mul(2.9)).mul(0.3)).toVar();
    const pattern = grain.mul(0.75).add(froth.mul(0.55)).toVar();
    // Patches of white water, more the faster it runs; lines of foam along the shore.
    const least = mix(float(0.75), float(-0.12), smoothstep(1.3, 5, speed)).sub(edge.mul(0.12));
    const white = smoothstep(least, least.add(0.3), pattern).mul(smoothstep(0.9, 0, flow.w)).mul(0.9).toVar();
    white.assign(max(white, edge.mul(smoothstep(0.35, 0.8, pattern.add(speed.mul(0.12)))).mul(0.45)));
    streamClear.assign(max(smoothstep(1, -2.6, flow.w).mul(0.94), white));
    // A waterfall: strands of white, tearing as they drop, thin and ragged at its sides.
    const falling = smoothstep(9, 16, speed).toVar();
    If(falling.greaterThan(0.01), () => {
      const drop = positionWorld.y.add(time.mul(8)).toVar();
      const strands = noise2(vec2(across.mul(0.9), drop.mul(0.05))).mul(0.6).add(noise2(vec2(across.mul(2.7).add(9), drop.mul(0.16))).mul(0.4)).toVar();
      const torn = noise2(vec2(across.mul(1.6), drop.mul(0.3))).toVar();
      white.assign(mix(white, smoothstep(-0.75, 0.35, strands.add(torn.mul(0.35))).mul(0.85).add(0.1), falling));
      streamClear.assign(mix(streamClear, smoothstep(0.6, -1.4, flow.w.add(strands.mul(2.2))).mul(smoothstep(-0.95, -0.35, strands.add(torn.mul(0.3))).mul(0.45).add(0.55)), falling));
    });
    streamDull.assign(mix(float(0.07), float(0.75), white));
    tilt.assign(turns[0].ripple.add(turns[1].ripple).mul(speed.mul(0.03).add(0.05).min(0.16)));
    return mix(mix(color(0x4f5b3e), color(0x123733), deep), color(0xe4ecec), white);
  })();
  stream.opacityNode = streamClear;
  stream.roughnessNode = streamDull;
  stream.normalNode = cameraViewMatrix.mul(vec4(vec3(tilt.x.negate(), 1, tilt.y.negate()).normalize(), 0)).xyz;
}

// The spray that hangs at the foot of a waterfall.
const spray = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
{
  const at = uv().sub(0.5);
  const billow = noise2(uv().mul(2.3).add(vec2(time.mul(0.07), time.mul(-0.23)))).add(noise2(uv().mul(5.1).add(vec2(time.mul(-0.11), time.mul(-0.4)))).mul(0.5));
  spray.colorNode = mix(vec3(1.1, 1.17, 1.2), vec3(0.016, 0.02, 0.03), night);
  spray.opacityNode = smoothstep(0.5, 0.08, at.length()).mul(billow.mul(0.5).add(0.6)).clamp(0, 1).mul(0.72);
}

/** Small meshes in the wall, guardrail and water materials, for compiling their shaders before any stream in. */
export const barrierSamples = () => [stone, steel, stream].map((m) => {
  const g = new THREE.BoxGeometry(1, 1, 1);
  if (m === stream) for (const [name, size] of [['flow', 4], ['run', 2]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * size), size));
  return new THREE.Mesh(g, m);
});

export const spraySample = () => new THREE.Sprite(spray); // the same for a waterfall's

function roadGeometry(m: RoadMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  g.setAttribute('mark', new THREE.BufferAttribute(m.mark, 1));
  g.setAttribute('halfWidth', new THREE.BufferAttribute(m.half, 1));
  g.computeVertexNormals();
  return g;
}

/** `far`: how many chunks out from the car tiles reach (at most the coarsest LOD's reach). */
export function createStreaming(scene: THREE.Scene, physics: RAPIER.World, origin: { x: number; z: number }, seed: number, far: number) {
  const pool = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
  const workers = Array.from({ length: pool }, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
  const idle = [...workers];
  const done: Tile[] = [];
  for (const w of workers) {
    w.onmessage = (e: MessageEvent<Tile>) => {
      done.push(e.data);
      idle.push(w);
    };
  }
  // Wet, a road mirrors what stands over it: sharply where water stands, smeared by the stones where it is only wet.
  road.envNode = reflecting(skyLight, smoothstep(0.5, 0.3, roadDull).mul(wet), roadDull.sub(0.04).mul(14).min(4));
  // The grade pushes a dim blue to a gaudy one, so the sky in the water is greyed a little by day.
  const mirrored = reflecting(skyLight, streamDull.oneMinus().mul(0.95), 0.4) as THREE.Node<'vec3'>;
  stream.envNode = mix(mirrored, vec3(luminance(mirrored)).mul(vec3(0.86, 1, 1.12)), night.oneMinus().mul(0.5));
  const loaded = new Map<string, Loaded>();
  const asked = new Map<string, number>(); // tiles being built, by the detail asked for
  const indices = new Map<number, THREE.BufferAttribute>(); // one shared index per resolution
  const last = Math.min(far, LODS[LODS.length - 1].reach);
  let ccx = 0;
  let ccz = 0;
  const key = (cx: number, cz: number) => `${cx},${cz}`;
  const ring = (cx: number, cz: number) => Math.max(Math.abs(cx - ccx), Math.abs(cz - ccz));
  const lodAt = (cx: number, cz: number) => (ring(cx, cz) > last ? -1 : LODS.findIndex((l) => ring(cx, cz) <= l.reach));
  const flora = createFlora(scene, origin); // every tile's plants, in a few draws

  function place(t: Tile): Loaded {
    const x = t.cx * CHUNK + CHUNK / 2 - origin.x;
    const z = t.cz * CHUNK + CHUNK / 2 - origin.z;
    const res = LODS[t.lod].res;
    let index = indices.get(res);
    if (!index) indices.set(res, (index = new THREE.BufferAttribute(terrainIndex(res, t.lod > 0), 1))); // one LOD per res
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(index);
    geometry.setAttribute('position', new THREE.BufferAttribute(t.mesh.position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(t.mesh.normal, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(t.mesh.color, 3));
    geometry.setAttribute('lie', new THREE.BufferAttribute(t.mesh.lie, 4, true));
    geometry.setAttribute('grown', new THREE.BufferAttribute(t.mesh.grown, 4, true));
    // Terrain receives shadows but casts none: with a low sun, hill shadows would end at the shadow map's edge.
    // Slopes facing away from the sun already darken through lighting.
    const terrain = new THREE.Mesh(geometry, ground);
    terrain.receiveShadow = true;
    const group = new THREE.Group().add(terrain);
    let ribboned: THREE.Mesh | null = null;
    let ribbonedWater: THREE.Mesh | null = null;
    group.position.set(x, 0, z);
    const owned = [geometry];
    const falls: { x: number; z: number }[] = [];
    const body = t.collider ? physics.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, 0, z)) : null;
    if (t.collider && body) addTerrain(physics, t.collider, 0, 0, body);
    if (t.ribbon && t.ribbon.index.length > 0) {
      const ribbon = new THREE.Mesh(roadGeometry(t.ribbon), road);
      ribbon.receiveShadow = true;
      group.add((ribboned = ribbon));
      owned.push(ribbon.geometry);
    }

    for (const [b, material] of [[t.wall, stone], [t.rail, steel]] as const) {
      if (!b || b.position.length === 0) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(b.position, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(b.normal, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(b.uv, 2));
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      owned.push(g);
      const w = b.boxes;
      for (let i = 0; i < w.length; i += 6) {
        const desc = RAPIER.ColliderDesc.cuboid(0.3, w[i + 5], w[i + 4]) // half a stone wall's 0.6 m thickness
          .setTranslation(w[i], w[i + 1], w[i + 2])
          .setRotation({ x: 0, y: Math.sin(w[i + 3] / 2), z: 0, w: Math.cos(w[i + 3] / 2) });
        addFixed(physics, desc, body ?? undefined);
      }
    }

    // The bridges' road surface holds the car.
    if (t.decks && body) addFixed(physics, RAPIER.ColliderDesc.trimesh(t.decks.vertices, t.decks.index), body);

    // Rivers and lakes.
    if (t.water) {
      const g = new THREE.BufferGeometry();
      g.setIndex(new THREE.BufferAttribute(t.water.index, 1));
      g.setAttribute('position', new THREE.BufferAttribute(t.water.position, 3));
      g.setAttribute('flow', new THREE.BufferAttribute(t.water.flow, 4));
      g.setAttribute('run', new THREE.BufferAttribute(t.water.run, 2));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(t.water.position.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      const mesh = new THREE.Mesh(g, stream);
      mesh.receiveShadow = true;
      const { level } = t.water;
      water(mesh, () => level);
      group.add((ribbonedWater = mesh));
      owned.push(g);
      const f = t.water.falls;
      for (let i = 0; i < f.length; i += FALLS) {
        const [x, y, z, half, drop, dx, dz] = f.subarray(i, i + FALLS);
        for (const [on, side, size] of [[1, -0.5, 1], [3, 0.45, 1.15], [7, 0, 1.4]]) {
          const s = new THREE.Sprite(spray);
          s.renderOrder = 0.5; // over the water behind it
          s.position.set(x + dx * on - dz * side * half, y + drop * 0.12 * size, z + dz * on + dx * side * half);
          s.scale.set(half * 2.1 * size, (drop * 0.45 + 5) * size, 1);
          group.add(s);
        }
        falls.push({ x: x + (t.cx + 0.5) * CHUNK, z: z + (t.cz + 0.5) * CHUNK });
      }
    }

    // Road signs, each with its pole's collider.
    const s = t.signs ?? new Float32Array();
    for (let i = 0; i < s.length; i += 5) {
      const sign = makeSign(s[i + 4]);
      sign.object.position.set(s[i], s[i + 1], s[i + 2]);
      sign.object.rotation.y = s[i + 3];
      group.add(sign.object);
      const b = sign.boxes[0];
      addFixed(physics, RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(s[i], s[i + 1] + b.y, s[i + 2]), body ?? undefined);
    }

    // Hoardings stand on the ground, buildings on their flattened pads.
    for (const poi of t.pois) {
      const prop = makeProp(poi);
      const px = poi.x - origin.x;
      const pz = poi.z - origin.z;
      prop.object.position.set(px - x, poi.base, pz - z);
      prop.object.rotation.y = poi.yaw;
      group.add(prop.object);
      const cos = Math.cos(poi.yaw);
      const sin = Math.sin(poi.yaw);
      for (const b of prop.boxes) {
        const desc = RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz)
          .setTranslation(px - x + b.x * cos + b.z * sin, poi.base + b.y, pz - z - b.x * sin + b.z * cos)
          .setRotation({ x: 0, y: Math.sin(poi.yaw / 2), z: 0, w: Math.cos(poi.yaw / 2) });
        addFixed(physics, desc, body ?? undefined);
      }
    }

    // Plants: batched with the other tiles' (far tiles bring only their trees); at full detail trunks and rocks get
    // colliders.
    const p = t.plants ?? new Float32Array();
    if (p.length > 0) flora.set(key(t.cx, t.cz), x + origin.x, z + origin.z, p);
    for (let i = 0; body && i < p.length; i += 6) {
      const shape = plantCollider(p[i + 5], p[i + 3]);
      if (!shape) continue;
      const desc = shape.shape === 'ball' ? RAPIER.ColliderDesc.ball(shape.size) : RAPIER.ColliderDesc.cylinder(shape.lift, shape.size);
      addFixed(physics, desc.setTranslation(p[i], p[i + 1] + shape.lift, p[i + 2]), body);
    }

    // Village houses, out to the middle detail so villages show on nearer hills; near ones are solid.
    const homes = t.houses.length > 0 ? houseMesh(t.houses) : null;
    if (homes) group.add(homes);
    const hs = t.houses;
    for (let i = 0; body && i < hs.length; i += 8) {
      const [w, h, d] = [hs[i + 4], hs[i + 5], hs[i + 6]];
      const desc = RAPIER.ColliderDesc.cuboid(w / 2, (h + 6) / 2, d / 2) // its plinth reaches 6 m down
        .setTranslation(hs[i], hs[i + 1] + (h - 6) / 2, hs[i + 2])
        .setRotation({ x: 0, y: Math.sin(hs[i + 3] / 2), z: 0, w: Math.cos(hs[i + 3] / 2) });
      addFixed(physics, desc, body);
    }

    // City buildings, likewise at every detail; near ones solid.
    const town = t.blocks.length > 0 ? blockMesh(t.blocks) : null;
    if (town) group.add(town);
    const bs = t.blocks;
    for (let i = 0; body && i < bs.length; i += 8) {
      const [w, h, d] = [bs[i + 4], bs[i + 5], bs[i + 6]];
      const desc = RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
        .setTranslation(bs[i], bs[i + 1] + h / 2, bs[i + 2])
        .setRotation({ x: 0, y: Math.sin(bs[i + 3] / 2), z: 0, w: Math.cos(bs[i + 3] / 2) });
      addFixed(physics, desc, body);
    }

    // Their props: on the roofs, over the streets; mandirs are solid, and so are the posts of lamps, power lines,
    // wires across a lane and solar canopies.
    const kit = t.props.length > 0 ? propMeshes(t.props) : [];
    for (const mesh of kit) group.add(mesh);
    const ps = t.props;
    for (let i = 0; body && i < ps.length; i += 6) {
      const [cos, sin] = [Math.cos(ps[i + 3]), Math.sin(ps[i + 3])];
      for (const [x, z, r, h] of posts(ps[i + 5], ps[i + 4])) {
        const desc = RAPIER.ColliderDesc.cylinder(h / 2, Math.max(r, 0.12)).setTranslation(ps[i] + x * cos + z * sin, ps[i + 1] + h / 2, ps[i + 2] - x * sin + z * cos);
        addFixed(physics, desc, body);
      }
      if (!(ps[i + 5] in FOOT)) continue;
      const half = FOOT[ps[i + 5]] * ps[i + 4];
      const desc = RAPIER.ColliderDesc.cuboid(half, 3, half)
        .setTranslation(ps[i], ps[i + 1] + 3, ps[i + 2])
        .setRotation({ x: 0, y: Math.sin(ps[i + 3] / 2), z: 0, w: Math.cos(ps[i + 3] / 2) });
      addFixed(physics, desc, body);
    }

    // Nothing in a tile moves (only the whole tile, on a rebase): work its matrices out once, not every frame.
    group.updateMatrixWorld(true);
    const casters: THREE.Object3D[] = [];
    group.traverse((o) => {
      o.matrixAutoUpdate = false;
      if (o !== ribboned && o !== ribbonedWater) o.layers.enable(MIRRORED);
      if (o.castShadow) casters.push(o);
    });
    scene.add(group);
    const stations = t.pois.filter((s) => s.kind === 'station').map(({ x: sx, z: sz, yaw }) => ({ x: sx, z: sz, yaw }));
    const pads = t.pois.filter((p) => p.pad > 0).map((p) => ({ x: p.x, z: p.z, r: p.pad }));
    const made = { cx: t.cx, cz: t.cz, lod: t.lod, group, body, owned, homes, town, kit, stations, casters, surface: t.lod === 0 ? t.mesh : null, pads, corn: t.corn, fairs: t.fairs, falls };
    shade(made);
    return made;
  }

  // Shadows fall within 60 m of the car, but the shadow camera reaches 200 m toward the sun, and a tile's merged houses,
  // buildings and plants are as big as the tile: farther tiles would be drawn into the shadow map whole (in a city
  // ~900k triangles, and a draw each). So only the tiles under and around the car cast.
  function shade(t: Loaded) {
    const near = ring(t.cx, t.cz) <= 1;
    for (const o of t.casters) o.castShadow = near;
  }

  function remove(t: Loaded) {
    t.surface = null;
    scene.remove(t.group);
    for (const g of t.owned) {
      if (g.index && indices.get(LODS[t.lod].res) === g.index) g.setIndex(null); // shared; keep it
      g.dispose();
    }
    flora.remove(key(t.cx, t.cz));
    if (t.homes) disposeHouses(t.homes);
    if (t.town) disposeBlocks(t.town);
    for (const mesh of t.kit) disposeProps(mesh);
    if (t.body) physics.removeRigidBody(t.body); // and its colliders
  }

  let read: Loaded | undefined; // the tile `ground` read last: reads come in runs over one tile
  const api = {
    /** m from (x, z) to the nearest waterfall in the tiles about. */
    fall(x: number, z: number): number {
      let d = Infinity;
      for (const t of loaded.values()) for (const f of t.falls) d = Math.min(d, Math.hypot(f.x - x, f.z - z));
      return d;
    },
    /** Called with a full-detail tile's world box when it comes in. */
    landed: null as ((x0: number, z0: number, x1: number, z1: number) => void) | null,
    /**
     * The ground at world (x, z) as its full-detail tile draws it (height, colour, normal, cold) and how much grass it
     * takes: none on sand, gravel, rock, paving, snow, a pad or a city's river bank. False where that tile is not in.
     */
    ground(x: number, z: number, out: Ground): boolean {
      const cx = Math.floor(x / CHUNK);
      const cz = Math.floor(z / CHUNK);
      if (!read?.surface || read.cx !== cx || read.cz !== cz) read = loaded.get(key(cx, cz));
      const s = read?.surface;
      if (!read || !s) return false;
      // The tile's triangles: (a, a + 1, b) and (b, a + 1, b + 1) in each cell, i along x and j along z.
      const [u, v] = [(x - cx * CHUNK) / STEP, (z - cz * CHUNK) / STEP];
      const [i, j] = [Math.min(RES - 1, Math.floor(u)), Math.min(RES - 1, Math.floor(v))];
      const [fu, fv] = [u - i, v - j];
      const a = i * (RES + 1) + j;
      const b = a + RES + 1;
      const [p, q, r, wp, wq, wr] = fu + fv <= 1 ? [a, b, a + 1, 1 - fu - fv, fu, fv] : [b + 1, a + 1, b, fu + fv - 1, 1 - fu, 1 - fv];
      const at3 = (arr: Float32Array, k: number) => arr[p * 3 + k] * wp + arr[q * 3 + k] * wq + arr[r * 3 + k] * wr;
      const at4 = (arr: Uint8Array, k: number) => (arr[p * 4 + k] * wp + arr[q * 4 + k] * wq + arr[r * 4 + k] * wr) / 255;
      const [nx, ny, nz] = [at3(s.normal, 0), at3(s.normal, 1), at3(s.normal, 2)];
      const n = Math.hypot(nx, ny, nz) || 1;
      out.y = at3(s.position, 1);
      out.r = at3(s.color, 0);
      out.g = at3(s.color, 1);
      out.b = at3(s.color, 2);
      out.nx = nx / n;
      out.nz = nz / n;
      out.cold = at4(s.lie, COLD);
      out.arid = at4(s.lie, ARID);
      out.verge = at4(s.grown, VERGE);
      out.strand = at4(s.grown, STRAND);
      out.soil = Math.max(at4(s.lie, SOIL), out.verge, ease(0.1, 0.3, out.strand));
      out.wood = at4(s.grown, WOOD);
      out.open = ease(0.3, 0.08, at4(s.lie, TOWN)) * ease(0.6, 1.2, out.y) * (1 - at4(s.grown, ICE));
      for (const pad of read.pads) if (Math.hypot(x - pad.x, z - pad.z) < pad.r) out.open = 0;
      let grow = out.open * (1 - out.soil) * ease(0.62, 0.82, ny / n) * ease(460, 400, out.y) * (1 - 0.75 * out.wood); // thin under trees
      const c = townAt.value; // a city's river bank is sand, as the ground shader draws it
      if (c.z >= 0) grow *= 1 - ease(c.z + 25, c.z - 5, Math.hypot(x - c.x, z - c.y)) * ease(c.w - 0.3, c.w - 1.2, out.y);
      out.grow = grow;
      return true;
    },
    /**
     * Keep tiles around world (px, pz) at the right detail, and plants round the `eye` (the camera, world x, z); finished
     * tiles go in for up to `budget` ms per call.
     */
    update(px: number, pz: number, eye: { x: number; z: number }, budget = 6) {
      originXZ.value.set(origin.x, origin.z);
      const [was, wasZ] = [ccx, ccz];
      ccx = Math.floor(px / CHUNK);
      ccz = Math.floor(pz / CHUNK);
      if (ccx !== was || ccz !== wasZ) for (const t of loaded.values()) shade(t);
      for (const [k, t] of loaded) {
        if (ring(t.cx, t.cz) <= last + 1) continue;
        remove(t);
        loaded.delete(k);
      }
      const until = performance.now() + budget;
      while (done.length > 0 && performance.now() < until) {
        const t = done.shift()!;
        const k = key(t.cx, t.cz);
        if (asked.get(k) === t.lod) asked.delete(k);
        if (lodAt(t.cx, t.cz) !== t.lod) continue; // the car moved on; it is wanted at another detail now
        const old = loaded.get(k);
        if (old) remove(old); // first: the new tile's plants take its place in the batches
        loaded.set(k, place(t));
        if (t.lod === 0) api.landed?.(t.cx * CHUNK, t.cz * CHUNK, (t.cx + 1) * CHUNK, (t.cz + 1) * CHUNK);
      }
      flora.update(performance.now(), eye.x, eye.z);
      if (idle.length === 0) return;
      // Ask for what is missing or at the wrong detail, nearest first.
      const wanted: [number, number, number, number][] = [];
      for (let dx = -last; dx <= last; dx++) {
        for (let dz = -last; dz <= last; dz++) {
          const cx = ccx + dx;
          const cz = ccz + dz;
          const lod = lodAt(cx, cz);
          const k = key(cx, cz);
          if (loaded.get(k)?.lod === lod || asked.get(k) === lod) continue;
          wanted.push([ring(cx, cz), cx, cz, lod]);
        }
      }
      wanted.sort((a, b) => a[0] - b[0]);
      for (const [, cx, cz, lod] of wanted) {
        const w = idle.pop();
        if (!w) break;
        asked.set(key(cx, cz), lod);
        w.postMessage({ seed, cx, cz, lod });
      }
    },
    /** Are the full-detail tiles under and around world (x, z) in? */
    ready(x: number, z: number) {
      const cx = Math.floor(x / CHUNK);
      const cz = Math.floor(z / CHUNK);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (loaded.get(key(cx + dx, cz + dz))?.lod !== 0) return false;
      return true;
    },
    /** Floating origin: move everything back by (sx, sz). */
    shift(sx: number, sz: number) {
      flora.shift();
      for (const t of loaded.values()) {
        t.group.position.x -= sx;
        t.group.position.z -= sz;
        t.group.updateMatrix(); // and its children follow on the next render
        if (!t.body) continue;
        const p = t.body.translation();
        t.body.setTranslation({ x: p.x - sx, y: p.y, z: p.z - sz }, false);
      }
    },
    stations: () => [...loaded.values()].flatMap((t) => t.stations),
    /** The village fairs in the loaded tiles. */
    fairs: () => [...loaded.values()].flatMap((t) => t.fairs),
    /** The cornfield nearest world (x, z) among those the loaded tiles reach into (the workers found them). */
    cornfield(x: number, z: number): Cornfield | null {
      let best: Cornfield | null = null;
      for (const t of loaded.values()) for (const c of t.corn) if (!best || Math.hypot(c.x - x, c.z - z) < Math.hypot(best.x - x, best.z - z)) best = c;
      return best;
    },
    get count() {
      return loaded.size;
    },
  };
  return api;
}
