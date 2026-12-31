// Space, played: the ship from the cloud over the launch site to wherever there is, and back. main.ts opens it when the
// rocket goes into the cloud and draws it instead of the drive, which waits (as it does for the garage). Physics is in
// flight.ts, the picture in stage.ts; this is the hands, the eye and the words between them.
import * as THREE from 'three/webgpu';
import { type Body, airTop, around, body, dateOf, density, layerAt, lonLat, meet, place, reach, sinceJ2000, speedOf, turned, upAt } from './bodies.ts';
import { DECK, PADS, SPIN, clearance } from './chakra.ts';
import { FOOT, type Goal, IDLE, type Input, createFlight, parking, tiny } from './flight.ts';
import { createHud, degrees, far, fast, long, years } from './hud.ts';
import { LOOKS } from './looks.ts';
import { createOuting } from './outing.ts';
import { createBooster, createShip, flown } from './ship.ts';
import { createStation } from './station.ts';
import { SITE, compass, createStage } from './stage.ts';
import { TILE } from './rings.ts';
import { type Atlas, type Place, createAtlas } from './atlas.ts';
import { DEEP, remains } from './deep.ts';
import { type Fourth, type Shelf, STILL, createFourth, moment, outside } from './fourth.ts';
import { type Nova, bursts, createNova, yearsLeft } from './nova.ts';
import { TORN, comesTo, createPlunge } from './plunge.ts';
import { starTone } from './sky.ts';
import { type Feel, createSound } from './sound.ts';
import { magnetAt } from './burst.ts';
import { createStarmap } from './starmap.ts';
import { type System, home as solar } from './systems.ts';
import { type Tesseract, createTesseract } from './tesseract.ts';

interface Host {
  renderer: THREE.WebGPURenderer;
  /** Where sounds go (../audio.ts); without it there are none. */
  audio?: { ctx: AudioContext; to: AudioNode };
  /** How finely ground is drawn: 1.5 is plenty. */
  detail: number;
  /** The ship is over its pad again, a few hundred metres up in cloud: the drive takes it from there. `said` is how long it was gone from home, `hours` the time there. */
  home: (said: string, hours: number) => void;
  /** Put a place, and what is said of it, in the travel log; false if it is there. */
  log: (name: string, note: string) => boolean;
  /** The places of the travel log, the one it left from first. */
  shelves: () => Shelf[];
  /** Out of a book: to that place, at that hour of that season. */
  land: (s: Shelf, hours: number, season: string) => void;
}
const G0 = 9.80665;
const CLOUD = 950; // m over the pad: where the drive ends and this begins, in white
/** Lets the drive draw a frame: this is made while a count runs down. */
const pause = () => new Promise(requestAnimationFrame);

export async function createSpace(host: Host) {
  const { renderer } = host;
  const stage = await createStage(renderer, host.detail);
  await pause();
  const ships = LOOKS.map((l) => createShip(l));
  let ship = ships[flown.k]; // the one that is flown; the other stands on the station
  const station = createStation();
  const CHAKRA = body('chakra');
  const booster = createBooster();
  booster.group.position.z = -9.2;
  const falling = new THREE.Group(); // the booster once it has been let go
  stage.hangar.add(...ships.map((s) => s.group), station.group, falling);
  ship.group.add(booster.group);
  for (const o of [...ships.map((s) => s.group), booster.group])
    o.traverse((m) => {
      if (m instanceof THREE.Mesh && !(m.material as THREE.Material).transparent) m.castShadow = m.receiveShadow = true;
    });
  let system: System = solar;
  let bodies: Body[] = system.bodies;
  await pause();
  const hud = createHud();
  const sound = host.audio && createSound(host.audio.ctx, host.audio.to);
  const flight = createFlight(
    () => bodies,
    (b, up) => {
      if (stage.near?.body !== b) return 0;
      if (!stage.near.floor || f.h > 500) return stage.near.ground(up);
      // Near it, the ground as it is drawn: what the skids stand on and the car drives on.
      stage.near.floor(under.at.copy(up).multiplyScalar(b.radius), under);
      return under.at.length() - b.radius;
    },
  );
  const under = { at: new THREE.Vector3(), up: new THREE.Vector3(), wet: false, ice: false };
  const f = flight;
  const outing = createOuting({ f, stage, hud, ship: () => ship, knock: (level) => sound?.knock(level), log: host.log });
  const plunge = createPlunge(f); // instead of flying, by a black hole

  let open = false;
  let left = 0; // the day it left, s since J2000
  let hold = 0; // s of black still to come after the ship was lost
  let white = 0; // 1: in cloud
  let whiten = 0; // the way it is going
  let layer = '';
  let of = '';
  let wasDown = true;
  let reached: Goal | null = null;
  let drop = -1; // s since the booster was let go
  let view = 0; // 0 behind the ship, 1 from its nose, 2 far off
  let zoom = 1;
  let tank = 1;
  const drag = { yaw: 0, pitch: 0, on: false, still: 0 };
  const keys = new Set<string>();

  const [V, W, U, toSun, sun, eye, fwd, up, ahead] = Array.from({ length: 9 }, () => new THREE.Vector3());
  const [Q, cam, want] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  const M = new THREE.Matrix4();

  // ---------- where to land

  /** Level ground near a place, a little ahead of the ship: degrees. */
  function level(b: Body): { lon: number; lat: number } {
    if (b.id === 'earth') return SITE;
    const own = V.copy(f.at).applyQuaternion(Q.copy(turned(b, f.t, Q)).invert()).normalize();
    const along = W.copy(f.vel).applyQuaternion(Q).normalize();
    // Where it is day, if there is any day near by.
    place(b, f.t, sun).negate().normalize().applyQuaternion(Q);
    const best = { lon: 0, lat: 0, rough: Infinity };
    const side = U.copy(own).cross(along).normalize().clone();
    const [o, a, s] = [own.clone(), along.clone(), sun.clone()];
    const step = 60 / b.radius;
    for (let k = 0; k < 240; k++) {
      const [x, y] = [0.35 + (k % 40) * 0.13, (Math.floor(k / 40) - 2.5) * 0.09];
      const p = o.clone().multiplyScalar(Math.cos(x)).addScaledVector(a, Math.sin(x)).addScaledVector(side, y).normalize();
      const h = stage.near!.ground(p);
      let rough = 0;
      for (const [i, j] of [[step, 0], [-step, 0], [0, step], [0, -step]]) rough = Math.max(rough, Math.abs(stage.near!.ground(W.copy(p).addScaledVector(a, i).addScaledVector(side, j).normalize()) - h));
      const high = p.dot(s); // the sun, there: up, but low enough for shadows
      if (stage.near!.wet(p)) rough += 900;
      rough += (Math.max(0, 0.3 - high) + Math.max(0, high - 0.75)) * 80 + x * 2;
      if (rough < best.rough) {
        const [lon, lat] = lonLat(p);
        Object.assign(best, { lon, lat, rough });
      }
    }
    return best;
  }

  /** What Q would do now, and how it is said. */
  function offer(): { say: string; goal: Goal } | null {
    const b = f.of;
    if (b.hole) return null;
    if (b.built) return f.down ? { say: '[Q] land at home', goal: { to: body('earth'), land: SITE } } : { say: '[Q] dock', goal: dockAt() };
    if (f.down) return b.id === 'earth' ? { say: `[Q] up to ${CHAKRA.name}`, goal: dockAt() } : { say: `[Q] back up to orbit`, goal: { to: b } };
    if (!b.of) return null;
    if (b.id === CHAKRA.of && off < 300_000) return { say: `[Q] dock at ${CHAKRA.name}`, goal: dockAt() };
    const inOrbit = f.peri > parking(b) * 0.4 && f.apo < b.radius * 4;
    if ((inOrbit || tiny(b)) && !b.skin.gas) return { say: b.id === 'earth' ? '[Q] land at home' : `[Q] land on ${b.name}`, goal: { to: b, land: level(b) } };
    if (!inOrbit) return { say: `[Q] into orbit round ${b.name}`, goal: { to: b } };
    return null;
  }
  let offered: ReturnType<typeof offer> = null;
  let since = 9;

  function aim(goal: Goal | null) {
    f.aim(goal);
    reached = goal;
    if (goal && !goal.land) void stage.prepare(world(goal.to));
  }

  // ---------- the station, and the two ships on it

  /** The world a place belongs to: the station is not one. */
  const world = (b: Body) => (b.built ? body(b.of) : b);
  const dockAt = (): Goal => ({ to: CHAKRA, berth: flown.k });
  const docked = () => !!f.down && !!f.of.built;
  let picked = false; // one of the two, since it docked
  const beside = new THREE.Vector3(); // from the ship to its middle
  let off = Infinity; // m, how far that is
  let spun = 0; // how far round the wheel is
  let lamps = 0; // 0–1: on for the night half of the way round
  const focus = new THREE.Vector3(); // what the eye goes round, from the ship
  let back = 31; // m the eye is behind that
  let tall = 0.17; // and how far over it, and to one side, for each of those
  let aside = 0;

  /** Fly this one of the two. */
  function take(k: number) {
    if (k !== flown.k) {
      focus.add(f.at);
      flown.k = k;
      ship = ships[k];
      f.parked = 1 - k;
      f.stand(CHAKRA, V.set(PADS[k], DECK + FOOT, 0), Q.identity());
      focus.sub(f.at);
      sound?.knock(0.25);
    }
    picked = true;
    hud.title(LOOKS[k].name, LOOKS[k].note, 5);
  }
  function bring(dt: number) {
    off = Infinity;
    if (system === solar) {
      if (f.of === CHAKRA) beside.copy(f.at).negate();
      else place(CHAKRA, f.t, beside).sub(place(f.of, f.t, V)).sub(f.at);
      off = beside.length();
    }
    spun = (spun + SPIN * Math.min(2.5, f.warp) * dt) % (Math.PI * 2); // (faster it would flicker as the clock runs)
    f.parked = 1 - flown.k;
  }
  const map = createStarmap({
    ship: () => f,
    bodies: () => bodies,
    go(b) {
      if (f.of.hole) {
        if (b === f.of) return;
        away();
      }
      if (b.built) {
        if (docked()) return hud.title('You are here', b.note, 5);
        aim(dockAt());
        return hud.title(`To ${b.name}`, b.note, 6);
      }
      if (b.hole) {
        // No engine can choose its way down into that: some days later, there it is.
        f.t += 86_400 * 9;
        arrive(system, b, poseBy(b, f.t, system.sky));
        return hud.title(b.name, b.note, 8);
      }
      aim({ to: b });
      hud.title(`To ${b.name}`, b.note, 6);
    },
    system: () => system,
    atlas: books,
    leap(p) {
      goTo = p;
      if (tank >= 1 && clear()) void leap();
      else hud.title(`A wormhole to ${p.name}`, tank < 1 ? `The tank is at ${Math.floor(tank * 100)}%. Press [H] when it is full.` : 'Press [H] once you are out in space.', 6);
    },
  });

  // ---------- wormholes: a tank fills by itself, and one jump empties it

  let atlas: Promise<Atlas> | null = null;
  function books(): Promise<Atlas> {
    return (atlas ??= stage.galaxies.then((g) => createAtlas(stage.stars, DEEP, g)));
  }
  let goTo: Place | null = null; // where H leads
  const FILL = 180; // s to fill the tank, far from any star
  const WIDE = 600; // m from the middle of a mouth to its edge
  interface Gate {
    l: number; // mouths from its middle: on this side, then (less than 0) on the other
    size: number; // 0–1: how wide it is open
    v: number;
    to: System;
    says: [name: string, note: string, log: string];
    by: Body;
    pose: { at: THREE.Vector3; vel: THREE.Vector3; turn: THREE.Quaternion };
    across: THREE.Quaternion;
    skies: [THREE.CubeTexture, THREE.CubeTexture] | null; // here, there
    age: number;
  }
  let gate: Gate | null = null;
  let opening = false;
  /** Room to open one: not on the ground, nor in air. */
  const clear = () => !gate && !opening && !nova && !f.of.built && !f.down && !f.stack && !f.lost && hold <= 0 && density(f.of, f.h) < 1e-9 && (f.h > 2000 || tiny(f.of)) && white === 0 && !(f.of.hole && (plunge.stage === 'inside' || plunge.stage === 'end'));

  /** Over the sunlit side of `by`, some way off, facing it: from its middle, and (`from`) where that is from its star. */
  function poseBy(by: Body, t: number, sky: System['sky']) {
    const from = place(by, t, new THREE.Vector3());
    if (by.hole) return { from, ...comesTo(by, t) };
    const sunward = by.of ? from.clone().normalize().negate() : new THREE.Vector3(0.5, 0.15, 0.85).normalize();
    const pole = new THREE.Vector3(0, 1, 0).applyQuaternion(turned(by, t, new THREE.Quaternion()));
    const aside = pole.clone().cross(sunward).normalize();
    const out = by.of ? sunward.clone().addScaledVector(aside, 0.95).addScaledVector(pole, 0.28).normalize() : sunward;
    const far = by.of ? Math.min(by.radius * 5.5 + parking(by), reach(by, t) * 0.8) : by.radius * 13 * Math.max(1, ((by.hot ?? 5772) / 6000) ** 2);
    const at = out.clone().multiplyScalar(far);
    const nose = out.clone().negate().addScaledVector(pole, 0.05).normalize();
    if (sky?.isle && by.of) {
      // With its galaxy over the world, and as much of that lit as there can be.
      const mid = sky.isle.at.clone().negate().normalize();
      pole.addScaledVector(mid, -pole.dot(mid)).normalize();
      out.copy(mid).negate().addScaledVector(pole, 0.42).addScaledVector(sunward, 0.75).normalize();
      nose.copy(mid).addScaledVector(pole, -0.1).lerp(out, -0.45).normalize();
      at.copy(out).multiplyScalar(far);
    }
    const side = pole.clone().cross(nose).normalize();
    const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, nose.clone().cross(side), nose));
    return { from, at, turn, vel: pole.clone().cross(out).setLength(Math.sqrt(by.gm / far)) };
  }
  /** Be round another star. */
  function arrive(to: System, by: Body, pose: { at: THREE.Vector3; vel: THREE.Vector3; turn: THREE.Quaternion }) {
    system = to;
    bodies = to.bodies;
    stage.system(to);
    const now = { t: f.t, of: by.id };
    f.put({ ...now, ...pose });
    f.safe = { ...now, at: pose.at.clone(), vel: pose.vel.clone(), turn: pose.turn.clone() };
    void stage.approach(by);
    if (by.hole) plunge.begin();
    of = by.id;
    layer = said = '';
    goTo = null;
  }
  /** Nine days up and out of a black hole's hold, to the far side of its star: there it can be flown by hand. */
  function away() {
    const b = f.of;
    const star = body(b.of);
    const t = f.t + 86_400 * 9;
    const far = star.radius + parking(star);
    const at = place(b, t, new THREE.Vector3()).setLength(far).negate();
    f.put({ t, of: star.id, at, vel: speedOf(b, t, new THREE.Vector3()).setLength(Math.sqrt(star.gm / far)).negate(), turn: f.turn.clone() });
  }

  async function leap() {
    const p = goTo;
    if (!p || !clear()) return;
    if (p.id === (system === solar ? 'home' : '')) return;
    opening = true;
    aim(null);
    hud.title(`Opening a wormhole to ${p.name}`, p.note, 7);
    try {
      const to = p.make();
      const by = to.bodies.find((b) => b.id === p.by) ?? to.first;
      const t = f.t;
      const { from, at, vel, turn } = poseBy(by, t, to.sky);
      const next = await stage.prepare(by);
      // Its ground is built and its far worlds painted while the tank empties.
      const other = { t, eye: from.clone().add(at), turn, fov: 60, exposure: 1, cloud: 0 };
      stage.beyond(to, next, () => void stage.around(other, 64).dispose());
      for (let k = 0; k < 90 && (k < 45 || (next.globe && !next.globe.ready)); k++) {
        next.globe?.update(eye2.copy(at).applyQuaternion(Q.copy(turned(by, t, Q)).invert()));
        await new Promise((r) => setTimeout(r, 25));
      }
      if (!open || f.lost) return;
      let there!: THREE.CubeTexture;
      stage.beyond(to, next, () => (there = stage.around(other)));
      const here = stage.around({ t: f.t, eye: place(f.of, f.t, new THREE.Vector3()).add(f.at), turn: f.turn, fov: 60, exposure: 1, cloud: 0, ice, fall: fallNow() });
      gate = { l: 7, size: 0, v: 0, to, says: p.kind === 'galaxy' ? [p.name, p.note, p.note] : [by.of ? by.name : to.name, by.note, to.note], by, pose: { at, vel, turn }, across: turn.clone().multiply(f.turn.clone().invert()), skies: [here, there], age: 0 };
      stage.mouth.here.value = here;
      stage.mouth.there.value = there;
    } finally {
      opening = false;
    }
  }
  const eye2 = new THREE.Vector3();
  /** One step of going through. */
  function pass(dt: number) {
    const g = gate!;
    g.age += dt;
    if (g.l > -4.5) g.size = Math.min(1, g.size + dt / 2.6);
    else g.size -= dt / 1.4;
    const near = Math.abs(g.l);
    const want = g.age < 2 ? 0 : near < 1.1 ? 0.42 : g.l > 0 ? 1.25 : 1.6;
    g.v += Math.max(-1.4 * dt, Math.min(0.7 * dt, want - g.v));
    const was = g.l;
    g.l -= g.v * dt;
    f.push = g.v > 0.02 ? 4 : 0;
    f.force = 0.2 + 0.5 * Math.max(0, 1 - near);
    if (was > 0 && g.l <= 0) {
      // Through: the other sky is this one now.
      const back = f.turn.clone();
      const late = system.year; // it was in a time to come
      arrive(g.to, g.by, g.pose);
      f.push = 4;
      cam.premultiply(g.across);
      g.across = back.multiply(f.turn.clone().invert());
      const [here, there] = g.skies!;
      stage.mouth.here.value = there;
      stage.mouth.there.value = here;
      const [name, note, log] = late && !g.to.year ? [g.says[0], 'And back in your own time: a wormhole joins two times as easily as two places.', g.says[2]] : g.says;
      hud.title(name, note, 8);
      host.log(system === solar ? 'The way home' : system.name, log);
    }
    if (g.size <= 0) {
      for (const s of g.skies!) s.dispose();
      gate = null;
    }
  }
  /** The mouth as the stage wants it. */
  function mouthNow() {
    if (!gate) return undefined;
    const from = new THREE.Vector3(0, 0, gate.l > 0 ? -1 : 1).applyQuaternion(f.turn);
    // Seen from the eye, not from the ship.
    const spot = from.clone().multiplyScalar(Math.abs(gate.l) * WIDE).add(eye);
    return { from: spot.clone().normalize(), l: Math.max(0.0005, spot.length() / WIDE), size: Math.max(0.001, gate.size), across: gate.across };
  }

  // ---------- the end of a great star: its clock run on (nova.ts)

  let nova: { run: Nova; star: Body; to: System; by: Body; pose: ReturnType<typeof comesTo>; back: { at: THREE.Vector3; vel: THREE.Vector3; turn: THREE.Quaternion; of: Body }; told: number; years: number } | null = null;
  const SUN = 1.32712440041939e20;
  /** Its star, if it is one that ends so and there is room to see it. */
  const doomed = () => {
    const star = bodies[0];
    return !star.hole && bursts(star.gm / SUN) && !system.year && !bodies.some((b) => b.hole) && clear() ? star : null;
  };
  /** N: run its clock on to the end; and again, to leave that and be back. */
  function end() {
    if (nova) {
      const { of: by, ...pose } = nova.back;
      nova = null;
      arrive(system, by, pose);
      hud.title(by.name, 'Back in your own time. It still stands.', 5);
      return;
    }
    const star = doomed();
    if (!star) return;
    aim(null);
    const seed = Math.round(star.radius / 1e6) % 997;
    const years = yearsLeft(star.hot ?? 5000, seed);
    const to = remains({ id: star.id, name: star.name, at: system.at, suns: star.gm / SUN, seed });
    to.sky = system.sky;
    to.year = dateOf(f.t).getFullYear() + years + 300;
    const by = to.first;
    const pose = comesTo(by, f.t);
    const back = { at: f.at.clone(), vel: f.vel.clone(), turn: f.turn.clone(), of: f.of };
    const near = place(f.of, f.t, new THREE.Vector3()).add(f.at).length();
    f.of = star;
    f.vel.set(0, 0, 0);
    f.bias = 1;
    const light = (star.radius / 6.957e8) ** 2 * ((star.hot ?? 5000) / 5772) ** 4;
    nova = { run: createNova({ radius: star.radius, warm: star.hot ?? 5000, light, years, near, end: pose.at.length() }), star, to, by, pose, back, told: -1, years };
    void stage.prepare(by);
    hud.title(`${star.name}, a quarter of a light year off`, 'Any nearer and you would not live through this.', 6);
  }
  const TOLD: [string, number, string, string][] = [
    ['years', 0, 'Its clock runs on', 'It breathes, and coughs up dust. Down in its heart it burns what it has left: carbon, then neon, oxygen, silicon.'],
    ['still', 0, 'Its heart has turned to iron', 'Nothing gets any heat out of iron. In a quarter of a second all of it falls in.'],
    ['burst', 1.5, 'As bright as a billion Suns', 'The neutrinos came first: they went through you, and through everything, before there was any light to see.'],
    ['burst', 60, 'Brighter than its galaxy', 'It will be like this for a hundred days. At home they can read by it at night.'],
    ['burst', 125, 'It fades', 'Half as bright every 77 days. That is cobalt turning to iron.'],
    ['burst', 800, 'What it was made of', 'The iron in your blood and the calcium in your bones were made in stars like this, and thrown out like this.'],
    ['burst', 3040, 'The blast goes by you', 'Nine thousand kilometres a second, and a hundred million million times as thin as air.'],
    ['burst', 20_000, 'Its wreck', 'In time this will be new stars, and what goes round them.'],
    ['in', 0, 'And in the middle of it', ''],
  ];
  function watch(dt: number) {
    const n = nova!;
    const s = n.run;
    s.tick(dt, f.bias);
    const out = V.copy(n.pose.at).normalize();
    f.at.copy(out).multiplyScalar(s.far);
    f.up.copy(out);
    f.h = s.far;
    f.speed = f.climb = f.push = f.lift = f.burn = f.low = 0;
    f.warp = s.pace;
    f.turn.slerp(n.pose.turn, 1 - Math.exp(-dt * 1.6));
    // Said once each.
    TOLD.forEach(([act, day, title, under], k) => {
      if (k <= n.told || act !== s.act || (day && s.t / 86_400 < day)) return;
      n.told = k;
      hud.title(title, under, 7);
    });
    if (s.act !== 'done') return;
    nova = null;
    arrive(n.to, n.by, n.pose);
    hud.title(n.by.name, n.by.note, 10);
    host.log(`The end of ${n.star.name}`, 'You ran its clock on, and saw it blow up.');
  }
  function sayNova() {
    const { run: s, star } = nova!;
    const days = s.t / 86_400;
    const pace = s.pace / 86_400;
    hud.hint(s.act === 'in' || s.act === 'back' ? '' : '[,] [.] slower, faster · [N] leave it, and be back in your own time');
    hud.warn('');
    hud.read({
      where: star.name,
      layer: s.t < 0 ? (s.act === 'still' ? 'The last second' : 'Its years go by') : days < 730 ? `Day ${Math.max(1, Math.round(days))}` : `${Math.round(days / 365.25)} years after`,
      rows: [
        ['the year', Math.round(dateOf(f.t).getFullYear() + s.year).toLocaleString('en')],
        ['from it', far(s.far)],
        ['as bright as', s.light > 1e8 ? `${(s.light / 1e9).toPrecision(2)} billion Suns` : s.light > 20 ? `${Number(s.light.toPrecision(2)).toLocaleString('en')} Suns` : 'next to nothing'],
        ['clock', pace > 700 ? `${Math.round(pace / 365.25).toLocaleString('en')} years a second` : pace > 0.01 ? `${pace < 10 ? pace.toFixed(1) : Math.round(pace)} days a second` : 'real time'],
      ],
    });
  }

  // ---------- hands

  const read = (): Input => {
    const on = (...c: string[]) => c.some((k) => keys.has(k));
    const pad = navigator.getGamepads().find((p) => p);
    const axis = (k: number) => (pad && Math.abs(pad.axes[k] ?? 0) > 0.14 ? pad.axes[k] : 0);
    return {
      push: (on('KeyW') ? 1 : 0) - (on('KeyS') ? 1 : 0) + (pad?.buttons[7]?.value ?? 0) - (pad?.buttons[6]?.value ?? 0),
      yaw: (on('KeyA') ? 1 : 0) - (on('KeyD') ? 1 : 0) - axis(0),
      pitch: (on('ArrowDown') ? 1 : 0) - (on('ArrowUp') ? 1 : 0) + axis(3),
      roll: (on('ArrowLeft') ? 1 : 0) - (on('ArrowRight') ? 1 : 0) - axis(2),
      rise: (on('KeyR') ? 1 : 0) - (on('KeyF') ? 1 : 0),
      boost: on('ShiftLeft', 'ShiftRight') || !!pad?.buttons[0]?.pressed,
      hold: on('Space') || !!pad?.buttons[1]?.pressed,
    };
  };
  const FLY = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyR', 'KeyF', 'Space'];
  /** H: a wormhole to where the map said, else to the star the nose is on. */
  async function ask() {
    if (gate || opening) return;
    if (!goTo) {
      const near = (await books()).under(system, V.set(0, 0, 1).applyQuaternion(f.turn));
      if (!near || near.id === system.id) return hud.title('A wormhole to where?', 'Point the nose at a star, or choose a place on the map [M].', 5);
      goTo = near;
      hud.title(goTo.name, `${goTo.note} Press [H] again to open a wormhole to it.`, 8);
      return;
    }
    if (tank < 1) return hud.title(`${Math.floor(tank * 100)}% of a wormhole`, 'The tank fills by itself, and faster near a star.', 5);
    if (!clear()) return hud.title('Not here', f.of.hole ? 'It opens, and leads back here. In here every way does.' : f.of.built ? 'It would swallow the station. Fly a few kilometres off first.' : 'It would swallow half the air. Go out into space first.', 5);
    void leap();
  }
  const press = (e: KeyboardEvent) => {
    if (!open || e.metaKey || e.ctrlKey) return;
    if (beyond) {
      if ([...FLY, 'KeyQ', 'KeyE'].includes(e.code)) e.preventDefault();
      if (e.code === 'Escape' && !e.repeat) hud.keys();
      if (e.code === 'Space' && !e.repeat) nudged = true;
      keys.add(e.code);
      return;
    }
    if (nova) {
      if (e.repeat) return;
      if (e.code === 'KeyN') end();
      if (e.code === 'KeyC') view = (view + 1) % 3;
      if (e.code === 'Comma') f.bias = Math.max(1 / 8, f.bias / 2);
      if (e.code === 'Period') f.bias = Math.min(8, f.bias * 2);
      if (e.code === 'Escape') hud.keys();
      return;
    }
    if (map.open) {
      if (e.code === 'Escape' || (e.code === 'KeyM' && !(e.target instanceof HTMLInputElement))) map.close();
      return;
    }
    if (FLY.includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (hold > 0 || outing.press(e.code)) return;
    if (FLY.includes(e.code) && f.goal && !f.stack) {
      aim(null);
      hud.title('Your controls', '', 2);
    }
    if (e.code === 'KeyQ') {
      if (f.goal) {
        if (!f.stack) aim(null);
      } else {
        const o = offered ?? offer();
        if (o) aim(o.goal);
      }
    }
    if (docked() && (e.code === 'Digit1' || e.code === 'Digit2')) take(e.code === 'Digit1' ? 0 : 1);
    if (e.code === 'KeyH') void ask();
    if (e.code === 'KeyN') end();
    if (e.code === 'KeyM') {
      e.preventDefault(); // or it is typed into the map's search
      keys.clear();
      map.show();
    }
    if (e.code === 'KeyC') view = (view + 1) % 3;
    if (e.code === 'KeyE' && sound) {
      sound.music = !sound.music;
      hud.title(sound.music ? 'Music on' : 'Music off', '', 1.5);
    }
    if (e.code === 'Comma') f.bias = Math.max(1 / 64, f.bias / 2);
    if (e.code === 'Period') f.bias = Math.min(64, f.bias * 2);
    if (e.code === 'Escape') hud.keys();
  };
  const release = (e: KeyboardEvent) => keys.delete(e.code);
  const letGo = () => keys.clear();
  const down = (e: PointerEvent) => (drag.on = open && !map.open && e.button === 0);
  const move = (e: PointerEvent) => {
    if (!drag.on) return;
    drag.yaw -= e.movementX * 0.004;
    drag.pitch = Math.max(-1.4, Math.min(1.4, drag.pitch - e.movementY * 0.004));
    drag.still = 0;
  };
  const stop = () => (drag.on = false);
  const wheel = (e: WheelEvent) => {
    if (open && !map.open) zoom = Math.max(0.5, Math.min(5, zoom * Math.exp(e.deltaY * 0.001)));
  };
  addEventListener('keydown', press);
  addEventListener('keyup', release);
  addEventListener('blur', letGo);
  addEventListener('pointerdown', down);
  addEventListener('pointermove', move);
  addEventListener('pointerup', stop);
  addEventListener('wheel', wheel, { passive: true });

  // ---------- past the end of the fall (fourth.ts)

  let beyond: { view: Tesseract; at: Fourth } | null = null;
  let shelves: Tesseract | null = null;
  let dark = 0; // 0–1: how far the picture has gone, on the way in
  let nudged = false; // Space, since the last frame
  let pushed = false;
  const HERE: [string, string][] = [['W S', 'forward and back'], ['A D', 'along the shelves'], ['R F', 'up and down'], ['Q E', 'earlier and later'], ['Shift', 'faster'], ['Space', 'push the book out'], ['↑ ↓ ← →', 'look around, or drag'], ['Esc', 'these keys']];
  /** Made ready while there is time. */
  function shelve() {
    if (shelves) return;
    shelves = createTesseract(host.shelves());
    shelves.set(createFourth(shelves.shelves.length));
    stage.other(shelves.scene, shelves.turn, 60, 1, false);
  }
  function enter() {
    shelve();
    keys.clear();
    drag.yaw = drag.pitch = 0;
    beyond = { view: shelves!, at: createFourth(shelves!.shelves.length, (f.t - left) / 31_557_600) };
    hud.marks([]);
    hud.hint('');
    hud.warn('');
    hud.keys(HERE);
    hud.title('Here time is a place', 'Every shelf is somewhere you have been. Its hours run along it.', 11);
    host.log('The shelves', 'Every place you have been, at every hour it has had.');
  }
  function shelf(dt: number) {
    const { view, at: s } = beyond!;
    const on = (...c: string[]) => (c.some((k) => keys.has(k)) ? 1 : 0);
    s.yaw += drag.yaw;
    s.pitch += drag.pitch;
    drag.yaw = drag.pitch = 0;
    s.tick(dt, { ...STILL, ahead: on('KeyW') - on('KeyS'), side: on('KeyD') - on('KeyA'), rise: on('KeyR') - on('KeyF'), time: on('KeyE') - on('KeyQ'), fast: !!on('ShiftLeft', 'ShiftRight'), yaw: on('ArrowLeft') - on('ArrowRight'), pitch: on('ArrowUp') - on('ArrowDown'), push: nudged });
    nudged = false;
    const place = view.shelves[s.place];
    const now = moment(place, s.w);
    const said = now.date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    const pace = Math.abs(s.speed());
    if (s.wall) {
      hud.read({
        where: place.name,
        layer: place.note,
        rows: [
          ['the hour', `${String(Math.floor(now.hour)).padStart(2, '0')}:${String(Math.floor((now.hour % 1) * 60)).padStart(2, '0')}`],
          ['the day', said],
          ['the season', now.season],
          ...(pace > 1 ? ([['going by', pace > 48 ? `${Math.round(pace / 24)} days a second` : `${Math.round(pace)} h a second`]] as [string, string][]) : []),
        ],
      });
      hud.hint(s.pushing ? '' : s.arriving ? '' : s.fold > 0.5 ? 'Let go to stop here' : `[Space] push the book out · hold [Q] earlier or [E] later · [W] [A] [S] [D] other shelves`);
    } else hud.hint('[W][A][S][D] drift · turn to a shelf');
    view.set(s);
    // Into the book's own light, and out on its road.
    const { edge } = outside(now.hour, now.year);
    if (s.pushing) {
      if (!pushed) sound?.knock(0.3);
      stage.cloud.value.set(...edge).clampScalar(0.02, 1);
      stage.veil.value = THREE.MathUtils.smoothstep(s.push, 0.55, 0.97);
      if (s.push >= 1) {
        close();
        host.land(place, now.hour, now.season);
      }
    } else stage.veil.value = dark = Math.max(0, dark - dt / 2.4);
    pushed = s.pushing;
    stage.other(view.scene, view.turn, 60, 0.85);
    marksOf(view.turn, view.near(s).map(({ name, at }) => ({ kind: 'world', name, at })));
  }

  // ---------- the eye

  function look(dt: number) {
    const b = f.of;
    const nose = ahead.set(0, 0, 1).applyQuaternion(f.turn);
    const both = docked() && !picked; // it has just come in: the two ships and the wheel round them
    const to = f.goal && (f.goal.to.built && off > 500_000 ? world(f.goal.to) : f.goal.to);
    // How far to look down for the world's edge to lie a little under the middle of the picture.
    const dip = b.of && !b.hole && !tiny(b) && f.at.length() < b.radius * 5 ? Math.max(0, Math.acos(Math.min(1, b.radius / f.at.length())) - 0.1) : 0;
    // Behind the ship, along its nose; behind its way when it flies itself, so that it can be seen to turn round and brake.
    if (both) fwd.set(-0.5, -0.4, -1).normalize().applyQuaternion(f.turn);
    else if (b.built && off < 150) fwd.copy(nose).addScaledVector(f.up, f.goal?.to === b ? -0.6 : -0.3).normalize();
    else if (to && !f.down) {
      if (to !== b) fwd.copy(place(to, f.t, U)).sub(place(b, f.t, V)).sub(f.at);
      else if (b.built) fwd.copy(f.at).negate();
      else fwd.copy(f.vel);
      fwd.normalize().lerp(nose, f.low * Math.max(0, 1 - f.speed / 120)).normalize();
      if (to === b && !tiny(b) && f.at.length() < b.radius * 3) fwd.addScaledVector(f.up, -fwd.dot(f.up) - Math.max(0.12, dip)).normalize();
    } else fwd.copy(nose).addScaledVector(f.up, -dip * (1 - f.low)).normalize();
    if (f.stack) {
      fwd.copy(nose).sub(U.set(0, 1, 0).applyQuaternion(f.turn)); // out to sea: its belly faces there first, then its nose
      fwd.addScaledVector(f.up, -fwd.dot(f.up)).normalize().addScaledVector(f.up, 0.05).normalize();
    }
    up.copy(f.goal || f.down || f.low > 0.4 ? f.up : W.set(0, 1, 0).applyQuaternion(f.turn));
    if (Math.abs(up.dot(fwd)) > 0.97) up.set(0, 1, 0).applyQuaternion(f.turn);
    want.setFromRotationMatrix(M.lookAt(V.set(0, 0, 0), fwd, up));
    cam.slerp(want, 1 - Math.exp(-dt * (docked() ? 1.4 : f.goal ? 1.7 : 4.2)));
    if (!drag.on) {
      drag.still += dt;
      if (drag.still > 2.5 && (keys.size || f.goal)) {
        drag.yaw *= Math.exp(-dt * 1.5);
        drag.pitch *= Math.exp(-dt * 1.5);
      }
    }
    const shake = Math.min(1, f.burn * 0.9 + Math.min(1, f.q / 30_000) * 0.5 + (f.stack ? 0.5 : 0) + (f.push / (4 * G0)) * 0.12) * 0.0035;
    const wob = (k: number) => Math.sin(shaken * (31 + k * 7) + k) * Math.sin(shaken * (17 + k * 3)) * shake;
    shaken += dt;
    const turn = Q.copy(cam).multiply(want.setFromEuler(new THREE.Euler(drag.pitch + wob(1) + (f.stack ? -0.1 : 0.06), drag.yaw + wob(2) + (f.stack ? -0.55 : b.level && !f.goal && f.low < 0.5 ? 0.5 : 0), wob(3), 'YXZ')));
    const ease = 1 - Math.exp(-2.2 * dt);
    focus.lerp(both ? U.set(-PADS[flown.k], -1, 0).applyQuaternion(f.turn) : U.set(0, 0, 0), ease);
    back += ((both ? 54 : 31) - back) * ease;
    const coming = to?.built && off > 150 && off < 30_000 ? 1 : 0; // the ship out of the way: that is what there is to see
    tall += ((both ? 0 : 0.17 + coming * 0.2) - tall) * ease;
    aside += (coming * 0.34 - aside) * ease;
    const behind = (f.stack ? 95 : back) * (view === 2 ? 4 : 1) * zoom;
    eye.set(behind * aside, behind * tall, behind).applyQuaternion(turn).add(focus);
    if (view === 1) eye.set(0, 1.9, 6).applyQuaternion(f.turn);
    else if (b.built && f.at.length() < 400) {
      // Nor inside the station.
      const own = want.copy(turned(b, f.t, want)).invert();
      for (let k = 0; k < 9 && clearance(V.copy(f.at).add(eye).applyQuaternion(own), f.parked) < 1.5; k++) eye.multiplyScalar(0.84);
    }
    if (f.stack && view !== 1) eye.addScaledVector(V.set(0, 0, 1).applyQuaternion(f.turn), -20);
    // Not under the ground.
    if (f.h < 400 && stage.near?.body === b) {
      const at = V.copy(f.at).add(eye);
      const r = at.length();
      const floor = b.radius + stage.near.ground(W.copy(at).divideScalar(r).applyQuaternion(want.copy(turned(b, f.t, want)).invert())) + 1.4;
      if (r < floor) eye.addScaledVector(f.up, floor - r);
    }
    return turn;
  }
  let shaken = 0;

  /** How bright its light is where the ship watches from, as the Sun's here is 1. */
  const sunLit = (light: number) => light / (nova!.run.far / 1.496e11) ** 2;
  const mid = new THREE.Vector3(); // of what it falls on, from the ship
  /** The sun on the ship, and what the world under it throws up at it. */
  function light(dt: number) {
    const b = world(f.of); // at the station, the world it goes round
    const near = off < 900; // the station's shadows too, and its lamps
    stage.shade(near ? 76 + off / 2 : 14);
    stage.key.shadow.intensity = off < 2000 ? THREE.MathUtils.smoothstep(Math.abs(off - 900), 0, 120) : 1;
    if (b.hole && !b.hole.pulse && !b.of) {
      // Nothing but its disc to see by.
      const [red, green, blue] = starTone(b.hole.disk?.heat ?? 5000);
      const much = b.hole.disk ? Math.min(1, (22 / Math.max(3, plunge.r)) ** 1.3) * Math.min(1, b.hole.disk.gain * b.hole.disk.thick) * (plunge.stage === 'inside' ? 1 - plunge.deep() : 1) : 0;
      toSun.copy(f.up).negate();
      stage.key.color.setRGB(red, green, blue);
      stage.key.intensity = 0.25 + 4.5 * much;
      stage.key.position.copy(toSun).multiplyScalar(60).addScaledVector(W.copy(f.vel).normalize(), 22).sub(eye); // its brighter side is the one that comes toward the ship
      stage.key.target.position.copy(eye).negate();
      stage.fill.position.copy(f.up);
      stage.fill.color.setRGB(0.2 + 0.9 * much, 0.21 + 0.88 * much, 0.25 + 0.9 * much);
      stage.fill.groundColor.setRGB(0.12 + 1.2 * much * red, 0.12 + 1.2 * much * green, 0.12 + 1.2 * much * blue);
      stage.fill.intensity = 1;
      return;
    }
    place(f.of, f.t, toSun).add(f.at).negate().normalize();
    if (nova) {
      const { light, warm } = nova.run;
      const [red, green, blue] = starTone(warm);
      const much = Math.min(1.4, sunLit(light) ** 0.45);
      stage.key.color.setRGB(red, green, blue);
      stage.key.intensity = 10 * much;
      stage.key.position.copy(toSun).multiplyScalar(60).addScaledVector(W.set(0, 1, 0).applyQuaternion(f.turn), 14).sub(eye);
      stage.key.target.position.copy(eye).negate();
      stage.fill.position.copy(f.up);
      stage.fill.color.setRGB(0.16 + much * 0.3, 0.17 + much * 0.3, 0.2 + much * 0.32);
      stage.fill.groundColor.setRGB(0.1 + much * 0.5 * red, 0.1 + much * 0.5 * green, 0.1 + much * 0.5 * blue);
      stage.fill.intensity = 1;
      return;
    }
    const out = outing.lit(mid); // the car, as well or instead
    const high = out ? outing.where(U) : U.copy(f.at); // the way up from that world
    if (f.of.built) high.add(around(f.of, f.t, W));
    const r = high.length();
    high.divideScalar(r);
    const mu = high.dot(toSun);
    const dip = -Math.sqrt(Math.max(0, 1 - (b.radius / r) ** 2));
    const clear = b.of ? THREE.MathUtils.smoothstep(mu, dip - 0.01, dip + 0.02) : 1;
    const a = b.air?.haze;
    const km = (f.of.built ? r - b.radius : out ? outing.r.h : f.h) / 1000;
    const thick = 1 / Math.max(0.06, mu + 0.08);
    const through = [0, 1, 2].map((k) => (a ? Math.exp(-(a.gas[k] * a.gasFade * Math.exp(-km / a.gasFade) + (a.dust[k] * 0.3 + a.soot[k]) * a.dustFade * Math.exp(-km / a.dustFade)) * thick) : 1));
    stage.key.color.setRGB(through[0], through[1] * 0.97, through[2] * 0.93);
    stage.key.intensity = 10 * clear;
    lamps += ((near && clear < 0.01 ? 1 : 0) - lamps) * (1 - Math.exp(-1.2 * dt));
    if (near) {
      // The middle of the two, so that both are in the light's box; by night the light is that of the lamps on the deck.
      if (clear < 0.01) {
        toSun.set(0.35, 1, -0.5).normalize().applyQuaternion(turned(CHAKRA, f.t, want));
        stage.key.color.setRGB(1, 0.9, 0.74);
        stage.key.intensity = 0.85 * lamps;
      }
      stage.key.target.position.copy(beside).multiplyScalar(0.5).sub(eye);
      stage.key.position.copy(toSun).multiplyScalar(90 + off).add(stage.key.target.position);
    } else {
      if (out) stage.shade(out);
      else mid.set(0, 0, 0);
      stage.key.target.position.copy(mid).sub(eye);
      stage.key.position.copy(toSun).multiplyScalar(60).add(stage.key.target.position);
    }
    const day = Math.max(0, mu + 0.05) * (b.radius / r) ** 2;
    const tone = b.skin.tones[1];
    const veil = a ? Math.exp(-km / (a.gasFade * 2)) : 0;
    stage.fill.position.copy(high);
    stage.fill.groundColor.setRGB(0.05 + tone[0] * day * 5, 0.055 + tone[1] * day * 5, 0.07 + tone[2] * day * 5.4);
    const burn = Math.max(f.burn, outing.burn);
    if (burn > 0) {
      const c = stage.fill.groundColor; // the glow under it
      c.setRGB(c.r + burn * 0.9, c.g + burn * 0.3, c.b + burn * 0.1);
    }
    stage.fill.color.setRGB(0.06 + veil * day * 1.1, 0.065 + veil * day * 1.6, 0.08 + veil * day * 2.6);
    stage.fill.intensity = 1;
  }

  // ---------- what is heard (sound.ts)

  const feel = (): Feel => {
    const { hole } = f.of;
    if (beyond) return 'shelves';
    if (hold > 0) return 'still';
    if (nova) return nova.run.act === 'years' ? 'way' : nova.run.act === 'still' || (nova.run.act === 'burst' && nova.run.age < 3.5) ? 'still' : nova.run.act === 'burst' ? 'rise' : 'low';
    if (f.stack) return 'rise';
    if (gate) return 'way';
    if (hole && !hole.pulse) return { round: 'hole', last: 'hole', fall: 'fall', inside: plunge.deep() > 0.75 ? 'still' : 'inside', end: 'still' }[plunge.stage] as Feel;
    if (hole || f.down || f.low > 0.4) return 'low';
    return f.goal ? 'way' : 'round';
  };
  /** A pulsar's turning, and how much of a turn it is since its beam went over the ship. */
  function beat() {
    const pulse = f.of.hole?.pulse;
    if (!pulse) return null;
    const pole = W.set(0, 1, 0).applyQuaternion(turned(f.of, f.t, Q));
    const [x, y] = [magnetAt(pole, Math.PI / 2, 0, V).dot(f.at), magnetAt(pole, Math.PI / 2, 0.25, V).dot(f.at)];
    return { every: pulse.every, phase: (((f.t / pulse.every - Math.atan2(y, x) / (2 * Math.PI)) % 1) + 1) % 1 };
  }
  function listen() {
    if (!sound || host.audio!.ctx.state !== 'running') return;
    const mood = feel();
    if (beyond) sound.hear({ mood, shelf: { place: beyond.at.place, hour: beyond.at.w } });
    else if (map.open || nova) sound.hear({ mood });
    else if (outing.out) sound.hear({ mood, inside: view === 1, ...outing.heard() });
    else
      sound.hear({
        mood,
        engine: f.stack ? 1 : Math.min(1, Math.max(f.push, f.lift) / (2.2 * G0)),
        jets: ['KeyA', 'KeyD', 'KeyR', 'KeyF', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((k) => keys.has(k)),
        air: f.of.hole ? 0 : f.q,
        burn: f.burn,
        inside: view === 1,
        mouth: gate ? gate.size * Math.max(0.15, 1 - Math.abs(gate.l) / 5) : opening ? 0.12 : 0,
        tide: f.of.hole ? plunge.tide : 0,
        days: f.of.hole && plunge.home > 20 ? f.t / 86_400 : NaN,
        beam: beat(),
      });
  }

  // ---------- words

  let warned = false;
  function warn(text: string) {
    if (text && !warned) sound?.warn();
    warned = !!text;
    hud.warn(text);
  }
  function say(dt: number) {
    if (nova) return sayNova();
    if (outing.out) return outing.say();
    const b = f.of;
    // Whose pull it is in, and what air.
    let quiet = !!b.built; // the station is no world: nothing to say of its air, nor of the world's round it
    if (b.id !== of) {
      const left = of;
      quiet ||= left === CHAKRA.id;
      of = b.id;
      void stage.approach(world(b));
      if (b.hole) plunge.begin();
      if ((b.of || b.hole) && !f.down && left !== CHAKRA.id) hud.title(b.name, b.note, 7);
    }
    const now = f.down || b.built ? '' : f.h < airTop(b) ? layerAt(b, f.h) : '';
    if (now !== layer) {
      if (quiet) layer = now;
      else if (now && !f.down && white < 0.2) hud.title(now, `${b.name}, ${far(f.h)} up`, 3.5);
      else if (!now && layer && !f.down) hud.title('Space', `No air left to speak of. ${far(f.h)} up`, 4);
      layer = now;
    }
    if (f.down && !wasDown) {
      sound?.knock(0.5);
      const g = b.gm / f.at.lengthSq() / G0;
      const said = b.built ? 'Two ships stand here. Press [1] for Hamsa or [2] for Garuda.' : b.id === 'earth' ? 'Home, but not at your pad.' : `You weigh ${g < 0.02 ? 'next to nothing' : `${Math.round(g * 100)}% of what you do at home`}. ${b.note}`;
      hud.title(b.built ? `Docked at ${b.name}` : b.name, said, 9);
      host.log(b.name, b.note);
    }
    wasDown = !!f.down;
    if (f.down) reached = null;
    else if (b.built) picked = false; // for the next time
    if (reached && !f.goal && !f.down && !f.lost) {
      hud.title(tiny(reached.to) ? `Beside ${reached.to.name}` : `Round ${reached.to.name}`, `${far(f.h)} up, ${fast(f.speed)}`, 5);
      reached = null;
    }
    if (f.goal) reached = f.goal;

    if (b.hole) return sayHole(b);
    since += dt;
    if (since > 0.4) {
      since = 0;
      offered = f.goal ? null : offer();
    }
    const others = [goTo ? (tank < 1 ? `Wormhole to ${goTo.name}: ${Math.floor(tank * 100)}%` : `[H] open a wormhole to ${goTo.name}`) : '', `[M] choose where next`, doomed() ? '[N] run its clock on to the end' : ''];
    let hint = '';
    if (f.goal) {
      const t = f.togo;
      hint = f.stack ? `${f.phase}: the booster has it` : `${f.phase}${f.goal.to === b || t < 60 ? '' : ` · ${long(t)} to go`} · fly it yourself with any key`;
    } else if (docked()) hint = [`${LOOKS.map((l, k) => `[${k + 1}] ${l.name}`).join(' · ')}`, '[W] or [R] lift off', offered?.say, '[M] choose where next'].filter(Boolean).join(' · ');
    else if (f.down) hint = [outing.offer(), '[W] or [R] lift off', offered?.say, ...others].filter(Boolean).join(' · ');
    else if (f.low > 0.4) hint = ['[W] forward · [R] [F] up and down · [Space] hold still', offered?.say].filter(Boolean).join(' · ');
    else hint = [offered?.say, ...others].filter(Boolean).join(' · ');
    if (gate || opening) hint = gate && gate.l < 0 ? '' : 'Hold on';
    hud.hint(white > 0.6 ? '' : hint);
    warn(
      f.lost ? '' : b.built && !f.goal && !f.down && off < 260 && f.speed > 7 && f.vel.dot(beside) > 0 ? 'Too fast for so near: hold [Space]' : f.ice && f.ice.thick > 0.05 && Math.abs(f.ice.z) < 400 && f.ice.flow.length() > 55 ? `Ice ahead at ${fast(f.ice.flow.length())}: hold [Space]` : f.skin > 2700 ? `The skin is at ${degrees(f.skin)}: too hot` : !f.goal && !f.down && b.of && !b.skin.gas && f.climb < -40 && f.h / -f.climb < 14 && f.low > 0.2 ? 'The ground is coming up: hold [Space]' : b.skin.gas && f.h < 0 ? 'There is no ground here: go up' : '',
    );
    const rows: Parameters<typeof hud.read>[0]['rows'] = [
      b.built ? ['from its middle', far(off)] : f.ice && f.low > 0.5 ? ['over the ice', far(Math.abs(f.ice.z))] : ['height', b.of ? far(f.h) : far(f.at.length())],
      ['speed', fast(f.speed)],
      ['you weigh', `${f.force.toFixed(f.force < 10 ? 1 : 0)} g`, f.force > 3.4],
      ['clock', f.warp < 1.5 ? 'real time' : `× ${f.warp < 10 ? f.warp.toFixed(1) : Math.round(f.warp).toLocaleString('en')}`],
      ...(f.burn > 0.04 || f.skin > 900 ? ([['skin', degrees(f.skin), f.skin > 2400]] as [string, string, boolean][]) : []),
      ...(f.mach > 0.4 ? ([['Mach', f.mach.toFixed(1)]] as [string, string][]) : []),
    ];
    const when = dateOf(f.t);
    hud.read({ where: b.of ? b.name : 'Between worlds', layer: `${layer || (docked() ? `Flying ${LOOKS[flown.k].name}` : f.down ? 'On the ground' : b.of ? 'Space' : `${far(f.at.length())} from ${b.name}`)} · ${when.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}`, rows, tank });
  }

  let said = ''; // the last thing said of the fall
  /** The same by a black hole: other instruments, and warnings that mean it. */
  function sayHole(b: Body) {
    const p = plunge;
    const hour = long(3600 * p.home);
    const once = (what: string, title: string, under: string, seconds = 8) => {
      if (said === what) return;
      said = what;
      hud.title(title, under, seconds);
    };
    if (p.stage === 'last') once('last', 'The last stable orbit', `An hour here is ${hour} at home. Lower than this nothing goes round. It falls.`);
    else if (p.stage === 'fall' && p.lightRing) once('ring', 'Where light goes round', 'Look to the side: that light left the back of your own ship.', 6);
    else if (p.stage === 'fall') once('fall', 'Falling', 'No engine can hold this. A wormhole still could, until the horizon.', 6);
    else if (p.stage === 'inside') once('in', 'Past the horizon', 'You felt nothing. From here every way is down, and down is not a place any more. It is later.', 11);
    else if (p.stage === 'round') said = '';
    const way = goTo ? (tank < 1 ? `Wormhole to ${goTo.name}: ${Math.floor(tank * 100)}%` : `[H] open a wormhole to ${goTo.name}`) : '[M] choose where next';
    const hint = gate || opening ? (gate && gate.l < 0 ? '' : 'Hold on') : p.stage === 'round' ? `[W] closer · [S] farther · [Shift] quicker · ${way}` : p.stage === 'last' ? `Hold [W] to let go and fall · [S] back up · ${way}` : p.stage === 'fall' ? (goTo ? way : '[M] choose a way out, while there is one') : '';
    hud.hint(hint);
    const { pulse } = b.hole!;
    warn(
      f.lost ? '' : p.tide > 1.5 ? `Your nose is pulled ${p.tide.toFixed(1)} g harder than your tail: go up [S]` : p.stage === 'last' && p.ready > 0.03 ? `Letting go: ${Math.round(p.ready * 100)}%` : p.stage === 'fall' ? `The horizon in ${long(p.toHorizon)}. After that there is no way back` : '',
    );
    hud.read({
      where: b.name,
      layer: `${{ round: 'Going round', last: 'The last stable orbit', fall: 'Falling', inside: 'Inside', end: 'Inside' }[p.stage]} · ${system.year ? `the year ${Math.round(system.year).toLocaleString('en')}` : `at home it is ${dateOf(f.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}`}`,
      rows: [
        p.stage === 'inside' || p.stage === 'end' ? ['to the end', long(p.left), true] : [pulse ? 'above its ground' : 'above the horizon', far(f.h)],
        ...(pulse ? ([['it turns', pulse.every < 1 ? `${(1 / pulse.every).toFixed(pulse.every < 0.05 ? 0 : 1)} times a second` : `once in ${pulse.every.toFixed(2)} s`]] as [string, string][]) : []),
        ['speed', fast(f.speed)],
        p.tide > 0.02 ? ['nose to tail', `${p.tide.toFixed(p.tide < 1 ? 2 : 1)} g`, p.tide > 1.5] : ['you weigh', `${f.force.toFixed(1)} g`],
        ['clock', f.warp > 0.95 && f.warp < 1.5 ? 'real time' : `× ${f.warp < 10 ? f.warp.toFixed(1) : Math.round(f.warp).toLocaleString('en')}`],
        ...(p.home > 1.02 && p.stage !== 'inside' && p.stage !== 'end' ? ([['an hour here', `${hour} at home`, p.home > 100]] as [string, string, boolean][]) : []),
      ],
      tank,
    });
  }

  const size = new THREE.Vector2();
  /** Where on the screen a way from the eye is, px; NaN if it is not in the picture. */
  function spotter(turn: THREE.Quaternion, fov: number) {
    renderer.getSize(size);
    const tan = Math.tan((fov * Math.PI) / 360);
    const inv = Q.copy(turn).invert();
    return (d: THREE.Vector3): [number, number] => {
      const p = d.applyQuaternion(inv);
      if (p.z > -1e-6) return [NaN, NaN];
      const [x, y] = [p.x / -p.z / tan / (size.x / size.y), p.y / -p.z / tan];
      return Math.abs(x) > 1.02 || Math.abs(y) > 1.02 ? [NaN, NaN] : [((x + 1) * size.x) / 2, ((1 - y) * size.y) / 2];
    };
  }
  function marksOf(turn: THREE.Quaternion, list: { kind: 'world'; name: string; at: THREE.Vector3 }[]) {
    const spot = spotter(turn, 60);
    hud.marks(list.map(({ kind, name, at }) => ({ kind, name, ...(([x, y]) => ({ x, y }))(spot(at)) })));
  }
  /** Where things are in the picture: what it flies to, which way it goes, and the worlds in sight. */
  function mark(turn: THREE.Quaternion, at: THREE.Vector3) {
    const list: Parameters<typeof hud.marks>[0] = [];
    const spot = spotter(turn, fov);
    const target = f.goal?.to.built && off > 500_000 ? undefined : f.goal?.to; // (not before it is where it will be met)
    if (docked()) {
      for (const [k, x] of PADS.entries()) {
        if (picked && k === flown.k) continue;
        const [sx, sy] = spot(V.set(x, DECK + FOOT + 6, 0).applyQuaternion(station.group.quaternion).sub(f.at).sub(eye).normalize());
        list.push({ kind: 'world', x: sx, y: sy, name: LOOKS[k].name, note: `[${k + 1}]` });
      }
    }
    for (const b of bodies) {
      if (b.built && b !== target && off > 3000 && off < 300_000 && !f.stack) {
        const [x, y] = spot(V.copy(beside).sub(eye).normalize());
        list.push({ kind: 'world', x, y, name: b.name, note: far(off) });
        continue;
      }
      if (b === f.of && target !== b) continue;
      place(b, f.t, V).sub(at);
      const d = V.length();
      const wide = b.radius / d;
      // The near ones, the great ones, and the one it is going to.
      if (b !== target && ((b.of !== f.of.id && b.id !== f.of.of && b.of !== 'sun' && b.of !== f.of.of) || wide > 0.25 || b.radius < 2e6 || (f.low > 0.5 && !f.down))) continue;
      if (b === target && b === f.of) continue;
      const [x, y] = spot(V.divideScalar(d));
      list.push({ kind: b === target ? 'goal' : 'world', x, y, name: b.name, note: b === target ? far(d) : undefined });
    }
    if (system.at.lengthSq() > 1e6 && !f.down) {
      const [x, y] = spot(V.copy(system.at).negate().normalize());
      list.push({ kind: 'world', x, y, name: 'Home', note: years(system.at.length() * 3.26156) });
    }
    if (!f.down && f.speed > 60 && f.low < 0.98) list.push({ kind: 'way', x: 0, y: 0, name: '' });
    list.push(...outing.marks(eye, spot));
    const way = list.at(-1);
    if (way?.kind === 'way') [way.x, way.y] = spot(V.copy(f.vel).normalize());
    hud.marks(list);
  }

  const fallNow = () => (f.of.hole && !f.of.hole.pulse ? { v: plunge.v, time: plunge.time } : undefined);
  let fov = 60;
  let ice: Parameters<typeof stage.draw>[0]['ice'];
  /** How strong the light of the star is here: 1 where the Earth is. */
  const sunshine = () => {
    const star = bodies[0];
    if (star.hole) return star.hole.disk || star.hole.pulse ? 1 : 0; // its disc will do
    return ((star.hot ?? 5772) / 5772) ** 4 * (star.radius / 6.957e8) ** 2 * (1.496e11 / place(f.of, f.t, over).add(f.at).length()) ** 2;
  };
  const through = [0, 0];
  const along = new THREE.Vector3();
  const at = new THREE.Vector3();
  const here = { at: new THREE.Vector3(), turn: ship.group.quaternion };
  /** `all`: with everything there is to see on the way to the station, before the eye at once. */
  function frame(dt: number, all = false) {
    bring(dt);
    const turn = look(dt);
    outing.look(dt, eye, turn, drag, zoom, view);
    if (all) off = beside.set(0, 0, -160).applyQuaternion(turn).add(eye).length();
    light(dt);
    const other = ships[1 - flown.k];
    const seen = off < 61_000;
    station.group.visible = seen;
    other.group.visible = seen;
    ship.group.visible = view !== 1 || outing.out;
    here.turn = ship.group.quaternion;
    if (seen) {
      station.turn(spun);
      station.group.position.copy(beside).sub(eye);
      turned(CHAKRA, f.t, station.group.quaternion);
      other.group.position.set(PADS[1 - flown.k], DECK + FOOT, 0).applyQuaternion(station.group.quaternion).add(station.group.position);
      other.group.quaternion.copy(station.group.quaternion);
      other.pose(0, 0, 1, 0);
    }
    // The ship, about the eye.
    ship.group.position.set(0, outing.tall, 0).applyQuaternion(f.turn).sub(eye);
    ship.group.quaternion.copy(f.turn);
    const rare = f.of.air ? Math.min(1, Math.max(0, f.h / 60_000)) : 1;
    ship.U.thin.value = rare;
    if (all) ship.pose(1, 1, 1, 1, f.wind);
    else ship.pose(f.stack ? 0 : Math.min(1, f.push / (2.2 * G0)), f.low > 0.02 || f.lift > 2 ? Math.min(1, f.lift / (2.2 * G0)) : 0, f.down ? 1 : f.of.built ? THREE.MathUtils.smoothstep(off, 320, 220) : f.h < 700 && f.climb < 2 ? Math.min(1, (700 - f.h) / 200) : 0, f.burn, f.wind, outing.tall);
    if (f.stack) booster.pose(1, rare);
    else if (drop < 0 && booster.group.parent === ship.group) {
      // Let go: it falls back, turning slowly over.
      drop = 0;
      booster.pose(0);
      falling.add(booster.group);
      booster.group.position.set(0, 0, -9.2);
      sound?.knock(0.4);
      hud.title('Booster away', 'It goes home by itself. The ship flies on its own engine now.', 4);
    }
    if (drop >= 0) {
      drop += dt;
      falling.position.copy(ship.group.position).addScaledVector(V.set(0, 0, 1).applyQuaternion(f.turn), -4 - drop * drop * 9).addScaledVector(f.up, -drop * drop * 2);
      falling.quaternion.copy(f.turn).multiply(Q.setFromAxisAngle(V.set(1, 0.2, 0).normalize(), drop * drop * 0.05));
      if (drop > 9) {
        booster.group.removeFromParent();
        drop = -1;
      }
    }
    fov += ((outing.out ? outing.fov : f.push > 25 && !f.goal ? 66 : 60) - fov) * (1 - Math.exp(-3 * dt));
    place(f.of, f.t, at).add(f.at);
    here.at.copy(at);
    const from = V.copy(at).add(eye);
    const deck = f.of.air?.haze.deck;
    const cloud = deck && deck.cover < 1 ? 0 : deck ? 1 - THREE.MathUtils.smoothstep(Math.abs((outing.out ? outing.r.h : f.h) / 1000 - deck.at), 0, deck.thick * 0.6) : 0;
    stage.veil.value = Math.max(white, dark, (nova?.run.flash ?? 0) * 0.94);
    if (nova) stage.cloud.value.set(1, 0.98, 0.95);
    if (dark > 0) stage.cloud.value.setScalar(0);
    if (white > 0) stage.cloud.value.setScalar(0.1 + 0.83 * THREE.MathUtils.smoothstep(f.up.dot(toSun), -0.12, 0.1)); // as light as the day is
    ice = undefined;
    if (f.ice) {
      // How far the eye has come through the ice: along it as it goes round, so that it stays put as the ship does.
      const { of: planet, r, z, out, pole, flow } = f.ice;
      along.copy(out).cross(pole);
      for (const [k, d] of [out, along].entries()) through[k] = (through[k] + flow.dot(d) * dt * f.warp) % (TILE * 64);
      ice = { of: planet, r: r + eye.dot(out), z: z + eye.dot(pole), out, pole, shift: [through[0] + eye.dot(out), through[1] + eye.dot(along)] };
    }
    stage.draw({ ...outing.show(dt, eye), t: f.t, eye: from.clone(), turn, fov, exposure: 0, cloud, ice, mouth: mouthNow(), fall: fallNow(), pace: f.warp, nova: nova ? { face: nova.run.face, warm: nova.run.warm, here: sunLit(nova.run.light), wide: nova.run.wide, t: Math.max(0, nova.run.t), seed: nova.to.wreck!.seed } : undefined, ship: view === 1 && !outing.out ? undefined : here, beside: seen }, dt);
    mark(turn, from);
  }

  const over = new THREE.Vector3();
  /** m from the pad at home, along the ground. */
  const padAway = () => (f.of.id === 'earth' ? over.copy(f.at).normalize().applyQuaternion(Q.copy(turned(f.of, f.t, Q)).invert()).angleTo(upAt(SITE.lon, SITE.lat, W)) * f.of.radius : Infinity);
  const LOST = { crash: 'The ship broke up on the ground.', hit: 'The ship broke up against the station.', heat: 'The ship burnt up in the air.', crush: 'The air crushed the ship.', star: 'The ship came too near the star.', ice: 'The ship flew into the ice of the rings too fast.', torn: 'The tide pulled the ship apart, nose from tail.', '': '' };

  function close() {
    open = false;
    keys.clear();
    outing.reset();
    hud.show(false);
    map.close();
  }

  await stage.approach(body('earth')); // the pictures of what is seen first
  return {
    get open() {
      return open;
    },
    flight,
    outing,
    plunge,
    stage,
    /**
     * Out of the top of the cloud over the pad: `yaw` is the way out to sea in the drive's world, `hours` its clock.
     * `unseen`: only draw it, for its shaders and pictures; the caller draws over that.
     */
    launch(o: { yaw: number; hours: number; date: Date; unseen?: boolean }) {
      const day = Date.UTC(o.date.getFullYear(), o.date.getMonth(), o.date.getDate()) / 1000 - 946_728_000;
      f.t = left = day + (o.hours - SITE.lon / 15) * 3600; // the sun as high here as it is there
      const earth = body('earth');
      const { up: u, east, north } = compass(SITE.lon, SITE.lat);
      const out = east.clone().multiplyScalar(Math.sin(o.yaw)).addScaledVector(north, -Math.cos(o.yaw));
      turned(earth, f.t, Q);
      const spin = V.set(0, 1, 0).applyQuaternion(Q).multiplyScalar(7.2921159e-5);
      const pos = u.clone().multiplyScalar(earth.radius + 30 + CLOUD).applyQuaternion(Q);
      const nose = u.clone().applyQuaternion(Q);
      const roof = out.clone().negate().applyQuaternion(Q);
      f.put({ t: f.t, of: 'earth', at: pos, vel: spin.cross(pos).addScaledVector(nose, 125), turn: new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(W.copy(roof).cross(nose), roof, nose)) });
      f.heading = out;
      f.stack = true;
      ship = ships[flown.k];
      if (booster.group.parent !== ship.group) {
        ship.group.add(booster.group);
        booster.group.position.set(0, 0, -9.2);
        booster.group.quaternion.identity();
      }
      drop = -1;
      aim(dockAt());
      f.stack = true;
      picked = false;
      of = 'earth';
      layer = 'Troposphere';
      wasDown = false;
      white = 1;
      whiten = 0;
      cam.setFromRotationMatrix(M.lookAt(V.set(0, 0, 0), W.copy(out).applyQuaternion(Q), nose));
      if (o.unseen) return frame(0, true);
      open = true;
      hud.show(true);
    },
    /** Straight into orbit, for looking at things (?space=mars). */
    begin(b: Body, land?: { lon: number; lat: number }) {
      outing.reset();
      f.t = left = sinceJ2000(new Date());
      f.orbit(world(b));
      if (b.built) {
        meet(b, f.at, f.vel, f.t, 0);
        f.stand(b, V.set(PADS[flown.k], DECK + FOOT, 0), Q.identity());
      }
      f.stack = false;
      booster.group.removeFromParent();
      drop = -1;
      of = '';
      open = true;
      hud.show(true);
      if (land) aim({ to: b, land });
    },
    /** Straight to the shelves, for looking at them (?space=shelves). */
    enter() {
      f.t = left = sinceJ2000(new Date());
      open = true;
      hud.show(true);
      dark = 1;
      enter();
    },
    get beyond() {
      return beyond?.at;
    },
    get system() {
      return system;
    },
    /** Straight to a place on the star map, by its name. */
    async visit(name: string) {
      const all = await books();
      const p = all.named(name) ?? all.find(name, 1)[0];
      if (!p) return false;
      const to = p.make();
      const by = to.bodies.find((b) => b.id === p.by) ?? to.first;
      await stage.prepare(by);
      arrive(to, by, poseBy(by, f.t, to.sky));
      hud.title(p.kind !== 'galaxy' && by.of ? by.name : p.name, p.kind === 'galaxy' ? p.note : by.note, 8);
      return true;
    },
    sound,
    render(dt: number) {
      if (!open) return;
      listen();
      if (beyond) return shelf(dt);
      white += Math.max(-dt / 2.6, Math.min(dt / 1.1, whiten - white));
      if (map.open) {
        map.follow();
        return;
      }
      if (hold > 0) {
        hold -= dt;
        if (hold <= 1.2 && f.lost) {
          if (f.safe) f.put(f.safe);
          else f.orbit(body('earth'));
          if (f.of.hole) plunge.begin();
          f.aim(null);
          reached = null;
          hud.fade(null);
        }
      } else if (nova) watch(dt);
      else if (gate) pass(dt);
      else if (f.of.hole && !f.lost) {
        plunge.tick(dt, opening ? IDLE : read());
        if (plunge.tide > TORN) f.lost = 'torn';
        if (plunge.stage === 'fall') shelve(); // while there is time
        if (plunge.stage === 'end') {
          dark = Math.min(1, dark + dt / 1.6);
          if (dark >= 1) return enter();
        }
      } else if (!f.lost) {
        f.tick(dt, f.stack || opening || outing.out ? IDLE : read());
        outing.tick(dt, read());
      }
      if (opening) tank = Math.max(0, tank - dt / 3);
      else if (!gate) tank = Math.min(1, tank + (dt / FILL) * (1 + 3 * Math.min(1.5, sunshine())));
      if (f.lost && hold <= 0) {
        hold = 4.2;
        sound?.knock(0.9);
        hud.fade(`${LOST[f.lost]} Back to ${f.lost === 'hit' ? 'over its deck' : 'your last safe orbit'}.`);
      }
      say(dt);
      frame(dt);
      // Home: the last of the way down is the drive's.
      if (f.of.id === 'earth' && !f.stack && f.h < 1500 && f.climb < 1 && padAway() < 2500) {
        whiten = 1;
        if (white >= 1 || f.h < 250) {
          close();
          host.home(`Home. ${long(f.t - left)} have gone by here`, (((f.t / 3600 + 12 + SITE.lon / 15) % 24) + 24) % 24);
        }
      }
    },
    close,
    dispose() {
      for (const [k, h] of [['keydown', press], ['keyup', release], ['blur', letGo], ['pointerdown', down], ['pointermove', move], ['pointerup', stop], ['wheel', wheel]] as const) removeEventListener(k, h as EventListener);
      hud.dispose();
      map.dispose();
    },
  };
}
export type Space = Awaited<ReturnType<typeof createSpace>>;
