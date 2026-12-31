// One solid world, from orbit down to its stones: squares of ground on the six faces of a cube blown up to a ball, each
// split in four as the ship nears it. Workers build them (tileworker.ts). Everything is lit in the world's own frame.
import * as THREE from 'three/webgpu';
import { Fn, If, attribute, cameraNear, cubeTexture, dot, float, int, interleavedGradientNoise, max, mix, normalize, positionLocal, positionView, pow, screenCoordinate, smoothstep, step, texture, uniform, vec2, vec3, vec4, vogelDiskSample } from 'three/tsl';
import { PEBBLES, ROCK, SAND, SCREE, SNOW } from '../groundlayers.ts';
import { readGround } from '../groundmaps.ts';
import { type AirView, NIGHT } from './air.ts';
import type { Body } from './bodies.ts';
import { noise3 } from './noise3.ts';
import type { Dem } from './ground.ts';
import { starTone } from './sky.ts';
import { type Ask, type Tile, deepest, triangles } from './tileworker.ts';

const KEEP = 700; // tiles held at most

/**
 * Depth runs the other way in space, 1 near to 0 far, which keeps a world 400 km off in shape. WebGL squeezes that into
 * 1 to 0.5, where one step out there is 60 km, so on WebGL each pixel writes its own.
 */
export function reversed(m: THREE.NodeMaterial, webgl: boolean) {
  m.depthFunc = THREE.GreaterEqualDepth;
  if (webgl) m.depthNode = cameraNear.div(positionView.z.negate());
}

interface Square extends Ask {
  mesh: THREE.Mesh | null;
  tile: Tile | null;
  asked: boolean;
  seen: number; // the last frame it was wanted
  four: Square[] | null;
}

/** The country round the launch site, as pictures: near and far, and the land beyond them. */
export interface HomeView {
  up: THREE.Vector3;
  east: THREE.Vector3;
  north: THREE.Vector3;
  sizes: number[]; // m across
  near: THREE.Texture;
  far: THREE.Texture;
  beyond: THREE.Texture; // ten degrees of it, on the flat
}

/** The shadow of what the ship's light falls on (the ship, its car), for the ground under it and the dust round it: looked up in the light's own map (stage.ts). */
export function createCast() {
  const blank = new THREE.DepthTexture(1, 1); // until there is one
  blank.compareFunction = THREE.LessEqualCompare;
  const cast = {
    on: uniform(0), // 1: something stands or flies low there
    to: uniform(new THREE.Matrix4()), // from the eye's axes into the map
    deep: uniform(new THREE.Vector4()), // of the map: how deep in it that stands, m to a depth of 1, and of its width to a metre; and how soft an edge must be to hide its squares
    map: texture(blank),
    /** 0–1 of the light there is at `at` (the eye's axes, m), its edge as soft as the sun is wide. */
    lit(at: THREE.Node<'vec3'>, taps: number) {
      const s = cast.to.mul(vec4(at, 1)).xyz.toVar();
      const soft = max(s.z.sub(cast.deep.x).max(0).mul(cast.deep.y).mul(0.0047).mul(cast.deep.z), cast.deep.w).toVar();
      const phi = interleavedGradientNoise(screenCoordinate.xy).mul(2 * Math.PI).toVar();
      const lit = float(0).toVar();
      for (let k = 0; k < taps; k++) lit.addAssign(cast.map.sample(vec2(s.x, s.y.oneMinus()).add(vogelDiskSample(int(k), int(taps), phi).mul(soft))).compare(s.z.sub(0.0006).min(0.9999)));
      const off = max(s.x.sub(0.5).abs(), s.y.sub(0.5).abs());
      return mix(float(1), lit.div(taps), step(off, 0.495).mul(step(0, s.z)));
    },
  };
  return cast;
}
export type Cast = ReturnType<typeof createCast>;

export function createGlobe(b: Body, dem: Dem, air: AirView | null, pictures: { map?: THREE.CubeTexture; night?: THREE.CubeTexture; home?: HomeView }, cast: Cast, detail = 1.5, webgl = false) {
  const group = new THREE.Group();
  const U = {
    sun: uniform(new THREE.Vector3(1, 0, 0)), // the way to it, in the world's frame
    light: uniform(new THREE.Vector3(1, 1, 1)),
    toOwn: uniform(new THREE.Matrix3()), // from the eye's axes to the world's
    fire: uniform(new THREE.Vector3(0, 0, 1e9)), // an engine that blows down on the ground, from the eye in the world's frame, and its light
    glow: uniform(new THREE.Vector3()),
    lamp: uniform(new THREE.Vector3(0, 0, 1e9)), // the car's headlights, and the way they shine, as long as they are strong
    beam: uniform(new THREE.Vector3()),
  };
  const material = new THREE.NodeMaterial();
  reversed(material, webgl);
  const centre = uniform(new THREE.Vector3()).onObjectUpdate(({ object }, self) => void self.value.copy((object as THREE.Object3D).userData.centre ?? object!.position));
  material.fragmentNode = Fn(() => {
    const up = normalize(positionLocal.add(centre)).toVar();
    const n = normalize(attribute<'vec4'>('normal', 'vec4').xyz).toVar();
    const tone = attribute<'vec4'>('tone', 'vec4');
    const plane = attribute<'vec2'>('plane', 'vec2');
    const away = positionView.length().toVar();
    const toEye = normalize(U.toOwn.mul(positionView.negate())).toVar();
    const slope = dot(n, up).oneMinus().toVar();
    const sea = tone.a.toVar();

    const albedo = tone.rgb.mul(2).toVar();
    if (pictures.map) albedo.mulAssign(cubeTexture(pictures.map, up).rgb);
    if (pictures.home) {
      const { home } = pictures;
      const [e, w] = [dot(up, uniform(home.east)).mul(b.radius).toVar(), dot(up, uniform(home.north)).mul(b.radius).toVar()];
      const front = step(0.97, dot(up, uniform(home.up)));
      const at = (size: number) => vec2(e.div(size).add(0.5), w.div(size).add(0.5)).toVar();
      const [lon, lat] = [up.z.negate().atan(up.x).mul(180 / Math.PI), up.y.clamp(-1, 1).asin().mul(180 / Math.PI)];
      const u2 = vec2(lon.sub(75.2).div(10), lat.sub(8.7).div(10)).toVar();
      const inside = (u: THREE.Node<'vec2'>, soft: number) => {
        const d = u.sub(0.5).abs().toVar();
        return smoothstep(0.5, 0.5 - soft, max(d.x, d.y));
      };
      const own = tone.rgb.mul(2);
      albedo.assign(mix(albedo, texture(home.beyond, u2).rgb.mul(own), inside(u2, 0.12)));
      const [uf, un] = [at(home.sizes[1]), at(home.sizes[0])];
      const round = smoothstep(home.sizes[1] * 0.46, home.sizes[1] * 0.36, vec2(e, w).length().add(noise3(up.mul(b.radius / 9000)).mul(9000)));
      // From orbit the drive's country, whose sands and snows lie closer than nature's, sinks into the land round it.
      const high = smoothstep(70_000, 330_000, away).mul(0.8).oneMinus();
      albedo.assign(mix(albedo, texture(home.far, uf).rgb, round.mul(front).mul(high)));
      albedo.assign(mix(albedo, texture(home.near, un).rgb, inside(un, 0.06).mul(front)));
    }
    // Close to, stones and dust: the drive's own ground, in this world's colours.
    const near = smoothstep(1400, 60, away).toVar();
    const c = { uv: plane as THREE.Node<'vec2'>, dx: plane.dFdx(), dy: plane.dFdy() };
    const flatGround = b.skin.tones[1][2] > 0.6 ? SNOW : b.skin.craters > 0.3 ? SAND : PEBBLES;
    const [fine, coarse, wall] = [readGround(flatGround, c), readGround(SCREE, c, 8), readGround(ROCK, c, 2)];
    const steep = smoothstep(0.1, 0.34, slope).toVar();
    const grit = mix(fine, wall, steep).toVar();
    const rough = grit.x.mul(coarse.x.mul(0.5).add(0.5)).toVar();
    albedo.mulAssign(mix(float(1), rough, near.mul(sea.oneMinus()).mul(0.85)));
    // Their slopes tilt the ground's own: along and across the face, near enough.
    const side = normalize(vec3(0.31, 0.92, 0.23).cross(n)).toVar();
    n.assign(normalize(n.add(side.mul(grit.y.add(coarse.y.mul(0.8))).add(n.cross(side).mul(grit.z.add(coarse.z.mul(0.8)))).mul(near.mul(sea.oneMinus()).mul(0.55)))));

    const mu = dot(up, U.sun).toVar();
    const facing = dot(n, U.sun).max(0).toVar();
    const here = U.toOwn.mul(positionView).toVar();
    const shadow = float(1).toVar(); // of the ship and its car
    If(cast.on.greaterThan(0), () => void shadow.assign(cast.lit(positionView, 12)));
    const light = vec3(0).toVar();
    const sky = vec3(0).toVar();
    if (air) {
      const r = float(b.radius / 1000 + 0.01);
      const g = air.onGround(r, mu);
      light.assign(g.sun.mul(facing).mul(shadow));
      sky.assign(g.sky.mul(slope.mul(0.5).oneMinus()).add(NIGHT));
    } else {
      // Dust with no air over it throws light back the way it came: the full moon is flat, not a ball.
      const view = dot(n, toEye).max(0.02);
      const dusty = facing.mul(2).div(facing.add(view)).mul(smoothstep(0, 0.02, facing));
      light.assign(vec3(mix(facing, dusty.mul(0.62), 0.55)).mul(smoothstep(-0.02, 0.02, mu.add(slope.mul(0.2)))).mul(shadow));
      sky.assign(vec3(0.016)); // starlight, and more of it than there is
    }
    const lit = albedo.mul(light.add(sky)).div(Math.PI).toVar();
    // Open water: dark, with the sky and the sun in it.
    if (b.id === 'earth' || (b.skin.sea !== undefined && !b.skin.lava)) {
      const flatN = normalize(up.add(vec3(noise3(up.mul(b.radius / 260)), noise3(up.zxy.mul(b.radius / 310)), noise3(up.yzx.mul(b.radius / 290))).mul(smoothstep(60_000, 2000, away)).mul(0.03)));
      const half = normalize(toEye.add(U.sun));
      const tight = mix(float(90), float(420), smoothstep(200_000, 3000, away));
      const glint = pow(dot(flatN, half).max(0), tight).mul(tight.mul(0.014));
      const fresnel = pow(dot(flatN, toEye).max(0).oneMinus(), 5).mul(0.96).add(0.03);
      const water = mix(albedo.mul(light.add(sky)).div(Math.PI).mul(0.85), sky.mul(1.3 / Math.PI), fresnel).add(light.mul(glint).mul(0.28));
      lit.assign(mix(lit, water, sea));
    }
    lit.mulAssign(U.light);
    lit.addAssign(albedo.mul(U.glow).div(dot(U.fire.sub(here), U.fire.sub(here)).add(12)));
    const from = U.lamp.sub(here).toVar();
    const reach = from.length().max(0.1).toVar();
    const power = U.beam.length().toVar();
    lit.addAssign(albedo.mul(vec3(1, 0.95, 0.86)).mul(power.mul(smoothstep(0.84, 0.985, dot(from, U.beam).negate().div(reach.mul(power).add(1e-6)))).mul(dot(n, from).max(0)).div(reach.pow(3).add(1))));
    if (b.skin.lava) {
      // Seas of rock: a dark crust, broken, and what is under it.
      const hot = starTone(b.skin.lava);
      const p = up.mul(b.radius).toVar();
      const crust = noise3(p.div(60)).abs().mul(0.7).add(noise3(p.div(700)).abs().mul(0.6)).add(noise3(p.div(9000)).abs().mul(0.5));
      const open = smoothstep(0.34, 0.02, crust).toVar();
      lit.addAssign(vec3(hot[0], hot[1] * 0.8, hot[2] * 0.6).mul(sea).mul(open.mul(open).mul(3.4).add(0.12)));
    }
    if (pictures.night) {
      const c2 = cubeTexture(pictures.night, up).rgb.toVar();
      const lamps = max(c2.r.sub(c2.b.mul(0.7)), 0).mul(6).toVar();
      lit.addAssign(vec3(1, 0.72, 0.38).mul(lamps.mul(lamps)).mul(smoothstep(0.02, -0.12, mu)).mul(0.9));
    }
    return vec4(lit, 1);
  })();

  const index = new THREE.BufferAttribute(triangles(), 1);
  const roots: Square[] = Array.from({ length: 6 }, (_, face) => square(face, 0, 0, 0));
  let ids = 0;
  const waiting = new Map<number, Square>();
  const all = new Set<Square>();
  function square(face: number, level: number, i: number, j: number): Square {
    return { id: 0, face, level, i, j, mesh: null, tile: null, asked: false, seen: 0, four: null };
  }
  const most = deepest(b);

  const workers = Array.from({ length: Math.min(3, Math.max(1, (navigator.hardwareConcurrency ?? 4) - 3)) }, () => new Worker(new URL('./tileworker.ts', import.meta.url), { type: 'module' }));
  const busy = workers.map(() => 0);
  workers.forEach((w, k) => {
    w.postMessage({ world: b, dem });
    w.onmessage = ({ data }: MessageEvent<Tile>) => {
      busy[k]--;
      const s = waiting.get(data.id);
      waiting.delete(data.id);
      if (s) land(s, data);
    };
  });
  function land(s: Square, t: Tile) {
    const g = new THREE.BufferGeometry();
    g.setIndex(index);
    g.setAttribute('position', new THREE.BufferAttribute(t.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(t.normal, 4, true));
    g.setAttribute('tone', new THREE.BufferAttribute(t.shade, 4, true));
    g.setAttribute('plane', new THREE.BufferAttribute(t.plane, 2));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), t.round * 1.03);
    s.tile = t;
    s.mesh = new THREE.Mesh(g, material);
    s.mesh.position.set(...t.centre);
    s.mesh.userData.centre = s.mesh.position;
    s.mesh.visible = false;
    group.add(s.mesh);
    all.add(s);
  }
  function drop(s: Square) {
    s.mesh!.geometry.setIndex(null); // the others' too
    s.mesh!.geometry.dispose();
    s.mesh!.removeFromParent();
    s.mesh = s.tile = null;
    s.asked = false;
    all.delete(s);
  }

  let frame = 0;
  const wanted: [number, Square][] = [];
  /** Draw `s` or what is finer; false if it is not built yet. */
  function choose(s: Square, eye: THREE.Vector3, hidden: number): boolean {
    s.seen = frame;
    const { tile } = s;
    if (!tile) return false;
    const [cx, cy, cz] = tile.centre;
    const away = Math.max(0, Math.hypot(eye.x - cx, eye.y - cy, eye.z - cz) - tile.round);
    if (away > hidden + tile.round) return true; // beyond the horizon: nothing of it shows
    const size = (b.radius * Math.PI) / 2 / 2 ** s.level;
    if (s.level < most && away < size * detail) {
      s.four ??= [0, 1, 2, 3].map((k) => square(s.face, s.level + 1, s.i * 2 + (k & 1), s.j * 2 + (k >> 1)));
      let ready = true;
      for (const f of s.four) {
        f.seen = frame;
        if (!f.tile) {
          ready = false;
          if (!f.asked) wanted.push([away / size - s.level * 0.02, f]);
        }
      }
      if (ready) {
        for (const f of s.four) choose(f, eye, hidden);
        return true;
      }
    }
    s.mesh!.visible = true;
    return true;
  }

  return {
    group,
    U,
    material,
    get ready() {
      return roots.every((r) => r.tile);
    },
    /** How many squares are on their way. */
    get coming() {
      return waiting.size + wanted.length;
    },
    /** Choose what to draw for an eye at `eye`, m from the world's middle in its own frame. */
    update(eye: THREE.Vector3) {
      frame++;
      wanted.length = 0;
      for (const s of all) s.mesh!.visible = false;
      const h = Math.max(1, eye.length() - b.radius);
      const tall = Math.max(9000, b.radius * 0.02);
      const hidden = Math.sqrt(h * (2 * b.radius + h)) + Math.sqrt(tall * (2 * b.radius + tall)) + (b.skin.lumps ?? 0) * b.radius * 2;
      for (const r of roots) if (!choose(r, eye, hidden) && !r.asked) wanted.push([-1, r]);
      wanted.sort((p, q) => p[0] - q[0]);
      for (const [, s] of wanted) {
        const k = busy.indexOf(Math.min(...busy));
        if (busy[k] >= 3) break;
        busy[k]++;
        s.asked = true;
        s.id = ++ids;
        waiting.set(s.id, s);
        workers[k].postMessage({ id: s.id, face: s.face, level: s.level, i: s.i, j: s.j } satisfies Ask);
      }
      if (all.size > KEEP) for (const s of [...all].filter((o) => o.level > 1 && frame - o.seen > 120).sort((p, q) => p.seen - q.seen).slice(0, all.size - KEEP + 60)) drop(s);
    },
    dispose() {
      for (const w of workers) w.terminate();
      for (const s of all) drop(s);
      material.dispose();
      group.removeFromParent();
    },
  };
}
export type Globe = ReturnType<typeof createGlobe>;
