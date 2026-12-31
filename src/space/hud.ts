/// <reference types="vite/client" />
// What space says: how high, how fast, what the clock does, where the ship is going, and one line on what to do next. Plain
// DOM (space.css); nothing here knows any physics.
import './space.css';

const LIGHT = 299_792_458;
const AU = 149_597_870_700;
const LIGHT_YEAR = 9.4607e15;
const nice = (v: number, digits = 3) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en') : v.toPrecision(digits).replace(/\.0+$|(\.\d*?)0+$/, '$1'));

export function far(m: number): string {
  const a = Math.abs(m);
  if (a < 1000) return `${Math.round(m)} m`;
  if (a < 100_000) return `${(m / 1000).toFixed(1)} km`;
  if (a < 2e9) return `${Math.round(m / 1000).toLocaleString('en')} km`;
  if (a < 0.2 * AU) return `${(m / 1e9).toFixed(1)} million km`;
  if (a < 0.3 * LIGHT_YEAR) return `${nice(m / AU)} au`;
  return years(m / LIGHT_YEAR);
}
/** A distance in light years. */
export const years = (ly: number) => (ly >= 1e9 ? `${nice(ly / 1e9)} billion light years` : ly >= 1e6 ? `${nice(ly / 1e6)} million light years` : `${nice(ly)} light years`);
export function fast(v: number): string {
  const a = Math.abs(v);
  if (a < 1000) return `${Math.round(v)} m/s`;
  if (a < LIGHT * 0.01) return `${(v / 1000).toFixed(a < 1e5 ? 2 : 0)} km/s`;
  return `${nice((v / LIGHT) * 100)}% of light`;
}
export function long(s: number): string {
  if (s < 90) return `${Math.max(1, Math.round(s))} s`;
  if (s < 5400) return `${Math.round(s / 60)} min`;
  if (s < 172_800) return `${(s / 3600).toFixed(1)} h`;
  if (s < 86_400 * 730) return `${(s / 86_400).toFixed(1)} days`;
  return `${nice(s / 31_557_600)} years`;
}
export const degrees = (k: number) => `${Math.round(k - 273.15).toLocaleString('en')} °C`;
/** Keys written in `[ ]` become keycaps. */
const caps = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\[([^\]]+)\]/g, '<kbd>$1</kbd>');

/** The ship's. */
export const KEYS: [string, string][] = [
  ['W S', 'engine, forward and back'], ['A D', 'turn'], ['↑ ↓', 'nose down and up'], ['← →', 'roll'], ['R F', 'rise and sink'], ['Shift', 'boost, 4 g'], ['Space', 'hold still'],
  ['Q', 'autopilot'], ['G', 'the car, once down'], ['M', 'star map'], ['H', 'wormhole'], [', .', 'clock slower, faster'], ['C', 'camera'], ['E', 'music'], ['V', 'sound'], ['Drag', 'look around'], ['Esc', 'these keys'],
];

const card = (keys: [string, string][]) => keys.map(([k, what]) => `<div><kbd>${k}</kbd> ${what}</div>`).join('');

export interface Reading {
  where: string;
  layer: string;
  rows: [label: string, value: string, hot?: boolean][];
  tank?: number; // 0–1 of a wormhole
}
export interface Mark {
  kind: 'goal' | 'way' | 'world';
  x: number; // px, or NaN if it is not in the picture
  y: number;
  name: string;
  note?: string;
}

export function createHud() {
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'space';
  root.hidden = true;
  root.innerHTML = `<div class="top"><b></b><div class="dim"></div></div><div class="left"><div class="panel read"></div><div class="panel hole"><div class="row"><span class="dim">wormhole</span><span></span></div><div class="bar"><i></i></div></div></div><div class="hint"></div><div class="warn" role="alert"></div><div class="title"><b></b><span></span></div><div class="keys">${card(KEYS)}</div><div class="fade"><p></p></div>`;
  const get = (q: string) => root.querySelector(q) as HTMLElement;
  const tank = get('.hole');
  const [where, layer, read, bar, pct, hint, warn, title, fade, keys] = [get('.top b'), get('.top div'), get('.read'), get('.hole i'), get('.hole .row span:last-child'), get('.hint'), get('.warn'), get('.title'), get('.fade'), get('.keys')];
  const put = (e: HTMLElement, text: string, html = false) => {
    if (e.dataset.is === text) return;
    e.dataset.is = text;
    if (html) e.innerHTML = caps(text);
    else e.textContent = text;
  };
  const cells: HTMLElement[] = [];
  const marks: HTMLElement[] = [];
  let off: ReturnType<typeof setTimeout> | undefined;
  let shrink: ReturnType<typeof setTimeout> | undefined;
  return {
    show(on: boolean) {
      root.hidden = !on;
      document.body.classList.toggle('in-space', on);
      clearTimeout(shrink);
      if (on) shrink = setTimeout(() => keys.classList.add('mini'), 40_000);
    },
    /** The card of keys: shorter, or whole again; or another card, whole if it is `news`, else as short as this one is. */
    keys(other?: [string, string][], news = true) {
      if (other) keys.innerHTML = card(other);
      if (!other) keys.classList.toggle('mini');
      else if (news) keys.classList.remove('mini');
    },
    read(r: Reading) {
      put(where, r.where);
      put(layer, r.layer);
      r.rows.forEach(([label, value, hot], k) => {
        const c = (cells[k] ??= read.appendChild(document.createElement('div')));
        if (!c.firstChild) c.append(Object.assign(document.createElement('span'), { className: 'dim' }), document.createElement('br'), document.createElement('b'));
        put(c.firstChild as HTMLElement, label);
        put(c.lastChild as HTMLElement, value);
        (c.lastChild as HTMLElement).classList.toggle('hot', !!hot);
        c.hidden = false;
      });
      cells.slice(r.rows.length).forEach((c) => (c.hidden = true));
      tank.hidden = r.tank === undefined;
      if (r.tank === undefined) return;
      bar.style.width = `${(r.tank * 100).toFixed(1)}%`;
      put(pct, r.tank >= 1 ? 'ready' : `${Math.floor(r.tank * 100)}%`);
    },
    hint: (text: string) => put(hint, text, true),
    warn: (text: string) => put(warn, text, true),
    /** A name in large letters for a few seconds. */
    title(text: string, under = '', seconds = 5) {
      title.children[0].textContent = text;
      title.children[1].textContent = under;
      title.classList.add('on');
      clearTimeout(off);
      off = setTimeout(() => title.classList.remove('on'), seconds * 1000);
    },
    /** Black over everything, with a line on it; null takes it away. */
    fade(text: string | null, colour = '#000') {
      if (text !== null) {
        fade.firstElementChild!.textContent = text;
        fade.style.background = colour;
        fade.style.color = colour === '#000' ? '' : '#14161c';
      }
      fade.classList.toggle('on', text !== null);
    },
    marks(list: Mark[]) {
      list.forEach((m, k) => {
        const e = (marks[k] ??= root.insertBefore(document.createElement('div'), root.firstChild));
        if (!e.firstChild) e.append(document.createElement('i'), document.createElement('span'));
        e.className = `mark ${m.kind}`;
        e.hidden = !Number.isFinite(m.x);
        if (e.hidden) return;
        e.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px)`;
        const s = e.lastChild as HTMLElement;
        const text = `${m.name}|${m.note ?? ''}`;
        if (s.dataset.is === text) return;
        s.dataset.is = text;
        s.replaceChildren(m.name, ...(m.note ? [document.createElement('br'), Object.assign(document.createElement('small'), { textContent: m.note })] : []));
      });
      marks.slice(list.length).forEach((e) => (e.hidden = true));
    },
    dispose() {
      root.remove();
      document.body.classList.remove('in-space');
    },
  };
}
export type Hud = ReturnType<typeof createHud>;
