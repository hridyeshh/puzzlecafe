// The cities' stories as read in the car: subtitles at the bottom of the screen, a line at a time (K turns them off and
// on), and a journal (J) of every fragment met so far, each replayable. No voice: the user, 2026-11-10, "no need of
// audio story, a subtitle kind of story is better". What has been read is kept in this browser.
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

export function createStory(world: World, say: (text: string) => void) {
  const heard = new Set<string>(kept<string[]>('puzzlecafe.heard', []));
  let on = kept<string>('puzzlecafe.story', 'on') !== 'off';
  const box = document.body.appendChild(document.createElement('div'));
  box.id = 'story';
  box.hidden = true;
  box.setAttribute('aria-live', 'polite'); // screen readers read the subtitles as they come
  const journal = document.body.appendChild(document.createElement('div'));
  journal.id = 'journal';
  journal.hidden = true;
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

  /** The journal: every city, its fragments heard so far (click one to hear it again) and how many are still out there. */
  function fill() {
    journal.innerHTML = '<h2>Journal</h2><p class="dim">What the cities have told you. Click a line to read it again · J to close</p>';
    for (const c of world.fields.cities) {
      const mine = FRAGMENTS.filter((o) => o.city === c.kind);
      const got = mine.filter((o) => heard.has(o.id));
      journal.appendChild(document.createElement('h3')).textContent = `${c.name}  ${got.length}/${mine.length}`;
      for (const o of got) {
        const b = journal.appendChild(document.createElement('button'));
        b.appendChild(document.createElement('b')).textContent = o.title;
        b.appendChild(document.createElement('span')).textContent = o.lines.map(([voice, text]) => `${voice}: ${text}`).join('  ');
        b.addEventListener('click', () => play(o));
      }
      if (got.length === 0) journal.appendChild(document.createElement('p')).textContent = 'Nothing yet. Drive there.';
    }
  }

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'KeyK') {
      on = !on;
      keep('puzzlecafe.story', on ? 'on' : 'off');
      if (!on) stop();
      say(on ? 'Story subtitles on' : 'Story subtitles off');
    }
    if (e.code === 'KeyJ') {
      journal.hidden = !journal.hidden;
      if (!journal.hidden) fill();
    }
    if (e.code === 'Escape') journal.hidden = true;
  });

  return {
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
