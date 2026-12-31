// Everywhere a wormhole can go, by name: 119,600 stars, the planets known round some of them, the strange places (deep.ts)
// and 43,535 galaxies with stars of their own (galaxies.ts). The names are fetched the first time the map is opened.
import { Vector3 } from 'three';
import { hash } from '../world/hash.ts';

import { WEIGHED, heart } from './deep.ts';
import { type Galaxies, OURS, SIGHTS, shapeOf, spotIn, systemIn, told, whereIs } from './galaxies.ts';
import type { Stars } from './sky.ts';
import { type Known, type System, build, home, measure, toward } from './systems.ts';

export interface Place {
  id: string;
  name: string;
  note: string;
  at: Vector3; // parsecs from the Sun
  /** Which list it stands in. */
  kind: 'star' | 'world' | 'deep' | 'galaxy';
  make: () => System;
  /** Come out by this one, by its id; else by the best there is. */
  by?: string;
}

const GREEK: Record<string, string> = { Alp: 'Alpha', Bet: 'Beta', Gam: 'Gamma', Del: 'Delta', Eps: 'Epsilon', Zet: 'Zeta', Eta: 'Eta', The: 'Theta', Iot: 'Iota', Kap: 'Kappa', Lam: 'Lambda', Mu: 'Mu', Nu: 'Nu', Xi: 'Xi', Omi: 'Omicron', Pi: 'Pi', Rho: 'Rho', Sig: 'Sigma', Tau: 'Tau', Ups: 'Upsilon', Phi: 'Phi', Chi: 'Chi', Psi: 'Psi', Ome: 'Omega' };
const OF: Record<string, string> = Object.fromEntries(
  'And Andromedae,Ant Antliae,Aps Apodis,Aqr Aquarii,Aql Aquilae,Ara Arae,Ari Arietis,Aur Aurigae,Boo Boötis,Cae Caeli,Cam Camelopardalis,Cnc Cancri,CVn Canum Venaticorum,CMa Canis Majoris,CMi Canis Minoris,Cap Capricorni,Car Carinae,Cas Cassiopeiae,Cen Centauri,Cep Cephei,Cet Ceti,Cha Chamaeleontis,Cir Circini,Col Columbae,Com Comae Berenices,CrA Coronae Australis,CrB Coronae Borealis,Crv Corvi,Crt Crateris,Cru Crucis,Cyg Cygni,Del Delphini,Dor Doradus,Dra Draconis,Equ Equulei,Eri Eridani,For Fornacis,Gem Geminorum,Gru Gruis,Her Herculis,Hor Horologii,Hya Hydrae,Hyi Hydri,Ind Indi,Lac Lacertae,Leo Leonis,LMi Leonis Minoris,Lep Leporis,Lib Librae,Lup Lupi,Lyn Lyncis,Lyr Lyrae,Men Mensae,Mic Microscopii,Mon Monocerotis,Mus Muscae,Nor Normae,Oct Octantis,Oph Ophiuchi,Ori Orionis,Pav Pavonis,Peg Pegasi,Per Persei,Phe Phoenicis,Pic Pictoris,Psc Piscium,PsA Piscis Austrini,Pup Puppis,Pyx Pyxidis,Ret Reticuli,Sge Sagittae,Sgr Sagittarii,Sco Scorpii,Scl Sculptoris,Sct Scuti,Ser Serpentis,Sex Sextantis,Tau Tauri,Tel Telescopii,Tri Trianguli,TrA Trianguli Australis,Tuc Tucanae,UMa Ursae Majoris,UMi Ursae Minoris,Vel Velorum,Vir Virginis,Vol Volantis,Vul Vulpeculae'
    .split(',').map((s) => [s.slice(0, s.indexOf(' ')), s.slice(s.indexOf(' ') + 1)]),
);
/** A catalogue's short name, in full: 'The Oct' is Theta Octantis. */
function inFull(short: string): string {
  const m = /^(\d*)\s*([A-Z][a-z]{1,2})?\s*(\d?)\s*([A-Z][A-Za-z]{2})( [A-C])?$/.exec(short);
  if (!m || !OF[m[4]] || (m[2] && !GREEK[m[2]])) return short;
  return [m[2] ? GREEK[m[2]] + (m[3] ? ` ${m[3]}` : '') : m[1], OF[m[4]]].filter(Boolean).join(' ') + (m[5] ?? '');
}

const times = (v: number) => (v >= 10 ? Math.round(v).toLocaleString('en') : v.toFixed(v < 1 ? 2 : 1).replace(/\.0$/, ''));
/** What a star is, in a line. */
function described(warm: number, light: number, wide: number): string {
  const tone = warm < 3950 ? 'red' : warm < 5200 ? 'orange' : warm < 6000 ? 'yellow' : warm < 7500 ? 'cream-white' : warm < 10_000 ? 'white' : 'blue';
  const size = wide > 60 ? 'supergiant' : wide > 8 ? 'giant' : wide < 0.75 ? 'dwarf' : 'star';
  return `${/^[aeiou]/.test(tone) ? 'An' : 'A'} ${tone} ${size}, ${times(wide)} times as wide as the Sun with ${times(light)} times its light.`;
}

export type Atlas = Awaited<ReturnType<typeof createAtlas>>;
export async function createAtlas(stars: Stars, deep: Place[], g: Galaxies) {
  const [names, hosts, isles] = await Promise.all(['starnames', 'exoplanets', 'galaxynames'].map((n) => fetch(`/space/${n}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${n}: ${r.status}`)))))) as [
    [number, string, string, string?][],
    [string, number, number, number, number, number, number, Known][],
    [number, string][],
  ];
  const titles = new Map(names.map(([k, title]) => [k, inFull(title)]));
  const starAt = (k: number) => new Vector3(stars.at[k * 3], stars.at[k * 3 + 1], stars.at[k * 3 + 2]);
  const made = new Map<string, System>();
  const once = (id: string, f: () => System) => () => {
    let s = made.get(id);
    if (!s) made.set(id, (s = f()));
    return s;
  };

  // The planets known: their star is the one of the catalogue that stands there, if it is in it.
  const taken = new Map<number, Place>();
  const cells = new Map<string, number[]>();
  const cell = (x: number, y: number, z: number) => `${Math.floor(x * 25)},${Math.floor(y * 25)},${Math.floor(z * 25)}`;
  for (let k = 0; k < stars.count; k++) {
    const p = starAt(k).normalize();
    const key = cell(p.x, p.y, p.z);
    const list = cells.get(key);
    if (list) list.push(k);
    else cells.set(key, [k]);
  }
  const [way, there] = [new Vector3(), new Vector3()];
  const worlds: Place[] = [];
  for (const [host, ra, dec, pc, warm0, wide0, heavy0, known] of hosts) {
    const at = toward(ra, dec, pc);
    way.copy(at).normalize();
    let best = -1;
    let near = Math.cos((0.03 * Math.PI) / 180);
    for (const k of cells.get(cell(way.x, way.y, way.z)) ?? []) {
      there.copy(starAt(k));
      const d = there.length();
      const c = there.divideScalar(d).dot(way);
      if (c > near && Math.abs(d / pc - 1) < 0.25) [best, near] = [k, c];
    }
    const own = best >= 0 ? measure(stars.mag[best], stars.warm[best]) : null;
    const warm = warm0 || (best >= 0 ? stars.warm[best] : 4500);
    const wide = wide0 || own?.wide || 0.7;
    const light = wide ** 2 * (warm / 5772) ** 4;
    const heavy = heavy0 || own?.heavy || 0.7;
    const title = (best >= 0 && titles.get(best)) || inFull(host);
    const many = known.length;
    const id = `x${host}`;
    const make = once(id, () => build({ id, name: title, note: described(warm, light, wide), at: best >= 0 ? starAt(best) : at, warm, light, wide, heavy, seed: hash(41, Math.round(ra * 1000), Math.round(dec * 1000)), known }));
    const place: Place = { id, name: title, note: `${many === 1 ? 'One known planet' : `${many} known planets`}. ${described(warm, light, wide)}`, at: best >= 0 ? starAt(best) : at, kind: 'star', make };
    if (best >= 0) taken.set(best, place);
    worlds.push(place);
    for (const p of known)
      worlds.push({ id: `${id}-${p[0]}`, name: `${title} ${p[0]}`, note: `${times(p[4] || 1)} times as wide as the Earth, about ${Math.round((p[6] || 255) - 273)} °C.`, at: place.at, kind: 'world', make, by: `${id}-${p[0]}` });
  }
  /** Star `k` of the catalogue. */
  function star(k: number): Place {
    const has = taken.get(k);
    if (has) return has;
    const title = titles.get(k) ?? `Star ${k.toLocaleString('en')}`;
    const { light, wide, heavy } = measure(stars.mag[k], stars.warm[k]);
    const note = described(stars.warm[k], light, wide);
    const id = `s${k}`;
    return { id, name: title, note, at: starAt(k), kind: 'star', by: wide > 8 ? id : undefined, make: once(id, () => build({ id, name: title, note, at: starAt(k), warm: stars.warm[k], light, wide, heavy, seed: hash(97, k) })) };
  }
  const named = [...titles.keys()].filter((k) => !taken.has(k)).map(star);
  const back: Place = { id: 'home', name: 'Home', note: 'The Sun, the Earth and the rest of them.', at: home.at, kind: 'star', make: () => home };
  const called = new Map(isles);
  const nameOf = (k: number) => (k === OURS ? 'The Milky Way, from above' : (called.get(k) ?? `Galaxy ${k.toLocaleString('en')}`));
  /** Galaxy `k`: a star that stands over its disc. */
  function isle(k: number): Place {
    const name = nameOf(k);
    const note = k === OURS ? 'Home, all of it at once. Every star you ever saw with your own eyes is in one small corner of it.' : (SIGHTS[name] ?? told(shapeOf(g, k)));
    return { id: `g${k}-0`, name, note, at: whereIs(g, k).multiplyScalar(1e6), kind: 'galaxy', make: once(`g${k}-0`, () => systemIn(g, k, 0, name, described)) };
  }
  /** Where in the galaxy `s` is in there is to go, if that is not simply round the Sun. */
  function within(s: System): Place[] {
    const k = s.sky?.isle?.k;
    if (k === undefined) return [];
    const [shape, name] = [shapeOf(g, k), k === OURS ? 'Milky Way star' : `${nameOf(k)} star`];
    const spot = new Vector3();
    const out = [isle(k)];
    const core = k === OURS ? deep.find((p) => p.id === 'sgra') : nameOf(k) === 'Andromeda (M31)' ? deep.find((p) => p.id === 'kaal') : (hearts.find((p) => p.id === `g${k}-heart`) ?? heart(g, k, nameOf(k)));
    if (core) out.push(core);
    for (let n = 1; n <= 30; n++) {
      spotIn(shape, n, spot);
      const far = Number(((spot.length() * 3261.56) / 1000).toPrecision(2));
      const [r, up] = [Math.hypot(spot.x, spot.y) / shape.R, Math.abs(spot.z) / shape.R];
      const note = `${r < Math.max(0.12, shape.bar) ? 'Near its middle, where the stars are thick' : up > 0.2 ? 'High over the rest' : shape.arms ? (r > 0.8 ? 'Out where the arms fray' : 'In its arms') : 'Among old stars'}, ${far < 1 ? 'less than a thousand' : `${far.toLocaleString('en')} thousand`} light years from the centre.`;
      out.push({ id: `g${k}-${n}`, name: `${name} ${n}`, note, at: whereIs(g, k).multiplyScalar(1e6).addScaledVector(spot.applyQuaternion(shape.turn), 1000), kind: 'star', make: once(`g${k}-${n}`, () => systemIn(g, k, n, name, described)) });
    }
    return out;
  }
  const hearts = isles.filter(([, n]) => n in WEIGHED).map(([k, n]) => heart(g, k, n)!);
  const all = [back, ...deep, ...hearts, isle(OURS), ...worlds, ...named, ...isles.map(([k]) => isle(k))];
  const keys = all.map((p) => p.name.toLowerCase());
  return {
    all,
    back,
    star,
    /** What `words` may mean, the likeliest first. */
    find(words: string, most = 60): Place[] {
      const w = words.trim().toLowerCase();
      const hits: [number, Place][] = [];
      keys.forEach((n, k) => {
        const i = n.indexOf(w);
        if (i >= 0) hits.push([(i === 0 ? 0 : n[i - 1] === ' ' ? 1 : 2) + n.length / 100, all[k]]);
      });
      return hits.sort((a, b) => a[0] - b[0]).slice(0, most).map(([, p]) => p);
    },
    named: (name: string) => all.find((p) => p.name === name),
    isle,
    within,
    galaxies: g,
    /** What the nose is on, seen from `s`: the brightest star within a degree and a half, or a galaxy. */
    under(s: System, dir: Vector3): Place | null {
      let best: Place | (() => Place) | null = null;
      let score = 0;
      const least = Math.cos((1.5 * Math.PI) / 180);
      const from = s.at;
      if (s.sky) {
        // The stars about it are only drawn; these are there.
        for (const p of within(s)) {
          const v = there.copy(p.at).sub(from);
          const c = v.lengthSq() < 1 ? 0 : v.normalize().dot(dir);
          if (c > Math.cos(0.06) && c > score) [best, score] = [p, c];
        }
        if (best) return best as Place;
      } else
        for (let k = 0; k < stars.count; k++) {
          const [x, y, z] = [stars.at[k * 3] - from.x, stars.at[k * 3 + 1] - from.y, stars.at[k * 3 + 2] - from.z];
          const d = Math.hypot(x, y, z);
          const c = (x * dir.x + y * dir.y + z * dir.z) / d;
          if (c < least || d < 0.02) continue;
          const m = stars.mag[k] + 5 * Math.log10(d) - 5;
          const l = 10 ** (-0.4 * m) * (1.2 - Math.acos(Math.min(1, c)) / 0.0262);
          if (m < 8 && l > score) [best, score] = [() => star(k), l];
        }
      for (let k = 0; k < g.count; k++) {
        const v = whereIs(g, k, there).multiplyScalar(1e6).sub(from);
        const d = v.length();
        const c = v.dot(dir) / d;
        if (d < 1e5 || c < Math.cos(Math.max(0.018, Math.min(0.5, (g.wide[k] * 1000) / d)))) continue;
        const l = 10 ** (-0.4 * (g.mag[k] + 5 * Math.log10(d) - 5)) * 200 * (c - least + 1e-4) * 3000;
        if (l > score && l > 1e-3) [best, score] = [() => isle(k), l];
      }
      return typeof best === 'function' ? (best as () => Place)() : best;
    },
  };
}
