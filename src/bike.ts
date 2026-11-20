// Knuckle Run as drawn: bikes (a Tripo model, primitives until it loads) and riders (primitives, merged by part: a bike
// is ~9 draws) and the race's own HUD (place, distance, time, health, the countdown, the results).
// race.ts plays the race.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, loadModel } from './props.ts';
import { MOVES, type Race, type Racer } from './race.ts';

const PAINTS = [0x2e86de, 0xf1c40f, 0x27ae60, 0x8e44ad, 0xe67e22, 0x16a085, 0xe84393, 0x6c5ce7, 0x00b894, 0xd35400, 0x2c3e50, 0xfdcb6e, 0xb2bec3];
const JACKETS = [0x1b1b1f, 0x5a3a22, 0x23395b, 0x3d3d3d, 0x6b1d1d, 0x2f4f2f];
const GROUND = -0.77; // the road under a resting body, in its frame (physics.ts: springs at rest)
const WHEEL_R = 0.34;

const paintMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.3 });
const lampMaterial = new THREE.MeshBasicMaterial({ color: 0xfff1c9 });
const tailMaterial = new THREE.MeshBasicMaterial({ color: 0xff2a1a });

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const tube = (r: number, l: number, x: number, y: number, z: number, tilt = 0) => new THREE.CylinderGeometry(r, r, l, 10).rotateX(tilt).translate(x, y, z);

/** Parts merged into one geometry, each in its colour (sRGB hex) as vertex colours. */
function painted(parts: [THREE.BufferGeometry, number][]) {
  return mergeGeometries(
    parts.map(([g, hex]) => {
      const flat = g.index ? g.toNonIndexed() : g;
      for (const name of Object.keys(flat.attributes)) if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name);
      const c = new THREE.Color(hex);
      const n = flat.getAttribute('position').count;
      const rgb = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3);
      flat.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      return flat;
    }),
  )!;
}
function mesh(geometry: THREE.BufferGeometry, material: THREE.Material = paintMaterial) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = true;
  return m;
}

// Shared shapes: every bike's wheels and limbs are the same; the frame and the rider take their colours.
const wheelGeometry = painted([
  [new THREE.TorusGeometry(WHEEL_R - 0.07, 0.07, 8, 22).rotateY(Math.PI / 2), 0x151515],
  [new THREE.CylinderGeometry(0.2, 0.2, 0.05, 16).rotateZ(Math.PI / 2), 0x9a9ea4],
  [new THREE.CylinderGeometry(0.06, 0.06, 0.16, 8).rotateZ(Math.PI / 2), 0x2a2a2a],
]);
// The rider sits the modelled bike: hips in the seat's dip, tucked toward the clip-ons, feet back on the rearsets.
const HIP = { y: 0.95, z: -0.2 };
const TUCK = 0.85; // rad the torso leans forward
const ARM = 0.52;
/** A box `w` thick from `a` to `b`. */
function segment(w: number, a: THREE.Vector3Tuple, b: THREE.Vector3Tuple) {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const along = to.clone().sub(from);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize());
  return new THREE.BoxGeometry(w, along.length(), w).applyQuaternion(q).translate(...from.add(to).multiplyScalar(0.5).toArray());
}
const armGeometry = (jacket: number) => painted([[box(0.11, ARM, 0.11, 0, -ARM / 2, 0), jacket], [box(0.12, 0.12, 0.13, 0, -ARM, 0.01), 0x111111]]); // a glove at the end
const KNEE: THREE.Vector3Tuple = [0, -0.15, 0.38], FOOT: THREE.Vector3Tuple = [0, -0.5, -0.02]; // from the hip: the knee up against the tank
const legGeometry = painted([[segment(0.16, [0, 0, 0], KNEE), 0x1d2633], [segment(0.15, KNEE, FOOT), 0x1d2633], [box(0.15, 0.12, 0.26, FOOT[0], FOOT[1], FOOT[2] + 0.05), 0x111111]]); // a boot

// The bike: Tripo H3.1 from a studio shot (art-src/bikes/sport.jpg, packed to public/bikes/sport.glb), painted white
// where each bike's paint tints it. Measured once in its own units: nose -z; the wheels' centres [z, y], radii and
// half widths; the ground under the tyres.
const SPORT = { front: [-0.345, -0.125], rear: [0.323, -0.11], radius: [0.153, 0.167], tyre: [0.066, 0.062], ground: -0.278 };
const AXLES = [0.74, -0.7]; // m along the body: the wheels' centres, front and rear, as the primitive bike has them
let sport: { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial; blur: THREE.BufferGeometry } | null = null;
const paints = new Map<number, THREE.Material>();
// Spokes and discs blur at speed: a disc over each side of each wheel, fading in (the model's wheels do not turn).
const blurMap = canvasTexture(128, 128, (g) => {
  const fade = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  for (const [at, c] of [[0, '#8a8e94'], [0.2, '#2c2d30'], [0.86, '#1d1e21'], [0.92, '#7c8187'], [1, '#2a2b2e']] as const) fade.addColorStop(at, c);
  g.fillStyle = fade;
  g.beginPath();
  g.arc(64, 64, 64, 0, Math.PI * 2);
  g.fill();
});

/** The modelled bike, loaded once before the first createBike (it falls back to primitives without it). */
export async function loadBike() {
  const { geometry, material } = await loadModel('/bikes/sport.glb');
  // Nose to +z, the tyres on the ground (y 0), the wheelbase and its middle on AXLES.
  const k = (AXLES[0] - AXLES[1]) / (SPORT.rear[0] - SPORT.front[0]);
  const shift = (AXLES[0] + AXLES[1]) / 2 - ((-SPORT.front[0] - SPORT.rear[0]) / 2) * k;
  geometry.rotateY(Math.PI).translate(0, -SPORT.ground, 0).scale(k, k, k).translate(0, 0, shift);
  const discs = [SPORT.front, SPORT.rear].flatMap(([z, y], i) =>
    [1, -1].map((side) =>
      new THREE.CircleGeometry(SPORT.radius[i] * k * 0.74, 24)
        .rotateY((side * Math.PI) / 2)
        .translate(side * SPORT.tyre[i] * k, (y - SPORT.ground) * k, -z * k + shift),
    ),
  );
  sport = { geometry, material, blur: mergeGeometries(discs)! };
}
function paintOf(hex: number) {
  let m = paints.get(hex);
  if (!m) {
    const c = sport!.material.clone();
    c.color.setHex(hex);
    paints.set(hex, (m = c));
  }
  return m;
}

export interface BikeModel {
  group: THREE.Group; // posed like the physics body
  lean: THREE.Group; // tilts about the road under the wheels
  wheels: THREE.Object3D[]; // the primitive bike's, which roll
  blur: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null; // the modelled bike's
  torso: THREE.Group;
  arms: [THREE.Object3D, THREE.Object3D]; // left, right
  legs: [THREE.Object3D, THREE.Object3D];
  beam: THREE.SpotLight | null;
  tilt: number;
}

/** A sports bike and its rider, front +z, posed on a body whose springs rest at GROUND. `beam`: a headlight that lights the road. */
export function createBike(paint: number, jacket: number, helmet: number, beam = false): BikeModel {
  const group = new THREE.Group();
  const lean = new THREE.Group();
  lean.position.y = GROUND;
  group.add(lean);
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), lampMaterial);
  const rear = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.06), tailMaterial);
  rear.rotation.y = Math.PI;
  lean.add(lamp, rear);
  let blur: BikeModel['blur'] = null;
  let wheels: THREE.Object3D[] = [];
  if (sport) {
    blur = new THREE.Mesh(sport.blur, new THREE.MeshStandardMaterial({ map: blurMap, transparent: true, opacity: 0, depthWrite: false, roughness: 0.5, metalness: 0.4 }));
    lean.add(mesh(sport.geometry, paintOf(paint)), blur);
    lamp.position.set(0, 0.77, 0.93);
    lamp.scale.setScalar(0.6);
    rear.position.set(0, 0.97, -0.93);
  } else {
    const dark = 0x1a1a1c, metal = 0xb8bcc2, engine = 0x3a3d42;
    lean.add(
      mesh(
        painted([
          [box(0.34, 0.22, 0.6, 0, 0.96, 0.1), paint], // tank
          [box(0.44, 0.36, 0.3, 0, 1.02, 0.56), paint], // fairing
          [box(0.3, 0.06, 0.2, 0, 1.24, 0.6), 0x1c2a33], // screen
          [box(0.26, 0.14, 0.48, 0, 0.98, -0.58), paint], // tail
          [box(0.3, 0.08, 0.55, 0, 1.03, -0.22), dark], // seat
          [box(0.3, 0.34, 0.46, 0, 0.56, 0.02), engine],
          [tube(0.055, 0.75, -0.2, 0.44, -0.42, Math.PI / 2), metal], // exhaust
          [box(0.08, 0.08, 0.72, 0.13, 0.4, -0.36), dark], // swingarm
          [box(0.08, 0.08, 0.72, -0.13, 0.4, -0.36), dark],
          [tube(0.032, 0.82, 0.11, 0.74, 0.6, -0.42), metal], // forks
          [tube(0.032, 0.82, -0.11, 0.74, 0.6, -0.42), metal],
          [box(0.72, 0.04, 0.04, 0, 1.13, 0.4), dark], // bars
          [box(0.06, 0.06, 0.2, 0.18, 0.62, 0.18), dark], // footpegs
          [box(0.06, 0.06, 0.2, -0.18, 0.62, 0.18), dark],
        ]),
      ),
    );
    lamp.position.set(0, 1.0, 0.715);
    rear.position.set(0, 1.0, -0.825);
    wheels = AXLES.map((z) => {
      const w = mesh(wheelGeometry);
      w.position.set(0, WHEEL_R, z);
      lean.add(w);
      return w;
    });
  }
  // The rider: torso and helmet lean forward from the hips; arms from the shoulders to the bars; legs to the pegs.
  const torso = new THREE.Group();
  torso.position.set(0, HIP.y, HIP.z);
  torso.add(
    mesh(
      painted([
        [box(0.42, 0.62, 0.27, 0, 0.31, 0), jacket],
        [new THREE.SphereGeometry(0.165, 14, 10).translate(0, 0.78, 0.02), helmet],
        [box(0.25, 0.09, 0.08, 0, 0.79, 0.15), 0x0c0f14], // visor
        [box(0.06, 0.2, 0.25, 0, 0.66, -0.01), paint], // a stripe over the helmet
      ]),
    ),
  );
  const limb = (geometry: THREE.BufferGeometry, x: number, y: number, z: number, parent: THREE.Object3D) => {
    const m = mesh(geometry);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const arm = armGeometry(jacket);
  const arms: [THREE.Object3D, THREE.Object3D] = [limb(arm, 0.24, 0.56, 0, torso), limb(arm, -0.24, 0.56, 0, torso)];
  const legs: [THREE.Object3D, THREE.Object3D] = [limb(legGeometry, 0.19, HIP.y, HIP.z, lean), limb(legGeometry, -0.19, HIP.y, HIP.z, lean)];
  lean.add(torso);
  let light: THREE.SpotLight | null = null;
  if (beam) {
    light = new THREE.SpotLight(0xfff1d6, 0, 90, 0.5, 0.5, 1.3);
    light.position.set(0, GROUND + 1.0, 0.8);
    light.target.position.set(0, -0.6, 20);
    group.add(light, light.target);
  }
  const bike: BikeModel = { group, lean, wheels, blur, torso, arms, legs, beam: light, tilt: 0 };
  pose(bike, 0, 0, 0, null, 0);
  return bike;
}

const REST_ARM = -1.57; // forward and down to the bars, with the torso tucked
/**
 * One frame of a bike: wheels roll with `v` (m/s), the bike leans into `steer` (+ left), a punch or kick swings out,
 * and a rider who is `down` lies with the bike on the road.
 */
function pose(b: BikeModel, dt: number, v: number, steer: number, swing: Racer['swing'], down: number) {
  for (const w of b.wheels) w.rotation.x += (v * dt) / WHEEL_R;
  if (b.blur) b.blur.material.opacity = Math.min(0.9, Math.max(0, (Math.abs(v) - 2) / 8));
  const want = down > 0 ? 1.35 : -steer * 0.42 * Math.min(1, Math.abs(v) / 12);
  b.tilt += (want - b.tilt) * Math.min(1, dt * (down > 0 ? 10 : 6));
  b.lean.rotation.z = b.tilt;
  b.torso.rotation.x = down > 0 ? 1.45 : TUCK;
  b.arms[0].rotation.set(REST_ARM, 0, 0.12);
  b.arms[1].rotation.set(REST_ARM, 0, -0.12);
  b.legs[0].rotation.set(0, 0, 0.1);
  b.legs[1].rotation.set(0, 0, -0.1);
  if (!swing || down > 0) return;
  const k = Math.sin((Math.PI * swing.t) / MOVES[swing.move].time); // out and back
  const i = swing.side > 0 ? 0 : 1; // left limbs hit to the left
  if (swing.move === 'punch') b.arms[i].rotation.set(THREE.MathUtils.lerp(REST_ARM, -0.15, k), 0, swing.side * (0.12 + 1.43 * k));
  else b.legs[i].rotation.set(-0.5 * k, 0, swing.side * (0.1 + 1.2 * k)); // the foot out and forward
}

const STYLE = `
#race { position: fixed; top: max(14px, env(safe-area-inset-top)); left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 14px; padding: 8px 16px;
  border-radius: 14px; background: rgb(12 14 18 / 0.6); backdrop-filter: blur(10px); color: #f4ead2; font: 500 15px/1.2 system-ui, sans-serif; font-variant-numeric: tabular-nums; pointer-events: none; }
#race .pos { font: 400 22px/1 'Press Start 2P', ui-monospace, monospace; color: #ff5d6c; }
#race .pos small { font-size: 12px; color: rgb(244 234 210 / 0.6); }
#race .life { width: 90px; height: 6px; border-radius: 3px; background: rgb(255 255 255 / 0.15); overflow: hidden; }
#race .life i { display: block; height: 100%; background: #7ee0a1; transition: width 0.2s; }
#race .life i.low { background: #ff5d6c; }
#race-foe { position: fixed; left: 50%; bottom: 120px; transform: translateX(-50%); padding: 6px 12px; border-radius: 10px; background: rgb(12 14 18 / 0.6); color: #f4ead2; font: 600 14px system-ui, sans-serif; pointer-events: none; }
#race-count { position: fixed; inset: 0; display: grid; place-items: center; color: #ffb454; font: 400 clamp(60px, 14vw, 160px)/1 'Press Start 2P', ui-monospace, monospace; text-shadow: 0 0 30px rgb(255 180 84 / 0.7); pointer-events: none; }
#race-end { position: fixed; inset: 0; z-index: 6; display: grid; place-items: center; background: rgb(7 9 12 / 0.72); backdrop-filter: blur(6px); color: #f4ead2; font: 22px/1.3 'VT323', ui-monospace, monospace; }
#race-end .card { display: grid; gap: 14px; width: min(30rem, calc(100% - 32px)); padding: 26px; border: 2px solid #ff5d6c; background: #07090c; }
#race-end h2 { margin: 0; font: 400 clamp(18px, 4vw, 28px)/1.3 'Press Start 2P', ui-monospace, monospace; color: #ff5d6c; }
#race-end p { margin: 0; }
#race-end ol { margin: 0; padding-left: 1.6em; }
#race-end li.me { color: #ffb454; }
#race-end .acts { display: flex; flex-wrap: wrap; gap: 10px; }
#race-end button { padding: 10px 16px; border: 1px solid rgb(244 234 210 / 0.3); background: #0e1218; color: inherit; font: inherit; text-transform: uppercase; cursor: pointer; }
#race-end button:first-child { background: #ff5d6c; border-color: #ff5d6c; color: #07090c; }
body.in-garage #race, body.in-garage #race-foe { display: none; }
`;
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const time = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** The race drawn: the pack's bikes and its HUD (the gantry at the line is the track's, track.ts). `bike` is the player's (main.ts places its group). */
export function createRaceView(scene: THREE.Scene, race: Race, bike: BikeModel) {
  const rivals = race.racers.slice(1).map((r, i) => {
    const b = createBike(PAINTS[i % PAINTS.length], JACKETS[i % JACKETS.length], i % 3 ? 0xf2f2ee : 0x15171a);
    scene.add(b.group);
    return { r, b };
  });
  document.head.insertAdjacentHTML('beforeend', `<style>${STYLE}</style>`);
  const hud = document.body.appendChild(document.createElement('div'));
  hud.id = 'race';
  hud.innerHTML = '<span class="pos"></span><span class="far"></span><span class="time"></span><span class="life" title="Health"><i></i></span>';
  const [pos, far, clock, life] = ['.pos', '.far', '.time', '.life i'].map((s) => hud.querySelector(s) as HTMLElement);
  const foe = document.body.appendChild(document.createElement('div'));
  foe.id = 'race-foe';
  foe.hidden = true;
  const count = document.body.appendChild(document.createElement('div'));
  count.id = 'race-count';
  let ended = false;
  let shownCount = '';

  function results() {
    ended = true;
    const order = race.racers.slice().sort((a, b) => a.place - b.place);
    const me = race.player;
    const end = document.body.appendChild(document.createElement('div'));
    end.id = 'race-end';
    end.innerHTML = `<div class="card"><h2>${me.place === 1 ? 'You win' : `${ordinal(me.place)} place`}</h2>
      <p>${time(me.finished ?? race.clock)} for ${race.laps} laps, ${race.racers.length} riders.</p>
      <ol>${order.map((r) => `<li class="${r.player ? 'me' : ''}">${r.name}${r.finished !== null ? ` · ${time(r.finished)}` : ' · still riding'}</li>`).join('')}</ol>
      <div class="acts"><button type="button" id="race-again">Race again</button><button type="button" id="race-leave">Back to the parlour</button><button type="button" id="race-ride">Keep riding</button></div></div>`;
    end.querySelector('#race-again')!.addEventListener('click', () => location.reload());
    end.querySelector('#race-leave')!.addEventListener('click', () => (location.href = location.pathname));
    end.querySelector('#race-ride')!.addEventListener('click', () => end.remove());
    (end.querySelector('#race-again') as HTMLElement).focus();
  }

  const a = new THREE.Vector3();
  const b2 = new THREE.Vector3();
  const q0 = new THREE.Quaternion();
  const q1 = new THREE.Quaternion();
  return {
    /** Each frame, after main.ts has placed the player's bike: the player's rider, the pack between physics steps, the HUD. */
    update(alpha: number, dt: number, steer: number, speed: number) {
      const p = race.player;
      pose(bike, dt, speed, steer, p.swing, p.down);
      for (const { r, b } of rivals) {
        b.group.position.copy(a.set(r.prev[0], r.prev[1], r.prev[2]).lerp(b2.set(r.curr[0], r.curr[1], r.curr[2]), alpha));
        b.group.quaternion.slerpQuaternions(q0.set(r.prev[3], r.prev[4], r.prev[5], r.prev[6]), q1.set(r.curr[3], r.curr[4], r.curr[5], r.curr[6]), alpha);
        pose(b, dt, r.car.speed(), r.intent.steer, r.swing, r.down);
      }
      // HUD: place, distance, time, health; who rides alongside; the countdown; the results at the line.
      pos.innerHTML = `${ordinal(p.place)}<small>/${race.racers.length}</small>`;
      far.textContent = p.finished !== null ? 'across the line' : `Lap ${race.lapOf(p)}/${race.laps}`;
      clock.textContent = race.clock < 0 ? '0:00.0' : time(p.finished ?? race.clock);
      life.style.width = `${p.health * 100}%`;
      life.classList.toggle('low', p.health < 0.35);
      let near: Racer | null = null;
      let nearD = 3;
      for (const r of race.racers) {
        if (r === p || r.down > 0) continue;
        const d = Math.hypot(r.curr[0] - p.curr[0], r.curr[2] - p.curr[2]);
        if (d < nearD) [nearD, near] = [d, r];
      }
      foe.hidden = !near || race.phase !== 'race';
      if (near) {
        const bars = Math.max(0, Math.ceil(near.health * 5));
        foe.textContent = `${near.name} ${'▮'.repeat(bars)}${'▯'.repeat(5 - bars)} · J punch · K kick`;
      }
      const c = race.clock < 0 ? String(Math.ceil(-race.clock)) : race.clock < 0.8 ? 'GO' : '';
      if (c !== shownCount) count.textContent = shownCount = c;
      if (race.phase === 'done' && !ended) results();
    },
  };
}
