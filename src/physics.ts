// Rapier world, terrain colliders and the car. No three.js here, so node --test can drive the car.
import RAPIER from '@dimforge/rapier3d-compat';
import { CHUNK, RES } from './world/chunk.ts';

export { RAPIER };

/**
 * Steer +1 is full left. Throttle and brake run 0..1; holding brake when stopped reverses. Boost 0..1 is nitro; the
 * handbrake (on past 0.5) brakes the rear wheels and part locks them.
 */
export interface Intent { steer: number; throttle: number; brake: number; boost?: number; handbrake?: number }

const MASS = 1200; // kg
const INERTIA = { x: 1900, y: 2100, z: 450 }; // kg·m² about the car's left, up and forward axes
const ENGINE = 6000; // N, peak tractive force, to the rear wheels
const POWER = 60_000; // W, caps force at speed; top speed lands near 170 km/h
const NITRO = 5; // extra engine with the boost on: about 4 s to 230 km/h
const REVERSE = ENGINE; // N: reverse is geared like first, so it backs up the hills the car drove down
const REVERSE_MAX = 8; // m/s
const DRAG = 0.45; // ½·ρ·Cd·A, N per (m/s)²
const DOWNFORCE = 4.3; // N per (m/s)², F1-style: pressing as hard as the car weighs at ~190 km/h, so grip doubles
const ROLLING = 0.015; // rolling resistance, of each tyre's load
const REST = 0.35; // suspension rest length, m
const RADIUS = 0.34; // wheel radius, m
const WHEELBASE = 2.65; // m, front to rear axle
const GRIP = 1.5; // tyres' peak friction
export const PEAK = 0.12; // rad (~7°): the slip angle at which a tyre grips most
const SHAPE = 1.4; // the slip curve's shape (Pacejka's C): past the peak, grip eases toward 81% sliding
const SLIDE = Math.sin((SHAPE * Math.PI) / 2); // a sliding tyre's share of its grip
const REAR_GRIP = 1.02; // the rears grip a touch more than the fronts, so the tail steps out less readily
const REAR_BRAKE = 0.7; // the rear axle brakes at 70% of its load's share: front-biased, steadier braking into bends
const HANDBRAKE = 0.6; // how far the handbrake locks the rears: a tap kicks the tail out, a pull drifts

/** Share of its grip a tyre gives at slip angle `a`, rad: rising to 1 at PEAK, then easing off toward SLIDE. */
export const tyre = (a: number) => Math.sin(SHAPE * Math.atan((Math.tan(Math.PI / (2 * SHAPE)) * Math.abs(a)) / PEAK));

// Chassis space: +z forward, +x left, +y up. Front wheels first; they steer.
export const HARDPOINTS = [
  { x: 0.8, y: -0.15, z: 1.35 },
  { x: -0.8, y: -0.15, z: 1.35 },
  { x: 0.8, y: -0.15, z: -1.3 },
  { x: -0.8, y: -0.15, z: -1.3 },
];

export async function createWorld(): Promise<RAPIER.World> {
  await RAPIER.init();
  return new RAPIER.World({ x: 0, y: -9.81, z: 0 });
}

/** A static heightfield for one chunk. Rapier centres heightfields on the collider, so pass the chunk's centre. */
export function addTerrain(world: RAPIER.World, heights: Float32Array, centreX: number, centreZ: number, parent?: RAPIER.RigidBody): RAPIER.Collider {
  const desc = RAPIER.ColliderDesc.heightfield(RES, RES, heights, { x: CHUNK, y: 1, z: CHUNK }, RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES);
  return world.createCollider(desc.setTranslation(centreX, 0, centreZ), parent);
}

/**
 * A collider on a tile's fixed body (walls, signs, props, trunks). Massless (Rapier's default density is 1): a fixed
 * body needs no mass, and Rapier's own tyre friction, which read it, made the ground under a heavy one slippery.
 */
export function addFixed(world: RAPIER.World, desc: RAPIER.ColliderDesc, parent?: RAPIER.RigidBody): RAPIER.Collider {
  return world.createCollider(desc.setDensity(0), parent);
}

const CLIMB = 0.6; // m a wall's collider stands over what is drawn: only as high as the car's side, the car climbs it

/**
 * Walls, rails and parapets, from their pieces (`WallMesh.boxes`), `wide` m from the middle to either face. Along a row
 * of boxes a scraping car catches on the end of each and stops dead, so these are the upright faces alone, welded where
 * one piece follows on from another: with no ends or tops, Rapier's flag leaves a touch no way to push but straight out.
 * ponytail: so the end of a wall shoves a car aside instead of stopping it; give true ends a post if that ever shows.
 */
export function addWalls(world: RAPIER.World, b: ArrayLike<number>, parent?: RAPIER.RigidBody, wide = 0.3) {
  type Joint = { x: number; y: number; z: number; sin: number; cos: number };
  const runs: { half: number; joints: Joint[] }[] = [];
  for (let i = 0; i < b.length; i += 7) {
    const [half, sin, cos] = [b[i + 5], Math.sin(b[i + 3]), Math.cos(b[i + 3])];
    const [from, to] = [-1, 1].map((way): Joint => ({ x: b[i] + sin * b[i + 4] * way, y: b[i + 1] + (b[i + 6] / 2) * way, z: b[i + 2] + cos * b[i + 4] * way, sin, cos }));
    // Round a bend they gape on the outside and overlap on the inside.
    const run = runs.find((r) => {
      const last = r.joints[r.joints.length - 1];
      return r.half === half && Math.hypot(last.x - from.x, last.z - from.z) < 3 && last.sin * sin + last.cos * cos > 0.7;
    });
    if (!run) runs.push({ half, joints: [from, to] });
    else {
      const last = run.joints[run.joints.length - 1];
      const l = Math.hypot(last.sin + sin, last.cos + cos);
      Object.assign(last, { x: (last.x + from.x) / 2, y: (last.y + from.y) / 2, z: (last.z + from.z) / 2, sin: (last.sin + sin) / l, cos: (last.cos + cos) / l });
      run.joints.push(to);
    }
  }
  if (!runs.length) return;
  const at: number[] = [];
  const index: number[] = [];
  for (const { half, joints } of runs) {
    joints.forEach((j, k) => {
      const v = at.length / 3;
      for (const side of [-wide, wide]) for (const up of [-half, half + CLIMB]) at.push(j.x + j.cos * side, j.y + up, j.z - j.sin * side);
      if (k > 0) index.push(v - 4, v, v + 1, v - 4, v + 1, v - 3, v - 2, v + 3, v + 2, v - 2, v - 1, v + 3); // facing out
    });
  }
  addFixed(world, RAPIER.ColliderDesc.trimesh(Float32Array.from(at), Uint32Array.from(index), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES), parent);
}

/**
 * Front wheels' lock at speed v, rad: enough for the tightest circle the tyres hold at that speed (downforce counted)
 * with the fronts at their peak slip, so full lock at speed carves the bend instead of sliding; 0.55 (31°) at a crawl.
 * Autodrive divides by it to turn an angle into steer.
 */
export const steerLock = (v: number, grip = GRIP) =>
  Math.min(0.55, PEAK + (WHEELBASE * grip * (9.81 + (DOWNFORCE * v * v) / MASS)) / Math.max(v * v, 1));

/** Steering keys (`keyed` -1, 0 or 1) as a wheel, eased in and out (~0.15 s); the car's lock does the rest at speed. */
export const keyedSteer = (steer: number, keyed: number, dt: number) => steer + (keyed - steer) * (1 - Math.exp(-dt / 0.15));

type Vec = { x: number; y: number; z: number };
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec, b: Vec): Vec => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const sum = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
/** Vector v turned by unit quaternion q, or back by its inverse with `inv`. */
function turn(q: Vec & { w: number }, v: Vec, inv = false): Vec {
  const u = inv ? scale(q, -1) : q;
  const t = scale(cross(u, v), 2);
  return sum(sum(v, scale(t, q.w)), cross(u, t));
}

export type Car = ReturnType<typeof createCar>;

/**
 * A car at x, y, z heading along yaw (0 faces +z); `power` scales the engine, `grip` is the tyres' peak friction.
 *
 * Rapier's raycast wheels are its springs: each wheel's load (`wheelSuspensionForce`) moves with braking, cornering and
 * downforce. Its tyre friction is off; each tyre's force is ours: sideways from its slip angle along `tyre`, which
 * gives way progressively past PEAK, and along the wheel from the engine (rear-wheel drive) and the brakes, all within
 * one friction circle of grip × load. The brakes work like ABS, each wheel braked by the same share of its own grip, so
 * braking into a bend loads the front and lightens the rear (trail braking turns the car in). The handbrake brakes the
 * rears and part locks them into a slide; throttle at the limit uses up their grip (power oversteer).
 */
export function createCar(world: RAPIER.World, x: number, y: number, z: number, yaw = 0, { power = 1, grip = GRIP } = {}) {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setCanSleep(false),
  );
  // A box over the wheels, its centre of mass pulled down to 0.35 m off the road, a race car's: at 2 g and more with
  // downforce it corners without tipping (the box's middle, 0.47 m up, tipped at the tyres' limit).
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(0.9, 0.3, 2.1)
      .setTranslation(0, 0.05, 0)
      .setMassProperties(MASS, { x: 0, y: -0.42, z: 0 }, INERTIA, { x: 0, y: 0, z: 0, w: 1 }),
    body,
  );
  const vehicle = world.createVehicleController(body);
  vehicle.indexUpAxis = 1;
  vehicle.setIndexForwardAxis = 2; // Rapier's setter for indexForwardAxis really is named this
  for (const p of HARDPOINTS) vehicle.addWheel(p, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, RADIUS);
  for (let i = 0; i < 4; i++) {
    vehicle.setWheelSuspensionStiffness(i, 30);
    vehicle.setWheelSuspensionCompression(i, 4.4);
    vehicle.setWheelSuspensionRelaxation(i, 2.3);
    vehicle.setWheelMaxSuspensionTravel(i, 0.3);
    vehicle.setWheelMaxSuspensionForce(i, 50_000);
    vehicle.setWheelFrictionSlip(i, 0); // the tyres are ours, below
    vehicle.setWheelSideFrictionStiffness(i, 0);
  }
  let steer = 0;

  /** The car's effective mass at offset r from its centre of mass, pushed along unit d: what an impulse there moves. */
  const meff = (q: Vec & { w: number }, r: Vec, d: Vec) => {
    const c = turn(q, cross(r, d), true);
    return 1 / (1 / MASS + (c.x * c.x) / INERTIA.x + (c.y * c.y) / INERTIA.y + (c.z * c.z) / INERTIA.z);
  };

  return {
    body,
    vehicle,
    /** Signed speed along the car's forward axis, m/s. */
    speed: () => vehicle.currentVehicleSpeed(),
    /** Apply one fixed step of driver input. Call before world.step(). */
    update(intent: Intent, dt: number) {
      const v = vehicle.currentVehicleSpeed();
      // The lock follows the tyres' grip at speed, and the wheel turns at a finite rate so keys feel analogue.
      steer += Math.max(-2 * dt, Math.min(2 * dt, intent.steer * steerLock(v, grip) - steer));
      vehicle.setWheelSteering(0, steer);
      vehicle.setWheelSteering(1, steer);
      vehicle.updateVehicle(dt); // the springs: contacts and loads

      let drive = 0; // N, shared by the rear wheels
      let brake = 0; // share of each tyre's grip
      if (intent.throttle > 0) drive = intent.throttle * power * (1 + NITRO * (intent.boost ?? 0)) * Math.min(ENGINE, POWER / Math.max(v, 1));
      else if (intent.brake > 0 && v < 1) drive = v > -REVERSE_MAX ? -intent.brake * power * REVERSE : 0;
      else if (Math.abs(v) < 1.5) brake = 1; // no input and nearly stopped: hold the car, even on a slope
      if (intent.brake > 0 && v >= 1) brake = intent.brake;
      const locked = (intent.handbrake ?? 0) > 0.5;

      const q = body.rotation();
      const lv = body.linvel();
      const w = body.angvel();
      const com = body.worldCom();
      const ahead = turn(q, { x: 0, y: 0, z: 1 });
      const left = turn(q, { x: 1, y: 0, z: 0 });
      const loads = [0, 1, 2, 3].map((i) => (vehicle.wheelIsInContact(i) ? (vehicle.wheelSuspensionForce(i) ?? 0) : 0));
      const n = loads.filter((l) => l > 0).length;
      for (let i = 0; i < 4; i++) {
        const load = loads[i];
        if (!load) continue;
        const p = vehicle.wheelContactPoint(i)!;
        const up = vehicle.wheelContactNormal(i)!;
        // The wheel's heading (turned by the steering, laid on the ground) and its left; the contact's velocity.
        const a = i < 2 ? steer : 0;
        let f = sum(scale(ahead, Math.cos(a)), scale(left, Math.sin(a)));
        f = sum(f, scale(up, -dot(f, up)));
        f = scale(f, 1 / Math.hypot(f.x, f.y, f.z));
        const s = cross(up, f);
        const r = { x: p.x - com.x, y: p.y - com.y, z: p.z - com.z };
        const vc = sum(lv, cross(w, r));
        const vf = dot(vc, f);
        const vs = dot(vc, s);
        const rear = i >= 2;
        const most = grip * load * (rear ? REAR_GRIP : 1);
        // A force that would stop the wheel's slip within this step, shared by the wheels down: none pushes harder, so
        // the car holds still at a stop and slips stay calm at a crawl.
        const stop = (d: Vec, slip: number) => (meff(q, r, d) * Math.abs(slip)) / (n * dt);
        // Both wheels on an axle brake alike, by the axle's load (so the front does more as it loads up, the rear only
        // REAR_BRAKE of its share); a light inner wheel gives what grip it has, as ABS would. By each wheel's own load,
        // the outer ones would brake hardest in a bend and straighten the car. The handbrake brakes the rears fully.
        const hand = locked && rear;
        const braking = ((hand ? 1 : brake) * grip * (load + loads[i ^ 1]) * (rear ? REAR_BRAKE : 1)) / 2;
        let fx = (rear && !locked ? drive / 2 : 0) - Math.sign(vf) * Math.min(braking + ROLLING * load, stop(f, vf));
        let fy = -Math.sign(vs) * Math.min(most * tyre(Math.atan2(Math.abs(vs), Math.max(Math.abs(vf), 1))), stop(s, vs));
        const all = Math.hypot(fx, fy);
        if (all > most) [fx, fy] = [(fx * most) / all, (fy * most) / all];
        if (hand) {
          // ...and part locks them: that share of their force is a slide against the way they move.
          const slip = Math.hypot(vf, vs) || 1;
          const slide = Math.min(SLIDE * most, stop(scale(sum(scale(f, vf), scale(s, vs)), 1 / slip), slip));
          fx = (HANDBRAKE * -slide * vf) / slip + (1 - HANDBRAKE) * fx;
          fy = (HANDBRAKE * -slide * vs) / slip + (1 - HANDBRAKE) * fy;
        }
        body.applyImpulseAtPoint(scale(sum(scale(f, fx), scale(s, fy)), dt), p, true);
      }

      // Drag, and downforce pressing the car onto its tyres with the square of its speed.
      const v2 = dot(lv, lv);
      body.applyImpulse(sum(scale(lv, -DRAG * Math.sqrt(v2) * dt), scale(turn(q, { x: 0, y: 1, z: 0 }), -DOWNFORCE * v2 * dt)), true);
    },
  };
}
