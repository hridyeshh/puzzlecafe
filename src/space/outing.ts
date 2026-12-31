// The car the ship carries, out: let down from the ship's belly, driven and flown about the world they are on, and taken in
// again. How it moves is rover.ts's, how it looks car.ts's, what it throws up dust.ts's; space.ts asks this once a frame,
// after the ship. All of it is kept in the world's own frame, metres from its middle, which turns with it.
import * as THREE from 'three/webgpu';
import { vec3 } from 'three/tsl';
import { kit } from '../props.ts';
import { dateOf, density, place, reach, turned } from './bodies.ts';
import { type Car, createCar } from './car.ts';
import { createDust, createTracks } from './dust.ts';
import { FOOT, type Flight, type Input } from './flight.ts';
import { type Hud, KEYS, type Mark, type Reading, degrees, far, fast } from './hud.ts';
import { LOOKS } from './looks.ts';
import { type Drive, type Floor, PARKED, RADIUS, createRover } from './rover.ts';
import { type createShip, flown } from './ship.ts';
import type { Stage } from './stage.ts';

const NAME = 'Mriga';
const TALL = [0.55, 1.6]; // m the ship stands up for it to pass under: at least, and at most
const BAY = -0.9; // z in the ship's frame of the middle of the platform it comes down on
const OUT = 19; // m behind the ship's middle: where it first stops
const NEAR = 26; // m from the ship: near enough to get in
/** How much there is to throw up where the ground is not plain dust, which is 1. */
const LOOSE: Record<string, number> = { earth: 0.35, venus: 0.3, titan: 0.6, io: 0.8, europa: 0.5, enceladus: 0.8 };
const CARD: [string, string][] = [
  ['W S', 'drive, and brake or back'], ['A D', 'steer'], ['Space', 'brake; stand still in the air'], ['Shift', 'the engine at its tail'], ['R F', 'up on its thrusters, and down'], ['F', 'on wheels: press it to the ground'], ['↑ ↓ ← →', 'nose and sides, in the air'],
  ['G', 'into the ship'], ['Q', 'call the ship'], [', .', 'clock slower, faster'], ['C', 'camera'], ['E', 'music'], ['V', 'sound'], ['Drag', 'look around'], ['Esc', 'these keys'],
];
const LOST = { crash: 'The car broke up.', heat: 'The car burnt up in the air.', lava: 'The car sank into molten rock.', gone: 'The car went too far out to come back.' };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);
const kmh = (v: number) => (Math.abs(v) < 1000 ? `${Math.round(v * 3.6).toLocaleString('en')} km/h` : fast(v));
const FLIP = new THREE.Quaternion(0, 1, 0, 0); // half a turn about the way up

interface Host {
  f: Flight;
  stage: Stage;
  hud: Hud;
  ship: () => ReturnType<typeof createShip>;
  knock: (level: number) => void;
  log: (name: string, note: string) => boolean;
}
interface Pose {
  at: THREE.Vector3;
  turn: THREE.Quaternion;
}
const pose = (): Pose => ({ at: new THREE.Vector3(), turn: new THREE.Quaternion() });

export function createOuting({ f, stage, hud, ship, knock, log }: Host) {
  const floor = (at: THREE.Vector3, out: Floor) => stage.near!.floor!(at, out);
  const r = createRover(floor, f.pull);
  const under: Floor = { at: new THREE.Vector3(), up: new THREE.Vector3(), wet: false, ice: false };
  let own: { car: Car; dust: ReturnType<typeof createDust>; tracks: ReturnType<typeof createTracks> } | null = null;
  let coming: Promise<void> | null = null;
  let act: 'in' | 'down' | 'out' | 'up' = 'in';
  let age = 0; // s of that
  let rolls = false; // it drives out from under the ship by itself, until a key is touched
  let hold = 0; // s of black, and what is done behind it
  let after: (() => void) | null = null;
  let tall = 0; // m the ship stands up now, and will
  let taller = 0;
  let sunk = 0; // 0–1: how far down its platform is
  let hub = RADIUS; // m from the ground to the car's middle, standing
  let away = 0; // m from the ship
  let round = ''; // the world it has been said to be in orbit of
  let shown = 0; // frames it is still drawn for, unseen in the ship, so that its shaders are there when it comes out
  let fell = 0;
  let stood = true;
  let first = true; // nobody has seen its keys

  const [A, B, C, D, sun] = Array.from({ length: 5 }, () => new THREE.Vector3());
  const [Qt, Qi, Q] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()]; // the world's frame to ours, and back
  const M = new THREE.Matrix4();
  const car = pose(); // as it is drawn
  const [lift, down, shut] = [pose(), pose(), pose()]; // the platform now, on the ground, and up in the ship

  // ---------- the platform, and the hole in the ship's belly it leaves
  const std = (hex: number, roughness: number, metalness = 0) => new THREE.MeshStandardNodeMaterial({ color: hex, roughness, metalness });
  const [metal, dark, lamps] = [std(0x6d7278, 0.42, 0.75), std(0x0b0c0e, 0.85), std(0x0a0a0b, 0.8)];
  lamps.emissiveNode = vec3(0.75, 0.88, 1).mul(2.6);
  const [deck, bay] = [new THREE.Group(), new THREE.Group()];
  {
    const [d, h] = [kit(), kit()];
    d.add(metal, new THREE.BoxGeometry(2.7, 0.06, 4.9), 0, -0.03, 0);
    for (const x of [-1, 1]) {
      d.add(dark, new THREE.BoxGeometry(0.46, 0.014, 4.7), x * 1.025, 0.002, 0);
      d.add(lamps, new THREE.BoxGeometry(0.035, 0.035, 4.5), x * 1.36, -0.02, 0);
      h.add(lamps, new THREE.BoxGeometry(0.05, 0.05, 5.1), x * 1.43, 0, 0);
      h.add(lamps, new THREE.BoxGeometry(2.9, 0.05, 0.05), 0, 0, x * 2.53);
    }
    h.add(dark, new THREE.BoxGeometry(2.84, 0.03, 5.06), 0, 0.01, 0);
    d.into(deck);
    h.into(bay);
  }
  const rod = new THREE.CylinderGeometry(0.045, 0.045, 1, 10).translate(0, -0.5, 0);
  const legs = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => {
    const m = new THREE.Mesh(rod, metal);
    m.castShadow = m.receiveShadow = true;
    return { m, x: x * 1.29, z: z * 2.36 };
  });
  /** How low the ship's belly is, in its own frame. */
  const belly = () => Math.min(...LOOKS[flown.k].shell.map((s) => s[3]));
  /** Its hull `z` along it: half its width, its top and its bottom. */
  function hull(z: number): [half: number, top: number, low: number] | null {
    const { shell } = LOOKS[flown.k];
    const k = shell.findIndex((s) => s[0] < z);
    if (k <= 0) return null;
    const t = (shell[k - 1][0] - z) / (shell[k - 1][0] - shell[k][0]);
    return [1, 2, 3].map((j) => shell[k - 1][j] + (shell[k][j] - shell[k - 1][j]) * t) as [number, number, number];
  }
  /** m the ship must stand up, where it is or would be, for the car to come out behind it. */
  function room(by: Pose = f.down!): number {
    let most = TALL[0];
    Q.copy(by.turn).invert();
    for (let z = 1.6; z > -11; z -= 0.8) for (const x of [-1.1, 0, 1.1]) {
      const over = hull(z);
      if (!over) continue;
      floor(ofShip(x, -FOOT, z, A, by), under);
      most = Math.max(most, B.copy(under.at).sub(by.at).applyQuaternion(Q).y + 1.55 - over[2]);
    }
    return most;
  }

  /** Its model and its shaders, while the ship is still on its way down. */
  function ready(): Promise<void> {
    return (coming ??= (async () => {
      const made = await createCar(stage);
      const dust = createDust(stage.behind, stage.cast);
      const all = new THREE.Group().add(made.group, deck, bay, dust.mesh, ...legs.map((l) => l.m));
      all.traverse((o) => (o.visible = true));
      await stage.warm(all);
      stage.hangar.add(made.group, deck, dust.mesh, ...legs.map((l) => l.m));
      own = { car: made, dust, tracks: createTracks(stage.webgl) };
      dust.clear();
      shown = 3;
    })().catch((e) => {
      coming = null;
      throw e;
    }));
  }

  // ---------- where things are

  /** A place of the ship's own frame, in the world's. */
  const ofShip = (x: number, y: number, z: number, out: THREE.Vector3, by: Pose = f.down!) => out.set(x, y, z).applyQuaternion(by.turn).add(by.at);
  /** Put the car on the ground `z` along the ship, its nose the way of the ship's or (−1) of its tail. */
  function stand(z: number, way: 1 | -1) {
    r.put(f.of, ofShip(0, -FOOT, z, A), B.set(0, 0, way).applyQuaternion(f.down!.turn));
    hub = r.h + RADIUS;
  }
  /** Where the platform will lie on the ground. */
  function settle() {
    floor(ofShip(0, -FOOT, BAY, A), under);
    down.at.copy(under.at).addScaledVector(under.up, 0.02);
    const nose = B.set(0, 0, 1).applyQuaternion(f.down!.turn);
    nose.addScaledVector(under.up, -nose.dot(under.up)).normalize();
    down.turn.setFromRotationMatrix(M.makeBasis(C.copy(under.up).cross(nose), under.up, nose));
  }
  /** The platform as far down as it is; with the car on it, if that stands there (`way` as above). */
  function lower(way?: 1 | -1) {
    ofShip(0, belly() + tall, BAY, shut.at);
    lift.at.lerpVectors(shut.at, down.at, sunk);
    lift.turn.copy(f.down!.turn).slerp(down.turn, sunk);
    if (!way) return;
    car.at.set(0, hub - 0.02, 0).applyQuaternion(lift.turn).add(lift.at);
    car.turn.copy(lift.turn);
    if (way < 0) car.turn.multiply(FLIP);
  }

  // ---------- out, and in again

  async function start() {
    if (hold > 1) return;
    if (!own) {
      hud.title(`${NAME} is being made ready`, '', 3);
      try {
        await ready();
      } catch (e) {
        console.error(e);
        return hud.title('The car would not load', 'Press [G] to try again.', 5);
      }
    }
    if (act !== 'in' || !f.down || f.of.built || !stage.near?.floor || stage.near.body !== f.of) return;
    floor(ofShip(0, -FOOT, BAY, A), under);
    if (under.wet) return hud.title('Not on water', 'Set the ship down on dry ground.', 4);
    taller = room();
    if (taller > TALL[1]) {
      const to = level(f.down.at, [0, 16, 32, 50]);
      if (!to) return hud.title('Too rough here', 'The ground comes up too high behind the ship for the car to pass. Set it down somewhere more level.', 5);
      return black(`${LOOKS[flown.k].name} finds more level ground.`, () => {
        f.stand(f.of, to.at, to.turn);
        void start();
      });
    }
    stand(BAY, -1);
    settle();
    act = 'down';
    age = 0;
    round = '';
    f.bias = 1;
    glide();
    ship().group.add(bay);
    bay.position.set(0, belly() - 0.02, BAY);
    const { tracks } = own!;
    const to = stage.near.globe!.group;
    if (tracks.mesh.parent !== to) {
      tracks.clear();
      to.add(tracks.mesh);
    }
    own!.car.U.tone.value.fromArray(f.of.skin.tones[1]).multiplyScalar(0.9);
    hud.keys(CARD, first);
    first = false;
    knock(0.2);
    const name = f.of.name.replace(/^The /, 'the ');
    if (log(`${NAME}, on ${name}`, `You drove there. ${f.of.note}`)) hud.title(NAME, 'The deer that draws the Moon’s chariot: wheels of wire, thrusters at its corners, and the ship’s own engine at its tail.', 8);
  }
  function board() {
    act = 'up';
    age = 0;
    r.vel.set(0, 0, 0);
    mixed = 1; // a cut, as in a film
    f.bias = 1;
    hud.keys(KEYS, false);
  }
  function end() {
    act = 'in';
    tall = sunk = 0;
    f.wait = 1;
    rolls = false;
    bay.removeFromParent();
  }
  /** Beside the ship, facing away from it. */
  function back() {
    stand(-OUT, -1);
    way.set(0, 0, -1).applyQuaternion(f.down!.turn);
    rolls = false;
    mixed = 1;
  }
  function black(text: string, then: () => void) {
    hud.fade(text);
    hold = 3.4;
    after = then;
  }

  /** How the ship would stand on the most level ground there is `far` m from a place, its tail to that. */
  function level(mid: THREE.Vector3, far: number[]): Pose | null {
    const up = mid.clone().normalize();
    const x = new THREE.Vector3(up.y, up.z, up.x).cross(up).normalize();
    const z = up.clone().cross(x);
    let [best, least]: [Pose | null, number] = [null, TALL[1]];
    for (const d of far) for (let k = 0; k < 12; k++) {
      const nose = x.clone().multiplyScalar(Math.cos((k * Math.PI) / 6)).addScaledVector(z, Math.sin((k * Math.PI) / 6));
      const at = mid.clone().addScaledVector(nose, d);
      floor(at, under);
      if (under.wet) continue;
      const to = f.footing(f.of, at.normalize(), nose);
      const needs = room(to) + d / 400;
      if (needs < least) [best, least] = [to, needs];
    }
    return best;
  }
  /** Q: the two together again, wherever the car is. */
  function call() {
    if (r.h > 2 || !r.down) return black(`Back to ${LOOKS[flown.k].name}.`, back);
    if (away < 60) return hud.title(`${LOOKS[flown.k].name} is right here`, 'Drive up to it and press [G].', 4);
    if (r.speed > 1) return hud.title('Stop first', '', 2);
    const to = level(r.at, [30, 42, 56]);
    if (!to) return hud.title('It cannot land here', 'It needs level ground, thirty metres or so from you.', 4);
    black(`${LOOKS[flown.k].name} comes to you.`, () => {
      f.stand(f.of, to.at, to.turn);
      tall = taller = Math.min(TALL[1], room());
      settle();
      mixed = 1;
    });
  }

  // ---------- driving

  const go: Drive = { ...PARKED };
  const COAST: Drive = { ...PARKED, brake: false };
  function drive(dt: number, i: Input) {
    const b = f.of;
    const touched = !!(i.push || i.yaw || i.rise || i.boost || i.hold || i.pitch || i.roll);
    if (touched && rolls) {
      rolls = false;
      glide();
    }
    if (rolls) {
      const left = OUT + A.copy(r.at).sub(f.down!.at).applyQuaternion(Q.copy(f.down!.turn).invert()).z;
      const brake = left < 1.3;
      Object.assign(go, PARKED, { brake, throttle: !brake && r.ahead < 2.8 ? 0.4 : 0, rise: A.copy(r.at).lengthSq() * 0.4 > b.gm ? -1 : 0 }); // (held down where it weighs next to nothing)
      if (brake && r.speed < 0.2) {
        rolls = false;
        glide();
      }
    } else Object.assign(go, { throttle: i.push, steer: i.yaw, brake: i.hold, boost: i.boost, rise: i.rise, pitch: i.pitch, roll: i.roll });
    // The clock runs as it likes while the car stands, or falls free with a long way to go; not under anyone's hands.
    const free = !r.down && !r.flying && !touched;
    if (touched || (r.down && r.speed > 0.3)) f.bias = 1;
    f.wait = free ? clamp(r.h / Math.max(Math.abs(r.climb), 0.15) / 10, 1, 256) : 1;
    r.tick(dt * f.warp, f.warp > 2 ? (r.down ? PARKED : COAST) : go);
    bump();
    if (r.down && !stood && fell < -1.2) knock(Math.min(0.7, -fell / 9));
    stood = r.down > 0;
    fell = r.climb;
    if (!r.lost && r.at.length() > Math.max(reach(b, f.t) * 1.02, b.radius + 60_000)) r.lost = 'gone';
    if (r.lost) {
      knock(0.8);
      black(`${LOST[r.lost]} Another stands by the ship.`, back);
    }
    car.at.copy(r.at);
    car.turn.copy(r.turn);
  }

  /** The ship is solid: its legs to a car on the ground, its hull to one in the air. */
  function bump() {
    if (away > 25) return;
    const { skids } = LOOKS[flown.k];
    Q.copy(f.down!.turn).invert();
    const at = A.copy(r.at).sub(f.down!.at).applyQuaternion(Q); // the car, in the ship's frame
    at.y -= tall;
    /** Push it `far` m along `n` (the ship's frame), and take away what speed it has against that. */
    const push = (n: THREE.Vector3, much: number) => {
      n.applyQuaternion(f.down!.turn);
      r.at.addScaledVector(n, much);
      const into = -r.vel.dot(n);
      if (into <= 0) return;
      if (into > 14) r.lost = 'crash';
      r.vel.addScaledVector(n, into * 1.15);
      if (into > 0.5) knock(Math.min(0.6, into / 10));
    };
    if (at.y < 0) for (const [x, z] of skids) {
      // The leg from the car's middle, along its side and its nose.
      const leg = B.set(x, at.y, z).sub(at).applyQuaternion(f.down!.turn).applyQuaternion(Qi.copy(r.turn).invert());
      const [dx, dz] = [leg.x - clamp(leg.x, -1.12, 1.12), leg.z - clamp(leg.z, -2.1, 2.42)];
      const gap = Math.hypot(dx, dz);
      if (gap > 0.4) continue;
      const n = gap > 1e-3 ? C.set(-dx / gap, 0, -dz / gap) : C.set(leg.x > 0 ? -1 : 1, 0, 0);
      push(n.applyQuaternion(r.turn).applyQuaternion(Q), (gap > 1e-3 ? 0.4 - gap : 1.52 - Math.abs(leg.x)) + 0.001);
    }
    const shell = hull(at.z);
    if (!shell) return;
    const [half, top, low] = shell;
    const [side, over, below] = [half + 0.9 - Math.abs(at.x), top + 0.45 - at.y, at.y + 0.9 - low];
    if (Math.min(side, over, below) <= 0) return;
    if (over < side && over < below) push(C.set(0, 1, 0), over);
    else if (below < side) push(C.set(0, -1, 0), r.down ? 0 : below); // (not into the ground under it)
    else push(C.set(Math.sign(at.x) || 1, 0, 0), side);
  }

  // ---------- dust

  const ground = { pull: new THREE.Vector3(), stops: Infinity };
  /** What there is to throw up at `at`: m/s² down there, and how soon the air stops a grain. */
  function dusty(at: THREE.Vector3) {
    f.pull(at, ground.pull);
    const rho = density(f.of, Math.max(0, at.length() - f.of.radius));
    const stops = 0.12 + 8e-4 / Math.max(rho, 1e-12);
    ground.stops = stops > 3 ? Infinity : stops;
    return LOOSE[f.of.id] ?? 1;
  }
  function stir(dt: number) {
    const { dust, tracks } = own!;
    if (act === 'out' && f.warp < 2) {
      const much = dusty(r.at);
      if (r.down) dust.wheels(dt * much, r, ground);
      const lifts = r.jets.y / 24;
      if (lifts > 0.01 && r.h < 9) {
        floor(r.at, under);
        if (!under.wet) dust.blow(dt * much, under.at, r.up, Math.min(1, lifts * 1.6) * (1 - r.h / 9) ** 2, 1.6, ground);
      }
      if (r.down) own!.car.U.dust.value = Math.min(0.8, own!.car.U.dust.value + r.speed * dt * 1.6e-4 * much);
      tracks.tick(r, 0.35 + 0.6 * much);
    } else if (act === 'in' && !f.down && stage.near?.floor && stage.near.body === f.of && f.h < 45 && f.lift > 1) {
      // The ship's own, as it comes down and goes up.
      const at = A.copy(f.at).applyQuaternion(Qi.copy(turned(f.of, f.t, Qt)).invert());
      const much = dusty(at);
      floor(at, under);
      if (!under.wet) dust.blow(dt * much, under.at, B.copy(at).normalize(), Math.min(1, f.lift / 12) * (1 - f.h / 45) ** 2, 4.5, ground);
    }
  }

  // ---------- the eye

  const [want, kept, from] = [pose(), pose(), pose()];
  let mixed = 1; // 0–1: how far it has come over from where it was
  const way = new THREE.Vector3(0, 0, 1); // the way it looks, level
  let high = 0; // m from the world's middle: the car's height, evened out
  let last = 0; // of the hands on it: which view
  function glide() {
    from.at.copy(kept.at);
    from.turn.copy(kept.turn);
    mixed = 0;
  }
  const film = () => act === 'down' || act === 'up' || rolls;
  /** Look from `want.at` to `to`. */
  const aim = (to: THREE.Vector3, up: THREE.Vector3) => want.turn.setFromRotationMatrix(M.lookAt(want.at, to, up));
  /** Keep the eye over the ground, `least` m of it. */
  function above(least: number) {
    floor(want.at, under);
    const r = want.at.length();
    const low = under.at.length() + least;
    if (r < low) want.at.multiplyScalar(low / r);
  }
  /** Is that place (the world's frame) in the ship? */
  function within(p: THREE.Vector3): boolean {
    if (away > 40) return false;
    const { x, y, z } = C.copy(p).sub(f.down!.at).applyQuaternion(Qi.copy(f.down!.turn).invert());
    const at = hull(z);
    return !!at && Math.abs(x) < at[0] + 0.3 && y - tall > at[2] - 0.25 && y - tall < at[1] + 0.4;
  }
  /** From behind the ship, low, as it is let down and rolls out. */
  function watch() {
    ofShip(-4.7, -FOOT + 1.1, -11.5, want.at);
    above(0.9);
    const near = act === 'up' ? 1 - ease(1.5, 3.4, age) : rolls ? 1 - ease(-12, -3, A.copy(car.at).sub(f.down!.at).applyQuaternion(Q.copy(f.down!.turn).invert()).z) : 0;
    aim(ofShip(0.2, -FOOT + 1.15, -1.5, B).lerp(C.copy(car.at), near), D.copy(want.at).normalize());
    way.set(0, 0, 1).applyQuaternion(car.turn);
    high = car.at.length();
  }
  function chase(dt: number, drag: { yaw: number; pitch: number }, zoom: number, view: number) {
    const up = D.copy(car.at).normalize();
    const nose = A.set(0, 0, 1).applyQuaternion(car.turn);
    nose.addScaledVector(up, -nose.dot(up));
    if (nose.lengthSq() > 0.05) way.lerp(nose.normalize(), 1 - Math.exp(-dt * 3.6));
    way.addScaledVector(up, -way.dot(up)).normalize();
    high = clamp(high + (car.at.length() - high) * (1 - Math.exp(-dt * 8)), car.at.length() - 0.8, car.at.length() + 0.8);
    if (view === 1) {
      // On its roof.
      want.at.set(0, 1.02, 0.2).applyQuaternion(car.turn).add(car.at);
      want.turn.copy(car.turn).multiply(FLIP).multiply(Q.setFromEuler(new THREE.Euler(drag.pitch - 0.03, drag.yaw, 0, 'YXZ')));
      return;
    }
    const long = (7 + 3.5 * ease(6, 70, r.speed)) * zoom * (view === 2 ? 2.8 : 1);
    const mid = B.copy(up).multiplyScalar(high + 0.8); // what it goes round
    want.turn.setFromRotationMatrix(M.lookAt(C.set(0, 0, 0), way, up)).multiply(Q.setFromEuler(new THREE.Euler(drag.pitch - 0.17, drag.yaw, 0, 'YXZ')));
    mid.addScaledVector(C.set(0, 1, 0).applyQuaternion(want.turn), long * 0.055);
    want.at.set(0, 0, long).applyQuaternion(want.turn).add(mid);
    above(0.7);
    for (let k = 0; k < 12 && within(want.at); k++) want.at.lerp(mid, 0.16);
    // Over what stands between it and the car.
    for (const t of [0.3, 0.55]) {
      floor(C.lerpVectors(want.at, mid, t), under);
      const lack = under.at.length() + 0.5 - C.length();
      if (lack > 0) want.at.addScaledVector(up, lack / (1 - t));
    }
    aim(mid, up);
  }

  return {
    r,
    ready,
    /** It is not in the ship, or on its way. */
    get out() {
      return act !== 'in';
    },
    /** Someone may drive it now. */
    get driven() {
      return act === 'out' && !rolls;
    },
    get act() {
      return act;
    },
    get tall() {
      return tall;
    },
    /** Where the ship stands, there is a car to roll out: what to say of that. */
    offer: () => (act === 'in' && f.down && !f.of.built ? '[G] roll the car out' : ''),
    /** A key; true if it was for the car. */
    press(code: string): boolean {
      if (act === 'in') {
        if (code !== 'KeyG' || !f.down || f.of.built) return false;
        void start();
        return true;
      }
      if (code === 'KeyG' || code === 'KeyQ') {
        if (act !== 'out' || hold > 0) return true;
        if (rolls) {
          rolls = false;
          glide();
        } else if (code === 'KeyQ') call();
        else if (away < NEAR && r.speed < 3 && r.h < 1.5) board();
        else hud.title(away < NEAR ? 'Stop first' : 'Too far from the ship', away < NEAR ? '' : 'Drive up to it and press [G]; or stop, and [Q] calls it to you.', 4);
        return true;
      }
      if (['KeyM', 'KeyH', 'KeyN'].includes(code)) {
        hud.title('Get back into the ship first', '', 3);
        return true;
      }
      return (code === 'Comma' || code === 'Period') && r.down > 0 && r.speed > 0.3;
    },
    tick(dt: number, i: Input) {
      if (!own) {
        // On the way down to a place it could drive about in.
        if (!coming && f.of.of && !f.of.built && !f.of.skin.gas && (f.down || f.goal?.land || (f.low > 0.6 && f.h < 20_000))) ready().catch((e) => console.warn('the car:', e));
        return;
      }
      if (hold > 0) {
        hold -= dt;
        if (hold <= 1 && after) {
          after();
          after = null;
          hud.fade(null);
        }
      }
      if (act === 'down') {
        age += dt;
        tall = taller * ease(0, 0.9, age);
        sunk = ease(0.8, 2.9, age);
        lower(-1);
        if (age > 3) {
          act = 'out';
          rolls = true;
          age = 0;
          knock(0.25);
        }
      } else if (act === 'up') {
        // In from behind, up, and the ship down on its legs again.
        const was = age;
        age += dt;
        const z = (s: number) => BAY - 9 * (1 - ease(0, 2.8, s));
        if (age < 3) {
          stand(z(age), 1);
          for (const o of r.wheels) o.rim = (z(age) - z(was)) / Math.max(dt, 1e-3);
          car.at.copy(r.at);
          car.turn.copy(r.turn);
        } else {
          for (const o of r.wheels) o.rim = 0;
          if (was < 3) knock(0.2);
          sunk = 1 - ease(3.1, 5, age);
          tall = taller * (1 - ease(4.8, 5.7, age));
          lower(1);
        }
        if (age > 5.8) {
          end();
          glide();
          knock(0.3);
        }
      } else if (act === 'out') {
        age += dt;
        if (hold <= 0) drive(dt, i);
        lower();
        // Round a world small enough for it.
        const b = f.of;
        if (round !== b.id && !r.down && !r.flying && r.peri > 0 && r.apo < reach(b, f.t) && r.h > 8) {
          round = b.id;
          hud.title(`In orbit round ${b.name.replace(/^The /, 'the ')}`, `In a car. ${kmh(Math.sqrt(b.gm / r.at.length()))} is all it takes here.`, 7);
          log(`Round ${b.name} by car`, 'You drove so fast that the ground fell away as fast as you did.');
        }
      }
      if (act !== 'in') away = A.copy(car.at).sub(f.down!.at).length();
      stir(dt);
    },
    /** The eye's place (from the ship's middle) and how it is turned, changed to where they are for the car. */
    look(dt: number, eye: THREE.Vector3, turn: THREE.Quaternion, drag: { yaw: number; pitch: number }, zoom: number, view: number) {
      Qi.copy(turned(f.of, f.t, Qt)).invert();
      want.at.copy(f.at).add(eye).applyQuaternion(Qi);
      want.turn.copy(Qi).multiply(turn);
      if (act !== 'in') {
        if (film()) watch();
        else {
          if (view !== last) glide();
          chase(dt, drag, zoom, view);
        }
        last = view;
      }
      if (act !== 'in' || mixed < 1) {
        mixed = Math.min(1, mixed + dt / 1.5);
        const k = ease(0, 1, mixed);
        if (k < 1) {
          want.at.lerp(from.at, 1 - k);
          want.turn.slerp(from.turn, 1 - k);
        }
        Qi.copy(turned(f.of, f.t, Qt));
        eye.copy(want.at).applyQuaternion(Qi).sub(f.at);
        turn.copy(Qi).multiply(want.turn);
      }
      kept.at.copy(want.at);
      kept.turn.copy(want.turn);
    },
    /** How wide the eye is open, degrees. */
    get fov() {
      return film() ? 48 : 60 + 12 * ease(15, 120, r.speed);
    },
    /** The middle of what the light falls on, from the ship, and how far round that there are shadows. 0: nothing but the ship. */
    lit(mid: THREE.Vector3): number {
      if (act === 'in') return 0;
      mid.copy(car.at).applyQuaternion(turned(f.of, f.t, Qt)).sub(f.at);
      const d = mid.length();
      if (d > 42) return 9;
      mid.multiplyScalar(0.5);
      return d / 2 + 14;
    },
    /** The car's place from the world's middle, along axes that do not turn. */
    where: (out: THREE.Vector3) => out.copy(car.at).applyQuaternion(turned(f.of, f.t, Qt)),
    /** Everything put where it is seen from `eye` (from the ship's middle); the lamps and flames that light the ground. */
    show(dt: number, eye: THREE.Vector3): { lamps?: Parameters<Stage['draw']>[0]['lamps']; fire?: Parameters<Stage['draw']>[0]['fire'] } {
      if (!own) return {};
      const b = f.of;
      Qi.copy(turned(b, f.t, Qt)).invert();
      const { car: made, dust } = own;
      const at = (o: THREE.Object3D, p: Pose) => {
        o.position.copy(p.at).applyQuaternion(Qt).sub(f.at).sub(eye);
        o.quaternion.copy(Qt).multiply(p.turn);
      };
      const on = act !== 'in';
      if (on || shown > 0) {
        if (!on) {
          // In the ship, where nobody sees it.
          shown--;
          car.at.copy(f.at).applyQuaternion(Qi);
          car.turn.copy(Qi).multiply(f.turn);
        }
        at(made.group, car);
      }
      made.group.visible = on || shown > 0;
      deck.visible = bay.visible = on && sunk > 0;
      for (const { m } of legs) m.visible = deck.visible;
      // The light there.
      place(b, f.t, sun).add(f.at).negate().normalize();
      const up = B.copy(car.at).normalize().applyQuaternion(Qt);
      const lamp = on ? 1 - ease(-0.02, 0.09, up.dot(sun)) : 0;
      const { key, fill } = stage;
      const tone = C.fromArray(b.skin.tones[1]);
      const toward = Math.max(0, D.copy(on ? made.group.position : eye).normalize().dot(sun)); // dust shines most when the sun is behind it
      dust.light.set(key.color.r, key.color.g, key.color.b).multiplyScalar(key.intensity * (0.2 + 0.5 * toward ** 4)).multiply(tone);
      dust.shade.set(fill.color.r + fill.groundColor.r, fill.color.g + fill.groundColor.g, fill.color.b + fill.groundColor.b).multiplyScalar(0.2).addScalar(lamp * 0.05).multiply(tone);
      dust.tick(dt * Math.min(f.warp, 2), ground, A.copy(f.at).add(eye).applyQuaternion(Qi), Qt);
      const lifting = act === 'in' && !f.down && f.h < 140 && f.lift > 0.5 ? { at: place(b, f.t, new THREE.Vector3()).add(f.at).addScaledVector(f.up, -1.6), hard: Math.min(1, f.lift / 18) } : undefined;
      if (!on) return { fire: lifting };

      at(deck, lift);
      const roof = belly() + tall + 0.2;
      for (const { m, x, z } of legs) {
        const [a, c] = [ofShip(x, roof, BAY + z, A), D.set(x, -0.03, z).applyQuaternion(lift.turn).add(lift.at)];
        m.position.copy(a).applyQuaternion(Qt).sub(f.at).sub(eye);
        c.sub(a);
        m.scale.set(1, c.length(), 1);
        m.quaternion.copy(Qt).multiply(Q.setFromUnitVectors(a.set(0, -1, 0), c.normalize()));
      }
      made.U.up.value.copy(up);
      made.U.lamps.value += (lamp - made.U.lamps.value) * (1 - Math.exp(-dt * 3));
      made.U.thin.value = b.air ? Math.min(1, Math.max(0, r.h / 60_000)) : 1;
      const still = act !== 'out' || hold > 0;
      made.pose({ wheels: r.wheels, steer: still ? 0 : r.steer, jets: still ? A.set(0, 0, 0) : r.jets, tail: still ? 0 : r.tail, burn: still ? 0 : r.burn, wind: r.wind, brake: act === 'out' && (go.brake || (go.throttle < 0 && r.ahead > 0.5)) }, dt * Math.min(f.warp, 4));
      const mid = place(b, f.t, new THREE.Vector3()).add(f.at).add(eye).add(made.group.position);
      const beam = new THREE.Vector3(0, -0.05, 1).applyQuaternion(made.group.quaternion).setLength(700 * made.U.lamps.value);
      return {
        lamps: made.U.lamps.value > 0.01 ? { at: new THREE.Vector3(0, 0.15, 2.4).applyQuaternion(made.group.quaternion).add(mid), way: beam } : undefined,
        // Under it that of its thrusters; or, under the ship in the dark, that of the lamps round the hole in its belly.
        fire: !still && r.h < 25 && r.jets.y > 0.3 ? { at: mid.addScaledVector(up, -0.5), hard: 0.3 * Math.min(1, r.jets.y / 14) } : lamp > 0 && away < 30 ? { at: mid.copy(ofShip(0, roof - 0.5, BAY, A)).applyQuaternion(Qt).add(place(b, f.t, new THREE.Vector3())), hard: 0.05 * sunk * lamp } : undefined,
      };
    },
    /** What there is to read. */
    say() {
      const b = f.of;
      const name = LOOKS[flown.k].name;
      const pace = Math.sqrt(b.gm / r.at.length()); // of going round it
      const small = pace < 80;
      const busy = act !== 'out' || rolls || hold > 0;
      const say: string[] = [];
      if (busy) say.push(rolls ? 'Take the wheel with any key' : '');
      else if (away < NEAR && r.h < 1.5) say.push(r.speed < 3 ? '[G] get into the ship' : '', age < 25 ? '[W] drive · [A] [D] steer · [R] up on its thrusters' : '');
      else if (r.flying) say.push('[W] on · [R] [F] up and down · [Space] stand still');
      else if (!r.down && r.h > 20) say.push(r.peri > 0 ? 'Going round · [,] [.] the clock' : 'Falling', '[R] thrusters', '[Q] back to the ship');
      else if (age < 25) say.push('[Shift] the engine at its tail · [R] up on its thrusters · [Space] brake');
      else if (small && r.down && r.speed < pace * 0.8) say.push(`[F] press it down for grip · at ${kmh(pace)} you leave the ground for good`);
      else if (r.down && r.speed < 1 && away > 60) say.push(`[Q] call ${name}`);
      hud.hint(say.filter(Boolean).join(' · '));
      hud.warn(busy ? '' : r.skin > 2400 ? `The skin is at ${degrees(r.skin)}: slow down` : r.climb < -14 && r.h / -r.climb < 5 ? 'The ground is coming up: hold [R]' : '');
      const rows: Reading['rows'] = [
        ['speed', kmh(act === 'out' ? r.speed : 0)],
        ...(r.h > 1 || r.flying ? ([['height', far(r.h)]] as Reading['rows']) : []),
        ['you weigh', `${r.force.toFixed(r.force < 0.095 ? 3 : r.force < 10 ? 2 : 0)} g`, r.force > 5],
        ['to the ship', far(away)],
        ...(r.skin > 700 ? ([['skin', degrees(r.skin), r.skin > 2400]] as Reading['rows']) : []),
        ...(r.mach > 0.6 ? ([['Mach', r.mach.toFixed(1)]] as Reading['rows']) : []),
        ...(small && !r.down && r.h > 8 ? ([['lowest', far(r.peri)], ['highest', r.apo < 1e9 ? far(r.apo) : 'never back']] as Reading['rows']) : []),
        ...(f.warp > 1.5 ? ([['clock', `× ${Math.round(f.warp)}`]] as Reading['rows']) : []),
      ];
      hud.read({ where: b.name, layer: `Driving ${NAME} · ${dateOf(f.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}`, rows });
    },
    /** Where the ship is, for the picture: the way to it from the eye. */
    marks(eye: THREE.Vector3, spot: (d: THREE.Vector3) => [number, number]): Mark[] {
      if (act !== 'out' || away < 40) return [];
      const [x, y] = spot(A.copy(f.up).multiplyScalar(3.5).sub(eye).normalize());
      return [{ kind: 'goal', x, y, name: LOOKS[flown.k].name, note: far(away) }];
    },
    /** What is heard of it (sound.ts). */
    heard() {
      const rims = r.wheels.reduce((sum, o) => sum + Math.abs(o.rim), 0) / 4;
      const on = act === 'out' && hold <= 0;
      return { engine: on ? Math.min(1, Math.max(r.tail / 14, (r.jets.length() / 24) * 0.8)) : 0, wheels: rims, bears: on ? Math.min(1, r.weight / 4) : 0, air: on ? r.q : 0, burn: on ? r.burn : 0 };
    },
    get burn() {
      return act === 'out' ? r.burn : 0;
    },
    /** All as it was before it came out: the ship is somewhere else now. */
    reset() {
      if (act !== 'in') hud.keys(KEYS, false);
      if (after) hud.fade(null);
      end();
      after = null;
      hold = 0;
      mixed = 1;
      own?.dust.clear();
    },
  };
}
export type Outing = ReturnType<typeof createOuting>;
