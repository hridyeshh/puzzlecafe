// What people have put along the country's roads and about its villages: roadside eateries, tea stalls, bus shelters,
// shrines, markets, viewpoints; kilometre stones that count down to the next city, power lines, the gate over each road
// into a city; and in a village its water tower, well, haystacks, cattle and washing. Pure: each is a piece of a kind
// (drawn by ../things.ts) with its place, and the words painted on it. Decided per chunk from the roads, the stops
// (pois.ts) and the villages.
import { airportAt } from './airport.ts';
import { LAUNCH_KINDS, LAUNCH_SOLID, launchBare, launchPieces, launchRoom, launchTrees } from './launch.ts';
import { type Area, BANYAN, CHUNK, type Footprint, GULMOHAR, PALM, TREE, type Worn } from './chunk.ts';
import type { Landmark as Mark } from './blocks.ts';
import type { City } from './cities.ts';
import type { Fields } from './fields.ts';
import { type Earthworks, boards } from './earthworks.ts';
import { CANE, type Farmland, PADDY, PLOUGHED, STUBBLE, WHEAT } from './farmland.ts';
import { hash, rand } from './hash.ts';
import { GRID } from './nodes.ts';
import { biomeAt } from './places.ts';
import { type Poi, SETBACK, type Stop, isStop } from './pois.ts';
import { EARTH, HIGHWAY_HALF, type Near, type Road, ROAD_HALF } from './roads.ts';
import { type Landmark, type Landmarks, type Raised, raise, trail } from './landmarks.ts';
import { type Town, dressed as furnished, town } from './towns.ts';
import { FAIR, type Village, type Villages } from './villages.ts';
import type { Wonder } from './wonders.ts';

/** Every kind of piece. In a tile's records a kind is its place in this list. */
export const KINDS = [
  'stone', 'pole', 'wire', 'gate', 'dhaba', 'truck', 'charpai', 'chai', 'bus', 'shrine', 'chorten', 'chhatri', 'flags', 'stall', 'cart', 'post',
  'mast', 'view', 'kiosk', 'plinth', 'screen', 'nameboard', 'tank', 'well', 'pump', 'stack', 'shed', 'cow', 'wash', 'swing', 'lamp', 'tractor', 'scarecrow', 'tubewell',
  // Landmarks (landmarks.ts) and their parts.
  'fort', 'lighthouse', 'turbine', 'rotor', 'observatory', 'dish', 'monastery', 'suntower', 'mirror', 'kiln', 'bricks', 'mill', 'hotel', 'cottage', 'bigwheel',
  'bandstand', 'oldlamp', 'palace', 'temple', 'stepwell', 'radiomast', 'teafactory', 'bungalow',
  // On the salt flats.
  'saltpans', 'saltheap', 'salthut', 'flamingo', 'wader',
  // In the cold desert.
  'mani',
  // On the sea and by it.
  'dhow', 'trawler', 'freighter', 'vallam', 'nets', 'fishrack', 'cheena',
  // In the harbour, the hill town and the white town (towns.ts).
  'basilica', 'houseboat', 'ferry', 'dock', 'portcrane', 'containers', 'spices', 'bench', 'kirk', 'swanboat', 'clockpalace', 'camel',
  // In the landscapes by the cities (wonderland.ts).
  'mitten', 'butte', 'skywalk', 'deadtree', 'jebel', 'archrock', 'tent', 'campfire', 'hoodoo', 'hoodoos',
  'chateau', 'jetty', 'canoe', 'spire', 'torre', 'barn', 'boulders', 'pulpit', 'cablestation', 'pylon', 'cable', 'cabin', 'chalet', 'steamer', 'sailboat', 'berg', 'floe',
  'clochan', 'columns', 'organ', 'wreck', 'stage', 'pagoda', 'junk', 'karst', 'karstridge', 'floathouse', 'keelrock', 'longtail', 'pillar', 'pillars', 'raft', 'dragon', 'footbridge',
  'whitehouse', 'bluedome', 'windmill', 'sails', 'parasol', 'paraglider', 'villa', 'palmtree', 'borie', 'geyser', 'steam',
  // At the launch centre (launch.ts).
  ...LAUNCH_KINDS,
] as const;
export type Kind = (typeof KINDS)[number];

/** One piece: its foot, the way its front (local +z) faces, its size (1 as modelled; a wire's is its length, of 40 m),
 * how far it leans (m up per m along its local z: a wire going uphill) and a number of its own (0–1) for its colours. */
export interface Thing {
  kind: Kind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  s: number;
  lean: number;
  tone: number;
}
/** Words painted on something: their middle, the way they face, the height of a capital, the room they have (m; longer
 * ones are drawn smaller) and their ink. */
export interface Words {
  text: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  size: number;
  room: number;
  ink: 'black' | 'white' | 'yellow';
}

/** How far off a kind is still carried: 0 with the tiles at full detail, 1 out to the middle ones (1.4 km), 2 to the fog. */
export const FAR: Partial<Record<Kind, 1 | 2>> = {
  ...(Object.fromEntries(LAUNCH_KINDS.map((k) => [k, 2])) as Partial<Record<Kind, 2>>),
  signboard: 1, streetlamp: 1, parkedcar: 1, hedge: 1,
  dhaba: 1, truck: 1, gate: 1, screen: 1, tank: 1, mast: 1, chorten: 1, mani: 1,
  fort: 2, lighthouse: 2, turbine: 2, rotor: 2, observatory: 2, dish: 2, monastery: 2, kiln: 2, mill: 2, palace: 2, temple: 2, bigwheel: 2, hotel: 2, radiomast: 2, suntower: 2, mirror: 1, cottage: 1, teafactory: 2, bungalow: 1,
  saltpans: 1, saltheap: 1, salthut: 1,
  dhow: 2, trawler: 2, freighter: 2, cheena: 2, vallam: 1, nets: 1,
  basilica: 2, kirk: 2, clockpalace: 2, portcrane: 2, dock: 2, containers: 1, houseboat: 1, ferry: 1, camel: 1,
  mitten: 2, butte: 2, jebel: 2, spire: 2, torre: 2, pulpit: 2, berg: 2, karst: 2, karstridge: 2, keelrock: 2, pillar: 2, pillars: 2, chateau: 2, pagoda: 2,
  skywalk: 1, archrock: 1, tent: 1, campfire: 1, hoodoo: 1, hoodoos: 1, jetty: 1, barn: 1, boulders: 1, cablestation: 1, pylon: 1, cable: 1, cabin: 1, chalet: 1, steamer: 1, sailboat: 1, floe: 1, clochan: 1, columns: 1, organ: 1, wreck: 1, stage: 1,
  junk: 1, floathouse: 1, longtail: 1, footbridge: 1, whitehouse: 1, bluedome: 1, windmill: 1, sails: 1, parasol: 1, paraglider: 1, villa: 1, palmtree: 1, borie: 1, geyser: 1, steam: 1,
};

/** The eight walls of a ring r m out, each `long` m either way: boxes for SOLID. */
const ringOf = (r: number, long: number, thick: number, start: number): Box[] =>
  Array.from({ length: 8 }, (_, k): Box => {
    const a = ((k + start) / 8) * Math.PI * 2;
    return [Math.sin(a) * r, 5, Math.cos(a) * r, long, 5, thick, a];
  });
type Box = [x: number, y: number, z: number, hx: number, hy: number, hz: number, turn?: number];
/** What a car hits of a kind: boxes in its own frame, for size 1: middle x, y, z, half sizes x, y, z, and how far it is turned. */
export const SOLID: Partial<Record<Kind, Box[]>> = {
  ...LAUNCH_SOLID,
  fort: [...ringOf(37, 15.4, 1.6, 0), ...ringOf(40, 3.4, 3.4, 0.5), [0, 6, 37, 7.5, 6, 4]],
  lighthouse: [[0, 5, 0, 3.2, 5, 3.2], [8.4, 1.4, -1.4, 4.2, 1.7, 2.5]],
  turbine: [[0, 5, 0, 1.7, 5, 1.7]],
  observatory: [[0, 4, -5, 7.6, 4, 7.6], [15.5, 2.5, 3.5, 4, 3, 4], [-14.5, 2, 5.5, 2.9, 2.4, 2.9], [-1.5, 2, 9.5, 10, 2.2, 3.7]],
  dish: [[0, 3, 0, 2.6, 3.4, 2.6]],
  monastery: [[0, 4, -7, 12, 9, 6], [-16.5, 3, -3.4, 5.5, 5, 4.5], [16, 3, -4.6, 5, 6, 4.3], [0, 0, 2.5, 15, 1, 4.5]],
  suntower: [[0, 5, 0, 3.6, 6, 3.6], [0, 2, 8, 8, 2.2, 4.5]],
  mirror: [[0, 1.5, -0.1, 0.25, 1.6, 0.25]],
  kiln: [[0, 1.6, 0, 15, 1.6, 9.5], [0, 1.6, 0, 19.5, 1.6, 5]],
  bricks: [[0, 0.65, 0, 2, 0.8, 0.7]],
  mill: [[0, 4, 0, 22, 4.4, 10], [27.5, 5, -5, 2.2, 5, 2.2], [-31, 4, 4, 2, 4, 2]],
  hotel: [[0, 3.3, 0, 17, 3.7, 6], [0, 3, 7.4, 15, 3.2, 1.4], [17.4, 3, 4.6, 2.4, 4, 2.4]],
  cottage: [[0, 1.5, 0, 4, 2, 3]],
  bigwheel: [[-4.8, 1, 0, 0.5, 1.4, 2.6], [4.8, 1, 0, 0.5, 1.4, 2.6]],
  bandstand: [[0, 0.4, 0, 3.9, 0.5, 3.9]],
  oldlamp: [[0, 1.6, 0, 0.12, 1.7, 0.12]],
  palace: [[0, 0.4, 0, 21.5, 1.4, 21.5], [0, 7, -3, 15, 6, 11]],
  temple: [[0, 0, 0, 15, 1.6, 10.5], [0, 9, -3, 4.5, 8, 4.5]],
  stepwell: [[0, 0.6, -16.4, 16.5, 0.6, 0.25], [16.4, 0.6, 0, 0.25, 0.6, 16.5], [-16.4, 0.6, 0, 0.25, 0.6, 16.5], [-8.7, 0.6, 16.4, 7.8, 0.6, 0.25], [8.7, 0.6, 16.4, 7.8, 0.6, 0.25]],
  radiomast: [[0, 3, 0, 1.6, 4, 1.6], [4.6, 0.6, 0, 1.6, 1.7, 1.3]],
  teafactory: [[0, 4, 0, 20, 5, 6], [27, 2, 1, 7, 2.6, 4.5], [-27, 1.4, 0, 6.6, 1.8, 3]],
  bungalow: [[0, 1.8, 0, 6.5, 2, 4]],
  mani: [[0, 0.4, 0, 6.5, 0.6, 0.95]],
  vallam: [[0, 0.6, 0, 0.75, 0.6, 3.7]],
  nets: [[-4.2, 1.3, 0, 0.08, 1.4, 0.08], [0, 1.3, 0, 0.08, 1.4, 0.08], [4.2, 1.3, 0, 0.08, 1.4, 0.08]],
  fishrack: [[0, 0.4, -1.7, 2.7, 0.45, 0.7], [0, 0.4, 1.7, 2.7, 0.45, 0.7]],
  cheena: [[0, 0.6, -1.8, 2.7, 1, 3.3]],
  basilica: [[0, 5, -9, 11, 5.4, 16], [0, 6, 10.4, 11.4, 6.6, 3.4], [0, 0.2, 16.2, 6, 0.35, 2.4], [0, 4.4, -26.4, 4.4, 4.6, 2.5]],
  dock: [[0, -0.7, 0, 40.2, 0.7, 22], [0, 0.25, 21.6, 40.2, 0.25, 0.35]],
  portcrane: [[7.5, 4.8, 8.8, 1, 5, 0.9], [-7.5, 4.8, 8.8, 1, 5, 0.9], [7.5, 4.8, -8.8, 1, 5, 0.9], [-7.5, 4.8, -8.8, 1, 5, 0.9]],
  containers: [[0, 1.4, -6.4, 7.9, 1.4, 6], [0, 1.4, 6.4, 7.9, 1.4, 6]],
  spices: [[6.3, 0.4, -0.6, 0.7, 0.45, 1.8]],
  bench: [[0, 0.45, -0.1, 0.95, 0.5, 0.3]],
  kirk: [[0, 3, -5, 5.2, 4.4, 11], [0, 5, 8.4, 3.2, 6.4, 3.2], [0, 2, -18.6, 3, 3.4, 3.7]],
  clockpalace: [[0, -0.1, 0, 25, 0.8, 13], [0, 5, -1.4, 22.4, 6, 8.8], [-9, 8, 7.2, 4.5, 8.6, 4.5], [21.4, 5, 6.4, 2.6, 6, 2.6], [-21.4, 5, 6.4, 2.6, 6, 2.6]],
  camel: [[0, 1.1, 0, 0.42, 1.2, 1]],
  tractor: [[0, 0.9, 0.2, 0.85, 0.8, 1.7]],
  scarecrow: [[0, 0.9, 0, 0.06, 0.9, 0.06]],
  tubewell: [[0, 1, -1.2, 1.3, 1.2, 1.1], [0.2, 0.35, 1.3, 1.1, 0.4, 0.8]],
  stone: [[0, 0.55, 0, 0.36, 0.55, 0.13]],
  pole: [[0, 4, 0, 0.14, 4, 0.14]],
  gate: [[-9.4, 4, 0, 1.3, 4, 1.3], [9.4, 4, 0, 1.3, 4, 1.3]],
  dhaba: [[0, 1.8, -7.2, 5.6, 1.8, 2.2], [-5.6, 1.4, -1.1, 0.12, 1.4, 0.12], [5.6, 1.4, -1.1, 0.12, 1.4, 0.12], [-6.6, 1.6, 4.4, 0.1, 1.6, 0.1], [6.6, 1.6, 4.4, 0.1, 1.6, 0.1]],
  truck: [[0, 1.7, 0, 1.25, 1.2, 3.65]],
  charpai: [[0, 0.25, 0, 0.95, 0.25, 0.48]],
  chai: [[0, 0.9, 0, 1.4, 0.9, 0.95]],
  bus: [[0, 1.3, -0.8, 2.6, 1.3, 0.15], [-2.5, 1.3, 0, 0.12, 1.3, 0.9], [2.5, 1.3, 0, 0.12, 1.3, 0.9], [3.7, 1.3, 0.8, 0.08, 1.3, 0.08]],
  shrine: [[0, 0.9, 0, 1.3, 0.9, 1.3]],
  chorten: [[0, 1.2, 0, 1.25, 1.2, 1.25]],
  chhatri: [[0, 1.6, 0, 1.9, 1.6, 1.9]],
  flags: [[0, 2, 0, 0.1, 2, 0.1], [0, 2, 12, 0.1, 2, 0.1]],
  stall: [[0, 0.7, 0, 1.6, 0.7, 0.8]],
  cart: [[0, 0.6, 0, 0.95, 0.6, 0.55]],
  post: [[0, 1.3, 0, 1.1, 1.3, 1.1], [2.2, 0.9, 1.2, 0.2, 0.9, 0.2]],
  mast: [[0, 3, 0, 0.18, 3, 0.18]],
  view: [[0, 0.5, -7, 7.4, 0.5, 0.12], [-7.4, 0.5, -4.6, 0.12, 0.5, 2.4], [7.4, 0.5, -4.6, 0.12, 0.5, 2.4], [5.2, 1.2, -1.2, 1, 1.2, 0.15]],
  kiosk: [[0, 0.8, 0, 0.12, 0.8, 0.12]],
  plinth: [[0, 0.35, 0, 2.9, 0.35, 2.9]],
  screen: [[0, 6, -20, 9.4, 6, 1.2], [-12, 1.3, 8, 1.3, 1.3, 1.1]],
  nameboard: [[-1.1, 0.9, 0, 0.06, 0.9, 0.06], [1.1, 0.9, 0, 0.06, 0.9, 0.06]],
  tank: [[0, 3, 0, 3, 3, 3]],
  well: [[0, 0.6, 0, 1.3, 0.6, 1.3]],
  pump: [[0, 0.5, 0, 0.15, 0.5, 0.15]],
  stack: [[0, 1.2, 0, 1.5, 1.2, 1.5]],
  shed: [[0, 1.1, -1.4, 3.2, 1.1, 0.2], [-3.1, 1.1, 1.4, 0.12, 1.1, 0.12], [3.1, 1.1, 1.4, 0.12, 1.1, 0.12]],
  cow: [[0, 0.75, 0, 0.38, 0.75, 0.95]],
  wash: [[-2.6, 1, 0, 0.06, 1, 0.06], [2.6, 1, 0, 0.06, 1, 0.06]],
  lamp: [[0, 2.6, 0, 0.1, 2.6, 0.1]],
  saltheap: [[0, 0.8, 0, 1.9, 0.8, 1.9]],
  salthut: [[0, 1.1, 0, 2.2, 1.1, 1.6]],
  mitten: [[0, 28, 0, 27, 38, 15], [39, 20, 3, 4.6, 30, 6]],
  butte: [[0, 28, 0, 27, 38, 22]],
  skywalk: [[0, 1.6, -8, 13, 2.4, 4.6], [0, 0.6, 5, 10.2, 0.8, 9]],
  deadtree: [[0, 1, 0, 0.25, 1.2, 0.25]],
  jebel: [[0, 26, 0, 34, 28, 28], [0, 26, 0, 28, 28, 34], [36, 16, 17, 12, 18, 12]],
  archrock: [[-12.5, 2, 1, 5, 4, 3.6], [13.5, 2, 0.5, 5, 4, 3.6]],
  tent: [[0, 0.8, -0.2, 4.6, 0.8, 2.3]],
  campfire: [[0, 0.2, 0, 1, 0.4, 1]],
  hoodoo: [[0, 1.6, 0, 0.9, 2.2, 0.9]],
  hoodoos: [[0, 1.6, 0, 0.9, 2.6, 0.9], [2.9, 1.2, 0.7, 0.7, 1.8, 0.7], [-2.3, 0.8, 1.7, 0.6, 1.4, 0.6], [-1.2, 1.4, -2.5, 0.7, 2, 0.7], [1.9, 0.6, -2.7, 0.6, 1.2, 0.6]],
  chateau: [[0, 6, 0, 53, 10, 6.5], [0, 2, 10.5, 22, 2.4, 3.5]],
  jetty: [[0, -0.3, 0, 1.1, 0.3, 5.85]],
  spire: [[0, 14, 0, 14, 24, 14], [15, 10, 7, 10, 20, 10], [-13, 8, 9, 9, 18, 9]],
  torre: [[0, 20, 0, 15, 40, 12]],
  barn: [[0, 2, 0, 7, 2.4, 5]],
  boulders: [[0, 0.8, 0, 1.7, 1.3, 1.7], [2.9, 0.4, 1.1, 1, 0.9, 1], [-2.5, 0.5, 1.5, 1.2, 1, 1.2], [0.9, 0.5, -2.8, 1.1, 0.9, 1.1]],
  pulpit: [[0, 57, 0, 12.6, 60, 12.6]],
  cablestation: [[0, 2.4, -1, 5.6, 6, 5.1]],
  pylon: [[0, 4, 0, 1.6, 6, 1.6]],
  chalet: [[0, 1.6, 0, 4.5, 2.6, 3.7]],
  clochan: [[0, 1.4, 0, 1.9, 1.5, 1.9]],
  columns: [[0, 0, 0, 5.6, 1.1, 5.6]],
  organ: [[0, 4, -0.8, 8.4, 5, 2]],
  pagoda: [[0, 2, 0, 8.4, 4.4, 8.4]],
  karst: [[0, 18, 0, 15, 24, 15], [0, 18, 0, 15, 24, 15, 0.785]],
  karstridge: [[-19, 14, 0, 13, 20, 13], [6, 10, 4, 14, 16, 14], [27, 14, -3, 10, 20, 10]],
  pillar: [[0, 30, 0, 9, 36, 8]],
  pillars: [[-7, 24, 0, 6.4, 30, 5.6], [8, 20, 4, 5.8, 26, 5], [2, 28, -11, 5.2, 34, 4.6]],
  footbridge: [[0, 0.2, 0, 1.1, 0.3, 4.9]],
  borie: [[0, 1.6, 0, 2.5, 1.7, 2.5]],
  geyser: [[0, 0.4, 0, 2, 0.6, 2]],
  swing: [[-1.6, 1.1, 0, 0.1, 1.1, 0.9], [1.6, 1.1, 0, 0.1, 1.1, 0.9], [4, 0.9, 0, 0.5, 0.9, 1.6]],
};

export interface Made {
  things: Thing[];
  words: Words[];
}
/** And the room a village's pieces take up, which nothing grows on, and the ground its people have trodden bare. */
type Dressed = Made & { room: Footprint[]; worn: Worn[] };
/** How wide (m either way) the way in from the road to a stop is trodden; those left out are reached on foot. */
const WAY_IN: Partial<Record<Stop, number>> = { dhaba: 9, layby: 11, market: 7, overlook: 7, drivein: 7, banyan: 3, chai: 4, bus: 4, post: 4 };

const DHABAS = ['HIGHWAY DHABA', 'TARA DHABA', 'NEEM TREE DHABA', 'APNA DHABA', 'SANGAM DHABA', 'MOONLIGHT DHABA', 'KESAR DHABA', 'MILAN DHABA'];

/** The pieces of the stop `p` (on ground levelled to the road, if it has a pad) and its words; `biome`: the country it is in. */
export function stop(p: Poi, biome: string, groundAt: (x: number, z: number) => number): Made {
  const things: Thing[] = [];
  const words: Words[] = [];
  const roll = (s: number) => rand(p.pick, s, 0, 150);
  const [c, sn] = [Math.cos(p.yaw), Math.sin(p.yaw)];
  const at = (x: number, z: number): [number, number] => [p.x + x * c + z * sn, p.z + z * c - x * sn];
  /** A piece x m along and z m toward the road, turned by `turn` from the stop's own front. */
  const put = (kind: Kind, x = 0, z = 0, turn = 0, tone = roll(90 + things.length)) => {
    const [wx, wz] = at(x, z);
    things.push({ kind, x: wx, y: groundAt(wx, wz), z: wz, yaw: p.yaw + turn, s: 1, lean: 0, tone });
  };
  /** Words on the piece last put down, x m along and z m out from its middle, `up` m over its foot; `back`: on its back. */
  const say = (text: string, x: number, up: number, z: number, size: number, room: number, ink: Words['ink'], back = false) => {
    const t = things[things.length - 1];
    const [c, s] = [Math.cos(t.yaw), Math.sin(t.yaw)];
    words.push({ text, x: t.x + x * c + z * s, y: t.y + up, z: t.z + z * c - x * s, yaw: t.yaw + (back ? Math.PI : 0), size, room, ink });
  };
  /** A lorry parked at the stop, and what is painted on its tail. */
  const lorry = (x: number, z: number, turn: number) => {
    put('truck', x, z, turn);
    say('HORN OK PLEASE', 0, 1.62, -3.56, 0.2, 2, 'yellow', true);
  };
  const chai = (x = 0, z = 0, turn = 0) => {
    put('chai', x, z, turn);
    say('CHAI', 0, 2.34, 1.53, 0.28, 1.9, 'yellow');
  };
  switch (p.kind) {
    case 'dhaba':
      put('dhaba');
      say(DHABAS[Math.floor(roll(1) * DHABAS.length)], 0, 4.12, -4.94, 0.52, 7.6, 'yellow');
      for (let k = 0; k < 3; k++) put('charpai', -4.4 + k * 3.1 + roll(2 + k) * 0.6, 1.6 + roll(5 + k) * 1.6, (roll(8 + k) - 0.5) * 0.5);
      if (roll(11) < 0.75) lorry(11.6, 1 + roll(12) * 2, Math.PI / 2 + (roll(13) - 0.5) * 0.1);
      break;
    case 'layby':
      lorry(-5.5, -3, Math.PI / 2 + (roll(1) - 0.5) * 0.1);
      if (roll(2) < 0.7) lorry(4.5, -8, Math.PI / 2 + (roll(3) - 0.5) * 0.12);
      put('mast', 10.5, -11);
      chai(9.5, -2.5);
      break;
    case 'chai':
      chai();
      if (roll(1) < 0.5) put('charpai', 3.1, 0.6, Math.PI / 2 + roll(2));
      break;
    case 'bus':
      put('bus');
      say('BUS STOP', 0, 2.78, 1.51, 0.24, 4, 'white');
      break;
    case 'shrine':
      put(biome === 'mountains' ? 'chorten' : biome === 'desert' ? 'chhatri' : 'shrine');
      if (biome === 'mountains') put('flags', 3, -1.5, Math.PI / 2 + 0.3);
      break;
    case 'market':
      for (let k = 0; k < 4; k++) put('stall', -6.3 + k * 4.2, -1.5 + roll(k) * 1.2, (roll(4 + k) - 0.5) * 0.16, (roll(9) + k * 0.27) % 1);
      put('cart', 6.4, 3.2, 0.5);
      if (roll(10) < 0.6) put('cart', -4.2, 3.4, -0.3);
      break;
    case 'post':
      put('post');
      say('CHECK POST', 0, 2.88, 1.13, 0.24, 2, 'white');
      break;
    case 'overlook':
      put('view');
      if (biome === 'mountains') put('flags', -7, -5, Math.PI / 2);
      break;
    case 'kiosk':
      put('kiosk');
      say('paperboxd', 0, 0.86, 0.3, 0.085, 0.6, 'white');
      break;
    case 'banyan':
      put('plinth');
      if (roll(1) < 0.5) {
        chai(7.6, 3.5, -0.4);
      }
      for (let k = 0; k < 2; k++) put('charpai', -5.2 - k * 1.4, 2.4 + k * 2.6, roll(2 + k) * 3);
      break;
    case 'drivein':
      put('screen');
      say('DRIVE-IN', -12, 3.11, 9.17, 0.42, 2.6, 'yellow');
      break;
  }
  return { things, words };
}

const FARTHEST = 32_000; // m: no stone names a city farther off by road
const EVERY = 5; // road points (40 m) from one pole of a power line to the next
const GATE = 170; // m out from a city's ring to the gates on the roads in
const TRACK = 700; // m: how far out from a landmark its track to the road is looked for
const BEFORE = 680; // m out from a landscape that its track, its boards and the place to look at it from may be
const SEA = 1024; // m: the cells ships are put in, one at most in each
export const COURSE = 0.34; // a ship goes round a long ellipse: how wide it is for its length
const LANDING = 900; // m of shore to a place where boats are drawn up, one at most in each such cell
const OUTSIDE = 260; // m beyond its ring a city's own pieces may stand (towns.ts)
const OUT = 230; // m beyond its houses a village's own pieces may stand: its name boards, along the road

export type Things = ReturnType<typeof makeThings>;

/** The world's pieces; `area(cx, cz)`: the roads and stops around a chunk; `roadBy`: the point of the road nearest a place;
 * `offRail(x, z, r)`: is the railway more than r m away?; `inCorn(x, z)`: is it in or right by a cornfield?; `marksOf(c)`: a city's own landmarks (blocks.ts). */
export function makeThings(f: Fields, area: (cx: number, cz: number) => Area, villages: Villages, landmarks: Landmarks, works: Earthworks, farmland: Farmland, heightAt: (x: number, z: number) => number, roadBy: (x: number, z: number, y: number) => { x: number; z: number; h: number } | null, offRail: (x: number, z: number, r: number) => boolean, inCorn: (x: number, z: number) => boolean, marksOf: (c: City) => Mark[]) {
  const seed = f.seed;
  const near: Near = { d: 0, h: 0 };
  const areaAt = (x: number, z: number) => area(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
  /** Is `r` an ordinary road through the country? */
  const country = (r: Road) => !(r.coast || r.pass || r.city || r.track || r.deck || r.tube);
  /** The unit way along `r` at point k. */
  const along = (r: Road, k: number): [number, number] => {
    const l = Math.hypot(r.x[k + 1] - r.x[k - 1], r.z[k + 1] - r.z[k - 1]) || 1;
    return [(r.x[k + 1] - r.x[k - 1]) / l, (r.z[k + 1] - r.z[k - 1]) / l];
  };

  // ---------- kilometre stones: how far it is by road to the city ahead

  /** m by road from a city's middle to every grid node settled so far, and the nodes next in line: it goes on outward
   * only as far as it is asked. */
  const reaches = new Map<City, { settled: Map<string, number>; open: Map<string, [number, number, number]> }>();
  /** m by road from grid node (i, j) to the middle of city `c`; Infinity past FARTHEST. */
  function byRoad(c: City, i: number, j: number): number {
    const { nodeAt, land, exists } = f.nodes;
    let r = reaches.get(c);
    if (!r) {
      // From every node in the city at once: its streets join the roads in on all sides.
      const open = new Map<string, [number, number, number]>();
      for (let a = Math.floor((c.x - c.ring) / GRID); a <= Math.floor((c.x + c.ring) / GRID); a++) {
        for (let b = Math.floor((c.z - c.ring) / GRID); b <= Math.floor((c.z + c.ring) / GRID); b++) {
          const [x, z] = nodeAt(a, b);
          if (Math.hypot(x - c.x, z - c.z) < c.ring) open.set(`${a},${b}`, [a, b, Math.hypot(x - c.x, z - c.z)]);
        }
      }
      reaches.set(c, (r = { settled: new Map(), open }));
    }
    const goal = `${i},${j}`;
    while (!r.settled.has(goal) && r.open.size > 0) {
      let [at, low] = ['', Infinity];
      for (const [k, v] of r.open) if (v[2] < low) [low, at] = [v[2], k];
      if (low > FARTHEST) return Infinity;
      const [a, b] = r.open.get(at)!;
      r.open.delete(at);
      r.settled.set(at, low);
      const [x, z] = nodeAt(a, b);
      for (const [na, nb, ea, eb, dir] of [[a + 1, b, a, b, 0], [a, b + 1, a, b, 1], [a - 1, b, a - 1, b, 0], [a, b - 1, a, b - 1, 1]]) {
        const k = `${na},${nb}`;
        if (r.settled.has(k) || !land(na, nb) || !exists(ea, eb, dir)) continue;
        const [nx, nz] = nodeAt(na, nb);
        const m = low + Math.hypot(nx - x, nz - z) * 1.04; // a road bends a little on its way
        if (m < (r.open.get(k)?.[2] ?? Infinity)) r.open.set(k, [na, nb, m]);
      }
    }
    return r.settled.get(goal) ?? Infinity;
  }
  /** m by road to city `c` from the end of a road at (x, z): from the grid's node there, or the city's own ring. */
  function fromEnd(c: City, x: number, z: number): number {
    const out = Math.hypot(x - c.x, z - c.z);
    if (Math.abs(out - c.ring) < 40) return out;
    const [i, j] = [Math.floor(x / GRID), Math.floor(z / GRID)];
    const [nx, nz] = f.nodes.nodeAt(i, j);
    return f.nodes.land(i, j) && Math.hypot(nx - x, nz - z) < 3 ? byRoad(c, i, j) : Infinity;
  }
  /** The city a stone names to drivers going up road `r` (`dir` 1) or down it (−1) past a point `s` of its `total` m, and the km left. */
  function ahead(r: Road, s: number, total: number, dir: 1 | -1): { name: string; km: number } | null {
    const last = r.x.length - 1;
    const away = (c: City) => Math.hypot(c.x - r.x[0], c.z - r.z[0]);
    let best: { name: string; km: number } | null = null;
    for (const c of [...f.cities].sort((a, b) => away(a) - away(b)).slice(0, 4)) {
      if (away(c) > FARTHEST) continue;
      const [back, on] = [s + fromEnd(c, r.x[0], r.z[0]), total - s + fromEnd(c, r.x[last], r.z[last])];
      const m = dir > 0 ? on : back;
      if (m === Infinity || m > (dir > 0 ? back : on)) continue; // it is the other way
      if (!best || m / 1000 < best.km) best = { name: c.name.toUpperCase(), km: m / 1000 };
    }
    return best;
  }
  type Owns = (x: number, z: number) => boolean;
  /** Is a point in chunk (cx, cz)? */
  const ownsOf = (cx: number, cz: number): Owns => (x, z) => Math.floor(x / CHUNK) === cx && Math.floor(z / CHUNK) === cz;
  /** A stone by each highway link, saying one thing to those going each way. */
  function stones(roads: Road[], owns: Owns, { things, words }: Made) {
    for (const r of roads) {
      if (!country(r) || r.half !== HIGHWAY_HALF || r.x.length < 40) continue;
      const k = Math.round(r.x.length * 0.38); // between the stops, which stand at the quarters
      if (works.at(r, k)) continue;
      const side = rand(seed, r.id, 0, 151) < 0.5 ? 1 : -1;
      const [x, z] = [r.x[k] + r.nx[k] * side * (r.half + 1.7), r.z[k] + r.nz[k] * side * (r.half + 1.7)];
      if (!owns(x, z) || f.cityAt(x, z, 60) || f.trackAt(x, z, 60) || f.water(x, z) < 12) continue;
      let [s, total] = [0, 0];
      for (let n = 1; n < r.x.length; n++) {
        total += Math.hypot(r.x[n] - r.x[n - 1], r.z[n] - r.z[n - 1]);
        if (n === k) s = total;
      }
      const faces = ([1, -1] as const).map((dir) => ({ dir, to: ahead(r, s, total, dir) })).filter((o) => o.to);
      if (faces.length === 0) continue;
      const [tx, tz] = along(r, k);
      const yaw = Math.atan2(-tx, -tz); // its front to drivers going up the road
      const y = heightAt(x, z);
      things.push({ kind: 'stone', x, y, z, yaw, s: 1, lean: 0, tone: rand(seed, r.id, 1, 151) });
      for (const { dir, to } of faces) {
        const turn = dir > 0 ? yaw : yaw + Math.PI;
        const on = { x: x + Math.sin(turn) * 0.145, z: z + Math.cos(turn) * 0.145, yaw: turn, ink: 'black' as const };
        words.push({ ...on, text: to!.name, y: y + 0.63, size: 0.085, room: 0.6 }, { ...on, text: String(Math.max(1, Math.round(to!.km))), y: y + 0.36, size: 0.2, room: 0.5 });
      }
    }
  }

  /** Has road `r` a power line beside it? */
  const wired = (r: Road) => country(r) && r.x.length >= 30 && rand(seed, r.id, 2, 151) <= 0.3;
  /** Power lines along some country roads: a pole every EVERY road points, its wires to the next. */
  function lines({ roads, pois, junctions, index }: Area, owns: Owns, { things }: Made) {
    for (const r of roads) {
      if (!wired(r)) continue;
      const side = rand(seed, r.id, 3, 151) < 0.5 ? 1 : -1;
      /** The foot of pole `n`; null where one cannot stand. */
      const foot = (n: number): [number, number] | null => {
        const k = n * EVERY + 2;
        if (k < 3 || k > r.x.length - 4 || works.at(r, k)) return null;
        const [x, z] = [r.x[k] + r.nx[k] * side * (r.half + 4.2), r.z[k] + r.nz[k] * side * (r.half + 4.2)];
        if (f.water(x, z) < 6 || f.cityAt(x, z, 520) || f.trackAt(x, z, 40) || f.arid(x, z) > 0.5 || f.alpine(x, z) > 0.4 || f.jungle(x, z) > 0.4) return null;
        if (junctions.some((j) => Math.hypot(j.x - x, j.z - z) < j.half + 9) || pois.some((p) => Math.hypot(p.x - x, p.z - z) < Math.max(p.pad, 3) + 3)) return null;
        return index.near(x, z, near).d < 6 ? null : [x, z];
      };
      for (let n = 0; n * EVERY + 2 < r.x.length; n++) {
        const at = foot(n);
        if (!at || !owns(...at)) continue;
        const [next, back] = [foot(n + 1), foot(n - 1)];
        if (!next && !back) continue;
        const to = next ?? [2 * at[0] - back![0], 2 * at[1] - back![1]]; // the last of a run faces as the one before it
        const span = Math.hypot(to[0] - at[0], to[1] - at[1]);
        const y = heightAt(...at);
        const pole = { kind: 'pole', x: at[0], y, z: at[1], yaw: Math.atan2(to[0] - at[0], to[1] - at[1]), s: 1, lean: 0, tone: rand(seed, r.id, n, 152) } as const;
        things.push(pole);
        if (next) things.push({ ...pole, kind: 'wire', s: span / 40, lean: (heightAt(...next) - y) / span });
      }
    }
  }

  /** The gate over each road into a city: its name to those coming in. */
  function gates(roads: Road[], owns: Owns, { things, words }: Made) {
    for (const r of roads) {
      if (!country(r)) continue;
      const m = r.x.length >> 1;
      const c = f.cityAt(r.x[m], r.z[m], 1600);
      if (!c) continue;
      const out = (k: number) => Math.hypot(r.x[k] - c.x, r.z[k] - c.z) - c.ring;
      for (let k = 1; k + 1 < r.x.length; k++) {
        const inward = out(k) >= GATE ? 1 : -1;
        if (out(k) >= GATE === out(k + 1) >= GATE || !owns(r.x[k], r.z[k]) || f.water(r.x[k], r.z[k]) < 25) continue;
        const [tx, tz] = along(r, k);
        const yaw = Math.atan2(-tx * inward, -tz * inward);
        things.push({ kind: 'gate', x: r.x[k], y: r.h[k], z: r.z[k], yaw, s: 1, lean: 0, tone: rand(seed, r.id, 4, 151) });
        for (const [text, turn, size] of [[c.name.toUpperCase(), yaw, 0.95], ['HAPPY JOURNEY', yaw + Math.PI, 0.7]] as const) {
          words.push({ text, x: r.x[k] + Math.sin(turn) * 0.92, y: r.h[k] + 7.5, z: r.z[k] + Math.cos(turn) * 0.92, yaw: turn, size, room: 14, ink: 'white' });
        }
        break;
      }
    }
  }

  /** Trees planted along both sides of some country roads, their crowns meeting overhead: x, z, kind, size, yaw of each. */
  function avenues({ roads, pois, junctions, index }: Area, owns: Owns): [number, number, number, number, number][] {
    const out: [number, number, number, number, number][] = [];
    for (const r of roads) {
      const r0 = (s: number) => rand(seed, r.id, s, 159);
      if (!(country(r) || (r.coast && r0(0) < 0.5)) || wired(r) || r.x.length < 40 || r0(1) > 0.24) continue;
      const m = r.x.length >> 1;
      const [arid, alpine] = [f.arid(r.x[m], r.z[m]), f.alpine(r.x[m], r.z[m])];
      if (arid > 0.5 || alpine > 0.35 || f.jungle(r.x[m], r.z[m]) > 0.3) continue;
      const kind = r.coast ? (r0(2) < 0.6 ? PALM : GULMOHAR) : r0(2) < 0.55 ? BANYAN : GULMOHAR;
      const [from, to] = [r.x.length * (0.1 + 0.25 * r0(3)), r.x.length * (0.65 + 0.25 * r0(4))]; // the stretch it lines
      for (let k = Math.ceil(from); k < Math.min(to, r.x.length - 2); k += 2) {
        for (const side of [1, -1]) {
          const u = (s: number) => rand(seed, r.id, k * 2 + (side > 0 ? 1 : 0), 160 + s);
          if (u(0) < 0.1 || works.at(r, k)) continue; // one has gone, or the road is in a cutting or on a viaduct
          const off = side * (r.half + 4.4 + u(1) * 0.8);
          const [x, z] = [r.x[k] + r.nx[k] * off, r.z[k] + r.nz[k] * off];
          if (!owns(x, z) || f.water(x, z) < 12 || f.cityAt(x, z, 260) || f.trackAt(x, z, 40) || inCorn(x, z)) continue;
          if (junctions.some((j) => Math.hypot(j.x - x, j.z - z) < j.half + 16) || pois.some((p) => Math.hypot(p.x - x, p.z - z) < Math.max(p.pad, 8) + 9)) continue;
          if (index.near(x, z, near).d < r.half + 3 || Math.abs(heightAt(x, z) - r.h[k]) > 1.6) continue; // on another road, or up a cutting's side
          out.push([x, z, kind, (kind === BANYAN ? 0.8 : 0.95) + u(2) * 0.2, u(3) * Math.PI * 2]);
        }
      }
    }
    return out;
  }

  // ---------- a village's own

  const dressed = new WeakMap<Village, Dressed>();
  function dress(v: Village): Dressed {
    const done = dressed.get(v);
    if (done) return done;
    const made: Dressed = { things: [], words: [], room: [], worn: [] };
    dressed.set(v, made);
    const { things, worn } = made;
    const salt = hash(seed, Math.round(v.x), Math.round(v.z), 153);
    const taken: [number, number, number][] = v.houses.map((h) => [h.x, h.z, Math.hypot(h.w, h.d) / 2]);
    if (v.fair) taken.push([v.fair.x, v.fair.z, FAIR]);
    /** Can something `foot` m round stand at (x, z), on ground no steeper than `slope`? */
    const free = (x: number, z: number, foot: number, slope: number) => {
      if (taken.some(([tx, tz, r]) => Math.hypot(tx - x, tz - z) < r + foot + 0.6)) return false;
      if (f.water(x, z) < 8 + foot || f.continent(x, z) < 0.045) return false;
      const a = areaAt(x, z);
      if (a.index.near(x, z, near).d < 9 + foot || a.pois.some((p) => Math.hypot(p.x - x, p.z - z) < Math.max(p.pad, 4) + foot + 2)) return false;
      return Math.hypot(heightAt(x + 2, z) - heightAt(x - 2, z), heightAt(x, z + 2) - heightAt(x, z - 2)) / 4 < slope;
    };
    const put = (kind: Kind, x: number, z: number, yaw: number, tone: number, foot: number) => {
      taken.push([x, z, foot]);
      made.room.push({ x, z, w: 2 * foot, d: 2 * foot });
      things.push({ kind, x, y: heightAt(x, z), z, yaw, s: 1, lean: 0, tone });
      return { x, z };
    };
    // The lane from its middle to the road, where the road comes by: kept clear.
    const by = areaAt(v.x, v.z).index.closest(v.x, v.z);
    const lane = by ? Math.hypot(by.x - v.x, by.z - v.z) : Infinity;
    if (by && lane < v.r + 130) {
      for (let d = 0; d < lane; d += 4) {
        const [x, z] = [v.x + ((by.x - v.x) * d) / lane, v.z + ((by.z - v.z) * d) / lane];
        taken.push([x, z, 2.2]);
        made.room.push({ x, z, w: 5, d: 5 });
      }
    }
    let n = 0;
    /** Stands one of `kind` somewhere between `from` and `to` m from (x, z); where it went, or null. */
    const stand = (kind: Kind, x: number, z: number, from: number, to: number, foot: number, slope = 0.16) => {
      n++;
      for (let k = 0; k < 14; k++) {
        const r = (s: number) => rand(salt, n * 32 + k, s, 154);
        const [a, d] = [r(1) * Math.PI * 2, from + (to - from) * Math.sqrt(r(2))];
        const [px, pz] = [x + Math.cos(a) * d, z + Math.sin(a) * d];
        if (free(px, pz, foot, slope)) return put(kind, px, pz, r(3) * Math.PI * 2, r(4), foot);
      }
      return null;
    };
    const roll = (s: number) => rand(salt, s, 0, 155);
    const edge = v.r - 8;
    // Lamps along the lane, by its way in and halfway, their arms over it; one in the middle.
    const [lx, lz] = by ? [(by.x - v.x) / lane, (by.z - v.z) / lane] : [0, 1];
    for (const d of by && lane < v.r + 130 ? [6, lane * 0.45, lane - 17] : [6]) {
      const [x, z] = [v.x + lx * d - lz * 3.4, v.z + lz * d + lx * 3.4];
      if (free(x, z, 0.4, 0.4)) put('lamp', x, z, Math.atan2(lz, -lx), rand(salt, Math.round(d), 0, 158), 0.5);
    }
    stand('tank', v.x, v.z, edge * 0.6, edge + 30, 4.2);
    stand('well', v.x, v.z, 0, edge * 0.8, 2);
    for (let k = 0; k < 2; k++) stand('pump', v.x, v.z, edge * 0.2, edge, 1);
    for (let k = 0; k < 2 + roll(1) * 4; k++) stand('stack', v.x, v.z, edge * 0.8, edge + 34, 2, 0.25);
    if (roll(2) < 0.7) stand('swing', v.x, v.z, edge * 0.5, edge + 24, 4.6, 0.09);
    for (let k = 0; k < roll(3) * 3; k++) stand('cart', v.x, v.z, edge * 0.3, edge + 4, 1.3);
    // Washing hung out beside some of the houses, along their side walls.
    v.houses.forEach((h, k) => {
      const r = (s: number) => rand(salt, k, s, 156);
      if (r(0) > 0.28) return;
      const lx = (h.w / 2 + 2.2) * (r(1) < 0.5 ? 1 : -1);
      const [x, z] = [h.x + lx * Math.cos(h.yaw), h.z - lx * Math.sin(h.yaw)];
      const own = taken[k];
      taken[k] = [0, 0, -1e9]; // its own house is not in its way
      const fits = free(x, z, 2, 0.22);
      taken[k] = own;
      if (fits) put('wash', x, z, h.yaw + Math.PI / 2, r(2), 2);
    });
    // Its cattle: a shed on the edge, and the herd grazing about it.
    const shed = stand('shed', v.x, v.z, edge, edge + 40, 4, 0.14);
    for (let k = 0; k < 4 + roll(4) * 6; k++) stand('cow', shed?.x ?? v.x, shed?.z ?? v.z, shed ? 5 : edge, shed ? 38 : edge + 40, 1.4, 0.3);
    // Trodden bare: about every house and what has just been put up, a path from each to the middle, a lane to the road.
    const at = (x: number, z: number, r: number, x1 = x, z1 = z) => worn.push({ x0: x, z0: z, x1, z1, r });
    for (const h of v.houses) {
      at(h.x, h.z, Math.hypot(h.w, h.d) / 2 + 1.5);
      at(h.x, h.z, 1.9, v.x, v.z);
    }
    for (const t of things) if (t.kind === 'well' || t.kind === 'pump' || t.kind === 'shed' || t.kind === 'swing') at(t.x, t.z, { well: 3.5, pump: 2.5, shed: 6.5, swing: 5 }[t.kind]);
    at(v.x, v.z, 7);
    if (by && lane < v.r + 130) at(v.x, v.z, 2.6, by.x, by.z);
    // Its name where the road comes by: a board on either side of it, each to the drivers arriving.
    if (by && lane < v.r + 130) name(made, by, v.r * 0.6 + 45, villageName(seed, v), roll(5), country);
    return made;
  }
  /** Names a place where the road comes by it: a board on either side of there, `far` m along, each to the drivers arriving. */
  function name(to: Dressed, by: { x: number; z: number }, far: number, text: string, tone: number, on: (r: Road) => boolean) {
    const beside = (r: Road) => r.x.findIndex((x, k) => Math.hypot(x - by.x, r.z[k] - by.z) < 6);
    const r = areaAt(by.x, by.z).roads.find((o) => (o.coast || on(o)) && beside(o) >= 0);
    for (const step of r ? [1, -1] : []) {
      const k = beside(r!) + step * Math.round(far / 8);
      if (k < 2 || k > r!.x.length - 3) continue;
      const [ax, az] = along(r!, k);
      const [tx, tz] = [-step * ax, -step * az]; // the way they are going
      const [x, z] = [r!.x[k] - tz * (r!.half + 2.6), r!.z[k] + tx * (r!.half + 2.6)]; // on their right
      const a = areaAt(x, z);
      if (a.junctions.some((j) => Math.hypot(j.x - x, j.z - z) < j.half + 14) || a.pois.some((p) => Math.hypot(p.x - x, p.z - z) < p.pad + 5) || f.water(x, z) < 6 || a.index.near(x, z, near).d < 4.6) continue;
      const [yaw, y] = [Math.atan2(-tx, -tz), heightAt(x, z)];
      to.things.push({ kind: 'nameboard', x, y, z, yaw, s: 1, lean: 0, tone });
      to.room.push({ x, z, w: 2.8, d: 2.8 });
      to.words.push({ text, x: x + Math.sin(yaw) * 0.05, y: y + 1.55, z: z + Math.cos(yaw) * 0.05, yaw, size: 0.3, room: 2.3, ink: 'black' });
    }
  }

  /** The room solid pieces take up. */
  const roomOf = (things: Thing[]): Footprint[] =>
    things.flatMap((t) => {
      const [c, sn] = [Math.cos(t.yaw) * t.s, Math.sin(t.yaw) * t.s];
      return (SOLID[t.kind] ?? []).map(([x, , z, a, , b]) => ({ x: t.x + x * c + z * sn, z: t.z + z * c - x * sn, w: 2 * a * t.s, d: 2 * b * t.s }));
    });

  // ---------- the later cities'

  const quarters = new Map<City, Raised>();
  /** What stands in and about city `c` besides its buildings, and the ways there. */
  function quarter(c: City): Raised {
    let q = quarters.get(c);
    if (q) return q;
    const { things, ways }: Town = town({ c, marks: marksOf(c), groundAt: heightAt, clear: (x, z) => areaAt(x, z).index.near(x, z, near).d - ROAD_HALF });
    q = { things, words: [], room: roomOf(things), worn: [] };
    quarters.set(c, q);
    for (const [x, z] of ways) {
      const by = roadBy(x, z, heightAt(x, z));
      if (by) q.worn.push(...trail(by, x, z, 2.6, 1));
    }
    return q;
  }
  /** Those of the city, if any, that a box may touch. */
  const quartersIn = (x0: number, z0: number, x1: number, z1: number): Raised[] => {
    const c = f.cityAt((x0 + x1) / 2, (z0 + z1) / 2, OUTSIDE + Math.hypot(x1 - x0, z1 - z0) / 2);
    return c && furnished(c) ? [quarter(c)] : [];
  };

  // ---------- the landscapes'

  const scenes = new Map<string, Raised>();
  /** What stands in landscape `w`; the way in to it from the road before it, and there its name and a place to stop and look. */
  function scene(w: Wonder): Raised {
    let s = scenes.get(w.id);
    if (s) return s;
    const { out, pieces, way } = f.wonderland;
    s = { things: pieces(w, heightAt), words: [], room: [], worn: [] };
    scenes.set(w.id, s);
    s.room.push(...roomOf(s.things));
    const by = roadBy(...f.wonders.front(w), w.h);
    if (!by) return s;
    const [to, tone] = [way(w), rand(w.pick, 1, 0, 234)];
    if (to) s.worn.push(...trail(by, ...out(w, ...to), 2.6, tone < 0.5 ? 1 : -1));
    name(s, by, 64, w.name, tone, (r) => country(r) || !!r.pass);
    // A lay-by a little way along, on the landscape's side: level, dry and clear of all else.
    const far = Math.hypot(w.x - by.x, w.z - by.z);
    const [ax, az] = [(w.x - by.x) / far, (w.z - by.z) / far];
    for (const side of [26, -26, 40, -40]) {
      const q = roadBy(by.x - az * side, by.z + ax * side, by.h);
      const [x, z] = q ? [q.x + ax * 16, q.z + az * 16] : [0, 0];
      const a = areaAt(x, z);
      if (!q || a.index.near(x, z, near).d < 13 || f.water(x, z) < 16 || !offRail(x, z, 18) || a.pois.some((p) => Math.hypot(p.x - x, p.z - z) < p.pad + 14) || a.junctions.some((j) => Math.hypot(j.x - x, j.z - z) < j.half + 20)) continue;
      const rim = [[7, 0], [-7, 0], [0, 7], [0, -7]].map(([u, v]) => heightAt(x + u, z + v));
      const y = heightAt(x, z);
      if (y < 1 || Math.max(...rim) - Math.min(...rim) > 1.6) continue;
      s.things.push({ kind: 'view', x, y, z, yaw: Math.atan2(-ax, -az), s: 1, lean: 0, tone });
      s.room.push({ x, z, w: 15, d: 15 });
      s.worn.push({ x0: x, z0: z, x1: x - ax * 11, z1: z - az * 11, r: 7 });
      break;
    }
    return s;
  }

  // ---------- the fields'

  /** m round each piece that its crop is kept off. */
  const PLOT_ROOM: Partial<Record<Kind, number>> = { tubewell: 3, cart: 1.4 };
  /** What stands in the fields whose middles are in a box: haystacks and cattle on the stubble, a tractor at the plough, a
   * scarecrow in the wheat, a well's pump by the rice. */
  function fieldwork(x0: number, z0: number, x1: number, z1: number): Thing[] {
    const out: Thing[] = [];
    for (const { x, z, crop, yaw, u } of farmland.plots(x0, z0, x1, z1)) {
      const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
      /** One of `kind` u m across the rows and v m along them from the plot's middle, if it is worked land there. */
      const put = (kind: Kind, a: number, b: number, turn: number, tone: number) => {
        const [px, pz] = [x + a * c + b * s, z + b * c - a * s];
        const at = areaAt(px, pz);
        if (at.index.near(px, pz, near).d < 16 || f.water(px, pz) < 18 || at.pois.some((p) => Math.hypot(p.x - px, p.z - pz) < p.pad + 18) || landmarks.levels(px, pz, px, pz).length) return;
        const y = heightAt(px, pz);
        if (Math.hypot(heightAt(px + 2, pz) - y, heightAt(px, pz + 2) - y) < 0.36) out.push({ kind, x: px, y, z: pz, yaw: yaw + turn, s: 1, lean: 0, tone });
      };
      if (crop === STUBBLE) {
        for (let k = 0; k < 2 + u(0) * 4; k++) put('stack', (u(10 + k) - 0.5) * 34, (u(20 + k) - 0.5) * 34, u(30 + k) * 6, u(40 + k));
        for (let k = 0; k < 5 && u(1) < 0.55; k++) put('cow', (u(50 + k) - 0.5) * 40, (u(60 + k) - 0.5) * 40, u(70 + k) * 6.28, u(80 + k));
      } else if (crop === PLOUGHED && u(2) < 0.4) put('tractor', (u(3) - 0.5) * 24, (u(4) - 0.5) * 30, u(5) < 0.5 ? 0 : Math.PI, u(6));
      else if (crop === WHEAT && u(2) < 0.35) put('scarecrow', (u(3) - 0.5) * 20, (u(4) - 0.5) * 20, u(5) * 6.28, u(6));
      else if (crop === PADDY && u(2) < 0.22) put('tubewell', 18, 18, u(5) * 6.28, u(6));
      else if (crop === CANE && u(2) < 0.3) put('cart', (u(3) - 0.5) * 30, 22, u(5) * 6.28, u(6));
    }
    return out;
  }

  /** May a piece stand at (x, z), `d` m or more from any road? Not on what is there already. */
  function free(x: number, z: number, d: number): boolean {
    const at = areaAt(x, z);
    return at.index.near(x, z, near).d >= d && offRail(x, z, 14) && !at.pois.some((p) => Math.hypot(p.x - x, p.z - z) < p.pad + 8) && landmarks.levels(x, z, x, z).length === 0 && !f.wonders.at(x, z);
  }

  // ---------- on the sea and by it

  /** The ship of cell (i, j) of the sea: under way round a long ellipse, `lean` hundred metres from its middle to its ends (0: at anchor). */
  const ships = new Map<string, Thing | null>();
  function shipOf(i: number, j: number): Thing | null {
    const own = hash(seed, i, j, 240);
    const u = (n: number) => rand(own, n, 0, 241);
    if (u(0) > 0.62) return null;
    const [x, z] = [(i + u(1)) * SEA, (j + u(2)) * SEA];
    const c = f.continent(x, z);
    if (c > -0.03) return null;
    const kind = c < -0.12 && u(3) < 0.3 ? 'freighter' : u(3) < 0.62 ? 'trawler' : 'dhow';
    const turn = u(4) * Math.PI;
    // Clear water all the way round, with room to spare: no shore, no island or sea rock, no bridge.
    const clear = (yaw: number, long: number) =>
      Array.from({ length: 12 }, (_, k) => k * 0.5236).every((a) => {
        const [p, q] = [Math.cos(a) * (long + 40), Math.sin(a) * (long * COURSE + 40)];
        const [px, pz] = [x + p * Math.sin(yaw) + q * Math.cos(yaw), z + p * Math.cos(yaw) - q * Math.sin(yaw)];
        return f.continent(px, pz) < -0.016 && !f.wonders.at(px, pz, 30) && !f.cityAt(px, pz, 60);
      }) && !f.isles.list.some((o) => o.links.some((l) => l.x.some((a, k) => Math.hypot(a - x, l.z[k] - z) < long + 110)));
    for (const [yaw, long] of kind === 'freighter' ? [[turn, 90]] : [[turn, 260], [turn + 1.57, 260], [turn, 130], [turn + 1.57, 130]]) {
      if (clear(yaw, long)) return { kind, x, y: 0, z, yaw, s: 1, lean: kind === 'freighter' ? 0 : long / 100, tone: u(5) };
    }
    return null;
  }
  function shipsIn(x0: number, z0: number): Thing[] {
    const key = `${Math.floor(x0 / SEA)},${Math.floor(z0 / SEA)}`;
    let it = ships.get(key);
    if (it === undefined) ships.set(key, (it = shipOf(Math.floor(x0 / SEA), Math.floor(z0 / SEA))));
    return it ? [it] : [];
  }

  /** The landing place of cell (i, j) of the shore: boats drawn up on the sand, nets and fish drying behind them; on a wet coast great
   * nets on poles at the water's edge. */
  const shores = new Map<string, Thing[]>();
  function landingOf(i: number, j: number): Thing[] {
    const own = hash(seed, i, j, 242);
    const u = (n: number) => rand(own, n, 0, 243);
    if (u(0) > 0.72) return [];
    // From anywhere in the cell onto the sand, 1.3 m over the sea: each shore belongs to the cell it is in.
    let [x, z, gx, gz] = [(i + 0.15 + 0.7 * u(1)) * LANDING, (j + 0.15 + 0.7 * u(2)) * LANDING, 0, 0];
    for (let k = 0; k < 9; k++) {
      const c = f.continent(x, z);
      if (Math.abs(c) > 0.3) return [];
      [gx, gz] = [(f.continent(x + 3, z) - f.continent(x - 3, z)) / 6, (f.continent(x, z + 3) - f.continent(x, z - 3)) / 6];
      const step = (c - 0.0087) / (gx * gx + gz * gz || 1);
      const most = Math.min(1, 260 / (Math.abs(step) * Math.hypot(gx, gz) || 1));
      [x, z] = [x - step * most * gx, z - step * most * gz];
    }
    const steep = Math.hypot(gx, gz);
    if (Math.floor(x / LANDING) !== i || Math.floor(z / LANDING) !== j || Math.abs(f.continent(x, z) - 0.0087) > 0.002) return [];
    if (steep < 0.00009 || steep > 0.00042 || f.water(x, z) < 60 || f.cityAt(x, z, 40) || f.trackAt(x, z, 60) || f.wonders.at(x, z, 60) || f.mangrove(x, z) > 0.2) return [];
    const [sx, sz] = [-gx / steep, -gz / steep]; // to the sea
    const yaw = Math.atan2(sx, sz);
    const things: Thing[] = [];
    /** One `a` m along the shore and `b` m toward the sea, if the sand there is `low` to `high` m over the sea. */
    const put = (kind: Kind, a: number, b: number, turn: number, s: number, tone: number, low = 0.5, high = 4, y?: number) => {
      const [px, pz] = [x + a * sz + b * sx, z - a * sx + b * sz];
      const h = heightAt(px, pz);
      if (h < low || h > high || !free(px, pz, 13)) return false;
      if (y === undefined && Math.hypot(heightAt(px + 2, pz) - h, heightAt(px, pz + 2) - h) > 0.55) return false;
      things.push({ kind, x: px, y: y ?? h, z: pz, yaw: yaw + turn, s, lean: 0, tone });
      return true;
    };
    const boats = 4 + Math.floor(u(3) * 6);
    for (let k = 0; k < boats; k++) put('vallam', (k - (boats - 1) / 2) * 3.7 + (u(10 + k) - 0.5) * 0.9, 1 + u(30 + k) * 5, (u(50 + k) - 0.5) * 0.34, 0.9 + 0.22 * u(70 + k), u(90 + k), 0.55, 2.6);
    if (things.length < 3) return [];
    const wide = boats * 1.85;
    for (let k = 0; k < 1 + Math.floor(u(4) * 2.4); k++) put('nets', -wide * 0.6 + k * 13, -11 - 3 * u(110 + k), (u(120 + k) - 0.5) * 0.5, 1, u(130 + k), 0.8, 6);
    for (let k = 0; k < 1 + Math.floor(u(5) * 2.6); k++) put('fishrack', wide * 0.3 + 4 + k * 8.5, -13 - 2 * u(140 + k), (u(150 + k) - 0.5) * 0.3, 1, u(160 + k), 0.8, 6);
    put('salthut', -wide * 0.2, -22, 0.3 * (u(6) - 0.5), 1.1, u(7), 1, 9);
    put('charpai', -wide * 0.2 + 5, -18, u(8) * 3, 1, u(9), 1, 9);
    if (u(170) < 0.5 && f.damp(x, z) > 0.4) {
      const side = u(171) < 0.5 ? 1 : -1;
      for (let k = 0; k < 3 + Math.floor(u(172) * 2); k++) {
        // As far out as the water is ankle deep.
        for (let b = -4; b < 60; b += 2) {
          const at = heightAt(x + side * (wide + 20 + k * 19) * sz + b * sx, z - side * (wide + 20 + k * 19) * sx + b * sz);
          if (at > 0.1) continue;
          put('cheena', side * (wide + 20 + k * 19), b, (u(180 + k) - 0.5) * 0.12, 1, u(190 + k), -1.6, 0.1, 0);
          break;
        }
      }
    }
    return things;
  }
  function landed(x0: number, z0: number, x1: number, z1: number): Thing[] {
    const out: Thing[] = [];
    for (let i = Math.floor(x0 / LANDING); i <= Math.floor(x1 / LANDING); i++) {
      for (let j = Math.floor(z0 / LANDING); j <= Math.floor(z1 / LANDING); j++) {
        const key = `${i},${j}`;
        let it = shores.get(key);
        if (!it) shores.set(key, (it = landingOf(i, j)));
        out.push(...it);
      }
    }
    return out;
  }

  // ---------- on the salt flats

  const brim = { salt: 0, pan: 0 };
  const salty = (x0: number, z0: number) => f.pans.near(x0, z0, x0 + CHUNK, z0 + CHUNK).length > 0;
  /** Where salt is raked, and where flamingos stand, along the roads over a salt flat: `x, z` its middle, `yaw` faces the road. */
  function salted(roads: Road[]): { works: boolean; x: number; z: number; yaw: number; own: number }[] {
    return roads.flatMap((r) =>
      !country(r) || r.x.length < 40 ? [] : r.x.flatMap((_, k) => {
        if (k % 30 !== 15 || k > r.x.length - 8) return [];
        const own = hash(seed, r.id, k, 222);
        const roll = rand(own, 0, 0, 223);
        if (roll > 0.62) return [];
        const works = roll < 0.2;
        const side = rand(own, 1, 0, 223) < 0.5 ? 1 : -1;
        const off = side * (works ? 54 : 58 + 45 * rand(own, 2, 0, 223));
        const [x, z] = [r.x[k] + r.nx[k] * off, r.z[k] + r.nz[k] * off];
        if (f.pans.at(x, z, brim).salt > (works ? -75 : -60) || areaAt(x, z).index.near(x, z, near).d < (works ? 46 : 44)) return [];
        return [{ works, x, z, yaw: Math.atan2(-r.nx[k] * side, -r.nz[k] * side), own }];
      }),
    );
  }
  /** The pieces of one of those: pools the brine dries in, heaps of what is raked out of them, a hut; or a flock. */
  function saltern({ works, x, z, yaw, own }: ReturnType<typeof salted>[number]): Thing[] {
    const u = (n: number) => rand(own, n, 1, 223);
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const out: Thing[] = [];
    /** One `a` m along the road and `b` m toward it from the middle. */
    const put = (kind: Kind, a: number, b: number, turn: number, size: number, tone: number) => {
      const [px, pz] = [x + a * c + b * s, z + b * c - a * s];
      if (f.pans.at(px, pz, brim).salt > -8 || !free(px, pz, 14)) return;
      out.push({ kind, x: px, y: heightAt(px, pz), z: pz, yaw: yaw + turn, s: size, lean: 0, tone });
    };
    if (!works) {
      const wind = u(0) * 6.28; // they stand with their heads to it
      for (let k = 0; k < 9 + u(1) * 16; k++) put(u(100 + k) < 0.55 ? 'flamingo' : 'wader', (u(130 + k) + u(160 + k) - 1) * 26, (u(190 + k) + u(220 + k) - 1) * 17, wind + (u(250 + k) - 0.5) * 1.9, 0.88 + 0.24 * u(280 + k), u(310 + k));
      return out;
    }
    const wide = u(0) < 0.5 ? 2 : 3;
    for (let k = 0; k < wide; k++) put('saltpans', (k - (wide - 1) / 2) * 27, -14, 0, 1, u(10 + k));
    const heaps = 4 + Math.floor(u(1) * 3) + wide * 2;
    for (let k = 0; k < heaps; k++) put('saltheap', (k - (heaps - 1) / 2) * 6.6 + u(20 + k) * 1.2, 7 + u(40 + k) * 2, u(60 + k) * 6.28, 0.75 + 0.5 * u(80 + k), u(90 + k));
    const end = u(2) < 0.5 ? 1 : -1;
    put('salthut', end * (wide * 13.5 + 9), 2, -end * 0.5, 1, u(3));
    put('charpai', end * (wide * 13.5 + 7), 6.5, u(4) * 3, 1, u(5));
    if (u(6) < 0.6) put('truck', -end * (wide * 6 + 4), 17, Math.PI / 2 + (u(7) - 0.5) * 0.5, 1, u(8));
    return out;
  }

  // ---------- in the cold desert

  /** What people have put up beside its roads: chortens in a row, a long wall of carved stones, flags over them. */
  function devout(roads: Road[]): Thing[] {
    return roads.flatMap((r) =>
      !country(r) || r.x.length < 40 ? [] : r.x.flatMap((_, k): Thing[] => {
        if (k % 52 !== 26 || k > r.x.length - 14 || f.tawny(r.x[k], r.z[k]) < 0.55 || works.at(r, k)) return [];
        const own = hash(seed, r.id, k, 235);
        const u = (n: number) => rand(own, n, 0, 236);
        if (u(0) > 0.66) return [];
        const side = u(1) < 0.5 ? 1 : -1;
        const [tx, tz] = along(r, k);
        const yaw = Math.atan2(-r.nx[k] * side, -r.nz[k] * side); // facing the road
        const out: Thing[] = [];
        /** One `a` m on along the road and `b` m off its edge, if it is level and free there. */
        const put = (kind: Kind, a: number, b: number, turn: number, s: number, tone: number) => {
          const off = side * (r.half + b);
          const [x, z] = [r.x[k] + tx * a + r.nx[k] * off, r.z[k] + tz * a + r.nz[k] * off];
          const y = heightAt(x, z);
          if (f.water(x, z) < 12 || !free(x, z, ROAD_HALF + 4)) return;
          if (Math.hypot(heightAt(x + 2, z) - y, heightAt(x, z + 2) - y) < 0.5) out.push({ kind, x, y, z, yaw: yaw + turn, s, lean: 0, tone });
        };
        const n = 1 + Math.floor(u(2) * 3.4);
        for (let q = 0; q < n; q++) put('chorten', (q - (n - 1) / 2) * 5.4, 11, 0, 1.45 - 0.25 * Math.abs(q - (n - 1) / 2) + 0.2 * u(3), u(10 + q));
        if (u(4) < 0.7) put('mani', n * 2.7 + 9, 10.4, 0, 1, u(5));
        if (u(6) < 0.6) put('flags', -n * 2.7 - 3, 12, -Math.PI / 2, 1, u(7));
        return out;
      }),
    );
  }

  const raised = new WeakMap<Landmark, Raised>();
  const partsOf = (l: Landmark): Raised => {
    let r = raised.get(l);
    if (!r) raised.set(l, (r = raise(l, heightAt, (x, z) => roadBy(x, z, heightAt(x, z)))));
    return r;
  };

  /** The launch centre, if it reaches into the box. */
  const centre = (x0: number, z0: number, x1: number, z1: number) => {
    const l = f.launch;
    return l && l.x + l.ring > x0 && l.x - l.ring < x1 && l.z + l.ring > z0 && l.z - l.ring < z1 ? l : null;
  };
  /** The launch centre's pieces and words, once: it stands where it does in all of them. */
  let campus: Made | null = null;
  const centred = (x0: number, z0: number, x1: number, z1: number): Made => {
    const l = centre(x0, z0, x1, z1);
    if (!l) return { things: [], words: [] };
    if (campus) return campus;
    const { things, words } = launchPieces();
    const on = (u: number, v: number, face: number) => {
      const [x, z] = airportAt(l.pad, u, v);
      return { x, z, yaw: l.yaw + (face * Math.PI) / 2 };
    };
    return (campus = {
      things: things.map(({ kind, u, v, face, tone }) => ({ kind, ...on(u, v, face), y: l.level, s: 1, lean: 0, tone })),
      words: words.map(({ u, v, y, face, ...w }) => ({ ...w, ...on(u, v, face), y: l.level + y })),
    });
  };
  const halls = (x0: number, z0: number, x1: number, z1: number) => {
    const l = centre(x0, z0, x1, z1);
    if (!l) return [];
    // Its frame lies along the world's axes or slantwise across them: a box round each, however it lies.
    const [s, c] = [Math.abs(Math.sin(l.yaw)), Math.abs(Math.cos(l.yaw))];
    return launchRoom().map(({ u, v, du, dv }) => {
      const [x, z] = airportAt(l.pad, u, v);
      return { x, z, w: s * du + c * dv, d: c * du + s * dv };
    }).filter((t) => t.x + t.w > x0 && t.x - t.w < x1 && t.z + t.d > z0 && t.z - t.d < z1);
  };

  const scenic = (x0: number, z0: number, x1: number, z1: number) => f.wonders.near(x0 - BEFORE, z0 - BEFORE, x1 + BEFORE, z1 + BEFORE).map(scene);

  return {
    byRoad,
    scene,
    quarter,
    partsOf,
    /** The room villages' pieces and landmarks take up in a box. */
    room: (x0: number, z0: number, x1: number, z1: number) => [
      ...[...villages.near(x0, z0, x1, z1, OUT).map(dress), ...landmarks.near(x0, z0, x1, z1).map(partsOf), ...scenic(x0, z0, x1, z1), ...quartersIn(x0, z0, x1, z1)].flatMap(({ room }) =>
        room.filter((t) => t.x + t.w > x0 - 8 && t.x - t.w < x1 + 8 && t.z + t.d > z0 - 8 && t.z - t.d < z1 + 8),
      ),
      ...fieldwork(x0 - 40, z0 - 40, x1 + 40, z1 + 40).flatMap(({ kind, x, z }) => (PLOT_ROOM[kind] ? [{ x, z, w: PLOT_ROOM[kind], d: PLOT_ROOM[kind] }] : [])),
      ...landed(x0 - 20, z0 - 20, x1 + 20, z1 + 20).map(({ x, z }) => ({ x, z, w: 6, d: 6 })),
      ...halls(x0, z0, x1, z1),
    ],
    /** The ground trodden bare in and about chunk (cx, cz): the stops' yards and the ways in to them, the villages' paths. */
    worn(cx: number, cz: number): Worn[] {
      const yards = area(cx, cz).pois.flatMap((p) => {
        if (!isStop(p.kind) || p.pad === 0) return [];
        const out = SETBACK[p.kind] - 2;
        const way = WAY_IN[p.kind];
        return [{ x0: p.x, z0: p.z, x1: p.x, z1: p.z, r: p.pad * 0.92 }, ...(way ? [{ x0: p.x, z0: p.z, x1: p.x + Math.sin(p.yaw) * out, z1: p.z + Math.cos(p.yaw) * out, r: way }] : [])];
      });
      const [x0, z0] = [cx * CHUNK, cz * CHUNK];
      const near = (r: Road, k: number) => r.x[k] > x0 - 24 && r.x[k] < x0 + CHUNK + 24 && r.z[k] > z0 - 24 && r.z[k] < z0 + CHUNK + 24;
      const lanes = area(cx, cz).roads.flatMap((r) =>
        r.made !== EARTH ? [] : r.x.flatMap((_, k): Worn[] => {
          const to = Math.min(k + 2, r.x.length - 1);
          return k % 2 === 0 && to > k && (near(r, k) || near(r, to)) ? [{ x0: r.x[k], z0: r.z[k], x1: r.x[to], z1: r.z[to], r: r.half + 2.2, red: true }] : [];
        }),
      );
      // The launch centre's pads and yards: nothing grows through the concrete.
      const l = centre(x0, z0, x0 + CHUNK, z0 + CHUNK);
      const pads = !l ? [] : launchBare().map(({ from, to, lawns, ...how }): Worn => {
        const line = (from: [number, number], to: [number, number]) => {
          const [[x0, z0], [x1, z1]] = [airportAt(l.pad, ...from), airportAt(l.pad, ...to)];
          return { x0, z0, x1, z1 };
        };
        return { ...line(from, to), ...how, lawns: lawns?.map(({ from, to, wide }) => ({ ...line(from, to), wide })) };
      }).filter((p) => {
        const out = p.r + (p.wide ?? 0) + 24;
        return Math.max(p.x0, p.x1) + out > x0 && Math.min(p.x0, p.x1) - out < x0 + CHUNK && Math.max(p.z0, p.z1) + out > z0 && Math.min(p.z0, p.z1) - out < z0 + CHUNK;
      });
      return [
        ...yards,
        ...lanes,
        ...pads,
        ...villages.near(x0, z0, x0 + CHUNK, z0 + CHUNK, 140).flatMap((v) => dress(v).worn),
        ...landmarks.near(x0, z0, x0 + CHUNK, z0 + CHUNK, TRACK).flatMap((l) => partsOf(l).worn),
        ...[...scenic(x0, z0, x0 + CHUNK, z0 + CHUNK), ...quartersIn(x0, z0, x0 + CHUNK, z0 + CHUNK)].flatMap((s) => s.worn),
      ];
    },
    /** Trees set there on purpose, as a chunk's own plants are recorded: the avenues, the old banyans people stop under, the launch centre's. */
    trees(cx: number, cz: number): number[] {
      const owns = ownsOf(cx, cz);
      const a = area(cx, cz);
      const old = a.pois.filter((p) => p.kind === 'banyan' && owns(p.x, p.z)).map((p): [number, number, number, number, number] => [p.x, p.z, BANYAN, 1 + 0.25 * rand(p.pick, 40, 0, 150), p.yaw]);
      const l = centre(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK);
      const palms = !l ? [] : launchTrees().flatMap(({ u, v, kind, s, yaw }): [number, number, number, number, number][] => {
        const [x, z] = airportAt(l.pad, u, v);
        return owns(x, z) ? [[x, z, { palm: PALM, flame: GULMOHAR, tree: TREE, banyan: BANYAN }[kind], s, yaw]] : [];
      });
      return [...old, ...palms, ...avenues(a, owns)].flatMap(([x, z, kind, s, yaw]) => [x - (cx + 0.5) * CHUNK, heightAt(x, z) - 0.15 * s, z - (cz + 0.5) * CHUNK, s, yaw, kind]);
    },
    /** The middles of the flocks in and about chunk (cx, cz): water stands about them (salt.ts). */
    flocks: (cx: number, cz: number): [number, number][] => (salty(cx * CHUNK, cz * CHUNK) ? salted(area(cx, cz).roads).flatMap((p) => (p.works ? [] : [[p.x, p.z] as [number, number]])) : []),
    /** The pieces and the words in chunk (cx, cz) still carried at detail `lod`. */
    inChunk(cx: number, cz: number, lod = 0): Made {
      const [x0, z0] = [cx * CHUNK, cz * CHUNK];
      const owns = ownsOf(cx, cz);
      const all: Made = { things: [], words: [] };
      const marks = [...landmarks.near(x0, z0, x0 + CHUNK, z0 + CHUNK).map(partsOf), ...scenic(x0, z0, x0 + CHUNK, z0 + CHUNK), ...quartersIn(x0, z0, x0 + CHUNK, z0 + CHUNK), { things: [...shipsIn(x0, z0), ...landed(x0, z0, x0 + CHUNK, z0 + CHUNK)], words: [] }, centred(x0, z0, x0 + CHUNK, z0 + CHUNK)];
      if (lod > 1) return { things: marks.flatMap((m) => m.things.filter((t) => owns(t.x, t.z) && FAR[t.kind] === 2)), words: [] };
      const a = area(cx, cz);
      // A stop's and a village's pieces go to the chunk each stands in, not the one its middle is in.
      const made = [...a.pois.map((p) => stop(p, biomeAt(f, p.x, p.z), heightAt)), ...villages.near(x0, z0, x0 + CHUNK, z0 + CHUNK, OUT).map(dress), ...marks];
      for (const m of made) {
        for (const t of m.things) if (owns(t.x, t.z)) all.things.push(t);
        for (const w of m.words) if (owns(w.x, w.z)) all.words.push(w);
      }
      gates(a.roads, owns, all);
      if (f.tawny(x0 + CHUNK / 2, z0 + CHUNK / 2) > 0.3) all.things.push(...devout(a.roads).filter((t) => owns(t.x, t.z)));
      if (salty(x0, z0)) all.things.push(...salted(a.roads).flatMap(saltern).filter((t) => owns(t.x, t.z)));
      if (lod === 0) {
        stones(a.roads, owns, all);
        lines(a, owns, all);
        all.things.push(...fieldwork(x0 - 40, z0 - 40, x0 + CHUNK + 40, z0 + CHUNK + 40).filter((t) => owns(t.x, t.z)));
        for (const w of works.on(a.roads)) all.words.push(...boards(w).filter((b) => owns(b.x, b.z)));
        return all;
      }
      return { things: all.things.filter((t) => (FAR[t.kind] ?? 0) >= lod), words: [] };
    },
  };
}

// ---------- names

const FIRST = ['Amba', 'Bel', 'Chand', 'Dev', 'Hari', 'Kamal', 'Kesar', 'Madhu', 'Moti', 'Neel', 'Phool', 'Ram', 'Sona', 'Suraj', 'Tara', 'Van'];
const LAST = ['gaon', 'kheda', 'nagar', 'palli', 'pur', 'pura', 'wadi', 'halli', 'kot'];
/** A village's name, from the seed and its place. */
export function villageName(seed: number, v: { x: number; z: number }): string {
  const h = hash(seed, Math.round(v.x), Math.round(v.z), 157);
  return FIRST[h % FIRST.length] + LAST[(h >>> 8) % LAST.length];
}
