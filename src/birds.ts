// Birds, by place and hour: which are heard (audio.ts plays them), and the ones seen: flocks that sit on the road ahead or
// on water beside it and lift off as the car comes, and gulls that wheel over the shore. Pure of three.js, so node --test
// can fly them; birdview.ts draws them.
import { smoothstep } from './world/fields.ts';
import type { Biome } from './world/places.ts';

/** The recordings in public/sounds (art-src/sounds). */
export const CALLS = ['koel', 'peacock', 'gull', 'gulls', 'owl', 'owl2', 'blackbird', 'blackbird2', 'thrush', 'chorus', 'robin', 'magpierobin', 'magpierobin2', 'parakeet', 'parakeets'] as const;
export type Call = (typeof CALLS)[number];

/** Where and when the car is; all but the hour (0–24) and the biome are 0–1. */
export interface Spot {
  hour: number;
  biome: Biome;
  town: number; // inside a city
  woods: number; // how wooded it is
  sea: number; // how near the sea is
  wild: number; // rainforest
  rain: number;
  winter: number;
}

/** How many times a minute each bird calls there. */
export function calls({ hour, biome, town, woods, sea, wild, rain, winter }: Spot): Partial<Record<Call, number>> {
  const day = smoothstep(4.8, 5.8, hour) * (1 - smoothstep(18.2, 19, hour));
  const dawn = smoothstep(4.5, 5.4, hour) * (1 - smoothstep(7, 9, hour));
  const dusk = smoothstep(16.8, 17.6, hour) * (1 - smoothstep(18.6, 19.2, hour));
  const dark = 1 - smoothstep(4.2, 5, hour) + smoothstep(18.8, 19.8, hour);
  const about = (1 - 0.75 * rain) * (1 - 0.85 * town);
  const land = biome === 'sea' ? 0 : 1 - wild;
  const green = biome === 'desert' ? 0 : land;
  // The dawn chorus: everything in the wood at once, thinning to a song now and then through the day.
  const wood = green * smoothstep(0.4, 0.65, woods) * about * (1 - 0.7 * winter);
  const song = wood * (dawn + 0.35 * dusk + 0.12 * day);
  const farm = (biome === 'country' ? land : 0) * about;
  const jungle = wild * about * (0.35 * day + dawn + 0.4 * dusk);
  const shore = biome === 'mountains' || biome === 'desert' ? 0 : smoothstep(0.55, 0.85, sea) * day * about;
  const night = green * dark * about * (0.4 + 0.6 * woods) + wild * dark * about * 0.5;
  return {
    chorus: 3.2 * wood * dawn,
    blackbird: 6 * song,
    blackbird2: 5 * song,
    thrush: 6 * song,
    robin: 6 * song,
    koel: farm * (1 - 0.8 * winter) * (3 * dawn + 0.7 * day + 1.2 * dusk) + 1.5 * jungle,
    peacock: farm * (1.6 * dawn + 0.4 * day + 1.8 * dusk),
    gull: 2.4 * shore,
    gulls: 1.6 * shore,
    owl: 1.5 * night,
    owl2: 1.2 * night,
    magpierobin: 7 * jungle + farm * (1.5 * dawn + 0.3 * day),
    magpierobin2: 6 * jungle,
    parakeet: 5 * jungle,
    parakeets: 5 * jungle + 0.4 * farm * day,
  };
}

export type Kind = 'pigeon' | 'crow' | 'dove' | 'parakeet' | 'egret' | 'gull';
/** `span`: m, wingtip to wingtip; `speed`: m/s; `beats`: wingbeats a second; `tint`: sRGB; `wing`: how much darker its wings are, 0–1. */
export const KINDS: Record<Kind, { span: number; speed: number; beats: number; tint: number; wing: number }> = {
  pigeon: { span: 0.68, speed: 14, beats: 7, tint: 0xd3d6db, wing: 0.45 },
  crow: { span: 0.95, speed: 12, beats: 4.5, tint: 0x1b1c20, wing: 0 },
  dove: { span: 0.55, speed: 14, beats: 8, tint: 0xdcc3a4, wing: 0.4 },
  parakeet: { span: 0.5, speed: 14, beats: 8, tint: 0x5fae35, wing: 0.3 },
  egret: { span: 1.35, speed: 10, beats: 3, tint: 0xf4f3ee, wing: 0 },
  gull: { span: 1.35, speed: 10, beats: 2.6, tint: 0xf2f3f3, wing: 0.45 },
};
/** What sits on the road in each kind of country. */
const ROAD: Record<Biome, Kind> = { sea: 'pigeon', coast: 'pigeon', country: 'pigeon', rainforest: 'parakeet', mountains: 'crow', desert: 'dove' };

export interface Bird {
  x: number; // world m
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number; // 0 is +z
  pitch: number; // rad, nose down
  bank: number; // rad
  phase: number; // of its wingbeat, rad
  beat: number; // 0–1: how hard it beats
  open: number; // 0 wings shut, 1 spread
  wait: number; // s until it takes off
  t: number; // s in the air
  out: [number, number]; // the way it breaks, unit x, z
  a: number; // 0–1, its own
  r: number; // m, a gull's circle
  floor: number; // the ground under it, lately
}
export interface Flock {
  kind: Kind;
  state: 'rest' | 'up' | 'wheel';
  x: number; // its middle, where it settled or wheels
  y: number;
  z: number;
  on: 'road' | 'water' | 'air';
  away: [number, number]; // the way it leaves, unit x, z
  t: number; // s in this state
  grow: number; // 0–1: how far it has come into sight
  leaving: boolean;
  birds: Bird[];
}

/** What the birds need to know of the land. */
export interface Land {
  height(x: number, z: number): number;
  /** The nearest road point about there, with the road's direction. */
  road(x: number, z: number): { x: number; z: number; h: number; tx: number; tz: number; half: number } | null;
  /** The water's level where it is open enough to sit on; else null. */
  water(x: number, z: number): number | null;
  /** Continentalness: below 0 is sea. */
  shore(x: number, z: number): number;
}
export interface Car {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
}

export const MOST = 56; // birds at once
const LEAD = 200; // m ahead a flock settles: too far off to see it come
const GONE = 330; // m

export function createBirds(land: Land, random: () => number = Math.random) {
  const flocks: Flock[] = [];
  // s until it next looks for a place to settle a flock, on the road, on water and over the shore: one of each at most.
  const next = { road: 6, water: 2, air: 1 };
  const api = {
    flocks,
    /** m from the car to the nearest bird in the air close by it: while one is near, every frame is to be drawn (pafe/echo.ts). */
    near: Infinity,
    /**
     * One step of `dt` s with the car there; `biome` where it is, `out`: whether birds are about (by day, not in a storm).
     * Returns a flock that has just lifted off, or null.
     */
    step(dt: number, car: Car, biome: Biome, out: boolean): Flock | null {
      let rose: Flock | null = null;
      api.near = Infinity;
      const [fx, fz] = [Math.sin(car.yaw), Math.cos(car.yaw)];
      for (let i = flocks.length - 1; i >= 0; i--) {
        const f = flocks[i];
        f.t += dt;
        const d = Math.hypot(f.x - car.x, f.z - car.z);
        if (f.state === 'rest') {
          if (d < (f.on === 'water' ? Math.max(115, car.speed * 3) : Math.max(22, car.speed * 2.1)) && Math.abs(car.speed) > 2) {
            lift(f, car);
            rose = f;
          } else if (d > GONE) f.leaving = true;
        } else if (f.state === 'wheel' ? d > GONE + 90 || !out : f.t > 26) f.leaving = true;
        f.grow = Math.max(0, Math.min(1, f.grow + (f.leaving ? -dt : dt) / 1.5));
        if (f.leaving && f.grow === 0) {
          flocks.splice(i, 1);
          next[f.on] = f.on === 'road' ? 20 + random() * 45 : 4 + random() * 10;
          continue;
        }
        f.birds.forEach((b, k) => fly(f, b, k, dt));
        if (f.state === 'up') for (const b of f.birds) if (b.t > 0) api.near = Math.min(api.near, Math.hypot(b.x - car.x, b.y - car.y, b.z - car.z));
      }
      if (!out) return rose;
      for (const on of ['road', 'water', 'air'] as const) {
        if (flocks.some((f) => f.on === on) || (next[on] -= dt) > 0 || (on === 'road' && car.speed < 6)) continue;
        next[on] = 2.5; // again shortly, if nowhere there will do
        const f = on === 'road' ? onRoad(car, fx, fz, biome) : on === 'water' ? onWater(car, fx, fz) : overShore(car, fx, fz);
        if (f) flocks.push(f);
      }
      return rose;
    },
  };

  const bird = (x: number, y: number, z: number): Bird => ({
    x, y, z, vx: 0, vy: 0, vz: 0, yaw: random() * Math.PI * 2, pitch: 0, bank: 0, phase: random() * 6, beat: 0, open: 0, wait: 0, t: 0, out: [0, 1], a: random(), r: 0, floor: y,
  });
  const flock = (kind: Kind, on: Flock['on'], x: number, y: number, z: number, birds: Bird[]): Flock => ({
    kind, on, state: on === 'air' ? 'wheel' : 'rest', x, y, z, away: [0, 1], t: 0, grow: 0, leaving: false, birds,
  });

  /** On the road LEAD m on, followed from the car in steps, as it bends. */
  function onRoad(car: Car, fx: number, fz: number, biome: Biome): Flock | null {
    let [x, z, dx, dz] = [car.x, car.z, fx, fz];
    let p: ReturnType<Land['road']> = null;
    for (let s = 0; s < LEAD; s += 40) {
      p = land.road(x + dx * 40, z + dz * 40);
      if (!p || Math.hypot(p.x - x, p.z - z) < 20 || Math.hypot(p.x - x, p.z - z) > 60) return null; // the road ends, or this is another
      const along = Math.sign(p.tx * dx + p.tz * dz) || 1;
      [x, z, dx, dz] = [p.x, p.z, p.tx * along, p.tz * along];
    }
    if (!p || Math.hypot(x - car.x, z - car.z) < LEAD * 0.7) return null; // round a hairpin: it would come into being in sight
    const birds = Array.from({ length: 14 + Math.floor(random() * 10) }, () => {
      const [s, w] = [(random() + random() - 1) * 9, (random() * 2 - 1) * p.half * 0.85];
      return bird(x + dx * s - dz * w, p.h, z + dz * s + dx * w);
    });
    return flock(ROAD[biome], 'road', x, p.h, z, birds);
  }

  /** On a river or a lake beside the way ahead. */
  function onWater(car: Car, fx: number, fz: number): Flock | null {
    for (let k = 0; k < 14; k++) {
      const [s, w] = [130 + random() * 110, (random() < 0.5 ? -1 : 1) * (10 + random() * 100)];
      const [x, z] = [car.x + fx * s - fz * w, car.z + fz * s + fx * w];
      const level = land.water(x, z);
      if (level === null) continue;
      const birds: Bird[] = [];
      for (let i = 0; i < 14; i++) {
        const [bx, bz] = [x + (random() + random() - 1) * 14, z + (random() + random() - 1) * 14];
        if (land.water(bx, bz) !== null) birds.push(bird(bx, level, bz));
      }
      if (birds.length > 4) return flock('egret', 'water', x, level, z, birds);
    }
    return null;
  }

  /** Over the edge of the sea by the way ahead, about as high as the road: from a cliff's top they wheel at eye level. */
  function overShore(car: Car, fx: number, fz: number): Flock | null {
    for (let k = 0; k < 8; k++) {
      const [s, w] = [70 + random() * 110, (random() * 2 - 1) * 110];
      const [x, z] = [car.x + fx * s - fz * w, car.z + fz * s + fx * w];
      const c = land.shore(x, z);
      if (c < -0.06 || c > 0.025) continue;
      const y = Math.max(car.y + 4, land.height(x, z) + 8, 8);
      const birds = Array.from({ length: 8 + Math.floor(random() * 6) }, () => {
        const b = bird(x, y + random() * 15, z);
        b.r = 9 + random() * 24;
        b.open = 1;
        b.t = random() * 60;
        return b;
      });
      return flock('gull', 'air', x, y, z, birds);
    }
    return null;
  }

  /** Off they go: from the road to the car's sides, from the water away from it. */
  function lift(f: Flock, car: Car) {
    f.state = 'up';
    f.t = 0;
    const [fx, fz] = [Math.sin(car.yaw), Math.cos(car.yaw)];
    const side = random() < 0.5 ? -1 : 1;
    const unit = (x: number, z: number): [number, number] => {
      const l = Math.hypot(x, z) || 1;
      return [x / l, z / l];
    };
    f.away = f.on === 'water' ? unit(f.x - car.x + fx * 30, f.z - car.z + fz * 30) : unit(fx * 1.3 - fz * side, fz * 1.3 + fx * side);
    for (const b of f.birds) {
      const [dx, dz] = [b.x - car.x, b.z - car.z];
      const over = dz * fx - dx * fz; // m to the right of the car's line
      const s = Math.abs(over) > 0.4 ? Math.sign(over) : random() < 0.5 ? -1 : 1;
      const [jx, jz] = [(random() - 0.5) * 0.6, (random() - 0.5) * 0.6];
      b.out = f.on === 'water' ? unit(...unit(dx, dz).map((v, i) => v + (i ? jz : jx) * 1.6) as [number, number]) : unit(-fz * s + fx * 1.1 + jx, fx * s + fz * 1.1 + jz);
      b.yaw = Math.atan2(b.out[0], b.out[1]);
      b.wait = random() * (f.on === 'water' ? 0.9 : 0.3);
    }
  }

  let turn = 0; // whose floor is looked up next: one bird a step
  function fly(f: Flock, b: Bird, k: number, dt: number) {
    const { speed, beats } = KINDS[f.kind];
    if (f.state === 'rest') {
      b.pitch = f.on === 'road' ? Math.max(0, Math.sin(f.t * (1.1 + b.a) + b.phase)) ** 6 * 0.9 : 0; // pecking
      return;
    }
    if (f.state === 'wheel') {
      // Round and round on still wings, leaning in, with a few beats now and then; each circle drifts about.
      b.t += dt;
      const way = b.a < 0.5 ? 1 : -1;
      const a = b.phase + (way * b.t * speed) / b.r;
      const [cx, cz] = [f.x + 14 * Math.sin(b.t * 0.05 + b.a * 40), f.z + 14 * Math.cos(b.t * 0.043 + b.a * 70)];
      b.x = cx + Math.sin(a) * b.r;
      b.z = cz + Math.cos(a) * b.r;
      b.vy = Math.cos(b.t * 0.31 + b.a * 20) * 0.6;
      b.y += b.vy * dt;
      b.yaw = a + (way * Math.PI) / 2;
      b.bank = way * Math.min(0.75, (speed * speed) / (9.8 * b.r));
      b.beat += ((Math.sin(b.t * 0.7 + b.a * 30) > 0.45 ? 0.75 : 0.05) - b.beat) * (1 - Math.exp(-3 * dt));
      return beatOn(b, beats, dt);
    }
    if ((b.wait -= dt) > 0) return;
    b.t += dt;
    if (turn++ % 16 === k % 16) b.floor = land.height(b.x, b.z);
    // Up and out hard, then together, away.
    const free = smoothstep(1.2, 3.2, b.t);
    const wobble = Math.sin(b.t * 1.7 + b.a * 30) * 0.18;
    const [gx, gz] = [b.out[0] * (1 - free) + (f.away[0] + wobble * f.away[1]) * free, b.out[1] * (1 - free) + (f.away[1] - wobble * f.away[0]) * free];
    const l = Math.hypot(gx, gz) || 1;
    const pace = speed * (0.5 + 0.5 * free) * (0.92 + 0.16 * b.a);
    const top = Math.max(f.y, b.floor) + 16 + b.a * 12;
    const climb = f.on === 'water' ? 3.6 : 7.5;
    const up = b.t < 1.6 ? climb : Math.max(-1.5, Math.min(b.y < b.floor + 7 ? 5 : 2.6, (top - b.y) * 0.5));
    const ease = 1 - Math.exp(-dt / 0.28);
    b.vx += ((gx / l) * pace - b.vx) * ease;
    b.vz += ((gz / l) * pace - b.vz) * ease;
    b.vy += (up - b.vy) * ease;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    const yaw = Math.atan2(b.vx, b.vz);
    const off = Math.atan2(Math.sin(yaw - b.yaw), Math.cos(yaw - b.yaw));
    b.yaw += off * (1 - Math.exp(-6 * dt));
    b.bank += (Math.max(-0.8, Math.min(0.8, off * 1.6)) - b.bank) * (1 - Math.exp(-5 * dt));
    b.pitch = -Math.atan2(b.vy, Math.hypot(b.vx, b.vz)) * 0.7;
    b.open = Math.min(1, b.open + dt / 0.12);
    b.beat += ((b.t < 3 ? 1 : 0.7) - b.beat) * (1 - Math.exp(-10 * dt));
    beatOn(b, beats * (b.t < 1.5 ? 1.35 : 1), dt);
  }
  const beatOn = (b: Bird, beats: number, dt: number) => {
    b.phase = (b.phase + dt * beats * Math.PI * 2 * (0.9 + 0.2 * b.a)) % (Math.PI * 200);
  };
  return api;
}
