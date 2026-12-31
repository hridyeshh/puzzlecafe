// From the road to the sky and back. The car stops by the rocket and F boards it; the count runs down, the rocket goes up
// into the cloud, and there space/space.ts takes over (its code and pictures come only now). When the ship is home again it
// comes out of the cloud over its landing pad here, and the car is where it was left.
import * as THREE from 'three/webgpu';
import { night } from './daylight.ts';
import { type LaunchView, SEAT } from './launchview.ts';
import type { createShaders } from './shaders.ts';
import type { Shelf } from './space/fourth.ts';
import type { Space } from './space/space.ts';
import { airportAt, airportFrame } from './world/airport.ts';
import { BOARD, LANDING, type Launch } from './world/launch.ts';

const CLOUD = 950; // m over the pad, where space.ts begins, at 125 m/s
const UP = 125 ** 2 / (2 * CLOUD);
const COUNT = 11; // s
const LIT = 3; // s before it lifts: the engines start
const WAIT = 25; // s, the longest it waits for space's shaders: one that fails never comes
const HIGH = 330; // m over the landing pad it comes out of the cloud at
const SINK = 48; // m/s

type Phase = 'off' | 'count' | 'rise' | 'away' | 'down' | 'out';

export function createVoyage(o: {
  renderer: THREE.WebGPURenderer;
  shaders: ReturnType<typeof createShaders>;
  site: Launch;
  view: () => LaunchView | undefined;
  origin: { x: number; z: number };
  detail: number;
  hours: () => number;
  setHours: (h: number) => void;
  say: (text: string) => void;
  audio: { out: { ctx: AudioContext; to: AudioNode }; drive: (level: number) => void };
  log: (name: string, note: string) => boolean;
  shelves: () => Shelf[];
  land: (s: Shelf, hours: number, season: string) => void;
}) {
  const { pad: site } = o.site;
  let phase: Phase = 'off';
  let t = 0; // s of the count (up to 0) or since it lifted
  let [h, v] = [0, 0];
  let near = false;
  let laid = false; // the launch site is drawn whole (launchview.ts)
  let space: Space | null = null;
  let waited = 0; // s, since then, for all that its first pictures show
  let ready = false; // that is there
  let coming: Promise<Space> | null = null;
  let said = '';
  const was = new THREE.Vector3(); // the eye's place about the car when it was left
  const [eye, at] = [new THREE.Vector3(), new THREE.Vector3()];

  // The cloud: a sheet over the page.
  const sheet = document.createElement('div');
  sheet.style.cssText = 'position:fixed;inset:0;z-index:2;pointer-events:none;opacity:0;display:none';
  document.body.append(sheet);
  function cloud(a: number) {
    sheet.style.display = a > 0.002 ? '' : 'none';
    if (a <= 0.002) return;
    const tone = (day: number, dark: number) => Math.round(day + (dark - day) * night.value);
    sheet.style.background = `rgb(${tone(237, 24)} ${tone(240, 27)} ${tone(243, 34)})`;
    sheet.style.opacity = String(Math.min(1, a));
  }

  const make = () =>
    (coming ??= import('./space/space.ts').then(async ({ createSpace }) => {
      space = await createSpace({ renderer: o.renderer, audio: o.audio.out, detail: o.detail, home, log: o.log, shelves: o.shelves, land: o.land });
      return space;
    }));
  const busy = () => phase !== 'off' && phase !== 'away';
  const now = () => ({ yaw: site.yaw, hours: o.hours(), date: new Date() });
  function call(on: Phase) {
    phase = on;
    document.body.classList.toggle('aboard', busy()); // its dials are put away (index.html)
    o.audio.drive(phase === 'away' ? 0 : 1);
  }
  /** The rocket from outside, `level` 0–1, and with it the music of going up. */
  function hear(level: number, mood: 'still' | 'rise' | 'low') {
    if (space?.sound && o.audio.out.ctx.state === 'running') space.sound.hear({ rocket: level, mood });
  }

  /** The ship is over its pad again; `text` says how long it was gone from here, `hours` what time it is now. */
  function home(text: string, hours: number) {
    o.setHours(hours);
    said = text;
    t = 0;
    [h, v] = [HIGH, -SINK];
    cloud(1);
    call('down');
  }

  /** A point of the site's frame, `y` m over its ground, about the floating origin. */
  function point(into: THREE.Vector3, u: number, y: number, side: number) {
    const [x, z] = airportAt(site, u, side);
    return into.set(x - o.origin.x, site.level + y, z - o.origin.z);
  }
  /** 0 to 1 as x goes from a to b, softly; a may be the greater. */
  const ease = (a: number, b: number, x: number) => {
    const k = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  };

  return {
    /** The rocket has the picture: the car waits. */
    get busy() {
      return busy();
    },
    /** Space is drawn as well, unseen: such a frame does not tell what a launch costs. */
    get preparing() {
      return phase === 'count' && !!space && !ready;
    },
    /** Out in space: draw that instead of the drive. */
    get away() {
      return phase === 'away' && !!space?.open;
    },
    get space() {
      return space;
    },
    /** F: aboard, if the car stands by the rocket; and again: no more waiting. */
    press(camera: THREE.Camera, car: THREE.Vector3) {
      if (phase === 'count' && ready && t < -LIT) t = -LIT;
      if (phase !== 'off' || !near || !o.view()) return;
      o.view()!.seat();
      laid = false; // it put the flames out
      t = -COUNT;
      [h, v] = [0, 0];
      was.copy(camera.position).sub(car);
      call('count');
      make().catch((error: unknown) => {
        console.error(error);
        coming = null;
        call('off');
        o.say('The launch is off: the way to space would not load');
      });
    },
    /** Straight into space, round the world with this id; or to the shelves past the end of the fall. */
    async begin(id: string) {
      const s = await make();
      const { BODIES, body } = await import('./space/bodies.ts');
      if (id === 'shelves') s.enter();
      else {
        s.begin(BODIES.get(id) ?? body('earth'));
        if (!BODIES.has(id)) await s.visit(id); // any place on the star map: kaal, betelgeuse, andromeda
      }
      call('away');
    },
    render(dt: number) {
      space!.render(dt);
    },
    /** The drive's frame: `x`, `z` is the car in the world, `speed` its own. What to tell the player, if anything. */
    step(dt: number, x: number, z: number, speed: number): string {
      const [u, side] = airportFrame(site, x, z);
      near = phase === 'off' && Math.abs(speed) < 1 && Math.hypot(u - BOARD.u, side - BOARD.v) < 11;
      const view = o.view();
      if (near || phase === 'count') o.shaders.hurry();
      const whole = near || (phase === 'count' && t < -LIT);
      if (view && laid !== whole) view.lay((laid = whole));
      if (phase === 'off' || !view) return near && view ? 'F: board the ship' : '';
      if (phase === 'count') {
        const second = Math.ceil(t);
        // The first picture from space, again and again until nothing in it is missing. The drive is drawn over it.
        if (space && !ready) {
          space.stage.fetch();
          ready = (o.shaders.attempt(() => space!.launch({ ...now(), unseen: true }), space.stage.scenes) && !space.stage.coming) || (waited += dt) > WAIT;
        }
        t = ready ? t + dt : Math.min(t + dt, -LIT - 4.01); // it holds at seven until then
        if (Math.ceil(t) !== second && t < -LIT) space?.sound?.tick();
        const lit = ease(-LIT, -LIT + 2.2, t);
        view.swing(ease(-7, -4.4, t));
        if (lit) {
          view.booster.pose(lit, 0);
          view.fire.value = lit * 1.5;
          view.smoke(dt, 13);
        }
        hear(lit * 0.8, 'still');
        view.count(`T-00:${String(Math.max(0, Math.ceil(-t))).padStart(2, '0')}`);
        if (t >= 0) phase = 'rise';
        return t < -LIT - 4 && !ready ? 'Fuelling: the count holds until the ship is ready' : t < -LIT ? `Lift-off in ${Math.ceil(-t)}${ready ? ' · F: skip' : ''}` : `Ignition · ${Math.ceil(-t)}`;
      }
      if (phase === 'rise') {
        t += dt;
        const a = UP * Math.min(1.04, 0.35 + t * 0.45);
        v += a * dt;
        h += v * dt;
        view.seat(SEAT + h);
        view.booster.pose(1, 0);
        view.fire.value = 1.5 * Math.exp(-h / 60);
        view.smoke(dt, t < 1 ? 13 : 0);
        hear(1 / (1 + (h / 320) ** 1.6), 'rise');
        view.count(`T+00:${String(Math.floor(t)).padStart(2, '0')}`);
        cloud(ease(CLOUD * 0.62, CLOUD * 0.97, h));
        if (h >= CLOUD) {
          view.seat();
          view.count('T-10:00');
          call('away');
          space!.launch(now());
          cloud(0);
        }
        return '';
      }
      // Down on its own engines, slowing evenly to nothing at the ground.
      t += dt;
      const T = (2 * HIGH) / SINK;
      h = phase === 'down' ? HIGH * Math.max(0, 1 - t / T) ** 2 : 0;
      cloud(1 - ease(0.3, 3.2, phase === 'down' ? t : 9));
      const lift = phase === 'down' ? 0.62 : Math.max(0, 0.6 - t);
      view.hover(h + 2.3, lift, ease(130, 60, h));
      view.fire.value = phase === 'down' ? 0.5 * Math.exp(-h / 18) : 0;
      view.smoke(dt, phase === 'down' && h < 42 ? 7 : 0, LANDING.v, LANDING.u, 2);
      hear(lift * (phase === 'down' ? 1 / (1 + h / 160) : 0.6), 'low');
      if (phase === 'down' && t >= T) {
        space?.sound?.knock(0.5);
        phase = 'out';
        t = 0;
      } else if (phase === 'out' && t > 3.2) {
        view.smoke(9, 0); // what is left of it goes with the cut back to the car: nothing would move it on from here
        call('off');
        o.say(said);
      }
      return '';
    },
    /** The eye, while the rocket has it: false if the car keeps it. */
    look(camera: THREE.PerspectiveCamera, car: THREE.Vector3): boolean {
      if (!busy()) {
        if (was.lengthSq()) {
          camera.position.copy(car).add(was); // back behind the car at once
          was.set(0, 0, 0);
          camera.fov = 60;
        }
        return false;
      }
      let fov = 60;
      if (phase === 'count' || phase === 'rise') {
        if (phase === 'count' && t < -7) {
          point(eye, -50, 2.4 + (t + COUNT) * 0.5, -27);
          point(at, 0, 33 + (t + COUNT) * 2.5, 2);
          fov = 64;
        } else if (phase === 'count' && t < -LIT) {
          point(eye, -27 - (t + 7) * 0.8, SEAT + 8, -19);
          point(at, 0, SEAT - 3, 4);
          fov = 44;
        } else if (t < 4) {
          point(eye, -40, 3.4, -36);
          point(at, 0, 14 + h * 0.92 + ease(-LIT, 0, t) * 8, 1);
          fov = 60;
        } else {
          point(eye, -81, SEAT + h - 4, 50);
          point(at, 0, SEAT + h - 8, 0);
        }
      } else {
        const k = ease(190, 0, h);
        point(eye, LANDING.u - 84 + 54 * k, 7 - 3 * k, LANDING.v + 60 - 32 * k);
        point(at, LANDING.u, h * 0.96 + 2.5, LANDING.v);
        fov = 40 + 12 * k;
      }
      camera.position.copy(eye);
      camera.lookAt(at);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      return true;
    },
    dispose() {
      space?.dispose();
      sheet.remove();
    },
  };
}
