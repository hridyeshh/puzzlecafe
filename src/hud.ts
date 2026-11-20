// The heads-up display: speed and nitro, fuel, clock, a one-line hint, the controls card, and in a chase the stars and
// its time. Plain DOM, styled in index.html.
const CONTROLS = [
  ['W S', 'drive'],
  ['A D', 'steer'],
  ['Shift', 'nitro'],
  ['Q', 'autodrive'],
  ['F', 'refuel at a pump'],
  ['M', 'map'],
  ['B', 'garage'],
  ['P', 'chase mode'],
  ['C', 'camera'],
  ['E', 'radio'],
  ['K', 'story subtitles on/off'],
  ['J', 'journal'],
  ['L', 'copy a link to here'],
  ['[ ]', 'autodrive: next turn left, right'],
  ['T', 'skip an hour'],
  ['N', 'next weather'],
  ['G', 'next season'],
  ['Z', 'zen: endless fuel'],
  ['V', 'sound on/off'],
  ['R', 'back on the wheels'],
  ['H', 'this card'],
];

/** The HUD; `controls` is the card of keys H shows (the drive's by default; a race has its own). */
export function createHud(controls: string[][] = CONTROLS) {
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'hud';
  root.innerHTML =
    '<div class="panel"><span class="speed">0</span> <span class="dim">km/h</span><div class="nitro"><i></i></div></div>' +
    '<div class="panel"><div class="row"><span class="dim">fuel</span><span class="pct"></span></div><div class="fuel"><i></i></div></div>' +
    '<div class="panel clock"></div>';
  const hint = document.body.appendChild(document.createElement('div'));
  hint.id = 'hint';
  const title = document.body.appendChild(document.createElement('div'));
  title.id = 'place';
  const stars = document.body.appendChild(document.createElement('div'));
  stars.id = 'wanted';
  stars.hidden = true;
  const laps = document.body.appendChild(document.createElement('div'));
  laps.id = 'laps';
  laps.hidden = true;
  const gps = document.body.appendChild(document.createElement('div'));
  gps.id = 'gps';
  gps.hidden = true;
  gps.innerHTML = '<i>↑</i><span></span>';
  const [needle, far] = [gps.firstElementChild as HTMLElement, gps.lastElementChild as HTMLElement];
  let shown = '';
  const help = document.body.appendChild(document.createElement('div'));
  help.id = 'help';
  help.innerHTML = controls.map(([key, what]) => `<div><kbd>${key}</kbd>${what}</div>`).join('');
  setTimeout(() => (help.hidden = true), 12_000);
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyH' && !e.repeat) help.hidden = !help.hidden;
  });

  const get = (selector: string) => root.querySelector(selector) as HTMLElement;
  const speed = get('.speed');
  const pct = get('.pct');
  const bar = get('.fuel > i');
  const boost = get('.nitro > i');
  const clock = get('.clock');
  return {
    /** `fuel` is 0–1, or null in zen mode; `message` is the hint line, empty for none; `nitro` 0–1. */
    update(kmh: number, fuel: number | null, hours: number, message: string, nitro: number) {
      boost.style.width = `${nitro * 100}%`;
      speed.textContent = String(Math.round(Math.abs(kmh)));
      pct.textContent = fuel === null ? '∞' : `${Math.round(fuel * 100)}%`;
      bar.style.width = `${(fuel ?? 1) * 100}%`;
      bar.classList.toggle('low', fuel !== null && fuel < 0.2);
      clock.textContent = `${String(Math.floor(hours)).padStart(2, '0')}:${String(Math.floor((hours % 1) * 60)).padStart(2, '0')}`;
      hint.textContent = message;
      hint.hidden = !message;
    },
    /** In a chase: heat 1–5 as stars and how long it has run, blinking while the police have lost sight; 0 hides it. */
    wanted(heat: number, seconds: number, lost: boolean) {
      stars.hidden = heat === 0;
      const text = `${'★'.repeat(heat)}<span class="dim">${'★'.repeat(5 - heat)}</span> ${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
      if (text !== shown) stars.innerHTML = shown = text;
      stars.classList.toggle('lost', lost);
    },
    /** On a race track: seconds into the lap under way and the best lap there (null for none); a null lap hides it. */
    laps(lap: number | null, best: number | null) {
      laps.hidden = lap === null;
      if (lap === null) return;
      const time = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
      const text = `Lap ${time(lap)}${best === null ? '' : ` · Best ${time(best)}`}`;
      if (laps.textContent !== text) laps.textContent = text;
    },
    /** The GPS: `m` metres by road to go and the bearing of the next turn (radians, + to the right of the nose); null hides it. */
    gps(m: number | null, bearing = 0) {
      gps.hidden = m === null;
      if (m === null) return;
      needle.style.rotate = `${bearing}rad`;
      far.textContent = m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`;
    },
    /** The name of the region the car has just entered, shown for a few seconds. */
    place(name: string) {
      title.textContent = name;
      title.classList.remove('show');
      void title.offsetWidth; // restart the fade
      title.classList.add('show');
    },
  };
}
