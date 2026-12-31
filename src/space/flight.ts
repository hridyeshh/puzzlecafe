// The ship, as physics: gravity of everything near, air that drags and burns, an engine that pushes as hard as you like for as
// long as you like (the one invention here), and an autopilot that flies there by the same rules. Pure, SI units, tested
// (flight.test.ts): no drawing, no DOM. It is kept in the frame of whatever holds it: metres from that body's middle, along
// axes that do not turn.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { type Body, G0, airTop, around, body, density, iceAt, kelvin, meet, place, pressure, reach, soundSpeed, speedOf, turned, turning } from './bodies.ts';
import { DECK, PADS, clearance } from './chakra.ts';

export const FOOT = 2.3; // m from the ship's middle to its skids
export const SKIDS = [[0, 5.3], [4.3, -3.4], [-4.3, -3.4]]; // about where those are: m to its left and forward
const LEAN = 0.42; // rad: no steeper than this does it stand
const MASS = 45_000;
const [FLOOR, SIDE, FRONT] = [150, 45, 9]; // m² it shows the air from below and beside, and what its nose drags
const CRUISE = G0;
const BOOST = 4 * G0;

export interface Input {
  push: number; // −1 to 1
  yaw: number; // 1: left
  pitch: number; // 1: nose up
  roll: number; // 1: left side down
  rise: number;
  boost: boolean;
  hold: boolean;
}
export const IDLE: Input = { push: 0, yaw: 0, pitch: 0, roll: 0, rise: 0, boost: false, hold: false };
export interface Goal {
  to: Body;
  /** Set down there, degrees; without it, stay in orbit. */
  land?: { lon: number; lat: number };
  /** Or, at the station, stand on this one of its pads. */
  berth?: number;
}
/** What of the ship is first to touch something: nose, tail, wings, back and belly. */
const TIPS: [number, number, number][] = [[0, 0, 9], [0, 0, -9], [6.5, 0, -5], [-6.5, 0, -5], [0, 2, 0], [0, -1.8, 0]];
interface Safe {
  t: number;
  of: string;
  at: Vector3;
  vel: Vector3;
  turn: Quaternion;
}

/** Too small to go round: the ship stands off it instead. */
export const tiny = (b: Body) => b.gm / b.radius < 25;
/** How high the ship circles a world: above its air and its hills. */
export function parking(b: Body): number {
  if (!b.of) return b.radius * 9 * Math.max(1, ((b.hot ?? 5772) / 6000) ** 2); // as near as its skin can stand
  if (tiny(b)) return b.radius * 2 + 150;
  let h = Math.max(b.radius * 0.06, Math.min(b.radius * 0.6, b.skin.relief * 6 + 3000), (b.skin.lumps ?? 0) * b.radius * 2);
  if (b.air) while (density(b, h) > 2e-11 && h < b.radius) h += 10_000;
  return h;
}
const circular = (b: Body, r: number) => Math.sqrt(b.gm / r);

/** The height at which moving at `v` presses on the ship with `q` pascals. */
function heightOf(b: Body, v: number, q: number): number {
  const want = (2 * q) / Math.max(1, v * v);
  if (!b.air || density(b, 0) <= want) return 0;
  let [lo, hi] = [0, airTop(b)];
  for (let k = 0; k < 24; k++) {
    const h = (lo + hi) / 2;
    if (density(b, h) > want) lo = h;
    else hi = h;
  }
  return hi;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
/** Shorten `v` to at most `most`. */
const limit = (v: Vector3, most: number) => (v.lengthSq() > most * most ? v.setLength(most) : v);

export function createFlight(bodies: () => Iterable<Body>, ground: (b: Body, up: Vector3) => number) {
  const f = {
    t: 0,
    of: body('earth'),
    at: new Vector3(),
    vel: new Vector3(),
    turn: new Quaternion(),
    /** On the ground: where, and how it stands, in the world's own frame. */
    down: null as { at: Vector3; turn: Quaternion } | null,
    goal: null as Goal | null,
    phase: '',
    /** Which way to climb out from a pad: a direction along the ground, in the world's own frame. */
    heading: null as Vector3 | null,
    warp: 1,
    bias: 1, // the clock, as the player has set it: times what it would be
    wait: 1, // how fast it may go while the ship stands: the car has the say, if that is out
    safe: null as Safe | null,
    /** The station's pad with another ship on it; -1: none. */
    parked: -1,
    /** Still on its booster. */
    stack: false,
    lost: '' as '' | 'crash' | 'hit' | 'heat' | 'crush' | 'star' | 'ice' | 'torn',
    /** Rings, when it is near their sheet: how far over it, how much ice there is, and how the ship moves through what goes round there. */
    ice: null as { of: Body; r: number; z: number; thick: number; out: Vector3; pole: Vector3; flow: Vector3 } | null,
    // What there is to read:
    h: 0, // m over the ground
    up: new Vector3(0, 1, 0),
    speed: 0, // over the ground when low, else round what holds it
    climb: 0,
    force: 0, // g felt
    push: 0, // m/s² of the engine
    lift: 0, // of the thrusters under it
    thrust: new Vector3(),
    q: 0, // Pa of wind
    mach: 0,
    skin: 3, // K, the hottest of it
    burn: 0, // 0–1: how the air ahead glows
    wind: new Vector3(0, 0, 1), // the way it moves through the air, in its own frame
    low: 0, // 0–1: near enough to the ground to fly like an aeroplane
    togo: 0, // s, as the autopilot reckons
    peri: 0,
    apo: 0,
  };

  // ---------- what pulls on it

  let pulls: { gm: number; at: Vector3; vel: Vector3 }[] = [];
  let moment = 0; // when they stood there
  const pool = Array.from({ length: 60 }, () => ({ gm: 0, at: new Vector3(), vel: new Vector3() }));
  /** Where `b` is from the middle of what holds the ship, and how fast that changes. */
  function from(b: Body, t: number, at: Vector3, vel: Vector3) {
    at.set(0, 0, 0);
    vel.set(0, 0, 0);
    const up = (o: Body, sign: number) => {
      for (let c: Body | undefined = o; c?.of; c = body(c.of)) {
        at.addScaledVector(around(c, t, A), sign);
        vel.addScaledVector(speedOf(c, t, A), sign);
      }
    };
    up(b, 1);
    up(f.of, -1);
  }
  const [A, B, C, D, E, U, W, N] = Array.from({ length: 8 }, () => new Vector3());
  const Q = new Quaternion();
  let core = 0; // GM of all that pulls as one from here: what it goes round, and a mate of that so close to it that from this far the two are one
  function look() {
    pulls = [];
    moment = f.t;
    core = f.of.gm;
    for (const b of bodies()) {
      if (b === f.of || !b.gm) continue;
      // Its star, what this goes round, and what goes round this.
      if (b.id !== f.of.of && b.of !== f.of.id && b.of) continue;
      const p = pool[pulls.length];
      if (!p) break;
      p.gm = b.gm;
      from(b, f.t, p.at, p.vel);
      if (b.of === f.of.id && p.at.lengthSq() * 9 < f.at.lengthSq()) {
        core += b.gm;
        continue;
      }
      pulls.push(p);
    }
  }
  function gravity(x: Vector3, t: number, out: Vector3): Vector3 {
    const r2 = x.lengthSq();
    out.copy(x).multiplyScalar(-core / (r2 * Math.sqrt(r2)));
    for (const p of pulls) {
      const r = N.copy(p.at).addScaledVector(p.vel, t - moment);
      const far = r.length();
      out.addScaledVector(r, -p.gm / far ** 3); // it pulls what holds the ship too
      r.sub(x);
      out.addScaledVector(r, p.gm / r.length() ** 3);
    }
    return out;
  }
  /** What the air does to it moving at `v` through it: m/s². */
  function drag(v: Vector3, rho: number, out: Vector3): Vector3 {
    const s = v.length();
    if (rho < 1e-14 || s < 0.01) return out.set(0, 0, 0);
    const q = (0.5 * rho * s * s) / MASS;
    out.copy(v).divideScalar(s).applyQuaternion(Q.copy(f.turn).invert());
    const { x, y, z } = out;
    return out.set(-q * SIDE * (x * Math.abs(z) + 1.6 * x * Math.abs(x)), -q * FLOOR * (1.5 * y * Math.abs(z) + 2 * y * Math.abs(y)), -q * FRONT * z * Math.abs(z)).applyQuaternion(f.turn);
  }

  // ---------- the autopilot: each gives the push it wants, m/s², and where the nose and the roof should point

  const axis = new Vector3(); // about which what holds the ship turns
  const spin = new Vector3(); // rad/s
  const nose = new Vector3();
  const roof = new Vector3();
  const [to, toVel] = [new Vector3(), new Vector3()];
  let began = 0; // when this trip did
  let cap = BOOST;
  let wish = 1; // how fast the clock may go

  /** Round what holds it, `h` up. True once there. */
  function circle(h: number, dt: number, out: Vector3): boolean {
    const b = f.of;
    const r = f.at.length();
    const want = b.radius + h;
    U.copy(f.at).divideScalar(r);
    const vr = f.vel.dot(U);
    C.copy(f.vel).addScaledVector(U, -vr);
    const vh = C.length();
    const vc = Math.sqrt(core / r);
    if (vh > vc * 0.05) C.divideScalar(vh);
    else C.copy(axis).cross(U).normalize();
    const off = want - r;
    const pace = Math.min(Math.sqrt(2 * 3.5 * Math.max(0, Math.abs(off) - h * 0.01)) * 0.7, Math.abs(off) / 6, b.of ? vc : Infinity); // (a star is so wide that at the pace of going round it, it would take months)
    const tau = Math.max(3, 2 * dt);
    // What must be held up is what going round does not.
    out.copy(U).multiplyScalar((Math.sign(off) * pace - vr) / tau + core / (r * r) - (vh * vh) / r).addScaledVector(C, (vc - vh) / tau);
    nose.copy(out.lengthSq() > 4 ? out : C).normalize();
    roof.copy(U);
    const there = Math.abs(off) < h * 0.02 + 60 && Math.abs(vh - vc) < vc * 0.004 + 0.3 && Math.abs(vr) < vc * 0.006 + 0.5;
    f.togo = Math.abs(off) / Math.max(pace, 1) + Math.abs(vh - vc) / BOOST;
    f.phase = off > 0 && f.h < h * 0.8 ? 'Climbing to orbit' : 'Going into orbit';
    wish = clamp(f.togo / 4, 14, b.of ? 6000 : clamp(Math.sqrt(r ** 3 / core) / 25, 14, 40_000));
    return there;
  }

  /** Off the ground, and up through the air no faster than it bears. */
  function climb(h: number, dt: number, out: Vector3): boolean {
    const b = f.of;
    const r = f.at.length();
    U.copy(f.at).divideScalar(r);
    W.copy(spin).cross(f.at);
    D.copy(f.vel).sub(W); // over the ground
    const vr = D.dot(U);
    C.copy(D).addScaledVector(U, -vr);
    if (f.heading && C.length() < 200) C.copy(f.heading).applyQuaternion(turned(b, f.t, Q)).addScaledVector(U, -C.dot(U)).normalize();
    else if (C.length() > 30) C.normalize();
    else C.copy(axis).cross(U).normalize();
    const v = Math.max(0, f.vel.dot(C)); // round the world, not over it: what an orbit is made of
    const over = Math.max(0, D.dot(C));
    const vc = circular(b, b.radius + h);
    const press = 600 + 20_000 * (1 - smooth(600, 4500, over));
    const clear = 80 + Math.min(b.skin.relief * 4, h * 0.3);
    const level = b.air ? Math.max(heightOf(b, over, press), clear * smooth(0, 60, over)) : clear + (h - clear) * (v / vc) ** 2;
    const vMax = b.air ? Math.sqrt((2 * 24_000) / Math.max(density(b, f.h), 1e-9)) : Infinity;
    const straight = f.h < 60 + Math.min(1500, b.radius * 0.0003);
    const tau = Math.max(1.6, 2 * dt);
    const along = straight ? 0 : clamp(Math.min(vc * 1.002 - v, vMax - over) / tau, -10, 2.1 * G0);
    const rise = straight ? clamp(6 + f.h * 0.28, 0, Math.min(vMax, 160)) : clamp((level - f.h) / 9, -200, Math.min(vMax, 60 + over * 0.6));
    out.copy(U).multiplyScalar(clamp((rise - vr) / tau, -0.8 * G0, 1.4 * G0) + b.gm / (r * r) - (v * v) / r).addScaledVector(C, along);
    // Straight up it goes standing on its tail only with the booster; by itself it rises level.
    nose.copy(C).multiplyScalar(Math.max(over, 40)).addScaledVector(U, clamp(vr, 0, Math.max(over, 60) * 2)).normalize();
    roof.copy(U);
    if (f.stack) {
      nose.copy(out).normalize();
      roof.copy(C).negate();
      if (over > 2300 || f.h > 70_000) f.stack = false;
    }
    f.togo = (vc - v) / (2 * G0);
    f.phase = 'Climbing to orbit';
    wish = clamp(1 + f.h / 1200, 1, 9) * (density(b, f.h) > 3 ? 4 : 1);
    return v > vc * 0.985 || (v > vc * 0.75 && f.h > h);
  }

  /** Straight there, pushing half the way and braking the other half, round whatever is in the way. */
  function cross(b: Body, g: Vector3, dt: number, out: Vector3): boolean {
    from(b, f.t, to, toVel); // ponytail: once a step; the far worlds barely move in one
    const wide = b.radius + parking(b);
    A.copy(to).sub(f.at);
    const los = A.normalize();
    // Beside it, so as to go round it with its own turning.
    turned(b, f.t, Q);
    B.set(0, 1, 0).applyQuaternion(Q);
    C.copy(los).cross(B);
    if (C.lengthSq() < 0.01) C.copy(los).cross(B.set(1, 0, 0));
    if (tiny(b)) C.copy(los).setLength(-wide); // or on this side of it
    if (b.level) {
      // Over the sunlit side of the rings it lies in.
      place(b, f.t, C);
      E.set(0, 1, 0).applyQuaternion(turned(body(b.of), f.t, Q));
      C.copy(E).multiplyScalar(-Math.sign(C.dot(E)) * wide * 0.62).addScaledVector(los, -wide * 0.5);
    }
    else C.setLength(wide * 1.25);
    const way = D.copy(to).add(C).sub(f.at);
    const far = way.length();
    way.divideScalar(far);
    const vc = circular(b, wide);
    let pace = Math.min(Math.sqrt(vc * vc + 2 * 0.9 * CRUISE * far), vc + far / 9);
    // The world it leaves (or the star) may be in the way: along its edge, then.
    const round = (x: Vector3, safe: number, gm: number) => {
      const r = x.length();
      if (r > safe * 60) {
        // From afar: past the edge if the line runs through.
        const s = -x.dot(way);
        if (s <= 0 || s > far) return;
        E.copy(x).addScaledVector(way, s);
        const miss = E.length();
        if (miss < safe * 1.2) way.addScaledVector(E, (safe * 1.3 - miss) / Math.max(miss, 1) / s).normalize();
        return;
      }
      const u = E.copy(x).divideScalar(r);
      const dip = Math.asin(Math.min(1, safe / r)) + (r < safe * 1.02 ? clamp((safe * 1.02 - r) / (safe * 0.02), 0, 1) * 0.5 : 0) + 0.03;
      const cos = -way.dot(u);
      if (Math.acos(clamp(cos, -1, 1)) >= dip) return;
      way.addScaledVector(u, cos).normalize();
      way.multiplyScalar(Math.sin(dip)).addScaledVector(u, -Math.cos(dip));
      pace = Math.min(pace, 0.85 * Math.sqrt((CRUISE + gm / (r * r)) * r));
    };
    if (f.of !== b && !(b.built && far < 600_000)) round(f.at, f.of.radius + parking(f.of) * 0.8, f.of.gm); // (a station near by is as high as the ship)
    for (let o = f.of.of ? body(f.of.of) : undefined; o; o = o.of ? body(o.of) : undefined) {
      if (o === b) continue;
      from(o, f.t, N, W);
      round(W.copy(f.at).sub(N), o.radius * (o.of ? 1.3 : 6), o.gm);
    }
    const closing = E.copy(f.vel).sub(toVel);
    const v = closing.dot(way);
    B.copy(way).multiplyScalar(pace).sub(closing); // what it still lacks
    const along = B.dot(way);
    B.addScaledVector(way, -along);
    const top = Math.sqrt(Math.max(0, CRUISE * far + (v * v) / 2));
    f.togo = Math.max(1, (2 * top - v - vc) / CRUISE);
    const tau = Math.max(Math.min(4, 1.5 + far / 5000), 2 * dt, f.togo * 0.004);
    cap = far < wide * 30 ? BOOST : CRUISE;
    limit(B.divideScalar(tau), cap * 0.6);
    out.copy(way).multiplyScalar(clamp(along / tau, -Math.sqrt(cap * cap - B.lengthSq()), Math.sqrt(cap * cap - B.lengthSq()))).add(B).sub(g);
    if (b.of === f.of.id) out.addScaledVector(to, -core / to.length() ** 3); // where it goes falls round the same world
    limit(out, cap);
    nose.copy(out.lengthSq() > 1 ? out : way).normalize();
    roof.copy(f.up);
    f.phase = along > 0 ? `Flying to ${b.name}` : `Braking for ${b.name}`;
    const gone = f.t - began;
    wish = clamp(Math.min(gone + 40, f.togo) / 4, 2, 40_000);
    return f.of === b && f.at.length() < wide * 1.5;
  }

  /** Down to a place on the ground. */
  let round = 0; // 1 or −1 once it has settled which way round
  let laps = 0; // one more time round first
  function descend(site: { lon: number; lat: number }, dt: number, out: Vector3) {
    const b = f.of;
    const RAD = Math.PI / 180;
    turned(b, f.t, Q);
    A.set(Math.cos(site.lat * RAD) * Math.cos(site.lon * RAD), Math.sin(site.lat * RAD), -Math.cos(site.lat * RAD) * Math.sin(site.lon * RAD));
    const base = ground(b, A);
    A.applyQuaternion(Q);
    const r = f.at.length();
    U.copy(f.at).divideScalar(r);
    W.copy(spin).cross(f.at);
    D.copy(f.vel).sub(W);
    const vr = D.dot(U);
    C.copy(A).addScaledVector(U, -A.dot(U));
    const sin = C.length();
    if (sin > 1e-12) C.divideScalar(sin);
    let s = Math.atan2(sin, A.dot(U)) * b.radius;
    const vh = E.copy(D).addScaledVector(U, -vr).length();
    const vc = Math.max(circular(b, b.radius) * 0.99, Math.sqrt(0.12 * G0 * b.radius));
    const top = b.air ? 9.5 : 4.4; // m/s² it brakes at
    const need = (vc * vc) / (2 * top);
    const glide = b.air ? Math.min(b.radius * 1.4, 9_000_000) : Math.min(b.radius * 0.9, 1_800_000);
    const lap = 2 * Math.PI * b.radius;
    if (!round) {
      round = vh > vc * 0.3 && E.dot(C) < 0 ? -1 : 1;
      const run = round > 0 ? s : lap - s;
      laps = vh > vc * 0.3 && run < need + glide * 0.6 ? 1 : 0;
      if (laps && b.radius < 3e5) laps = 0;
    }
    if (round < 0 && s > lap * 0.45) round = 2; // past the far side: now it is the near way
    if (round < 0) {
      C.negate();
      s = lap - s;
    } else if (laps && s < lap * 0.02) laps = -1; // over it: once more
    if (laps === -1 && s > lap * 0.45) laps = 0;
    else if (laps === -1) {
      C.negate();
      s = lap - s;
    } else if (laps === 1 && round > 0) s += lap;
    const height = f.h;
    const over = r - b.radius - base;
    const park = parking(b);
    // Speed for the way left, and the height at which that speed presses on the ship as it should.
    const v = Math.min(vc, Math.sqrt(2 * top * Math.max(0, s)), Math.max(1.5, s / 3));
    const press = 2700 + 7000 * (1 - smooth(300, 1500, v));
    const entry = b.air ? Math.max(heightOf(b, v, press), Math.min(0.32 * s, 30_000) + 70) : Math.min(park, 0.22 * s + 70 + b.skin.relief * smooth(2000, 60_000, s));
    let want = entry + (park - entry) * smooth(need, need + glide, s);
    if (s < 60) want = -5; // over it: down
    want = Math.max(want, s > 400 ? over - height + 60 : -5);
    const bear = b.air ? Math.sqrt((2 * (height > 900 ? 30_000 : 4000)) / Math.max(density(b, height), 1e-9)) : Infinity;
    const tau = Math.max(1.4, 2 * dt);
    const pace = Math.min(v, bear);
    E.copy(D).addScaledVector(U, -vr);
    B.copy(C).multiplyScalar(pace).sub(E);
    limit(B.divideScalar(tau), 1.9 * G0);
    const drop = want - over;
    let fall = drop < 0 ? -Math.min(Math.sqrt(2 * (b.air ? 5 : 3) * -drop) * 0.75, bear * 0.9, -drop / 5 + 1.1, Math.max(vh * 0.45, 90 + height * 0.004)) : Math.min(drop / 5, 300);
    if (s < 60 && height < 90) fall = -Math.min(1.1 + Math.max(0, height - FOOT) * 0.2, 12);
    const vi = f.vel.dot(C);
    out.copy(U).multiplyScalar(clamp((fall - vr) / tau, -1.2 * G0, 2.4 * G0) + b.gm / (r * r) - (vi * vi) / r).add(B);
    // Belly first while it burns, then nose down to the wind, then level.
    const q = 0.5 * density(b, height) * D.lengthSq();
    const speed = D.length();
    if (speed > 90 ? s > 300 : height > 900 && q > 1200) {
      const alpha = b.air ? (0.7 - 0.6 * smooth(1800, 6000, q)) * smooth(0.5, 40, q) : 0;
      N.copy(D).divideScalar(speed);
      E.copy(U).addScaledVector(N, -U.dot(N)).normalize();
      nose.copy(N).multiplyScalar(Math.cos(alpha)).addScaledVector(E, Math.sin(alpha));
      roof.copy(E).multiplyScalar(Math.cos(alpha)).addScaledVector(N, -Math.sin(alpha));
      if (!b.air) nose.copy(C); // over the ground, level, belly to it
      if (!b.air) roof.copy(U);
    } else {
      nose.copy(vh > 6 ? C : N.set(0, 0, 1).applyQuaternion(f.turn)).addScaledVector(U, -nose.dot(U)).normalize();
      roof.copy(U);
    }
    f.togo = s / Math.max(v, 1) + Math.abs(drop) / Math.max(30, -fall);
    f.phase = f.burn > 0.12 ? 'Through the heat' : over < 2500 && s < 6000 ? 'Landing' : 'Coming down';
    const calm = s > need + glide * 1.02;
    wish = calm ? clamp((s - need - glide) / vc / 3, 12, 240) : f.burn > 0.1 ? 13 : b.air && density(b, height) < 1e-6 ? 45 : clamp(height / Math.max(1, -vr) / 6, 1, 45);
  }

  let level = false; // over its pad, and turned as it will stand
  /** On to a pad of the station: round to over the deck, then down as slowly as that asks. */
  function dock(k: number, dt: number, out: Vector3) {
    turned(f.of, f.t, Q);
    D.set(PADS[k], DECK + FOOT, 0).applyQuaternion(Q); // where it will stand
    N.set(0, 0, 1).applyQuaternion(Q); // and look
    A.copy(f.at).sub(D);
    const over = A.dot(axis);
    A.addScaledVector(axis, -over); // how far to one side
    level ||= A.length() < 0.6 && over < 50 && f.vel.length() < 1 && fwd.set(0, 0, 1).applyQuaternion(f.turn).dot(N) > 0.9995 && top.set(0, 1, 0).applyQuaternion(f.turn).dot(axis) > 0.9995;
    if (level && over < 0.02) {
      f.down = { at: new Vector3(PADS[k], DECK + FOOT, 0), turn: new Quaternion() };
      f.goal = null;
      f.phase = '';
      f.vel.set(0, 0, 0);
      out.set(0, 0, 0);
      return;
    }
    let far = over;
    if (level) B.copy(axis).multiplyScalar(-clamp(over / 3, 0.3, 5)).addScaledVector(A, -0.7);
    else {
      const high = f.at.dot(axis);
      if (high < 35) {
        // From beside or under the wheel: out past its rim, and up there.
        E.copy(f.at).addScaledVector(axis, -high);
        const wide = E.length();
        if (wide < 1) E.copy(N);
        E.setLength(125).addScaledVector(axis, wide < 95 ? high : 55);
      } else E.copy(D).addScaledVector(axis, 45);
      far = B.copy(E).sub(f.at).length();
      B.setLength(Math.min(0.85 * Math.sqrt(12 * far), far / 2.5));
    }
    out.copy(B).sub(f.vel).divideScalar(Math.max(1, 2 * dt)).sub(g);
    limit(out, far > 400 ? BOOST : 9);
    nose.copy(far > 250 && out.lengthSq() > 9 ? A.copy(out).normalize() : N); // far off it brakes tail first
    roof.copy(axis);
    f.togo = far / Math.max(1, B.length()) + (level ? 0 : 18);
    f.phase = level ? 'Down on to the deck' : `Coming in to ${f.of.name}`;
    wish = level ? 1 : clamp(far / 400, 1, 5);
  }
  /** Up off the deck before anything else. True while it is at that. */
  function leave(): boolean {
    const high = f.at.dot(axis);
    if (high < 5 || high > 85 || f.at.length() > 110) return false;
    engine.copy(axis).multiplyScalar(clamp(1 + (high - DECK) * 0.25, 1, 12)).sub(f.vel).divideScalar(1.2).sub(g);
    nose.set(0, 0, 1).applyQuaternion(f.turn);
    roof.copy(axis);
    f.togo = 20;
    f.phase = `Leaving ${f.of.name}`;
    wish = 1;
    return true;
  }

  // ---------- a step of play

  const input = { ...IDLE };
  const rates = new Vector3();
  let auto = 1;
  let hot = 0;
  let sinceSafe = 0;
  const engine = new Vector3();
  const [g, air, wind, fwd, top, left] = Array.from({ length: 6 }, () => new Vector3());
  const [q1, q2] = [new Quaternion(), new Quaternion()];

  function hold(b: Body) {
    axis.set(0, 1, 0).applyQuaternion(turned(b, f.t, Q));
    spin.copy(axis).multiplyScalar(turning(b));
  }
  /** Everything there is to read, from where it now is. */
  function read() {
    look();
    const b = f.of;
    const r = f.at.length();
    f.up.copy(f.at).divideScalar(r);
    turned(b, f.t, Q);
    f.h = r - b.radius - ground(b, A.copy(f.up).applyQuaternion(q1.copy(Q).invert()));
    if (b.built) f.up.copy(axis); // over its deck
    sheet();
    f.low = b.built ? 0 : 1 - smooth(0.4, 1, Math.max(f.h / Math.max(b.air ? 90_000 : 0, Math.min(b.radius * 0.03, 60_000)), f.vel.length() / Math.max(circular(b, r) * 0.95, 60)));
    wind.copy(f.vel).sub(A.copy(spin).cross(f.at));
    if (f.ice && !f.down) {
      const among = smooth(4000, 1500, Math.abs(f.ice.z)) * smooth(900, 500, f.ice.flow.length());
      if (among > f.low) {
        // It flies over the ice as over ground.
        f.low = among;
        f.up.copy(f.ice.pole).multiplyScalar(A.set(0, 1, 0).applyQuaternion(f.turn).dot(f.ice.pole) < 0 ? -1 : 1);
        wind.copy(f.ice.flow);
      }
    }
    const rho = density(b, f.h);
    const s = wind.length();
    f.q = 0.5 * rho * s * s;
    f.mach = b.air && rho > 1e-9 ? s / soundSpeed(b, f.h) : 0;
    f.climb = f.vel.dot(f.up);
    f.speed = f.low > 0.02 || f.down ? s : f.vel.length();
    f.wind.copy(s > 1 ? wind : A.set(0, 0, 1).applyQuaternion(f.turn)).normalize().applyQuaternion(q1.copy(f.turn).invert());
    // Sutton and Graves: the heat where the air is stopped, and how hot that makes what glows it away again.
    const flux = 1.74e-4 * Math.sqrt(rho) * s ** 3;
    const star = !b.of ? b : null;
    const shine = star ? 63_000_000 * (star.radius / r) ** 2 * (star.hot ?? 5772) ** 4 / 5772 ** 4 : 0;
    f.skin = Math.max(rho > 1e-6 ? kelvin(b, f.h) : warmth(), ((flux + shine * 0.5) / 4.8e-8) ** 0.25);
    f.burn = clamp((flux / 1.1e6) ** 0.55 - 0.05, 0, 1.15) * smooth(2000, 4800, s); // slower than that it is hot, but the air does not shine
    // Its orbit.
    const v2 = f.vel.lengthSq();
    const en = v2 / 2 - core / r;
    const L2 = A.copy(f.at).cross(f.vel).lengthSq();
    const e = Math.sqrt(Math.max(0, 1 + (2 * en * L2) / (core * core)));
    f.peri = L2 / core / (1 + e) - b.radius;
    f.apo = en < 0 ? L2 / core / (1 - e) - b.radius : Infinity;
  }

  const rung = { of: f.of, r: 0, z: 0, thick: 0, out: new Vector3(), pole: new Vector3(), flow: new Vector3() };
  function sheet() {
    f.ice = null;
    const p = f.of.rings ? f.of : f.of.of ? body(f.of.of) : f.of;
    if (!p.rings) return;
    const { out, pole, flow } = rung;
    out.copy(f.at);
    flow.copy(f.vel);
    if (p !== f.of) {
      out.add(around(f.of, f.t, A));
      flow.add(speedOf(f.of, f.t, A));
    }
    pole.set(0, 1, 0).applyQuaternion(turned(p, f.t, Q));
    rung.z = out.dot(pole);
    out.addScaledVector(pole, -rung.z);
    rung.r = out.length();
    if (Math.abs(rung.z) > 60_000 || rung.r < p.rings[0] || rung.r > p.rings[1]) return;
    out.divideScalar(rung.r);
    flow.addScaledVector(A.copy(pole).cross(out), -Math.sqrt(p.gm / rung.r));
    rung.of = p;
    rung.thick = iceAt(p, rung.r);
    f.ice = rung;
  }

  /** K: how warm its star keeps a dark thing out here. */
  function warmth(): number {
    let star = f.of;
    while (star.of) star = body(star.of);
    const far = star === f.of ? f.at.length() : from(star, f.t, C, E) ?? C.sub(f.at).length();
    return (star.hot ?? 5772) * Math.sqrt(star.radius / (2 * far));
  }

  /** What the hands on the stick ask of the engine. */
  function hand(grav: Vector3, dt: number, out: Vector3) {
    const among = !!f.ice && f.low > 0.05 && f.h > f.of.radius * 0.03;
    const most = among ? (input.boost ? 22 : 7) : f.of.built ? (input.boost ? 14 : 3) : input.boost ? BOOST : CRUISE * (f.low > 0.5 ? 1.6 : 1);
    fwd.set(0, 0, 1).applyQuaternion(f.turn);
    top.set(0, 1, 0).applyQuaternion(f.turn);
    out.copy(fwd).multiplyScalar(input.push * most).addScaledVector(f.low > 0.5 ? f.up : top, input.rise * most * 0.7);
    if (among) wind.copy(f.ice!.flow);
    else wind.copy(f.vel).sub(A.copy(spin).cross(f.at));
    if (input.hold) {
      // Stand still over the ground (or beside whatever holds the ship), and keep standing.
      out.copy(wind).multiplyScalar(-1 / Math.max(1.2, 2 * dt)).sub(grav);
      limit(out, BOOST);
      return;
    }
    if (f.low > 0.01) {
      // Low and slow: thrusters under it bear its weight, and take away what drift there is across the nose.
      const r = f.at.length();
      const across = A.copy(wind).addScaledVector(fwd, -wind.dot(fwd));
      const need = B.copy(across).multiplyScalar(-1 / Math.max(1.1, 2 * dt));
      if (input.rise) need.addScaledVector(f.up, -need.dot(f.up));
      limit(need, 2.2 * G0);
      const level = f.vel.lengthSq() - f.vel.dot(f.up) ** 2;
      if (!among) need.addScaledVector(f.up, f.of.gm / (r * r) - level / r);
      if (!input.push && f.speed < 40) need.addScaledVector(fwd, -wind.dot(fwd) / 2.5);
      out.addScaledVector(need, f.low);
    }
  }

  function go(dt: number) {
    const b = f.of;
    const base = f.t;
    const span = dt * f.warp;
    if (f.down) {
      f.t += span;
      turned(b, f.t, Q);
      settled = Math.min(1, settled + dt / 1.2);
      const k = smooth(0, 1, settled);
      f.at.lerpVectors(came.at, f.down.at, k).applyQuaternion(Q);
      f.turn.slerpQuaternions(came.turn, f.down.turn, k).premultiply(Q);
      hold(b);
      f.vel.copy(spin).cross(f.at);
      read();
      f.force = b.gm / f.at.lengthSq() / G0;
      f.push = f.lift = 0;
      return;
    }
    look();
    const r0 = f.at.length();
    const swing = Math.sqrt(r0 ** 3 / core);
    const inAir = b.air && r0 - b.radius < airTop(b);
    let most = Math.min(swing * 0.012, f.goal ? Math.max(0.05, f.togo * 0.004) : Infinity);
    if (inAir) most = Math.min(most, f.h < 120_000 ? 0.12 : 2);
    if (f.h < 4000) most = Math.min(most, 0.05);
    const steps = clamp(Math.ceil(span / most), 1, 260);
    const h = span / steps;
    let felt = 0;
    for (let k = 0; k < steps; k++) {
      hold(b);
      f.at.addScaledVector(f.vel, h / 2);
      f.t = base + (k + 0.5) * h;
      gravity(f.at, f.t, g);
      const r = f.at.length();
      const height = r - b.radius;
      const rho = inAir ? density(b, height) : 0;
      wind.copy(f.vel).sub(A.copy(spin).cross(f.at));
      drag(wind, rho, air);
      // However strong, it only slows: never turns the ship back.
      limit(air, (wind.length() / h) * 0.6);
      cap = BOOST;
      if (f.goal) {
        fly(h);
        engine.sub(air);
      } else hand(g, h, engine);
      limit(engine, cap);
      f.vel.addScaledVector(g, h).addScaledVector(air, h).addScaledVector(engine, h);
      f.at.addScaledVector(f.vel, h / 2);
      felt = A.copy(air).add(engine).length() / G0;
      if (height < 30_000 && touch()) break;
    }
    if (!f.down) f.t = base + span;
    // It keeps its place against the horizon as it goes round, not against the stars.
    if (!f.goal && b.of && r0 < b.radius * 6 && !tiny(b)) f.turn.premultiply(Q.setFromUnitVectors(f.up, A.copy(f.at).normalize())).normalize();
    f.force += (felt - f.force) * Math.min(1, dt * 6);
    f.thrust.copy(engine);
    A.copy(engine).applyQuaternion(q1.copy(f.turn).invert());
    f.push = Math.max(0, A.z);
    f.lift = Math.max(0, A.y);
    // Whose is it now?
    const r = f.at.length();
    if (b.of && r > reach(b, f.t) * 1.02) swap(body(b.of));
    else
      for (const c of bodies()) {
        if (c.of !== b.id) continue;
        around(c, f.t, B);
        if (B.sub(f.at).length() < reach(c, f.t) * 0.98) {
          swap(c);
          break;
        }
      }
    read();
  }
  /** Give the ship over to `b`'s frame. */
  function swap(b: Body) {
    from(b, f.t, C, E);
    f.at.sub(C);
    f.vel.sub(E);
    f.of = b;
    hold(b);
  }
  /** On the ground? True if it is, whole or not. */
  function touch(): boolean {
    const b = f.of;
    if (b.built) return bump(b);
    if (b.skin.gas || !b.of) return false;
    const r = f.at.length();
    U.copy(f.at).divideScalar(r);
    turned(b, f.t, Q);
    q1.copy(Q).invert();
    const level = b.radius + ground(b, A.copy(U).applyQuaternion(q1)) + FOOT;
    if (r > level) return false;
    wind.copy(f.vel).sub(A.copy(spin).cross(f.at));
    const [sink, slide] = [-wind.dot(U), wind.addScaledVector(U, -wind.dot(U)).length()];
    top.set(0, 1, 0).applyQuaternion(f.turn);
    f.at.copy(U).multiplyScalar(level);
    if (sink > 14 || slide > 45 || top.dot(U) < 0.6) {
      f.lost = 'crash';
      f.vel.set(0, 0, 0);
      return true;
    }
    if (!f.goal?.land && (input.push || input.rise > 0)) {
      f.vel.addScaledVector(U, Math.max(0, sink)); // it is leaving
      return false;
    }
    // Down, facing the way it did; from as it came it settles on its legs.
    came.at.copy(f.at).applyQuaternion(q1);
    came.turn.copy(q1).multiply(f.turn);
    settled = 0;
    f.down = footing(b, U.applyQuaternion(q1), fwd.set(0, 0, 1).applyQuaternion(came.turn));
    f.vel.copy(spin).cross(f.at);
    if (f.goal?.land) f.goal = null;
    f.phase = '';
    return true;
  }
  const M = new Matrix4();
  const came = { at: new Vector3(), turn: new Quaternion() }; // how it was as it touched the ground
  let settled = 1; // 0–1: how far it has come from that to how it stands
  /** How the ship stands with its middle over `up` (the world's own frame) and its nose about `nose`: on its skids, as the ground lies under them. */
  function footing(b: Body, up: Vector3, nose: Vector3) {
    const z = nose.clone().addScaledVector(up, -nose.dot(up)).normalize();
    const x = up.clone().cross(z);
    const spot = (i: number, j: number) => {
      const p = up.clone().multiplyScalar(b.radius).addScaledVector(x, i).addScaledVector(z, j).normalize();
      return p.multiplyScalar(b.radius + ground(b, p));
    };
    const [front, left, right] = SKIDS.map(([i, j]) => spot(i, j));
    const top = left.clone().sub(front).cross(right.clone().sub(front)).normalize();
    const lean = top.angleTo(up);
    if (lean > LEAN) top.lerp(up, 1 - LEAN / lean).normalize();
    const at = front.multiplyScalar(3.4 / 8.7).addScaledVector(left.add(right), 5.3 / 17.4);
    at.addScaledVector(top, Math.max(0, spot(0, 0).sub(at).dot(top) - 0.7)); // (no rock through its belly)
    z.addScaledVector(top, -z.dot(top)).normalize();
    return { at: at.addScaledVector(top, FOOT), turn: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(top.clone().cross(z), top, z)) };
  }
  /** Against the station: a slow touch pushes the ship off, a fast one breaks it. True if there is no more of this step to fly. */
  function bump(b: Body): boolean {
    if (f.down || f.goal || f.at.length() > 110) return !!f.down; // (the autopilot knows its way)
    turned(b, f.t, Q);
    q1.copy(Q).invert();
    A.copy(f.at).applyQuaternion(q1);
    q1.multiply(f.turn);
    let least = 0.45;
    for (const tip of TIPS) {
      const d = clearance(B.set(...tip).applyQuaternion(q1).add(A), f.parked);
      if (d < least) [least, C.x, C.y, C.z] = [d, B.x, B.y, B.z];
    }
    if (least === 0.45) return false;
    const grow = (x: number, y: number, z: number) => clearance(E.set(C.x + x, C.y + y, C.z + z), f.parked) - clearance(E.set(C.x - x, C.y - y, C.z - z), f.parked);
    N.set(grow(0.1, 0, 0), grow(0, 0.1, 0), grow(0, 0, 0.1)).normalize().applyQuaternion(Q); // the way out
    const into = -f.vel.dot(N);
    if (into > 6) {
      f.lost = 'hit';
      f.vel.set(0, 0, 0);
      return true;
    }
    f.at.addScaledVector(N, 0.45 - least);
    f.vel.addScaledVector(N, Math.max(0, into) * 1.3);
    return false;
  }

  /** The autopilot's push for this step, into `engine`. */
  let stage = 0; // 0 still by the ground, 1 away from it
  let met = false; // the station is where this trip will find it
  function fly(h: number) {
    const { to: b, land, berth } = f.goal!;
    const park = parking(f.of);
    if (f.of === b && berth !== undefined) return dock(berth, h, engine);
    if (f.of === b && land) return descend(land, h, engine);
    if (f.of.built && f.of !== b) {
      if (leave()) return;
      stage = 1;
    }
    if (stage === 0) {
      if (f.of.skin.gas || !f.of.of || f.h > park * 0.55 || !climb(park, h, engine)) {
        if (f.h > park * 0.55 || f.of.skin.gas || !f.of.of) stage = 1;
        else return;
      } else stage = 1;
    }
    if (b.built && f.of !== b && !met) {
      // To the station by way of a low orbit: there it comes by.
      const o = body(b.of);
      from(b, f.t, to, toVel);
      if (f.of === o && to.distanceTo(f.at) < 500_000 && toVel.distanceTo(f.vel) < 1500) met = true;
      else if (f.of !== o || f.at.length() > (o.radius + park) * 1.6) return void cross(o, g, h, engine);
      else {
        circle(park, h, engine);
        const r = f.at.length();
        if (Math.abs(A.copy(f.vel).cross(f.at).length() / r / circular(o, r) - 1) > 0.1 || Math.abs(f.vel.dot(f.at)) / r > 800 || f.h > park * 2) return;
        meet(b, f.at, f.vel, f.t, 120_000);
        met = true;
      }
    }
    if (f.of === b && tiny(b)) {
      if (!cross(b, g, h, engine) || E.copy(f.vel).length() > 1) return;
      nose.copy(f.at).negate().normalize(); // and it turns to it: there it is
      roof.copy(axis);
      if (fwd.set(0, 0, 1).applyQuaternion(f.turn).dot(nose) < 0.99) return;
      f.goal = null;
      f.phase = '';
      return;
    }
    if (f.of === b && f.at.length() < (b.radius + park) * 1.6) {
      if (circle(park, h, engine)) {
        if (!b.of) {
          nose.copy(f.at).negate().normalize(); // a star is there to be looked at
          roof.copy(axis);
          if (fwd.set(0, 0, 1).applyQuaternion(f.turn).dot(nose) < 0.99) return;
        }
        f.goal = null;
        f.phase = '';
      }
      return;
    }
    cross(b, g, h, engine);
  }

  /** Turned by hand. */
  function steer(dt: number) {
    const slow = input.boost ? 1 : 0.8;
    // Low, it turns about the way up, however it is banked; out in space about its own.
    A.copy(f.up).applyQuaternion(q1.copy(f.turn).invert()).lerp(B.set(0, 1, 0), 1 - f.low).multiplyScalar(input.yaw * 0.6);
    A.x -= input.pitch * 0.75;
    A.z -= input.roll * 1.3;
    A.multiplyScalar(slow);
    if (f.low > 0.3) {
      // Low: it banks into its turns and comes level by itself.
      top.set(0, 1, 0).applyQuaternion(f.turn);
      fwd.set(0, 0, 1).applyQuaternion(f.turn);
      left.set(1, 0, 0).applyQuaternion(f.turn);
      const flat = 1 - Math.abs(fwd.dot(f.up));
      const bank = Math.atan2(left.dot(f.up), top.dot(f.up)); // left side up
      if (!input.roll) A.z += clamp((bank + input.yaw * 0.55 * smooth(10, 120, f.speed)) * -1.5, -1, 1) * Math.min(1, flat * 3) * f.low;
      if (!input.pitch && f.speed < 60) A.x += clamp(Math.asin(clamp(fwd.dot(f.up), -1, 1)) * 0.9, -0.5, 0.5) * f.low;
    }
    rates.lerp(A, 1 - Math.exp(-dt * 4.5));
    const turnBy = rates.length() * dt;
    if (turnBy > 1e-7) f.turn.multiply(q2.setFromAxisAngle(A.copy(rates).normalize(), turnBy));
  }

  const [there, back] = [new Quaternion(), new Quaternion()];
  let then = NaN; // when those two were so
  return Object.assign(f, {
    /** What gravity does at a place in the frame of the world that holds the ship, which turns: m from its middle, m/s². */
    pull(at: Vector3, out: Vector3) {
      if (then !== f.t) back.copy(turned(f.of, (then = f.t), there)).invert();
      return gravity(E.copy(at).applyQuaternion(there), f.t, out).applyQuaternion(back);
    },
    /** Nothing but turning it, for where something else moves it (plunge.ts). */
    turnBy(dt: number, i: Input) {
      Object.assign(input, i);
      steer(dt);
      f.turn.normalize();
    },
    /** Fly there by itself. Null: hands on. */
    aim(goal: Goal | null) {
      f.goal = goal;
      f.phase = '';
      if (!goal) f.stack = false;
      began = f.t;
      round = laps = 0;
      stage = 0;
      met = level = false;
      f.togo = 1e4;
      if (goal && f.down && !(goal.land && goal.to === f.of)) lift();
    },
    footing,
    /** Set it down at a place (own frame, metres from the middle), standing as `turn` has it. */
    stand(b: Body, at: Vector3, turn: Quaternion) {
      settled = 1;
      f.of = b;
      f.down = { at: at.clone(), turn: turn.clone() };
      f.goal = null;
      go(0);
    },
    put(s: Safe) {
      f.of = body(s.of);
      f.t = s.t;
      f.at.copy(s.at);
      f.vel.copy(s.vel);
      f.turn.copy(s.turn);
      f.down = null;
      f.goal = null;
      f.lost = '';
      f.phase = '';
      hot = 0;
      f.warp = f.wait = 1;
      rates.set(0, 0, 0);
      hold(f.of);
      read();
    },
    /** A round orbit of `b`, `h` up, over the sunny side; the place it goes back to if it is lost. */
    orbit(b: Body, h = parking(b), t = f.t) {
      f.of = b;
      f.t = t;
      // Between the way to its star and across it: half lit.
      A.copy(b.of ? place(b, t, A) : A.set(1, 0.2, 0.4)).normalize().negate();
      B.set(0, 1, 0).applyQuaternion(turned(b, t, Q));
      C.copy(B).cross(A).normalize();
      f.at.copy(A).addScaledVector(C, -0.8).normalize().multiplyScalar(b.radius + h);
      if (b.level) {
        // Over the sunlit side of the rings it lies in, facing it.
        A.set(0, 1, 0).applyQuaternion(turned(body(b.of), t, Q));
        A.multiplyScalar(-Math.sign(place(b, t, C).dot(A)));
        speedOf(b, t, C).normalize();
        f.at.copy(A).multiplyScalar(0.4).addScaledVector(C, -0.92).multiplyScalar(b.radius + h);
      }
      f.vel.copy(B).cross(f.at).setLength(circular(b, b.radius + h));
      fwd.copy(f.vel).normalize();
      top.copy(f.at).normalize();
      if (b.level) {
        f.vel.set(0, 0, 0);
        fwd.copy(C);
        top.copy(A);
      } else if (tiny(b) || !b.of) {
        fwd.copy(top).negate(); // facing it
        top.copy(B);
      }
      top.addScaledVector(fwd, -top.dot(fwd)).normalize();
      f.turn.setFromRotationMatrix(M.makeBasis(A.copy(top).cross(fwd), top, fwd));
      f.down = null;
      f.goal = null;
      f.lost = '';
      hold(b);
      read();
      f.safe = { t, of: b.id, at: f.at.clone(), vel: f.vel.clone(), turn: f.turn.clone() };
    },
    swap,
    /** `dt` seconds of play. */
    tick(dt: number, i: Input) {
      Object.assign(input, i);
      if (f.lost) return;
      if (f.down && (input.push > 0 || input.rise > 0)) lift();
      // The clock: as fast as there is nothing to miss, by what is near and how soon it comes nearer.
      if (f.down) auto = f.wait;
      else if (f.goal) auto = wish;
      else {
        const r = f.at.length();
        const near = Math.max(1, f.ice ? Math.min(f.h, Math.abs(f.ice.z)) : f.h);
        auto = f.low > 0.3 || f.burn > 0.02 ? 1 : clamp(Math.min(near / Math.max(1, Math.abs(f.climb), Math.sqrt(9 * near)) / 7, Math.sqrt(r ** 3 / core) / 22), 1, 20_000);
        for (const p of pulls) auto = Math.min(auto, Math.max(1, B.copy(p.at).sub(f.at).length() / Math.max(1, f.vel.length()) / 7));
      }
      // While it swings round, time waits.
      const askew = f.goal && !f.down ? Math.acos(clamp(fwd.set(0, 0, 1).applyQuaternion(f.turn).dot(nose), -1, 1)) : 0;
      const pace = clamp(auto * (f.goal ? Math.max(1, f.bias) : f.bias) * (askew > 0.35 && f.warp > 12 ? 0.08 : 1), 1, 100_000);
      f.warp *= Math.exp(clamp(Math.log(pace / f.warp), -4.5 * dt, 2 * dt));
      if (Math.abs(f.warp - 1) < 0.02) f.warp = 1;

      // Turning, in the time of whoever is watching.
      if (!f.down) {
        if (f.goal && nose.lengthSq() > 0.5) {
          left.copy(roof).cross(nose);
          if (left.lengthSq() < 1e-4) left.set(1, 0, 0).applyQuaternion(f.turn).addScaledVector(nose, -left.dot(nose));
          left.normalize();
          q2.setFromRotationMatrix(M.makeBasis(left, top.copy(nose).cross(left), nose));
          const off = f.turn.angleTo(q2);
          rates.x = Math.min(rates.x + dt * 1.2, 0.85, off * 1.6 + 0.02);
          f.turn.rotateTowards(q2, rates.x * dt);
          rates.y = rates.z = 0;
        } else {
          steer(dt);
        }
        f.turn.normalize();
      }
      go(dt);
      if (f.lost) return;

      if (f.skin > 3250) hot += dt;
      else hot = Math.max(0, hot - dt);
      if (hot > 2.5) f.lost = f.burn > 0.2 ? 'heat' : 'star';
      else if (!f.of.of && f.at.length() < f.of.radius * 1.02) f.lost = 'star';
      else if (f.h < 0 && pressure(f.of, f.h) > 2e7) f.lost = 'crush';
      else if (f.ice && !f.goal && f.ice.thick > 0.05 && Math.abs(f.ice.z) < 9 && f.ice.flow.lengthSq() > 70 * 70) f.lost = 'ice';
      // Somewhere to come back to.
      sinceSafe += dt;
      if (sinceSafe > 2 && !f.down) {
        const floor = Math.max(airTop(f.of) * 0.5, parking(f.of) * 0.5);
        if (f.peri > floor && f.skin < 1500) {
          sinceSafe = 0;
          f.safe = { t: f.t, of: f.of.id, at: f.at.clone(), vel: f.vel.clone(), turn: f.turn.clone() };
        }
      }
      if (sinceSafe > 2 && f.of.built) {
        sinceSafe = 0;
        f.safe = { t: f.t, of: f.of.id, at: axis.clone().multiplyScalar(DECK + 50), vel: new Vector3(), turn: f.turn.clone() };
      }
      if (sinceSafe > 2 && f.down) {
        sinceSafe = 0;
        const b = f.of;
        const keep = f.at.clone().setLength(b.radius + parking(b));
        f.safe = { t: f.t, of: b.id, at: keep, vel: axis.clone().cross(keep).setLength(circular(b, keep.length())), turn: f.turn.clone() };
      }
    },
  });
  function lift() {
    if (!f.down) return;
    f.down = null;
    f.at.addScaledVector(f.up, 0.3);
    f.vel.addScaledVector(f.up, 1.5);
    began = f.t;
    stage = 0;
  }
}
export type Flight = ReturnType<typeof createFlight>;
