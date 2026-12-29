// The train on the railway (world/railway.ts): once the car has driven along beside it a while, one comes up from behind,
// draws level and races it to the next signal. Pure of three.js; railview.ts draws it.
import { type Railway, STEP, railAt, type railIndex } from './world/railway.ts';

export const CARS = 8; // the engine and its coaches
export const LONG = 21; // m from one car's middle to the next
const RACE = 3000; // m
const PACE = 40; // m/s the train races at: 144 km/h
const BEHIND = 900; // m it starts behind the car
const AWAY = 1900; // m: farther off than this it is lost in the haze

export interface Train {
  at: number; // m along the railway of its nose
  way: 1 | -1;
  v: number;
  goal: number | null; // where the race ends, once it is on
}
export type RaceNews = { what: 'coming' | 'start' | 'half' | 'won' | 'lost'; ahead: number }; // m the car is ahead

export function createTrain(rail: Railway, index: ReturnType<typeof railIndex>, random = Math.random) {
  let due = 14 + random() * 10; // s of driving beside the railway until one comes
  let halfway = false;
  const trains = {
    on: null as Train | null,
    near: Infinity, // m from the car to the nearest of it
    /** A signal stands here (m along) while a race is on. */
    get goal() {
      return trains.on?.goal ?? null;
    },
    /** One step of `dt` s, the car at world (x, z) heading `yaw` at `speed` m/s: what there is to tell its driver, if anything. */
    step(dt: number, x: number, z: number, yaw: number, speed: number): RaceNews | null {
      const by = index.near(x, z, 60);
      const here = by ? by.k * STEP : null;
      const along = here === null ? 0 : Math.cos(yaw - railAt(rail, here).yaw) * speed; // m/s the way of its points
      const t = trains.on;
      if (!t) {
        trains.near = Infinity;
        if (here === null || Math.abs(along) < 12) return null;
        const way = along > 0 ? 1 : -1;
        const left = way > 0 ? rail.length - here : here;
        const back = way > 0 ? here : rail.length - here;
        if ((due -= dt) > 0 || left < RACE + 2500 || back < BEHIND + CARS * LONG) return null;
        trains.on = { at: here - way * BEHIND, way, v: Math.abs(along) + 24, goal: null };
        halfway = false;
        return { what: 'coming', ahead: BEHIND };
      }
      // It brakes for the end of the line, and stands there.
      const left = (t.way > 0 ? rail.length - t.at : t.at) - 6;
      const gap = here === null ? Infinity : (here - t.at) * t.way; // m the car is ahead of its nose
      const want = t.goal === null && gap > 0 && gap < Infinity ? Math.max(PACE, Math.min(75, Math.abs(along) + 6 + gap / 30)) : PACE;
      t.v += Math.max(-1.6, Math.min(1.6, want - t.v)) * dt;
      t.v = Math.max(0, Math.min(t.v, Math.sqrt(2 * Math.max(0, left))));
      t.at += t.way * t.v * dt;
      trains.near = Infinity;
      for (let k = 0; k < CARS; k += 1) {
        const p = railAt(rail, Math.max(0, Math.min(rail.length, t.at - t.way * k * LONG)));
        trains.near = Math.min(trains.near, Math.hypot(p.x - x, p.z - z));
      }
      if (trains.near > AWAY) {
        trains.on = null;
        due = 240 + random() * 240;
        return null;
      }
      if (t.goal === null) {
        // Level with it, and going its way: the race is on. Not twice with one train.
        if (halfway || gap > 8 || gap < -60 || along * t.way < 12) return null;
        t.goal = t.at + t.way * RACE;
        return { what: 'start', ahead: gap };
      }
      if (here === null) {
        [t.goal, halfway] = [null, true]; // the car has left the road beside it
        return null;
      }
      const togo = (t.goal - t.at) * t.way;
      if (togo <= 0 || (t.goal - here) * t.way <= 0) {
        [t.goal, halfway] = [null, true];
        return { what: gap > 0 ? 'won' : 'lost', ahead: gap };
      }
      if (!halfway && togo < RACE / 2) {
        halfway = true;
        return { what: 'half', ahead: gap };
      }
      return null;
    },
  };
  return trains;
}
