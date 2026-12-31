// The launch centre: one in the world, on open land by the sea a few kilometres from where a first drive starts, levelled
// like a race track's (tracks.ts) and ringed by a road that the inland roads end on. Three gates lead in, none of them shut.
// Its rocket stands on the sea's side of the middle; inland of it lie the halls it is put together in, mission control, the
// laboratories, the offices and the visitors' side. What stands where is all here: the rocket's own things are drawn by
// ../launchview.ts, the halls as pieces of the country (things.ts) in shapes of their own (../launchpieces.ts). Pure, like
// the rest of world/.
import { type Airport, airportAt } from './airport.ts';
import type { Probe } from './cities.ts';
import { rand } from './hash.ts';

/** Its frame is the airport's: u along `yaw`, out to sea; v to the left of that. `pad` is the same with the rocket at (0, 0), which all that is in it goes by. */
export interface Launch extends Airport {
  pad: Airport;
}

const RING = 900;
const OUT = 430; // m the rocket stands out from the middle, to the sea
const NEAR = 3200; // m from the world's middle, where first drives start: no nearer
const FAR = 9000;
export const PAD = 46; // m: the radius of the concrete the rocket stands on
const ROUND = 31; // m from the rocket to the way round it
export const BOARD = { u: -ROUND, v: 0 }; // where a car stops to board
/** Where the ship comes back to: a pad of its own. */
export const LANDING = { u: 40, v: -300, r: 32 };
export const HALL = { u: -190, v: 215 }; // the assembly building's middle
/** The older pad, for the smaller rocket. */
export const PAD1 = { u: 122, v: 420, r: 34 };
/** Where what comes home on wings does. */
export const STRIP = { v: -560, from: -600, to: 180, half: 15 };

/** Its halls' kinds, and those of what stands about them: pieces of things.ts, whose shapes are made only once somebody comes near. */
const HALL_KINDS = [
  'rocketgarden', 'carpark', 'museum', 'oldchurch', 'headquarters', 'programme', 'engineering', 'dynamics', 'flats', 'cricket', 'avionics', 'lifesciences', 'materials', 'astronauts',
  'robotics', 'vacuum', 'windtunnel', 'guidance', 'propulsion', 'physics', 'mission', 'tracking', 'launchcontrol', 'weather', 'satellites', 'solids', 'stores', 'booster', 'parachutes',
  'cryogenics', 'crawler', 'integration', 'plant', 'canteen', 'medical', 'fire', 'solarfield', 'power', 'gallery', 'press', 'helipad', 'teststand', 'sounding', 'glider',
] as const;
type HallKind = (typeof HALL_KINDS)[number];
export const LAUNCH_KINDS = [...HALL_KINDS, 'oldpad', 'launchgate', 'signboard', 'streetlamp', 'parkedcar', 'hedge'] as const;
export type LaunchKind = (typeof LAUNCH_KINDS)[number];

/** One of its places: its middle at (u, v), `w` m across its front and `d` m deep, the front turned `face` quarter turns from looking out to sea (1: to the left); round it `yard` m are paved. */
export interface Hall {
  kind: HallKind;
  name: string;
  u: number;
  v: number;
  w: number;
  d: number;
  face: 0 | 1 | 2 | 3;
  yard: number;
}
const hall = (kind: HallKind, name: string, u: number, v: number, w: number, d: number, face: Hall['face'], yard = 8): Hall => ({ kind, name, u, v, w, d, face, yard });
export const HALLS: Hall[] = [
  // In by the gate: for visitors.
  hall('rocketgarden', 'Rocket Garden', -1242, 92, 100, 120, 3, 0),
  hall('carpark', 'Visitors', -1242, -84, 84, 110, 1, 0),
  hall('museum', 'Space Museum', -1055, 82, 120, 86, 3),
  hall('oldchurch', 'The Old Church', -1055, 232, 60, 70, 3, 0),
  // Offices.
  hall('headquarters', 'Headquarters', -1055, -86, 112, 62, 1),
  hall('programme', 'Programme Office', -1055, -228, 110, 56, 1),
  hall('engineering', 'Engineering', -870, 78, 124, 74, 3),
  hall('dynamics', 'Flight Dynamics', -870, -78, 120, 78, 1),
  hall('flats', 'Residences', -870, -386, 130, 100, 1, 4),
  hall('cricket', 'Cricket Ground', -1062, -400, 120, 120, 1, 0),
  // Laboratories.
  hall('avionics', 'Avionics Laboratory', -870, 235, 118, 78, 3),
  hall('lifesciences', 'Life Sciences Laboratory', -870, 395, 122, 88, 3),
  hall('materials', 'Materials Laboratory', -870, -226, 118, 78, 1),
  hall('astronauts', 'Astronaut Training Centre', -690, 80, 124, 78, 3),
  hall('robotics', 'Robotics Laboratory', -690, 236, 130, 90, 3),
  hall('vacuum', 'Space Simulation Chamber', -690, 395, 118, 86, 3),
  hall('windtunnel', 'Wind Tunnel', -690, 545, 136, 84, 3),
  hall('guidance', 'Guidance and Navigation', -520, -78, 104, 74, 1),
  hall('propulsion', 'Propulsion Laboratory', -520, 545, 118, 84, 3),
  hall('physics', 'Space Physics Laboratory', -370, -226, 104, 88, 1),
  // Those who fly it, and those who follow it.
  hall('mission', 'Mission Control', -690, -78, 92, 88, 1),
  hall('tracking', 'Tracking Station', -690, -386, 134, 120, 1, 2),
  hall('launchcontrol', 'Launch Control', -370, -80, 86, 60, 0),
  hall('weather', 'Weather Station', -520, -226, 90, 80, 1, 2),
  // What it is built in.
  hall('satellites', 'Satellite Integration', -520, 80, 104, 76, 3),
  hall('solids', 'Solid Stage Assembly', -520, 236, 96, 74, 3),
  hall('stores', 'Stores and Workshops', -520, 395, 112, 92, 3),
  hall('booster', 'Booster Works', -370, 238, 92, 78, 0),
  hall('parachutes', 'Parachute Hall', -370, 395, 104, 88, 3),
  hall('cryogenics', 'Cryogenic Plant', -370, 545, 108, 90, 3, 4),
  hall('crawler', 'Crawler-Transporter', -385, 66, 58, 58, 3, 0),
  hall('integration', 'Vehicle Integration', -190, 420, 60, 64, 0, 4),
  hall('plant', 'Solid Propellant Plant', -345, 700, 210, 120, 3, 0),
  // Those who keep it going, and those who watch.
  hall('canteen', 'Annapurna Canteen', -735, -226, 62, 48, 1, 5),
  hall('medical', 'Medical Centre', -690, -272, 40, 20, 1, 4),
  hall('fire', 'Fire Station', -640, -226, 58, 44, 1, 5),
  hall('solarfield', 'Solar Field', -690, -560, 150, 130, 1, 0),
  hall('power', 'Power Station', -520, -386, 104, 84, 1, 4),
  hall('gallery', 'Launch View Gallery', -330, -392, 110, 46, 0, 6),
  hall('press', 'Press Site', -205, -72, 84, 40, 2, 4),
  hall('helipad', 'Helipad', -205, -226, 70, 70, 1, 0),
  // By the sea.
  hall('teststand', 'Engine Test Stand', 40, 665, 70, 64, 0, 4),
  hall('sounding', 'Sounding Rocket Range', 230, -225, 90, 70, 0, 0),
  hall('glider', 'Winged Vehicle Hangar', -230, -505, 90, 60, 3, 4),
];

type Way = [u0: number, v0: number, u1: number, v1: number, half: number];
/** v of the ring at u. */
const edge = (u: number) => Math.sqrt(RING * RING - (u + OUT) ** 2);
/** Its ways, straight and square to each other; they join wherever they cross. The first is the way in by the main gate. */
const WAYS: Way[] = [
  [-OUT - RING, 0, -300, 0, 6],
  [-300, 0, -ROUND, 0, 11], // the way the rocket is rolled out
  // Round the rocket and back out.
  [-ROUND, -ROUND, -ROUND, ROUND, 4],
  [-ROUND, ROUND, ROUND, ROUND, 4],
  [ROUND, ROUND, ROUND, -ROUND, 4],
  [ROUND, -ROUND, -ROUND, -ROUND, 4],
  // Across: two of its gates are the ends of one of these.
  [-1150, -150, -1150, 160, 4],
  [-960, -300, -960, 320, 4],
  [-780, -470, -780, 620, 4],
  [-600, -edge(-600), -600, edge(-600), 5],
  [-440, -470, -440, 620, 4],
  [-300, 0, -300, 160, 8], // from the assembly building
  [-300, 160, -300, 470, 4],
  [-300, 0, -300, -300, 4],
  [-110, 0, -110, 160, 8],
  [-110, 0, -110, -150, 6],
  [LANDING.u, -150, LANDING.u, LANDING.v, 6], // to the landing pad, and up to the rocket from there
  [40, 470, 40, 620, 4],
  [64, 370, 64, 470, 5], // round the older pad
  [180, STRIP.v, 180, 470, 5], // by the sea, from pad to pad
  // Along.
  [-1150, 160, -440, 160, 4],
  [-440, 160, -300, 160, 4],
  [-300, 160, -110, 160, 8],
  [-960, 320, -300, 320, 4],
  [-300, 470, 180, 470, 5],
  [64, 370, 180, 370, 5],
  [-780, 470, -440, 470, 4],
  [-440, 470, -300, 470, 4],
  [-780, 620, 40, 620, 4],
  [-1150, -150, -110, -150, 4],
  [-110, -150, LANDING.u, -150, 6],
  [LANDING.u, -150, 180, -150, 5],
  [LANDING.u, LANDING.v, 180, LANDING.v, 5],
  [-960, -300, -440, -300, 4],
  [-440, -300, LANDING.u, LANDING.v, 6],
  [-780, -470, -440, -470, 4],
  [STRIP.from, STRIP.v, STRIP.to, STRIP.v, STRIP.half],
];

/** Its roads as straight pieces [u, v] to [u, v] with their half widths, each ending where others do: its ways, cut where they meet. The first comes in from the ring; so do those that start or end on it. */
export function launchRoads(): { from: [number, number]; to: [number, number]; half: number }[] {
  const between = (a: number, b: number, x: number) => x > Math.min(a, b) - 0.01 && x < Math.max(a, b) + 0.01;
  return WAYS.flatMap((w) => {
    const [u0, v0, u1, v1, half] = w;
    const along = v0 === v1; // u runs
    const [from, to] = along ? [u0, u1] : [v0, v1];
    const cuts = WAYS.flatMap(([a0, b0, a1, b1]): number[] => {
      if (along === (b0 === b1)) return [];
      return along ? (between(u0, u1, a0) && between(b0, b1, v0) ? [a0] : []) : between(v0, v1, b0) && between(a0, a1, u0) ? [b0] : [];
    });
    const at = [...new Set([from, ...cuts, to])].sort((a, b) => (from < to ? a - b : b - a));
    return at.slice(1).map((b, k) => ({ from: (along ? [at[k], v0] : [u0, at[k]]) as [number, number], to: (along ? [b, v0] : [u0, b]) as [number, number], half }));
  });
}

/** How far a hall and what is paved about it reach either way from its middle, m along u and along v. */
export const reachOf = ({ w, d, face, yard }: Hall): [number, number] => (face % 2 ? [w / 2 + yard, d / 2 + yard] : [d / 2 + yard, w / 2 + yard]);

/** What stands there that has no entry of its own above: the assembly building with its annexe, the tanks, the water tower. */
const MORE = [{ u: HALL.u, v: HALL.v + 13, du: 64, dv: 78 }, { u: 150, v: 190, du: 56, dv: 100 }, { u: 150, v: -118, du: 18, dv: 18 }];
/** Where nothing grows for what is built there: `du` by `dv` m about (u, v). */
let room: { u: number; v: number; du: number; dv: number }[] | null = null;
export const launchRoom = () =>
  (room ??= [
    ...MORE,
    ...[{ u: 0, v: 0, r: PAD }, LANDING, PAD1].map(({ u, v, r }) => ({ u, v, du: 2 * r + 8, dv: 2 * r + 8 })),
    ...HALLS.map((h) => {
      const [du, dv] = reachOf(h);
      return { u: h.u, v: h.v, du: 2 * du, dv: 2 * dv };
    }),
  ]);

/** The ground under its pads, bare, and its yards, paved: within `r` m of a line, or of all that is `wide` m either side of that. */
interface Bare {
  from: [number, number];
  to: [number, number];
  r: number;
  wide?: number;
  paved?: true;
  lawns?: { from: [number, number]; to: [number, number]; wide: number }[]; // left out of it
}
/** The lawns in the yards, where grass is let grow: [x0, z0, x1, z1], m along a hall's front and out before its middle. */
const LAWNS: Partial<Record<HallKind, [number, number, number, number][]>> = {
  museum: [[-66, 8, 2, 38], [34, 16, 66, 38]],
  headquarters: [[-62, 7, -25, 26], [25, 7, 62, 26]],
  programme: [[-61, -4, -26, 23], [-10, -4, 28, 23]],
  engineering: [[-68, 17, -8, 31], [8, 17, 68, 31], [-50, -19, -15, -3], [15, -19, 50, -3]],
  dynamics: [[-36, -2, -12, 33], [12, -2, 36, 33], [-65, 12, -48, 33], [48, 12, 65, 33]],
  flats: [[-66, -8, -22, 40], [14, -8, 66, 40]],
  avionics: [[12, -8, 64, 33], [-64, 21, -12, 33]],
  lifesciences: [[22, -14, 66, 38], [-66, 22, 10, 38]],
  materials: [[8, -6, 64, 33], [-64, 23, -8, 33]],
  astronauts: [[-68, 8, -2, 33], [14, 4, 68, 33]],
  robotics: [[-70, 30, 70, 50]],
  vacuum: [[-64, 17, 14, 48], [42, 26, 64, 48]],
  windtunnel: [[-73, 36, -7, 47], [7, 38, 73, 47]],
  guidance: [[-57, -8, -10, 31], [10, -8, 57, 31]],
  propulsion: [[-64, 20, -39, 36], [-25, 21, 64, 36]],
  physics: [[-57, -12, -14, 38], [-1, -12, 57, 38]],
  mission: [[-51, 31, -14, 38], [14, 31, 51, 38], [-51, -48, -34, 28], [34, -48, 51, 28]],
  tracking: [[-66, -8, 4, 14], [-66, 38, 22, 58], [22, -14, 66, 22], [-66, -58, 66, -44]],
  launchcontrol: [[-48, 4, 48, 34]],
  weather: [[-14, -8, 44, 38], [-44, -6, -27, 38]],
  satellites: [[-57, 6, -30, 32], [0, -2, 27, 32], [41, -8, 57, 32]],
  solids: [[-53, 3, -28, 41], [40, -30, 53, 41]],
  stores: [[-61, 40, 38, 51]],
  booster: [[-51, 26, 34, 43]],
  parachutes: [[-57, -6, -2, 48], [14, 10, 57, 48]],
  cryogenics: [[-55, 35, 44, 46]],
  gallery: [[-58, 17, 46, 26]],
};
let bare: Bare[] | null = null;
export const launchBare = (): Bare[] =>
  (bare ??= [
    ...[{ u: 0, v: 0, r: PAD }, LANDING, PAD1].map(({ u, v, r }) => ({ from: [u, v] as [number, number], to: [u, v] as [number, number], r: r + 6 })),
    ...HALLS.filter((h) => h.yard || PAVED.includes(h.kind)).map((h) => {
      const [du, dv] = reachOf(h);
      const lawns = LAWNS[h.kind]?.map(([x0, z0, x1, z1]) => ({ from: before(h, x0, (z0 + z1) / 2), to: before(h, x1, (z0 + z1) / 2), wide: (z1 - z0) / 2 }));
      return { from: [h.u - du, h.v] as [number, number], to: [h.u + du, h.v] as [number, number], r: 0, wide: dv, paved: true as const, lawns };
    }),
  ]);
const PAVED: HallKind[] = ['carpark', 'crawler', 'helipad'];

/** m along u and v to a place `x` m along a hall's front and `z` m out before it. */
export function before({ u, v, face }: Pick<Hall, 'u' | 'v' | 'face'>, x: number, z: number): [number, number] {
  const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][face];
  return [u - s * x + c * z, v + c * x + s * z];
}

/** The offices and laboratories people drive to: a row of parked cars before each, either side of its doors. */
const WORKED: HallKind[] = ['headquarters', 'programme', 'engineering', 'dynamics', 'avionics', 'lifesciences', 'materials', 'astronauts', 'guidance', 'propulsion', 'physics', 'mission', 'satellites', 'canteen', 'museum', 'press'];
/** Names on the halls themselves, as well as on the boards before them: x m along, up, and out from the middle; a capital's height and the room there is (m); `turn` quarters from the front. */
const NAMED: Partial<Record<LaunchKind, [text: string, x: number, y: number, z: number, size: number, room: number, ink?: 'black' | 'white', turn?: number][]>> = {
  headquarters: [['AKASHGANGA', 0, 44.6, -5.86, 3, 44, 'white'], ['HEADQUARTERS', 0, 8, 7.4, 0.9, 26]],
  museum: [['SPACE MUSEUM', 14, 9.7, 13.1, 1.5, 26]],
  mission: [['MISSION CONTROL', 0, 4.6, 33.4, 1.1, 20, 'white']],
  launchcontrol: [['LAUNCH CONTROL', 0, 1.2, 0.2, 1.2, 40], ['LAUNCH CONTROL', 35.3, 9.6, -12, 1.1, 17, 'black', 1]],
  canteen: [['ANNAPURNA CANTEEN', 0, 5.25, 4.12, 0.62, 24, 'white']],
  fire: [['FIRE STATION', 0, 5.85, 0.3, 0.8, 20, 'white']],
  gallery: [['LAUNCH VIEW GALLERY', 0, 11.1, -9.5, 0.9, 34, 'white', 2]],
  satellites: [['SATELLITE INTEGRATION', -16, 20.9, -2.58, 1.5, 48, 'white']],
  solids: [['SOLID STAGE ASSEMBLY', -14, 32.6, -2.8, 1.3, 34]],
  booster: [['BOOSTER WORKS', 0, 16.4, -6.58, 1.6, 40, 'white']],
  integration: [['AKASHGANGA', 0, 50, 17.2, 2.4, 24]],
  glider: [['WINGED VEHICLES', 0, 14.3, 10.06, 0.9, 20, 'white']],
  launchgate: [['AKASHGANGA LAUNCH CENTRE', 0, 7.35, 1.62, 0.9, 26, 'white'], ['AKASHGANGA LAUNCH CENTRE', 0, 7.35, -1.62, 0.9, 26, 'white', 2]],
};

/** One of its pieces: which way its front looks in quarter turns from out to sea, and a number of its own (0–1) for its colours. */
export interface LaunchPiece {
  kind: LaunchKind | 'dish' | 'containers' | 'bench' | 'truck';
  u: number;
  v: number;
  face: number;
  tone: number;
}
/** What is written there: at (u, v), `y` m up. */
export interface LaunchWords {
  text: string;
  u: number;
  v: number;
  y: number;
  face: number;
  size: number;
  room: number;
  ink: 'black' | 'white';
}
let pieces: { things: LaunchPiece[]; words: LaunchWords[] } | null = null;
export function launchPieces() {
  if (pieces) return pieces;
  const things: LaunchPiece[] = [];
  const words: LaunchWords[] = [];
  let rolls = 0;
  const roll = (n: number) => rand(11, ++rolls, n);
  const put = (kind: LaunchPiece['kind'], u: number, v: number, face: number, tone = roll(1)) => things.push({ kind, u, v, face, tone });
  /** Cars nose in along `x0` to `x1` before hall `h`, `z` m out: some places empty. */
  const cars = (h: Hall, x0: number, x1: number, z: number, full = 0.72, back = 0) => {
    for (let x = x0 + 1.4; x < x1 - 1.2; x += 2.8) if (roll(2) < full) put('parkedcar', ...before(h, x + 0.3 * (roll(3) - 0.5), z + 0.5 * (roll(4) - 0.5)), h.face + 2 * (back ^ (roll(5) < 0.15 ? 1 : 0)));
  };
  for (const h of HALLS) {
    put(h.kind, h.u, h.v, h.face, rand(12, things.length));
    for (const [text, x, y, z, size, room, ink = 'black', turn = 0] of NAMED[h.kind] ?? []) {
      const [u, v] = before(h, x, z);
      words.push({ text, u, v, y, face: h.face + turn, size, room, ink });
    }
    const front = h.d / 2 + h.yard;
    if (WORKED.includes(h.kind)) {
      const [half, z] = [h.w / 2 + h.yard - 3, front - 5.2];
      cars(h, -half, -9, z);
      cars(h, 9, half - 12, z);
    }
    if (h.kind === 'carpark') for (const [z, back] of [[-44.5, 0], [-22.5, 1], [-17.3, 0], [4.7, 1], [9.9, 0], [31.9, 1]]) cars(h, -38, 38, z, 0.62, back);
    if (h.kind === 'flats') for (const x of [-58, 22]) cars(h, x, x + 34, front - 5, 0.8);
    // Its name on a board by the way in, read from the road.
    if (!['crawler', 'medical', 'press'].includes(h.kind)) {
      const [x, z] = [h.w / 2 + h.yard - 6.5, front - 0.9];
      const [u, v] = before(h, x, z);
      put('signboard', u, v, h.face);
      for (const back of [0, 1]) {
        const [bu, bv] = before(h, x, z + (back ? -0.27 : 0.27));
        words.push({ text: h.name.toUpperCase(), u: bu, v: bv, y: 0.98, face: h.face + 2 * back, size: 0.5, room: 7, ink: 'white' });
      }
    }
  }
  const at = (kind: HallKind) => HALLS.find((h) => h.kind === kind)!;
  put('dish', ...before(at('tracking'), -40, -26), at('tracking').face);
  for (const [x, z] of [[-40, 18], [-14, 21]]) put('containers', ...before(at('stores'), x, z), at('stores').face + 1);
  for (const [x, z, t] of [[16, 14, 0], [21, 15, 0], [40, 12, 2]]) put('truck', ...before(at('stores'), x, z), at('stores').face + t);
  for (const [x, z, t] of [[-10, 16, 0], [10, 16, 0], [-28, 34, 1], [28, 34, 3]]) put('bench', ...before(at('rocketgarden'), x, z), at('rocketgarden').face + t);
  put('oldpad', PAD1.u, PAD1.v, 2);
  // The gates: the main one over the avenue, and one at each end of the street across.
  for (const [u, v, face] of [[-1292, 0, 2], [-600, edge(-600) - 42, 1], [-600, 42 - edge(-600), 3]] as const) {
    put('launchgate', u, v, face);
    for (const [text, x, y, z, size, room, ink = 'black', turn = 0] of NAMED.launchgate!) {
      const [wu, wv] = before({ u, v, face }, x, z);
      words.push({ text, u: wu, v: wv, y, face: face + turn, size, room, ink });
    }
  }
  /** Is a thing `r` m wide at (u, v) clear of the halls, their yards and every road but the one it stands by? */
  const clear = (u: number, v: number, r: number, by: number) =>
    launchRoom().every((t) => Math.abs(u - t.u) > t.du / 2 + r || Math.abs(v - t.v) > t.dv / 2 + r) &&
    WAYS.every(([u0, v0, u1, v1, half], n) => n === by || u < Math.min(u0, u1) - half - r || u > Math.max(u0, u1) + half + r || v < Math.min(v0, v1) - half - r || v > Math.max(v0, v1) + half + r) &&
    Math.hypot(u + OUT, v) < RING - 14;
  WAYS.forEach(([u0, v0, u1, v1, half], n) => {
    if (half > 11) return; // the strip has lights of its own
    const [along, long] = [v0 === v1, Math.abs(u1 - u0) + Math.abs(v1 - v0)];
    const by = (s: number, off: number): [number, number] => (along ? [Math.min(u0, u1) + s, v0 + off] : [u0 + off, Math.min(v0, v1) + s]);
    for (let s = 14, k = 0; s < long - 6; s += 34, k++) {
      const side = k % 2 ? 1 : -1;
      const [u, v] = by(s, side * (half + 1.7));
      if (Math.hypot(u, v) > PAD + 6 && clear(u, v, 1.2, n)) put('streetlamp', u, v, along ? (side > 0 ? 3 : 1) : side > 0 ? 2 : 0); // its arm over the road
    }
    if (n === 0) for (let s = 20; s < long - 170; s += 10) for (const side of [1, -1]) {
      const [u, v] = by(s, side * (half + 10));
      if (clear(u, v, 6, n) && Math.abs(u + 1292) > 16) put('hedge', u, v, 1);
    }
  });
  return (pieces = { things, words });
}

/** What a car hits of them (see SOLID in things.ts). */
type Box = [x: number, y: number, z: number, hx: number, hy: number, hz: number, turn?: number];
/** A block standing on the ground: its middle, half its width and depth, its height (m) and its turn. */
const block = (x: number, z: number, hx: number, hz: number, h = 9, turn = 0): Box => [x, h / 2, z, hx, h / 2, hz, turn];
export const LAUNCH_SOLID: Partial<Record<LaunchKind, Box[]>> = {
  oldchurch: [block(0, -7.3, 5.4, 10.5), block(0, 20, 2.4, 1.5, 2.4)],
  museum: [block(-30, -14, 17, 17, 13), block(16, -8, 27, 21, 11)],
  headquarters: [block(0, -10, 52, 13), block(0, 18, 22.6, 5, 1)],
  programme: [block(-18, -16, 31, 7.2, 11), block(38, -4, 7.2, 19, 11), block(22, -16, 9, 5, 4)],
  engineering: [block(0, -28, 54, 7.2, 11), block(0, 6, 54, 7.2, 11)],
  dynamics: [block(0, -28, 21, 6.6, 11), block(-31, -19, 14, 6.6, 11, 0.55), block(31, -19, 14, 6.6, 11, -0.55), block(-47, -3, 8, 5.4, 11, 0.95), block(47, -3, 8, 5.4, 11, -0.95), block(0, 6, 2, 2, 5)],
  flats: [block(-44, -22, 12.4, 7.4, 11), block(0, -30, 12.4, 7.4, 11), block(44, -22, 12.4, 7.4, 11), block(-4, 10, 12.4, 7.4, 11)],
  cricket: [block(0, -56, 13.4, 3.4, 5), block(-57.5, 0, 0.1, 4.5, 5), block(57.5, 0, 0.1, 4.5, 5)],
  avionics: [block(0, -22, 50, 8.6, 11), block(-36, 8, 12, 9, 11)],
  lifesciences: [block(0, -30, 39, 8.2, 11), block(-38, 4, 5.2, 14, 5), block(-24, 4, 5.2, 14, 5), block(-10, 4, 5.2, 14, 5), block(32, 4, 10, 10, 7)],
  materials: [block(0, -20, 46, 9, 11), block(-32, -32, 5.4, 1.6), block(34, -32, 1.6, 1.6), ...[-42, -24].flatMap((x) => [4, 18].map((z) => block(x, z, 0.25, 0.25, 7))), block(-33, 10, 4.5, 3.4, 1.5)],
  astronauts: [block(-40, -12, 12, 12), block(6, -16, 23, 13), block(48, -16, 10.2, 8.2, 11), block(-14, 14, 2.1, 2.1, 4), block(-21, -12, 7, 3, 4)],
  robotics: [block(-28, -32, 32, 8.2, 11), block(36, -30, 20, 10), block(-4, -14, 52.4, 0.2, 1), block(-4, 26, 52.4, 0.2, 1), block(-56.4, 6, 0.2, 20, 1), block(48.4, 6, 0.2, 20, 1)],
  vacuum: [block(-18, -26, 26, 12, 13), block(-18, 0, 9.4, 9.4, 11), block(32, -26, 9, 3, 11), block(36, 12, 15.2, 6.2, 11), block(47, -8, 4, 8, 5.6)],
  windtunnel: [block(0, 4, 15, 8), block(0, -28, 56, 5), block(-52, -12, 5, 15), block(52, -12, 5, 15), block(-36, 4, 22, 4), block(36, 4, 22, 4), block(40, 28, 13, 5), ...[-50, -37, -24].map((x) => block(x, 27, 4, 4))],
  guidance: [block(0, -22, 46, 8.2, 11), block(0, -11, 8, 5, 11), block(26, 12, 3.6, 3.6, 5)],
  propulsion: [block(-32, 8, 22, 7.2, 11), block(18, -20, 33, 7.4, 11), block(-50, -34, 1, 1, 11), ...[-6, 18, 42].map((x) => block(x, -37, 2.2, 4)), ...[4, 12, 20].map((x) => block(x, 6, 1.3, 1.3)), block(38, 14, 1.7, 1.7, 4)],
  physics: [block(-8, -28, 35, 8.2, 11), block(38, -20, 6, 6, 11)],
  mission: [block(0, 0, 26, 10.6, 7), block(0, 0, 10.6, 26, 7), block(0, 0, 20, 20, 7), block(26, 31, 3.4, 3.4, 5), block(-11, 33, 0.3, 0.3, 4), block(11, 33, 0.3, 0.3, 4)],
  tracking: [block(10, -30, 2, 2, 5), block(40, -30, 1.7, 1.7, 5), block(-12, 26, 5.4, 5.4, 7), block(14, 14, 3.8, 3.8, 5), block(40, 40, 12.2, 5.2, 7), block(58, 28, 1, 1)],
  launchcontrol: [block(0, -12, 35, 11, 11)],
  weather: [block(-20, -20, 12.2, 5.2), block(14, -18, 2.6, 2.6, 11), block(32, 4, 1.4, 1.4), block(-30, 14, 2.7, 2.7, 5)],
  satellites: [block(-16, -18, 28, 15, 13), block(34, -20, 15.2, 7.2, 11), block(15, -20, 4, 5), block(20, 14, 1.6, 1.6)],
  solids: [block(-14, -18, 20, 15, 13), block(22, -20, 8.2, 8.2, 11)],
  stores: [block(-39, -20, 11, 20), block(-13, -20, 11, 20), block(13, -20, 11, 20), block(39, -20, 11, 20)],
  booster: [block(0, -20, 35, 13, 13), block(0, 14, 14.5, 1.9, 3.6)],
  parachutes: [block(0, -30, 42, 7.2), block(30, -14, 5, 5, 11)],
  cryogenics: [block(-34, -20, 5.6, 5.6), block(-12, -20, 5.6, 5.6), block(22, -24, 16, 2.6, 11), block(44, -24, 3, 3, 11), block(30, 16, 11, 5, 5), block(-6, 20, 1.6, 6, 4), block(4, 20, 1.6, 6, 4), block(-20, 8, 6, 1.2, 3)],
  crawler: [block(-13, -12, 5, 6, 5), block(13, -12, 5, 6, 5), block(-13, 12, 5, 6, 5), block(13, 12, 5, 6, 5)],
  integration: [block(0, 0, 16, 16, 13), block(21, -6, 5.2, 8, 11)],
  plant: [...[-70, 0, 70].flatMap((x) => [-34, 26].map((z) => block(x, z, 8, 6, 5))), ...[-70, 0, 70].flatMap((x) => [-34, 26].flatMap((z) => [block(x, z - 15, 21, 4, 5), block(x - 17, z - 6, 4, 15, 5), block(x + 17, z - 6, 4, 15, 5)]))],
  canteen: [block(0, -8, 18, 8, 5)],
  medical: [block(0, -2, 15.2, 5.2, 7), block(11, 7, 1.2, 2.8, 2.6, 1.4)],
  fire: [block(0, -8, 20, 8, 7), block(24, -8, 2.6, 2.6, 11), block(-5, 9, 1.2, 3.7, 3), block(5, 9, 1.2, 3.7, 3)],
  power: [block(-28, -22, 18, 8), block(0, 14, 34, 3, 3.6), block(38, -24, 9, 5), block(-36, -34, 5.2, 1.2)],
  gallery: [block(0, -4, 45, 5, 5.4)],
  press: [block(-14, -8, 15, 5, 5), ...[10, 21, 32].map((x) => block(x, -8, 1.2, 3.2, 3)), block(12, -20, 4.6, 0.4, 3)],
  helipad: [block(24, -24, 4, 3, 3.6), block(0, 0, 1.1, 4, 2.8)],
  teststand: [block(0, -8, 11, 8, 14), block(-24, -14, 4, 4, 11), block(22, -18, 1.8, 1.8), block(28, -18, 1.8, 1.8)],
  sounding: [block(-28, -16, 7, 5, 3.6), block(-28, -26, 9.8, 5, 3), ...[-4, 12, 28].map((x) => block(x, 6, 0.8, 0.8))],
  glider: [block(0, -9.2, 22, 16.2, 11), block(4, 20, 2.4, 5, 3, 0.35)],
  oldpad: [block(0, 0, 4, 4, 11), block(0, -13, 3, 3, 11), block(0, 25, 8, 8, 11)],
  launchgate: [block(-13.6, 0, 1.5, 1.5, 8), block(13.6, 0, 1.5, 1.5, 8), block(-19, -1, 2.6, 2.4, 3.6), block(-29.4, 0, 14, 0.3, 1.5), block(29.4, 0, 14, 0.3, 1.5)],
  signboard: [block(0, 0, 4, 0.3, 1.7)],
  streetlamp: [block(0, 0, 0.12, 0.12, 6)],
  parkedcar: [block(0, 0, 0.92, 2.15, 1.3)],
  hedge: [block(0, 0, 5, 0.55, 1.1)],
  carpark: [block(-24, 46, 1.3, 5.8, 3, 1.2), block(-9, 47, 1.3, 5.8, 3, 1.2), block(26, 47, 2.5, 1.8, 3)],
  rocketgarden: [block(-28, -32, 5.4, 3), block(28, -32, 3, 3), block(-34, 20, 2.4, 2.4), block(34, 22, 1.8, 1), block(22, 42, 1, 1), block(-20, 44, 1, 1), block(-12, 26, 1.8, 1.8, 3), block(13, 26, 1.2, 1.2, 3), block(0, 0, 6.6, 6.6, 0.6)],
  solarfield: [...Array.from({ length: 24 }, (_, k) => block(k % 2 ? 37.5 : -37.5, -58 + 10 * (k >> 1), 35, 1.2, 2)), block(0, 62, 3, 1.5, 3)],
};

/** The trees planted there: palms up the avenue from the gate, others down the streets, each street its own kind. */
interface Planted {
  u: number;
  v: number;
  kind: 'palm' | 'flame' | 'tree' | 'banyan';
  s: number;
  yaw: number;
}
let trees: Planted[] | null = null;
export function launchTrees(): Planted[] {
  if (trees) return trees;
  trees = [];
  const free = (u: number, v: number) =>
    launchRoom().every((t) => Math.abs(u - t.u) > t.du / 2 + 2.5 || Math.abs(v - t.v) > t.dv / 2 + 2.5) &&
    WAYS.every(([u0, v0, u1, v1, half]) => u < Math.min(u0, u1) - half - 4 || u > Math.max(u0, u1) + half + 4 || v < Math.min(v0, v1) - half - 4 || v > Math.max(v0, v1) + half + 4) &&
    Math.hypot(u + OUT, v) < RING - 12;
  WAYS.forEach(([u0, v0, u1, v1, half], n) => {
    const avenue = n === 0;
    if (!avenue && (half > 5 || Math.max(u0, u1) > -290)) return; // none by the pads, nor where the rocket is rolled out
    const kind = avenue ? 'palm' : (['flame', 'tree', 'flame', 'palm'] as const)[n % 4];
    const [along, long] = [v0 === v1, Math.abs(u1 - u0) + Math.abs(v1 - v0)];
    for (let s = 12; s < long - 8; s += avenue ? 15 : 19) for (const side of [1, -1]) {
      const off = side * (half + 5.5);
      const [u, v] = along ? [Math.min(u0, u1) + s, v0 + off] : [u0 + off, Math.min(v0, v1) + s];
      if (free(u, v)) trees!.push({ u, v, kind, s: (avenue ? 1.05 : 0.85) + 0.22 * rand(7, n, s, side), yaw: 6.28 * rand(8, n, s, side) });
    }
  });
  trees.push({ u: -1072, v: 208, kind: 'banyan', s: 1, yaw: 1 }); // by the old church
  return trees;
}

/** On the way in, the rocket ahead: where a jump to the site starts. */
export function launchStart(l: Launch): { x: number; z: number; yaw: number; h: number } {
  const [x, z] = airportAt(l.pad, -290, 0);
  return { x, z, yaw: l.yaw, h: l.level };
}

/** The site: the first spot out from the middle that is level land by the sea, with nothing in the way (`clear`). */
export function placeLaunch(p: Probe, clear: (x: number, z: number, r: number) => boolean): Launch | null {
  for (let dist = NEAR; dist < FAR; dist += 125) {
    for (let k = 0; k < 72; k++) {
      const a = (k * Math.PI) / 36;
      const [x, z] = [Math.cos(a) * dist, Math.sin(a) * dist];
      const level = fit(p, x, z);
      if (level === null) continue;
      const sea = seaward(p, x, z);
      if (sea === null || !clear(x, z, RING)) continue;
      const pad = { name: 'Akashganga Launch Centre', x: x + Math.sin(sea) * OUT, z: z + Math.cos(sea) * OUT, yaw: sea, level, ring: RING };
      return { ...pad, x, z, pad };
    }
  }
  return null;
}

/** The height of the site at (x, z), or null if it would take too much levelling. */
function fit(p: Probe, x: number, z: number): number | null {
  if (p.continent(x, z) < 0.085 || p.alpine(x, z) > 0.2) return null;
  let [low, high, sum, n] = [Infinity, -Infinity, 0, 0];
  for (const r of [RING + 60, 0, RING / 2]) {
    for (let k = 0; k < (r ? 16 : 1); k++) {
      const [sx, sz] = [x + Math.cos((k * Math.PI) / 8) * r, z + Math.sin((k * Math.PI) / 8) * r];
      if (p.continent(sx, sz) < 0.085) return null;
      const h = p.base(sx, sz);
      [low, high, sum, n] = [Math.min(low, h), Math.max(high, h), sum + h, n + 1];
    }
  }
  return high - low < RING / 18 ? sum / n : null; // about 1 in 36, from one side to the other
}

/** The way out over the most sea (as a yaw), if that starts within 1.5 km, or null: rockets go up over water. */
function seaward(p: Probe, x: number, z: number): number | null {
  let [best, most] = [null as number | null, 0];
  for (let k = 0; k < 48; k++) {
    const yaw = (k * Math.PI) / 24;
    const wet = (r: number) => p.continent(x + Math.sin(yaw) * r, z + Math.cos(yaw) * r) < 0;
    let [near, sea] = [false, 0];
    for (let r = RING + 100; r < 7000; r += 100) {
      if (!wet(r)) continue;
      sea++;
      near ||= r < 1500;
    }
    if (near && sea > most) [best, most] = [yaw, sea];
  }
  return best;
}
