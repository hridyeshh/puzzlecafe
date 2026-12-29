// Planes: airliners high up, crossing the sky ahead with a trail by day and blinking by night, and now and then one low
// over the road, wheels down, coming in to land beyond the haze. By the airport (world/airport.ts) they come down on its
// runway, taxi back and take off again. Pure of three.js; planeview.ts draws them.
export const HIGH = 10_500; // m
const CRUISE = 235; // m/s
const LAND = 72; // m/s, coming in
const GLIDE = 0.052; // m down per m along: 3°
const REACH = 1900; // m from the road at which a landing plane comes out of the haze, and goes back into it
const OVER = 64; // m over the road where it crosses
const AHEAD = 200; // m in front of the car that it crosses: near enough to fill the view, far enough to be in it
const CLEAR = 32; // m it must have under it all the way
export const GEAR = 4.78; // m from its wheels' bottoms to its middle
const TAXI = 12; // m/s
const LIFTOFF = 72; // m/s

export interface High {
  x: number; // world m
  z: number;
  dx: number; // the way it flies, unit
  dz: number;
  t: number; // s since it came
  life: number;
  a: number; // 0–1, its own
}
export interface Low {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number; // rad, nose up
  s: number; // m past the road (below 0: before it)
  v: number; // m/s
  cx: number; // where it crosses, and how high that is
  cy: number;
  cz: number;
  round?: { strip: Strip; at: number; phase: 'in' | 'taxi' | 'off' | 'around'; climb: number }; // at the airport: how far along the strip's round, and m/s up
}

/** A runway to land on: the round a plane makes of it from its touchdown (world [x, z] points), and its height. */
export interface Strip {
  path: [number, number][];
  yaw: number; // the runway's way, in which the path starts and ends
  level: number;
  /** Is the car at world (x, z) on the runway? */
  on(x: number, z: number): boolean;
}

/** What the planes need to know of the land: its height, and whether towers or mountains keep a low plane away. */
export interface Below {
  height(x: number, z: number): number;
  shut(x: number, z: number): boolean;
  /** The airport's runway, if world (x, z) is near it. */
  strip?(x: number, z: number): Strip | null;
}

/** m over the crossing's height a landing plane is, `s` m past the road: down a 3° slope, levelling out over the runway. */
const slope = (s: number) => (s < 0 ? -s * GLIDE : -48 * (1 - Math.exp((-s * GLIDE) / 48)));

const measured = new WeakMap<object, number[]>();
/** m along `path` to each of its points. */
function lengths(path: [number, number][]): number[] {
  let along = measured.get(path);
  if (!along) {
    let m = 0;
    along = path.map(([x, z], k) => (m += k ? Math.hypot(x - path[k - 1][0], z - path[k - 1][1]) : 0));
    measured.set(path, along);
  }
  return along;
}

export function createPlanes(below: Below, random: () => number = Math.random) {
  const high: High[] = [];
  const planes = {
    high,
    low: null as Low | null,
    /** m from the car to the landing plane: while it is near, every frame is to be drawn (pafe/echo.ts). */
    near: Infinity,
    /** Send one in to land across the way ahead of a car at world (x, z) heading `yaw` at `speed`; false if the land there won't have it. */
    land(x: number, z: number, yaw: number, speed: number): boolean {
      // It crosses AHEAD m in front of where the car will be by then.
      const ahead = AHEAD + Math.max(0, speed) * (REACH / LAND);
      const [cx, cz] = [x + Math.sin(yaw) * ahead, z + Math.cos(yaw) * ahead];
      for (let k = 0; k < 2; k++) { // about 1 ms; it asks again a little farther on
        const to = yaw + (random() < 0.5 ? 1 : -1) * (Math.PI / 2 + (random() - 0.5) * 0.9);
        const [dx, dz] = [Math.sin(to), Math.cos(to)];
        const cy = below.height(cx, cz) + OVER;
        let lift = 0;
        for (let s = -REACH; s <= REACH && lift <= 25; s += 160) {
          const [px, pz] = [cx + dx * s, cz + dz * s];
          lift = below.shut(px, pz) ? Infinity : Math.max(lift, Math.max(0, below.height(px, pz)) + CLEAR - cy - slope(s));
        }
        if (lift > 25) continue; // it would pass over the top of the view
        planes.low = { x: cx - dx * REACH, y: 0, z: cz - dz * REACH, yaw: to, pitch: 0.05, s: -REACH, v: LAND, cx, cy: cy + lift, cz };
        return true;
      }
      return false;
    },
    /** Send one in to land on the airport's runway. */
    arrive(strip: Strip) {
      const [x, z] = strip.path[0];
      planes.low = { x, y: strip.level + 200, z, yaw: strip.yaw, pitch: 0.05, s: 0, v: LAND, cx: x, cy: 0, cz: z, round: { strip, at: -REACH * 1.4, phase: 'in', climb: 0 } };
    },
    /** One step of `dt` s, the car at world (x, y, z) heading `yaw` at `speed`. */
    step(dt: number, x: number, y: number, z: number, yaw: number, speed: number) {
      for (let i = high.length - 1; i >= 0; i--) {
        const p = high[i];
        p.t += dt;
        p.x += p.dx * CRUISE * dt;
        p.z += p.dz * CRUISE * dt;
        if (p.t > p.life) high.splice(i, 1);
      }
      if ((next -= dt) < 0 && high.length < 2) {
        next = 70 + random() * 150;
        high.push(cross(x, z, yaw));
      }
      const strip = below.strip?.(x, z) ?? null;
      if (strip && !by) landing = Math.min(landing, 6); // come up to the airport: the first is on its way in
      by = !!strip;
      if (!planes.low && (speed > 8 || strip) && (landing -= dt) < 0) {
        if (strip) planes.arrive(strip);
        landing = strip ? 25 + random() * 40 : planes.land(x, z, yaw, speed) ? 300 + random() * 260 : 5;
      }
      const p = planes.low;
      planes.near = Infinity;
      if (!p) return;
      if (p.round) {
        if (!fly(p, p.round, dt, x, z)) planes.low = null;
        planes.near = Math.hypot(p.x - x, p.y - y, p.z - z);
        return;
      }
      // Its pace gives a little, so that it crosses in front of the car whatever that has done since.
      const [hx, hz] = [Math.sin(yaw), Math.cos(yaw)];
      const gap = (p.cx - x) * hx + (p.cz - z) * hz; // m ahead of the car that it crosses
      if (p.s < -250 && speed > 4) {
        const want = -p.s / Math.max(2, (gap - AHEAD) / speed);
        p.v += Math.max(-3 * dt, Math.min(3 * dt, Math.max(60, Math.min(88, want)) - p.v));
      }
      p.s += p.v * dt;
      p.x = p.cx + Math.sin(p.yaw) * p.s;
      p.z = p.cz + Math.cos(p.yaw) * p.s;
      p.y = p.cy + slope(p.s);
      p.pitch = 0.045 + 0.05 * Math.max(0, Math.min(1, p.s / 900)); // flaring
      planes.near = Math.hypot(p.x - x, p.y - y, p.z - z);
      if (p.s > REACH + 150) planes.low = null;
    },
  };
  let next = 4; // s until the next one high up, and the next to land
  let landing = 80 + random() * 60;
  let by = false; // was the car near the airport at the last step?

  /** One step of a plane at the airport, the car at world (x, z); false once it has gone. */
  function fly(p: Low, r: NonNullable<Low['round']>, dt: number, x: number, z: number): boolean {
    const { path, yaw, level } = r.strip;
    // How far round each point is (worked out once a strip), and where it lines up to take off: the last point.
    const along = lengths(path);
    const end = along[along.length - 1];
    const [hx, hz] = [Math.sin(p.yaw), Math.cos(p.yaw)];
    const ahead = (x - p.x) * hx + (z - p.z) * hz; // the car, m in front of it
    if (r.phase === 'in') {
      // Touching down at 0 on a 3° slope that flares; round again if the car is on the runway.
      const h = r.at < 0 ? (GLIDE * r.at * r.at) / (120 - r.at) : 0;
      p.y = level + GEAR + h;
      p.pitch = 0.05 + 0.04 * Math.max(0, 1 + r.at / 500);
      if (r.at > -520 && h > 8 && r.strip.on(x, z)) Object.assign(r, { phase: 'around', climb: -GLIDE * p.v });
      else if (r.at >= 0) p.v = Math.max(TAXI, p.v - 2.6 * dt);
      if (p.v <= TAXI) r.phase = 'taxi';
    } else if (r.phase === 'taxi') {
      // It waits for a car in its way.
      const blocked = ahead > 0 && ahead < 60 && Math.abs((x - p.x) * hz - (z - p.z) * hx) < 12;
      p.v = Math.max(0, Math.min(TAXI, p.v + (blocked ? -4 : 1.5) * dt));
      p.pitch = Math.max(0, p.pitch - 0.05 * dt);
      if (r.at >= end) r.phase = 'off';
    } else {
      // Taking off, or giving up a landing: up to speed, then up.
      p.v = Math.min(88, p.v + 2.8 * dt);
      if (r.phase === 'around' || p.v > LIFTOFF) r.climb = Math.min(9, r.climb + 3 * dt);
      p.pitch += (Math.max(0, r.climb * 0.02) - p.pitch) * Math.min(1, dt);
      p.y += r.climb * dt;
    }
    r.at += p.v * dt;
    // Before the round and after it, straight on along the runway.
    const over = r.phase === 'around' || r.at < 0 ? [path[0], r.at] as const : r.at > end ? [path[path.length - 1], r.at - end] as const : null;
    if (over) {
      [p.x, p.z, p.yaw] = [over[0][0] + Math.sin(yaw) * over[1], over[0][1] + Math.cos(yaw) * over[1], yaw];
    } else {
      let k = 1;
      while (k < path.length - 1 && along[k] < r.at) k++;
      const [dx, dz] = [path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]];
      const t = (r.at - along[k - 1]) / (along[k] - along[k - 1] || 1);
      [p.x, p.z] = [path[k - 1][0] + dx * t, path[k - 1][1] + dz * t];
      const turn = Math.atan2(dx, dz) - p.yaw;
      p.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, 1.5 * dt);
    }
    return r.phase === 'around' ? r.at < REACH * 1.4 : r.at < end + REACH * 1.8;
  }

  /** One that comes in at the side of the view and crosses it, low over the horizon, where the camera looks. */
  function cross(x: number, z: number, yaw: number): High {
    const side = random() < 0.5 ? -1 : 1;
    const point = (azimuth: number, elevation: number) => [x + (Math.sin(azimuth) * HIGH) / Math.tan(elevation), z + (Math.cos(azimuth) * HIGH) / Math.tan(elevation)];
    const from = point(yaw + side * (0.85 + random() * 0.35), 0.17 + random() * 0.12);
    const by = point(yaw - side * random() * 0.35, 0.16 + random() * 0.16);
    const l = Math.hypot(by[0] - from[0], by[1] - from[1]) || 1;
    return { x: from[0], z: from[1], dx: (by[0] - from[0]) / l, dz: (by[1] - from[1]) / l, t: 0, life: Math.min(520, (l * 2.2) / CRUISE), a: random() };
  }
  return planes;
}
