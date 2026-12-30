// Draws map tiles off the main thread: land and sea, then roads, on an OffscreenCanvas. The cafés and stations on a
// tile go back as points, so the main thread can badge them at a constant size, and its farms by name.
import { riverAt, themeOf, urban, waterAt } from './world/cities.ts';
import { COAST_C, type Sample, newSample, smoothstep } from './world/fields.ts';
import { regionsIn } from './world/places.ts';
import { type PoiKind, isStop } from './world/pois.ts';
import { ROAD_HALF } from './world/roads.ts';
import { PAINTS } from './world/wonderland.ts';
import { type World, makeWorld } from './world/world.ts';

/** A tile to draw: world corner (x0, z0), `m` metres per pixel, `px` pixels a side, the coast traced every `step` m. */
export interface MapJob {
  seed: number;
  key: string;
  x0: number;
  z0: number;
  m: number;
  px: number;
  step: number;
  farms: boolean; // name the farms on it (close in only: finding them costs)
}

export interface MapTile {
  key: string;
  bitmap: ImageBitmap;
  places: { kind: PoiKind; x: number; z: number }[];
  regions: { name: string; x: number; z: number }[]; // region names whose centre is on this tile
  farms: { name: string; x: number; z: number }[]; // farms whose middle is on this tile
}

const DEEP = [28, 64, 92];
const SHALLOW = [74, 140, 160];
const SAND = [214, 196, 152];
const LOW = [130, 160, 96];
const HIGH = [176, 168, 120];
const ALPINE = [128, 138, 116];
const SNOW = [236, 238, 242];
const DESERT = [222, 182, 126];
const PAVING = [150, 140, 128]; // a city
const RIVER = [26, 34, 44];
const LAKE = [70, 134, 158]; // country rivers and lakes
const JUNGLE = [46, 104, 62];
const GLACIER = [206, 228, 240];
const ICE = [214, 230, 238]; // a frozen lake
const SALT = [240, 236, 228]; // a salt flat
const LAGOON = [122, 204, 200]; // the shallows about a landscape in the sea
const PAD = 120; // m of roads beyond the tile: strokes run on across its edge, and POIs see junctions out there
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
/** A landscape's colours as the map has them: a shade lighter than its ground. */
const PAINTED = PAINTS.map(({ ground }) => ground.map((v) => Math.min(245, 280 * v ** 0.45)));

let world: World | null = null;

self.onmessage = (e: MessageEvent<MapJob>) => {
  const { seed, key, x0, z0, m, px, step } = e.data;
  world ??= makeWorld(seed);
  const size = px * m;
  const canvas = new OffscreenCanvas(px, px);
  const g = canvas.getContext('2d')!;

  // Land and sea, one sample per 2×2 pixels, scaled up smoothly: coloured by the kind of country (mountains, snow up
  // high, desert) and hill-shaded from the north-west, so ranges read at a glance. One extra row and column of
  // heights lets each pixel shade against its neighbours.
  const n = px / 2;
  const s: Sample = newSample();
  const city = world.fields.cityAt(x0 + size / 2, z0 + size / 2, size); // the one this tile may show
  const river = { across: 0, past: 0 };
  const heights = new Float32Array((n + 1) * (n + 1));
  const colours: number[][] = [];
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      world.fields.sample(x0 + (i - 0.5) * 2 * m, z0 + (j - 0.5) * 2 * m, s);
      const land = s.c < 0 ? 0 : s.ice > 0.5 ? s.top : s.smooth + s.detail + s.peak;
      const h = s.own ? Math.max(0, land + (s.lift - land) * s.own) : land;
      heights[j * (n + 1) + i] = h;
      if (i === 0 || j === 0) continue;
      let rgb = s.c < 0 ? mix(SHALLOW, DEEP, Math.min(1, -s.c * 6)) : s.c < COAST_C * 0.4 ? SAND : mix(LOW, HIGH, Math.min(1, s.c * 1.5));
      if (s.c >= 0) rgb = mix(mix(mix(rgb, ALPINE, s.alpine), DESERT, s.arid), SNOW, smoothstep(430, 520, h));
      if (s.c >= 0) {
        rgb = mix(rgb, SALT, 1 - smoothstep(-40 - m, m, s.salt));
        rgb = mix(rgb, JUNGLE, s.jungle * 0.85);
        rgb = mix(rgb, GLACIER, s.ice);
        if (s.tint) rgb = mix(rgb, PAINTED[s.paint], 0.8 * s.tint);
        if (Math.min(s.bank, s.tarn) < Math.max(1, m * 0.9)) rgb = LAKE; // a river at least a pixel or two wide, however far out the map is
      } else if (s.own) rgb = mix(rgb, LAGOON, s.own * smoothstep(-9, -0.5, s.lift));
      // A city: paved where it is built up (open land in its outskirts and across the river), sand down to its river,
      // the river dark; the later cities' lagoon and lakes are open water like any other.
      const [wx, wz] = [x0 + (i - 0.5) * 2 * m, z0 + (j - 0.5) * 2 * m];
      if (city && Math.hypot(wx - city.x, wz - city.z) < city.ring + 20) {
        const water = waterAt(city, wx, wz);
        const wet = themeOf(city).late ? LAKE : RIVER;
        if (water) rgb = water.kind === 'ice' ? ICE : wet;
        else if (h < city.water) rgb = wet;
        else if (h < city.level - 0.5) rgb = riverAt(city, wx, wz, river).across < 0 ? SAND : PAVING;
        else rgb = mix(rgb, PAVING, smoothstep(0.15, 0.4, urban(city, wx, wz)));
      }
      colours[(j - 1) * n + i - 1] = rgb;
    }
  }
  const img = new ImageData(n, n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const h = heights[(j + 1) * (n + 1) + i + 1];
      const slope = (h - heights[j * (n + 1) + i]) / (2 * m * Math.SQRT2); // up toward the south-east
      const shade = Math.min(1.25, Math.max(0.6, 1 + slope * 1.6));
      const rgb = colours[j * n + i];
      img.data.set([rgb[0] * shade, rgb[1] * shade, rgb[2] * shade, 255], (j * n + i) * 4);
    }
  }
  const small = new OffscreenCanvas(n, n);
  small.getContext('2d')!.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(small, 0, 0, px, px);

  // Roads: local ones first, then highways (wider, warm yellow), the coast road, race circuits (red) on top.
  const { roads, pois } = world.mapData(x0 - PAD, z0 - PAD, x0 + size + PAD, z0 + size + PAD, step);
  const dpr = px / 256;
  const brim = { salt: Infinity, pan: 0 };
  g.lineCap = g.lineJoin = 'round';
  for (const [tier, colour, width] of [[0, '#eee8da', 2.2], [1, '#f2cf72', 3.4], [2, '#fff6e2', 3.4], [3, '#ff5d6c', 3.4]] as const) {
    g.strokeStyle = colour;
    g.lineWidth = width * dpr;
    g.beginPath();
    for (const r of roads) {
      if (r.tube) continue;
      if ((r.loop ? 3 : r.coast ? 2 : r.half > ROAD_HALF ? 1 : 0) !== tier) continue;
      r.x.forEach((x, k) => (k ? g.lineTo : g.moveTo).call(g, (x - x0) / m, (r.z[k] - z0) / m));
    }
    g.stroke();
    if (tier) continue;
    // Local roads would not show on the white of a salt flat: there they are brown.
    g.strokeStyle = '#a99a80';
    g.beginPath();
    for (const r of roads) {
      if (r.tube || r.loop || r.coast || r.half > ROAD_HALF) continue;
      for (let k = 1; k < r.x.length; k++) {
        if (world.fields.pans.at(r.x[k], r.z[k], brim).salt > 0) continue;
        g.moveTo((r.x[k - 1] - x0) / m, (r.z[k - 1] - z0) / m);
        g.lineTo((r.x[k] - x0) / m, (r.z[k] - z0) / m);
      }
    }
    g.stroke();
  }

  // The tunnels under the sea, dashed.
  g.strokeStyle = '#bff3f0';
  g.lineWidth = 2.6 * dpr;
  g.setLineDash([5 * dpr, 4.5 * dpr]);
  g.beginPath();
  for (const r of roads) if (r.tube) r.x.forEach((x, k) => (k ? g.lineTo : g.moveTo).call(g, (x - x0) / m, (r.z[k] - z0) / m));
  g.stroke();
  g.setLineDash([]);

  // The railway: a dark line, broken by white.
  const rail = world.railway;
  if (rail) {
    const at = world.rails!.inBox(x0 - PAD, z0 - PAD, x0 + size + PAD, z0 + size + PAD).sort((a, b) => a - b);
    for (const [colour, width, dash] of [['#4a4640', 2.6, []], ['#f7f2e6', 1.2, [5 * dpr, 5 * dpr]]] as const) {
      g.strokeStyle = colour;
      g.lineWidth = width * dpr;
      g.setLineDash([...dash]);
      g.beginPath();
      at.forEach((k, n) => (n && at[n - 1] === k - 1 ? g.lineTo : g.moveTo).call(g, (rail.x[k] - x0) / m, (rail.z[k] - z0) / m));
      g.stroke();
    }
    g.setLineDash([]);
  }

  // Each café and station belongs to the one tile it stands in.
  const places = pois
    .filter((p) => p.kind !== 'hoarding' && !isStop(p.kind) && p.x >= x0 && p.x < x0 + size && p.z >= z0 && p.z < z0 + size)
    .map(({ kind, x, z }) => ({ kind, x, z }));
  const regions = regionsIn(world.fields, x0, z0, x0 + size, z0 + size);
  const farms = e.data.farms ? world.farms(x0, z0, x0 + size, z0 + size) : [];
  const bitmap = canvas.transferToImageBitmap();
  (self as unknown as Worker).postMessage({ key, bitmap, places, regions, farms } satisfies MapTile, [bitmap]);
};
