// The cornfield's drone: drive near a field and it turns up just ahead, low, flying away from you into the corn. It
// lures: it waits when you fall behind, darts off when you close in, weaves about the field. Keep under it for HOLD
// seconds and it is yours: it comes down in the corn. Pure of three.js, so node --test can fly it; main.ts draws it.
import { CORN_HALF, type Cornfield, fieldFrame, fromField, inField } from './world/corn.ts';

const SHOW = CORN_HALF + 250; // m from a field's middle at which the drone turns up
const LEAVE = CORN_HALF + 700; // m: it goes, unless you caught it
const AHEAD = 70; // m in front of the car it turns up
const LOW = 7; // m above the ground, over the corn, while you chase
const HIGH = 16; // m, while it waits for you
const NEAR = 40; // m: closer, and it darts
const FAR = 150; // m: farther, and it waits
const CATCH = 10; // m, under it (along the ground)
export const HOLD = 3; // s under it to catch it
const TURN = 0.8; // rad/s at most
const MARGIN = 40; // m in from the field's edge its turns keep to

export type Phase = 'off' | 'flee' | 'caught';

/** `ground(x, z)`: the ground's height at world (x, z). `random`: 0–1, for where it weaves. */
export function createDrone(ground: (x: number, z: number) => number, random: () => number = Math.random) {
  const d = {
    phase: 'off' as Phase,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0, // heading: 0 is +z
    bank: 0, // rad, into its turns
    speed: 0, // m/s
    hold: 0, // 0–1: how nearly caught
    gap: Infinity, // m from the car, along the ground
    field: null as Cornfield | null,
    target: [0, 0] as [number, number], // where it is weaving to, world x, z
  };

  /** A point to weave to: inside the field, away from the car and ahead of it, where its driver looks. */
  function pick(carX: number, carZ: number, carYaw: number) {
    const f = d.field!;
    let best: [number, number] = [f.x, f.z];
    let far = -Infinity;
    for (let k = 0; k < 4; k++) {
      const p = fromField(f, (random() * 2 - 1) * (CORN_HALF - MARGIN), (random() * 2 - 1) * (CORN_HALF - MARGIN));
      const ahead = (p[0] - carX) * Math.sin(carYaw) + (p[1] - carZ) * Math.cos(carYaw);
      const away = Math.hypot(p[0] - carX, p[1] - carZ) - 0.5 * Math.hypot(p[0] - d.x, p[1] - d.z) + 0.8 * ahead; // not too far for it
      if (away > far) [best, far] = [p, away];
    }
    d.target = best;
  }

  return {
    d,
    /**
     * One step of `dt` s, the car at world (x, z) heading `yaw` at `speed` m/s, `field` the nearest cornfield (or null).
     * Returns 'seen' when it turns up and 'caught' when it is caught.
     */
    step(dt: number, field: Cornfield | null, x: number, z: number, yaw: number, speed: number): 'seen' | 'caught' | null {
      if (d.phase === 'off') {
        if (!field || Math.hypot(x - field.x, z - field.z) > SHOW || speed < 4) return null;
        Object.assign(d, { phase: 'flee', field, yaw, bank: 0, speed: Math.max(speed, 12), hold: 0 });
        [d.x, d.z] = [x + Math.sin(yaw) * AHEAD, z + Math.cos(yaw) * AHEAD];
        d.y = ground(d.x, d.z) + LOW + 3;
        pick(x, z, yaw);
        // Away from you first, straight on, if that is into the field.
        const on: [number, number] = [d.x + Math.sin(yaw) * 120, d.z + Math.cos(yaw) * 120];
        if (inField(field, ...on, MARGIN)) d.target = on;
        return 'seen';
      }
      const f = d.field!;
      d.gap = Math.hypot(d.x - x, d.z - z);
      if (Math.hypot(x - f.x, z - f.z) > LEAVE) {
        d.phase = 'off';
        return null;
      }
      if (d.phase === 'caught') {
        // Down into the corn, gliding to a stop, wings level.
        d.speed = Math.max(0, d.speed - 8 * dt);
        d.bank *= Math.exp(-3 * dt);
        d.x += Math.sin(d.yaw) * d.speed * dt;
        d.z += Math.cos(d.yaw) * d.speed * dt;
        d.y = Math.max(ground(d.x, d.z) + 0.5, d.y - 2 * dt);
        return null;
      }
      // Weave: on to the next point when this one is reached; back to the middle if it has strayed out.
      if (Math.hypot(d.target[0] - d.x, d.target[1] - d.z) < 25) pick(x, z, yaw);
      const [u, v] = fieldFrame(f, d.x, d.z);
      if (Math.max(Math.abs(u), Math.abs(v)) > CORN_HALF && !inField(f, ...d.target, MARGIN - 1)) d.target = [f.x, f.z];
      // Lure: wait when the car falls behind, keep ahead at its pace, dart when it closes in.
      const want = d.gap > FAR ? 5 : d.gap < NEAR ? Math.max(24, speed * 0.8) : Math.max(16, speed * 0.7);
      d.speed += Math.max(-6 * dt, Math.min(6 * dt, want - d.speed));
      const aim = Math.atan2(d.target[0] - d.x, d.target[1] - d.z);
      const off = Math.atan2(Math.sin(aim - d.yaw), Math.cos(aim - d.yaw));
      const turn = Math.max(-TURN, Math.min(TURN, off * 1.5));
      d.yaw += turn * dt;
      d.bank += (-turn * 0.5 - d.bank) * (1 - Math.exp(-4 * dt));
      d.x += Math.sin(d.yaw) * d.speed * dt;
      d.z += Math.cos(d.yaw) * d.speed * dt;
      const up = ground(d.x, d.z) + (d.gap > FAR ? HIGH : LOW);
      d.y += Math.max(-3 * dt, Math.min(3 * dt, up - d.y));
      d.hold = d.gap < CATCH ? Math.min(1, d.hold + dt / HOLD) : Math.max(0, d.hold - dt / (2 * HOLD));
      if (d.hold < 1) return null;
      d.phase = 'caught';
      return 'caught';
    },
  };
}
