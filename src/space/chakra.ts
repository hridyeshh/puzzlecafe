// The station, as numbers: a wheel that turns round a hub that does not, and on the hub a deck where the two ships stand.
// Pure, metres, in its own frame: +y its axis, the deck on that side, the ships' noses on +z. station.ts draws it.
import type { Vector3 } from 'three';

export const RING = 66; // from the axis to the floor of its rooms
export const SPIN = Math.sqrt(9.80665 / RING); // rad/s: so that the floor pushes as hard as the ground does at home
export const DECK = 14; // over the middle of the wheel
/** Where on the deck each ship stands (looks.ts), along x. */
export const PADS = [-15.5, 15.5];

/** A solid of revolution or a box, by how far out of it a point is each way. */
const slab = (a: number, b: number) => Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b));
/** m from a point to the nearest of its hull, or of the ship on the pad `parked`; less than nothing inside. */
export function clearance({ x, y, z }: Vector3, parked = -1): number {
  const r = Math.hypot(x, z);
  return Math.min(
    parked < 0 ? Infinity : slab(Math.max(Math.abs(x - PADS[parked]) - 6, Math.abs(z) - 9), Math.abs(y - DECK - 2) - 2),
    slab(r - 3.2, Math.abs(y - DECK - 2.5) - 2.6), // the dome
    slab(Math.abs(r - 63.7) - 4.4, Math.abs(y) - 7.7), // the rooms
    slab(r - 62, Math.abs(y) - 3.5), // the spokes: they go round too fast for a ship to pass between
    slab(r - 5, Math.abs(y + 3.5) - 22), // the hub
    slab(Math.max(Math.abs(x) - 25, Math.abs(z) - 9.5), Math.abs(y - DECK + 1) - 1), // the deck
    slab(Math.max(Math.abs(z) - 52, Math.abs(x) - 6.5), Math.abs(y + 17) - 0.5), // the wings that catch the light
  );
}
