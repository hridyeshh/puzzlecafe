import * as THREE from 'three/webgpu';
import { cdl, luminance, max, mrt, normalView, output, pass, renderOutput, screenUV, smoothstep, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { createAudio } from './audio.ts';
import { createAutodrive } from './autodrive.ts';
import { createDeep } from './deep.ts';
import { calls, createBirds } from './birds.ts';
import { createBirdView } from './birdview.ts';
import { type CarName, GARAGE, PAINTS, createCarModel, createFlames, loadCar, turnWheels } from './car.ts';
import { LEVELS, type Level, createChase } from './chase.ts';
import { createDaylight, night, smog, smogDay, smogNight } from './daylight.ts';
import { createEcho } from '../pafe/echo.ts';
import { KNOBS, type Mode, createFidelity } from '../pafe/fidelity.ts';
import { createGarage } from './garage.ts';
import { createHud, createPanel } from './hud.ts';
import { createMap } from './map.ts';
import { regrade, tone } from './grade.ts';
import { createMirror, mirrorable } from './mirror.ts';
import { createOcean } from './ocean.ts';
import { createShaders } from './shaders.ts';
import { Shafts } from './shafts.ts';
import { createPoliceView } from './police.ts';
import { createStory } from './story.ts';
import { createTouch } from './touch.ts';
import { createTrackView } from './track.ts';
import { createAirportView } from './airportview.ts';
import { type LaunchView, createLaunchView } from './launchview.ts';
import { shelvesOf } from './journal.ts';
import { createVoyage } from './voyage.ts';
import { launchStart } from './world/launch.ts';
import { found, todaysDrive } from './today.ts';
import { type Kind, stamp } from './travel.ts';
import { dayKey } from './progress.ts';
import { createCar, createWorld, keyedSteer, type Intent } from './physics.ts';
import { type CityModels, createCityView, loadCityModels, setCityLook } from './city.ts';
import { createCorn } from './corn.ts';
import { type Loose, createTrail } from './trail.ts';
import { createFlies } from './flies.ts';
import { createDrone } from './drone.ts';
import { createDroneView } from './droneview.ts';
import { createCover } from './cover.ts';
import { createGrass, newGround } from './grass.ts';
import { loadGround } from './groundmaps.ts';
import { foliageReady, takePictures } from './plants.ts';
import { type Strip, createPlanes } from './planes.ts';
import { createPlaneView, loadJet } from './planeview.ts';
import { createBalloons } from './balloons.ts';
import { createBalloonView } from './balloonview.ts';
import { createTrain } from './train.ts';
import { createRailView } from './railview.ts';
import { createFairView } from './fairview.ts';
import type { Fair } from './world/villages.ts';
import { ISLAND_X, loadModels } from './props.ts';
import { createStreaming, paving, townAt } from './streaming.ts';
import { indoors } from './tunnelview.ts';
import { CHUNK } from './world/chunk.ts';
import { LAMPS, newLay } from './world/earthworks.ts';
import { railAt } from './world/railway.ts';
import { RUNWAY, airportAt, airportFrame, airportStart, planeRound } from './world/airport.ts';
import type { Cornfield } from './world/corn.ts';
import { type City, sunk, themeOf } from './world/cities.ts';
import { EARTH, laneOf } from './world/roads.ts';
import { cover as cloud, createWeather, damp, dust, mirage, mist, riverRise, snow, vale, valeFloor, wet, winter } from './weather.ts';
import { newSample } from './world/fields.ts';
import { newFlow } from './world/rivers.ts';
import { BIOMES, type Biome, SIGHTS, type Sight, biomeAt, cityStart, findPlace, findSight, isleStart, regionAt, roadNear, skywayStart, wonderStart } from './world/places.ts';
import { ISLES, type Isle, ROOFED, TUBE } from './world/isles.ts';
import { WONDERS } from './world/wonders.ts';
import { SIGHT as ISLE_SIGHT, along, createIsleView, cuttings } from './isleview.ts';
import { directions, progress } from './world/route.ts';
import { type Site, type Track, createLaps } from './world/tracks.ts';
import { makeWorld } from './world/world.ts';

const params = new URLSearchParams(location.search);
const SEED = Number(params.get('seed') ?? 1);
// Quality: ?q=low|medium|high, else the tier picked on the landing page, else the one the first drive's benchmark
// settled on (see adapt), else medium on computers and low on phones and tablets (no mouse or trackpad). Low on a
// phone keeps fewer tiles, for the memory iOS Safari allows a page. High adds ambient occlusion.
const touch = !matchMedia('(any-pointer: fine)').matches;
const PRESETS = {
  low: { dpr: 1, shadows: 0, far: touch ? 5 : 6, ao: false },
  medium: { dpr: 1.5, shadows: 2048, far: 7, ao: false }, // 7 chunks (~1.9 km, fog beyond): 225 tiles, not 9's 361
  high: { dpr: 2, shadows: 4096, far: 9, ao: true },
};
type Tier = keyof typeof PRESETS;
const asked = params.get('q') ?? kept('puzzlecafe.q');
const settled = kept('puzzlecafe.qauto'); // what the first drive's benchmark settled on: only ever a step down
const pickedTier = (asked ?? (settled === 'low' || settled === 'medium' ? settled : '')) as Tier;
const tier: Tier = pickedTier in PRESETS ? pickedTier : touch ? 'low' : 'medium';
const quality = PRESETS[tier];
// Continue your drive (?continue): where, when and in what the last one left off.
let saved: { x?: number; z?: number; h?: number; yaw?: number; t?: number; season?: string; car?: string; fuel?: number } = {};
try {
  if (params.has('continue')) saved = JSON.parse(kept('puzzlecafe.save') || '{}') ?? {};
} catch {
  // not a save: start afresh
}
if (touch) document.body.classList.add('touch');
const REBASE = 1024; // m the car may get from the origin before the world shifts back under it
const DT = 1 / 60; // fixed physics step

// The main thread keeps its own world for heights, autodrive and the map; workers build the tiles.
const world = makeWorld(SEED);
// Floating origin: world position of local (0, 0), kept in float64 and a multiple of CHUNK.
// Meshes and physics live in local coordinates so float32 never sees big numbers.
const origin = { x: 0, z: 0 };

// ---------- renderer and scene

// trackTimestamp: GPU timestamp queries, so the fidelity engine sees the GPU's own ms a frame (where the GPU has them).
const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: params.has('webgl'), trackTimestamp: true });
try {
  await renderer.init();
} catch (error) {
  document.body.textContent = 'puzzlecafe needs WebGPU or WebGL 2, and this browser could not start either.';
  throw error;
}
const DPR = Math.min(devicePixelRatio, quality.dpr);
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = quality.shadows > 0 && params.get('shadows') !== '0';
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.3, 5000);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// Time of day: starts late afternoon (?t=hours picks), one game hour every two real minutes (slower around sunrise and
// sunset); the panel steps it.
let hours = Number(params.get('t') ?? saved.t ?? 16.5) % 24;
const daylight = createDaylight(renderer, scene, { shadowSize: quality.shadows || 512, fogFar: (quality.far + 0.5) * CHUNK });
const ocean = createOcean(daylight.seaEnvironment);
// ?weather=clear|cloudy|fog|rain|snow; ?season=spring|summer|autumn|winter (the panel steps both).
const weather = createWeather(scene, params.get('weather'), params.get('season') ?? saved.season ?? null);
scene.add(ocean.mesh);
const undersea = createDeep(scene);
// Render through a pipeline: lights bloom, sun and headlights show in the air (shafts.ts); then, after tone mapping, a
// grade by place, hour and weather (grade.ts) and a soft vignette.
const pipeline = new THREE.RenderPipeline(renderer);
const shaders = createShaders(renderer, scene);
// MSAA: 4 samples on a 1x screen; at 1.5x and up the pixels are fine enough for 2, which costs ~2.5 ms less a frame
// (2880×1620: 86 fps against 71 with the GPU unthrottled).
const occluded = quality.ao && !params.has('noao');
const scenePass = pass(scene, camera, { samples: Number(params.get('msaa') ?? (occluded ? 0 : DPR > 1 ? 2 : 4)) }); // ?msaa= for measuring
let hdr: THREE.Node<'vec4'> = scenePass.getTextureNode('output');
if (occluded) {
  // High: ambient occlusion from the depth and normals of the same pass, at half resolution: corners, eaves and the
  // ground under things darken a little. It cannot read a multisampled depth, so this tier smooths edges with FXAA
  // after the grade instead of MSAA.
  // Smoke and dust blend into the normals as into the picture: three's default writes over them, a puff's clear corners too.
  scenePass.setMRT(mrt({ output, normal: vec4(normalView, output.a) }).setBlendMode('normal', new THREE.BlendMode(THREE.MaterialBlending)));
  const occlusion = ao(scenePass.getTextureNode('depth'), scenePass.getTextureNode('normal'), camera);
  occlusion.resolutionScale = 0.5;
  hdr = vec4(hdr.rgb.mul(occlusion.getTextureNode().r), hdr.a);
}
// What still water and wet roads mirror, drawn first (mirror.ts).
const mirror = createMirror({ renderer, scene, camera, light: daylight.light, samples: scenePass.renderTarget.samples });
// What blooms is what shines by its own light (its share is in the alpha, see daylight.ts's fog), however dim, and the
// very brightest of the rest: the sun, and its glitter on water and chrome.
const shining = max(hdr.a.sub(1).clamp(0, 1), smoothstep(2.2, 5, luminance(hdr.rgb)).mul(0.6));
const glow = bloom(vec4(hdr.rgb.min(12).mul(shining), 1), 0.3, 0.4, 0);
const shafts = new Shafts({ pass: scenePass as unknown as ConstructorParameters<typeof Shafts>[0]['pass'], camera, light: daylight.light, head: () => headlight });
// The bloom's blurs are about a tenth of what the GPU does (2.1 ms of a 19.3 ms frame at half the screen's resolution,
// 1.0 ms at a quarter: night in Prakashi on a 13 MP canvas, 2026-11-12). They run at a quarter or an eighth (the
// fidelity engine's choice), and not at all while the bloom has no strength (the middle of the day): then its last
// pass has left its texture black, and nothing is added.
{
  const passes = glow.updateBefore.bind(glow);
  let black = false; // drawn once with no strength
  glow.updateBefore = (frame) => {
    const off = glow.strength.value <= 0;
    if (off && black) return;
    black = off;
    return passes(frame);
  };
}
pipeline.outputColorTransform = false;
const grade = cdl(renderOutput(vec4(hdr.rgb.add(glow.rgb).add(shafts), 1)), tone.slope, tone.offset, tone.power, tone.saturation);
const graded = (occluded ? fxaa(grade) : grade) as THREE.Node<'vec4'>;
const vignette = (uv: THREE.Node<'vec2'>) => smoothstep(0.35, 0.85, uv.sub(0.5).length()).mul(0.28).oneMinus();
pipeline.outputNode = vec4(graded.rgb.mul(vignette(screenUV)), 1);
// ?pafe=off: the old governor (render scale only); ?pafe=fixed: knobs held, for profiling.
const pafe = params.get('pafe');
const fidelity = createFidelity({
  renderer,
  light: daylight.light,
  glow,
  tier,
  auto: !asked,
  dpr: DPR,
  mode: (pafe === 'off' || pafe === 'fixed' ? pafe : 'on') as Mode,
  fps: params.get('fps'),
  headroom: Number(params.get('headroom')) || undefined,
});
// Every other frame is the last one, moved to where the camera and the car are now (pafe/echo.ts). ?echo=off draws all.
const echo =
  params.get('echo') !== 'off' && (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend
    ? createEcho({ renderer, camera, depth: scenePass.renderTarget.depthTexture!, lens: vignette })
    : null;
/** The drive as it is now, on the screen (and kept, for the echo). */
const render = () => (echo ? echo.draw(() => pipeline.render(), carModel) : pipeline.render());

// ---------- terrain tiles, streamed around the car

const models = Promise.all([loadModels(), loadJet(), loadGround(tier === 'low' ? 512 : 1024), foliageReady.catch(() => undefined)]); // before any tile makes a prop, and the ground's and plants' textures
const physics = await createWorld();
const tiles = createStreaming(scene, physics, origin, SEED, quality.far, (t) => {
  world.landmarks.learn(t.told);
  world.works.learn(t.dug);
});
// Dense grass around the camera (one draw), standing on the full-detail tiles; redone where a tile comes in.
const grass = createGrass(tiles.ground, origin);
// Ferns, stones and flowers, likewise.
const cover = createCover(scene, tiles.ground, origin);
// And the corn of the nearest cornfield, the same way (only drawn near one).
const corn = createCorn(tiles.ground, origin);
const trail = createTrail(); // of dust or spray behind the car
const flies = createFlies(tiles.ground, origin); // butterflies, and fireflies
scene.add(trail.mesh, ...flies.meshes);
let cornfield: Cornfield | null = null;
tiles.landed = (x0, z0, x1, z1) => {
  grass.refresh(x0, z0, x1, z1);
  cover.refresh(x0, z0, x1, z1);
  corn.refresh();
};
scene.add(grass.mesh, corn.mesh, corn.shell, corn.edges);
const facing = new THREE.Vector3();
/** The grass, the ferns and the corn round the camera. */
function plant() {
  camera.getWorldDirection(facing);
  grass.update(camera.position.x, camera.position.z, facing.x, facing.z);
  cover.update(camera.position.x, camera.position.z, facing.x, facing.z);
  corn.update(camera.position.x, camera.position.z, facing.x, facing.z, carModel.position.x, carModel.position.z);
}
// The cities' set pieces (rivers, ghats, landmarks, light-forms; their streets and buildings stream in with the tiles):
// each is built when the car first comes within sight of it, and let go again far behind.
const SIGHT = 6500; // m beyond a city's ring from which its set pieces show
const views = new Map<City, ReturnType<typeof createCityView>>();
let cityModels: Promise<CityModels | null> | null = null; // Prakashi's spire and palace, loaded when first needed
const building = new Set<City>();
async function showCity(c: City) {
  if (views.has(c) || building.has(c)) return;
  building.add(c);
  const models = themeOf(c).old ? await (cityModels ??= loadCityModels().catch(() => null)) : null;
  const view = createCityView(physics, c, world.buildings(c), origin, models);
  view.update(camera, 0);
  scene.add(view.group);
  views.set(c, view);
  building.delete(c);
}
/** The city nearest world (x, z), and how far its ring is (negative inside it). */
function nearestCity(x: number, z: number): [City | null, number] {
  let best: [City | null, number] = [null, Infinity];
  for (const c of world.fields.cities) {
    const d = Math.hypot(x - c.x, z - c.z) - c.ring;
    if (d < best[1]) best = [c, d];
  }
  return best;
}
let city: City | null = null; // the nearest, if in sight: the ground and the buildings are drawn as its
let cityHaze = 0;
/** Draw the ground, the buildings and the haze as the nearest city's; build its set pieces, drop those far behind. */
function lookAround(x: number, z: number) {
  const [c, d] = nearestCity(x, z);
  for (const [o, view] of views) {
    if (Math.hypot(x - o.x, z - o.z) - o.ring < SIGHT + 3000) continue;
    view.dispose();
    views.delete(o);
  }
  if (!c || d > SIGHT) return null;
  if (c !== city) {
    city = c;
    const look = setCityLook(c.kind);
    townAt.value.set(c.x, c.z, c.ring, c.level);
    paving.value.setHex(look.paving);
    smogDay.value.setHex(look.smog[0]);
    smogNight.value.setHex(look.smog[1]);
    cityHaze = look.haze;
  }
  return showCity(c);
}

// The race tracks' trackside (kerbs, barriers, stands, pits, paddock): made within 500 m of a track's ring, let go 900 m
// out. The airport and the launch site the same way, but from farther off: their towers stand up over the land.
const { airport, launch } = world.fields;
const trackViews = new Map<Site, ReturnType<typeof createTrackView>>();
function trackside(x: number, z: number) {
  for (const t of [...world.fields.tracks, ...(airport ? [airport] : []), ...(launch ? [launch] : [])]) {
    const d = Math.hypot(x - t.x, z - t.z) - t.ring;
    const view = trackViews.get(t);
    const far = t === launch ? 1500 : t === airport ? 1200 : 500;
    if (!view && d < far) {
      const made = t === launch ? createLaunchView(physics, launch, origin) : t === airport ? createAirportView(physics, airport, origin) : createTrackView(physics, t as Track, origin);
      trackViews.set(t, made);
      scene.add(made.group);
    } else if (view && d > far + 400) {
      view.dispose();
      trackViews.delete(t);
    }
  }
}

// The islands' bridges, tunnels and sea stacks, the same way.
const { isles } = world.fields;
const isleViews = new Map<Isle, ReturnType<typeof createIsleView>>();
const cuts = cuttings(isles.links); // where the sea is left out
function seaside(x: number, z: number) {
  for (const i of isles.list) {
    const d = Math.hypot(x - i.x, z - i.z);
    const view = isleViews.get(i);
    if (!view && d < ISLE_SIGHT) {
      const made = createIsleView(physics, i, world, origin);
      isleViews.set(i, made);
      scene.add(made.group);
    } else if (view && d > ISLE_SIGHT + 800) {
      view.dispose();
      isleViews.delete(i);
    }
  }
}

// Start in the right lane of the coast road; at ?at=x,z,yaw; or on the nearest road in ?place=coast|country|rainforest|
// mountains|desert, where ?place=today's drive starts, on ?place=airport's runway, before ?place=launch's rocket, on the bridge to an island (?place=motidweep|agnidweep|stambha), in its tunnel (?place=tunnel&isle=…), on a city's skyway (?place=skyway or skyway-saptadweep), before a landscape (?place=haathi and the like: world/wonders.ts) or by the nearest ?place=river|lake|waterfall|glacier, to ?from=x,z (the spawn if not given). The origin moves there.
const at = params.get('at')?.split(',').map(Number);
const place = params.get('place') as Biome | null;
const from = params.get('from')?.split(',').map(Number);
const spawn = world.spawn();
// Today's drive (today.ts), on the world everyone shares: ?place=today starts it, the map routes to its end. The day is the
// one the page was opened on, however late the drive ends.
const day = dayKey(new Date());
const today = SEED === 1 ? todaysDrive(world, day) : null;
const start =
  at?.length === 3 && at.every(Number.isFinite)
    ? { x: at[0], z: at[1], yaw: at[2] }
    : (place as string) === 'today'
      ? (today?.start ?? spawn)
    : (place as string) === 'airport'
      ? (airport ? airportStart(airport) : spawn)
    : (place as string) === 'launch'
      ? (launch ? launchStart(launch) : spawn)
    : place && (ISLES.some((i) => i.id === place) || (place as string) === 'tunnel')
      ? ((place as string) === 'tunnel' ? isleStart(world, params.get('isle') ?? 'motidweep', 'tunnel') : isleStart(world, place)) ?? spawn
    : place?.startsWith('skyway')
      ? (skywayStart(world, place.slice(7)) ?? spawn)
    : place && WONDERS.some((w) => w.id === place)
      ? (wonderStart(world, place) ?? spawn)
    : place && ((place as string) === 'city' || world.fields.cities.some((c) => c.kind === place))
      ? (cityStart(world, place) ?? spawn)
      : (SIGHTS as string[]).includes(place!)
        ? (findSight(world, place as string as Sight, from?.[0] ?? spawn.x, from?.[1] ?? spawn.z) ?? spawn)
      : place && (BIOMES as string[]).includes(place) && place !== 'sea'
        ? (findPlace(world, place, from?.[0] ?? spawn.x, from?.[1] ?? spawn.z) ?? spawn)
        : Number.isFinite(saved.x) && Number.isFinite(saved.z)
      ? { x: saved.x!, z: saved.z!, yaw: saved.yaw ?? 0, h: world.standAt(saved.x!, saved.z!, saved.h) }
      : spawn;
origin.x = Math.floor(start.x / CHUNK) * CHUNK;
origin.z = Math.floor(start.z / CHUNK) * CHUNK;
await models;
await lookAround(start.x, start.z);
trackside(start.x, start.z);
seaside(start.x, start.z);
while (!tiles.ready(start.x, start.z)) {
  tiles.update(start.x, start.z, start, 50);
  await new Promise((resolve) => setTimeout(resolve, 16));
}

// ---------- the car: physics body plus its model: a garage car (?car=roadster|coupe|…, else the one last picked in the
// garage, else the coupé), or the built-in roadster in a paint (?car=champagne|green|silver|red, or if a model fails)

// Just above where it rests on its springs (0.77 m): dropped from higher it lands rolling, too fast for the hold on a ramp.
const SET_DOWN = 0.9;
const car = createCar(physics, start.x - origin.x, ((start as { h?: number }).h ?? world.standAt(start.x, start.z)) + SET_DOWN, start.z - origin.z, start.yaw);
/** A setting kept in localStorage, where storage allows. */
function kept(key: string, value?: string): string | null {
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return null; // no storage: the default
  }
}
let carName = params.get('car') ?? saved.car ?? kept('puzzlecafe.car') ?? 'coupe';
const garageCar = carName in GARAGE ? await loadCar(carName as CarName).catch(() => null) : null;
const first = garageCar ?? createCarModel(carName in PAINTS ? (carName as keyof typeof PAINTS) : 'champagne');
let carModel = first.group;
let wheels = first.wheels;
const headlight = first.beam; // kept across car swaps: a new light would recompile every lit material
/** Measure the model (unmoved, so in its own frame): where its tail is, and what moves with it for the echo. */
const tail = () => {
  const size = new THREE.Box3().setFromObject(carModel);
  echo?.size(size);
  return size.min.z + 0.05;
};
let flames = createFlames(tail());
carModel.add(flames);
scene.add(mirrorable(carModel));

let swapped: (() => void) | null = null; // a car was just taken in the garage: to be called once nothing of it is missing
/** Drive another garage car from here on (the garage's Enter): its model in place of this one, on the same body. */
async function swapCar(name: CarName) {
  const next = await loadCar(name).catch(() => null);
  if (!next) return;
  const place = scene.children.indexOf(carModel);
  scene.remove(carModel);
  next.group.remove(next.beam, next.beam.target);
  headlight.position.copy(next.beam.position);
  next.group.add(headlight, headlight.target);
  [carModel, wheels, carName] = [next.group, next.wheels, name];
  flames = createFlames(tail());
  carModel.add(flames);
  carModel.position.copy(currPos);
  carModel.quaternion.copy(currQuat);
  scene.add(mirrorable(carModel));
  scene.children.splice(place, 0, scene.children.pop()!); // where the last one was: with its lights in another order three makes every shader anew
  kept('puzzlecafe.car', name);
  await Promise.race([new Promise<void>((done) => (swapped = done)), new Promise((done) => setTimeout(done, 5000))]); // (a shader that fails never comes)
  swapped = null;
}

// ---------- fixed-step physics, interpolated for rendering

const prevPos = new THREE.Vector3();
const currPos = new THREE.Vector3();
const prevQuat = new THREE.Quaternion();
const currQuat = new THREE.Quaternion();
function snapshot() {
  const t = car.body.translation();
  const r = car.body.rotation();
  currPos.set(t.x, t.y, t.z);
  currQuat.set(r.x, r.y, r.z, r.w);
}
snapshot();
prevPos.copy(currPos);
prevQuat.copy(currQuat);
const heading = new THREE.Vector3();
const carYaw = () => {
  heading.set(0, 0, 1).applyQuaternion(currQuat);
  return Math.atan2(heading.x, heading.z);
};

// ---------- driving: input, autodrive, fuel, HUD, map

let hood = false;
let auto = touch || params.has('auto'); // Q: the car drives itself until a drive key is pressed; phones start in it
const cruise = Number(params.get('cruise') ?? 22); // m/s autodrive keeps to (?cruise= for soak tests at speed)
const TANK = 45_000; // m a full tank lasts at a steady cruise
let fuel = Math.min(1, Math.max(0, Number(params.get('fuel') ?? saved.fuel ?? 1)));
let zen = params.has('zen') || touch; // Z: endless fuel (phones start in it: there is no key to refuel with)
let nitro = 1; // Shift: the boost tank, 0–1
let stuck = 0; // s autodrive has stood still, against something or off the road; at 4 it is put back on the road
let upsideDown = 0; // s the car has lain on its roof or side, stopped; at 3 it rights itself
const up = new THREE.Vector3();
let spent = false; // it ran dry: no boost until Shift is let go (held, it would fire every other frame as the tank refilled a hair)
const hud = createHud();
// Chase mode (P): police, then a helicopter, chase you. Off unless picked on the landing page or with
// ?chase=easy|normal|hard; P switches it on (at the level last picked, else normal) and off.
const chase = createChase(physics, world, origin, car, rescue);
const police = createPoliceView(scene, chase);
// The cornfields' drone: near one, it turns up ahead and lures you into the corn after it.
const drone = createDrone((x, z) => world.standAt(x, z)); // over a bridge, not through it
const droneView = createDroneView(scene);
// Birds on the road and the water ahead and over the shore, and planes over it all (the audio has the birds not seen).
const flow = newFlow();
const lie = newSample();
const bed = newGround();
/** The land's height from the tiles already in, or without the roads' cuttings: a few µs either way (heightAt may build a chunk). */
const lay = (x: number, z: number) => {
  if (tiles.ground(x, z, bed)) return bed.y;
  const s = world.fields.sample(x, z, lie);
  return s.smooth + s.detail + s.peak;
};
const birds = createBirds({
  height: lay,
  road: (x, z) => world.area(Math.floor(x / CHUNK), Math.floor(z / CHUNK)).index.closest(x, z),
  water(x, z) {
    const w = world.fields.flowAt(x, z, flow);
    return w.bank < -3 && !w.ice ? w.level : null;
  },
  shore: (x, z) => world.fields.continent(x, z),
});
const birdView = createBirdView(scene, birds);
const strip: Strip | null = airport && {
  path: planeRound().map(([u, v]) => airportAt(airport, u, v)),
  yaw: airport.yaw,
  level: airport.level,
  on(x, z) {
    const [u, v] = airportFrame(airport, x, z);
    return Math.abs(v - RUNWAY.v) < RUNWAY.half + 6 && u > RUNWAY.from - 60 && u < RUNWAY.to;
  },
};
const planes = createPlanes({
  height: lay,
  shut: (x, z) => !!world.fields.cityAt(x, z, 400) || world.fields.alpine(x, z) > 0.4,
  strip: (x, z) => (airport && Math.hypot(x - airport.x, z - airport.z) < airport.ring + 1500 ? strip : null),
});
const planeView = createPlaneView(scene, planes, daylight.light);
// Met by chance: balloons over the desert at dawn, a train to race, a village's fair at night.
const balloons = createBalloons({ height: lay, arid: (x, z) => world.fields.arid(x, z) });
const balloonView = createBalloonView(scene, balloons);
const train = world.railway && createTrain(world.railway, world.rails!);
const railView = train && createRailView(scene, physics, world, train);
const fairViews = new Map<string, { fair: Fair; view: ReturnType<typeof createFairView> }>();
/** Make the fairs near world (x, z), and let go of those left behind. */
function fairground(x: number, z: number) {
  for (const fair of tiles.fairs()) {
    const key = `${fair.x},${fair.z}`;
    if (Math.hypot(fair.x - x, fair.z - z) > 1000 || fairViews.has(key)) continue;
    const view = createFairView(physics, fair, world.heightAt, origin);
    fairViews.set(key, { fair, view });
    scene.add(view.group);
  }
  for (const [key, { fair, view }] of fairViews) {
    if (Math.hypot(fair.x - x, fair.z - z) < 1400) continue;
    view.dispose();
    fairViews.delete(key);
  }
}
const picked = params.get('chase') ?? kept('puzzlecafe.chase');
if (picked && picked in LEVELS) chase.set(picked as Level);
const garage = createGarage(renderer, swapCar);
// Travelling (the map's buttons and pins) starts the drive again there, at the same hour and in the same season.
const map = createMap(world, {
  travel(where) {
    location.search = `?play&${where}&from=${Math.round(currPos.x + origin.x)},${Math.round(currPos.z + origin.z)}&t=${hours.toFixed(2)}&season=${weather.season}&car=${carName}&chase=${chase.level ?? 'off'}`;
  },
  routeTo: setRoute,
  toggleAuto: () => (auto = !auto),
  journal: () => story.open(),
}, today);
const story = createStory(world, hud.place, (s) => {
  if (!map.open) map.toggle(currPos.x + origin.x, currPos.z + origin.z, carYaw(), auto);
  map.find(s);
});
const pad = touch ? createTouch(() => (auto = false)) : null;
// The GPS: a destination picked on the map (its Route button), the points of the roads there, and the metres
// left. Autodrive follows it; the arrow by the clock points along it. Kept across travelling and visits.
let gps: { path: [number, number][]; left: number } | null = null;
function setRoute(to: { x: number; z: number } | null) {
  kept('puzzlecafe.gps', to ? `${to.x.toFixed(1)},${to.z.toFixed(1)}` : '');
  gps = to ? { path: directions(world, currPos.x + origin.x, currPos.z + origin.z, to.x, to.z, carYaw()), left: Infinity } : null;
  map.route(gps?.path ?? []);
  if (!gps) hud.gps(null);
  else if (gps.path.length === 1 && Math.hypot(to!.x - currPos.x - origin.x, to!.z - currPos.z - origin.z) > 3000) hud.place('No road leads there: follow the arrow, or travel by the map');
}
{
  const to = (place as string) === 'today' && today ? [today.to.x, today.to.z] : (kept('puzzlecafe.gps') ?? '').split(',').map(Number);
  if (to.length === 2 && to.every(Number.isFinite)) setRoute({ x: to[0], z: to[1] });
}
const STRAYED = 400; // m from the route's next point (220 m ahead on it): then the GPS finds the way from here afresh
let driven = 0; // m since the page opened
let turnKey = 0; // [ and ]: the way autodrive takes at the next junction, for 20 s
let turnUntil = 0;
const autodrive = createAutodrive(world);
const audio = createAudio();
// The rocket (voyage.ts): on computers only, as it takes a keyboard. ?space=mars and the like starts out there.
const voyage =
  launch && !touch
    ? createVoyage({
        renderer,
        shaders,
        site: launch,
        view: () => trackViews.get(launch) as LaunchView | undefined,
        origin,
        detail: tier === 'low' ? 2.2 : 1.5,
        hours: () => hours,
        setHours: (h) => (hours = h),
        say: (text) => hud.place(text),
        audio,
        log: (name, of) => SEED === 1 && stamp({ kind: 'space', name, of, day, x: launch.x, z: launch.z }),
        shelves: () => shelvesOf(world, launch, day, hours),
        land(s, h, season) {
          const road = roadNear(world, s.x, s.z) ?? spawn;
          location.search = `?play&at=${road.x.toFixed(1)},${road.z.toFixed(1)},${road.yaw.toFixed(3)}&t=${h.toFixed(2)}&season=${season}&car=${carName}&chase=off`;
        },
      })
    : null;
const DRIVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
const keys = new Set<string>();
let lastInput = performance.now(); // a key, a click or a drive input: someone is at the controls
addEventListener('pointerdown', () => (lastInput = performance.now()));
addEventListener('keydown', (e) => {
  lastInput = performance.now();
  if (e.repeat) return;
  if (e.code === 'KeyB' && !map.open && !voyage?.away && !voyage?.busy) {
    if (garage.open) garage.close();
    else void garage.show(carName);
  }
  if (e.code === 'KeyV' && !garage.open && !(e.target instanceof HTMLInputElement)) audio.toggle();
  if (garage.open || voyage?.away) return; // their own keys
  if (e.code === 'KeyF') voyage?.press(camera, carModel.position);
  if (voyage?.busy) return;
  keys.add(e.code);
  if (DRIVE_KEYS.includes(e.code)) auto = false;
  if (e.code === 'KeyQ') auto = !auto;
  if (e.code === 'KeyC') hood = !hood;
  if (e.code === 'KeyR') resetCar();
  if (e.code === 'KeyZ') zen = !zen;
  if (e.code === 'KeyM') map.toggle(currPos.x + origin.x, currPos.z + origin.z, carYaw(), auto);
  if (e.code === 'Escape') {
    if (map.open) map.back();
    else hud.toggleHelp(); // the key people try first when lost
  }
  if (e.code === 'KeyE') hud.place(audio.radio());
  if (e.code === 'KeyL') share();
  if (e.code === 'BracketLeft' || e.code === 'BracketRight') [turnKey, turnUntil] = [e.code === 'BracketLeft' ? -1 : 1, performance.now() + 20_000];
  if (e.code === 'KeyP') {
    const level = picked && picked in LEVELS ? (picked as Level) : 'normal';
    chase.set(chase.level ? null : level);
    hud.place(chase.level ? `Chase mode: ${chase.level}` : 'Chase mode off');
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// The panel (move the mouse): time, weather and season, endless fuel, sound, a link to here.
const two = (n: number) => String(n).padStart(2, '0');
createPanel([
  { label: 'Time', show: () => `${two(Math.floor(hours))}:${two(Math.floor((hours % 1) * 60))}`, step: (by) => (hours = (hours + by + 24) % 24) },
  { label: 'Weather', show: () => weather.kind, step: (by) => weather.stepWeather(by) },
  { label: 'Season', show: () => weather.season, step: (by) => weather.stepSeason(by) },
  { label: 'Fuel', show: () => (zen ? 'Endless' : 'Real'), press: () => (zen = !zen) },
  { label: 'Sound', show: () => (audio.muted ? 'Off' : 'On'), press: () => audio.toggle() },
  { label: 'Link', show: () => 'Copy', press: share },
]);
const held = (...codes: string[]) => codes.some((code) => keys.has(code));

// Keys are on or off; hands on a wheel are not. The keys' steering eases in and out (~0.15 s); at speed the car's own lock
// (`steerLock`, the tyres' grip) keeps a held key to a bend the tyres can hold, as it does a stick, touch and autodrive.
// Space is the handbrake (S and ↓ brake, and reverse from a stop); a gamepad's B too.
let keySteer = 0;
function readIntent(dt: number): Intent {
  const keyed = (held('KeyA', 'ArrowLeft') ? 1 : 0) - (held('KeyD', 'ArrowRight') ? 1 : 0);
  keySteer = keyedSteer(keySteer, keyed, dt);
  let steer = keySteer;
  let throttle = held('KeyW', 'ArrowUp') ? 1 : 0;
  let brake = held('KeyS', 'ArrowDown') ? 1 : 0;
  const gamepad = navigator.getGamepads().find((p) => p);
  if (gamepad) {
    const x = gamepad.axes[0] ?? 0;
    if (Math.abs(x) > 0.12) steer = -x; // stick right means steer right
    throttle = Math.max(throttle, gamepad.buttons[7]?.value ?? 0);
    brake = Math.max(brake, gamepad.buttons[6]?.value ?? 0);
  }
  const thumbs = pad?.intent();
  if (thumbs) [steer, throttle, brake] = [steer || thumbs.steer, Math.max(throttle, thumbs.throttle), Math.max(brake, thumbs.brake)];
  const boost = held('ShiftLeft', 'ShiftRight') || !!gamepad?.buttons[0]?.pressed || !!thumbs?.boost ? 1 : 0;
  const handbrake = held('Space') || !!gamepad?.buttons[1]?.pressed ? 1 : 0;
  if (steer || throttle || brake || boost || handbrake) lastInput = performance.now();
  return { steer, throttle, brake, boost, handbrake };
}

/** Is the car beside a pump island of a loaded petrol station? Islands sit at (±ISLAND_X, 3) in the station's frame. */
function atPump(): boolean {
  const wx = currPos.x + origin.x;
  const wz = currPos.z + origin.z;
  for (const s of tiles.stations()) {
    const cos = Math.cos(s.yaw);
    const sin = Math.sin(s.yaw);
    for (const ix of [-ISLAND_X, ISLAND_X]) {
      if (Math.hypot(s.x + ix * cos + 3 * sin - wx, s.z - ix * sin + 3 * cos - wz) < 6.5) return true;
    }
  }
  return false;
}

/** L: a link that starts a drive right here, at this hour, in this season and car; copied, or left in the address bar. */
function share() {
  const at = `${(currPos.x + origin.x).toFixed(1)},${(currPos.z + origin.z).toFixed(1)},${carYaw().toFixed(3)}`;
  const url = `${location.origin}${location.pathname}?play&at=${at}&t=${hours.toFixed(2)}&season=${weather.season}&weather=${weather.kind}&car=${carName}${SEED === 1 ? '' : `&seed=${SEED}`}`;
  const inBar = () => {
    history.replaceState(null, '', url);
    hud.place('The link is in the address bar');
  };
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => hud.place('Link copied'), inBar);
  else inBar();
}

/** Set the car down, still, at local (x, y, z) heading `yaw`. */
function put(x: number, y: number, z: number, yaw: number) {
  car.body.setTranslation({ x, y, z }, true);
  car.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
  car.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  car.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
}

/** Put the car back on its wheels where it is, keeping its heading. */
function resetCar() {
  const p = car.body.translation();
  put(p.x, world.standAt(p.x + origin.x, p.z + origin.z, p.y) + 1.5, p.z, carYaw());
}

const wade = newFlow();
let made = 0; // what the car drives on (world.underfoot), looked up every few frames
const brim = { salt: 0, pan: 0 }; // and how it lies to a salt flat
let frameCount = 0;
let under = 0; // s the car has been under a river's water
/** A car that ends up in the sea or a river goes back to the right lane of the nearest road. */
function rescue() {
  const wx = currPos.x + origin.x;
  const wz = currPos.z + origin.z;
  const p = world.roadBy(wx, wz, currPos.y);
  if (!p) return;
  put(p.x - p.tz * laneOf(p) - origin.x, p.h + SET_DOWN, p.z + p.tx * laneOf(p) - origin.z, Math.atan2(p.tx, p.tz));
  snapshot();
  prevPos.copy(currPos);
  prevQuat.copy(currQuat);
}

// ---------- camera

const forward = new THREE.Vector3();
const target = new THREE.Vector3();
const look = currPos.clone();
const aim = new THREE.Vector3(Math.sin(start.yaw), 0, Math.cos(start.yaw)); // where the camera takes the car to point
const FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
camera.position.set(currPos.x - Math.sin(start.yaw) * 8, currPos.y + 3, currPos.z - Math.cos(start.yaw) * 8);

function updateCamera(dt: number) {
  if (hood) {
    camera.position.set(0, 0.75, 0.6).applyQuaternion(carModel.quaternion).add(carModel.position);
    camera.quaternion.copy(carModel.quaternion).multiply(FLIP); // cameras look down -z, the car faces +z
    return;
  }
  // Behind the car along a heading eased from the car's own (~0.3 s), so a twitch of the car does not swing the view; it
  // rises over the ground ahead of time (its target is kept above the ground), and is never under it.
  forward.set(0, 0, 1).applyQuaternion(carModel.quaternion).setY(0).normalize();
  aim.lerp(forward, 1 - Math.exp(-3 * dt)).normalize();
  target.copy(carModel.position).addScaledVector(aim, -7.5).setY(carModel.position.y + 2.6);
  target.y = Math.max(target.y, world.heightAt(target.x + origin.x, target.z + origin.z, target.y) + 1);
  camera.position.lerp(target, 1 - Math.exp(-6 * dt));
  const floor = world.heightAt(camera.position.x + origin.x, camera.position.z + origin.z, camera.position.y) + 1;
  if (camera.position.y < floor) camera.position.y = floor;
  target.copy(carModel.position).addScaledVector(aim, 4).setY(carModel.position.y + 1);
  look.lerp(target, 1 - Math.exp(-12 * dt));
  camera.lookAt(look);
}

/** Shift the world back under the car once it is far from the origin. */
function rebase() {
  const sx = Math.round(currPos.x / CHUNK) * CHUNK;
  const sz = Math.round(currPos.z / CHUNK) * CHUNK;
  origin.x += sx;
  origin.z += sz;
  const t = car.body.translation();
  car.body.setTranslation({ x: t.x - sx, y: t.y, z: t.z - sz }, true);
  for (const v of [prevPos, currPos, camera.position, look]) {
    v.x -= sx;
    v.z -= sz;
  }
  echo?.drop();
  tiles.shift(sx, sz);
  grass.shift(sx, sz);
  cover.shift();
  corn.shift(sx, sz);
  trail.shift(sx, sz);
  flies.shift(sx, sz);
  chase.shift(sx, sz);
}

// ---------- ?debug overlay, and a log of slow frames with where their time went

// CPU ms per part of the last frame; a slow frame is blamed on the frame before it.
const laps = { drive: 0, physics: 0, world: 0, camera: 0, light: 0, tiles: 0, render: 0 };
let lapAt = 0;
function lap(part: keyof typeof laps) {
  const t = performance.now();
  laps[part] = t - lapAt;
  lapAt = t;
}

// The machine, for ?debug and the drive's report: when the drive lags on a player's computer, an integrated GPU, or
// SwiftShader / "Basic Render Driver" (no hardware acceleration), is the usual answer.
const be = renderer.backend as {
  isWebGPUBackend?: boolean;
  device?: { adapterInfo?: { vendor: string; architecture: string; description: string } };
  gl?: WebGL2RenderingContext;
};
const adapter = be.device?.adapterInfo;
const glInfo = be.gl?.getExtension('WEBGL_debug_renderer_info');
const machine = {
  gpu: String((adapter ? [adapter.vendor, adapter.architecture, adapter.description].filter(Boolean).join(' ') : be.gl?.getParameter(glInfo ? glInfo.UNMASKED_RENDERER_WEBGL : be.gl.RENDERER)) || '?'),
  backend: be.isWebGPUBackend ? 'WebGPU' : 'WebGL2',
  cores: navigator.hardwareConcurrency,
  memory: (navigator as { deviceMemory?: number }).deviceMemory ?? 0,
  screen: `${screen.width}×${screen.height}@${devicePixelRatio}`,
  tier,
};

const debug = params.has('debug') ? debugOverlay() : null;
function debugOverlay() {
  const el = document.body.appendChild(document.createElement('pre'));
  el.id = 'debug';
  const backend = machine.backend;
  const head = `${machine.gpu}\n${machine.cores} cores  ${machine.memory || '?'} GB  ${machine.screen}  q ${tier}\n`;
  let frames = 0;
  let since = performance.now();
  let worst = 0;
  const slow: Record<string, number>[] = []; // frames over 25 ms: when, how long, and the laps before them
  const totals = { frames: 0, over25: 0, over50: 0 };
  const perf = { js: 0 }; // ms a frame of this thread's work, smoothed (it includes waiting on the GPU when that is behind)
  let before = { ...laps };
  Object.assign(globalThis, { puzzlecafe: { renderer, scene, camera, origin, world, car, physics, chase, drone, birds, planes, audio, balloons, train, fairViews, corn, garage, tiles, slow, totals, perf, pipeline, glow, fidelity, echo, mirror, voyage } }); // for devtools and soak tests
  return (now: number, dt: number) => {
    const ms = dt * 1000;
    totals.frames++;
    perf.js += (Object.values(laps).reduce((a, b) => a + b, 0) - perf.js) * 0.05;
    if (ms > 25) {
      totals.over25++;
      if (ms > 50) totals.over50++;
      slow.push({ at: Math.round(now), ms: Math.round(ms), ...Object.fromEntries(Object.entries(before).map(([k, v]) => [k, Math.round(v * 10) / 10])) });
      if (slow.length > 500) slow.shift();
    }
    before = { ...laps };
    frames++;
    worst = Math.max(worst, dt);
    if (now - since < 500) return;
    const { drawCalls, triangles } = renderer.info.render;
    el.textContent =
      head +
      `${backend}  ${Math.round((frames * 1000) / (now - since))} fps  worst ${(worst * 1000).toFixed(1)} ms\n` +
      `draws ${drawCalls}  tris ${Math.round(triangles / 1000)}k  tiles ${tiles.count}  js ${perf.js.toFixed(1)} ms\n` +
      `${Math.round(car.speed() * 3.6)} km/h  x ${Math.round(carModel.position.x + origin.x)}  z ${Math.round(carModel.position.z + origin.z)}  seed ${SEED}  ` +
      `${String(Math.floor(hours)).padStart(2, '0')}:${String(Math.floor((hours % 1) * 60)).padStart(2, '0')}${auto ? '  auto' : ''}\n` +
      fidelity.text();
    frames = 0;
    since = now;
    worst = 0;
  };
}

// ---------- the first view, while the landing page still shows

takePictures(renderer); // of the plants, for those far off (their atlas is in: `models` waited for it)
// Pose everything as the first frame will see it: the car, the camera, the sky, the sea and the plants around them.
carModel.position.copy(currPos);
carModel.quaternion.copy(currQuat);
updateCamera(1);
daylight.update(hours, camera.position, currPos);
ocean.follow(camera.position.x, camera.position.z, origin);
tiles.update(start.x, start.z, start);
plant();
dive(1);
// Its shaders; the rest are made while driving, as things come into view.
await shaders.first(() => {
  mirror.draw(1, null);
  render();
});
await renderer.readRenderTargetPixelsAsync(scenePass.renderTarget, 0, 0, 1, 1); // resolves once the GPU has drawn it (Metal's part of the shaders is made then)
physics.step(); // the first step builds the collision tree for every collider loaded so far
if (params.has('space')) await voyage?.begin(params.get('space') || 'earth'); // not before: its shaders and the drive's at once took 13 s on High

// ---------- one anonymous performance report a drive, 30 s in (public/privacy.html), so a lag on a player's computer
// shows up without asking them for a screenshot. No cookie goes with it, and none at all under Global Privacy Control.
// ponytail: one report at 30 s; one at 5 min too would show a laptop throttling as it heats.
setTimeout(() => {
  const last = fidelity.log.slice(-20); // the last 20 judged seconds
  if (!last.length || (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl) return;
  const mid = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1];
  const gpus = last.flatMap((e) => (e.gpu === null ? [] : [e.gpu]));
  const end = last[last.length - 1];
  void fetch('/api/v1/device-report', {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...machine,
      browser: navigator.userAgent,
      fps: Math.round(10000 / mid(last.map((e) => e.f50))) / 10,
      f95: mid(last.map((e) => e.f95)),
      f99: Math.max(...last.map((e) => e.f99)),
      late: last.reduce((n, e) => n + e.late, 0),
      gpuMs: gpus.length ? mid(gpus) : null,
      cpuMs: mid(last.map((e) => e.cpu)),
      knobs: [...KNOBS.map((k, i) => `${k.id} ${end.values[i]}`), `rate ${end.rate}`].join(' '),
    }),
  }).catch(() => {}); // a report that doesn't arrive costs the player nothing
}, 30_000);

// ---------- loop

// Lap times on the race tracks: physics time, so a slow frame costs nothing.
const lapTimer = createLaps();
let lapClock = 0;
let lapNow: number | null = null; // s into the lap under way
let lapTrack: Track | null = null;
const bestKey = (t: Track) => `puzzlecafe.best.${SEED}.${t.id}`;
const bestOf = (t: Track | null) => (t && Number(kept(bestKey(t))) > 0 ? Number(kept(bestKey(t))) : null);
let acc = 0;
let last = performance.now();
let region = '';
let regionCheck = 0;
let here: Biome = 'coast';
let wild = world.fields.jungle(start.x, start.z); // 0–1: how far into the rainforest
damp.value = wild;
let basin = layOf(start.x, start.z);
valeFloor.value = basin.floor;
airs(Infinity);
let inCity: City | null = null; // the city the car is inside the ring of
let season = '';
let ticks = 0;
let waiting = false; // the map is up and nobody is driving
let echoed = 0; // s: the last frame was made from the one before it (pafe/echo.ts), and this long
const sunward = new THREE.Vector3();
/** How the land lies about (x, z): how likely mist is there (0–1; in the hills, by water), the floor it lies on, how dry it is. */
function layOf(x: number, z: number) {
  const f = world.fields;
  const about = Array.from({ length: 16 }, (_, k) => f.smooth(x + Math.cos(k * 0.3927) * (k % 2 ? 380 : 850), z + Math.sin(k * 0.3927) * (k % 2 ? 380 : 850))).sort((a, b) => a - b);
  const [low, high] = [0.6 * about[0] + 0.4 * about[7], about[15]];
  const arid = f.arid(x, z);
  const { smoothstep } = THREE.MathUtils;
  const mists = Math.max(smoothstep(f.alpine(x, z), 0.02, 0.15), 0.6 * (1 - smoothstep(Math.min(f.water(x, z), f.flowAt(x, z, flow).bank), 60, 420)), 0.3 * smoothstep(high - low, 20, 80));
  return { floor: Math.max(low, 1), mists: f.cityAt(x, z, 0) ? 0 : mists * (1 - arid), arid };
}
/** Mist in the valleys at dawn, some of it in the evening and after rain; sand on a desert's wind; roads that shimmer at noon. */
function airs(dt: number) {
  const { smoothstep } = THREE.MathUtils;
  const toward = (u: { value: number }, to: number, s: number) => (u.value += (to - u.value) * (1 - Math.exp(-dt / s)));
  const early = smoothstep(hours, 3.5, 5) * (1 - smoothstep(hours, 7.8, 10)) + 0.5 * (smoothstep(hours, 18.8, 21) + 1 - smoothstep(hours, 2, 4));
  toward(vale, basin.mists * Math.max(early, 0.6 * wet.value, 0.35 * smoothstep(cloud.value, 0.4, 0.8)), 6);
  toward(valeFloor, basin.floor, 8);
  toward(dust, basin.arid * (1 - wet.value) * (0.08 + 0.92 * smoothstep(cloud.value, 0.35, 0.7)), 8);
  const noon = smoothstep(hours, 9.5, 11.5) * (1 - smoothstep(hours, 15.5, 17));
  toward(mirage, noon * (0.35 + 0.65 * basin.arid) * (1 - smoothstep(cloud.value, 0.2, 0.6)) * (1 - winter.value) * (1 - wet.value), 4);
}
renderer.setAnimationLoop((time) => {
  // Paced by the fidelity engine (see fidelity.ts); parked with nobody at the controls, half the frames.
  const idle = !auto && !voyage?.away && !voyage?.busy && Math.abs(car.speed()) < 0.3 && performance.now() - lastInput > 5000;
  if (!fidelity.draw(time, idle)) return;
  fidelity.scene(voyage?.away ? 'space' : voyage?.busy ? 'launch' : 'drive');
  const now = performance.now();
  // Timed by the frame's own timestamp (its vsync), not by when this callback got to run: a callback held up by other
  // work would otherwise take a longer step and the next a shorter one, and motion on a steady display would judder.
  const interval = Math.max(0, time - last) / 1000;
  const dt = Math.min(interval, 0.1);
  last = time;
  shaders.frame(interval * 1000);
  lapAt = now;
  if (garage.open) {
    // The drive with the new car, under the garage's picture, until all of it is there.
    if (swapped) shaders.hurry();
    if (swapped && shaders.attempt(render)) swapped();
    garage.render(dt); // the drive waits
    return;
  }
  if (voyage?.away) {
    voyage.render(dt); // and for this
    fidelity.frame(interval * 1000, performance.now() - now, false);
    debug?.(now, interval);
    return;
  }
  // The map and the journal cover the drive: it goes on only if autodrive has the car (its marker moves); else everything waits.
  if (map.open) map.follow(currPos.x + origin.x, currPos.z + origin.z, carYaw(), auto);
  if ((map.open || story.reading) && !auto) {
    if (!waiting) audio.update(0, 0, 0, wet.value); // the engine idles
    waiting = true;
    return;
  }
  waiting = false;
  let intent = readIntent(dt);
  const turn = pad?.turn || (now < turnUntil ? turnKey : 0);
  if (auto) intent = { ...(autodrive.drive(currPos.x + origin.x, currPos.z + origin.z, carYaw(), car.speed(), turn ? null : (gps?.path[0] ?? null), cruise, turn, currPos.y) ?? intent), boost: intent.boost };
  if (!zen && fuel <= 0 && car.speed() > 5.5) intent = { ...intent, throttle: 0 }; // empty: limp at 20 km/h
  if (chase.phase === 'busted' || voyage?.busy) intent = { steer: 0, throttle: 0, brake: 0, handbrake: 1 }; // held where they stopped you, or parked by the rocket
  // Thin air: up high the engine loses power, up to a third of it (Himmarg's road, the passes).
  const thin = Math.min(0.33, Math.max(0, (currPos.y - 250) / 700));
  // And the corn holds the car back, off the field's road.
  const thick = corn.thick(currPos.x + origin.x, currPos.z + origin.z);
  intent = { ...intent, throttle: intent.throttle * (1 - thin) * (thick ? 0.6 : 1) };
  // Nitro: with the throttle down it lasts ~4 s and refills over ~20 s.
  if (nitro <= 0) spent = true;
  else if (!intent.boost && nitro >= 0.1) spent = false;
  const boosting = !!intent.boost && intent.throttle > 0 && !spent;
  nitro = boosting ? Math.max(0, nitro - dt / 4) : Math.min(1, nitro + dt / 20);
  intent.boost = boosting ? 1 : 0;
  const said = chase.update(dt);
  if (said) hud.place(said === 'police' ? 'Police' : said === 'busted' ? 'Busted' : `Escaped after ${clock(chase.time)}`);
  lap('drive');
  acc += dt;
  while (acc >= DT) {
    prevPos.copy(currPos);
    prevQuat.copy(currQuat);
    car.update(intent, DT);
    chase.step(DT);
    physics.step();
    snapshot();
    chase.snapshot();
    acc -= DT;
    lapClock += DT;
    const [wx, wz] = [currPos.x + origin.x, currPos.z + origin.z];
    lapTrack = world.fields.tracks.find((t) => Math.hypot(wx - t.x, wz - t.z) < t.ring) ?? null;
    const { lap: running, done } = lapTimer.step(lapTrack, prevPos.x + origin.x, prevPos.z + origin.z, wx, wz, lapClock);
    lapNow = running;
    if (done !== null && lapTrack) {
      const best = bestOf(lapTrack);
      if (best === null || done < best) kept(bestKey(lapTrack), String(done));
      hud.place(`Lap ${Math.floor(done / 60)}:${(done % 60).toFixed(1).padStart(4, '0')}${best === null || done < best ? ' · best' : ''}`);
    }
  }
  hud.laps(lapNow, bestOf(lapTrack));
  if ((currPos.y < -2 && isles.on(currPos.x + origin.x, currPos.z + origin.z)?.l.kind !== 'tunnel') || (city && sunk(city, currPos.x + origin.x, currPos.z + origin.z, currPos.y))) rescue();
  const river = world.fields.flowAt(currPos.x + origin.x, currPos.z + origin.z, wade);
  under = river.bank < 0 && currPos.y < river.level + riverRise() - 0.15 ? under + dt : 0;
  if (under > 1.6) rescue(); // gone under in a river or a lake
  if (Math.abs(currPos.x) > REBASE || Math.abs(currPos.z) > REBASE) rebase();
  lap('physics');

  // Fuel burns with distance (more on the throttle); hold F beside a pump to fill up.
  const v = car.speed();
  driven += Math.abs(v) * dt;
  const flew = drone.step(dt, cornfield, currPos.x + origin.x, currPos.z + origin.z, carYaw(), v);
  if (flew) hud.place(flew === 'seen' ? 'A drone, low over the corn: catch it' : 'You caught the drone');
  if (!zen) fuel = Math.max(0, fuel - ((Math.abs(v) * dt) / TANK) * (0.5 + 0.5 * intent.throttle));
  // On its roof or side and stopped: say how to right it, and after 3 s right it anyway (not everyone remembers R).
  up.set(0, 1, 0).applyQuaternion(currQuat);
  stuck = auto && Math.abs(v) < 0.5 && chase.phase !== 'busted' ? stuck + dt : 0;
  if (stuck > 4) {
    rescue();
    stuck = 0;
  }
  upsideDown = up.y < 0.3 && Math.abs(v) < 2 ? upsideDown + dt : 0;
  if (upsideDown > 3) {
    resetCar();
    upsideDown = 0;
  }
  let message = '';
  if (upsideDown > 0.5) message = touch ? 'Flipping back…' : 'Upside down: press R to flip back (or wait)';
  else if (Math.abs(v) < 1 && atPump()) {
    if (held('KeyF') && fuel < 1) fuel = Math.min(1, fuel + 0.25 * dt);
    message = fuel >= 1 ? 'Tank full' : held('KeyF') ? `Refuelling… ${Math.round(fuel * 100)}%` : 'Hold F to refuel';
  } else if (chase.phase === 'busted') message = 'Busted';
  else if (chase.heat && chase.bust > 0.05) message = 'Stopped beside the police: get moving!';
  else if (chase.heat && chase.lost > 0) message = `Out of sight: ${Math.ceil(chase.escape - chase.lost)} s to lose them`;
  else if (chase.heat) message = 'Lose the police: break their line of sight';
  else if (chase.phase === 'chase') message = 'Sirens: the police are coming';
  else if (drone.d.phase === 'flee' && drone.d.gap < 250) message = drone.d.hold > 0 ? `Stay under the drone: ${Math.round(drone.d.hold * 100)}%` : 'Chase the drone: get right under it';
  else if (!zen && fuel <= 0) message = 'Out of fuel: limping at 20 km/h to the next pump';
  else if (!zen && fuel < 0.2) message = 'Fuel low: look out for a FUEL sign';
  else if (auto) message = touch ? 'Autodrive' : 'Autodrive: press any drive key to take over';
  else if (thin > 0.12) message = `Thin air: the engine gives ${Math.round((1 - thin) * 100)}%`;
  message = voyage?.step(dt, currPos.x + origin.x, currPos.z + origin.z, v) || message;
  hud.update(v * 3.6, zen ? null : fuel, hours, message, nitro);
  hud.wanted(chase.heat, chase.time, chase.lost > 0);
  const aim = gps?.path[0];
  if (aim) {
    // The arrow: where the next point of the route lies, measured from the car's nose (+ to its right).
    const [tx, tz] = [aim[0] - currPos.x - origin.x, aim[1] - currPos.z - origin.z];
    const [hx, hz] = [Math.sin(carYaw()), Math.cos(carYaw())];
    hud.gps(gps!.left, Math.atan2(-tx * hz + tz * hx, tx * hx + tz * hz));
  }
  // Waves are loud on the beach road and gone ~1 km inland.
  const coast = world.fields.continent(currPos.x + origin.x, currPos.z + origin.z);
  const running = Math.max(wade.soft ? 0 : 0.3 * Math.max(0, 1 - Math.max(0, wade.bank) / 55), Math.max(0, 1 - tiles.fall(currPos.x + origin.x, currPos.z + origin.z) / 190) ** 1.5);
  if (frameCount++ % 8 === 0) made = world.underfoot(currPos.x + origin.x, currPos.z + origin.z);
  audio.update(v, intent.throttle, 1 - Math.min(1, Math.max(0, (coast - 0.02) / 0.4)), wet.value, running, undersea.on ? 1 : indoors.value, made);
  const near = chase.units.reduce((d, u) => Math.min(d, Math.hypot(u.curr[0] - currPos.x, u.curr[2] - currPos.z)), Infinity);
  const heli = chase.heli ? Math.hypot(chase.heli.x - currPos.x, chase.heli.y - currPos.y, chase.heli.z - currPos.z) : Infinity;
  audio.chase(Math.max(0, 1 - near / 250) ** 1.5, Math.max(0, 1 - heli / 450), boosting ? 1 : 0);
  damp.value += (wild - damp.value) * (1 - Math.exp(-dt / 4));
  airs(dt);
  // Entering a new region: its name, for a few seconds. Checked about once a second.
  if (now - regionCheck > 1000) {
    regionCheck = now;
    const r = regionAt(world.fields, currPos.x + origin.x, currPos.z + origin.z);
    here = biomeAt(world.fields, currPos.x + origin.x, currPos.z + origin.z);
    const [wx, wz] = [currPos.x + origin.x, currPos.z + origin.z];
    void lookAround(wx, wz);
    trackside(wx, wz);
    seaside(wx, wz);
    fairground(wx, wz);
    inCity = world.fields.cityAt(wx, wz, 0);
    cornfield = tiles.cornfield(wx, wz);
    corn.field(cornfield);
    if (!map.open) story.update(inCity, wx, wz); // its subtitles would be under the map
    wild = inCity ? 0 : world.fields.jungle(wx, wz);
    basin = layOf(wx, wz);
    const nearSea = 1 - Math.min(1, Math.max(0, (coast - 0.02) / 0.4));
    audio.ambience(
      night.value * (inCity || here === 'sea' ? 0 : 1) * (1 - wet.value),
      inCity ? 1 : 0,
      wild * (1 - 0.5 * wet.value),
      calls({ hour: hours, biome: here, town: inCity ? 1 : 0, woods: world.fields.woods(wx, wz), sea: nearSea, wild, rain: Math.max(wet.value, snow.value), winter: winter.value }),
    );
    if (gps) {
      Object.assign(gps, progress(gps.path, wx, wz));
      const [next, then] = gps.path;
      const known = then && Math.hypot(then[0] - next[0], then[1] - next[1]) < 30; // point by point along a road (a city's streets are not)
      if (known && Math.hypot(next[0] - wx, next[1] - wz) > STRAYED && ticks % 5 === 0 && !world.fields.cityAt(wx, wz, 600)) gps.path = directions(world, wx, wz, ...gps.path.at(-1)!, carYaw());
      if (gps.left < 60) {
        setRoute(null);
        hud.place('You have arrived');
      } else if (map.open) map.route(gps.path);
    }
    // Continue your drive: where and when this one is, every five seconds.
    if (++ticks % 5 === 0 && chase.phase !== 'busted') kept('puzzlecafe.save', JSON.stringify({ x: wx, z: wz, h: Math.round(currPos.y), yaw: carYaw(), t: hours, season: weather.season, car: carName, fuel }));
    if (r.id !== region) {
      region = r.id;
      if (r.name) hud.place(r.name);
    }
    // The travel log: what the car has come upon, once it has driven a kilometre (jumping to a place is not finding it).
    if (SEED === 1 && driven > 1000) {
      for (const f of found(world, wx, wz, v, currPos.y)) if (stamp({ ...f, day })) hud.place(`New in your travel log: ${f.name}`);
      if (today && Math.hypot(wx - today.to.x, wz - today.to.z) < 90 && stamp({ kind: 'today', name: today.name, day, x: today.to.x, z: today.to.z })) {
        if (gps && Math.hypot(gps.path.at(-1)![0] - today.to.x, gps.path.at(-1)![1] - today.to.z) < 1) setRoute(null);
        hud.place(`Today's drive, done: ${today.name}`);
      }
    }
    if (weather.season !== season) {
      if (season) hud.place(weather.season[0].toUpperCase() + weather.season.slice(1));
      season = weather.season;
    }
  }
  weather.update(dt, (dt / 120) * daylight.pace, here, currPos.y, inCity ? themeOf(inCity).weather : '');
  lap('world');

  const alpha = acc / DT;
  carModel.position.lerpVectors(prevPos, currPos, alpha);
  carModel.quaternion.slerpQuaternions(prevQuat, currQuat, alpha);
  turnWheels(wheels, car.vehicle);
  // What the tyres throw up.
  carModel.updateMatrixWorld();
  const grounded = car.vehicle.wheelIsInContact(2) || car.vehicle.wheelIsInContact(3);
  let loose: Loose | null = null;
  const salty = made < 0 && world.fields.pans.at(currPos.x + origin.x, currPos.z + origin.z, brim).salt < 0;
  if (grounded && made <= 0 && wet.value > 0.35 && !weather.roofed) loose = made === 0 || salty ? 'water' : null;
  else if (grounded && salty) loose = 'salt';
  else if (grounded && wet.value < 0.2) loose = made === EARTH ? 'earth' : made < 0 && world.fields.arid(currPos.x + origin.x, currPos.z + origin.z) > 0.5 ? 'sand' : null;
  trail.update(dt, carModel, v, loose, loose === 'water' ? wet.value : 1);
  police.update(alpha, dt, carModel.position);
  droneView.update(drone.d, origin, dt);
  flames.visible = boosting;
  if (boosting) for (const f of flames.children) f.scale.set(1, 1, 0.6 + Math.random() * 0.7);
  // The boost widens the view.
  camera.fov += ((boosting ? 66 : 60) - camera.fov) * (1 - Math.exp(-4 * dt)); // wider costs the GPU: 66° shows ~1.25× the scene
  camera.updateProjectionMatrix();
  if (!voyage?.look(camera, carModel.position)) updateCamera(dt);
  const warmSeason = winter.value < 0.1 && weather.season !== 'winter';
  flies.update(camera.position.x, camera.position.y, camera.position.z, [warmSeason && night.value < 0.25 && wet.value < 0.15, warmSeason && weather.season !== 'autumn' && night.value > 0.45 && wet.value < 0.5]);
  if (echo && !map.open && !voyage?.busy && near > 250 && heli > 500 && (drone.d.phase === 'off' || drone.d.gap > 250) && birds.near > 60 && planes.near > 900 && chance > 250 && echo.fits()) {
    // Nothing near by moves but the car: this frame is the last one, moved. The time it saves goes to the tiles coming in,
    // which the frame drawn next then need not wait for.
    lap('camera');
    tiles.update(carModel.position.x + origin.x, carModel.position.z + origin.z, { x: camera.position.x + origin.x, z: camera.position.z + origin.z }, 9);
    lap('tiles');
    echo.again(carModel, sunward.subVectors(daylight.light.position, daylight.light.target.position).normalize(), carModel.position.y - 0.77);
    fidelity.frame(interval * 1000, performance.now() - now, idle, true);
    lap('render');
    debug?.(now, interval);
    echoed = dt;
    return;
  }
  const since = dt + echoed; // the last frame drawn
  for (const v of views.values()) v.update(camera, since);
  for (const v of trackViews.values()) v.update();
  const eye = { x: camera.position.x + origin.x, z: camera.position.z + origin.z };
  const tube = isles.on(eye.x, eye.z);
  for (const [i, v] of isleViews) v.update(since, tube?.isle === i && tube.l.kind === 'tunnel' ? eye : null);
  dive(since);
  // The city's smog: thickest inside its ring, thinning out over 2.5 km beyond it.
  smog.value = city ? cityHaze * (1 - THREE.MathUtils.smoothstep(Math.hypot(camera.position.x + origin.x - city.x, camera.position.z + origin.z - city.z), city.ring, city.ring + 2500)) : 0;
  fly(since);
  lap('camera');
  hours = (hours + (since / 120) * daylight.pace) % 24;
  daylight.update(hours, camera.position, carModel.position, burrow());
  headlight.intensity = night.value * 150;
  // Bloom is for lights at night; by day it only catches the sun on the water.
  // (A little by day too while the sun is low enough to glitter on the water; none from nine till half past three.)
  glow.strength.value = 0.1 * (1 - THREE.MathUtils.smoothstep(hours, 8, 9) * (1 - THREE.MathUtils.smoothstep(hours, 15.5, 16.5))) + night.value * 0.75;
  regrade(since, inCity ? 'city' : here, 1 - THREE.MathUtils.smoothstep(daylight.light.position.y - daylight.light.target.position.y, 10, 80));
  ocean.follow(camera.position.x, camera.position.z, origin);
  ocean.away = Math.max(8, coast * 2500);
  ocean.mesh.visible = !undersea.on;
  lap('light');
  if (!echoed) tiles.update(carModel.position.x + origin.x, carModel.position.z + origin.z, { x: camera.position.x + origin.x, z: camera.position.z + origin.z });
  echoed = 0;
  plant();
  lap('tiles');

  if (!map.open) { // it covers the whole screen
    mirror.draw(since, wet.value > 0.25 && !undersea.on ? carModel.position.y - 0.77 : null);
    render();
    if (!shaders.busy) fidelity.frame(interval * 1000, performance.now() - now, idle || !!voyage?.preparing);
  }
  lap('render');
  debug?.(now, interval);
});

const hole = newLay();
/** Sets how far in a mountain tunnel the camera is; gives how near the car is to its lamps (0–1). */
function burrow() {
  const { bore, inside } = world.works.within(camera.position.x + origin.x, camera.position.z + origin.z, hole);
  const low = bore && camera.position.y < world.heightAt(camera.position.x + origin.x, camera.position.z + origin.z) - 3; // not on the hill over it
  indoors.value = low ? THREE.MathUtils.smoothstep(inside, 0, 16) : 0;
  if (indoors.value > 0.5 || world.works.sheltered(camera.position.x + origin.x, camera.position.z + origin.z)) weather.roofed = true;
  world.works.within(carModel.position.x + origin.x, carModel.position.z + origin.z, hole);
  const rel = (hole.s / LAMPS) % 1;
  return low ? 0.45 + 0.55 * Math.cos((rel - 0.5) * Math.PI * 2) ** 2 : 0;
}

/** Under the sea or not: the water's light, what swims in it, and the sea left out of the nearest tunnel's open cutting. */
function dive(dt: number) {
  const [x, z] = [camera.position.x + origin.x, camera.position.z + origin.z];
  const t = isles.on(x, z);
  const under = !!t && t.l.kind === 'tunnel' && t.h < ROOFED - 1.9 && camera.position.y < t.h + TUBE.high + 1; // 20 m in from the portal's mouth
  weather.roofed = under;
  undersea.update(dt, camera, t?.l.kind === 'tunnel', under, under ? (s) => along(t.l, t.s + s, origin) : null);
  const cut = cuts.reduce<(typeof cuts)[number] | null>((a, b) => (a && Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b), null);
  ocean.leave(cut && { ...cut, x: cut.x - origin.x, z: cut.z - origin.z });
}

/** m from the car to the nearest of what is met by chance: the train, a balloon, a fair that is open. */
let chance = Infinity;
const known = new WeakSet<object>(); // the flocks of balloons and the fairs already looked up in the travel log
/** Put what was met by chance in the travel log; false if it is there already, or `what` (a flock, a fair) was looked up before. */
function met(kind: Kind, name: string, x: number, z: number, what: object = {}) {
  if (SEED !== 1 || driven <= 1000 || known.has(what)) return false;
  known.add(what);
  return stamp({ kind, name, day, x, z });
}
/** The birds, the planes and the rest that moves on its own, `dt` s on, and what they sound like from the car. */
function fly(dt: number) {
  const [x, z, yaw, v] = [carModel.position.x + origin.x, carModel.position.z + origin.z, carYaw(), car.speed()];
  /** Which side of the car world point (px, pz) is on: −1 its left, 1 its right. */
  const side = (px: number, pz: number) => ((pz - z) * Math.sin(yaw) - (px - x) * Math.cos(yaw)) / (Math.hypot(px - x, pz - z) || 1);
  const rose = birds.step(dt, { x, y: carModel.position.y, z, yaw, speed: v }, here, hours > 5.2 && hours < 18.8 && wet.value < 0.5 && snow.value < 0.5);
  if (rose) {
    const [pan, level] = [side(rose.x, rose.z) * 0.7, Math.min(1, 40 / Math.hypot(rose.x - x, rose.z - z))];
    audio.flutter(pan, 0.5 * level);
    if (rose.kind === 'parakeet') audio.call('parakeets', pan, 0.5 * level);
  }
  birdView.update(origin);
  const was = planes.near;
  planes.step(dt, x, carModel.position.y, z, yaw, v);
  const p = planes.low;
  const closing = p && Number.isFinite(was) ? (was - planes.near) / Math.max(dt, 1e-3) : 0; // m/s
  audio.jet(p ? (p.round?.phase === 'taxi' ? 0.3 : 1) * Math.min(1, 150 / planes.near) ** 1.4 : 0, 340 / (340 - Math.max(-120, Math.min(120, closing))), p ? side(p.x, p.z) * 0.8 : 0);
  planeView.update(dt, camera.position, origin);

  const place = () => regionAt(world.fields, x, z).name;
  balloons.step(dt, x, z, yaw, hours, cloud.value < 0.6 && wet.value < 0.1 && mist.value < 0.3);
  balloonView.update(origin);
  if (balloons.near < 650 && met('balloons', `Balloons over ${place()}`, x, z, balloons.up)) hud.place('New in your travel log: balloons at dawn');
  if (train) {
    const news = train.step(dt, x, z, yaw, v);
    railView!.update(x, z, origin);
    const t = train.on;
    const nose = t && railAt(world.railway!, Math.max(0, Math.min(world.railway!.length, t.at)));
    audio.train(dt, t ? Math.min(1, 45 / train.near) ** 1.2 : 0, t?.v ?? 0, nose ? side(nose.x, nose.z) * 0.6 : 0);
    if (news) {
      const m = Math.round(Math.abs(news.ahead));
      if (news.what === 'start' || news.what === 'won' || news.what === 'lost') audio.horn(news.what === 'start' ? 1 : 0.6, nose ? side(nose.x, nose.z) * 0.6 : 0);
      if (news.what === 'start') hud.place('Race the train · 3 km to the chequered signal');
      else if (news.what === 'half') hud.place(news.ahead > 0 ? `Halfway · you lead by ${m} m` : `Halfway · the train leads by ${m} m`);
      else if (news.what === 'lost') hud.place(`The train wins by ${m} m`);
      else if (news.what === 'won') hud.place(met('train', `Beat the train in ${place()}`, x, z) ? `You beat the train by ${m} m · new in your travel log` : `You beat the train by ${m} m`);
    }
  }
  const open = night.value > 0.45;
  let fair = Infinity;
  for (const f of fairViews.values()) {
    f.view.update(dt, open);
    const away = Math.hypot(f.fair.x - x, f.fair.z - z);
    fair = Math.min(fair, away);
    if (open && away < 75 && met('fair', `${place()} fair`, f.fair.x, f.fair.z, f)) hud.place(`New in your travel log: ${place()} fair`);
  }
  audio.organ(open ? Math.min(1, 45 / Math.max(45, fair)) ** 1.6 * (fair < 700 ? 1 : 0) : 0);
  chance = Math.min(balloons.near, train?.near ?? Infinity, open ? fair : Infinity);
}

/** m:ss */
function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

// The loading screen goes when this module is done (landing.ts), so not until frames come: with ?space= the first makes all its shaders.
for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
