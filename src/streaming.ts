// Streams tiles around the car: workers build them nearest first, here they become meshes, props, plants and colliders.
import * as THREE from 'three/webgpu';
import { Fn, If, attribute, cameraPosition, cameraViewMatrix, color, cos, float, fract, fwidth, max, mix, normalWorld, positionWorld, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4, vertexColor } from 'three/tsl';
import { RAPIER, addFixed, addTerrain } from './physics.ts';
import { blockMesh, disposeBlocks, disposeProps, propMeshes } from './city.ts';
import { disposeHouses, houseMesh } from './houses.ts';
import { noise2, noiseSharp } from './noise.ts';
import type { Ground } from './grass.ts';
import { FAR_BAND, NEAR, REST, createFlora, plantCollider } from './plants.ts';
import { makeProp, makeSign } from './props.ts';
import { RED_ROCK, ROCK, type TileMesh, terrainIndex } from './terrain.ts';
import { LODS, type Tile } from './tile.ts';
import { grassTint, snowCover, wet, winter } from './weather.ts';
import { FOOT, posts } from './world/blocks.ts';
import { CHUNK, RES, type RoadMesh, STEP } from './world/chunk.ts';
import { CORN_HALF, type Cornfield } from './world/corn.ts';
import { smoothstep as ease } from './world/fields.ts';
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
  homes: THREE.Mesh | null; // the tile's village houses
  town: THREE.Mesh | null; // the tile's city buildings
  kit: THREE.Mesh[]; // their props: rooftop tanks and towers, aerials, signs, crowns, mandirs
  stations: Station[];
  casters: THREE.Object3D[]; // what casts shadows when the tile is near
  surface: TileMesh | null; // the full-detail ground, for the grass; null once let go
  pads: { x: number; z: number; r: number }[]; // cafés', stations' and bookstores' pads (world x, z, radius)
  corn: Cornfield[]; // the cornfields reaching into it
}

// Ground textures (CC0, sources in art-src/ground/README.md). Each repeats every power of two metres, so it lines up
// across the origin's jumps (whole chunks) with no offset. A colour map adds detail, not colour: it is divided by its
// own mean (measured once loaded), so the vertex colours, the golden patches and the season still set the hue, and far
// off, where the mipmaps average it out, the ground looks as it did before.
const maps: Promise<void>[] = [];
function groundMap(file: string, mean?: THREE.Vector3) {
  const t = new THREE.Texture();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = mean ? 8 : 4; // normal maps need less
  if (mean) t.colorSpace = THREE.SRGBColorSpace;
  const img = new Image();
  img.src = `/ground/${file}.jpg`;
  maps.push(img.decode().then(() => {
    t.image = img;
    t.needsUpdate = true;
    if (mean) {
      // The mean in linear light, from a quarter-size copy (each of its pixels a 4×4 average, close enough in sRGB).
      const g = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }).getContext('2d', { willReadFrequently: true })!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, 256, 256);
      const px = g.getImageData(0, 0, 256, 256).data;
      const sum = [0, 0, 0];
      for (let i = 0; i < px.length; i++) if (i % 4 < 3) sum[i % 4] += ((px[i] / 255 + 0.055) / 1.055) ** 2.4;
      mean.fromArray(sum.map((v) => v / 65536));
    }
  }));
  return t;
}
/** Resolves once the ground's textures are in, for the first frame. */
export const groundReady = () => Promise.all(maps);
/** Where a texture is read: coordinates in metres, and their screen derivatives taken where every pixel runs them, so a
 * texture can be read inside a branch only some pixels take (WGSL allows only reads with given derivatives there). */
interface Plane {
  uv: THREE.Node<'vec2'>;
  dx: THREE.Node<'vec2'>;
  dy: THREE.Node<'vec2'>;
}
/** A colour map and its normal map, repeating every `size` m; `detail` is the colour divided by its mean. */
function groundPair(name: string, size: number, normals = true) {
  const mean = uniform(new THREE.Vector3(0.5, 0.5, 0.5));
  const colour = groundMap(name, mean.value);
  const normal = normals ? groundMap(`${name}_n`) : null;
  const read = (t: THREE.Texture, c: Plane) => texture(t, c.uv.div(size)).grad(c.dx.div(size), c.dy.div(size)).rgb;
  return {
    detail: (c: Plane) => read(colour, c).div(mean),
    bump: (c: Plane) => read(normal!, c).mul(2).sub(1), // tangent space, OpenGL's way up
  };
}
const GRASS = groundPair('grass', 4); // ambientCG Grass004 (1.4 m; drawn larger, so its clumps last into the distance)
const STRAW = groundPair('dry', 4); // Poly Haven grass_ground (2.5 m)
const SAND = groundPair('sand', 8); // Poly Haven coast_sand_01: sand and fine gravel
const STONE = groundPair('rock', 8); // Poly Haven tiger_rock
const ASPHALT = groundPair('asphalt', 4, false); // Poly Haven asphalt_02
/** `read()` into a variable where `on`, else `none`: a texture is read only where it shows (most ground is just grass). */
function only(on: THREE.Node<'bool'>, none: THREE.Node<'vec3'>, read: () => THREE.Node<'vec3'>) {
  const v = vec3(none).toVar();
  If(on, () => {
    v.assign(read());
  });
  return v;
}
/** The triplanar sum of `read(k)` for the sides k (0 east, 1 top, 2 north) by weights `w`, skipping those weighted 0. */
function sides(w: THREE.Node<'vec3'>, read: (k: number) => THREE.Node<'vec3'>) {
  const v = vec3(0).toVar();
  for (const [k, wk] of [w.x, w.y, w.z].entries()) {
    If(wk.greaterThan(0), () => {
      v.addAssign(read(k).mul(wk));
    });
  }
  return v;
}

// The ground: the tile's vertex colours (grass, dry grass, sand, rock, gravel) with the textures above for detail, and
// noise anchored to the world (hence the origin) for drier and greener patches; rock on steep ground, wet sand at the sea.
// In a city it is paved where the city is built up, patchy where it thins out into open land, and sand down by its river.
/** The floating origin's world x, z, for shaders that anchor noise to the world. */
export const originXZ = uniform(new THREE.Vector2());
/** The city: its middle (world x, z), the radius of its ring (negative: no city) and its level. */
export const townAt = uniform(new THREE.Vector4(0, 0, -1, 0));
/** That city's paving. */
export const paving = uniform(new THREE.Color(0x6e675f));
/** The cornfield nearest the camera: its middle (world x, z) and the sin and cos of its rows' heading; far off: none. */
export const cornAt = uniform(new THREE.Vector4(1e9, 1e9, 0, 1));
const ground = new THREE.MeshStandardNodeMaterial({ vertexColors: true });
{
  const p = positionWorld.xz.add(originXZ);
  const y = positionWorld.y;
  // Golden dry grass over most of it, broken into clumps of green and dry about 15 m across, and lighter and darker.
  const patches = smoothstep(-0.3, 0.45, noise2(p.mul(0.022)).add(noise2(p.mul(0.07)).mul(0.3)));
  const straw = smoothstep(0.3, 0.7, patches); // which grass texture: the same patches with a sharper edge, so most pixels read one
  const mottle = noise2(p.mul(0.11)).mul(0.14).add(1);
  const soil = attribute('soil', 'float');
  // Steep ground is rock: by the smooth normal, and by the triangle's own (from screen-space derivatives), so a cliff a
  // single tall triangle wide in a far tile is rock too, not a blend of the grass above it and the sand below.
  const facet = positionWorld.dFdx().cross(positionWorld.dFdy()).normalize();
  const sheer = smoothstep(0.75, 0.55, facet.y.abs());
  const steep = max(smoothstep(0.85, 0.6, normalWorld.y), sheer);
  // Cliff faces are lit by their own facets rather than normals smoothed into the level ground around them.
  const base = mix(normalWorld, facet.mul(facet.dot(normalWorld).sign()), sheer).normalize();
  // Rock is mapped from all three sides (triplanar), weighted by which way the ground faces, so a cliff is not smeared.
  // Sharp weights, and none under a twentieth of the largest, so most of a face reads one side, not three.
  const facing = base.abs().pow(vec3(8));
  const side = facing.mul(step(facing.x.max(facing.y).max(facing.z).mul(0.05), facing));
  const w = side.div(side.x.add(side.y).add(side.z));
  // Snow lies on level enough ground where it is cold (inland, not desert): after snowfall, and all winter.
  const lying = max(snowCover, winter).mul(attribute('cold', 'float')).mul(smoothstep(0.55, 0.9, normalWorld.y));
  const ring = smoothstep(townAt.z.add(25), townAt.z.sub(5), p.sub(townAt.xy).length()).mul(step(0, townAt.z));
  const sand = ring.mul(smoothstep(townAt.w.sub(0.3), townAt.w.sub(1.2), y));
  const paved = smoothstep(0.12, 0.4, attribute('town', 'float').add(noise2(p.mul(0.03)).mul(0.12)));
  // A cornfield: bare soil between the rows near the camera, where the corn itself stands (corn.ts), and the green-gold
  // of its tops farther off, where the plants are not drawn. Not on the road's verge or on rock.
  const rel = p.sub(cornAt.xy);
  const rows = max(rel.x.mul(cornAt.z).add(rel.y.mul(cornAt.w)).abs(), rel.x.mul(cornAt.w).sub(rel.y.mul(cornAt.z)).abs());
  const tops = color(0x8d9a42).mul(noise2(p.mul(0.045)).mul(0.18).add(1)).mul(grassTint);
  const corn = mix(color(0x4a3c2b), tops, smoothstep(22, 60, positionWorld.sub(cameraPosition).length()));
  /** Each Fn's planes: from above, from the east (x) and from the north (z). Their derivatives are taken first. */
  const planes = () => {
    const [dx, dy] = [positionWorld.dFdx().toVar(), positionWorld.dFdy().toVar()];
    return {
      top: { uv: positionWorld.xz, dx: dx.xz, dy: dy.xz },
      east: { uv: positionWorld.zy, dx: dx.zy, dy: dy.zy },
      north: { uv: positionWorld.xy, dx: dx.xy, dy: dy.xy },
    };
  };
  ground.colorNode = Fn(() => {
    const { top, east, north } = planes();
    const [st, so, pick, pv, sd, wt] = [steep.toVar(), soil.toVar(), straw.toVar(), paved.toVar(), sand.toVar(), w.toVar()];
    const green = only(pick.lessThan(0.998), vec3(1), () => GRASS.detail(top));
    const dry = only(pick.greaterThan(0.002), vec3(1), () => STRAW.detail(top));
    const grit = only(max(so, sd).greaterThan(0.002), vec3(1), () => SAND.detail(top));
    const cut = only(st.greaterThan(0.002), vec3(1), () => sides(wt, (k) => STONE.detail([east, top, north][k])));
    const tar = only(pv.greaterThan(0.002), vec3(1), () => ASPHALT.detail(top));
    const gully = smoothstep(-0.3, 0.5, noise2(p.mul(0.07))); // gullies running down a face
    const stone = mix(vec3(...ROCK), vec3(...RED_ROCK), smoothstep(0.4, 0.6, attribute('arid', 'float')));
    const rock = stone.mul(cut).mul(mottle).mul(gully.mul(0.4).add(0.66)).div(vertexColor()); // the material multiplies by the vertex colour
    const growth = mix(mix(vec3(1), mix(green, dry, pick), 1.5).max(0), grit, so); // the grass at more contrast
    const shore = smoothstep(0.9, 0.25, y); // wet sand at the waterline
    const field = smoothstep(CORN_HALF + 1, CORN_HALF - 2, rows).mul(so.oneMinus()).mul(st.oneMinus()).toVar();
    const grass = growth.mul(mix(vec3(1), vec3(1.4, 1.16, 0.68), patches)).mul(mottle).mul(grassTint).toVar();
    const grown = only(field.greaterThan(0.002), grass, () => vec3(mix(grass, corn.mul(mottle).div(vertexColor()), field))); // the field's colour read only in it
    const land = mix(grown, rock, st) // the season, on what grows
      .mul(mix(float(1), float(0.62), shore))
      .mul(wet.mul(-0.2).add(1)); // rain darkens it
    const paved0 = tar.mul(paving).mul(wet.mul(-0.25).add(1));
    const urban = mix(mix(land, paved0.div(vertexColor()), pv), grit.mul(color(0xb39d78)).div(vertexColor()), sd);
    return mix(urban, vec3(0.92, 0.94, 0.97).div(vertexColor()), lying);
  })();
  ground.roughnessNode = mix(float(0.95), float(0.4), smoothstep(0.9, 0.25, y));
  // Relief from the normal maps, blended onto the ground's normal the "whiteout" way (Ben Golus, "Normal Mapping for a
  // Triplanar Shader"): what grows and the sand from above, rock from all three sides. Snow and paving lie smooth.
  ground.normalNode = Fn(() => {
    const { top, east, north } = planes();
    const [st, so, pick, wt, b] = [steep.toVar(), soil.toVar(), straw.toVar(), w.toVar(), base.toVar()];
    const flat = vec3(0, 0, 1);
    const green = only(pick.lessThan(0.998), flat, () => GRASS.bump(top));
    const dry = only(pick.greaterThan(0.002), flat, () => STRAW.bump(top));
    const grit = only(so.greaterThan(0.002), flat, () => SAND.bump(top));
    const t = mix(mix(green, dry, pick), grit, so);
    const growing = vec3(t.x.add(b.x), b.y, t.y.add(b.z)).normalize();
    const cliff = only(st.greaterThan(0.002), b, () => sides(wt, (k) => {
      const t = STONE.bump([east, top, north][k]);
      return [vec3(t.z.abs().mul(b.x), t.y.add(b.y), t.x.add(b.z)), vec3(t.x.add(b.x), t.z.abs().mul(b.y), t.y.add(b.z)), vec3(t.x.add(b.x), t.y.add(b.y), t.z.abs().mul(b.z))][k];
    }).normalize());
    return cameraViewMatrix.mul(vec4(mix(mix(growing, cliff, st), b, max(lying, paved)), 0)).xyz.normalize();
  })();
}

// Asphalt with a dashed centre line and solid edge lines, painted from uv (x: dash periods, y: metres across). A mark of
// 2 and up is a race track's (chunk.ts): no centre line, a white line just in from each edge.
const road = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 });
road.polygonOffset = true;
road.polygonOffsetFactor = -2;
road.polygonOffsetUnits = -2;
{
  const across = uv().y.abs();
  const aa = fwidth(across);
  const edges = float(1).sub(smoothstep(aa.negate().add(0.075), aa.add(0.075), across.sub(ROAD_HALF - 0.3).abs()));
  const dashAa = fwidth(uv().x);
  const dash = float(1).sub(smoothstep(dashAa.negate().add(0.15), dashAa.add(0.15), fract(uv().x).sub(0.5).abs()));
  const centre = float(1).sub(smoothstep(aa.negate().add(0.06), aa.add(0.06), across)).mul(dash);
  // Asphalt about 7% reflective like the real thing (darker reads as a black hole in low sun), with grain, darker and
  // smoother wheel tracks in each lane, and paint worn unevenly; the noise is anchored to the world.
  const p = positionWorld.xz.add(originXZ);
  const grain = noise2(p.mul(3.1)).add(noise2(p.mul(0.45))).mul(0.035).add(1);
  const track = smoothstep(0.45, 0.1, across.sub(1.2).abs()).max(smoothstep(0.45, 0.1, across.sub(2.8).abs()));
  const asphalt = color(0x4c4a48).mul(grain).mul(track.mul(-0.09).add(1));
  const mark = attribute('mark', 'float');
  const racing = step(1.5, mark);
  const kerbside = float(1).sub(smoothstep(aa.negate().add(0.125), aa.add(0.125), across.sub(TRACK_HALF - 0.4).abs()));
  const paint = mix(max(edges, centre), kerbside, racing).mul(mark.sub(racing.mul(2))).mul(noise2(p.mul(1.7)).mul(0.3).add(0.85).min(1));
  // In the rain the road darkens and shines; in snow it goes slushy at the edges.
  road.colorNode = mix(mix(asphalt, color(0xe9e6dc), paint).mul(wet.mul(-0.3).add(1)), color(0xd8dde3), snowCover.mul(smoothstep(2.5, 4, across)).mul(0.6));
  road.roughnessNode = mix(float(0.92).sub(track.mul(0.08)), float(0.2), wet);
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
  stone.colorNode = mix(color(0x5f574c), color(0xc9bba0).mul(tone), smoothstep(0.03, 0.12, edge));
}
// Galvanised steel guardrails: the W-beam's two grooves shaded from uv.y (metres up its face; posts are all 0).
const steel = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, metalness: 0.45, roughness: 0.45 });
steel.colorNode = color(0xa9afb5).mul(cos(uv().y.mul((Math.PI * 2) / 0.175)).mul(0.14).add(0.88));
/** Small meshes in the wall and guardrail materials, for compiling their shaders before any stream in. */
export const barrierSamples = () => [stone, steel].map((m) => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m));

function roadGeometry(m: RoadMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  g.setAttribute('mark', new THREE.BufferAttribute(m.mark, 1));
  const up = new Float32Array(m.position.length);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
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
    geometry.setAttribute('cold', new THREE.BufferAttribute(t.mesh.cold, 1));
    geometry.setAttribute('arid', new THREE.BufferAttribute(t.mesh.arid, 1));
    geometry.setAttribute('town', new THREE.BufferAttribute(t.mesh.town, 1));
    geometry.setAttribute('soil', new THREE.BufferAttribute(t.mesh.soil, 1));
    // Terrain receives shadows but casts none: with a low sun, hill shadows would end at the shadow map's edge.
    // Slopes facing away from the sun already darken through lighting.
    const terrain = new THREE.Mesh(geometry, ground);
    terrain.receiveShadow = true;
    const group = new THREE.Group().add(terrain);
    group.position.set(x, 0, z);
    const owned = [geometry];
    const body = t.collider ? physics.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, 0, z)) : null;
    if (t.collider && body) addTerrain(physics, t.collider, 0, 0, body);
    if (t.ribbon && t.ribbon.index.length > 0) {
      const ribbon = new THREE.Mesh(roadGeometry(t.ribbon), road);
      ribbon.receiveShadow = true;
      group.add(ribbon);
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

    // Plants: batched with the other tiles' (far tiles bring only their trees, as billboards); at full detail trunks
    // and rocks get colliders.
    const p = t.plants ?? new Float32Array();
    if (p.length > 0) flora.set(key(t.cx, t.cz), x + origin.x, z + origin.z, p, t.lod > 0 ? FAR_BAND : ring(t.cx, t.cz) <= 1 ? NEAR : REST);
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
      if (o.castShadow) casters.push(o);
    });
    scene.add(group);
    const stations = t.pois.filter((s) => s.kind === 'station').map(({ x: sx, z: sz, yaw }) => ({ x: sx, z: sz, yaw }));
    const pads = t.pois.filter((p) => p.pad > 0).map((p) => ({ x: p.x, z: p.z, r: p.pad }));
    const made = { cx: t.cx, cz: t.cz, lod: t.lod, group, body, owned, homes, town, kit, stations, casters, surface: t.lod === 0 ? t.mesh : null, pads, corn: t.corn };
    shade(made);
    return made;
  }

  // Shadows fall within 60 m of the car, but the shadow camera reaches 200 m toward the sun, and a tile's merged houses,
  // buildings and plants are as big as the tile: farther tiles would be drawn into the shadow map whole (in a city
  // ~900k triangles, and a draw each). So only the tiles under and around the car cast.
  function shade(t: Loaded) {
    const near = ring(t.cx, t.cz) <= 1;
    for (const o of t.casters) o.castShadow = near;
    if (t.lod === 0) flora.band(key(t.cx, t.cz), near ? NEAR : REST);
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
      const at1 = (arr: Float32Array) => arr[p] * wp + arr[q] * wq + arr[r] * wr;
      const [nx, ny, nz] = [at3(s.normal, 0), at3(s.normal, 1), at3(s.normal, 2)];
      const n = Math.hypot(nx, ny, nz) || 1;
      out.y = at3(s.position, 1);
      out.r = at3(s.color, 0);
      out.g = at3(s.color, 1);
      out.b = at3(s.color, 2);
      out.nx = nx / n;
      out.nz = nz / n;
      out.cold = at1(s.cold);
      let grow = (1 - at1(s.soil)) * ease(0.62, 0.82, ny / n) * ease(0.3, 0.08, at1(s.town)) * ease(0.6, 1.2, out.y) * ease(460, 400, out.y);
      for (const pad of read.pads) if (Math.hypot(x - pad.x, z - pad.z) < pad.r) grow = 0;
      const c = townAt.value; // a city's river bank is sand, as the ground shader draws it
      if (c.z >= 0) grow *= 1 - ease(c.z + 25, c.z - 5, Math.hypot(x - c.x, z - c.y)) * ease(c.w - 0.3, c.w - 1.2, out.y);
      out.grow = grow;
      return true;
    },
    /** Keep tiles around world (px, pz) at the right detail; finished tiles go in for up to `budget` ms per call. */
    update(px: number, pz: number, budget = 6) {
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
      flora.update(performance.now());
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
