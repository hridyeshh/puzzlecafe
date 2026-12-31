// Draws space: the far sky, then the world the ship is at with its ground, then that world's air over both, then the ship;
// all of it as bright as it is, and at the end bloomed and brought down to the screen. The eye is always at (0, 0, 0) and
// everything is placed about it, so float32 never sees a number it cannot hold.
import * as THREE from 'three/webgpu';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { Fn, dot, float, floor, fract, mix, normalize, outputStruct, positionWorld, property, renderOutput, screenUV, select, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { type AirView, createAir } from './air.ts';
import { BODIES, type Body, body, place, turned, upAt } from './bodies.ts';
import { makeFloor } from './floor.ts';
import { type Globe, type HomeView, createCast, createGlobe } from './globe.ts';
import { type Dem, type Spot, makeGround } from './ground.ts';
import { bake, bandsOf, cubeOf, forget, loadFlat, loadHeights } from './pictures.ts';
import { type Galaxies, OURS, crowd, readGalaxies, shapeOf, whereIs } from './galaxies.ts';
import { type Ice, type Rings, createRings } from './rings.ts';
import { WIDE, createBeams, createWreck, magnetAt } from './burst.ts';
import { type HoleView, createHole } from './hole.ts';
import { holeOf } from './plunge.ts';
import type { System } from './systems.ts';
import { type Whirl, createWhirl } from './whirl.ts';
import { createMouth } from './wormhole.ts';
import { createBall, createSky, createSun, loadStars, starTone } from './sky.ts';

const AU = 149_597_870_700;
const SUNLIGHT = 10; // the sun's strength wherever the ship is: the eye gets used to it, and the stars are brighter for it
/** Where the launch site is on the real Earth: on the coast India launches from. */
export const SITE = { lon: 80.2, lat: 13.7 };

interface Shot {
  t: number; // s since J2000
  eye: THREE.Vector3; // m from the sun
  turn: THREE.Quaternion;
  fov: number;
  exposure: number; // 0: as the eye gets used to it
  cloud: number; // 0–1: how deep in cloud the eye is
  ship?: { at: THREE.Vector3; turn: THREE.Quaternion }; // m from the sun
  beside?: boolean; // the station is near enough to be seen as more than a speck
  ice?: Ice; // the rings it is at
  /** A wormhole: the way from it to the eye, how far off it is and how wide it is open (in mouths), and how the other side is turned. */
  mouth?: { from: THREE.Vector3; l: number; size: number; across: THREE.Quaternion };
  /** By a black hole: how fast the eye goes there (of light, along the hole's axes), and the time of its disc. */
  fall?: { v: [number, number, number]; time: number };
  bare?: boolean; // without the hole: what it bends
  /** The car's headlights (m from the sun, and the way they shine, as long as they are strong), and an engine that blows down on the ground, 0–1. */
  lamps?: { at: THREE.Vector3; way: THREE.Vector3 };
  fire?: { at: THREE.Vector3; hard: number };
  pace?: number; // s of the ship's clock to one of ours
  /** Its star as it blows up (nova.ts): how wide its face and how warm (K), how bright here (Suns from the Earth), and how wide its wreck. */
  nova?: { face: number; warm: number; here: number; wide: number; t: number; seed: number };
}
/** What bends light so much that all of the sky must be worked out through it. */
const lensing = (b?: Body) => (b?.hole && !b.hole.pulse ? b.hole : undefined);

interface Near {
  body: Body;
  air: AirView | null;
  globe: Globe | null;
  haze: THREE.QuadMesh | null; // the pass that works out its air, at half size
  /** m the ground stands at along `up` (its own frame), over its mean radius. */
  ground: (up: THREE.Vector3) => number;
  /** The same as it is drawn close to, under a point of that frame: what the ship stands on and the car drives on. */
  floor: ReturnType<typeof makeFloor> | null;
  /** Whether that is water. */
  wet: (up: THREE.Vector3) => boolean;
}

/** The directions up, east and north of a place, in its world's own frame. */
export function compass(lon: number, lat: number) {
  const up = upAt(lon, lat, new THREE.Vector3());
  const east = new THREE.Vector3(0, 1, 0).cross(up).normalize();
  return { up, east, north: up.clone().cross(east) };
}

export async function createStage(renderer: THREE.WebGPURenderer, detail = 1.5) {
  const webgl = !(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend;
  const [stars, milky, ringMap] = await Promise.all([loadStars(), loadFlat('milkyway'), new THREE.TextureLoader().loadAsync('/space/ring.png')]);
  ringMap.colorSpace = THREE.SRGBColorSpace;
  const sky = createSky(stars, milky);
  sky.from({ at: new THREE.Vector3() });
  // The other galaxies come a little later: from home they are next to nothing.
  let galaxies: Galaxies | null = null;
  const others = fetch('/space/galaxies.bin').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`galaxies: ${r.status}`)))).then((raw) => {
    galaxies = readGalaxies(raw);
    sky.from({ at: here, sky: foreign, galaxies, painted: paintedFor(here, foreign) }, 0.02);
    return galaxies;
  });
  others.catch((e) => console.warn(e));
  let bodies: Iterable<Body> = [...BODIES.values()]; // what goes round the star the ship is at, and the star
  let star = body('sun');
  const sun = createSun();
  sky.scene.add(sun.mesh);
  const [beams, wreck] = [createBeams(), createWreck()];
  beams.mesh.renderOrder = 1000;
  wreck.mesh.renderOrder = -2.5;
  wreck.calm.renderOrder = -2.5;
  sky.scene.add(beams.mesh, wreck.mesh, wreck.calm);
  const ruins: { of: object; cube: THREE.CubeTexture }[] = []; // wrecks seen from their middles, the last two
  const balls = new Map<string, ReturnType<typeof createBall> | null>(); // null: on its way

  const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 1e13);
  (camera as unknown as { _reversedDepth: boolean })._reversedDepth = true;
  const close = new THREE.PerspectiveCamera(60, 1, 0.4, 80_000); // for the ship, and the station
  const layer = () => {
    const t = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true });
    t.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType);
    return t;
  };
  const [first, second] = [layer(), layer()]; // (both alike, so that a shader for one does for the other)
  // The air, at half size: the light it adds and how far off its pixel's ray ends (km), and what it lets through.
  const thin = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, count: 2 });
  for (const t of thin.textures) t.minFilter = t.magFilter = THREE.NearestFilter;
  const thinSize = uniform(new THREE.Vector2(4, 4));
  const ground = new THREE.Scene();
  const hangar = new THREE.Scene(); // the ship's own scene, and its light
  const key = new THREE.DirectionalLight(0xffffff, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 80 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.05;
  const fill = new THREE.HemisphereLight(0x000000, 0x000000, 1);
  hangar.add(key, key.target, fill);
  const cast = createCast(); // the shadow it throws on the ground
  /** How far round the light's target there are shadows, m. */
  function shade(half: number) {
    const { camera: c, mapSize } = key.shadow;
    if (c.right === half) return;
    Object.assign(c, { left: -half, right: half, top: half, bottom: -half, far: 60 + half * 3 });
    c.updateProjectionMatrix();
    mapSize.setScalar(half > 14 ? 2048 : 1024);
    key.shadow.normalBias = half > 20 ? half / 700 : 0.05;
  }

  // A pixel's ray, from the eye's axes; how far off what was drawn there is, km (0: nothing).
  const ray = { tan: uniform(new THREE.Vector2(1, 1)), fwd: uniform(new THREE.Vector3()), right: uniform(new THREE.Vector3()), up: uniform(new THREE.Vector3()) };
  const at = screenUV.mul(2).sub(1);
  const dir = normalize(ray.fwd.add(ray.right.mul(at.x)).sub(ray.up.mul(at.y))).toVar();
  const depth = texture(first.depthTexture!, screenUV).r.toVar();
  const dist = select(depth.greaterThan(1e-12), float(camera.near / 1000).div(depth.max(1e-12)).div(dot(dir, ray.fwd).max(0.05)), float(0)).toVar();

  const FAR = 60_000; // km: as far as half floats go, for the open sky
  const reach = select(dist.greaterThan(0), dist.min(FAR), float(FAR)).toVar();
  // Laid over the picture from the four half-size pixels about each pixel, those as far off as it is counting most: so
  // a ridge keeps its edge against the sky.
  const over = new THREE.QuadMesh(new THREE.NodeMaterial());
  // How deep the ground is, as the ship's own camera reckons it: so that hills hide what is behind them.
  const sunk = depth.mul(-close.near / camera.near).add(1).mul(close.far / (close.far - close.near)).clamp(0, 1);
  (over.material as THREE.NodeMaterial).depthNode = sunk;
  (over.material as THREE.NodeMaterial).fragmentNode = Fn(() => {
    const grid = thinSize;
    const p = screenUV.mul(grid).sub(0.5).toVar();
    const [base, f] = [floor(p).toVar(), fract(p).toVar()];
    const [light, through, sum] = [vec3(0).toVar(), vec3(0).toVar(), float(0).toVar()];
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const uv = base.add(vec2(i, j)).add(0.5).div(grid).toVar();
      const l = texture(thin.textures[0], uv).level(float(0)).toVar();
      const w = (i ? f.x : f.x.oneMinus()).mul(j ? f.y : f.y.oneMinus()).add(0.02).div(l.a.sub(reach).abs().div(reach.min(l.a).add(0.05)).mul(24).add(0.05)).toVar();
      light.addAssign(l.rgb.mul(w));
      through.addAssign(texture(thin.textures[1], uv).level(float(0)).rgb.mul(w));
      sum.addAssign(w);
    }
    return vec4(texture(first.texture, screenUV).rgb.mul(through.div(sum)).add(light.div(sum)), 1);
  })();

  // The same where there is no air to lay over it.
  const bare = new THREE.QuadMesh(new THREE.NodeMaterial());
  Object.assign(bare.material, { fragmentNode: texture(first.texture, screenUV), depthNode: sunk });

  // Light bent on its way here: drawn from one target into the other.
  const mouth = createMouth();
  /** Where in the picture the way `d` is, and (z) whether it is in it. */
  const spot = (d: THREE.Node<'vec3'>) => {
    const z = dot(d, ray.fwd).toVar();
    const p = vec2(dot(d, ray.right).div(ray.tan.x.mul(ray.tan.x)), dot(d, ray.up).negate().div(ray.tan.y.mul(ray.tan.y))).div(z.max(1e-3)).toVar();
    return vec3(p.mul(0.5).add(0.5), select(z.greaterThan(0.01).and(p.x.abs().lessThan(0.995)).and(p.y.abs().lessThan(0.995)), float(1), float(0))) as unknown as THREE.Node<'vec3'>;
  };
  const bent = [first, second].map((t) => {
    const m = new THREE.NodeMaterial();
    m.fragmentNode = Fn(() => vec4(mouth.node(dir, t.texture, screenUV, spot), 1))();
    return new THREE.QuadMesh(m);
  });

  // A black hole: everything round it, bent. Made when the first one is come to.
  let lens: { view: HoleView; pass: THREE.QuadMesh; of: string; sky: THREE.CubeTexture | null } | null = null;
  /** The sky it bends, taken once for each. */
  function bend(shot: Shot) {
    const hole = lensing(near?.body);
    if (!hole || shot.bare) return;
    if (!lens) {
      const view = createHole(dir);
      const m = new THREE.NodeMaterial();
      m.fragmentNode = vec4(view.node, 1);
      m.depthTest = m.depthWrite = false;
      lens = { view, pass: new THREE.QuadMesh(m), of: '', sky: null };
    }
    const of = `${near!.body.id} ${here.x}`;
    if (lens.of === of) return;
    lens.of = of;
    lens.sky?.dispose();
    lens.sky = around({ ...shot, bare: true }, 1280);
    lens.view.sky.value = lens.sky;
  }

  // The end of the chain.
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  const last = texture(second.texture, screenUV);
  const glow = bloom(vec4(last.rgb.min(60).mul(smoothstep(1.4, 9, last.rgb.dot(vec3(0.3, 0.5, 0.2)))), 1) as never, 0.34, 0.62, 0);
  glow.setResolutionScale(0.25);
  const veil = uniform(0); // cloud, over everything (passing between the drive and here), and its colour
  const cloud = uniform(new THREE.Vector3(0.93, 0.93, 0.93));
  const seen = renderOutput(vec4(last.rgb.add(glow.rgb), 1));
  const corner = smoothstep(0.35, 0.9, screenUV.sub(0.5).length()).mul(0.24).oneMinus();
  pipeline.outputNode = vec4(mix((fxaa(seen as never) as unknown as THREE.Node<'vec4'>).rgb.mul(corner), cloud, veil), 1);

  // How bright the picture is: drawn very small and read back a few times a second, for the eye to get used to.
  const small = new THREE.RenderTarget(32, 18, { type: THREE.HalfFloatType, depthBuffer: false });
  const least = new THREE.QuadMesh(new THREE.NodeMaterial());
  (least.material as THREE.NodeMaterial).fragmentNode = Fn(() => {
    const sum = vec3(0).toVar();
    for (let k = 0; k < 9; k++) sum.addAssign(last.sample(screenUV.add(vec2(((k % 3) - 1) / 96, (Math.floor(k / 3) - 1) / 54))).rgb.min(40));
    return vec4(sum.div(9), 1);
  })();
  let asked = 0;
  let bright = 1;
  const half = THREE.DataUtils.fromHalfFloat;
  function measure(now: boolean) {
    if (asked++ % 9 && !now) return;
    renderer.setRenderTarget(small);
    least.render(renderer);
    void renderer.readRenderTargetPixelsAsync(small, 0, 0, 32, 18).then((px) => {
      const n = px.length >> 2;
      const f = (v: number) => (px instanceof Uint16Array ? half(v) : v);
      const l = Array.from({ length: n }, (_, k) => 0.3 * f(px[k * 4]) + 0.55 * f(px[k * 4 + 1]) + 0.15 * f(px[k * 4 + 2])).sort((a, b) => b - a);
      const top = l.slice(2, 14).reduce((a, b) => a + b, 0) / 12;
      const mid = l.slice(14, 140).reduce((a, b) => a + b, 0) / 126;
      bright = Math.min(top, 7) * 0.42 + mid * 0.58;
    }, () => undefined);
  }

  // ---------- the world the ship is at

  let near: Near | null = null;
  const ready = new Map<string, Promise<Near>>();
  let home: Promise<{ view: HomeView; dem: NonNullable<Dem['home']> }> | null = null;
  const country = () =>
    (home ??= (async () => {
      const [a, b, c, bin] = await Promise.all([loadFlat('home0'), loadFlat('home1'), loadFlat('india'), loadHeights('home')]);
      for (const t of [a, b, c]) t.wrapS = THREE.ClampToEdgeWrapping;
      const { up, east, north } = compass(SITE.lon, SITE.lat);
      const sizes = [24_000, 160_000]; // art-src/space/home.mjs
      const half = bin.length / 2;
      return { view: { up, east, north, sizes, near: a, far: b, beyond: c }, dem: { up: up.toArray(), east: east.toArray(), north: north.toArray(), sizes, grids: [bin.slice(0, half), bin.slice(half)] } };
    })());

  /** Make world `b` ready to be seen from near by. */
  function prepare(b: Body): Promise<Near> {
    let p = ready.get(b.id);
    if (!p) ready.set(b.id, (p = (async () => {
      const { skin } = b;
      const deck = b.air?.haze.deck?.map ?? (skin.gas ? skin.map : undefined);
      const [map, clouds, night, all, own] = await Promise.all([
        skin.map && !skin.gas ? cubeOf(renderer, skin.map) : undefined,
        deck === 'bands' ? bandsOf(renderer, b) : deck ? cubeOf(renderer, deck, b.id !== 'earth') : undefined,
        b.id === 'earth' ? cubeOf(renderer, 'earthnight') : undefined,
        skin.dem ? loadHeights(skin.dem) : undefined,
        b.id === 'earth' ? country() : undefined,
      ]);
      const air = b.air ? createAir(renderer, b, clouds, ringMap) : null;
      const dem = { all, home: own?.dem };
      const land = skin.gas ? null : makeGround(b, dem);
      const spot = {} as Spot;
      const globe = skin.gas ? null : createGlobe(b, dem, air, { map, night, home: own?.view }, cast, detail, webgl);
      let haze: THREE.QuadMesh | null = null;
      if (air) {
        const m = new THREE.NodeMaterial();
        const kept = property('vec3', 'kept'); // the second picture, left here by the working out of the first
        const added = Fn(() => {
          const a = air.along(dir, dist);
          kept.assign(a.through);
          return vec4(a.light, reach);
        })();
        m.fragmentNode = outputStruct(added, vec4(kept, 1)) as never;
        haze = new THREE.QuadMesh(m);
      }
      return { body: b, air, globe, haze, ground: (up) => (land ? land.at(up.x, up.y, up.z, 2, spot).h : 0), floor: land && makeFloor(b, land), wet: (up) => !!land && land.at(up.x, up.y, up.z, 60, spot).sea > 0.4 };
    })()));
    return p;
  }
  /** Go near `b`: what was near before is let go. */
  async function approach(b: Body) {
    const next = await prepare(b);
    if (near === next) return;
    if (near?.globe) ground.remove(near.globe.group);
    near = next;
    if (near.globe) ground.add(near.globe.group);
    for (const [id, p] of ready) {
      if (id === b.id || id === 'earth') continue; // the way home stays warm
      ready.delete(id);
      void p.then((o) => (o.globe?.dispose(), o.air?.dispose()));
    }
  }

  const ringed = new Map<string, Rings>();
  const front = new THREE.Scene(); // rings on this side of the world the ship is at: over its air

  // ---------- a frame

  const [rel, way, tmp, fromShip] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const [q, qi] = [new THREE.Quaternion(), new THREE.Quaternion()];
  const [m4, shift] = [new THREE.Matrix4(), new THREE.Matrix4()];
  const size = new THREE.Vector2();
  const eyeOwn = new THREE.Vector3();
  const light = new THREE.Vector3(SUNLIGHT, SUNLIGHT * 0.97, SUNLIGHT * 0.93);
  let exposure = 0.5;
  // The light that fell on the ship in the last picture: where its box stood, and the way from there into its map.
  const shone = { on: false, target: new THREE.Vector3(), matrix: new THREE.Matrix4() };
  let laid = false; // the picture's depth is as the ship's camera has it

  /** Everything but the ship, as bright as it is, `w` by `h`: the target it ended up in. */
  function paint(shot: Shot, w: number, h: number): THREE.RenderTarget {
    size.set(w, h);
    if (first.width !== size.x || first.height !== size.y) {
      for (const t of [first, second]) t.setSize(size.x, size.y);
      thin.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
      thinSize.value.set(thin.width, thin.height);
    }
    for (const c of [camera, close]) {
      c.fov = shot.fov;
      c.aspect = size.x / size.y;
      c.quaternion.copy(shot.turn);
      c.updateProjectionMatrix();
      c.updateMatrixWorld(true);
    }
    const tan = Math.tan((shot.fov * Math.PI) / 360);
    ray.fwd.value.set(0, 0, -1).applyQuaternion(shot.turn);
    ray.right.value.set(tan * camera.aspect, 0, 0).applyQuaternion(shot.turn);
    ray.up.value.set(0, tan, 0).applyQuaternion(shot.turn);
    const px = size.y / 2 / tan; // pixels to a radian
    sky.px.value = px;
    const toSun = shot.eye.length();
    const far = toSun / AU;

    // The sky: the sun and every world but the near one, farthest first.
    const list: { d: number; o: THREE.Object3D }[] = [];
    front.clear();
    for (const r of ringed.values()) r.behind.visible = r.before.visible = r.field.visible = false;
    const specks: Parameters<typeof sky.points>[0] = [];
    way.copy(shot.eye).multiplyScalar(-1 / toSun);
    const core = (shot.nova?.face ?? star.radius) / toSun; // radians, near enough
    const wide = Math.max(core * 9, 60 / px);
    sun.mesh.visible = !lensing(star);
    sun.mesh.position.copy(way).multiplyScalar(1e6);
    sun.mesh.quaternion.copy(shot.turn);
    sun.mesh.scale.setScalar(wide * 1e6);
    sun.U.core.value = Math.max(core, 1.2 / px) / wide;
    sun.U.grain.value = Math.min(1, Math.max(0, (core * px - 30) / 200));
    sun.U.power.value = 90 / (1 + 55 * Math.min(1, Math.max(0, core * 12 - 0.06))); // near by, as through dark glass
    if (shot.nova) {
      const [red, green, blue] = starTone(shot.nova.warm);
      sun.U.tone.value.set(red ** 1.2, green ** 1.2, blue ** 1.2);
      sun.U.power.value = 90 * Math.min(1.6, Math.max(shot.nova.t ? 0.05 : 1.1, shot.nova.here ** 0.3));
    }
    list.push({ d: toSun, o: sun.mesh });
    wreck.calm.visible = !!left && !shot.nova;
    wreck.mesh.visible = !!shot.nova?.wide;
    if (shot.nova) {
      wreck.U.eye.value.copy(shot.eye).divideScalar(Math.max(1, shot.nova.wide));
      wreck.U.gain.value = Math.min(1, shot.nova.t / 2.5e7) * 0.55;
      wreck.U.seed.value = shot.nova.seed;
      wreck.U.young.value = Math.exp(-shot.nova.t / 6e7) * 1.6;
    }
    const pulse = near?.body.hole?.pulse;
    beams.mesh.visible = !!pulse;
    if (pulse) {
      const { U } = beams;
      const lean = (pulse.lean * Math.PI) / 180;
      U.star.value.copy(shot.eye).multiplyScalar(-1e-6);
      U.axis.value.set(0, 1, 0).applyQuaternion(turned(near!.body, shot.t, q));
      magnetAt(U.axis.value, lean, shot.t / pulse.every, U.magnet.value);
      U.lean.value = lean;
      // Seen as turning while it does so no more than about twice a second; faster it would only flicker, and flicker harms.
      U.blur.value = THREE.MathUtils.smoothstep((shot.pace ?? 1) / pulse.every, 1.1, 2.4);
      const off = Math.acos(Math.min(1, Math.abs(way.dot(U.magnet.value)))) / WIDE;
      const swept = Math.exp(-off * off) * (1 - U.blur.value);
      U.flash.value = swept * 0.16;
      sun.U.power.value *= 1 + 5 * swept;
    }
    for (const b of bodies) {
      const made = balls.get(b.id);
      if (made) made.mesh.visible = false;
      if (b === star) continue;
      place(b, shot.t, rel);
      if (b.rings && b.rings[1] / tmp.copy(rel).sub(shot.eye).length() > 2 / px) {
        let r = ringed.get(b.id);
        if (!r) {
          ringed.set(b.id, (r = createRings(b, ringMap, webgl)));
          sky.scene.add(r.behind);
          ground.add(r.field);
        }
        const d = tmp.length();
        r.behind.visible = r.before.visible = true;
        r.set(tmp, turned(b, shot.t, q), way.copy(rel).normalize().negate(), light, shot.ice?.of === b ? shot.ice : undefined, shot.ship && fromShip.copy(shot.ship.at).sub(shot.eye));
        list.push({ d: d * 1.0001, o: r.behind });
        // The near half goes over the planet: over its ball, or over the air it is drawn with.
        if (b === near?.body) front.add(r.before);
        else {
          sky.scene.add(r.before);
          list.push({ d: d * 0.9999, o: r.before });
        }
      }
      if (b === near?.body) continue;
      const lit = rel.length();
      tmp.copy(rel).normalize(); // from the sun
      rel.sub(shot.eye);
      const d = rel.length();
      const across = (b.radius / d) * px;
      if (b.built && shot.beside) continue;
      if (across < 1.3 || b.built) {
        // As bright as its size, its shade and how much of it is lit make it.
        const phase = (1 - tmp.dot(way.copy(rel).divideScalar(d))) / 2;
        const shine = 0.3 * (0.03 + phase * phase) * (b.radius / AU) ** 2 * (AU / lit) ** 2 * (AU / d) ** 2 * 10 ** (0.4 * 26.74);
        if (shine > 1e-4) specks.push({ way: way.clone(), shine: Math.min(60, shine), tone: b.skin.tones[1].map((c) => c / Math.max(...b.skin.tones[1])) as [number, number, number] });
        continue;
      }
      if (made === undefined) {
        balls.set(b.id, null);
        void (b.air?.haze.deck?.map === 'bands' ? bandsOf(renderer, b) : b.skin.map ? cubeOf(renderer, b.air?.haze.deck?.map && b.id !== 'earth' ? b.air.haze.deck.map : b.skin.map) : Promise.resolve(null)).catch(() => null).then((map) => {
          const ball = createBall(b, map, ringMap);
          balls.set(b.id, ball);
          sky.scene.add(ball.mesh);
        });
      }
      if (!made) continue;
      turned(b, shot.t, q);
      qi.copy(q).invert();
      made.mesh.visible = true;
      made.mesh.position.copy(rel).multiplyScalar(1 / d); // at 1, as wide as it looks
      made.mesh.scale.setScalar(b.radius / d);
      made.mesh.quaternion.copy(q);
      made.U.sun.value.copy(tmp).negate().applyQuaternion(qi);
      made.U.eye.value.copy(rel).multiplyScalar(-1 / d).applyQuaternion(qi);
      made.U.light.value.copy(light);
      list.push({ d, o: made.mesh });
    }
    list.sort((a, b) => b.d - a.d).forEach(({ o }, k) => (o.renderOrder = k));
    sky.points(specks);
    const open = Math.min(9, 1.4 * far ** 0.55); // the darker the day, the wider the eye
    const dark = near?.body.hole; // by one that gives no light the stars are all there is
    const eased = shot.nova ? 2.6 : dark ? (dark.disk || dark.pulse ? 2.4 : 9) : open;
    sky.gain.value = eased * 1.5;
    sky.haze.value = eased * (foreign?.glow ?? 1);

    // The near world.
    if (near) {
      const b = near.body;
      place(b, shot.t, rel).sub(shot.eye); // its middle, from the eye
      turned(b, shot.t, q);
      qi.copy(q).invert();
      eyeOwn.copy(rel).negate().applyQuaternion(qi);
      const h = eyeOwn.length() - b.radius;
      way.copy(shot.eye).multiplyScalar(-1 / toSun);
      const own = m4.makeRotationFromQuaternion(qi);
      if (near.air) {
        const { U } = near.air;
        U.eye.value.copy(rel).multiplyScalar(-1 / 1000);
        U.h.value = h / 1000;
        U.sun.value.copy(way);
        U.light.value.copy(light);
        U.turn.value.setFromMatrix4(own);
        U.lost.value = shot.cloud;
      }
      if (near.globe) {
        const { group, U } = near.globe;
        group.position.copy(rel);
        group.quaternion.copy(q);
        U.sun.value.copy(way).applyQuaternion(qi);
        U.light.value.copy(light);
        U.toOwn.value.setFromMatrix4(m4.makeRotationFromQuaternion(qi.multiply(shot.turn)));
        qi.copy(q).invert();
        const { camera: c, map, mapSize } = key.shadow;
        cast.on.value = shone.on && map?.depthTexture && h < 4000 ? 1 : 0;
        if (cast.on.value) {
          cast.map.value = map!.depthTexture!;
          // Things move with the light's box, near enough, from one picture to the next.
          cast.to.value.copy(shone.matrix).multiply(shift.makeTranslation(tmp.copy(shone.target).sub(key.target.position))).multiply(camera.matrixWorld);
          cast.deep.value.set((key.position.distanceTo(key.target.position) - c.near) / (c.far - c.near), c.far - c.near, 1 / (c.right - c.left), 1.6 / mapSize.x);
        }
        U.glow.value.set(0.5, 0.72, 1).multiplyScalar((shot.fire?.hard ?? 0) * 160);
        if (shot.fire) U.fire.value.copy(shot.fire.at).sub(shot.eye).applyQuaternion(qi);
        if (shot.lamps) {
          U.lamp.value.copy(shot.lamps.at).sub(shot.eye).applyQuaternion(qi);
          U.beam.value.copy(shot.lamps.way).applyQuaternion(qi);
        } else U.beam.value.set(0, 0, 0);
        near.globe.update(eyeOwn);
      }
    }

    const tone = renderer.toneMapping;
    const clear = renderer.autoClear;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(first);
    renderer.setClearDepth(0);
    renderer.setClearColor(0x000000, 1);
    renderer.autoClear = true;
    const hole = shot.bare ? undefined : lensing(near?.body);
    if (hole && lens) {
      const b = near!.body;
      const m = b.gm / 299_792_458 ** 2;
      const at = holeOf(eyeOwn).map((c) => c / m) as [number, number, number];
      lens.view.set({ spin: hole.spin, at, v: shot.fall?.v ?? [0, 0, 0], own: q, time: shot.fall?.time ?? 0, disk: hole.disk });
      lens.pass.render(renderer);
    } else renderer.render(sky.scene, camera);
    renderer.autoClear = false;
    if ((near && !hole) || shot.ice) renderer.render(ground, camera);
    renderer.setClearDepth(1);
    if (near?.haze) {
      renderer.setRenderTarget(thin);
      near.haze.render(renderer);
    }
    laid = !!near?.haze || (!!near?.globe && !!shot.ship && eyeOwn.length() < near.body.radius + 40_000);
    let top = laid ? second : first;
    if (laid) {
      renderer.setRenderTarget(second);
      renderer.autoClear = true;
      (near!.haze ? over : bare).render(renderer);
      renderer.autoClear = false;
    }
    if (front.children.length) {
      renderer.setRenderTarget(top);
      renderer.render(front, camera);
    }
    if (shot.mouth) {
      const { from, l, size: wide, across } = shot.mouth;
      mouth.U.from.value.copy(from);
      mouth.U.l.value = l;
      mouth.U.size.value = Math.max(wide, 1e-3);
      mouth.U.across.value.setFromMatrix4(m4.makeRotationFromQuaternion(across));
      ray.tan.value.set(tan * camera.aspect, tan);
      const next = top === second ? first : second;
      const pass = top === second ? bent[1] : bent[0];
      renderer.setRenderTarget(next);
      renderer.autoClear = true;
      pass.render(renderer);
      renderer.autoClear = false;
      top = next;
      laid = false;
    }
    renderer.autoClear = clear;
    renderer.toneMapping = tone;
    return top;
  }

  function draw(shot: Shot, dt = 0) {
    bend(shot);
    if (shot.exposure) exposure = shot.exposure;
    else {
      const want = Math.min(star.hole ? 2.2 : 2.6 - 2.15 * THREE.MathUtils.smoothstep(star.radius / shot.eye.length(), 0.02, 0.09), Math.max(0.13, (0.62 / (bright + 0.2)) * (1 - 0.32 * THREE.MathUtils.smoothstep(bright, 1.2, 3))));
      exposure *= Math.exp(Math.max(-2.4 * dt, Math.min(1.1 * dt, Math.log(want / exposure))));
    }
    renderer.toneMappingExposure = exposure;
    renderer.getDrawingBufferSize(size);
    const top = paint(shot, size.x, size.y);
    const tone = renderer.toneMapping;
    const clear = renderer.autoClear;
    renderer.toneMapping = THREE.NoToneMapping;
    if (shot.ship || shot.beside) {
      renderer.setRenderTarget(top);
      renderer.autoClear = false;
      renderer.setClearDepth(1);
      if (!laid) renderer.clearDepth();
      renderer.render(hangar, close);
      shone.target.copy(key.target.position);
      shone.matrix.copy(key.shadow.matrix);
    }
    shone.on = !!shot.ship;
    last.value = top.texture;
    if (!shot.exposure) measure(!dt); // (a picture that only makes things ready has no time to it)
    renderer.setRenderTarget(null);
    renderer.autoClear = clear;
    renderer.toneMapping = tone;
    pipeline.render();
  }

  let plain: { to: THREE.RenderTarget; eye: THREE.PerspectiveCamera } | null = null;
  /** Another scene altogether, from (0, 0, 0): `show` false only makes it ready. */
  function other(scene: THREE.Scene, turn: THREE.Quaternion, fov: number, light: number, show = true) {
    plain ??= { to: new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true, samples: 4 }), eye: new THREE.PerspectiveCamera(60, 1, 0.05, 80) };
    const { to, eye } = plain;
    renderer.getDrawingBufferSize(size);
    if (to.width !== size.x || to.height !== size.y) to.setSize(size.x, size.y);
    eye.fov = fov;
    eye.aspect = size.x / size.y;
    eye.quaternion.copy(turn);
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld(true);
    renderer.toneMappingExposure = light;
    const tone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearDepth(1);
    renderer.setRenderTarget(to);
    renderer.render(scene, eye);
    renderer.setRenderTarget(null);
    renderer.toneMapping = tone;
    if (!show) return;
    last.value = to.texture;
    pipeline.render();
  }

  /** All there is round the eye, `side` px to a quarter of the way round: for light that does not come straight. The caller lets go of it (`dispose`). */
  function around(shot: Shot, side = 1024): THREE.CubeTexture {
    bend(shot);
    const ways = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((v) => {
      const f = new THREE.Vector3(...v);
      const u = f.y ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
      return { f, u, r: f.clone().cross(u) };
    });
    const paper = new THREE.NodeMaterial();
    const copy = new THREE.QuadMesh(paper);
    const from = texture(first.texture, screenUV);
    paper.fragmentNode = from;
    const faces = ways.map(({ f, u, r }) => {
      const face = new THREE.RenderTarget(side, side, { type: THREE.HalfFloatType, depthBuffer: false });
      const turn = new THREE.Quaternion().setFromRotationMatrix(m4.makeBasis(r, u, f.clone().negate()));
      const { ship: _ship, mouth: _mouth, ...rest } = shot;
      from.value = paint({ ...rest, turn, fov: 90 }, side, side).texture;
      const tone = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(face);
      copy.render(renderer);
      renderer.toneMapping = tone;
      return face;
    });
    const d = positionWorld.normalize().toVar();
    const seen = ways.map((way, k) => {
      const [f, u, r] = [way.f, way.u, way.r].map((v) => vec3(v.x, v.y, v.z));
      const z = dot(d, f);
      return texture(faces[k].texture, vec2(dot(d, r).div(z).add(1).div(2), dot(d, u).div(z).oneMinus().div(2))).level(float(0)).rgb;
    });
    const a = d.abs().toVar();
    const pick = select(a.x.greaterThanEqual(a.y).and(a.x.greaterThanEqual(a.z)), select(d.x.greaterThan(0), seen[0], seen[1]), select(a.y.greaterThanEqual(a.z), select(d.y.greaterThan(0), seen[2], seen[3]), select(d.z.greaterThan(0), seen[4], seen[5])));
    renderer.setRenderTarget(null);
    const cube = bake(renderer, pick, side);
    for (const f of faces) f.dispose();
    paper.dispose();
    return cube;
  }

  /** Do something (take its picture) as if the ship were at another star, with `by` near. */
  function beyond(to: Pick<System, 'bodies' | 'at' | 'sky' | 'wreck'>, by: Near, then: () => void) {
    const was = { bodies, star, near, at: here.clone(), sky: foreign, left };
    const own = near?.globe;
    if (own) ground.remove(own.group);
    if (by.globe) ground.add(by.globe.group);
    near = by;
    look(to.bodies, to.at, to.sky, to.wreck);
    then();
    if (by.globe) ground.remove(by.globe.group);
    if (own) ground.add(own.group);
    near = was.near;
    look(was.bodies, was.at, was.sky, was.left);
  }
  // Galaxies near enough to have a shape are painted into the sky, once for each place come to; the last two are kept.
  let whirl: Whirl | null = null;
  const kept: { isle: object; cube: THREE.CubeTexture; have: number[]; crowd: Float32Array }[] = [];
  function paintedFor(at: THREE.Vector3, sky: System['sky']) {
    if (!sky?.isle || !galaxies) return null;
    const isle = sky.isle;
    let p = kept.find((o) => o.isle === isle);
    if (p) return p;
    whirl ??= createWhirl(renderer);
    const eye = at.clone().divideScalar(1e6);
    const wide: [number, number][] = [];
    for (let k = OURS; k < galaxies.count; k++) {
      const looks = (k === OURS ? 15.5 : galaxies.wide[k]) / 1000 / whereIs(galaxies, k, tmp).sub(eye).length();
      if (k !== isle.k && looks > 0.045) wide.push([k, looks]);
    }
    const have = [isle.k, ...wide.sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k)];
    const g = galaxies;
    const cube = whirl.paint(have.map((k) => ({ shape: shapeOf(g, k), eye: k === isle.k ? isle.at : eye.clone().sub(whereIs(g, k)).multiplyScalar(1000) })));
    p = { isle, cube, have, crowd: crowd(shapeOf(g, isle.k), 24_000) };
    kept.push(p);
    if (kept.length > 2) kept.shift()!.cube.dispose();
    return p;
  }
  const here = new THREE.Vector3();
  let foreign: System['sky'];
  let left: System['wreck'];
  function look(list: Iterable<Body>, from: THREE.Vector3, other?: System['sky'], ruin?: System['wreck']) {
    foreign = other;
    left = ruin;
    if (ruin) {
      let r = ruins.find((o) => o.of === ruin);
      if (!r) {
        wreck.U.eye.value.set(0.004, 0.01, 0);
        [wreck.U.gain.value, wreck.U.seed.value, wreck.U.young.value] = [ruin.gain * 0.55, ruin.seed, 0];
        ruins.push((r = { of: ruin, cube: wreck.bake(renderer) }));
        if (ruins.length > 2) ruins.shift()!.cube.dispose();
      }
      wreck.still.value = r.cube;
    }
    for (const b of bodies) {
      const ball = balls.get(b.id);
      if (ball) ball.mesh.visible = false;
    }
    bodies = list;
    here.copy(from);
    for (const b of list) if (!b.of) star = b;
    const tone = starTone(lensing(star) ? (star.hole!.disk?.heat ?? 5000) : (star.hot ?? 5772));
    light.set(tone[0] ** 0.55, tone[1] ** 0.55, tone[2] ** 0.55).multiplyScalar(SUNLIGHT); // the eye gets used to a red sun
    if (star.id === 'sun') light.set(SUNLIGHT, SUNLIGHT * 0.97, SUNLIGHT * 0.93);
    sun.U.tone.value.set(tone[0] ** 1.5, tone[1] ** 1.5, tone[2] ** 1.5); // (paint changes it while the star blows up)
    sun.U.seed.value = (star.radius / 1e7) % 97;
    sky.from({ at: from, sky: other, galaxies, painted: paintedFor(from, other) }, 0.02);
  }

  return {
    beyond,
    /** Everything round another star: its worlds, and where it stands, parsecs from the Sun. */
    system({ bodies: list, at: from, sky: other, wreck: ruin }: Pick<System, 'bodies' | 'at' | 'sky' | 'wreck'>) {
      if (bodies !== list) {
        // What was drawn for the other star's worlds is let go; the Sun's own stay.
        const kept = new Set([...list].map((b) => b.id));
        const gone = [...bodies].filter((b) => !kept.has(b.id) && !BODIES.has(b.id));
        for (const b of gone) {
          const ball = balls.get(b.id);
          balls.delete(b.id);
          if (!ball) continue;
          sky.scene.remove(ball.mesh);
          (ball.mesh.material as THREE.Material).dispose();
        }
        forget(gone);
      }
      look(list, from, other, ruin);
    },
    get exposure() {
      return exposure;
    },
    stars, galaxies: others, draw, other, around, mouth, approach, prepare, hangar, key, fill, shade, cast, sky, camera, veil, cloud, glow, webgl,
    /** m to the ground at a pixel, along the way the eye looks. */
    behind: float(camera.near).div(depth.max(1e-12)),
    /** Make the shaders for something that is to join the ship's scene, without holding a frame up. */
    warm(o: THREE.Object3D) {
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(second);
      const made = renderer.compileAsync(o, close, hangar);
      renderer.setRenderTarget(was);
      return made;
    },
    scenes: [sky.scene, ground, front, hangar],
    /** How much of what the last picture wanted is still on its way: squares of ground, other worlds' pictures. */
    get coming() {
      return (near?.globe?.coming ?? 0) + [...balls.values()].filter((b) => !b).length;
    },
    /** Go on asking for those squares, between two pictures. */
    fetch: () => near?.globe?.update(eyeOwn),
    get near() {
      return near;
    },
    body,
  };
}
export type Stage = Awaited<ReturnType<typeof createStage>>;
