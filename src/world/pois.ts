// Places along roads: paperboxd cafés and bookstores, petrol stations and hoardings, and the stops people have made
// (eateries, tea stalls, shrines, viewpoints; their pieces in things.ts). Anchored to road geometry, so pure and local.
import { APPROACH } from './blocks.ts';
import { COAST_C, type Fields } from './fields.ts';
import { hash } from './hash.ts';
import { biomeAt } from './places.ts';
import { HIGHWAY_HALF, ROAD_HALF, type Junction, type Near, type Road, type RoadIndex, gradient } from './roads.ts';

/** What people have made by the road, drawn from the pieces of things.ts. */
const STOPS = ['dhaba', 'layby', 'chai', 'bus', 'shrine', 'market', 'post', 'overlook', 'kiosk', 'banyan', 'drivein'] as const;
export type Stop = (typeof STOPS)[number];
export type PoiKind = 'cafe' | 'station' | 'hoarding' | 'bookstore' | Stop;
export const isStop = (kind: PoiKind): kind is Stop => (STOPS as readonly string[]).includes(kind);

/** A place by a road. Its local +z: buildings face the road, hoardings face oncoming traffic (right-hand). */
export interface Poi {
  kind: PoiKind;
  x: number;
  z: number;
  h: number; // road height at the anchor; pads flatten to it
  yaw: number;
  pad: number; // radius of flattened ground, 0 for none
  pick: number; // hash for choosing brand, poster and format
}

const LINE = 640; // m between the lines whose crossings with the coast road anchor POIs
const CLEAR = 60; // m kept free of POIs around junctions
// m from the centreline of a road as wide as the coast road; wider roads push them out by their extra half width.
// A café's terrace front is 11 m ahead of it (props.ts), so it ends 3 m past the asphalt, as in the concept art.
export const SETBACK: Record<PoiKind, number> = {
  cafe: 18, station: 34, hoarding: ROAD_HALF + 7, bookstore: 24, dhaba: 20, layby: 23, chai: 9.5, bus: 8, shrine: 9.5, market: 13.5,
  post: 8.5, overlook: 13.5, kiosk: ROAD_HALF + 3.2, banyan: 19, drivein: 34,
};
const PAD: Record<PoiKind, number> = {
  cafe: 16, station: 22, hoarding: 0, bookstore: 12, dhaba: 15, layby: 16, chai: 5, bus: 4, shrine: 4, market: 9,
  post: 4, overlook: 8, kiosk: 0, banyan: 12, drivein: 26,
};
/** The stops an inland road may have where it has nothing else, by the kind of country, with how likely each is; on the
 * highways and on the narrow roads between them. The rest of the places stay empty: the road is a quiet one. */
type Odds = [Stop, number][];
const HIGHWAY: Record<string, Odds> = {
  country: [['dhaba', 0.18], ['chai', 0.12], ['bus', 0.12], ['market', 0.1], ['shrine', 0.09], ['layby', 0.07], ['post', 0.05], ['banyan', 0.06], ['drivein', 0.02]],
  mountains: [['chai', 0.2], ['shrine', 0.18], ['overlook', 0.14], ['post', 0.06]],
  desert: [['dhaba', 0.18], ['shrine', 0.12], ['layby', 0.1], ['chai', 0.08], ['drivein', 0.03]],
  rainforest: [['chai', 0.15], ['shrine', 0.12], ['bus', 0.1], ['banyan', 0.07]],
};
const LOCAL: Record<string, Odds> = {
  country: [['shrine', 0.14], ['bus', 0.13], ['chai', 0.12], ['kiosk', 0.09], ['banyan', 0.09], ['market', 0.05]],
  mountains: [['shrine', 0.2], ['overlook', 0.14], ['chai', 0.12]],
  desert: [['shrine', 0.16], ['chai', 0.08]],
  rainforest: [['shrine', 0.14], ['banyan', 0.1], ['chai', 0.1], ['kiosk', 0.05]],
};
/** Which of `odds` the number `u` (0–1) falls on, if any. */
function draw(odds: Odds, u: number): Stop | null {
  for (const [kind, p] of odds) {
    if (u < p) return kind;
    u -= p;
  }
  return null;
}
const TILT = (20 * Math.PI) / 180; // hoardings turn this far toward the road

/** Where the coast (C = COAST_C) crosses the line x = line (axis 0) or z = line (axis 1), searching lo..hi. */
function crossing(f: Fields, axis: number, line: number, lo: number, hi: number): number | null {
  const at = (u: number) => (axis ? f.continent(u, line) : f.continent(line, u)) - COAST_C;
  let flo = at(lo);
  if (flo >= 0 === at(hi) >= 0) return null;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    const fm = at(mid);
    if (fm >= 0 === flo >= 0) {
      lo = mid;
      flo = fm;
    } else hi = mid;
  }
  return (lo + hi) / 2;
}

/** POIs anchored inside [x0, x1) × [z0, z1), but none where the ground within r m is `taken`. `junctions` and `index` must cover 60 m beyond it. */
export function placePois(
  f: Fields,
  roads: Road[],
  junctions: Junction[],
  index: RoadIndex,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  taken: (x: number, z: number, r: number) => boolean = () => false,
): Poi[] {
  const out: Poi[] = [];
  const seen = new Set<number>();
  const near: Near = { d: 0, h: 0 };
  // side +1 puts the POI along the road's across direction (nx, nz), -1 opposite
  const place = (kind: PoiKind, ax: number, az: number, ah: number, nx: number, nz: number, side: number, pick: number, half: number) => {
    if (ax < x0 || ax >= x1 || az < z0 || az >= z1 || seen.has(pick)) return;
    if (junctions.some((j) => Math.hypot(j.x - ax, j.z - az) < CLEAR)) return;
    if (f.cityAt(ax, az, APPROACH + 40)) return; // a city dresses the roads into it itself (blocks.ts)
    if (f.trackAt(ax, az, 60)) return; // nor on a track's site (track.ts dresses it)
    const sx = nx * side;
    const sz = nz * side;
    const x = ax + sx * (SETBACK[kind] + half - ROAD_HALF);
    const z = az + sz * (SETBACK[kind] + half - ROAD_HALF);
    // Would stand on another road: its own road must be the nearest, and the back half of its pad 4 m clear of any
    // asphalt (the front half reaches to its own road). Under 32 m, so the bucketed query is exact (a full scan made
    // big maps slow).
    if (f.water(x, z) < Math.max(PAD[kind], 8) + 14) return; // nor in a river
    if (taken(x, z, Math.max(PAD[kind], 6) + 6)) return; // nor under the railway
    if (index.near(x, z, near).d < SETBACK[kind] - 1.5) return;
    for (const a of [-1, -0.5, 0, 0.5, 1]) {
      const [c, s] = [Math.cos((a * Math.PI) / 2), Math.sin((a * Math.PI) / 2)];
      if (index.near(x + (sx * c - sz * s) * PAD[kind], z + (sz * c + sx * s) * PAD[kind], near).d < ROAD_HALF + 4) return;
    }
    let yaw: number;
    if (kind === 'hoarding') {
      // Drivers with the board on their right travel along (sz, -sx); it faces them, turned toward the road.
      yaw = Math.atan2(-sz * Math.cos(TILT) - sx * Math.sin(TILT), sx * Math.cos(TILT) - sz * Math.sin(TILT));
    } else yaw = Math.atan2(-sx, -sz); // front to the road
    seen.add(pick);
    out.push({ kind, x, z, h: ah, yaw, pad: PAD[kind], pick });
  };

  for (const r of roads) {
    if (r.city || r.track || r.deck || r.tube) continue; // cities and tracks place their own; nothing stands on a bridge or in a tunnel
    if (r.coast) {
      // Where the coast road crosses the lines x = m·LINE and z = m·LINE.
      for (let k = 0; k + 1 < r.x.length; k++) {
        for (const axis of [0, 1]) {
          const a = axis ? r.z[k] : r.x[k];
          const b = axis ? r.z[k + 1] : r.x[k + 1];
          const m = Math.floor(Math.max(a, b) / LINE);
          if (a < m * LINE === b < m * LINE) continue;
          // The true contour's crossing with the line, not the traced segment's, so a coarse map trace agrees.
          const other = axis ? [r.x[k], r.x[k + 1]] : [r.z[k], r.z[k + 1]];
          const u = crossing(f, axis, m * LINE, Math.min(...other) - 16, Math.max(...other) + 16);
          if (u === null) continue;
          const px = axis ? u : m * LINE;
          const pz = axis ? m * LINE : u;
          const ph = f.smooth(px, pz);
          const [nx, nz] = gradient(f, px, pz);
          const key = hash(f.seed, axis + 1, m, Math.round(u));
          const roll = key / 4294967296;
          // n points inland, so -1 is the sea side: there only where the land is, and not a cliff falling away
          const seaSide = (gap: number) => f.continent(px - nx * gap, pz - nz * gap) > 0.015 && f.smooth(px - nx * gap, pz - nz * gap) > ph - 4;
          if (roll < 0.18) place('cafe', px, pz, ph, nx, nz, seaSide(SETBACK.cafe + PAD.cafe) ? -1 : 1, key, r.half);
          else if (roll < 0.36) place('station', px, pz, ph, nx, nz, 1, key, r.half);
          else if (roll < 0.76) {
            const side = key & 512 && seaSide(SETBACK.hoarding) ? -1 : 1;
            place('hoarding', px, pz, ph, nx, nz, side, key, r.half);
          } else if (Math.abs((axis ? px : pz) / LINE - Math.round((axis ? px : pz) / LINE)) * LINE > 90) {
            // Clear of where the road crosses a line of the other axis, which has a place of its own: a viewpoint over the
            // sea where there is land for one, else a tea stall, a fish market or a bus shelter on the land side.
            if (roll < 0.88 && seaSide(SETBACK.overlook + PAD.overlook)) place('overlook', px, pz, ph, nx, nz, -1, key, r.half);
            else place(roll < 0.92 ? 'chai' : roll < 0.96 ? 'market' : 'bus', px, pz, ph, nx, nz, 1, key, r.half);
          }
        }
      }
    } else if (r.pass) {
      // A pass: at the top a café (a lodge, in the mountains) half the time, else a viewpoint; nothing on the hairpins.
      const k = r.h.indexOf(Math.max(...r.h));
      const key = hash(f.seed, r.id, 3);
      const cafe = key / 4294967296 < 0.5;
      const over = (side: number) => f.smooth(r.x[k] + r.nx[k] * side * 90, r.z[k] + r.nz[k] * side * 90);
      place(cafe ? 'cafe' : 'overlook', r.x[k], r.z[k], r.h[k], r.nx[k], r.nz[k], cafe ? (key & 512 ? 1 : -1) : over(1) < over(-1) ? 1 : -1, key, r.half); // the view is over the lower side
    } else if (r.x.length >= 12) {
      // Inland roads: a station or a café halfway along, hoardings a quarter of the way in from each end, or one of the
      // stops where there is none of those.
      for (let slot = 0; slot < 3; slot++) {
        const k = Math.floor((r.x.length * (slot + 1)) / 4);
        const key = hash(f.seed, r.id, slot);
        const roll = key / 4294967296;
        const side = key & 512 ? 1 : -1;
        // Halfway along: a station, or a paperboxd café (a lodge in the mountains, a diner in the desert, see props),
        // or in the countryside a paperboxd bookstore.
        const book = roll >= 0.22 && roll < 0.3 && biomeAt(f, r.x[k], r.z[k]) === 'country';
        const free = slot === 1 ? 0.3 : 0.5; // over this a place has nothing: there may be a stop
        const odds = r.half === HIGHWAY_HALF ? HIGHWAY : LOCAL;
        const spare = () => (roll < free || r.x.length < 75 ? null : draw(odds[biomeAt(f, r.x[k], r.z[k])] ?? odds.country, (roll - free) / (1 - free)));
        const kind = slot !== 1 ? (roll < 0.5 ? 'hoarding' : spare()) : roll < 0.12 ? 'station' : roll < 0.22 ? 'cafe' : book ? 'bookstore' : spare();
        if (kind) place(kind, r.x[k], r.z[k], r.h[k], r.nx[k], r.nz[k], side, key, r.half);
      }
    }
  }
  return out;
}
