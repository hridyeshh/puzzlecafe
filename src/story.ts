// The cities' stories as read in the car: subtitles at the bottom of the screen, a line at a time (K turns them off and
// on), and the journal (J): every place found, by day, with a line on each (journal.ts), and every fragment met so far, each
// replayable. No voice: the user, 2026-11-10, "no need of audio story, a subtitle kind of story is better". What has been
// read is kept in this browser.
import { lineOf, places } from './journal.ts';
import { dayOf } from './progress.ts';
import type { Stamp } from './travel.ts';
import type { City } from './world/cities.ts';
import { FRAGMENTS, type Fragment, fragmentAt } from './world/story.ts';
import type { World } from './world/world.ts';

const GAP = 45_000; // ms of quiet between fragments

function kept<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '') ?? fallback;
  } catch {
    return fallback;
  }
}
function keep(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // not kept
  }
}

/** `find` shows a place on the map. */
export function createStory(world: World, say: (text: string) => void, find: (s: Stamp) => void) {
  const heard = new Set<string>(kept<string[]>('puzzlecafe.heard', []));
  let on = kept<string>('puzzlecafe.story', 'on') !== 'off';
  const box = document.body.appendChild(document.createElement('div'));
  box.id = 'story';
  box.hidden = true;
  box.setAttribute('aria-live', 'polite'); // screen readers read the subtitles as they come
  const journal = document.body.appendChild(document.createElement('div'));
  journal.id = 'journal';
  journal.hidden = true;
  journal.tabIndex = -1;
  journal.setAttribute('role', 'dialog');
  journal.setAttribute('aria-label', 'Journal');
  let playing = false;
  let quietUntil = 0;
  let timer = 0;

  /** Show a fragment a line at a time, who is speaking above each, each line up for as long as it takes to read. */
  function play(fragment: Fragment) {
    stop();
    playing = true;
    let k = 0;
    const next = () => {
      if (k >= fragment.lines.length) return stop();
      const [voice, text] = fragment.lines[k++];
      box.innerHTML = '';
      box.appendChild(document.createElement('b')).textContent = voice;
      box.appendChild(document.createElement('span')).textContent = text;
      box.hidden = false;
      timer = window.setTimeout(next, 2200 + text.length * 62);
    };
    next();
  }
  function stop() {
    clearTimeout(timer);
    box.hidden = true;
    playing = false;
    quietUntil = performance.now() + GAP;
  }

  /** The journal: every place found, the latest day first (click one to see it on the map); and every city, its fragments heard so far (click one to hear it again) and how many are still out there. */
  function fill() {
    journal.innerHTML = '<button type="button" class="shut" aria-label="Close the journal" title="Close (J)">✕</button><h2>Journal</h2>' +
      '<details open><summary>Where you have been</summary></details><details open><summary>What the cities have told you</summary></details>';
    journal.querySelector('.shut')!.addEventListener('click', close);
    const [been, told] = journal.querySelectorAll('details');
    const entry = (into: HTMLElement, title: string, line: string, onClick: () => void) => {
      const b = into.appendChild(document.createElement('button'));
      b.type = 'button';
      b.appendChild(document.createElement('b')).textContent = title;
      b.appendChild(document.createElement('span')).textContent = line;
      b.addEventListener('click', onClick);
    };
    const add = (into: HTMLElement, tag: 'h3' | 'p', text: string) => (into.appendChild(document.createElement(tag)).textContent = text);
    let day = '';
    for (const s of places(world).reverse()) {
      if (s.day !== day) add(been, 'h3', dayOf((day = s.day)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }));
      entry(been, s.name, lineOf(world, s), () => {
        close();
        find(s);
      });
    }
    if (!day) add(been, 'p', 'Nothing yet. What you come upon as you drive is written down here.');
    for (const c of world.fields.cities) {
      const mine = FRAGMENTS.filter((o) => o.city === c.kind);
      const got = mine.filter((o) => heard.has(o.id));
      add(told, 'h3', `${c.name}  ${got.length}/${mine.length}`);
      for (const o of got) entry(told, o.title, o.lines.map(([voice, text]) => `${voice}: ${text}`).join('  '), () => play(o));
      if (got.length === 0) add(told, 'p', 'Nothing yet. Drive there.');
    }
  }
  function open() {
    fill();
    journal.hidden = false;
    journal.scrollTop = 0;
    journal.focus({ preventScroll: true });
  }
  function close() {
    journal.hidden = true;
  }

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'KeyK') {
      on = !on;
      keep('puzzlecafe.story', on ? 'on' : 'off');
      if (!on) stop();
      say(on ? 'Story subtitles on' : 'Story subtitles off');
    }
    if (e.code === 'KeyJ') (journal.hidden ? open : close)();
    if (e.code === 'Escape' && !journal.hidden) {
      close();
      e.stopImmediatePropagation(); // not the map under it too, nor the controls (main.ts)
    }
  });

  return {
    /** Is the journal up? */
    get reading() {
      return !journal.hidden;
    },
    open,
    /** With the car at world (x, z) in city `c` (or none): start the fragment this place gives, if it is time for one. */
    update(c: City | null, x: number, z: number) {
      if (!c || !on || playing || performance.now() < quietUntil) return;
      const b = world.buildings(c);
      const marks = c.kind === 'prakashi' ? b.towers().map((t) => ({ x: t.x, z: t.z, r: 60 })) : b.landmarks();
      const fragment = fragmentAt(c, marks, x, z, heard);
      if (!fragment) return;
      heard.add(fragment.id);
      keep('puzzlecafe.heard', [...heard]);
      play(fragment);
    },
  };
}
