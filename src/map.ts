// The map (M): sea, land, roads, paperboxd cafés and petrol stations, the cities, the farms, your pins and the GPS's
// route. Workers draw it in tiles that are kept as bitmaps, so dragging and zooming only move pictures around.
// Around it: a panel of places on the left (the cities and the landscapes by each, the nearest of each kind of country, your pins; a drawer on a
// narrow screen), zoom and back-to-the-car buttons, and a card for the point last clicked with what can be done there:
// route to it, jump to it, pin it. Drag pans; the wheel, a pinch, + and - zoom; the arrows pan; 0 goes back to the car.
// Pins are stickynotes sticky notes in its four highlighter colours, kept in this browser.
// While the map is up the drive waits, unless autodrive is on: then the car's marker moves along (see main.ts).
import type { MapJob, MapTile } from './mapworker.ts';
import { dayKey, dayOf } from './progress.ts';
import { lineOf, places as found } from './journal.ts';
import type { Drive } from './today.ts';
import { type Stamp, stamps } from './travel.ts';
import { themeOf } from './world/cities.ts';
import { airportStart } from './world/airport.ts';
import { launchStart } from './world/launch.ts';
import { CORN_HALF } from './world/corn.ts';
import { type Site, circuit, trackStart } from './world/tracks.ts';
import { BIOMES, type Biome, SIGHTS, biomeAt, findPlace, findSight, isleStart, regionAt, roadNear, skywayStart, wonderStart } from './world/places.ts';
import type { World } from './world/world.ts';

const COUNTRY: Record<Exclude<Biome, 'sea'>, string> = { coast: 'Coast', country: 'Countryside', rainforest: 'Rainforest', mountains: 'Mountains', desert: 'Desert' };

const ZOOMS = [3, 6, 12, 24, 48]; // metres per screen pixel; each level doubles, so a coarser tile can stand in
const FARM_ZOOM = 12; // metres per screen pixel: the farms are named from here in
const TILE = 256; // screen pixels a side
const KEEP = matchMedia('(any-pointer: fine)').matches ? 120 : 40; // tiles kept, up to 1 MB each on a high-density screen; fewer on a phone
const SEA = '#4a8ca0';
const HALO = 'rgba(12, 14, 18, 0.72)'; // behind whatever is written or drawn over the map
const STAR = 20; // px above a place that its star stands if it has been found: clear of its name or badge
const CITY = '#ffe2a8'; // the cities' names: lamplight
// The stickynotes extension's highlighter swatches.
const INKS = { yellow: '#f2d14b', pink: '#ef8fb7', blue: '#86b6ea', green: '#93cf8c' };
type Ink = keyof typeof INKS;
type Road = { x: number; z: number; yaw: number }; // a spot in a road's right lane, facing along it
type Pin = Road & { ink: Ink };

/** A point picked on the map: what to call it, and what can be done there. */
interface Pick {
  x: number;
  z: number;
  title: string;
  note: string;
  road: Road | null; // the road there, to route to, jump to and pin; none in the sea or far from any road
  place?: string; // jumping there starts at this place (a city's own start, the start of today's drive) rather than on that road
  pin?: Pin; // it is this pin
}

export interface MapActions {
  /** Start the drive again elsewhere: `place=<city>` or `at=x,z,yaw`. */
  travel(where: string): void;
  /** Set the GPS's destination, or clear it. */
  routeTo(to: { x: number; z: number } | null): void;
  /** Switch autodrive on or off. */
  toggleAuto(): void;
  /** Put up the journal, over the map. */
  journal(): void;
}

/** localStorage, which can be missing or full (private windows): then pins last the visit. */
function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '') ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // not kept
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  if (e instanceof HTMLButtonElement) e.type = 'button';
  return e;
}

/** A distance in words: 850 m, 3.2 km, 21 km. */
const span = (m: number) => (m < 950 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : m < 9950 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000)} km`);
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Map badges by place kind: fill, letters, and what the legend calls it. */
const BADGES = { cafe: ['#15171c', 'pb', 'café'], bookstore: ['#2f5d46', 'bk', 'books'], station: ['#1f8a83', 'F', 'fuel'], track: ['#d62828', 'RT', 'track'], airport: ['#3f5f8a', 'A', 'airport'], launch: ['#14161c', '↑', 'launch site'] } as const;

/** What the travel log calls its stamps: one, several. */
const STAMPS: Record<Stamp['kind'], [string, string]> = {
  today: ['Day’s drive', 'days’ drives'], waterfall: ['Waterfall', 'waterfalls'], pass: ['Mountain pass', 'passes'], city: ['City', 'cities'],
  cafe: ['Café', 'cafés'], lake: ['Lake', 'lakes'], glacier: ['Glacier', 'glaciers'], airport: ['Airport', 'airport'], launch: ['Launch site', 'launch site'],
  balloons: ['Balloons at dawn', 'balloons'], train: ['Beat the train', 'trains beaten'], fair: ['Village fair', 'fairs'],
  island: ['Island', 'islands'], tunnel: ['Undersea tunnel', 'tunnels'], skyway: ['Skyway', 'skyways'], landscape: ['Landscape', 'landscapes'], landmark: ['Landmark', 'landmarks'],
  salt: ['Salt flat', 'salt flats'], space: ['Out in space', 'worlds in space'],
};

export function createMap(world: World, actions: MapActions, today: Drive | null) {
  // The interface's own colours (index.html), for what is drawn on the canvas.
  const token = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  const [INK, ROUTE, ACCENT, CAR] = [token('--ink', '#f3efe6'), token('--route', '#3b82f6'), token('--fuel', '#e9c46a'), token('--low', '#e76f51')];
  const coarse = matchMedia('(pointer: coarse)').matches;

  const root = document.body.appendChild(el('div'));
  root.id = 'mapui';
  root.hidden = true;
  root.tabIndex = -1;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Map');
  root.innerHTML =
    '<canvas id="map" role="img" aria-label="The world around you: roads, cities, farms, cafés, fuel and your pins"></canvas>' +
    '<aside class="side" aria-label="Places">' +
    '<header><h2>Map</h2><button type="button" class="auto" aria-pressed="false" title="Autodrive (Q)">Autodrive</button></header>' +
    '<p class="state"></p>' +
    '<div class="scroll">' +
    '<section class="going" hidden><h3>Route</h3><p><span class="left"></span><button type="button" class="chip clear">Clear</button></p></section>' +
    '<section class="today" hidden><h3>Today’s drive</h3><ul class="rows"></ul></section>' +
    '<section><h3>Cities</h3><ul class="rows cities"></ul></section>' +
    '<section class="sights"><h3>Landscapes</h3></section>' +
    '<section><h3>Islands and sky roads</h3><ul class="rows wonders"></ul></section>' +
    '<section><h3>Tracks, airport and launch site</h3><ul class="rows tracks"></ul></section>' +
    '<section><h3>Nearest</h3><div class="chips"></div></section>' +
    '<section class="log"><h3>Travel log</h3><p></p><ul class="rows"></ul><div class="chips"><button type="button" class="chip diary" title="Every place found, and what the cities have told you (J)">Open the journal</button></div></section>' +
    '<section><h3>Your pins</h3><div class="inks" role="group" aria-label="Colour of new pins"></div><ul class="rows pins"></ul><p class="empty"></p></section>' +
    '</div>' +
    '<footer><ul class="legend"></ul><p class="hint"></p></footer>' +
    '</aside>' +
    '<button type="button" class="drawer" aria-expanded="false">Places</button>' +
    '<button type="button" class="shut" aria-label="Close the map" title="Close (M)">✕</button>' +
    '<div class="zoom"><button type="button" class="in" aria-label="Zoom in" title="Zoom in (+)">+</button><button type="button" class="out" aria-label="Zoom out" title="Zoom out (-)">−</button>' +
    '<button type="button" class="home" aria-label="Back to the car" title="Back to the car (0)"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="10" cy="10" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="10" cy="10" r="1.8" fill="currentColor"/><path d="M10 1v3.5M10 15.5V19M1 10h3.5M15.5 10H19" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button></div>' +
    '<div class="pop" hidden><h3></h3><p class="note"></p><div class="acts"></div></div>';
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector(selector) as T;
  const canvas = $<HTMLCanvasElement>('#map');
  const side = $('.side');
  const pop = $('.pop');
  $('.hint').textContent = coarse ? 'Tap the map to route, jump or pin there. Drag to move, pinch to zoom.' : 'Click the map to route, jump or pin there. Drag to move, scroll to zoom.';
  $('.empty').textContent = `No pins yet. ${coarse ? 'Tap' : 'Click'} a road, then Pin it, to keep a spot you love.`;
  for (const [fill, letters, name] of Object.values(BADGES)) {
    const item = $('.legend').appendChild(el('li'));
    item.appendChild(el('i', '', letters)).style.background = fill;
    item.append(name);
  }
  const star = $('.legend').appendChild(el('li'));
  star.appendChild(el('b', '', '★')).style.color = ACCENT;
  star.append('found');
  $('.diary').addEventListener('click', () => actions.journal());

  const pins = load<Pin[]>('puzzlecafe.pins', []).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.yaw) && p.ink in INKS);
  let ink = load<Ink>('puzzlecafe.ink', 'yellow');
  if (!(ink in INKS)) ink = 'yellow';
  const g = canvas.getContext('2d')!;
  const tiles = new Map<string, MapTile>(); // least recently drawn first
  const asked = new Set<string>();
  const idle: Worker[] = [];
  let hired = false;
  let zoom = 1;
  let cx = 0; // world point at the middle of the map that shows
  let cz = 0;
  let car = { x: 0, z: 0, yaw: 0 };
  let auto = false;
  let path: [number, number][] = []; // the GPS's route, as drawn: along the roads
  let picked: Pick | null = null;
  let farms: MapTile['farms'] = []; // on the tiles last drawn, for clicks
  let been: Stamp[] = []; // the places found, as the log stood when the map opened
  let listed = { x: NaN, z: NaN }; // where the car was when the panel's distances were last written

  // The panel is docked over the map's left on a wide screen, and a drawer on a narrow one.
  const wide = matchMedia('(min-width: 901px)');
  /** Screen px the docked panel covers. */
  const inset = () => (wide.matches ? side.offsetWidth : 0);
  /** The middle of the map that shows, in screen px. */
  const mid = (): [number, number] => [(innerWidth + inset()) / 2, innerHeight / 2];
  const toWorld = (sx: number, sy: number): [number, number] => [cx + (sx - mid()[0]) * ZOOMS[zoom], cz + (sy - mid()[1]) * ZOOMS[zoom]];
  const toScreen = (x: number, z: number): [number, number] => [mid()[0] + (x - cx) / ZOOMS[zoom], mid()[1] + (z - cz) / ZOOMS[zoom]];
  const far = (x: number, z: number) => span(Math.hypot(x - car.x, z - car.z));
  const nameAt = (x: number, z: number) => regionAt(world.fields, x, z).name;

  function drawer(open: boolean) {
    root.classList.toggle('drawer-open', open);
    side.inert = !wide.matches && !open; // off screen: out of the tab order too
    $('.drawer').setAttribute('aria-expanded', String(open));
  }
  $('.drawer').addEventListener('click', () => drawer(!root.classList.contains('drawer-open')));
  wide.addEventListener('change', () => {
    drawer(false);
    draw();
  });

  // ---------- the panel

  /** A row of the panel: a name, a line under it, how far it is; `swatch`: a sticky note's colour before the name. */
  function row(name: string, tag: string, onClick: () => void, swatch = '') {
    const li = el('li');
    const b = li.appendChild(el('button', 'row'));
    const title = b.appendChild(el('span', 'name', name));
    if (swatch) {
      const note = el('i');
      note.style.background = swatch;
      title.prepend(note);
    }
    const away = b.appendChild(el('span', 'far'));
    if (tag) b.appendChild(el('span', 'tag', tag));
    b.addEventListener('click', onClick);
    return { li, away };
  }

  /** Show `pick` in the middle of the map, at zoom `level` or closer, with its card. */
  function goTo(pick: Pick, level = zoom) {
    zoom = Math.min(zoom, level);
    [cx, cz] = [pick.x, pick.z];
    drawer(false);
    show(pick);
  }

  /** Today's drive, and the travel log's latest: as they stand when the map opens. */
  let logRows: { s: { x: number; z: number }; away: HTMLElement }[] = [];
  const stampTag = (s: Stamp) => `${STAMPS[s.kind]?.[0] ?? 'Stamp'} · ${dayOf(s.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
  const stampPick = (s: Stamp): Pick => ({ x: s.x, z: s.z, title: s.name, note: `${lineOf(world, s)}\n${stampTag(s)} · ${far(s.x, s.z)} away`, road: roadNear(world, s.x, s.z) });
  function listLog() {
    const log = stamps();
    been = found(world);
    const rows = log.slice(-8).reverse().map((s) => ({ s, ...row(s.name, stampTag(s), () => goTo(stampPick(s), 2)) }));
    $('.log .rows').replaceChildren(...rows.map((r) => r.li));
    const count = Object.entries(STAMPS).map(([kind, [, many]]) => [log.filter((s) => s.kind === kind).length, many] as const).filter(([n]) => n > 0);
    $('.log p').textContent = count.length ? count.map(([n, many]) => `${many[0].toUpperCase()}${many.slice(1)} ${n}`).join(' · ') : 'Waterfalls, passes and cities you drive to are stamped here, and cafés you stop at.';
    logRows = rows;
    if (!today) return;
    const done = log.some((s) => s.kind === 'today' && s.day === dayKey(new Date()));
    const tag = done ? 'Done. A new one tomorrow.' : `${span(today.m)}, the same for everyone`;
    const r = row(today.name, tag, () => goTo({ x: today.to.x, z: today.to.z, title: today.name, note: `Today’s drive · ${far(today.to.x, today.to.z)} away`, road: today.to, place: 'today' }, 3));
    $('.today .rows').replaceChildren(r.li);
    $('.today').hidden = false;
    logRows.push({ s: today.to, away: r.away });
  }

  const cityRows = world.fields.cities.map((c) => {
    const tag = capital(themeOf(c).tag);
    const r = row(c.name, tag, () => {
      const road = roadNear(world, c.x, c.z, (x, z) => Math.hypot(x - c.x, z - c.z) < c.ring);
      goTo({ x: c.x, z: c.z, title: c.name, note: `${tag} · ${far(c.x, c.z)} away`, road, place: c.kind }, 3);
    });
    $('.cities').append(r.li);
    return { c, away: r.away };
  });
  // The landscapes, folded up under the city each is by.
  const sightRows = world.fields.cities.flatMap((c) => {
    const by = world.fields.wonders.list.filter((o) => o.city === c.kind).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
    if (!by.length) return [];
    const fold = $('.sights').appendChild(el('details'));
    const head = fold.appendChild(el('summary', '', `By ${c.name}`));
    head.appendChild(el('span', 'far', String(by.length)));
    const list = fold.appendChild(el('ul', 'rows'));
    return by.map((t) => {
      const r = row(t.name, capital(t.tag), () => goTo({ x: t.x, z: t.z, title: t.name, note: `${capital(t.tag)} · ${far(t.x, t.z)} away`, road: wonderStart(world, t.id), place: t.id }, 2));
      list.append(r.li);
      return { t, away: r.away };
    });
  });
  $('.sights').hidden = sightRows.length === 0;
  // The islands, by their bridges and by the tunnel; and the cities' skyways.
  const wonderRows: { t: { x: number; z: number }; away: HTMLElement }[] = [];
  const wonder = (name: string, tag: string, at: { x: number; z: number }, road: Pick['road'], place: string) => {
    const r = row(name, tag, () => goTo({ x: at.x, z: at.z, title: name, note: `${tag} · ${far(at.x, at.z)} away`, road, place }, 2));
    $('.wonders').append(r.li);
    wonderRows.push({ t: at, away: r.away });
  };
  for (const i of world.fields.isles.list) if (i.links.length) wonder(i.name, capital(i.tag), i, isleStart(world, i.id), i.id);
  for (const i of world.fields.isles.list) {
    const l = i.links.find((o) => o.kind === 'tunnel');
    if (l) wonder(`${i.name} Undersea Tunnel`, `${span(l.s[l.s.length - 1])} of glass on the seabed`, { x: l.x[0], z: l.z[0] }, isleStart(world, i.id, 'tunnel'), `tunnel&isle=${i.id}`);
  }
  for (const c of world.fields.cities) {
    const s = skywayStart(world, c.kind);
    if (s) wonder(`${c.name} Skyway`, 'Up round one tower, down round another', s, s, `skyway-${c.kind}`);
  }
  $('.wonders').closest('section')!.hidden = wonderRows.length === 0;
  // The race tracks: jumping to one starts on its grid.
  const trackRows: { t: Site; away: HTMLElement }[] = world.fields.tracks.map((t) => {
    const r = row(t.name, `Race track · ${(circuit(t).length / 1000).toFixed(1)} km a lap`, () =>
      goTo({ x: t.x, z: t.z, title: t.name, note: `Race track · ${far(t.x, t.z)} away`, road: trackStart(t) }, 3),
    );
    $('.tracks').append(r.li);
    return { t, away: r.away };
  });
  const airport = world.fields.airport;
  if (airport) {
    const r = row(airport.name, 'Airport · its runway is open to cars', () =>
      goTo({ x: airport.x, z: airport.z, title: airport.name, note: `Airport · ${far(airport.x, airport.z)} away`, road: airportStart(airport), place: 'airport' }, 3),
    );
    $('.tracks').append(r.li);
    trackRows.push({ t: airport, away: r.away });
  }
  const { launch } = world.fields;
  if (launch) {
    const r = row(launch.name, 'Launch site · drive to the rocket, and go', () =>
      goTo({ x: launch.x, z: launch.z, title: launch.name, note: `Launch site · ${far(launch.x, launch.z)} away`, road: launchStart(launch), place: 'launch' }, 3),
    );
    $('.tracks').prepend(r.li);
    trackRows.push({ t: launch, away: r.away });
  }
  $('.tracks').closest('section')!.hidden = trackRows.length === 0;

  for (const biome of [...BIOMES, ...SIGHTS]) {
    const sight = SIGHTS.find((s) => s === biome);
    const name = sight === 'salt' ? 'Salt flat' : sight === 'highdesert' ? 'High desert' : sight ? sight[0].toUpperCase() + sight.slice(1) : COUNTRY[biome as (typeof BIOMES)[number]];
    const b = $('.chips').appendChild(el('button', 'chip', name));
    const kind = name.toLowerCase();
    b.title = `Find the nearest ${kind}`;
    b.addEventListener('click', () => {
      const road = sight ? findSight(world, sight, car.x, car.z) : findPlace(world, biome as (typeof BIOMES)[number], car.x, car.z);
      if (road) goTo({ x: road.x, z: road.z, title: nameAt(road.x, road.z) || name, note: `The nearest ${kind} · ${far(road.x, road.z)} away`, road }, 2);
      else goTo({ x: car.x, z: car.z, title: `No ${kind} near`, note: `None within ${sight ? 48 : 90} km of here.`, road: null });
    });
  }

  const swatches = $('.inks');
  for (const [name, hex] of Object.entries(INKS)) {
    const b = swatches.appendChild(el('button'));
    b.style.background = hex;
    b.title = `Pin in ${name}`;
    b.setAttribute('aria-label', `${name} pins`);
    b.setAttribute('aria-pressed', String(name === ink));
    b.addEventListener('click', () => {
      ink = name as Ink;
      save('puzzlecafe.ink', ink);
      for (const s of swatches.children) s.setAttribute('aria-pressed', String(s === b));
    });
  }

  const pinPick = (p: Pin): Pick => ({ x: p.x, z: p.z, title: nameAt(p.x, p.z) || 'Open road', note: `Your pin · ${far(p.x, p.z)} away`, road: p, pin: p });
  let pinRows: { p: Pin; away: HTMLElement }[] = [];
  /** The pins' rows, after a pin is added or taken off. */
  function listPins() {
    const rows = pins.map((p) => ({ p, ...row(nameAt(p.x, p.z) || 'Open road', '', () => goTo(pinPick(p)), INKS[p.ink]) }));
    pinRows = rows;
    $('.pins').replaceChildren(...rows.map((r) => r.li));
    $('.empty').hidden = pins.length > 0;
    refresh();
  }

  /** How far everything in the panel is from the car now, and how long the route still is. */
  function refresh() {
    listed = { x: car.x, z: car.z };
    for (const r of cityRows) r.away.textContent = far(r.c.x, r.c.z);
    for (const r of [...sightRows, ...wonderRows, ...trackRows]) r.away.textContent = far(r.t.x, r.t.z);
    for (const r of logRows) r.away.textContent = far(r.s.x, r.s.z);
    for (const r of pinRows) r.away.textContent = far(r.p.x, r.p.z);
    $('.going').hidden = path.length === 0;
    let m = path.length ? Math.hypot(path[0][0] - car.x, path[0][1] - car.z) : 0;
    for (let k = 0; k + 1 < path.length; k++) m += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]);
    $('.left').textContent = `${span(m)} to go`;
  }
  $('.clear').addEventListener('click', () => actions.routeTo(null));

  function state() {
    $('.auto').setAttribute('aria-pressed', String(auto));
    $('.state').textContent = auto ? 'The car drives on while you look.' : 'The drive waits while the map is open.';
  }
  $('.auto').addEventListener('click', () => actions.toggleAuto()); // follow() hears of it on the next frame

  // ---------- the card of the point picked

  /** What is at world (x, z): a pin within reach of the pointer, else the nearest road if it is near, else just the place. */
  function pickAt(x: number, z: number): Pick {
    const pin = pins.find((p) => Math.hypot(p.x - x, p.z - z) < 14 * ZOOMS[zoom]);
    if (pin) return pinPick(pin);
    const star = been.find((s) => Math.hypot(s.x - x, s.z - STAR * ZOOMS[zoom] - z) < 11 * ZOOMS[zoom]);
    if (star) return stampPick(star);
    const farm = ZOOMS[zoom] <= FARM_ZOOM && farms.find((f) => Math.hypot(f.x - x, f.z - z) < Math.max(CORN_HALF, 40 * ZOOMS[zoom]));
    if (farm) return { x: farm.x, z: farm.z, title: farm.name, note: `Farm · ${far(farm.x, farm.z)} away`, road: roadNear(world, farm.x, farm.z) };
    const near = roadNear(world, x, z);
    const road = near && Math.hypot(near.x - x, near.z - z) < Math.max(60, 36 * ZOOMS[zoom]) ? near : null;
    const [px, pz] = road ? [road.x, road.z] : [x, z];
    const kind = biomeAt(world.fields, px, pz);
    const city = world.fields.cityAt(px, pz, 0);
    const sight = world.fields.wonders.at(px, pz, 60);
    const what = city ? capital(themeOf(city).tag) : sight ? capital(sight.tag) : kind === 'sea' ? 'Sea' : COUNTRY[kind];
    return { x: px, z: pz, title: nameAt(px, pz) || (kind === 'sea' ? 'Open sea' : 'Open country'), note: `${what} · ${far(px, pz)} away${road ? '' : '. No road here to drive to.'}`, road };
  }

  function act(text: string, className: string, title: string, onClick: () => void) {
    const b = el('button', className, text);
    if (title) b.title = title;
    b.addEventListener('click', onClick);
    return b;
  }

  /** Put up the card for `p` (null: take it down). */
  function show(p: Pick | null) {
    picked = p;
    pop.hidden = !p;
    if (p) {
      $('.pop h3').textContent = p.title;
      $('.pop .note').textContent = p.note;
      const acts = $('.pop .acts');
      const road = p.road;
      acts.hidden = !road;
      acts.replaceChildren();
      if (road) {
        acts.append(
          act('Route here', 'primary', 'Set the GPS: follow its arrow, or let autodrive take you', () => {
            actions.routeTo(road);
            show(null);
          }),
          act(p.place === 'today' ? 'Start it' : 'Jump here', '', p.place === 'today' ? 'Go to where today’s drive starts' : 'Start the drive again from here, at the same hour', () => actions.travel(p.place ? `place=${p.place}` : `at=${road.x.toFixed(1)},${road.z.toFixed(1)},${road.yaw.toFixed(3)}`)),
          p.pin
            ? act('Remove pin', 'danger', '', () => {
                pins.splice(pins.indexOf(p.pin!), 1);
                save('puzzlecafe.pins', pins);
                listPins();
                show(null);
              })
            : act('Pin it', '', 'Keep this spot, in the colour picked in the panel', () => {
                const pin: Pin = { x: road.x, z: road.z, yaw: road.yaw, ink };
                pins.push(pin);
                save('puzzlecafe.pins', pins);
                listPins();
                show(pinPick(pin));
              }),
        );
      }
    }
    draw();
  }

  /** The card sits above its point (below, near the top of the screen), kept on the map that shows. */
  function placeCard() {
    if (!picked) return;
    const [sx, sy] = toScreen(picked.x, picked.z);
    const [w, h] = [pop.offsetWidth, pop.offsetHeight];
    const left = inset() + 12;
    pop.style.visibility = sx > left - 16 && sx < innerWidth + 4 && sy > -4 && sy < innerHeight + 4 ? 'visible' : 'hidden';
    const x = Math.max(left, Math.min(innerWidth - w - 12, sx - w / 2));
    pop.style.translate = `${Math.round(x)}px ${Math.round(sy - h - 20 >= 12 ? sy - h - 20 : sy + 20)}px`;
  }

  // ---------- the map

  function hire() {
    hired = true;
    const count = Math.min(2, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
    for (let i = 0; i < count; i++) {
      const w = new Worker(new URL('./mapworker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<MapTile>) => {
        asked.delete(e.data.key);
        tiles.set(e.data.key, e.data);
        for (const [key, old] of tiles) {
          if (tiles.size <= KEEP) break;
          old.bitmap.close();
          tiles.delete(key);
        }
        idle.push(w);
        draw();
      };
      idle.push(w);
    }
  }

  /** Text with a dark halo, so it reads over any ground. */
  function write(text: string, x: number, y: number, font: string, fill: string, halo: number) {
    g.font = font;
    g.lineJoin = 'round';
    g.lineWidth = halo;
    g.strokeStyle = HALO;
    g.strokeText(text, x, y);
    g.fillStyle = fill;
    g.fillText(text, x, y);
  }

  function draw() {
    if (root.hidden) return;
    const dpr = Math.min(devicePixelRatio, 2);
    const w = Math.round(innerWidth * dpr);
    const h = Math.round(innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const px = Math.round(TILE * dpr);
    const m = ZOOMS[zoom] / dpr; // metres per canvas pixel
    const [mx, my] = mid();
    const ox = Math.round(mx * dpr - cx / m); // canvas position of world (0, 0)
    const oy = Math.round(my * dpr - cz / m);
    const step = Math.max(8, Math.round((ZOOMS[zoom] * 2.5) / 8) * 8);
    g.fillStyle = SEA;
    g.fillRect(0, 0, w, h);

    const places: MapTile['places'] = [];
    const regions: MapTile['regions'] = [];
    const missing: [number, MapJob][] = [];
    farms = [];
    for (let tx = Math.floor(-ox / px); ox + tx * px < w; tx++) {
      for (let tz = Math.floor(-oy / px); oy + tz * px < h; tz++) {
        const sx = ox + tx * px;
        const sy = oy + tz * px;
        const key = `${zoom}/${tx}/${tz}/${px}`;
        const tile = tiles.get(key);
        if (tile) {
          tiles.delete(key); // to the back of the queue for eviction
          tiles.set(key, tile);
          g.drawImage(tile.bitmap, sx, sy);
          places.push(...tile.places);
          regions.push(...tile.regions);
          farms.push(...tile.farms);
          continue;
        }
        standIn(tx, tz, px, sx, sy);
        if (asked.has(key)) continue;
        const job = { seed: world.seed, key, x0: tx * px * m, z0: tz * px * m, m, px, step, farms: ZOOMS[zoom] <= FARM_ZOOM };
        missing.push([Math.hypot(sx + px / 2 - mx * dpr, sy + px / 2 - my * dpr), job]);
      }
    }
    // Nearest the middle of the map first.
    missing.sort((a, b) => a[0] - b[0]);
    for (const [, job] of missing) {
      const worker = idle.pop();
      if (!worker) break;
      asked.add(job.key);
      worker.postMessage(job);
    }

    // Places: badges when close in, dots further out, none at the widest view, where they would bury the map.
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const p of places) {
      if (ZOOMS[zoom] > 24) break;
      const [fill, label] = BADGES[p.kind as keyof typeof BADGES];
      const [x, y] = [ox + p.x / m, oy + p.z / m];
      if (ZOOMS[zoom] <= 12) badge(x, y, fill, label, dpr);
      else dot(x, y, fill, dpr);
    }
    // The names, those that matter most first: each is left out where it would run into one already there.
    const taken: [number, number, number, number][] = [];
    const name = (text: string, x: number, y: number, font: string, ink: string, casing: number) => {
      g.font = font;
      const box = g.measureText(text);
      const [a, up, down] = [box.width / 2 + 3 * dpr, box.actualBoundingBoxAscent + 2 * dpr, box.actualBoundingBoxDescent + 2 * dpr];
      if (x + a < 0 || x - a > w || y + down < 0 || y - up > h || taken.some((t) => x - a < t[2] && x + a > t[0] && y - up < t[3] && y + down > t[1])) return;
      taken.push([x - a, y - up, x + a, y + down]);
      write(text, x, y, font, ink, casing);
    };
    // A star over each place found, and its names keep off them.
    for (const s of been) {
      const [x, y, r] = [ox + s.x / m, oy + s.z / m - STAR * dpr, 9 * dpr];
      if (x < -r || x > w + r || y < -r || y > h + r) continue;
      taken.push([x - r, y - r, x + r, y + r]);
      write('★', x, y, `${17 * dpr}px system-ui, sans-serif`, ACCENT, 4 * dpr);
    }
    // The cities' at every zoom, and what each is known for when close enough to care.
    for (const city of world.fields.cities) {
      const [x, y] = [ox + city.x / m, oy + city.z / m];
      const size = ZOOMS[zoom] >= 12 ? 22 : 19;
      name(city.name, x, y, `700 ${size * dpr}px ui-serif, Georgia, serif`, CITY, 6 * dpr);
      if (ZOOMS[zoom] <= 24) name(themeOf(city).tag, x, y + (size * 0.5 + 11) * dpr, `600 ${12 * dpr}px system-ui, sans-serif`, INK, 4 * dpr);
    }
    // The race tracks, the airport and the launch site: a badge at each, named when close enough to care.
    for (const t of [...world.fields.tracks, ...[airport, launch].filter((s) => s !== null)]) {
      const [x, y] = [ox + t.x / m, oy + t.z / m];
      if (x < -100 * dpr || x > w + 100 * dpr || y < -100 * dpr || y > h + 100 * dpr) continue;
      const [fill, label] = t === airport ? BADGES.airport : t === launch ? BADGES.launch : BADGES.track;
      if (ZOOMS[zoom] <= 24) {
        badge(x, y, fill, label, dpr);
        name(t.name, x, y + 22 * dpr, `600 ${12 * dpr}px system-ui, sans-serif`, INK, 4 * dpr);
      } else dot(x, y, fill, dpr);
    }
    // The islands', the landscapes' when close in, the regions' when zoomed out, and the farms' closest in, each over the road through it.
    if (ZOOMS[zoom] <= 48) for (const i of world.fields.isles.list) name(i.name, ox + i.x / m, oy + i.z / m, `600 ${16 * dpr}px ui-serif, Georgia, serif`, INK, 5 * dpr);
    if (ZOOMS[zoom] <= 24) for (const o of world.fields.wonders.list) name(o.name, ox + o.x / m, oy + o.z / m, `italic 600 ${14 * dpr}px ui-serif, Georgia, serif`, INK, 4 * dpr);
    if (ZOOMS[zoom] >= 12) for (const r of regions) name(r.name, ox + r.x / m, oy + r.z / m, `600 ${16 * dpr}px ui-serif, Georgia, serif`, INK, 5 * dpr);
    if (ZOOMS[zoom] <= FARM_ZOOM) for (const f of farms) name(f.name, ox + f.x / m, oy + f.z / m, `italic 600 ${13 * dpr}px ui-serif, Georgia, serif`, INK, 4 * dpr);
    // The GPS's route from the car on, cased so it reads over a highway's yellow.
    if (path.length) {
      g.lineJoin = g.lineCap = 'round';
      for (const [colour, width] of [[HALO, 9], [ROUTE, 5]] as const) {
        g.strokeStyle = colour;
        g.lineWidth = width * dpr;
        g.beginPath();
        g.moveTo(ox + car.x / m, oy + car.z / m);
        for (const [x, z] of path) g.lineTo(ox + x / m, oy + z / m);
        g.stroke();
      }
      const [x, z] = path[path.length - 1];
      dot(ox + x / m, oy + z / m, ROUTE, dpr * 1.7);
    }
    for (const p of pins) note(ox + p.x / m, oy + p.z / m, p.ink, dpr);
    // The point picked: a ring (wider round a pin's note).
    if (picked) {
      const [x, y] = [ox + picked.x / m, oy + picked.z / m];
      g.beginPath();
      g.arc(x, y, (picked.pin ? 17 : 9) * dpr, 0, Math.PI * 2);
      g.lineWidth = 5.5 * dpr;
      g.strokeStyle = HALO;
      g.stroke();
      g.lineWidth = 2.5 * dpr;
      g.strokeStyle = INK;
      g.stroke();
      if (!picked.pin) dot(x, y, ACCENT, dpr * 0.75);
    }
    drawCar(ox + car.x / m, oy + car.z / m, dpr);

    // The scale, bottom left of the map that shows.
    const length = [50, 100, 200, 500, 1000, 2000, 5000, 10000].filter((v) => v / ZOOMS[zoom] <= 140).pop()!;
    const [bx, by, bw] = [(inset() + 20) * dpr, h - 22 * dpr, (length / ZOOMS[zoom]) * dpr];
    g.lineCap = 'butt';
    g.lineJoin = 'miter';
    for (const [colour, width] of [[HALO, 5.5], [INK, 2]] as const) {
      g.strokeStyle = colour;
      g.lineWidth = width * dpr;
      g.beginPath();
      g.moveTo(bx, by - 6 * dpr);
      g.lineTo(bx, by);
      g.lineTo(bx + bw, by);
      g.lineTo(bx + bw, by - 6 * dpr);
      g.stroke();
    }
    g.textAlign = 'left';
    write(length >= 1000 ? `${length / 1000} km` : `${length} m`, bx + bw + 8 * dpr, by - 3 * dpr, `600 ${12 * dpr}px system-ui, sans-serif`, INK, 4 * dpr);

    $<HTMLButtonElement>('.in').disabled = zoom === 0;
    $<HTMLButtonElement>('.out').disabled = zoom === ZOOMS.length - 1;
    placeCard();
  }

  /** While a tile loads, the nearest coarser tile that covers it stands in, scaled up. */
  function standIn(tx: number, tz: number, px: number, sx: number, sy: number) {
    for (let up = 1; zoom + up < ZOOMS.length; up++) {
      const f = 2 ** up;
      const ux = Math.floor(tx / f);
      const uz = Math.floor(tz / f);
      const coarser = tiles.get(`${zoom + up}/${ux}/${uz}/${px}`);
      if (!coarser) continue;
      const part = px / f;
      g.drawImage(coarser.bitmap, (tx - ux * f) * part, (tz - uz * f) * part, part, part, sx, sy, px, px);
      return;
    }
  }

  function badge(x: number, y: number, fill: string, label: string, dpr: number) {
    g.fillStyle = fill;
    g.strokeStyle = INK;
    g.lineWidth = 2 * dpr;
    g.beginPath();
    g.arc(x, y, 10 * dpr, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.font = `700 ${9 * dpr}px system-ui, sans-serif`;
    g.fillText(label, x, y + 0.5 * dpr);
  }

  function dot(x: number, y: number, fill: string, dpr: number) {
    g.fillStyle = fill;
    g.strokeStyle = INK;
    g.lineWidth = 1.5 * dpr;
    g.beginPath();
    g.arc(x, y, 4 * dpr, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  /** A sticky note, a little askew (each its own way), with its corner turned up. */
  function note(x: number, y: number, ink: Ink, dpr: number) {
    const s = 10 * dpr;
    g.save();
    g.translate(x, y);
    g.rotate(((Math.abs(Math.round(x * 0.37 + y * 0.61)) % 13) - 6) * (Math.PI / 180));
    g.shadowColor = 'rgba(0, 0, 0, 0.4)';
    g.shadowBlur = 5 * dpr;
    g.shadowOffsetY = 2 * dpr;
    g.fillStyle = INKS[ink];
    g.beginPath();
    g.moveTo(-s, -s);
    g.lineTo(s, -s);
    g.lineTo(s, s * 0.35);
    g.lineTo(s * 0.35, s);
    g.lineTo(-s, s);
    g.closePath();
    g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = 'rgba(0, 0, 0, 0.2)';
    g.beginPath();
    g.moveTo(s, s * 0.35);
    g.lineTo(s * 0.35, s * 0.35);
    g.lineTo(s * 0.35, s);
    g.closePath();
    g.fill();
    g.fillRect(-s * 0.6, -s * 0.35, s * 1.2, dpr); // two lines of writing
    g.fillRect(-s * 0.6, s * 0.15, s * 0.8, dpr);
    g.restore();
  }

  /** The car: an arrowhead the way it faces, in a soft disc so it is found at a glance. */
  function drawCar(x: number, y: number, dpr: number) {
    g.save();
    g.translate(x, y);
    g.globalAlpha = 0.25;
    g.fillStyle = CAR;
    g.beginPath();
    g.arc(0, 0, 18 * dpr, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    g.rotate(Math.atan2(Math.cos(car.yaw), Math.sin(car.yaw))); // heading (sin, cos) in screen x, y
    g.strokeStyle = INK;
    g.lineWidth = 2 * dpr;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(12 * dpr, 0);
    g.lineTo(-8 * dpr, 7 * dpr);
    g.lineTo(-4 * dpr, 0);
    g.lineTo(-8 * dpr, -7 * dpr);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }

  // ---------- moving about

  /** Step to zoom level `next`, keeping the world point under screen (ax, ay) where it is. */
  function zoomTo(next: number, ax = mid()[0], ay = mid()[1]) {
    next = Math.max(0, Math.min(ZOOMS.length - 1, next));
    if (next === zoom) return;
    cx += (ax - mid()[0]) * (ZOOMS[zoom] - ZOOMS[next]);
    cz += (ay - mid()[1]) * (ZOOMS[zoom] - ZOOMS[next]);
    zoom = next;
    draw();
  }
  function home() {
    [cx, cz] = [car.x, car.z];
    draw();
  }
  $('.in').addEventListener('click', () => zoomTo(zoom - 1));
  $('.out').addEventListener('click', () => zoomTo(zoom + 1));
  $('.home').addEventListener('click', home);

  // One finger (or the mouse) drags the map, or clicks it; two pinch: each time they spread or close by half, a level.
  const fingers = new Map<number, { x: number; y: number }>();
  let drag: { x: number; y: number; cx: number; cz: number; moved: boolean } | null = null;
  let pinch = 0; // how far apart the fingers were at the last step; 0 when not pinching
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener('pointerdown', (e) => {
    drawer(false);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    drag = fingers.size === 1 ? { x: e.clientX, y: e.clientY, cx, cz, moved: false } : null;
    pinch = fingers.size === 2 ? spread() : 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    const finger = fingers.get(e.pointerId);
    if (!finger) {
      // Just passing over: a pin can be clicked.
      const [x, z] = toWorld(e.clientX, e.clientY);
      canvas.style.cursor = pins.some((p) => Math.hypot(p.x - x, p.z - z) < 14 * ZOOMS[zoom]) ? 'pointer' : '';
      return;
    }
    [finger.x, finger.y] = [e.clientX, e.clientY];
    if (pinch) {
      const d = spread();
      if (d < pinch * 1.5 && d > pinch / 1.5) return;
      const [a, b] = [...fingers.values()];
      zoomTo(zoom + (d > pinch ? -1 : 1), (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch = d;
      return;
    }
    if (!drag) return;
    drag.moved ||= Math.hypot(e.clientX - drag.x, e.clientY - drag.y) >= 5;
    if (!drag.moved) return;
    cx = drag.cx - (e.clientX - drag.x) * ZOOMS[zoom];
    cz = drag.cz - (e.clientY - drag.y) * ZOOMS[zoom];
    draw();
  });
  const lift = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    if (drag && !drag.moved && e.type === 'pointerup') show(pickAt(...toWorld(e.clientX, e.clientY)));
    drag = null;
    pinch = 0;
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  let wheel = 0;
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      wheel += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; // lines (Firefox) to pixels
      if (Math.abs(wheel) < 50) return; // trackpads send many small steps
      zoomTo(zoom + Math.sign(wheel), e.clientX, e.clientY);
      wheel = 0;
    },
    { passive: false },
  );
  addEventListener('resize', draw);

  // Keys, while the map is up: its own, and of the drive's only those in PASS reach it (main.ts hears them after this).
  const PASS = ['KeyM', 'Escape', 'KeyQ', 'KeyV', 'KeyJ'];
  const PAN: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  addEventListener(
    'keydown',
    (e) => {
      if (root.hidden || (e.target instanceof Element && e.target.closest('#journal'))) return; // nor while the journal is up over it
      if (!PASS.includes(e.code)) e.stopPropagation();
      const pan = PAN[e.code];
      if (pan) {
        e.preventDefault();
        cx += pan[0] * 96 * ZOOMS[zoom];
        cz += pan[1] * 96 * ZOOMS[zoom];
        draw();
      } else if (e.key === '+' || e.key === '=') zoomTo(zoom - 1);
      else if (e.key === '-' || e.key === '_') zoomTo(zoom + 1);
      else if (e.key === '0') home();
    },
    true,
  );

  const api = {
    get open() {
      return !root.hidden;
    },
    /** Open on the car at world (x, z), `driving`: is autodrive on; or close. */
    toggle(x: number, z: number, yaw: number, driving: boolean) {
      if (!root.hidden) return api.close();
      root.hidden = false;
      if (!hired) hire();
      car = { x, z, yaw };
      auto = driving;
      [cx, cz] = [x, z];
      drawer(false);
      state();
      listLog();
      refresh();
      show(null);
      root.focus({ preventScroll: true });
    },
    close() {
      root.hidden = true;
      picked = null;
      pop.hidden = true;
      if (document.activeElement instanceof HTMLElement && root.contains(document.activeElement)) document.activeElement.blur();
    },
    /** With the map open: go to the place `s` stamps. */
    find: (s: Stamp) => goTo(stampPick(s), 2),
    /** Esc: put away the innermost thing that is open: the card, the drawer, then the map. */
    back() {
      if (picked) show(null);
      else if (root.classList.contains('drawer-open')) drawer(false);
      else api.close();
    },
    /** The GPS's route, as the grid nodes still to pass and the destination (empty: none): drawn along the roads between them. */
    route(points: [number, number][]) {
      path = points.flatMap((p, k) => {
        const road = k > 0 ? world.roadBetween(points[k - 1][0], points[k - 1][1], p[0], p[1]) : [];
        return road.length ? road : [p];
      });
      if (root.hidden) return;
      refresh();
      draw();
    },
    /** Each frame the map is up: where the car is now, and whether autodrive has it. */
    follow(x: number, z: number, yaw: number, driving: boolean) {
      if (driving === auto && Math.hypot(x - car.x, z - car.z) < ZOOMS[zoom] / 2 && Math.abs(yaw - car.yaw) < 0.02) return;
      car = { x, z, yaw };
      if (driving !== auto) {
        auto = driving;
        state();
      }
      if (!(Math.hypot(x - listed.x, z - listed.z) < 250)) refresh();
      draw();
    },
  };
  $('.shut').addEventListener('click', () => api.close());
  listPins();
  return api;
}
