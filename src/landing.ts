// The front page: a game parlour. A walnut arcade cabinet (Tripo H3.1, public/arcade/cabinet.glb) stands in a room;
// floppy disks lie along the bottom, one per game. A disk flies into the cabinet's drive, the screen reads it, the camera
// goes into the screen, and the screen asks what that game needs. Each game loads only then (the drive is main.ts).
// ?play goes straight to the drive (the map's travel links reload into it).
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const params = new URLSearchParams(location.search);
const $ = (id: string) => document.getElementById(id) as HTMLElement;
const parlour = $('parlour');
const crt = $('pl-crt');

/** A setting kept in localStorage, where storage allows. */
function kept(key: string, value?: string | null): string | null {
  try {
    if (value === null) localStorage.removeItem(key);
    else if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return null; // no storage: the default
  }
}

interface Option { name: string; values: string[]; key?: string }
interface Game {
  id: 'road' | 'bike' | 'sudoku';
  title: string; kind: string; note: string; blurb: string; start: string; keys: string;
  plastic: string; ink: string; accent: string;
  options: Option[];
}
// Where each Open Road start goes (cities at the hour their concept art was set).
const PLACES: Record<string, string> = {
  'Where I left off': 'continue', Coast: '', Countryside: 'place=country', Mountains: 'place=mountains', Desert: 'place=desert',
  Prakashi: 'place=prakashi&t=19.5', Indrapuri: 'place=indrapuri&t=8', Saptadweep: 'place=saptadweep&t=20', Gulabgarh: 'place=gulabgarh&t=17',
  Sutanuti: 'place=sutanuti&t=18.2', Udyanapuri: 'place=udyanapuri&t=19.6', Himmarg: 'place=himmarg&t=15',
};
const GRAPHICS: Option = { name: 'Graphics', values: ['Auto', 'Low', 'Medium', 'High'], key: 'puzzlecafe.q' };
const GAMES: Game[] = [
  {
    id: 'road', title: 'Open Road', kind: 'Endless drive', plastic: '#1d1f24', ink: '#f2d14b', accent: '#ffb454', note: 'coast · hills · 7 cities',
    blurb: 'An endless, quiet drive: a coast, mountains, a desert and seven cities. Day turns to night as you go; stop for coffee at a paperboxd café, fill up when the tank runs low.',
    start: 'Start driving', keys: 'W A S D drive · Shift nitro · M map · B garage · P chase · H all keys',
    options: [
      { name: 'Start in', values: [...(kept('puzzlecafe.save') ? ['Where I left off'] : []), ...Object.keys(PLACES).filter((p) => p !== 'Where I left off')] },
      { name: 'Chase mode', values: ['Off', 'Easy', 'Normal', 'Hard'], key: 'puzzlecafe.chase' },
      GRAPHICS,
    ],
  },
  {
    id: 'bike', title: 'Knuckle Run', kind: 'Bike brawl racer', plastic: '#8f1d1d', ink: '#ef8fb7', accent: '#ff5d6c', note: 'race · punch · nitro',
    blurb: 'A pack of bikes, one race track, three laps, no rules. Trade punches and kicks on the way, and save the nitro for the last straight.',
    start: 'Start race', keys: 'W A S D ride · J punch · K kick · Shift nitro',
    options: [
      { name: 'Rivals', values: ['Rookies', 'Racers', 'Outlaws'], key: 'puzzlecafe.rivals' },
      { name: 'Pack', values: ['5 bikes', '9 bikes', '14 bikes'], key: 'puzzlecafe.pack' },
      { name: 'Police', values: ['Off', 'On'], key: 'puzzlecafe.racepolice' },
      GRAPHICS,
    ],
  },
  {
    id: 'sudoku', title: 'Sudoku', kind: 'Number puzzle', plastic: '#1f4f8a', ink: '#93cf8c', accent: '#7ee0a1', note: '9 × 9 · a new one daily',
    blurb: 'Nine rows, nine columns, nine boxes. One puzzle a day that everyone gets, or as many random ones as you like.',
    start: 'Start puzzle', keys: '1–9 fill · N notes · arrows move · Backspace clear · Z undo',
    options: [
      { name: 'Puzzle', values: ["Today's", 'Random'] },
      { name: 'Difficulty', values: ['Easy', 'Medium', 'Hard', 'Expert'], key: 'puzzlecafe.sudoku.level' },
      { name: 'Mistakes', values: ['Show', 'Hide'], key: 'puzzlecafe.sudoku.mistakes' },
    ],
  },
];

// ---------- starting a game: the CRT shows it loading, the parlour goes once the game is up

let leaveParlour = () => {};
async function launch(game: Game, search: string | null, load: () => Promise<unknown>) {
  $('pl-menu').hidden = true;
  $('pl-loading').hidden = false;
  $('pl-loading-kind').textContent = game.kind;
  $('pl-loading-title').textContent = game.title;
  $('pl-loading-note').textContent = game.keys;
  crt.hidden = false;
  crt.classList.add('on');
  parlour.style.setProperty('--accent', game.accent);
  leaveParlour(); // the parlour's renderer lets go of the GPU first
  if (search !== null) history.replaceState(null, '', `?${search}`);
  try {
    await load();
  } catch (error) {
    $('pl-loading-note').textContent = `This disk would not load (${error instanceof Error ? error.message : error}). Reload the page to try again.`;
    throw error;
  }
  parlour.remove();
  document.body.classList.add('driving');
}

function startGame(game: Game, picked: Record<string, string>) {
  for (const o of game.options) if (o.key) kept(o.key, o === GRAPHICS && picked[o.name] === 'Auto' ? null : picked[o.name].toLowerCase());
  if (game.id === 'road') {
    const search = ['play', PLACES[picked['Start in']], `chase=${picked['Chase mode'].toLowerCase()}`].filter(Boolean).join('&');
    return launch(game, search, () => import('./main.ts'));
  }
  if (game.id === 'sudoku') {
    return launch(game, 'sudoku', async () => {
      const { startSudoku } = await import('./sudoku.ts');
      startSudoku({ daily: picked.Puzzle !== 'Random', level: picked.Difficulty.toLowerCase(), showMistakes: picked.Mistakes !== 'Hide' });
    });
  }
  // One of the world's race tracks, picked at random when the race starts.
  const search = ['play', 'race=track', `rivals=${picked.Rivals.toLowerCase()}`, `pack=${parseInt(picked.Pack, 10)}`, `chase=${picked.Police === 'On' ? 'normal' : 'off'}`].filter(Boolean).join('&');
  return launch(game, search, () => import('./main.ts'));
}

if (params.has('play')) {
  void launch(GAMES[params.has('race') ? 1 : 0], null, () => import('./main.ts'));
} else if (params.has('sudoku')) {
  void startGame(GAMES[2], { Puzzle: params.get('sudoku') === 'random' ? 'Random' : "Today's", Difficulty: kept('puzzlecafe.sudoku.level') ?? 'medium', Mistakes: kept('puzzlecafe.sudoku.mistakes') === 'hide' ? 'Hide' : 'Show' });
} else {
  await openParlour();
}

// ---------- the parlour

async function openParlour() {
  const stage = $('pl-stage') as HTMLCanvasElement;
  const shelf = $('pl-shelf');
  const status = $('pl-status');
  const say = (text: string) => (status.innerHTML = `<b>puzzlecafe</b> · ${text}`);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const wait = (ms: number) => new Promise((done) => setTimeout(done, reduce ? 0 : ms));

  // Where things are on the cabinet, as fractions of its front (x left to right, y floor to top), read once off a
  // front view. Tripo's model faces +x, so it turns a quarter; its marquee says "pozzlecafe", so it is relettered.
  const CAB = { yaw: -Math.PI / 2, screen: [0.185, 0.82, 0.608, 0.81], marquee: [0.045, 0.955, 0.885, 0.978], slot: [0.497, 0.395], slotW: 0.14 };
  const ROOM = { src: '/arcade/room-parlour.jpg', horizon: 0.47, key: 0xffdcae, left: 0x2fb7c4, right: 0xff7a45 }; // the neighbourhood parlour
  const FOV = 35, TAN = Math.tan((FOV * Math.PI) / 360), NEAR = 0.9; // the disks hang 0.9 m from the lens
  const DISK_W = 0.09, DISK_H = 0.094; // a 3.5-inch disk, life size
  const PI = Math.PI; // light intensities below are the prototype's (three r147, legacy lights) times π

  const renderer = new THREE.WebGPURenderer({ canvas: stage, antialias: true });
  try {
    await renderer.init();
  } catch {
    say('this browser cannot draw the parlour');
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0806);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 60);
  scene.add(camera);
  const home = { pos: new THREE.Vector3(0, 1, 4.2), look: new THREE.Vector3(0, 0.74, 0) };
  const cam = { pos: home.pos.clone(), look: home.look.clone() };
  let zoom = 0; // 0 in the room, 1 at the screen

  // Sound, all synthesised: a disk going in, the drive seeking, a boot jingle.
  let audio: AudioContext | null = null;
  let soundOn = kept('puzzlecafe.parloursound') !== 'off';
  function blip(freq: number, at: number, len: number, type: OscillatorType = 'square', vol = 0.05) {
    if (!soundOn) return;
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') void audio.resume();
      const osc = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime + at;
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + len);
    } catch {
      soundOn = false; // no audio here: carry on silently
    }
  }
  const sfx = {
    pick: () => blip(660, 0, 0.07),
    clack: () => (blip(95, 0, 0.09, 'sawtooth', 0.12), blip(60, 0.05, 0.14, 'triangle', 0.12)),
    seek: () => { for (let i = 0; i < 13; i++) blip(70 + ((i * 37) % 90), 0.1 + i * 0.11, 0.05, 'sawtooth', 0.04); },
    boot: () => [392, 523, 659, 784].forEach((f, i) => blip(f, 1.75 + i * 0.09, 0.14)),
    start: () => (blip(988, 0, 0.08), blip(1319, 0.08, 0.3)),
  };

  // The room: a picture on a wall behind the cabinet, which also lights it.
  const loader = new THREE.TextureLoader();
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(16, 9), new THREE.MeshBasicMaterial({ color: 0xdcdcdc, toneMapped: false }));
  wall.position.z = -6;
  scene.add(wall);
  const sky = new THREE.HemisphereLight(0x9fb4ff, 0x2a1a10, 0.4 * PI);
  const key = new THREE.DirectionalLight(ROOM.key, 1.5 * PI);
  key.position.set(0.8, 3.4, 2.6);
  const left = new THREE.PointLight(ROOM.left, 1.3 * PI, 6, 1), right = new THREE.PointLight(ROOM.right, 1.3 * PI, 6, 1);
  left.position.set(-1.7, 1.3, 0.2);
  right.position.set(1.7, 1.5, 0.2);
  const lamp = new THREE.PointLight(0xfff0d8, 0.55 * PI, 2.2, 1); // rides with the camera, for the disks
  lamp.position.set(0, -0.05, -0.35);
  camera.add(lamp);
  scene.add(sky, key, left, right);
  loader.load(ROOM.src, (picture) => {
    picture.colorSpace = THREE.SRGBColorSpace;
    wall.material.map = picture;
    wall.material.needsUpdate = true;
    const around = picture.clone(); // not a true panorama, but its colours are the room's
    around.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = around;
  });

  // A soft shadow where the cabinet stands.
  const blob = document.createElement('canvas');
  blob.width = blob.height = 128;
  const bg = blob.getContext('2d')!, fade = bg.createRadialGradient(64, 64, 8, 64, 64, 64);
  fade.addColorStop(0, 'rgba(0,0,0,0.85)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  bg.fillStyle = fade;
  bg.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blob), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.004, 0.05);
  scene.add(shadow);

  // Canvases drawn by the page and laid over the model: its screen and its marquee.
  function canvasPanel(w: number, h: number) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
    mesh.visible = false;
    return { g: canvas.getContext('2d')!, texture, mesh };
  }
  const screen = canvasPanel(640, 480);
  const sign = canvasPanel(1024, 168);
  function paintSign() {
    const { g } = sign, W = 1024, H = 168;
    g.fillStyle = '#0d0b09';
    g.fillRect(0, 0, W, H);
    ['#2a9d8f', '#e76f51', '#e9c46a'].forEach((c, i) => { // the side art's three stripes, both ends
      g.fillStyle = c;
      for (const x of [26, W - 176]) g.fillRect(x, 38 + i * 32, 150, 22);
    });
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '112px "Yellowtail", cursive';
    g.shadowColor = '#ffb454';
    g.shadowBlur = 28;
    g.fillStyle = '#fff1d6';
    g.fillText('puzzlecafe', W / 2, H / 2 + 4);
    g.shadowBlur = 0;
    g.fillText('puzzlecafe', W / 2, H / 2 + 4);
    sign.texture.needsUpdate = true;
  }
  paintSign();
  const glow = new THREE.PointLight(0xffb454, 0.8 * PI, 1.6, 1);
  const machine = { group: new THREE.Group(), screen: null as null | { center: THREE.Vector3; normal: THREE.Vector3; w: number; h: number }, slot: new THREE.Vector3(), slotW: CAB.slotW };
  machine.group.add(screen.mesh, sign.mesh, glow);
  scene.add(machine.group);
  function place(mesh: THREE.Mesh, center: THREE.Vector3, normal: THREE.Vector3, w: number, h: number) {
    mesh.scale.set(w, h, 1);
    mesh.position.copy(center);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    mesh.visible = true;
  }
  function setScreen(center: THREE.Vector3, normal: THREE.Vector3, w: number, h: number) {
    place(screen.mesh, center, normal, w, h);
    glow.position.copy(center).addScaledVector(normal, 0.3);
    machine.screen = { center: center.clone(), normal: normal.clone(), w, h };
  }
  function screenPose() { // where the camera sits for the screen to fill the view
    const { center, normal, w, h } = machine.screen!;
    const far = Math.max(h / 2 / TAN, w / 2 / (TAN * camera.aspect));
    return { pos: center.clone().addScaledVector(normal, far), look: center.clone() };
  }

  let mode: 'idle' | 'read' | 'title' = 'idle', readK = 0;
  let game = GAMES[0];
  const lines = document.createElement('canvas'); // scanlines and a vignette, drawn once
  lines.width = 640;
  lines.height = 480;
  {
    const g = lines.getContext('2d')!;
    g.fillStyle = 'rgba(0,0,0,0.3)';
    for (let y = 0; y < 480; y += 3) g.fillRect(0, y, 640, 1);
    const v = g.createRadialGradient(320, 240, 170, 320, 240, 420);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.75)');
    g.fillStyle = v;
    g.fillRect(0, 0, 640, 480);
  }
  function drawScreen(t: number) {
    const { g } = screen;
    const text = (s: string, y: number, px: number, colour: string, font = 'Press Start 2P') => {
      g.font = `${px}px "${font}", monospace`;
      g.fillStyle = colour;
      g.fillText(s, 320, y);
    };
    g.fillStyle = '#07090c';
    g.fillRect(0, 0, 640, 480);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (mode === 'idle') {
      for (let i = 0; i < 40; i++) { // a slow starfield
        const x = (i * 97.3 + t * (6 + (i % 5) * 7)) % 640, y = (i * 53.7) % 480;
        g.fillStyle = i % 3 ? '#39424f' : '#8a94a6';
        g.fillRect(x, y, 3, 3);
      }
      text('PUZZLECAFE', 150, 46, '#ffb454');
      text('GAME PARLOUR', 204, 20, '#f4ead2');
      if (t % 1.1 < 0.7) text('INSERT DISK', 300, 30, '#7ee0a1');
      text(`${GAMES.length} DISKS ON THE COUNTER`, 400, 30, '#8a94a6', 'VT323');
    } else {
      const reading = mode === 'read' && readK < 0.5, k = mode === 'read' ? (reading ? readK / 0.5 : (readK - 0.5) / 0.5) : 1;
      text(reading ? 'READING DISK A:' : 'LOADING', 130, 22, '#f4ead2');
      if (reading) text(`TRACK ${String(Math.round(k * 79)).padStart(2, '0')} / 79`, 215, 40, '#8a94a6', 'VT323');
      else text(game.title.toUpperCase(), 215, game.title.length > 8 ? 38 : 50, game.accent);
      g.strokeStyle = game.accent;
      g.lineWidth = 4;
      g.strokeRect(120, 300, 400, 36);
      g.fillStyle = game.accent;
      for (let i = 0; i < Math.round(k * 24); i++) g.fillRect(128 + i * 16, 308, 12, 20);
      text(game.kind.toUpperCase(), 400, 32, '#8a94a6', 'VT323');
    }
    g.drawImage(lines, 0, 0);
    screen.texture.needsUpdate = true;
    glow.color.set(mode === 'idle' ? '#ffb454' : game.accent);
    glow.intensity = (0.7 + Math.sin(t * 9) * 0.06) * PI;
  }

  // A stand-in cabinet of boxes while the model loads, or if it cannot.
  const stand = new THREE.Group();
  {
    const stuff = (c: number, metalness = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, metalness });
    const wood = stuff(0x4a2c1a), dark = stuff(0x131313);
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, tilt = 0) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      box.position.set(x, y, z);
      box.rotation.x = tilt;
      stand.add(box);
    };
    add(0.7, 0.9, 0.72, 0, 0.45, -0.05, wood);
    add(0.7, 0.85, 0.5, 0, 1.325, -0.16, wood);
    add(0.72, 0.14, 0.36, 0, 0.96, 0.2, wood, 0.14);
    add(0.62, 0.52, 0.04, 0, 1.3, 0.1, dark, -0.22);
    add(0.7, 0.2, 0.12, 0, 1.66, 0.08, new THREE.MeshBasicMaterial({ color: 0xffc777 }));
    add(0.22, 0.055, 0.02, 0, 0.7, 0.315, stuff(0xd8cfb4));
    add(0.3, 0.36, 0.02, 0, 0.34, 0.315, stuff(0x5a5d62, 0.6));
    machine.group.add(stand);
    const n = new THREE.Vector3(0, Math.sin(0.22), Math.cos(0.22));
    setScreen(new THREE.Vector3(0, 1.3, 0.1).addScaledVector(n, 0.03), n, 0.5, 0.375);
    machine.slot.set(0, 0.7, 0.325);
  }
  // The cabinet: stood on the floor, 1.75 m tall; its screen and marquee found by casting rays at its front.
  async function loadCabinet() {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/arcade/cabinet.glb');
    const model = gltf.scene;
    model.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const m = part.material as THREE.MeshStandardMaterial;
      for (const map of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap]) if (map) map.anisotropy = 8;
      m.envMapIntensity = 0.9;
    });
    model.rotation.y = CAB.yaw;
    const box = new THREE.Box3().setFromObject(model);
    model.scale.multiplyScalar(1.75 / (box.max.y - box.min.y));
    box.setFromObject(model);
    model.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    model.updateMatrixWorld(true);
    box.setFromObject(model);
    const ray = new THREE.Raycaster(), W = box.max.x - box.min.x, H = box.max.y - box.min.y;
    const front = (u: number, v: number) => { // the model's surface at a spot on its front
      ray.set(new THREE.Vector3(box.min.x + u * W, box.min.y + v * H, box.max.z + 1), new THREE.Vector3(0, 0, -1));
      const hit = ray.intersectObject(model, true)[0];
      if (!hit) throw new Error(`nothing on the cabinet's front at ${u}, ${v}`);
      return hit.point;
    };
    // A flat panel over a patch of the front, tilted as the patch is and lifted clear of its highest point (a CRT's
    // glass bulges).
    const panel = ([x0, x1, y0, y1]: number[]) => {
      const mid = (x0 + x1) / 2, top = front(mid, y1 - (y1 - y0) * 0.15), foot = front(mid, y0 + (y1 - y0) * 0.15);
      const up = top.clone().sub(foot).normalize(), normal = new THREE.Vector3(0, -up.z, up.y);
      const center = top.add(foot).multiplyScalar(0.5);
      let lift = 0;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) lift = Math.max(lift, front(x0 + (x1 - x0) * (0.1 + 0.2 * i), y0 + (y1 - y0) * (0.1 + 0.2 * j)).sub(center).dot(normal));
      return { center: center.addScaledVector(normal, lift + 0.005), normal, w: (x1 - x0) * W, h: ((y1 - y0) * H) / up.y };
    };
    const tube = panel(CAB.screen), board = panel(CAB.marquee);
    machine.group.remove(stand);
    machine.group.add(model);
    setScreen(tube.center, tube.normal, tube.w, tube.h);
    place(sign.mesh, board.center, board.normal, board.w, board.h);
    machine.slot.copy(front(CAB.slot[0], CAB.slot[1]));
  }

  // The disks: life-size 3.5-inch floppies with handwritten labels, hanging in front of the lens.
  const outline = new THREE.Shape();
  outline.moveTo(-DISK_W / 2, -DISK_H / 2);
  outline.lineTo(DISK_W / 2, -DISK_H / 2);
  outline.lineTo(DISK_W / 2, DISK_H / 2 - 0.006);
  outline.lineTo(DISK_W / 2 - 0.006, DISK_H / 2); // the clipped corner
  outline.lineTo(-DISK_W / 2, DISK_H / 2);
  outline.closePath();
  const diskShape = new THREE.ExtrudeGeometry(outline, { depth: 0.0033, bevelEnabled: false });
  diskShape.translate(0, 0, -0.00165);
  { // label UVs: 0–1 across the face (the extrusion's own are in metres)
    const pos = diskShape.getAttribute('position'), uv = diskShape.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / DISK_W + 0.5, pos.getY(i) / DISK_H + 0.5);
  }
  function paintDisk(g: CanvasRenderingContext2D, d: Game) {
    g.fillStyle = d.plastic;
    g.fillRect(0, 0, 512, 536);
    g.fillStyle = 'rgba(255,255,255,0.07)';
    g.fillRect(0, 0, 512, 6);
    g.fillRect(0, 0, 6, 536);
    const steel = g.createLinearGradient(132, 0, 392, 0); // the shutter
    steel.addColorStop(0, '#9aa0a6');
    steel.addColorStop(0.5, '#e3e6e8');
    steel.addColorStop(1, '#8d9399');
    g.fillStyle = steel;
    g.fillRect(132, 0, 260, 176);
    g.fillStyle = d.plastic;
    g.fillRect(288, 22, 62, 130);
    g.fillStyle = 'rgba(255,255,255,0.2)'; // the arrow that says which way in
    g.beginPath();
    g.moveTo(60, 24);
    g.lineTo(84, 60);
    g.lineTo(36, 60);
    g.fill();
    g.fillStyle = '#f1e9d2'; // the paper label
    g.fillRect(40, 214, 432, 322);
    g.fillStyle = d.ink;
    g.fillRect(40, 214, 432, 44);
    g.strokeStyle = 'rgba(40,60,110,0.3)';
    g.lineWidth = 2;
    for (let y = 356; y < 520; y += 54) {
      g.beginPath();
      g.moveTo(62, y);
      g.lineTo(450, y);
      g.stroke();
    }
    g.save();
    g.translate(256, 318);
    g.rotate(-0.035);
    g.textAlign = 'center';
    g.fillStyle = '#1c2a4a';
    g.font = `${d.title.length > 9 ? 56 : 68}px "Permanent Marker", cursive`;
    g.fillText(d.title, 0, 22);
    g.font = '34px "Permanent Marker", cursive';
    g.fillStyle = '#44506b';
    g.fillText(d.note, 0, 80);
    g.restore();
    g.font = '30px "VT323", monospace';
    g.textAlign = 'left';
    g.fillStyle = '#6a6455';
    g.fillText(`DISK ${GAMES.indexOf(d) + 1} OF ${GAMES.length} · 1.44 MB`, 62, 500);
  }
  let hot = -1, rest = 1;
  const disks = GAMES.map((d, i) => {
    const face = document.createElement('canvas');
    face.width = 512;
    face.height = 536;
    const texture = new THREE.CanvasTexture(face);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const paint = () => {
      paintDisk(face.getContext('2d')!, d);
      texture.needsUpdate = true;
    };
    paint();
    const mesh = new THREE.Mesh(diskShape, [new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5 }), new THREE.MeshStandardMaterial({ color: d.plastic, roughness: 0.5 })]);
    camera.add(mesh);
    const button = document.createElement('button');
    button.className = 'disk';
    button.id = `pl-disk-${d.id}`;
    button.type = 'button';
    button.innerHTML = `<b>${d.title}</b><span>${d.kind}</span>`;
    button.addEventListener('click', () => void insert(i));
    for (const on of ['pointerenter', 'focus']) button.addEventListener(on, () => (hot = i));
    for (const off of ['pointerleave', 'blur']) button.addEventListener(off, () => hot === i && (hot = -1));
    shelf.append(button);
    return { mesh, button, paint, at: new THREE.Vector3(), lean: (i - 1) * -0.05, lift: 0, drop: 0, held: false };
  });
  shelf.addEventListener('keydown', (e) => { // arrows walk along the counter
    const step = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    const i = disks.findIndex((d) => d.button === document.activeElement);
    if (step && i >= 0) disks[(i + step + disks.length) % disks.length].button.focus();
  });
  // Canvas text needs its fonts asked for by name; repaint when they arrive.
  void Promise.all(['68px "Permanent Marker"', '30px "VT323"', '20px "Press Start 2P"', '112px "Yellowtail"'].map((f) => document.fonts.load(f))).then(
    () => (disks.forEach((d) => d.paint()), paintSign()),
    () => undefined,
  );

  let state: 'idle' | 'busy' | 'menu' = 'idle', paused = false, running = true;
  function layout() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    home.pos.z = Math.max(4.2, 0.78 / (TAN * camera.aspect)); // far enough back on a narrow phone, clear of the controls
    if (state === 'idle') cam.pos.copy(home.pos);
    // The wall covers the view with room to spare, its horizon at the camera's eye height.
    const seen = 2 * (home.pos.z + 6) * TAN * 1.14, size = Math.max(seen / 9, (seen * camera.aspect) / 16);
    wall.scale.setScalar(size);
    wall.position.y = home.pos.y + (ROOM.horizon - 0.5) * 9 * size;
    // The disks along the bottom, and a button over each.
    const high = 2 * NEAR * TAN, wide = high * camera.aspect, perMetre = h / high;
    rest = Math.min(1, (wide * 0.9) / (disks.length * 0.112));
    disks.forEach((d, i) => {
      d.at.set((i - (disks.length - 1) / 2) * 0.128 * rest, -high / 2 + (DISK_H * rest) / 2 + high * 0.115, -NEAR);
      const bw = DISK_W * rest * perMetre, bh = DISK_H * rest * perMetre;
      Object.assign(d.button.style, { left: `${w / 2 + d.at.x * perMetre - bw / 2}px`, top: `${h / 2 - d.at.y * perMetre - bh / 2}px`, width: `${bw}px`, height: `${bh}px` });
    });
  }

  // Tweens: a step function run every frame until its time is up.
  const tweens = new Set<(now: number) => void>();
  function tween(ms: number, step: (k: number) => void) {
    return new Promise<void>((done) => {
      const t0 = performance.now(), length = reduce ? 1 : ms;
      const run = (now: number) => {
        const k = Math.min(1, Math.max(0, (now - t0) / length));
        step(k);
        if (k === 1) {
          tweens.delete(run);
          done();
        }
      };
      tweens.add(run);
    });
  }
  const arc = (out: THREE.Vector3, a: THREE.Vector3, over: THREE.Vector3, b: THREE.Vector3, e: number) => { // a quadratic Bézier
    const r = 1 - e;
    return out.set(r * r * a.x + 2 * r * e * over.x + e * e * b.x, r * r * a.y + 2 * r * e * over.y + e * e * b.y, r * r * a.z + 2 * r * e * over.z + e * e * b.z);
  };
  const slideOthers = (held: (typeof disks)[number], from: number, to: number) => tween(600, (k) => disks.forEach((o) => o !== held && (o.drop = from + (to - from) * ease(k))));
  const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)); // label up, shutter first
  const top = $('pl-top');

  async function insert(i: number) {
    if (state !== 'idle' || !machine.screen) return;
    state = 'busy';
    game = GAMES[i];
    const d = disks[i];
    d.held = true;
    hot = -1;
    parlour.style.setProperty('--accent', game.accent);
    shelf.classList.add('away');
    top.classList.add('away');
    sfx.pick();
    // The disk leaves the lens, turns flat and flies to the slot…
    scene.attach(d.mesh);
    const p0 = d.mesh.position.clone(), q0 = d.mesh.quaternion.clone(), s0 = d.mesh.scale.x;
    const s1 = (machine.slotW / DISK_W) * 0.92, long = DISK_H * s1;
    const p1 = machine.slot.clone();
    p1.z += long / 2 + 0.05;
    const over = p0.clone().lerp(p1, 0.5);
    over.y += 0.32;
    void slideOthers(d, 0, -0.34);
    await tween(950, (k) => {
      const e = ease(k);
      arc(d.mesh.position, p0, over, p1, e);
      d.mesh.quaternion.slerpQuaternions(q0, flat, e);
      d.mesh.scale.setScalar(s0 + (s1 - s0) * e);
    });
    // …and is swallowed.
    sfx.clack();
    await tween(380, (k) => (d.mesh.position.z = p1.z - (long + 0.06) * k * k));
    d.mesh.visible = false;
    // The drive reads it while the camera goes in to the screen.
    mode = 'read';
    readK = 0;
    sfx.seek();
    sfx.boot();
    await wait(300);
    const from = { pos: cam.pos.clone(), look: cam.look.clone() }, to = screenPose();
    await tween(1900, (k) => {
      const e = ease(k);
      cam.pos.lerpVectors(from.pos, to.pos, e);
      cam.look.lerpVectors(from.look, to.look, e);
      zoom = e;
      readK = k;
    });
    mode = 'title';
    openMenu();
  }
  function openMenu() {
    $('pl-kind').textContent = game.kind;
    $('pl-title').textContent = game.title;
    $('pl-blurb').textContent = game.blurb;
    $('pl-keys').textContent = game.keys;
    $('pl-start').textContent = game.start;
    $('pl-options').innerHTML = game.options
      .map((o, n) => {
        const keptValue = o.key ? kept(o.key) : null;
        const pick = Math.max(0, o.values.findIndex((v) => v.toLowerCase() === keptValue));
        return `<fieldset class="chips"><legend>&gt; ${o.name}</legend>${o.values
          .map((v, j) => `<label><input type="radio" name="${o.name}" id="pl-opt-${game.id}-${n}-${j}" value="${v}"${j === pick ? ' checked' : ''} />${v}</label>`)
          .join('')}</fieldset>`;
      })
      .join('');
    $('pl-menu').hidden = false;
    $('pl-loading').hidden = true;
    crt.hidden = false;
    crt.scrollTop = 0;
    requestAnimationFrame(() => crt.classList.add('on'));
    state = 'menu';
    setTimeout(() => (paused = state === 'menu'), 300); // the room is hidden now: stop drawing it
    $('pl-start').focus({ preventScroll: true });
  }
  $('pl-options').addEventListener('submit', (e) => {
    e.preventDefault();
    if (state !== 'menu') return;
    sfx.start();
    state = 'busy';
    const picked = Object.fromEntries([...new FormData(e.target as HTMLFormElement)].map(([k, v]) => [k, String(v)]));
    void startGame(game, picked);
  });
  async function eject() {
    if (state !== 'menu') return;
    state = 'busy';
    paused = false;
    crt.classList.remove('on');
    await wait(260);
    crt.hidden = true;
    mode = 'idle';
    const from = { pos: cam.pos.clone(), look: cam.look.clone() };
    await tween(1300, (k) => {
      const e = ease(k);
      cam.pos.lerpVectors(from.pos, home.pos, e);
      cam.look.lerpVectors(from.look, home.look, e);
      zoom = 1 - e;
    });
    // The disk comes back out and flies home.
    const d = disks[GAMES.indexOf(game)], inside = d.mesh.position.z, out = inside + DISK_H * d.mesh.scale.x + 0.06;
    d.mesh.visible = true;
    sfx.clack();
    await tween(320, (k) => (d.mesh.position.z = inside + (out - inside) * (1 - (1 - k) * (1 - k))));
    camera.attach(d.mesh);
    const p0 = d.mesh.position.clone(), q0 = d.mesh.quaternion.clone(), s0 = d.mesh.scale.x;
    const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.3, 0, d.lean)), over = p0.clone().lerp(d.at, 0.5);
    over.y += 0.12;
    void slideOthers(d, -0.34, 0);
    await tween(850, (k) => {
      const e = ease(k);
      arc(d.mesh.position, p0, over, d.at, e);
      d.mesh.quaternion.slerpQuaternions(q0, q1, e);
      d.mesh.scale.setScalar(s0 + (rest - s0) * e);
    });
    d.held = false;
    shelf.classList.remove('away');
    top.classList.remove('away');
    state = 'idle';
    d.button.focus({ preventScroll: true });
  }
  $('pl-eject').addEventListener('click', () => void eject());
  addEventListener('keydown', (e) => e.key === 'Escape' && void eject());

  const sound = $('pl-sound');
  const showSound = () => {
    sound.setAttribute('aria-pressed', String(soundOn));
    sound.textContent = soundOn ? 'Sound on' : 'Sound off';
  };
  showSound();
  sound.addEventListener('click', () => {
    soundOn = !soundOn;
    kept('puzzlecafe.parloursound', soundOn ? 'on' : 'off');
    showSound();
  });

  const pointer = { x: 0, y: 0 }, drift = { x: 0, y: 0 };
  parlour.addEventListener('pointermove', (e) => {
    pointer.x = (e.clientX / innerWidth - 0.5) * 2;
    pointer.y = (e.clientY / innerHeight - 0.5) * 2;
  });
  function frame(now: number) {
    if (!running) return;
    requestAnimationFrame(frame);
    for (const run of tweens) run(now);
    if (paused) return;
    const t = now / 1000, still = reduce ? 0 : 1;
    drift.x += (pointer.x - drift.x) * 0.05;
    drift.y += (pointer.y - drift.y) * 0.05;
    camera.position.copy(cam.pos); // the room shifts a little with the pointer, less as the camera goes in
    camera.position.x += drift.x * 0.16 * (1 - zoom) * still;
    camera.position.y -= drift.y * 0.06 * (1 - zoom) * still;
    camera.lookAt(cam.look);
    disks.forEach((d, i) => {
      if (d.held) return;
      d.lift += ((hot === i ? 1 : 0) - d.lift) * 0.16;
      d.mesh.position.set(d.at.x, d.at.y + d.drop + d.lift * 0.014 * rest + Math.sin(t * 1.3 + i * 2) * 0.002 * still, d.at.z + d.lift * 0.05);
      d.mesh.rotation.set(-0.3 + d.lift * 0.3, Math.sin(t * 2 + i) * 0.1 * d.lift * still, d.lean * (1 - d.lift));
      d.mesh.scale.setScalar(rest);
    });
    drawScreen(t);
    renderer.render(scene, camera);
  }
  leaveParlour = () => {
    running = false;
    renderer.dispose();
  };

  layout();
  new ResizeObserver(layout).observe(stage);
  requestAnimationFrame(frame);
  loadCabinet().then(
    () => say('pick a disk'),
    (error) => {
      console.warn('the cabinet did not load:', error);
      say('pick a disk');
    },
  );
  if (params.has('debug')) Object.assign(globalThis, { parlour: { scene, camera, cam, machine, disks, insert, eject } });
}
