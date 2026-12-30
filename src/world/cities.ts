// Cities: few, big places at fixed spots in the endless world, each with its own twist (PLAN, Phase 3). The first is
// Prakashi, a dystopian river city of light after Kashi; the others follow it, one per THEMES entry. A ring road closes
// each, and inland roads end on the ring in T-junctions as they end on the coast road. Inside: level ground; streets in
// arcs and lanes running across them; in a river city a crescent river, held by barrages at both ends, with ghats
// stepping down to it on the city's bank.
// Pure, like the rest of world/: a seed always puts the same cities in the same places.
import { rand } from './hash.ts';

/**
 * What makes one city unlike another, as far as the world goes (how each is drawn is in city.ts, by `id`): the country
 * it stands in, its size, its river, its streets' curve, and what is built in it (blocks.ts reads the rest).
 */
export interface Theme {
  id: string;
  name: string;
  tag: string; // a few words for the map
  land: 'country' | 'desert' | 'mountains' | 'shore' | 'hills'; // the shore: the sea a kilometre or so off; the hills: where tea begins to grow
  late: boolean; // placed after the race tracks and the airport, so that nothing that was there before it moves
  rings: number[]; // m: the biggest that fits somewhere, else a smaller one
  tol: number; // m the land may stand above or below the city's level and still be levelled
  river: boolean;
  half: number; // m: half its river's width
  salt: number; // m of salt flat all round it, beyond its ring; 0 for none
  drop: number; // m from the city's ground down to the water
  arc: number; // m: the radius its avenues curve about (big: a near-straight grid)
  deck: boolean; // an expressway on stilts over the river
  old: boolean; // palaces and spires on the riverfront, an old city behind them, broadcast towers
  towers: number; // tries at a tower downtown
  tall: number; // floors a tower may have over its fourteen
  crown: number; // the prop kind on a tower's top (blocks.ts), -1 for none
  shrine: number; // the prop kind of its street shrines
  shrines: number; // their share of the built-up cells
  floors: number; // times an ordinary building's floors
  tiled: number; // the share of its buildings under a pitched roof, tiles or tin
  huts: number; // the share of its outlying houses that are round huts under thatch
  quay: number; // the share of its riverfront left open between the first avenue and the water
  tanks: number; // 0–1: black water tanks, wooden water towers, aerials and dishes on the roofs
  signs: number; // times the neon blade signs
  roof: number; // a prop kind on some roofs (gardens, solar panels, wind towers, flags), -1 for none
  roofs: number; // their share of the roofs
  screens: number; // share of towers with a billboard screen
  laundry: number; // share of street walls with a line of washing
  weather: string; // the weather it keeps to, '' for the country's own
  green: number; // 0–1: trees along its streets and between its buildings
  tree: '' | 'palm' | 'pine'; // which they are for the most part, '' for the country's own
  water: '' | 'canals' | 'lakes' | 'ice' | 'well'; // what water it has off its river (see `waters`)
  span: number; // the prop kind strung across its narrow streets (cables, prayer flags), -1 for none
  spans: number; // their share of the places one could hang
  canopy: boolean; // solar canopies over its wide streets
  wall: number; // of the ring's radius: a city wall on that circle, open at every street; 0 for none
  rail: boolean; // a railway on stilts along an avenue
  skyway: boolean; // a road that winds up round its towers (skyway.ts)
}
const theme = (t: Partial<Theme> & Pick<Theme, 'id' | 'name' | 'tag'>): Theme => ({
  land: 'country', late: false, rings: [1500, 1300], tol: 60, river: false, half: 140, salt: 0, drop: 11, arc: 2200, deck: false, old: false, towers: 120, tall: 30, crown: -1, shrine: 6, shrines: 0.01,
  floors: 1, tiled: 0, huts: 0, quay: 0, tanks: 1, signs: 1, roof: -1, roofs: 0, screens: 0, laundry: 0, weather: '', green: 0, tree: '', water: '', span: -1, spans: 0, canopy: false, wall: 0, rail: false, skyway: false, ...t,
});
// The prop kinds are blocks.ts's (numbers here, as blocks.ts imports this file).
export const THEMES: Theme[] = [
  theme({ id: 'prakashi', name: 'Prakashi', tag: 'the city of light', rings: [1800, 1500, 1300], river: true, deck: true, old: true, towers: 160, crown: 5, shrines: 0.02, laundry: 0.12, screens: 0.2, span: 17, spans: 0.5 }),
  theme({ id: 'indrapuri', name: 'Indrapuri', tag: 'the green capital', rings: [1700, 1400], arc: 3200, towers: 200, tall: 22, crown: 8, shrine: 13, shrines: 0.006, floors: 1.3, tanks: 0.15, signs: 0.2, roof: 8, roofs: 0.55, green: 1, canopy: true }),
  theme({ id: 'saptadweep', name: 'Saptadweep', tag: 'the monsoon city', river: true, drop: 3, deck: true, towers: 260, tall: 40, crown: 14, floors: 1.6, tanks: 0.7, signs: 2, screens: 0.6, laundry: 0.08, weather: 'rain', water: 'canals', span: 17, spans: 0.15, rail: true, skyway: true }),
  theme({ id: 'gulabgarh', name: 'Gulabgarh', tag: 'the pink solar city', land: 'desert', rings: [1400, 1200], arc: 9000, towers: 40, tall: 6, crown: 7, shrine: 13, shrines: 0.012, floors: 0.75, tanks: 0.3, signs: 0.15, roof: 10, roofs: 0.18, water: 'well', wall: 0.6 }),
  theme({ id: 'sutanuti', name: 'Sutanuti', tag: 'the city in fog', river: true, deck: true, towers: 60, tall: 10, crown: 7, floors: 0.9, signs: 1.6, laundry: 0.2, weather: 'fog', span: 17, spans: 0.35 }),
  theme({ id: 'udyanapuri', name: 'Udyanapuri', tag: 'the garden city', rings: [1600, 1300], arc: 5200, towers: 220, tall: 26, crown: 9, shrines: 0.004, floors: 1.2, tanks: 0.2, signs: 0.5, roof: 8, roofs: 0.4, screens: 0.35, green: 0.8, water: 'lakes', rail: true, skyway: true }),
  theme({ id: 'himmarg', name: 'Himmarg', tag: 'the snow road', land: 'mountains', rings: [900, 750], tol: 110, arc: 2600, towers: 0, shrine: 12, shrines: 0.03, floors: 0.55, tanks: 0.1, signs: 0, roof: 11, roofs: 0.5, weather: 'snow', water: 'ice', span: 18, spans: 0.6 }),
  theme({ id: 'kayalpuram', name: 'Kayalpuram', tag: 'the harbour of spices', land: 'shore', late: true, rings: [1000], tol: 72, river: true, half: 170, drop: 2.4, arc: 2600, towers: 0, floors: 0.55, tiled: 0.86, quay: 0.62, tanks: 0.25, signs: 0.25, laundry: 0.14, green: 0.75, tree: 'palm', water: 'canals', span: 17, spans: 0.12 }),
  theme({ id: 'kurinji', name: 'Kurinji', tag: 'the city in the tea', land: 'hills', late: true, rings: [1050, 900], tol: 140, arc: 1700, towers: 0, floors: 0.55, tiled: 0.94, tanks: 0.15, signs: 0.4, laundry: 0.12, weather: 'cloudy', green: 0.85, tree: 'pine', water: 'lakes', span: 17, spans: 0.1 }),
  theme({ id: 'lavanpur', name: 'Lavanpur', tag: 'the white city on the salt', land: 'desert', late: true, rings: [950, 800], tol: 70, salt: 1500, arc: 6000, towers: 0, shrine: 13, shrines: 0.012, floors: 0.45, huts: 0.7, tanks: 0.1, signs: 0, laundry: 0.12, water: 'well', span: 25, spans: 0.6 }),
];
export const themeOf = (c: City) => THEMES.find((t) => t.id === c.kind)!;

export interface City {
  kind: string; // its theme's id
  river: boolean; // false: no river; the arc below is only what its avenues curve about, and lies outside the ring
  name: string;
  x: number; // the middle
  z: number;
  ring: number; // m: radius of the ring road
  level: number; // m: the city's ground and streets
  water: number; // m: the river's surface
  ox: number; // the middle of the river's arc; the city lies outside it, the far bank inside
  oz: number;
  arc: number; // m: radius of the river's centreline about (ox, oz)
  half: number; // m: half the river's width
  beta: number; // angle about (ox, oz) toward the city's middle
  span: number; // radians either side of beta that the river runs, to its barrages
  phase: number; // turns the wander of the city's edge
}

/** What placing a city reads from the fields (no passes or roads yet: those are built around it). */
export interface Probe {
  continent(x: number, z: number): number;
  alpine(x: number, z: number): number;
  arid(x: number, z: number): number;
  tea(x: number, z: number): number;
  base(x: number, z: number): number; // the land's height roads would sit on
}

const NEAR = 1 / 3; // of the ring's radius, from the city's middle to the near bank
export const GHAT = 36; // m of steps from the city's ground down into the river
const BED = 4; // m of water over the riverbed
const SHORE = 90; // m over which the far bank's sand rises to the city's ground
const CHECK = 450; // m beyond the ring that must be land, and level enough, for a city to fit
const FADE = 900; // m beyond the ring over which the land comes back
const OUTSKIRTS = 0.4; // of the ring's radius, over which the city thins out to open land at its edge
const BARRAGE = 250; // m inside the ring the river's barrages stand
/** The barrages' wall: its middle in m past the river's end, its thickness, and its crest in m over the city's ground,
 * low enough for the expressway's ramps to pass over it and too high to drive onto. */
export const DAM = { past: 2, thick: 10, crest: 1 };
export const FRONT = 70; // m from the near bank to the riverfront avenue: the ghats' palaces stand between
export const BLOCK = 150; // m between the avenues that follow the river
export const LANES = 0.054; // radians between the lanes out from the river (~130 m at the riverfront)

const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** An angle wrapped into (-π, π]. */
export const wrap = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/**
 * The cities of this seed, one per theme, each at the first spot, ringing out from the origin, where the whole of it fits
 * on land of its kind, well clear of the coast road and of the cities before it, and not too steep to level (it levels
 * its own ground, to the land's average there or, for a harbour, its lowest); the biggest that fits, else a smaller one. A theme that fits nowhere
 * within reach is left out. `late`: only those that are placed late, well clear of what is `there` by then and only
 * where the land is `free` for r m around.
 */
export function placeCities(seed: number, p: Probe, late?: { there: { x: number; z: number; ring: number }[]; free(x: number, z: number, r: number): boolean }): City[] {
  const out: City[] = [];
  THEMES.forEach((t, n) => {
    if (t.late !== !!late) return;
    const s = n * 1000; // each theme its own rolls; the first keeps Prakashi's
    const turn = rand(seed, s, 0, 90) * Math.PI * 2;
    for (const ring of t.rings) {
      for (let dist = n ? 7000 : 5000; dist <= (n ? 70000 : 40000); dist += late ? 500 : 1000) {
        const count = Math.ceil((2 * Math.PI * dist) / (late ? 700 : 2000)); // m between the spots round each circle: closer for the late ones, which have less room left
        for (let k = 0; k < count; k++) {
          const a = turn + (k * 2 * Math.PI) / count;
          const [x, z] = [Math.cos(a) * dist, Math.sin(a) * dist];
          if (late && !late.free(x, z, ring + REACH)) continue;
          if ([...(late?.there ?? []), ...out].some((o) => Math.hypot(o.x - x, o.z - z) < o.ring + ring + 2 * FADE + 2500 + 1.5 * t.salt)) continue;
          const level = fit(p, x, z, ring, t);
          if (level === null) continue;
          const toward = rand(seed, s + k, dist, 91) * Math.PI * 2; // the river's side of the city
          // With no river the arc passes just outside the ring, and only gives the avenues their curve.
          const [half, span0] = t.river ? [t.half, -1] : [0, 0];
          const off = t.river ? NEAR * ring + half + t.arc : ring + 40 + t.arc;
          const [ox, oz] = [x + Math.cos(toward) * off, z + Math.sin(toward) * off];
          const reach = ring - BARRAGE;
          const span = span0 < 0 ? Math.acos((off * off + t.arc * t.arc - reach * reach) / (2 * off * t.arc)) : 0;
          const phase = rand(seed, s + k, dist, 92) * Math.PI * 2;
          out.push({ kind: t.id, river: t.river, name: t.name, x, z, ring, level, water: level - t.drop, ox, oz, arc: t.arc, half, beta: toward + Math.PI, span, phase });
          return;
        }
      }
    }
  });
  return out;
}

/** The level a city of radius `ring` at (x, z) would have, or null if it does not fit there. */
function fit(p: Probe, x: number, z: number, ring: number, t: Theme): number | null {
  const heights: number[] = [];
  const round = (r: number) => Array.from({ length: r ? 12 : 1 }, (_, k): [number, number] => [x + Math.cos((k * Math.PI) / 6) * r, z + Math.sin((k * Math.PI) / 6) * r]);
  // Near enough to the sea to be a harbour, and not so near that the land it levels runs into it.
  if (t.land === 'shore' && (!round(ring + 1600).some(([a, b]) => p.continent(a, b) < 0) || round(ring + REACH).some(([a, b]) => p.continent(a, b) < 0.02))) return null;
  if (t.land === 'hills' && round(ring + 700).filter(([a, b]) => p.tea(a, b) > 0.5).length < 3) return null;
  for (const r of [0, ring / 2, ring, ring + CHECK, ...(t.salt ? [ring + t.salt, 1.4 * (ring + t.salt) + 400] : [])]) {
    for (const [sx, sz] of round(r)) {
      const [alpine, arid] = [p.alpine(sx, sz), p.arid(sx, sz)];
      if (p.continent(sx, sz) < 0.12) return null;
      if (t.land === 'mountains' ? alpine < 0.6 : alpine > (t.land === 'hills' ? 0.8 : 0.25)) return null;
      if (t.land === 'desert' ? arid < 0.6 : arid > 0.35) return null;
      heights.push(p.base(sx, sz));
    }
  }
  // A harbour lies as low as the lowest land about it; the others at the middle of theirs.
  const level = t.land === 'shore' ? Math.max(8, Math.min(...heights) - 4) : heights.reduce((a, b) => a + b, 0) / heights.length;
  return (t.land === 'shore' ? level <= 35 : level >= 15) && heights.every((h) => Math.abs(h - level) <= t.tol) ? level : null;
}

/** The city (x, z) is in or near: within `reach` m of its ring. Cities stand kilometres apart, so at most one. */
export function cityNear(cities: City[], x: number, z: number, reach: number): City | null {
  for (const c of cities) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.ring + reach) ** 2) return c; // not hypot: every sample of the ground asks
  return null;
}
/** As far out as a city changes the land. */
export const REACH = FADE + 50;

/** + outside the ring, - inside, in units of continentalness (0.03 is 300 m): roads treat the inside as they do the sea. */
export const cityGap = (c: City, x: number, z: number) => (Math.hypot(x - c.x, z - c.z) - c.ring) * 1e-4;

/** m from the river's centreline (+ toward the city), and m along it past the nearer barrage (- within the river). */
export function riverAt(c: City, x: number, z: number, out: { across: number; past: number }) {
  out.across = Math.hypot(x - c.ox, z - c.oz) - c.arc;
  out.past = (Math.abs(wrap(Math.atan2(z - c.oz, x - c.ox) - c.beta)) - c.span) * c.arc;
  return out;
}

const at = { across: 0, past: 0 };

/** Is (x, z) on the river (water at least 1 m deep), where a car would sink? */
export function inRiver(c: City, x: number, z: number): boolean {
  if (!c.river) return false;
  riverAt(c, x, z, at);
  return at.past < 0 && at.across > -c.half && at.across < c.half - GHAT + 3;
}

/** Is (x, z) on the steps down to the city's river? */
export function onGhats(c: City, x: number, z: number): boolean {
  if (!c.river) return false;
  riverAt(c, x, z, at);
  return at.past < 0 && at.across > c.half - GHAT && at.across < c.half;
}

/**
 * 0–1: how built up the city is at (x, z). Full in its middle and along the ghats (the old city), it thins out and comes
 * down over its outskirts to open land before the ring, along an edge that wanders in and out rather than a circle.
 * Nothing is built on the river or across it: the far bank stays open land, as Kashi's does.
 */
export function urban(c: City, x: number, z: number): number {
  const d = Math.hypot(x - c.x, z - c.z);
  if (d >= c.ring) return 0;
  riverAt(c, x, z, at);
  if (c.river && at.across < c.half) return 0;
  const t = Math.atan2(z - c.z, x - c.x);
  const edge = c.ring * (0.84 + 0.07 * Math.sin(3 * t + c.phase) + 0.05 * Math.sin(5 * t + 2.3 * c.phase) + 0.03 * Math.sin(9 * t + 4.1 * c.phase));
  const old = c.river && at.past < 0 ? (1 - ss(250, 600, at.across - c.half)) * (1 - ss(edge - 0.5 * OUTSKIRTS * c.ring, edge, d)) : 0;
  return Math.max(1 - ss(edge - OUTSKIRTS * c.ring, edge, d), old);
}

/** 0–1: how far the city has levelled the land at (x, z): all of it within the ring, none FADE m beyond. */
export const cityFade = (c: City, x: number, z: number) => 1 - ss(c.ring + 40, c.ring + FADE, Math.hypot(x - c.x, z - c.z));

/** The ground at (x, z), given the land's height `h` there: the city's (its river's channel, its waters' basins) within the ring, back to the land over FADE m beyond it. */
export function cityGround(c: City, x: number, z: number, h: number): number {
  const k = cityFade(c, x, z);
  return k > 0 ? h + (riverGround(c, x, z) - basin(c, x, z) - h) * k : h;
}

/**
 * The numbers the streets are laid by (roads.ts), which the waters keep clear of: the city's middle from the centre of
 * its arc, the first avenue's radius (the rest follow every BLOCK m), and the angle between its lanes.
 */
export function plan(c: City) {
  const oc = Math.hypot(c.x - c.ox, c.z - c.oz);
  return { oc, rho0: c.arc + c.half + FRONT, gap: c.river ? LANES : 130 / oc };
}

/** The avenue, counted out from the first, that the railway on stilts runs along: a wide one near the middle. -1 for none. */
export function viaduct(c: City) {
  const { oc, rho0 } = plan(c);
  return themeOf(c).rail ? 2 * Math.round((oc - rho0) / BLOCK / 2) : -1;
}

/**
 * Water in a city off its river: a canal beside a lane, a lake, a frozen lake, a stepwell. A box with rounded corners
 * in the frame of a line out from the arc's centre: `u` m out along the line, `v` m to its side.
 */
export interface Water {
  kind: 'canal' | 'lake' | 'ice' | 'well';
  cos: number; // the line's direction
  sin: number;
  u: number; // the box's middle
  v: number;
  hu: number; // half its length along the line
  hv: number; // half its width
  round: number; // radius of its corners
  bank: number; // m in from its edge over which the ground falls to its bed
  bed: number; // m its bed lies below the city's level
  top: number; // m its surface lies below the city's level
}

const made = new WeakMap<City, Water[]>();
/** City c's waters: decided from the street plan alone, so the land, the streets, the buildings and the map agree. */
export function waters(c: City): Water[] {
  let w = made.get(c);
  if (!w) made.set(c, (w = makeWaters(c)));
  return w;
}

function makeWaters(c: City): Water[] {
  const t = themeOf(c);
  if (!t.water) return [];
  const { oc, rho0, gap } = plan(c);
  const at = (a: number, rho: number): [number, number] => [c.ox + Math.cos(c.beta + a) * rho, c.oz + Math.sin(c.beta + a) * rho];
  const out = (a: number, rho: number) => Math.hypot(at(a, rho)[0] - c.x, at(a, rho)[1] - c.z); // m from the city's middle
  const box = (kind: Water['kind'], a: number, w: Omit<Water, 'kind' | 'cos' | 'sin'>): Water => ({ kind, cos: Math.cos(c.beta + a), sin: Math.sin(c.beta + a), ...w });
  if (t.water === 'canals') {
    // Beside every other lane, from behind the riverfront avenue as far out as the city is dense: the lane runs along
    // the water, towers stand across it, and each avenue crosses on its own causeway (the land is carved to roads).
    const psi = Math.acos(Math.max(-1, Math.min(1, (oc * oc + rho0 * rho0 - c.ring * c.ring) / (2 * oc * rho0))));
    const list: Water[] = [];
    for (let k = -31; k <= 31; k += 2) {
      const a = k * gap;
      if (Math.abs(a) > psi - 0.02) continue;
      const u0 = rho0 + 24;
      let u1 = u0;
      while (out(a, u1 + 20) < c.ring - 150 && urban(c, ...at(a + 24 / u1, u1 + 20)) > 0.35) u1 += 20;
      if (u1 - u0 >= 160) list.push(box('canal', a, { u: (u0 + u1) / 2, v: 24, hu: (u1 - u0) / 2, hv: 12, round: 2, bank: 2.5, bed: t.drop + 2.5, top: t.drop }));
    }
    return list;
  }
  if (t.water === 'well') {
    // A stepwell in the middle of a block near the city's middle: a square pit, stepped down to its water.
    const m = Math.round((oc - rho0) / BLOCK - 0.5);
    const u = rho0 + (m + 0.5) * BLOCK;
    return [box('well', 1.5 * gap, { u, v: 0, hu: 26, hv: 26, round: 0, bank: 20, bed: 9, top: 7.5 })];
  }
  // Lakes (frozen, up high): each in a strip between two lanes where no avenue crosses, out where the city has thinned
  // to open land; the longest such stretches, a few strips apart.
  const [count, least, most] = t.water === 'ice' ? [1, 130, 280] : [3, 200, 420];
  const reach = Math.floor(Math.asin(Math.min(1, c.ring / oc)) / gap) - 1;
  const runs: { a: number; u0: number; u1: number; k: number }[] = [];
  for (let k = -reach; k < reach; k++) {
    const a = (k + 0.5) * gap;
    let start = NaN;
    for (let rho = oc - c.ring; rho <= oc + c.ring + 20; rho += 20) {
      const free = out(a, rho) < c.ring - 70 && urban(c, ...at(a, rho)) < 0.04;
      if (free && Number.isNaN(start)) start = rho;
      if (!free && !Number.isNaN(start)) {
        if (rho - 20 - start >= least) runs.push({ a, u0: start, u1: rho - 20, k });
        start = NaN;
      }
    }
  }
  runs.sort((p, q) => q.u1 - q.u0 - (p.u1 - p.u0));
  const taken: number[] = [];
  const lakes: Water[] = [];
  for (const r of runs) {
    if (lakes.length >= count || taken.some((k) => Math.abs(k - r.k) < 3)) continue;
    const hu = Math.min(most, r.u1 - r.u0) / 2;
    const u = (r.u0 + r.u1) / 2;
    const hv = (gap * (u - hu)) / 2 - 26; // the lanes either side stand 26 m clear at its narrow end
    if (hv < 22) continue;
    taken.push(r.k);
    lakes.push(box(t.water === 'ice' ? 'ice' : 'lake', r.a, { u, v: 0, hu, hv, round: hv, bank: t.water === 'ice' ? 6 : 12, bed: t.water === 'ice' ? 1.2 : 3, top: t.water === 'ice' ? 0.5 : 0.8 }));
  }
  return lakes;
}

/** m that (x, z) is inside water w's edge; negative outside it. */
export function within(c: City, w: Water, x: number, z: number): number {
  const [dx, dz] = [x - c.ox, z - c.oz];
  const qu = Math.abs(dx * w.cos + dz * w.sin - w.u) - (w.hu - w.round);
  const qv = Math.abs(dz * w.cos - dx * w.sin - w.v) - (w.hv - w.round);
  return w.round - Math.hypot(Math.max(qu, 0), Math.max(qv, 0)) - Math.min(Math.max(qu, qv), 0);
}

/** m the ground lies below the city's level at (x, z) for its waters' basins: a well's falls evenly, in steps; the others' by a bank. */
function basin(c: City, x: number, z: number): number {
  let low = 0;
  for (const w of waters(c)) {
    const d = within(c, w, x, z);
    // (A well's ground lies a little under its drawn steps, so the land's coarser grid never pokes through them.)
    if (d > 0) low = Math.max(low, w.kind === 'well' ? w.bed * Math.min(1, d / w.bank) + Math.min(0.45, d * 0.5) : w.bed * ss(0, w.bank, d));
  }
  return low;
}

/** The water (x, z) is on, a metre or more in from its edge; null on dry land (the river is not one of these). */
export function waterAt(c: City, x: number, z: number): Water | null {
  for (const w of waters(c)) if (within(c, w, x, z) > 1) return w;
  return null;
}

/** Is a car at (x, z), its middle at height y, under water: in the river, a canal, a lake or a well? (Ice holds it.) */
export function sunk(c: City, x: number, z: number, y: number): boolean {
  if (y < c.water - 0.2 && inRiver(c, x, z)) return true;
  for (const w of waters(c)) if (w.kind !== 'ice' && y < c.level - w.top - 0.2 && within(c, w, x, z) > 0) return true;
  return false;
}

/** The city's ground: its level, or the river's channel: ghats down from the city, the bed, shallows, the far bank's sand. */
function riverGround(c: City, x: number, z: number): number {
  if (!c.river) return c.level;
  riverAt(c, x, z, at);
  const { across, past } = at;
  if (across > c.half || across < -c.half - SHORE || past > 12) return c.level;
  const bed = c.water - BED;
  let g: number;
  if (across > c.half - GHAT) g = c.water - 1 + ((c.level - c.water + 1) * (across - c.half + GHAT)) / GHAT;
  else if (across > -c.half + 30) g = bed;
  else if (across > -c.half) g = bed + (c.water + 0.5 - bed) * ss(-c.half + 30, -c.half, across);
  else g = c.water + 0.5 + (c.level - c.water - 0.5) * ss(-c.half, -c.half - SHORE, across);
  return past > 0 ? g + (c.level - g) * ss(0, 12, past) : g; // the channel closes at the barrage
}

/** 0–1: how much of the city is at (x, z): 1 inside the ring, fading out over 40 m beyond it. */
