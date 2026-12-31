// The star map (M): a search box, three suggestions, the worlds here, the stars and the strange places a wormhole can reach,
// and a picture of how it all lies.
import { Vector3 } from 'three';
import type { Atlas, Place } from './atlas.ts';
import { type Body, place } from './bodies.ts';
import type { Flight } from './flight.ts';
import { SIGHTS, crowd, shapeOf, whereIs } from './galaxies.ts';
import { far, long, years } from './hud.ts';
import { starTone } from './sky.ts';
import { type System, toward } from './systems.ts';

interface Row {
  name: string;
  note: string;
  far: string;
  inside?: boolean; // a moon, under its planet
  go: () => void;
}
const PARSEC = 3.26156; // light years
/** Stars worth the trip, and why. */
const STORIES: [string, string][] = [
  ['TRAPPIST-1', 'Seven worlds of rock round a star the size of Jupiter, so near each other that you would see clouds on the next one.'],
  ['Proxima Centauri', 'The nearest star to ours. One of its worlds is the right distance for water.'],
  ['Copernicus', 'Its innermost world is so near that a year there is 18 hours, and the rock is molten.'],
  ['Betelgeuse', 'If it stood where the Sun is, the Earth would be inside it. It will blow up any day in the next hundred thousand years.'],
  ['Helvetios', 'The first world found round a star like ours, in 1995: a Jupiter that goes round in four days.'],
  ['Kepler-186', 'Five worlds round a red star. The fifth was the first found that is as big as ours and might have water.'],
  ['Vega', 'It was the pole star once, and will be again in twelve thousand years.'],
  ['Rigel', 'A hundred thousand Suns of blue light.'],
  ['Teegarden\'s Star', 'Small, red, quiet, 12 light years off, with three worlds of rock.'],
  ['Sirius', 'The brightest star of our night, from near by.'],
];

/** The plane the galaxies near us crowd to (the supergalactic one): its pole, and two ways along it. */
const FLAT = toward(283.76, 15.71, 1);
const EX = toward(42.31, 59.53, 1);
const EY = FLAT.clone().cross(EX);
const WEB = 135; // Mpc: how far the picture of them goes
const CROWDS: [string, Vector3][] = [['Virgo', toward(187.7, 12.4, 16.5)], ['Coma', toward(194.95, 27.98, 100)], ['Perseus', toward(49.95, 41.5, 75)], ['Centaurus', toward(192.2, -41.3, 45)], ['Norma', toward(243.6, -60.9, 68)], ['Hydra', toward(159.2, -27.5, 54)]];

interface MapHost {
  ship: () => Flight;
  bodies: () => Body[];
  go: (b: Body) => void;
  system: () => System;
  atlas: () => Promise<Atlas>;
  leap: (p: Place) => void;
}

export function createStarmap(o: MapHost) {
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'starmap';
  root.hidden = true;
  root.innerHTML = `<div class="list"><header><h2>Where to?</h2><input type="search" placeholder="Search worlds, stars, galaxies" aria-label="Search" autocomplete="off" spellcheck="false"><div class="tabs" role="tablist"></div></header><div class="rows"></div><div class="foot">Enter goes to the first. M closes. Stars: HYG catalogue, CC BY-SA 4.0. Pictures of worlds: Solar System Scope, CC BY 4.0, NASA and USGS. Planets of other stars: NASA Exoplanet Archive; how they look is a guess. Galaxies: 2MASS Redshift Survey.</div></div><canvas></canvas>`;
  const input = root.querySelector('input')!;
  const rows = root.querySelector('.rows') as HTMLElement;
  const tabs = root.querySelector('.tabs') as HTMLElement;
  const canvas = root.querySelector('canvas')!;
  const TABS = ['Worlds here', 'Stars', 'Deep sky'] as const;
  let tab: (typeof TABS)[number] = TABS[0];
  let atlas: Atlas | null = null;
  let first: Row | null = null;
  let shown: Place[] = []; // those the picture has
  let picked: Place | null = null; // on the picture
  let hits: { x: number; y: number; who: () => Place }[] = []; // what is where on it
  for (const t of TABS) {
    const e = tabs.appendChild(document.createElement('button'));
    e.textContent = t;
    e.setAttribute('role', 'tab');
    e.onclick = () => {
      tab = t;
      input.value = '';
      picked = null;
      draw();
      input.focus();
    };
  }
  const [a, b] = [new Vector3(), new Vector3()];
  const away = (w: Body) => {
    const f = o.ship();
    return place(w, f.t, a).sub(place(f.of, f.t, b).add(f.at)).length();
  };
  const row = (w: Body, note = w.note): Row => {
    const d = away(w);
    return { name: w.name, note, far: `${far(d)} · ${long(2 * Math.sqrt(d / 9.81))}`, inside: !!w.of && o.bodies().some((p) => p.id === w.of && !!p.of), go: () => o.go(w) };
  };
  const off = (p: Place) => p.at.distanceTo(o.system().at) * PARSEC;
  const leap = (p: Place, note = p.note): Row => ({ name: p.name, note, far: off(p) < 1e-4 ? 'here' : years(off(p)), go: () => o.leap(p) });
  const been = new Set<string>();
  /** Three to try next: a world here, a star with a story, something strange. */
  function tips(): Row[] {
    const f = o.ship();
    const all = o.bodies();
    const out: Row[] = [];
    if (o.system().id !== 'sun' && atlas) out.push(leap(atlas.back));
    const near = ['chakra', 'moon', 'mars', 'saturn', 'titan', 'moonlet', 'europa', 'jupiter', 'pluto', 'venus', 'io', 'enceladus'].map((id) => all.find((w) => w.id === id)).filter((w): w is Body => !!w);
    const next = (near.length ? near : all.filter((w) => w.of && !w.skin.gas)).find((w) => w.id !== f.of.id && !been.has(w.id));
    if (next) out.push(row(next));
    if (atlas) {
      const fresh = (p: Place | undefined) => p && !been.has(p.name) && p.name !== o.system().name;
      const story = STORIES.map(([n, why]) => [atlas!.named(n), why] as const).find(([p]) => fresh(p));
      if (story) out.push(leap(story[0]!, story[1]));
      const odd = atlas.all.find((p) => p.kind === 'deep' && fresh(p));
      if (odd) out.push(leap(odd));
      for (const [n, why] of STORIES) {
        const p = atlas.named(n);
        if (out.length < 3 && fresh(p) && p !== story?.[0]) out.push(leap(p!, why));
      }
    }
    return out.slice(0, 3);
  }
  function draw() {
    const words = input.value.trim().toLowerCase();
    const here = o.bodies().filter((w) => w !== o.ship().of || w.of);
    for (const e of tabs.children) e.setAttribute('aria-selected', String(!words && e.textContent === tab));
    shown = [];
    let list: [string, Row[]][];
    if (words) {
      const found = atlas?.find(words) ?? [];
      shown = found;
      list = [['Here', here.filter((w) => w.name.toLowerCase().includes(words)).map((w) => row(w))], ['By wormhole', found.map((p) => leap(p))]];
    } else if (tab === 'Worlds here') list = [['Try one of these', tips()], [o.system().id === 'sun' ? 'Everything here' : `Round ${o.system().name}`, here.map((w) => row(w))]];
    else if (!atlas) list = [['Reading the catalogues', []]];
    else if (tab === 'Stars' && o.system().sky?.isle) {
      shown = atlas.within(o.system()).filter((p) => p.id !== o.system().id);
      list = [['In this galaxy', shown.map((p) => leap(p))], ['Back in ours', [leap(atlas.back), ...STORIES.map(([n, why]) => [atlas!.named(n), why] as const).filter(([p]) => p).map(([p, why]) => leap(p!, why))]]];
    } else if (tab === 'Stars') {
      const stars = atlas.all.filter((p) => p.kind === 'star' && p.name !== o.system().name && p.id !== 'home');
      shown = stars.sort((p, q) => off(p) - off(q)).slice(0, 70);
      const told = STORIES.map(([n, why]) => [atlas!.named(n), why] as const).filter(([p]) => p && p.name !== o.system().name);
      list = [['With a story', told.map(([p, why]) => leap(p!, why))], ['Nearest', shown.map((p) => leap(p))]];
    } else {
      const isles = atlas.all.filter((p) => p.kind === 'galaxy' && p.name !== o.system().name);
      const told = isles.filter((p) => p.name in SIGHTS || p.id === 'g-1-0');
      const near = isles.filter((p) => !told.includes(p)).sort((p, q) => off(p) - off(q)).slice(0, 60);
      shown = [...told, ...near];
      list = [['Strange places', atlas.all.filter((p) => p.kind === 'deep' && p.id !== o.system().id).map((p) => leap(p))], ['Galaxies with a story', told.map((p) => leap(p))], ['Nearest galaxies', near.map((p) => leap(p))]];
    }
    if (picked && !words) list.unshift(['On the map', [leap(picked)]]); // what the picture was pressed on
    rows.replaceChildren();
    first = null;
    for (const [title, items] of list) {
      if (!items.length && title !== 'Reading the catalogues') continue;
      rows.appendChild(document.createElement('h3')).textContent = title;
      for (const r of items) {
        first ??= r;
        const e = rows.appendChild(document.createElement('button'));
        e.append(Object.assign(document.createElement('b'), { textContent: r.name }), Object.assign(document.createElement('span'), { className: 'far', textContent: r.far }), Object.assign(document.createElement('small'), { textContent: r.note }));
        if (r.inside && !words) e.style.marginLeft = '16px';
        e.onclick = () => {
          close();
          r.go();
        };
      }
    }
    if (!rows.childElementCount) rows.appendChild(document.createElement('h3')).textContent = 'Nothing by that name';
    rows.scrollTop = 0;
    chart();
  }
  input.oninput = draw;
  input.onkeydown = (e) => {
    if (e.key !== 'Enter' || !first) return;
    const r = first;
    close();
    r.go();
  };
  /** How it lies, seen from the north: distances drawn by a root of them, else the near ones would be one dot. */
  function chart() {
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (canvas.width !== w * devicePixelRatio) [canvas.width, canvas.height] = [w * devicePixelRatio, h * devicePixelRatio];
    const c = canvas.getContext('2d')!;
    c.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, w / 2, h / 2);
    c.clearRect(-w, -h, w * 2, h * 2);
    c.font = '12px system-ui';
    const spots: [number, number][] = []; // names written so far: none over another
    const name = (text: string, x: number, y: number) => {
      if (spots.some(([p, q]) => Math.abs(q - y) < 14 && Math.abs(p - x) < 110)) return;
      spots.push([x, y]);
      c.save();
      c.strokeStyle = 'rgb(6 8 12 / 0.85)';
      c.lineWidth = 4;
      c.lineJoin = 'round';
      c.strokeText(text, x + 8, y + 4);
      c.restore();
      c.fillText(text, x + 8, y + 4);
    };
    const dot = (x: number, y: number, r: number) => {
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fill();
    };
    hits = [];
    const isle = o.system().sky?.isle;
    if (atlas && !input.value.trim() && tab === 'Deep sky') {
      // A slice through the galaxies about here, 40 Mpc thick: walls and threads of them, round rooms with next to none.
      const g = atlas.galaxies;
      const scale = (Math.min(w, h) * 0.49) / WEB;
      const eye = o.system().at.clone().divideScalar(1e6);
      const put = (v: Vector3): [number, number, number] => {
        v.sub(eye);
        return [v.dot(EX) * scale, -v.dot(EY) * scale, v.dot(FLAT)];
      };
      for (let k = 0; k < g.count; k++) {
        const [x, y, z] = put(whereIs(g, k, a));
        if (Math.abs(z) > 20 || Math.abs(x) > w / 2 || Math.abs(y) > h / 2) continue;
        const big = Math.min(1, Math.max(0, (-g.mag[k] - 18) / 4));
        c.fillStyle = g.kind[k] <= 0 ? `rgb(255 196 140 / ${0.3 + big * 0.5})` : `rgb(190 208 255 / ${0.3 + big * 0.5})`;
        const s = 1 + big;
        c.fillRect(x - s / 2, y - s / 2, s, s);
        hits.push({ x, y, who: () => atlas!.isle(k) });
      }
      c.fillStyle = 'rgb(243 239 230 / 0.75)';
      for (const [n, v] of CROWDS) {
        const [x, y, z] = put(a.copy(v));
        if (Math.abs(z) < 25) name(n, x, y);
      }
      c.strokeStyle = '#5ec8ff';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, 0, 7, 0, 7);
      c.stroke();
      c.lineWidth = 1;
      c.fillStyle = '#5ec8ff';
      name('You', 0, 0);
      c.fillStyle = 'rgb(243 239 230 / 0.45)';
      c.fillText('Every dot is a galaxy. Press one. The empty wedges are where our own Milky Way is in the way.', -w / 2 + 14, h / 2 - 14);
      return;
    }
    if (atlas && isle && !input.value.trim() && tab === 'Stars') {
      // The galaxy it is in, from straight above.
      const s = shapeOf(atlas.galaxies, isle.k);
      const inv = s.turn.clone().invert();
      const scale = (Math.min(w, h) * 0.47) / (s.R * 1.1);
      const all = crowd(s, 9000);
      for (let k = 0; k < all.length; k += 5) {
        a.set(all[k], all[k + 1], all[k + 2]).applyQuaternion(inv);
        const [red, green, blue] = starTone(all[k + 4]).map((v) => Math.round(v * 255));
        c.fillStyle = `rgb(${red} ${green} ${blue} / 0.5)`;
        c.fillRect(a.x * scale, -a.y * scale, 1.3, 1.3);
      }
      const mid = whereIs(atlas.galaxies, isle.k, new Vector3());
      for (const p of shown) {
        a.copy(p.at).divideScalar(1e6).sub(mid).multiplyScalar(1000).applyQuaternion(inv);
        const [x, y] = [a.x * scale, -a.y * scale];
        c.fillStyle = p.kind === 'deep' ? '#ffb36b' : '#fff';
        dot(x, y, 3.4);
        name(p.kind === 'star' ? p.name.replace(/.* /, '') : p.name, x, y);
        hits.push({ x, y, who: () => p });
      }
      a.copy(isle.at).applyQuaternion(inv);
      c.strokeStyle = '#5ec8ff';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(a.x * scale, -a.y * scale, 9, 0, 7);
      c.stroke();
      c.lineWidth = 1;
      return;
    }
    if (shown.length) {
      // Stars and what is beyond them, about where the ship is, on the plane of the Milky Way.
      const most = Math.max(...shown.map(off), 1);
      const power = most > 1e4 ? 0.13 : 0.5;
      const scale = (Math.min(w, h) * 0.45) / most ** power;
      const [ex, ey] = [new Vector3(-0.0549, -0.4838, 0.8734), new Vector3(0.4941, 0.7470, 0.4448)]; // to the Galaxy's middle, and across
      for (const step of [1e-3, 1e-2, 0.1, 1]) {
        const r = most * step;
        if (r ** power * scale < 40) continue;
        c.strokeStyle = 'rgb(243 239 230 / 0.12)';
        c.beginPath();
        c.arc(0, 0, r ** power * scale, 0, 7);
        c.stroke();
        c.fillStyle = 'rgb(243 239 230 / 0.45)';
        c.fillText(years(r), 6, -(r ** power) * scale - 5);
      }
      for (const p of shown) {
        if (p.kind === 'world') continue;
        a.copy(p.at).sub(o.system().at);
        const d = Math.max(1e-6, off(p));
        const [x, y] = [a.dot(ey), -a.dot(ex)];
        const l = Math.hypot(x, y) || 1;
        const [px, py] = [(x / l) * d ** power * scale, (y / l) * d ** power * scale];
        c.fillStyle = p.kind === 'galaxy' ? '#c9b8ff' : p.kind === 'deep' ? '#ffb36b' : '#f3efe6';
        dot(px, py, p.kind === 'deep' ? 4 : 2.6);
        name(p.name, px, py);
        hits.push({ x: px, y: py, who: () => p });
      }
      c.strokeStyle = '#5ec8ff';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, 0, 9, 0, 7);
      c.stroke();
      c.lineWidth = 1;
      return;
    }
    const f = o.ship();
    const planets = o.bodies().filter((x) => x.of && !o.bodies().some((p) => p.id === x.of && p.of));
    const most = Math.max(...planets.map((x) => place(x, f.t, a).length()), 1);
    const scale = (Math.min(w, h) * 0.47) / most ** 0.42;
    const put = (v: Vector3): [number, number] => {
      // On the ecliptic: ours is tilted against it.
      const [x, y] = [v.x, -v.z * 0.9175 + v.y * 0.3978];
      const d = Math.hypot(x, y) || 1;
      return [(x / d) * d ** 0.42 * scale, (-y / d) * d ** 0.42 * scale];
    };
    c.fillStyle = '#ffdf9a';
    dot(0, 0, 6);
    for (const x of planets) {
      const [px, py] = put(place(x, f.t, a));
      const big = x.radius > 2e6;
      c.strokeStyle = 'rgb(243 239 230 / 0.1)';
      c.beginPath();
      c.arc(0, 0, Math.hypot(px, py), 0, 7);
      if (big) c.stroke();
      c.fillStyle = big ? '#f3efe6' : 'rgb(243 239 230 / 0.5)';
      dot(px, py, big ? 3.6 : 1.8);
      name(x.name, px, py);
    }
    const [sx, sy] = put(place(f.of, f.t, a).add(f.at));
    c.strokeStyle = '#5ec8ff';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(sx, sy, 9, 0, 7);
    c.stroke();
    c.lineWidth = 1;
  }
  canvas.onclick = (e) => {
    const [x, y] = [e.offsetX - canvas.clientWidth / 2, e.offsetY - canvas.clientHeight / 2];
    let best = 14 * 14;
    let who: (() => Place) | null = null;
    for (const h of hits) {
      const d = (h.x - x) ** 2 + (h.y - y) ** 2;
      if (d < best) [best, who] = [d, h.who];
    }
    if (!who) return;
    picked = who();
    draw();
  };
  function close() {
    root.hidden = true;
    input.blur();
  }
  return {
    get open() {
      return !root.hidden;
    },
    been,
    show() {
      root.hidden = false;
      input.value = '';
      been.add(o.ship().of.id);
      been.add(o.system().name);
      tab = TABS[0];
      picked = null;
      draw();
      input.focus();
      if (!atlas)
        void o.atlas().then((x) => {
          atlas = x;
          if (!root.hidden) draw();
        });
    },
    follow: () => void (shown.length || chart()),
    close,
    dispose: () => root.remove(),
  };
}
