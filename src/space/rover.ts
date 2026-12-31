// The car the ship carries, as physics: four sprung wheels on whatever ground there is, each gripping by the weight on it;
// thrusters at its corners and an engine at its tail; and air that drags on it, lifts it and heats it where there is any.
// Pure, SI units, tested (rover.test.ts). It lives in the frame of the world it is on, which turns: a parked car stays put,
// and what that turning does to a moving one is in the sums, so an orbit is one here too.
//
// Invented: only that its engine never runs out. Everything else is what a car of this weight and shape would do.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { PEAK, tyre } from '../physics.ts';
import { type Body, density, kelvin, soundSpeed, turning } from './bodies.ts';

const MASS = 1400; // kg
const INERTIA = new Vector3(2400, 2700, 750); // kg·m² about its left, its up and its nose
export const RADIUS = 0.415; // m, a wheel with nothing on it
export const [TRACK, AXLE] = [1.025, 1.358]; // m from its middle to a wheel's: to the side, and fore or aft
export const DROOP = 0.08; // m a wheel hangs below where it is drawn with no weight on it
const SPRING = 17_000; // N/m, a wheel's spring and its wire tyre one after the other: 20 cm on Earth, 3 on the Moon
const DAMP = 1700; // N per m/s
export const GIVE = 0.34; // of that, what the tyre gives
const TRAVEL = 0.3; // m, then it is on its stops
const STOPS = 200_000; // N/m
export const GRIP = 0.8; // wire mesh and chevrons on dust and rock
const SLICK = 0.4; // and on ice
const ROLLING = 0.04; // what loose ground takes, of the load
const DRIVE = 7; // m/s² the wheels can ask of the ground
const POWER = 300_000 / MASS;
const REVERSE = 8; // m/s
const PRESS = 6; // m/s²: the thrusters, holding it down for grip
const PUSH = 12; // m/s², the engine at its tail
const LIFT = 24; // m/s² at most, of the thrusters under it
// What it shows the air, m²: its nose (and how slippery: 0.2 of 2 m²), its side and its floor; and how much its shape lifts.
const [NOSE, SIDE, FLOOR, WING] = [0.42, 4, 8.6, 1.12];
const VOLUME = 5; // m³ of air it takes the place of: on Venus that carries a quarter of it
const HULL: [number, number, number][] = [
  [0.75, -0.14, 1.7], [-0.75, -0.14, 1.7], [0.8, -0.14, -1.75], [-0.8, -0.14, -1.75],
  [0, 0.12, 2.44], [0.9, 0.35, -1.95], [-0.9, 0.35, -1.95], [1.06, 0.3, 0.9], [-1.06, 0.3, 0.9],
  [0.6, 0.78, 0.4], [-0.6, 0.78, 0.4], [0.6, 0.8, -1.2], [-0.6, 0.8, -1.2],
];

export interface Drive {
  throttle: number; // −1 to 1: back, or on; it brakes first
  steer: number; // 1: left
  brake: boolean; // on wheels, stop; in the air, stand still
  boost: boolean; // the engine at its tail as well; in the air, more of everything
  rise: number; // 1: up on its thrusters; −1: down, or pressed to the ground
  pitch: number; // 1: nose up
  roll: number; // 1: left side down
}
export const PARKED: Drive = { throttle: 0, steer: 0, brake: true, boost: false, rise: 0, pitch: 0, roll: 0 };

/** The ground under a point: a place on it, the way up from it, and what it is. */
export interface Floor {
  at: Vector3;
  up: Vector3;
  wet: boolean;
  ice: boolean;
}
export interface Wheel {
  /** Where it is on the car, and where it touches (own frame); how far it is pushed up, m; its load, N. */
  x: number;
  z: number;
  spot: Vector3;
  press: number;
  load: number;
  /** m/s of its rim, and how much faster than the ground that is. */
  rim: number;
  slip: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const limit = (v: Vector3, most: number) => (v.lengthSq() > most * most ? v.setLength(most) : v);

/** `floor` fills in the ground under a point; `pull` what gravity does there. Both in the world's own frame, metres. */
export function createRover(floor: (at: Vector3, out: Floor) => void, pull: (at: Vector3, out: Vector3) => void) {
  const wheels: Wheel[] = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => ({ x: x * TRACK, z: z * AXLE, spot: new Vector3(), press: 0, load: 0, rim: 0, slip: 0 }));
  const r = {
    of: null as unknown as Body,
    at: new Vector3(), // its middle, at the height of its wheels' middles
    vel: new Vector3(), // over the ground
    turn: new Quaternion(),
    rates: new Vector3(), // rad/s about its left, its up and its nose
    wheels,
    steer: 0, // rad, the front wheels
    flying: false, // on its thrusters
    lost: '' as '' | 'crash' | 'heat' | 'lava' | 'gone',
    // What there is to read:
    up: new Vector3(0, 1, 0),
    h: 0, // m its wheels are over the ground
    speed: 0, // over the ground
    ahead: 0, // of that, along its nose
    climb: 0,
    down: 0, // wheels on the ground
    weight: 0, // m/s² they bear between them
    force: 0, // g felt
    tail: 0, // m/s² of the engine at its tail
    jets: new Vector3(), // m/s² of the thrusters, along its left, its up and its nose
    q: 0, // Pa of wind
    mach: 0,
    skin: 3, // K
    burn: 0, // 0–1: how the air ahead glows
    wind: new Vector3(0, 0, 1), // the way it moves through the air, in its own frame
    peri: 0, // m, the lowest and highest of the path it is on
    apo: 0,
  };
  const [a, twist, up, ahead, left, g, v, n, f, s, arm, F, T, L] = Array.from({ length: 14 }, () => new Vector3());
  const under: Floor = { at: new Vector3(), up: new Vector3(), wet: false, ice: false };
  const inv = new Quaternion();
  const spun = new Quaternion();
  let load = 0; // m/s² on the wheels, evened out
  let held = 0; // m/s² its thrusters press it down with: eased off, or its springs would throw it up
  let hot = 0; // s too hot

  /** A force of `F` newtons at `arm` from its middle. */
  function push() {
    a.addScaledVector(F, 1 / MASS);
    twist.add(T.copy(arm).cross(F).applyQuaternion(inv));
  }
  /** How the point `arm` from its middle moves over the ground, into `v`. */
  const moves = () => v.copy(r.rates).applyQuaternion(r.turn).cross(arm).add(r.vel);
  /** The mass a push along the unit `d` at `arm` finds. */
  function meets(d: Vector3) {
    T.copy(arm).cross(d).applyQuaternion(inv);
    return 1 / (1 / MASS + (T.x * T.x) / INERTIA.x + (T.y * T.y) / INERTIA.y + (T.z * T.z) / INERTIA.z);
  }

  /** The easing of its engines on a small world, where a hard push is the last that is seen of the car. */
  const gentle = () => clamp(Math.sqrt(r.of.gm / r.of.radius) / 400, 0.04, 1);

  function step(h: number, i: Drive) {
    const b = r.of;
    inv.copy(r.turn).invert();
    up.set(0, 1, 0).applyQuaternion(r.turn);
    ahead.set(0, 0, 1).applyQuaternion(r.turn);
    left.set(1, 0, 0).applyQuaternion(r.turn);
    const far = r.at.length();
    r.up.copy(r.at).divideScalar(far);
    pull(r.at, g);
    const w = turning(b);
    // The frame turns: what that adds to what gravity does.
    a.copy(g);
    a.x += w * w * r.at.x - 2 * w * r.vel.z;
    a.z += w * w * r.at.z + 2 * w * r.vel.x;
    twist.set(0, 0, 0);
    const own = L.set(0, 0, 0); // what it feels: all but gravity
    const felt = () => own.copy(a);
    felt();

    // ---------- the air
    const rho = density(b, far - b.radius);
    const pace = r.vel.length();
    if (rho > 1e-12) {
      a.addScaledVector(g, (-rho * VOLUME) / MASS); // it floats a little
      if (pace > 0.05) {
        const q = 0.5 * rho * pace * pace;
        const mach = pace / soundSpeed(b, far - b.radius);
        const wall = 1 + 1.4 * smooth(0.75, 1.1, mach) * (1 - 0.45 * smooth(1.2, 4, mach));
        const { x, y, z } = v.copy(r.vel).divideScalar(pace).applyQuaternion(inv);
        const [side, slope] = [-q * SIDE * x * (Math.abs(x) + 0.6 * Math.abs(z)), -q * FLOOR * y * (1.2 * Math.abs(y) + 0.8 * Math.abs(z))];
        F.set(side, slope + q * WING * z * Math.abs(z), -q * NOSE * wall * z * Math.abs(z));
        limit(F, (0.4 * MASS * pace) / h); // however thick the air, it only slows it
        a.addScaledVector(T.copy(F).applyQuaternion(r.turn), 1 / MASS);
        // It acts behind its middle, so the nose finds the wind; and turning in it is slowed.
        const most = (0.3 * INERTIA.z) / h;
        twist.x += clamp(slope * 0.25, -most, most);
        twist.y -= clamp(side * 0.3, -most, most);
        twist.addScaledVector(r.rates, -Math.min(0.5 * rho * pace * FLOOR * 2, most));
      }
    }

    // ---------- the wheels
    let down = 0;
    let bears = 0;
    const low = r.h < 4 + pace * h * 2;
    const grip = Math.max(load, 0.001);
    const lock = Math.min(0.6, PEAK + (2 * AXLE * GRIP * grip) / Math.max(pace * pace, 0.3));
    r.steer += clamp(i.steer * lock - r.steer, -2.2 * h, 2.2 * h);
    const fore = r.vel.dot(ahead);
    const soft = gentle();
    const back = i.throttle < 0 && fore < 0.5;
    const idle = !i.throttle || i.brake;
    const braking = i.brake || (i.throttle < 0 && !back) || (idle && Math.abs(fore) < 1);
    const asks = braking || (back && fore < -REVERSE) ? 0 : i.throttle * Math.min(DRIVE * Math.max(soft, 0.1), POWER / Math.max(Math.abs(fore), 1));
    const touching = wheels.filter((o) => o.load > 0).length || 1;
    for (const [k, o] of wheels.entries()) {
      o.load = 0;
      o.press = 0;
      const turnBy = k < 2 ? r.steer : 0;
      if (low) {
        // Straight down from where it hangs, to the ground there.
        const top = v.copy(left).multiplyScalar(o.x).addScaledVector(ahead, o.z).add(r.at);
        floor(top, under);
        const reach = (p: Vector3) => {
          const lean = -up.dot(under.up);
          return lean > -0.15 ? Infinity : arm.copy(under.at).sub(p).dot(under.up) / lean;
        };
        let t = reach(top);
        if (t < 3) {
          floor(arm.copy(top).addScaledVector(up, -t), under); // it may lean over other ground than it stands above
          t = reach(top);
        }
        const press = Math.min(RADIUS + DROOP - t, 0.6);
        if (press > 0 && !under.wet) {
          o.spot.copy(top).addScaledVector(up, -t);
          arm.copy(o.spot).sub(r.at);
          n.copy(under.up);
          moves();
          const sink = v.dot(n);
          const holds = SPRING * press - DAMP * sink + (press > TRAVEL ? STOPS * (press - TRAVEL) - 6000 * sink : 0);
          if (holds > 0) {
            down++;
            o.press = press;
            o.load = holds;
            bears += holds / MASS;
            f.copy(ahead).multiplyScalar(Math.cos(turnBy)).addScaledVector(left, Math.sin(turnBy));
            f.addScaledVector(n, -f.dot(n)).normalize();
            s.copy(n).cross(f);
            const [vf, vs] = [v.dot(f), v.dot(s)];
            const most = (under.ice ? SLICK : GRIP) * holds;
            // No push harder than what stops its slip in this step, shared by the wheels that are down.
            const stop = (d: Vector3, slip: number) => (meets(d) * Math.abs(slip)) / (touching * h);
            const wants = (asks * MASS) / touching;
            const drive = clamp(wants, -0.95 * most, 0.95 * most); // it eases off before a wheel spins away
            let fx = drive - Math.sign(vf) * Math.min((braking ? (k < 2 ? 1 : 0.75) * most : 0) + ROLLING * holds, stop(f, vf));
            let fy = -Math.sign(vs) * Math.min(most * tyre(Math.atan2(Math.abs(vs), Math.max(Math.abs(vf), 1))), stop(s, vs));
            const all = Math.hypot(fx, fy);
            if (all > most) [fx, fy] = [(fx * most) / all, (fy * most) / all];
            F.copy(n).multiplyScalar(holds).addScaledVector(f, fx).addScaledVector(s, fy);
            push();
            o.slip += (clamp((Math.abs(wants) - most) / Math.max(most, 40), 0, 1) * Math.sign(wants) * 2.5 - o.slip) * Math.min(1, h * 4);
            o.rim = vf + o.slip;
          }
        }
      }
      if (!o.load) {
        o.slip += (0 - o.slip) * Math.min(1, h * 2);
        if (asks) o.rim += clamp(i.throttle * 14 - o.rim, -20 * h, 20 * h);
        else if (braking) o.rim *= Math.exp(-h * 5);
      }
    }
    load += (bears - load) * Math.min(1, h * 8);

    // ---------- its hull, if that comes to the ground; and water, on which it floats
    if (low) for (const p of HULL) {
      arm.set(...p).applyQuaternion(r.turn);
      floor(T.copy(arm).add(r.at), under);
      const deep = under.at.sub(T).dot(under.up);
      if (deep <= 0) continue;
      n.copy(under.up);
      moves();
      const sink = -v.dot(n);
      if (under.wet) {
        if (b.skin.lava) r.lost = 'lava';
        const heavy = g.length() * MASS;
        F.copy(n).multiplyScalar(Math.max(0, heavy * Math.min(deep, 0.8) * 1.6 + 900 * sink)).addScaledVector(v, -Math.min(140, (0.05 * MASS) / h));
        push();
        continue;
      }
      if (sink > 12) r.lost = 'crash';
      const holds = 110_000 * Math.min(deep, 0.5) + 5000 * sink;
      if (holds <= 0) continue;
      v.addScaledVector(n, sink);
      const slide = v.length();
      F.copy(n).multiplyScalar(holds);
      if (slide > 1e-4) F.addScaledVector(v, -Math.min(0.5 * holds, (0.2 * MASS * slide) / h) / slide);
      push();
    }

    // ---------- its thrusters, and the engine at its tail
    if (i.rise > 0) r.flying = true;
    else if (r.flying && down >= 3 && r.vel.dot(r.up) < 0.4) r.flying = false; // it has come down
    const jets = F.set(0, 0, 0);
    r.tail = 0;
    if (r.flying) {
      held = 0;
      const quick = clamp(0.25 * Math.sqrt(b.gm / far), 1.5, 12) * (i.boost ? 5 : 1);
      const climb = r.vel.dot(r.up);
      // They bear what nothing else does, and hold it where it is, or take it up or down.
      const near = Math.max(0.8, r.h * 0.6); // not faster than that at the ground
      const wants = i.rise > 0 ? quick : i.rise < 0 ? -Math.min(quick, near) : 0;
      jets.copy(r.up).multiplyScalar(clamp(-a.dot(r.up) + (wants - climb) / 0.5, -PRESS, LIFT + g.length()));
      const across = T.copy(r.vel).addScaledVector(r.up, -climb);
      const on = n.copy(ahead).addScaledVector(r.up, -ahead.dot(r.up)).normalize();
      if (!i.brake) {
        const along = across.dot(on);
        across.addScaledVector(on, -along);
        if (!i.throttle && Math.abs(along) < 25) across.addScaledVector(on, along * 0.5);
      }
      jets.add(limit(across.multiplyScalar(-1 / 1.2), i.brake ? 14 : 8));
      if (!i.brake) r.tail = i.throttle * PUSH * soft * (i.throttle < 0 ? 0.5 : 1) * (i.boost ? 2.5 : 1);
    } else {
      const most = PRESS * Math.max(soft, 0.15);
      held = i.rise < 0 ? Math.min(most, held + most * 4 * h) : Math.max(0, held - most * h);
      jets.copy(up).multiplyScalar(-held);
      if (i.boost && !i.brake) r.tail = PUSH * soft;
    }
    a.add(jets).addScaledVector(ahead, r.tail);
    r.jets.copy(jets).applyQuaternion(inv);

    // Off its wheels they keep it level, or turn it as they are told.
    if (!down || r.flying) {
      T.copy(r.up).applyQuaternion(inv);
      const over = T.y < -0.2 ? 1 : 0; // on its back: round by its side
      v.set(T.z * 1.8, 0, over ? 2 : -T.x * 1.8);
      if (i.pitch) v.x = -i.pitch * 0.9;
      if (i.roll) v.z = -i.roll * 1.3;
      v.y = i.steer * (r.flying ? 1.1 : 0.5);
      v.sub(r.rates).multiplyScalar(6);
      limit(v, 5);
      twist.add(v.multiply(INERTIA));
    }

    // ---------- and on
    r.vel.addScaledVector(a, h);
    r.at.addScaledVector(r.vel, h);
    T.copy(r.rates).multiply(INERTIA);
    twist.sub(v.copy(r.rates).cross(T));
    r.rates.addScaledVector(twist.divide(INERTIA), h);
    limit(r.rates, 12);
    const by = r.rates.length() * h;
    if (by > 1e-9) r.turn.multiply(spun.setFromAxisAngle(T.copy(r.rates).normalize(), by)).normalize();
    r.down = down;
    r.weight = bears;
    r.force += (a.sub(own).length() / 9.80665 - r.force) * Math.min(1, h * 6);
  }

  /** What there is to read, from where it now is. */
  function read() {
    const b = r.of;
    const far = r.at.length();
    r.up.copy(r.at).divideScalar(far);
    floor(r.at, under);
    r.h = T.copy(r.at).sub(under.at).dot(r.up) - RADIUS;
    r.speed = r.vel.length();
    r.climb = r.vel.dot(r.up);
    r.ahead = v.set(0, 0, 1).applyQuaternion(r.turn).dot(r.vel);
    const tall = far - b.radius;
    const rho = density(b, tall);
    r.q = 0.5 * rho * r.speed ** 2;
    r.mach = rho > 1e-9 ? r.speed / soundSpeed(b, tall) : 0;
    r.wind.copy(r.speed > 1 ? r.vel : v).normalize().applyQuaternion(inv.copy(r.turn).invert());
    // As for the ship (flight.ts), its nose half as blunt; and slower than that, air warmed by being stopped.
    const flux = 1.74e-4 * Math.sqrt(rho / 0.5) * r.speed ** 3;
    r.skin = Math.max(rho > 1e-6 ? kelvin(b, tall) * (1 + 0.18 * Math.min(r.mach, 4) ** 2) : 120, (flux / 4.8e-8) ** 0.25);
    r.burn = clamp((flux / 1.1e6) ** 0.55 - 0.05, 0, 1.15) * smooth(1200, 3200, r.speed);
    // The path it is on, if nothing but gravity had it: about the world, not over its ground.
    const w = turning(b);
    v.copy(r.vel);
    v.x += w * r.at.z;
    v.z -= w * r.at.x;
    const en = v.lengthSq() / 2 - b.gm / far;
    const L2 = T.copy(r.at).cross(v).lengthSq();
    const e = Math.sqrt(Math.max(0, 1 + (2 * en * L2) / b.gm ** 2));
    r.peri = L2 / b.gm / (1 + e) - b.radius;
    r.apo = en < 0 ? L2 / b.gm / (1 - e) - b.radius : Infinity;
  }

  const M = new Matrix4();
  return Object.assign(r, {
    /** Set it down on world `b` at a place (own frame), its nose the way of `nose`, on its wheels. */
    put(b: Body, at: Vector3, nose: Vector3) {
      r.of = b;
      floor(at, under);
      n.copy(under.up);
      f.copy(nose).addScaledVector(n, -nose.dot(n)).normalize();
      r.turn.setFromRotationMatrix(M.makeBasis(s.copy(n).cross(f), n, f));
      pull(under.at, g);
      const sag = Math.min(0.28, (g.length() * MASS) / 4 / SPRING);
      r.at.copy(under.at).addScaledVector(n, RADIUS + DROOP - sag);
      r.vel.set(0, 0, 0);
      r.rates.set(0, 0, 0);
      r.steer = r.force = hot = held = 0;
      load = g.length();
      r.flying = false;
      r.lost = '';
      for (const o of wheels) Object.assign(o, { press: sag, load: 1, rim: 0, slip: 0 });
      read();
    },
    /** `span` seconds of the world's own clock. */
    tick(span: number, i: Drive) {
      if (r.lost) return;
      const low = r.h < 30 + r.speed * span;
      const n = clamp(Math.ceil(span * (low ? 240 : 8)), 1, 120);
      for (let k = 0; k < n && !r.lost; k++) step(span / n, i);
      read();
      hot = r.skin > 3250 ? hot + span : 0;
      if (hot > 2.5) r.lost = 'heat';
    },
  });
}
export type Rover = ReturnType<typeof createRover>;
