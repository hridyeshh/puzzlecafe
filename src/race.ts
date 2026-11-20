// Knuckle Run, the parlour's bike disk: a race against a pack of riders over three laps of one of the world's race
// tracks, fought from the saddle. The player starts at the back of the grid; punch (J) or kick (K) a rider alongside,
// three or four clean hits put them down; they hit back. First across the line after the last lap wins. Pure of three.js and the DOM, like chase.ts, so node --test
// can run a race; bike.ts draws it and main.ts plays it.
import { createAutodrive } from './autodrive.ts';
import { RAPIER, type Car, type Intent, createCar } from './physics.ts';
import { CHUNK } from './world/chunk.ts';
import { laneOf } from './world/roads.ts';
import { progress } from './world/route.ts';
import type { World } from './world/world.ts';

/** Per rival level: engines and tyres, the speed they ride at (m/s), how keen they are to fight, how hard they hit. */
export const RIVALS = {
  rookies: { power: 1.0, grip: 1.6, pace: 29, fight: 0.25, hit: 0.12 },
  racers: { power: 1.1, grip: 1.75, pace: 33, fight: 0.5, hit: 0.16 },
  outlaws: { power: 1.22, grip: 1.9, pace: 37, fight: 0.85, hit: 0.2 },
};
export type RivalLevel = keyof typeof RIVALS;
export const LAPS = 3;
export const NAMES = ['Vex', 'Ruby', 'Dagger', 'Mo', 'Lark', 'Tusk', 'Nova', 'Grit', 'Kiki', 'Bolt', 'Rao', 'Sable', 'Juno'];
export const HALF = 0.45; // m, a bike's half width for physics (a car's is 0.9)
export const MOVES = {
  punch: { reach: 1.7, damage: 0.22, shove: 900, time: 0.3, cool: 0.45 },
  kick: { reach: 2.1, damage: 0.32, shove: 2200, time: 0.38, cool: 0.7 },
};
export type Move = keyof typeof MOVES;
/** The card of keys H shows in a race. */
export const RACE_KEYS = [['W S', 'ride'], ['A D', 'steer'], ['Shift', 'nitro'], ['J', 'punch the rider alongside'], ['K', 'kick'], ['R', 'back on the wheels'], ['C', 'camera'], ['M', 'map'], ['V', 'sound on/off'], ['H', 'this card']];

const COUNT = 3; // s of countdown
const DOWN = 3; // s a rider lies on the road before getting back on
const STALL = 3; // s stuck (against a wall, in a ditch) or rolling backwards after a spin before a rider is put back on the road
const GAP = 7; // m between grid rows
const SET_DOWN = 0.9;
const FINISH = 25; // m short of the course's end that counts as across the line (measured along it, so the line counts only on the last lap)
const WHEELBASE = 2.65;

/** A drawn pose: x, y, z, then the rotation quaternion x, y, z, w. */
export type Pose = Float64Array;

export interface Racer {
  name: string;
  player: boolean;
  car: Car;
  intent: Intent;
  prev: Pose;
  curr: Pose;
  health: number; // 0–1; at 0 the rider goes down
  down: number; // s left lying on the road
  swing: { move: Move; side: 1 | -1; t: number } | null; // a punch or kick under way (side +1 left)
  cool: number; // s until the next swing
  path: [number, number][]; // the course's points still ahead of this rider (world): where it rides for next
  left: number; // m to go, along the course
  seg: number; // the course segment it was last found on
  place: number;
  finished: number | null; // race time at the line
  stuck: number;
  back: number;
  stall: number; // s without moving during the race: past STALL the rider is put back on the road
  lane: number; // m left of the lane's middle this rider keeps to, so the pack spreads across the road
}

export type Race = ReturnType<typeof createRace>;

/**
 * A race from `start` (world, the player's car already there) along `line` (tracks.ts raceLine's: the run-up, then `laps`
 * laps of `lap` m), `pack` bikes in all, the player's `car` among them. `reset` puts the player back on the road after a crash. `autoFight` swings for the player when a
 * rider is alongside (phones have no J and K).
 */
export function createRace(
  physics: RAPIER.World,
  world: World,
  origin: { x: number; z: number },
  car: Car,
  { line, laps, lap, level, pack, start, autoFight = false, reset }: { line: [number, number][]; laps: number; lap: number; level: RivalLevel; pack: number; start: { x: number; z: number; yaw: number }; autoFight?: boolean; reset: () => void },
) {
  const L = RIVALS[level];
  const roads = createAutodrive(world, 3.5); // m/s² sideways in bends: harder than the calm drive, softer than the police (a spin costs a rider the race)
  let phase: 'grid' | 'race' | 'done' = 'grid';
  let clock = -COUNT; // race time: counts up from minus the countdown
  let rankIn = 0;
  let said = '';

  /** The right lane nearest (x, z) as a world point, heading along the road; turned to face `toward` if given. */
  function onRoad(x: number, z: number, toward?: [number, number]) {
    const p = world.area(Math.floor(x / CHUNK), Math.floor(z / CHUNK)).index.closest(x, z);
    if (!p) return { x, z, yaw: start.yaw, h: world.heightAt(x, z) };
    let [tx, tz] = [p.tx, p.tz];
    if (toward && tx * toward[0] + tz * toward[1] < 0) [tx, tz] = [-tx, -tz];
    const lane = laneOf(p);
    return { x: p.x - tz * lane, z: p.z + tx * lane, yaw: Math.atan2(tx, tz), h: p.h };
  }

  const [fx, fz] = [Math.sin(start.yaw), Math.cos(start.yaw)];
  line = line.slice(); // its last point moves onto the road below
  const last = line.at(-1)!;
  const end = onRoad(last[0], last[1], line.length > 1 ? [last[0] - line.at(-2)![0], last[1] - line.at(-2)![1]] : [fx, fz]);
  line[line.length - 1] = [end.x, end.z];
  const finish = { x: end.x, z: end.z, yaw: end.yaw, h: end.h };
  // The course as a line from the start, with the distance along it to each point: riders are measured along it.
  const poly: [number, number][] = [[start.x, start.z], ...line];
  const along = [0];
  for (let k = 1; k < poly.length; k++) along.push(along[k - 1] + Math.hypot(poly[k][0] - poly[k - 1][0], poly[k][1] - poly[k - 1][1]));
  const total = along.at(-1)!;
  /** Metres left along the course from world (x, z), searching the segments around the one `r` was last on. */
  function remaining(r: Racer, x: number, z: number) {
    let best = Infinity;
    let s = 0;
    for (let k = Math.max(0, r.seg - 1); k < Math.min(poly.length - 1, r.seg + 3); k++) {
      const [ax, az] = poly[k];
      const [dx, dz] = [poly[k + 1][0] - ax, poly[k + 1][1] - az];
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (d < best) [best, s, r.seg] = [d, along[k] + t * Math.sqrt(l2), k];
    }
    return total - s;
  }

  // The grid: the player at the back; the pack ahead in rows of two along the road, the second column a lane to the left.
  const racers: Racer[] = [];
  const make = (name: string, player: boolean, c: Car): Racer => {
    const r: Racer = { name, player, car: c, intent: { steer: 0, throttle: 0, brake: 0 }, prev: new Float64Array(7), curr: new Float64Array(7), health: 1, down: 0, swing: null, cool: 0, path: line.slice(), left: Infinity, place: 1, finished: null, stuck: 0, back: 0, stall: 0, lane: 0, seg: 0 };
    pose(c, r.curr);
    r.prev.set(r.curr);
    return r;
  };
  racers.push(make('You', true, car));
  for (let i = 0; i < pack - 1; i++) {
    const row = Math.floor(i / 2) + 1;
    const ahead = onRoad(start.x + fx * row * GAP, start.z + fz * row * GAP, [fx, fz]);
    const left = i % 2 ? 2.2 : 0;
    const [x, z] = [ahead.x + Math.cos(ahead.yaw) * left, ahead.z - Math.sin(ahead.yaw) * left];
    const c = createCar(physics, x - origin.x, world.heightAt(x, z) + SET_DOWN, z - origin.z, ahead.yaw, { power: L.power, grip: L.grip, half: HALF });
    const r = make(NAMES[i % NAMES.length], false, c);
    r.lane = (i % 2 ? 1.9 : 0.2) + (Math.random() - 0.5) * 0.6;
    racers.push(r);
  }
  const player = racers[0];

  /** Where `b` is from `a`: metres to a's left (+) and ahead (+). */
  function relative(a: Racer, b: Racer) {
    const [dx, dz] = [b.curr[0] - a.curr[0], b.curr[2] - a.curr[2]];
    const yaw = yawOf(a.curr);
    return { side: dx * Math.cos(yaw) - dz * Math.sin(yaw), ahead: dx * Math.sin(yaw) + dz * Math.cos(yaw) };
  }
  /** The rider `a` could hit with `move` now: alongside, within reach, the nearest. */
  function target(a: Racer, move: Move) {
    let best: { r: Racer; side: number } | null = null;
    for (const b of racers) {
      if (b === a || b.down > 0 || b.finished !== null) continue;
      const { side, ahead } = relative(a, b);
      if (Math.abs(ahead) < 1.9 && Math.abs(side) > 0.35 && Math.abs(side) < MOVES[move].reach && (!best || Math.abs(side) < Math.abs(best.side))) best = { r: b, side };
    }
    return best;
  }
  /** `a` swings a `move`: at whoever is alongside (that side), or at the air on `side`. Returns who was hit. */
  function swing(a: Racer, move: Move, side?: 1 | -1): Racer | null {
    if (a.cool > 0 || a.down > 0 || phase !== 'race') return null;
    const M = MOVES[move];
    const hit = target(a, move);
    const s: 1 | -1 = hit ? (hit.side > 0 ? 1 : -1) : (side ?? 1);
    a.swing = { move, side: s, t: 0 };
    a.cool = M.cool;
    if (!hit) return null;
    const b = hit.r;
    b.health -= a.player ? M.damage : M.damage * (L.hit / 0.16);
    const yaw = yawOf(a.curr); // a shove away from the swing, sideways in a's frame
    b.car.body.applyImpulse({ x: Math.cos(yaw) * s * M.shove, y: 0, z: -Math.sin(yaw) * s * M.shove }, true);
    if (b.health <= 0) knock(b, s, yaw);
    return b;
  }
  function knock(b: Racer, s: number, yaw: number) {
    b.health = 0;
    b.down = DOWN;
    b.swing = null;
    b.car.body.applyImpulse({ x: Math.cos(yaw) * s * 4000, y: 1500, z: -Math.sin(yaw) * s * 4000 }, true);
    said = b.player ? 'Wiped out!' : `${b.name} goes down`;
  }
  /** Back on the bike, on the road where it fell, facing along the course. */
  function remount(r: Racer) {
    r.health = 1;
    if (r.player) return reset();
    const t = r.car.body.translation();
    const [wx, wz] = [t.x + origin.x, t.z + origin.z];
    const next = r.path[0] ?? [finish.x, finish.z];
    const p = onRoad(wx, wz, [next[0] - wx, next[1] - wz]);
    r.car.body.setTranslation({ x: p.x - origin.x, y: p.h + SET_DOWN, z: p.z - origin.z }, true);
    r.car.body.setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }, true);
    r.car.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    r.car.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    pose(r.car, r.curr);
    r.prev.set(r.curr);
  }

  /** Pedals and steering for a rival: along the course, a little faster when behind the player and slower when far ahead. */
  function think(r: Racer, dt: number): Intent {
    const v = r.car.speed();
    if (r.down > 0 || phase === 'grid') return hold(v);
    const t = r.car.body.translation();
    const yaw = yawOf(r.curr);
    // Autodrive keeps to the lane's middle: fed a point r.lane m to the right of the bike, it holds the bike that far left.
    const [wx, wz] = [t.x + origin.x - Math.cos(yaw) * r.lane, t.z + origin.z + Math.sin(yaw) * r.lane];
    const gap = r.left - player.left; // + behind the player
    const cruise = r.finished !== null ? 8 : L.pace + Math.max(-7, Math.min(8, gap / 30));
    const next = r.path[0] ?? [finish.x, finish.z];
    const intent = roads.drive(wx, wz, yaw, v, next, cruise) ?? { steer: steerAt(wx, wz, yaw, v, next[0], next[1]), ...pedals(v, cruise) };
    intent.boost = r.finished === null && gap > 120 && Math.abs(intent.steer) < 0.15 ? 1 : 0;
    if (r.back > 0) {
      r.back -= dt;
      return { steer: -intent.steer, throttle: 0, brake: 1 };
    }
    r.stuck = intent.throttle > 0.3 && Math.abs(v) < 1 ? r.stuck + dt : 0;
    if (r.stuck > 1.5) [r.stuck, r.back] = [0, 1.2];
    r.stall = (Math.abs(v) < 2 || v < -2) && r.finished === null ? r.stall + dt : 0; // stuck, or spun and rolling backwards
    if (r.stall > STALL) {
      r.stall = 0;
      remount(r);
    }
    // A fight: now and then, at whoever rides alongside.
    if (r.cool <= 0 && Math.random() < L.fight * dt * 1.5) {
      const move: Move = Math.random() < 0.6 ? 'punch' : 'kick';
      if (target(r, move)) swing(r, move);
    }
    return intent;
  }

  function rank() {
    for (const r of racers) {
      const [wx, wz] = [r.curr[0] + origin.x, r.curr[2] + origin.z];
      r.path = progress(r.path, wx, wz, 60).path;
      r.left = remaining(r, wx, wz);
      const across = r.left <= FINISH;
      if (r.finished === null && phase !== 'grid' && across) {
        r.finished = clock;
        if (r.player) phase = 'done';
      }
    }
    const order = racers.slice().sort((a, b) => (a.finished ?? Infinity) - (b.finished ?? Infinity) || a.left - b.left);
    order.forEach((r, i) => (r.place = i + 1));
  }

  return {
    racers,
    player,
    finish,
    line,
    get phase() {
      return phase;
    },
    /** Race time in s (negative during the countdown). */
    get clock() {
      return clock;
    },
    laps,
    /** The lap rider `r` is on, 1 to `laps` (the run-up to the line counts as the first). */
    lapOf(r: Racer) {
      const done = total - r.left - (total - laps * lap); // m since the line was first crossed
      return Math.min(laps, Math.max(1, Math.floor(done / lap) + 1));
    },
    /** Something that just happened, for the hint line; read once. */
    said() {
      const s = said;
      said = '';
      return s;
    },
    /** The next point of the course for the player (world), for the arrow and for autodrive. */
    next(): [number, number] {
      return player.path[0] ?? [finish.x, finish.z];
    },
    /** The player swings (J punch, K kick); `side` is which way to swing at the air if nobody is alongside. */
    attack(move: Move, side: 1 | -1 = 1) {
      const hit = swing(player, move, side);
      if (hit && hit.down === 0) said = `${move === 'punch' ? 'Punched' : 'Kicked'} ${hit.name}`;
    },
    /** Once a frame: countdown, the rivals' minds, fights, falls, places; returns the player's intent as the race allows it. */
    update(dt: number, intent: Intent): Intent {
      clock += dt;
      if (phase === 'grid' && clock >= 0) phase = 'race';
      for (const r of racers) {
        r.cool = Math.max(0, r.cool - dt);
        if (r.swing && (r.swing.t += dt) > MOVES[r.swing.move].time) r.swing = null;
        if (r.down > 0 && (r.down -= dt) <= 0) remount(r);
        if (!r.player) r.intent = think(r, dt);
      }
      if (autoFight && phase === 'race' && player.cool <= 0 && target(player, 'punch')) swing(player, Math.random() < 0.5 ? 'punch' : 'kick');
      if ((rankIn -= dt) <= 0) {
        rank();
        rankIn = 0.25;
      }
      if (phase === 'grid' || player.down > 0) return hold(player.car.speed());
      return intent;
    },
    /** Each fixed step, before the physics: the rivals ride. */
    step(dt: number) {
      for (const r of racers) {
        r.prev.set(r.curr);
        if (!r.player) r.car.update(r.intent, dt);
      }
    },
    /** Each fixed step, after the physics. */
    snapshot() {
      for (const r of racers) pose(r.car, r.curr);
    },
    /** Floating origin: move everything back by (sx, sz). The player's car is moved by main.ts. */
    shift(sx: number, sz: number) {
      for (const r of racers) {
        if (!r.player) {
          const t = r.car.body.translation();
          r.car.body.setTranslation({ x: t.x - sx, y: t.y, z: t.z - sz }, true);
        }
        for (const q of [r.prev, r.curr]) [q[0], q[2]] = [q[0] - sx, q[2] - sz];
      }
    },
  };
}

/** Heading of a pose: 0 faces +z. */
export function yawOf(q: Pose) {
  const [x, y, z, w] = [q[3], q[4], q[5], q[6]];
  return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
}

function pose(car: Car, out: Pose) {
  const t = car.body.translation();
  const r = car.body.rotation();
  out.set([t.x, t.y, t.z, r.x, r.y, r.z, r.w]);
}

/** Pure pursuit toward world (gx, gz) from world (x, z). */
function steerAt(x: number, z: number, yaw: number, v: number, gx: number, gz: number) {
  const [dx, dz] = [gx - x, gz - z];
  const d = Math.hypot(dx, dz) || 1;
  const side = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d;
  if (dx * Math.sin(yaw) + dz * Math.cos(yaw) < 0) return side >= 0 ? 1 : -1;
  const lock = 0.55 - 0.4 * Math.min(Math.abs(v) / 30, 1);
  return Math.max(-1, Math.min(1, Math.atan((2 * WHEELBASE * side) / d) / lock));
}

/** Stopping, then stood still: brake while moving (held at a standstill the brake pedal reverses), then nothing, which holds the bike. */
function hold(v: number): Intent {
  return { steer: 0, throttle: 0, brake: v > 1 ? 1 : 0 };
}

function pedals(v: number, target: number) {
  const dv = target - v;
  return { throttle: dv > 0 ? Math.min(1, dv / 4) : 0, brake: dv < -1.5 ? Math.min(1, -dv / 6) : 0 };
}
