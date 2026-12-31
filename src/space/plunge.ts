// The ship by a black hole, or by a dead star as dense: too strong a pull to fly by hand. It goes round, and W and S take it
// down and up a turn at a time, as weeks of pushing would. Under the last stable orbit nothing goes round: it falls, by the
// same equations as light does (kerr.ts), through the horizon and on to the end. Pure: space.ts draws it and says it.
import { Quaternion, Vector3 } from 'three';
import { type Body, G0, place, turned } from './bodies.ts';
import type { Flight, Input } from './flight.ts';
import { type Fall, type V3, braked, fall, filmSlowed, frame, horizon, lastLeaning, letGo, lightRing, local, on, round, slowed, velocity } from './kerr.ts';

const LIGHT = 299_792_458;
const LONG = 20; // m from the ship's nose to its tail: what a tide pulls on
export const TORN = 6; // g between the two that it does not bear
const LEAN = 0.2; // radians its way leans out of the disc, so that both sides of it are seen
const TURN = 46; // s of play to go round once
const [DOWN, INSIDE] = [34, 44]; // s of play from the last orbit to the horizon, and from there to the end

const smooth = (a: number, b: number, v: number) => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
export type Stage = 'round' | 'last' | 'fall' | 'inside' | 'end';

/** In a world's own frame, what is along the hole's axes (Kerr's: the hole turns about z); and back. */
const ownOf = ([x, y, z]: V3, out: Vector3) => out.set(x, z, -y);
export const holeOf = (v: Vector3): V3 => [v.x, -v.z, v.y];

/** Where a ship first is by `b`: from its middle, how fast it goes, and how it stands: the hole ahead and a little up. */
export function comesTo(b: Body, t: number) {
  const { spin, from } = b.hole!;
  const own = turned(b, t, new Quaternion());
  const o = on(round(from, LEAN, spin), from, 1.1, side(b, t), spin);
  const at = ownOf(o.at, new Vector3()).applyQuaternion(own);
  const vel = ownOf(local(o.at, o.u, spin), new Vector3()).applyQuaternion(own);
  const nose = at.clone().normalize().negate();
  const pole = new Vector3(0, 1, 0).applyQuaternion(own);
  const roof = pole.addScaledVector(nose, -pole.dot(nose)).normalize();
  const left = roof.clone().cross(nose);
  const turn = new Quaternion().setFromAxisAngle(left, 0.13).multiply(standing(left, roof, nose));
  return { at: at.multiplyScalar(b.gm / LIGHT ** 2), vel: vel.multiplyScalar(LIGHT), turn };
}
/** How far round it a ship comes: so that what there is to see behind it soon stands there: its star, or the Milky Way's middle. */
function side(b: Body, t: number): number {
  const v = b.hole!.disk && b.of ? place(b, t, new Vector3()) : new Vector3(0.0549, 0.4838, -0.8734);
  const [x, y] = holeOf(v.applyQuaternion(turned(b, t, new Quaternion()).invert()));
  return Math.atan2(y, x) - 0.6;
}
function standing(x: Vector3, y: Vector3, z: Vector3): Quaternion {
  // Turned so that its own axes are these.
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), z);
  const u = new Vector3(0, 1, 0).applyQuaternion(q);
  return q.premultiply(new Quaternion().setFromAxisAngle(z, Math.atan2(u.clone().cross(y).dot(z), u.dot(y))));
}

export function createPlunge(f: Flight) {
  const s = {
    stage: 'round' as Stage,
    r: 40, // masses
    last: 4, // the last stable orbit
    home: 1, // s that go by far away to one of the ship's
    tide: 0, // g between nose and tail
    left: 0, // s till the end, once it is falling
    toHorizon: 0, // s till the horizon
    lightRing: false, // past where light goes round
    v: [0, 0, 0] as V3, // how fast it goes (of light), along the hole's axes
    time: 0, // of the disc, masses
    ready: 0, // 0–1: how far W has been held at the last orbit, to let go
    /** How far through what is left it is, inside: 0 at the horizon, 1 at the end. */
    deep: () => (ship && plan.end > plan.horizon ? Math.max(0, (ship.tau - plan.horizon) / (plan.end - plan.horizon)) : 0),
  };
  const mass = () => f.of.gm / LIGHT ** 2; // m
  let [up, about] = [0, 0]; // how far through its swing over and under the disc, and round the hole
  let ship: Fall | null = null;
  let plan = { horizon: 0, end: 0 }; // when it gets there, masses, by its own clock
  let eased = 0; // the hand on W or S, softened
  const own = new Quaternion();
  const [was, pole, spin] = [new Vector3(), new Vector3(), new Quaternion()];
  const nose = new Vector3();
  let steered = false;
  let faced = 0; // radians its nose has come round from the hole toward the way it goes
  /** Far out the hole is ahead. Down there it fills half the sky, and the sight is along its edge; and at the end, back at what is left behind. */
  const facing = () => {
    if (s.stage === 'inside' || s.stage === 'end') return 2.1 + 1.0 * smooth(0, 0.8, s.deep());
    return 1.95 * smooth(16, 0, s.r - s.last) + 0.15 * (s.stage === 'fall' ? 1 : 0);
  };

  /** Put the ship where the maths has it, and read its instruments. */
  function show(at: V3, u: readonly [number, number, number, number], dt = 0) {
    const first = !dt;
    const b = f.of;
    const a = b.hole!.spin;
    const m = mass();
    turned(b, f.t, own);
    was.copy(f.at).normalize();
    ownOf(at, f.at).applyQuaternion(own);
    f.up.copy(f.at).normalize();
    // It keeps the hole where it was in the window as it goes round.
    if (was.lengthSq() > 0.5) f.turn.premultiply(spin.setFromUnitVectors(was, f.up)).normalize();
    pole.set(0, 1, 0).applyQuaternion(own);
    const to = first ? facing() : faced + (facing() - faced) * Math.min(1, dt * 1.2);
    f.turn.premultiply(spin.setFromAxisAngle(pole, first ? 0 : faced - to));
    faced = to;
    if (dt && !steered) {
      // And it comes level with the disc by itself.
      nose.set(0, 0, 1).applyQuaternion(f.turn);
      was.set(0, 1, 0).applyQuaternion(f.turn);
      pole.addScaledVector(nose, -pole.dot(nose));
      f.turn.premultiply(spin.setFromAxisAngle(nose, Math.atan2(was.clone().cross(pole).dot(nose), was.dot(pole)) * Math.min(1, dt * 0.5)));
    }
    f.at.multiplyScalar(m);
    s.v = local(at, [...u], a);
    ownOf(s.v, f.vel).applyQuaternion(own).multiplyScalar(LIGHT);
    s.r = frame(at, a).r;
    f.h = b.hole!.pulse ? s.r * m - b.radius : (s.r - horizon(a)) * m;
    f.speed = f.vel.length();
    f.climb = f.vel.dot(f.up);
    s.tide = (2 * f.of.gm * LONG) / (s.r * m) ** 3 / G0;
  }

  return Object.assign(s, {
    /** Onto a round way about what the ship is at. */
    begin(r = f.of.hole!.from) {
      const { spin: a } = f.of.hole!;
      s.stage = 'round';
      s.last = lastLeaning(LEAN, a);
      s.r = Math.max(r, s.last * 1.1);
      s.ready = eased = 0;
      s.lightRing = false;
      [up, about] = [1.1, side(f.of, f.t)];
      ship = null;
      f.goal = null;
      f.down = null;
      f.low = f.burn = f.q = f.mach = f.lift = 0;
      f.ice = null;
      f.skin = 3;
      const o = on(round(s.r, LEAN, a), s.r, up, about, a);
      f.at.set(0, 0, 0);
      show(o.at, o.u);
      s.home = f.of.hole!.film ? filmSlowed(s.r - s.last) : slowed(s.r, a);
    },
    tick(dt: number, i: Input) {
      const { spin: a, film } = f.of.hole!;
      const beat = mass() / LIGHT; // s
      f.turnBy(dt, i);
      steered = !!i.roll;
      const hand = Math.sign(i.push) * Math.min(1, Math.abs(i.push));
      if (s.stage === 'round' || s.stage === 'last') {
        eased += (hand - eased) * (1 - Math.exp(-dt * 3));
        if (Math.abs(eased) < 0.002) eased = 0;
        const before = s.r;
        // Quicker far out, a crawl near the last orbit.
        let r = s.r - eased * 0.055 * (i.boost ? 2.6 : 1) * (s.r - s.last * 0.75) * dt;
        r = Math.min(f.of.hole!.from * 1.5, r);
        if (r <= s.last) {
          r = s.last;
          if (s.stage === 'round') {
            s.stage = 'last';
            eased = 0;
          }
        } else if (r > s.last * 1.004) s.stage = 'round';
        s.ready = s.stage === 'last' && hand > 0 ? Math.min(1, s.ready + dt / 3.2) : Math.max(0, s.ready - dt * 2);
        const way = round(r, LEAN, a);
        const o = on(way, r, up, about, a);
        // ponytail: seen once a turn while the engine works, as in a film of flowers growing: the weeks are on the clock only.
        // By a dead star no faster than it is: there its turning is what there is to see.
        const time = Math.min((dt * 2 * Math.PI) / TURN / o.upRate, f.of.hole!.pulse ? dt / beat / o.u[0] : Infinity); // masses, for the picture
        up += o.upRate * time;
        about += o.turnRate * time;
        s.time += time * o.u[0];
        const push = (i.boost ? 4 : 1) * G0;
        const weeks = Math.abs(before - r) / (2 * r ** 1.5 * ((push * mass()) / LIGHT ** 2));
        const spent = Math.max(time, weeks) * beat;
        s.home = film ? filmSlowed(r - s.last) : slowed(r, a);
        f.t += spent * s.home;
        f.warp = spent / dt;
        f.push = Math.abs(eased) * push;
        f.force += (f.push / G0 - f.force) * Math.min(1, dt * 6);
        show(o.at, o.u, dt);
        if (s.ready >= 1) {
          s.stage = 'fall';
          ship = letGo(o.at, braked(o.at, o.u, 0.98, a), a);
          const run = letGo(o.at, braked(o.at, o.u, 0.98, a), a);
          plan = { horizon: 0, end: 0 };
          const end = floor(a);
          while (frame(run.at, a).r > end) {
            fall(run, plan.horizon ? 0.002 : 0.02, a);
            if (!plan.horizon && frame(run.at, a).r < horizon(a)) plan.horizon = run.tau;
          }
          plan.end = run.tau;
        }
        return;
      }
      if (!ship) return;
      const inside = s.stage !== 'fall';
      // To the horizon in so long, whatever it weighs, and from there to the end; but never slower than it is.
      let step = inside ? Math.max((plan.end - plan.horizon) / INSIDE, Math.min(1 / beat, (plan.end - plan.horizon) / 12)) : plan.horizon / DOWN;
      step = Math.min(step * dt, plan.end - ship.tau);
      if (step > 0) fall(ship, step, a);
      s.time += step * 2;
      f.t += step * beat * s.home;
      f.warp = (step * beat) / dt;
      f.push = f.force = 0;
      show(ship.at, velocity(ship, a), dt);
      s.left = Math.max(0, plan.end - ship.tau) * beat;
      s.toHorizon = Math.max(0, plan.horizon - ship.tau) * beat;
      if (s.r < lightRing(a) * 1.12) s.lightRing = true;
      if (!inside && s.r < horizon(a)) s.stage = 'inside';
      if (inside && (ship.tau >= plan.end - 1e-6 || s.r < floor(a))) s.stage = 'end';
    },
  });
}
/** Where this ends: just over the inner horizon, where all that ever falls in arrives at once and nobody's maths holds. */
const floor = (a: number) => {
  const inner = 1 - Math.sqrt(1 - a * a);
  return Math.max(0.05, inner + 0.1 * (horizon(a) - inner));
};
