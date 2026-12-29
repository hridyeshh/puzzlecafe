// Hot-air balloons over the desert at dawn: a loose flock of them ahead of the car, some still low, drifting with the wind.
// Pure of three.js; balloonview.ts draws them.

export const COUNT = 9;
const DAWN = [5.2, 9.2]; // hours they are up
const AWAY = 3200; // m: farther off than this they are let go

export interface Balloon {
  x: number;
  y: number; // of its basket's floor, m over the sea
  z: number;
  top: number; // m over the ground it rises to
  size: number;
}

export interface Desert {
  height(x: number, z: number): number;
  arid(x: number, z: number): number; // 0–1
}

export function createBalloons(land: Desert, random = Math.random) {
  let [wx, wz] = [0, 0]; // the wind, m/s
  let next = 0; // the one whose height over the ground is looked at next
  const under: number[] = []; // the ground under each
  const flock = {
    up: [] as Balloon[],
    near: Infinity, // m from the car to the nearest
    /** One step of `dt` s, the car at world (x, z) heading `yaw`, at `hours` o'clock, in `clear` weather or not. */
    step(dt: number, x: number, z: number, yaw: number, hours: number, clear: boolean) {
      const dawn = hours > DAWN[0] && hours < DAWN[1];
      flock.near = Math.min(Infinity, ...flock.up.map((b) => Math.hypot(b.x - x, b.z - z)));
      if (flock.up.length && (!dawn || flock.near > AWAY)) {
        flock.up = [];
        flock.near = Infinity;
      }
      if (!flock.up.length && dawn && clear && land.arid(x, z) > 0.7) {
        const wind = random() * Math.PI * 2;
        [wx, wz] = [Math.sin(wind) * 2.2, Math.cos(wind) * 2.2];
        // Off to one side of the way ahead, so that the road passes by them and not under all of them.
        const to = yaw + (random() < 0.5 ? -1 : 1) * (0.25 + random() * 0.3);
        const [mx, mz] = [x + Math.sin(to) * 850, z + Math.cos(to) * 850];
        for (let k = 0; k < COUNT * 4 && flock.up.length < COUNT; k++) {
          const [a, r] = [random() * Math.PI * 2, 420 * Math.sqrt(random())];
          const [bx, bz] = [mx + Math.cos(a) * r, mz + Math.sin(a) * r];
          if (land.arid(bx, bz) < 0.4 || flock.up.some((b) => Math.hypot(b.x - bx, b.z - bz) < 75)) continue;
          const top = 70 + random() * 190;
          const h = land.height(bx, bz);
          under[flock.up.length] = h;
          flock.up.push({ x: bx, y: h + (0.4 + 0.6 * random()) * top, z: bz, top, size: 0.85 + random() * 0.4 });
        }
      }
      if (!flock.up.length) return;
      next = (next + 1) % flock.up.length;
      under[next] = land.height(flock.up[next].x, flock.up[next].z);
      flock.up.forEach((b, k) => {
        b.x += wx * dt * (0.7 + 0.3 * b.size);
        b.z += wz * dt * (0.7 + 0.3 * b.size);
        b.y += Math.max(-1.5, Math.min(1.5, (under[k] + b.top - b.y) * 0.05)) * dt;
      });
    },
  };
  return flock;
}
