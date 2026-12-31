// The noise fields everything else is built from: continentalness (land and sea), the road-safe height, and hills.
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { type City, REACH, cityFade, cityGap, cityGround, cityNear, placeCities, themeOf } from './cities.ts';
import { teaCountry } from './farmland.ts';
import { hash, mulberry32 } from './hash.ts';
import { type Isle, type Isles, makeIsles } from './isles.ts';
import { type Nodes, makeNodes } from './nodes.ts';
import { type Passes, makePasses } from './passes.ts';
import { type RailLine, offLine, railLine } from './railway.ts';
import { BANK, type Flow, type Rivers, makeRivers, newFlow } from './rivers.ts';
import { type Airport, placeAirport } from './airport.ts';
import { type Launch, placeLaunch } from './launch.ts';
import { type Brim, type Pan, type Pans, RISE, brought, makePans } from './salt.ts';
import { type Site, TRACK_REACH, type Track, placeTracks, trackFade, trackGap, trackGround } from './tracks.ts';
import { TAWNY, type Own, type Wonderland, makeWonderland, newOwn } from './wonderland.ts';
import { type Wonders, makeWonders } from './wonders.ts';

/** Continentalness of the coast road. The sea is C < 0 and C grows inland. */
export const COAST_C = 0.05;
const CLIFF = 46; // m the tallest sea cliffs lift the coast road
const BEACH = 0.12; // of the way from the shore to the coast road, the beach under a cliff
const CLIFF_SLOPE = 1.5; // m a cliff may rise per m from the shore to the coast road, past its level strip
const SPAN = 32; // m between the points the shore's distance is measured at
const SHOULDER = 12; // m of that distance taken by the coast road's level strip and its edge
const HILLSIDE = 0.6; // of a cliff's height that the land goes on rising behind the coast road, over about a kilometre

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The fields at one point, and the water there. */
export interface Sample extends Flow, Brim, Own {
  c: number; // continentalness
  smooth: number; // height roads sit on, m
  detail: number; // hills (and dunes) on top of it, m
  peak: number; // mountains on top of that, m: they rise further from the roads than hills do
  alpine: number; // 0–1, mountains
  arid: number; // 0–1, desert
  jungle: number; // 0–1, rainforest
  tawny: number; // 0–1, cold desert
}
export const newSample = (): Sample => ({ c: 0, smooth: 0, detail: 0, peak: 0, alpine: 0, arid: 0, jungle: 0, tawny: 0, salt: Infinity, pan: 0, ...newFlow(), ...newOwn() });

export interface Fields {
  seed: number;
  nodes: Nodes; // the inland road grid
  passes: Passes; // the mountain passes on it, whose ridges are part of the smooth height
  rail: RailLine | null; // the highway the railway runs beside
  rivers: Rivers; // and lakes and glaciers, whose valleys are too
  /** m from the nearest river's, lake's or glacier's edge (below 0: in it; past 60 m only about right). */
  water(x: number, z: number): number;
  /** The river or lake nearest (x, z) as rivers.at has it, or a landscape's own water where that is nearer. */
  flowAt(x: number, z: number, out: Flow): Flow;
  cities: City[]; // each levels the land inside its ring
  /** The city (x, z) is in or within `reach` m of (by default, as far as it changes the land). */
  cityAt(x: number, z: number, reach?: number): City | null;
  tracks: Track[]; // race circuits, each levelling the land inside its ring
  airport: Airport | null; // the one airport, levelled the same way
  launch: Launch | null; // and the one launch site
  isles: Isles; // the islands raised off the coast, and their bridges and tunnels
  pans: Pans; // the salt flats, whose land is level
  wonders: Wonders; // the landscapes by the cities, each with ground of its own
  wonderland: Wonderland; // and what they are made of
  /** The track, airport or launch site (x, z) is in or within `reach` m of the ring of (by default, as far as it changes the land). */
  trackAt(x: number, z: number, reach?: number): Site | null;
  continent(x: number, z: number): number;
  /** Continentalness as roads see it: inside a city's or a track's ring it is as if the sea, so inland roads end on the ring. */
  open(x: number, z: number): number;
  smooth(x: number, z: number): number;
  sample(x: number, z: number, out: Sample): Sample;
  /** 0–1; woods grow where it is high. */
  woods(x: number, z: number): number;
  /** 0–1: how thick the trees stand within a wood: stands some 100 m across, with thin places and clearings between. */
  stand(x: number, z: number): number;
  /** 0–1: mountains, well inland. */
  alpine(x: number, z: number): number;
  /** 0–1: desert, inland and away from the mountains. */
  arid(x: number, z: number): number;
  /** 0–1: rainforest, on warm wet lowland. */
  jungle(x: number, z: number): number;
  /** 0–1: cold desert, the mountains no rain comes to. */
  tawny(x: number, z: number): number;
  /** 0–1: the wet country, down to its shores (`jungle` begins some way inland). */
  damp(x: number, z: number): number;
  /** 0–1: mangroves on the tidal flats, in belts along a wet country's shores. */
  mangrove(x: number, z: number): number;
}

export function makeFields(seed: number): Fields {
  const noise = (salt: number) => new SimplexNoise({ random: mulberry32(hash(seed, salt)) });
  const [warpX, warpZ, broad, coastline, cliffs, swell, hills, forest, peaks, dry, ridges, dunes, buttes, stands, wet] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(noise);

  // Places, at the scale of a long drive: mountain ranges and deserts tens of kilometres across. They are land through
  // and through (they lift continentalness), and the Mediterranean coast and its islands lie between them.
  const mountain = (x: number, z: number) => peaks.noise(x / 30000, z / 30000);
  const desert = (x: number, z: number) => dry.noise(x / 34000 + 17, z / 34000);
  const alpineAt = (x: number, z: number) => smoothstep(0.15, 0.45, mountain(x, z));
  const aridAt = (x: number, z: number, a: number) => smoothstep(0.15, 0.45, desert(x, z)) * (1 - a);
  const tawnyAt = (x: number, z: number, a: number) => (a > 0.3 ? smoothstep(0.3, 0.7, a) * smoothstep(0.12, 0.38, desert(x, z)) : 0);
  // How far the land has risen toward a mountain range (or out into a desert): the same fields over wider spans, so
  // the rise is spread over many kilometres and roads climb gently.
  const liftAt = (x: number, z: number) => smoothstep(-0.05, 0.65, mountain(x, z));
  // Rainforest: a wet country as wide as a desert, on low land away from both; its edge breaks up into tongues and islands
  // of forest over a few kilometres.
  const dampAt = (x: number, z: number, a: number, d: number) =>
    smoothstep(0.2, 0.36, wet.noise(x / 21000, z / 21000) + 0.16 * wet.noise(x / 4300 + 50, z / 4300) + 0.08 * wet.noise(x / 900, z / 900 + 50)) *
    (1 - smoothstep(0, 0.35, a + 0.3 * wet.noise(x / 2600, z / 2600 + 90))) * (1 - smoothstep(0, 0.3, d + 0.3 * wet.noise(x / 2600 + 90, z / 2600)));
  const jungleAt = (x: number, z: number, a: number, d: number, c: number) => dampAt(x, z, a, d) * smoothstep(0.06, 0.13, c + 0.03 * wet.noise(x / 700, z / 700));
  // Domain-warped, so coastlines wander into bays and headlands.
  const natural = (x: number, z: number) => {
    const wx = x + warpX.noise(x / 3000, z / 3000) * 700;
    const wz = z + warpZ.noise(x / 3000, z / 3000) * 700;
    const inland = Math.max(liftAt(x, z), smoothstep(-0.05, 0.65, desert(x, z)));
    return broad.noise(wx / 8000, wz / 8000) * 0.75 + coastline.noise(wx / 2600, wz / 2600) * 0.25 + 0.12 + 0.55 * inland;
  };

  // The islands, and the coastline with them.
  const isles = makeIsles(seed, natural);
  const continent = (x: number, z: number) => isles.rise(x, z, natural(x, z));

  // m from the shore to the coast road, COAST_C / |∇C|, on a SPAN-metre lattice (cached) read bilinearly: the
  // gradient changes over hundreds of metres, and four more continentalness reads per sample would double a chunk's cost.
  const spans = new Map<number, number>();
  const spanAt = (x: number, z: number) => {
    const gx = Math.floor(x / SPAN);
    const gz = Math.floor(z / SPAN);
    const at = (i: number, j: number) => {
      const key = (i + 1048576) * 2097152 + (j + 1048576);
      let s = spans.get(key);
      if (s === undefined) {
        const [px, pz] = [i * SPAN, j * SPAN];
        const g = Math.hypot(continent(px + 1, pz) - continent(px - 1, pz), continent(px, pz + 1) - continent(px, pz - 1)) / 2;
        s = COAST_C / Math.max(g, 1e-7);
        if (spans.size >= 65536) spans.delete(spans.keys().next().value!);
        spans.set(key, s);
      }
      return s;
    };
    const [fx, fz] = [x / SPAN - gx, z / SPAN - gz];
    return (at(gx, gz) * (1 - fx) + at(gx + 1, gz) * fx) * (1 - fz) + (at(gx, gz + 1) * (1 - fx) + at(gx + 1, gz + 1) * fx) * fz;
  };

  // Seabed below 0; on land a slope inland, sea cliffs where `cliffs` says so, and a gentle swell; mountains lift it as
  // a whole over many kilometres, so roads climb at 4–6%, and the peaks (detail) rise beside them.
  // The coast road stands some way above that slope: a sea cliff, and the swell where it is up. The land rises to it
  // from a strip of beach, steepest just below the road (t: 0 at the shore, 1 at the road), so from the road the ground
  // falls away to the sea; behind the road a hillside goes on rising. Where the shore is close the rise is lower, so it
  // never stands up as a wall beside the road's level strip.
  const baseAt = (x: number, z: number, c: number) => {
    if (c < 0) return isles.seabed(x, z, c * 400);
    const isle = isles.at(x, z);
    const sw = swell.noise(x / 1700, z / 1700) * 9;
    let up = isle ? isle.cliff + Math.max(sw, 0) * isle.hills : CLIFF * smoothstep(-0.15, 0.35, cliffs.noise(x / 6000, z / 6000)) + Math.max(sw, 0);
    if (up > 0) up = Math.max(0, Math.min(up, CLIFF_SLOPE * (spanAt(x, z) - SHOULDER) - COAST_C * 150));
    const t = c / COAST_C;
    const rise = t >= 1 ? 1 + HILLSIDE * smoothstep(1, 14, t) : t <= BEACH ? 0 : ((t - BEACH) / (1 - BEACH)) ** 1.6;
    return Math.min(c, 0.2) * 150 + Math.max(c - 0.2, 0) * 60 + up * rise + Math.min(sw, 0) * smoothstep(0, 0.06, c) + 260 * liftAt(x, z);
  };
  const arid = (x: number, z: number) => aridAt(x, z, alpineAt(x, z));
  const damp = (x: number, z: number) => dampAt(x, z, alpineAt(x, z), arid(x, z));
  const probe = {
    continent,
    alpine: alpineAt,
    arid,
    tea: teaCountry({ seed, alpine: alpineAt, arid, continent }),
    base: (x: number, z: number) => baseAt(x, z, continent(x, z)),
  };
  const cities = placeCities(seed, probe);
  const cityAt = (x: number, z: number, reach = REACH) => cityNear(cities, x, z, reach);
  const tracks = placeTracks(seed, probe, cities);
  const airport = placeAirport(probe, cities, tracks);
  const sites: Site[] = airport ? [...tracks, airport] : [...tracks];
  const trackAt = (x: number, z: number, reach = TRACK_REACH) => sites.find((t) => (x - t.x) ** 2 + (z - t.z) ** 2 < (t.ring + reach) ** 2) ?? null;
  const open = (x: number, z: number) => {
    let c = continent(x, z);
    if (isles.at(x, z)) c = Math.min(c, COAST_C + 0.025); // an island has its ring road, and none of the inland grid
    for (const city of cities) c = Math.min(c, COAST_C + cityGap(city, x, z));
    for (const t of sites) c = Math.min(c, COAST_C + trackGap(t, x, z));
    return c;
  };
  const NODE_C = COAST_C + 0.03; // grid nodes stay this far inland of the coast road (and 300 m out of a city)
  // The railway's line, then the late cities clear of it and of everything else that was there.
  const rail = railLine(seed, (x, z) => open(x, z) > NODE_C, (x, z) => alpineAt(x, z) < 0.35 && !cityAt(x, z, 900) && !trackAt(x, z, 900));
  cities.push(...placeCities(seed, probe, { there: [...cities, ...sites], free: (x, z, r) => !rail || offLine(rail, x, z) > r + 100 }));
  // A city on the salt stands in the middle of a flat of its own.
  const salted = cities.flatMap((c): Pan[] => {
    const { salt } = themeOf(c);
    return salt ? [{ id: c.kind, x: c.x, z: c.z, r: c.ring + salt, level: c.level - 2 * RISE, turn: [c.phase, 2 * c.phase, 3 * c.phase], town: c.ring + 90 }] : [];
  });
  const rivers = makeRivers(seed, {
    drain: (x, z) => {
      const c = natural(x, z); // no rivers on the islands
      if (c < 0) return c * 400;
      const cliff = CLIFF * smoothstep(-0.15, 0.35, cliffs.noise(x / 6000, z / 6000)) * (1 + HILLSIDE * smoothstep(1, 14, c / COAST_C));
      return Math.min(c, 0.2) * 150 + Math.max(c - 0.2, 0) * 60 + 260 * liftAt(x, z) + cliff * smoothstep(0, COAST_C, c);
    },
    brink: (x, z) => {
      const c = natural(x, z);
      return c > 2.5 * COAST_C ? Infinity : Math.max(0.12, baseAt(x, z, c) - BANK);
    },
    rain: (x, z) => {
      const a = alpineAt(x, z);
      const d = aridAt(x, z, a);
      return (1 - 0.85 * d) * (1 + 0.5 * a + 1.5 * jungleAt(x, z, a, d, continent(x, z)));
    },
    arid,
    lift: liftAt,
    shut: (x, z) => !!isles.at(x, z, 400) || !!cityAt(x, z, 520) || !!trackAt(x, z, 430) || salted.some((p) => Math.hypot(x - p.x, z - p.z) < p.r * 1.35 + 300),
  });
  // The launch site, once the railway, the cities and the rivers have their places: it takes none of them.
  const launch = placeLaunch(probe, (x, z, r) => {
    if (cityAt(x, z, r + 1100) || trackAt(x, z, r + 1300) || isles.at(x, z, r + 700) || (rail && offLine(rail, x, z) < r + 950)) return false;
    const { courses, lakes } = rivers.near(x - r, z - r, x + r, z + r, 60);
    // By the water itself, not the box it lies in: a river that only bends round it is no hindrance.
    return !courses.some((w) => w.x.some((wx, k) => Math.hypot(wx - x, w.z[k] - z) < r + w.half[k] + 60)) && !lakes.some((w) => Math.hypot(w.x - x, w.z - z) < r + 1.6 * w.r + 60);
  });
  if (launch) sites.push(launch);
  const nodes = makeNodes(seed, open, NODE_C, COAST_C, rivers.frozen);
  // Down in a river's valley the land is at its floor, and comes up to its own height beside it: the higher it stands, the
  // farther off, so a road down into the valley and up again is no steeper than any other.
  const valleyAt = (x: number, z: number, c: number, w: Flow) => {
    const h = baseAt(x, z, c);
    if (c < 0 || w.broad >= 700) return h;
    let to = w.rim - h;
    if (to > 0) to *= smoothstep(COAST_C, 3 * COAST_C, c); // a sea cliff is not built up beside a river that runs down it
    return h + to * (1 - smoothstep(22, 22 + Math.min(676, 260 + 14 * Math.abs(to)), w.broad)) * smoothstep(0.004, 0.035, c);
  };
  const scratch = newFlow();
  const passes = makePasses(seed, nodes, alpineAt, (x, z) => valleyAt(x, z, continent(x, z), rivers.at(x, z, scratch)), (x, z) => rivers.at(x, z, scratch).broad);
  const pans = makePans(seed, salted, {
    height: (x, z) => valleyAt(x, z, continent(x, z), rivers.at(x, z, scratch)),
    arid,
    free(x, z, r) {
      if (cityAt(x, z, r + 1300) || trackAt(x, z, r + 1100)) return false;
      const shore = [0, 1, 2, 3, 4, 5].map((k) => natural(x + Math.cos(k) * r * 1.5, z + Math.sin(k) * r * 1.5));
      if (Math.min(...shore) < 0.2) return false;
      const { courses, lakes } = rivers.near(x - r, z - r, x + r, z + r, 500);
      return courses.length + lakes.length === 0;
    },
  });
  const brim: Brim = { salt: Infinity, pan: 0 };
  // Passes level the land under them and raise their ridges on it; a city levels its own, and so do a salt flat and a track.
  const smoothAt = (x: number, z: number, c: number, w: Flow) => {
    const h = brought(valleyAt(x, z, c, w), pans.at(x, z, brim), w.broad);
    if (c < 0) return h;
    const city = cityAt(x, z);
    const ground = city ? cityGround(city, x, z, h + passes.ridge(x, z, h)) : h + passes.ridge(x, z, h);
    const track = trackAt(x, z);
    return track ? trackGround(track, x, z, ground) : ground;
  };

  const smooth = (x: number, z: number) => smoothAt(x, z, continent(x, z), rivers.at(x, z, scratch));
  const water = (x: number, z: number) => {
    rivers.at(x, z, scratch);
    return scratch.ice > 0 ? -1 : scratch.bank;
  };
  isles.build(smooth, water);
  // The landscapes, last: they take the ground nothing else has.
  const wonders = makeWonders({
    seed,
    nodes,
    cities,
    continent,
    alpine: alpineAt,
    arid,
    smooth,
    water: (x, z) => Math.min(water(x, z), pans.at(x, z, brim).salt),
    taken(x, z, r) {
      if (trackAt(x, z, r + 60) || isles.at(x, z, r + 500)) return true;
      const pass = (a: number, b: number) => Math.abs(passes.ridge(a, b, 100)) > 0.1;
      if (pass(x, z) || [0, 1, 2, 3, 4, 5].some((k) => pass(x + Math.cos(k * 1.047) * r, z + Math.sin(k * 1.047) * r))) return true;
      return isles.list.some((i) => i.links.some((l) => l.x.some((a, k) => Math.hypot(a - x, l.z[k] - z) < r + 60)));
    },
  });
  const wonderland = makeWonderland(seed);
  const lent = newOwn();
  /** 0–1: how far up island `i`'s volcano (x, z) is, where nothing grows. */
  const bare = (i: Isle, x: number, z: number) => (i.cone ? smoothstep(0.3, 0.5, isles.cone(i, x, z) / i.cone) : 0);
  /** 0–1: rainforest at (x, z), an island's its own. */
  const wild = (x: number, z: number, a: number, d: number, c: number) => {
    const isle = isles.at(x, z);
    return isle ? isle.jungle * smoothstep(0.03, 0.06, c) * (1 - bare(isle, x, z)) : jungleAt(x, z, a, d, c);
  };

  return {
    seed,
    rail,
    rivers,
    isles,
    water,
    flowAt(x, z, out) {
      rivers.at(x, z, out);
      const w = wonders.at(x, z);
      if (w && wonderland.at(w, x, z, lent).tarn < out.bank) [out.bank, out.level, out.soft, out.ice] = [lent.tarn, lent.brink, 1, 0];
      return out;
    },
    nodes,
    passes,
    cities,
    cityAt,
    tracks,
    airport,
    launch,
    pans,
    wonders,
    wonderland,
    trackAt,
    continent,
    open,
    smooth,
    woods: (x, z) => forest.noise(x / 1400, z / 1400) * 0.5 + 0.5,
    stand: (x, z) => smoothstep(-0.45, 0.25, stands.noise(x / 170, z / 170) + 0.35 * stands.noise(x / 47 + 31, z / 47)),
    alpine: alpineAt,
    arid,
    jungle: (x, z) => {
      const a = alpineAt(x, z);
      return wild(x, z, a, aridAt(x, z, a), continent(x, z));
    },
    tawny: (x, z) => tawnyAt(x, z, alpineAt(x, z)),
    damp,
    mangrove: (x, z) => smoothstep(0.1, 0.3, wet.noise(x / 2300 + 130, z / 2300) + 0.25 * wet.noise(x / 500, z / 500 + 130)) * damp(x, z),
    sample(x, z, out) {
      const a = alpineAt(x, z);
      const d = aridAt(x, z, a);
      const c = continent(x, z);
      out.c = c;
      out.alpine = a;
      out.arid = d;
      out.jungle = wild(x, z, a, d, c);
      rivers.at(x, z, out);
      out.smooth = smoothAt(x, z, c, out);
      // Hills: low by the coast, rolling inland, flatter in the desert.
      const amp = (4 + 34 * smoothstep(0.06, 0.4, c)) * smoothstep(0, 0.04, c) * (1 - 0.6 * d);
      let h = 0;
      for (let octave = 0, w = 1, f = 1 / 700; amp > 0 && octave < 5; octave++, w *= 0.45, f *= 2.1) {
        h += w * hills.noise(x * f, z * f);
      }
      // Peaks: ridged noise, sharp crests; dunes: soft ridges a few metres high.
      let peak = 0;
      for (let octave = 0, w = 0.6, f = 1 / 1800; a > 0 && octave < 4; octave++, w *= 0.5, f *= 2.2) {
        const r = 1 - Math.abs(ridges.noise(x * f, z * f));
        peak += w * r * r;
      }
      const dune = d > 0 ? (1 - Math.abs(dunes.noise(x / 260, z / 220))) ** 2 * 9 * d : 0;
      out.detail = h * amp + dune;
      // Mesas in the desert: flat-topped buttes with steep sides (the rock colour finds them by slope).
      const mesa = d > 0 ? smoothstep(0.42, 0.5, buttes.noise(x / 900, z / 900)) * 55 * d : 0;
      out.peak = peak * 250 * a + mesa;
      if (out.broad < 400) {
        out.detail *= smoothstep(6, 170, out.broad); // a valley's floor is level, and its sides rise beside it
        out.peak *= smoothstep(10, 330, out.broad) ** 2;
      }
      pans.at(x, z, out);
      if (out.salt < 500) {
        const rise = smoothstep(0, 360, out.salt); // nor any hills on a salt flat
        out.detail *= rise;
        out.peak *= rise ** 2;
      }
      if (isles.list.length) {
        const isle = isles.at(x, z);
        if (isle) {
          out.detail *= isle.hills;
          out.peak += isles.cone(isle, x, z);
          const ash = bare(isle, x, z);
          out.arid = Math.max(out.arid, ash);
          out.silt = Math.max(out.silt, ash); // rubble on dry land, not on ice: a volcano's (terrain.ts)
        }
        if (c < 0.2) out.detail *= isles.calm(x, z);
      }
      const city = cityAt(x, z);
      if (city) {
        const flat = 1 - cityFade(city, x, z); // no hills in a city
        out.detail *= flat;
        out.peak *= flat;
      }
      const track = trackAt(x, z);
      if (track) {
        const flat = 1 - trackFade(track, x, z); // nor on a track
        out.detail *= flat;
        out.peak *= flat;
      }
      const before = wonders.before(x, z); // no hill between a landscape and its road, and less wood
      out.peak *= 1 - before;
      out.detail *= 1 - 0.75 * before;
      out.jungle *= 1 - 0.6 * before;
      const wonder = wonders.at(x, z);
      if (wonder) {
        wonderland.at(wonder, x, z, out);
        if (wonder.site !== 'open') out.c = Math.max(c, 0.1 * out.own * smoothstep(0.5, 3, out.lift)); // what stands out of the sea is land
      } else [out.own, out.tarn, out.shore, out.tint, out.bald, out.grove, out.crop] = [0, Infinity, 0, 0, 0, -1, 0];
      // The cold desert, in the landscapes' own way: tawny but by its rivers, with snow on its highest peaks alone.
      out.tawny = tawnyAt(x, z, a) * (1 - out.own) * smoothstep(8, 80, out.bank);
      if (out.tawny > out.tint) {
        const h = out.smooth + out.detail + out.peak;
        const band = Math.floor((h + 30 * dunes.noise(x / 620 + 40, z / 620) + 6 * buttes.noise(x / 140, z / 140 + 60)) / 24);
        [out.paint, out.tint, out.bald, out.crop] = [TAWNY[[0, 1, 0, 2, 0, 3][((band % 6) + 6) % 6]], out.tawny * (1 - 0.85 * smoothstep(450, 515, h)), 0, 0];
      }
      return out;
    },
  };
}
