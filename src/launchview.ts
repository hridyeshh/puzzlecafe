// The launch site's buildings, made when the car comes near it, as the airport's are (airportview.ts): the rocket on its
// stand with the ship on top, its tower, lightning masts, the assembly hall, tanks, the countdown board, and the pad the
// ship comes back to. In the site's own frame: x to the left of the way out to sea, z along it, the rocket at (0, 0).
import * as THREE from 'three/webgpu';
import { attribute, cameraWorldMatrix, color, exp, fract, mix, mx_fractal_noise_float, positionLocal, smoothstep, step, texture, time, uniform, uv, varying, vec3, vec4 } from 'three/tsl';
import { lamp, std } from './airportview.ts';
import { night } from './daylight.ts';
import { RAPIER, addFixed } from './physics.ts';
import { canvasTexture, kit } from './props.ts';
import { LOOKS } from './space/looks.ts';
import { BOOSTER, createBooster, createShip, flown } from './space/ship.ts';
import { BOARD, HALL, LANDING, type Launch, PAD, launchRoads } from './world/launch.ts';

const PAINT = 0.075; // m over the ground: just over the road's surface (chunk.ts)
const STAND = 8.4; // m up: where the booster's engines hang
export const SEAT = STAND + 1.8 + BOOSTER.long + 9.2; // m up the ship's middle is, on top of it all
const PUFFS = 56;

export function createLaunchView(physics: RAPIER.World, l: Launch, origin: { x: number; z: number }) {
  const group = new THREE.Group();
  const body = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(l.x - origin.x, 0, l.z - origin.z).setRotation({ x: 0, y: Math.sin(l.yaw / 2), z: 0, w: Math.cos(l.yaw / 2) }));
  const placed = { x: origin.x, z: origin.z };
  const y0 = l.level;
  const k = kit();
  const solid = (w: number, h: number, d: number, x: number, y: number, z: number) => addFixed(physics, RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y0 + y, z), body);
  const block = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, hard = true) => {
    k.add(m, new THREE.BoxGeometry(w, h, d), x, y0 + y + h / 2, z);
    if (hard) solid(w, h, d, x, y + h / 2, z);
  };
  /** A bar from one point to another. */
  const bar = (m: THREE.Material, a: [number, number, number], b: [number, number, number], r: number) => {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const way = q.clone().sub(p);
    const g = new THREE.CylinderGeometry(r, r, way.length(), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize()));
    k.add(m, g, (p.x + q.x) / 2, y0 + (p.y + q.y) / 2, (p.z + q.z) / 2);
  };
  const flat = <M extends THREE.Material>(m: M): M => Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
  const [white, yellow, ground] = [flat(std(0xeeeeea, 0.8)), flat(std(0xe3b233, 0.8)), flat(std(0x9a968d, 0.95))];
  {
    // The pad's concrete, blackened round the stand.
    const r = positionLocal.xz.length();
    const burnt = smoothstep(26, 8, r.add(mx_fractal_noise_float(positionLocal.mul(0.16), 3, 2.2, 0.5).mul(9)));
    ground.colorNode = mix(vec3(0.33, 0.315, 0.285), vec3(0.06, 0.055, 0.05), burnt.mul(0.85));
  }
  const [plaster, steel, dark, grey] = [std(0xe9e7e1, 0.85), std(0x8d3d2c, 0.7, 0.2), std(0x24282d, 0.7), std(0x8f959b, 0.6, 0.3)];
  const [bulb, flood] = [lamp(0xfff1d0, 14), lamp(0xfff6e0, 9, 0.05)];
  const beacon = std(0x331111, 0.5);
  beacon.emissiveNode = color(0xff2a1a).mul(step(0.55, fract(time.mul(0.6))).mul(night.mul(18).add(1)));
  const textures: THREE.Texture[] = [];
  const words = (text: string, w: number, h: number, size: number, ink = '#ffffff') => {
    const t = canvasTexture(w, h, (g) => {
      g.fillStyle = ink;
      g.font = `600 ${size}px ui-serif, Georgia, serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, w / 2, h / 2);
    });
    textures.push(t);
    return t;
  };
  const written = (t: THREE.Texture, hex: number, shine: number) => {
    const m = flat(std(hex, 0.7));
    m.opacityNode = texture(t).a;
    m.transparent = true;
    m.emissiveNode = color(0xffe2b0).mul(night.mul(shine));
    return m;
  };

  // ---------- the pad, and what is painted on it

  const disc = (m: THREE.Material, r0: number, r1: number, x: number, z: number, lift = 0) => k.add(m, (r0 ? new THREE.RingGeometry(r0, r1, 72) : new THREE.CircleGeometry(r1, 72)).rotateX(-Math.PI / 2), x, y0 + PAINT + lift, z);
  disc(ground, 0, PAD, 0, 0);
  disc(yellow, 33.4, 34, 0, 0, 0.01);
  disc(white, PAD - 1.2, PAD - 0.6, 0, 0, 0.01);
  const mark = (m: THREE.Material, w: number, d: number, x: number, z: number, yaw = 0) => k.add(m, new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), x, y0 + PAINT + 0.012, z, yaw);
  for (const s of [-1, 1]) {
    mark(yellow, 0.35, 7.4, BOARD.v + s * 2.6, BOARD.u);
    mark(yellow, 5.5, 0.35, BOARD.v, BOARD.u + s * 3.6);
  }
  const board = words('BOARD', 512, 128, 104);
  k.add(written(board, 0xf2f0ea, 0.8), new THREE.PlaneGeometry(4.6, 1.15).rotateX(-Math.PI / 2), BOARD.v, y0 + PAINT + 0.014, BOARD.u - 5, Math.PI);
  // The landing pad: rings, and a cross to come down on.
  const landing = flat(std(0x55575a, 0.95));
  disc(landing, 0, LANDING.r, LANDING.v, LANDING.u);
  disc(white, LANDING.r - 1.6, LANDING.r - 0.8, LANDING.v, LANDING.u, 0.01);
  disc(yellow, 12.6, 13.8, LANDING.v, LANDING.u, 0.01);
  mark(white, 1.4, 14, LANDING.v, LANDING.u);
  mark(white, 14, 1.4, LANDING.v, LANDING.u);
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12;
    k.add(bulb, new THREE.BoxGeometry(0.4, 0.3, 0.4), LANDING.v + Math.cos(a) * (LANDING.r + 1), y0 + 0.15, LANDING.u + Math.sin(a) * (LANDING.r + 1));
    if (i % 2 === 0 && Math.abs(Math.sin(a) + 1) > 0.08) k.add(bulb, new THREE.BoxGeometry(0.4, 0.3, 0.4), Math.cos(a) * (PAD + 1), y0 + 0.15, Math.sin(a) * (PAD + 1));
  }
  for (const r of launchRoads()) {
    if (r.half < 8) continue;
    const [[u0, v0], [u1, v1]] = [r.from, r.to];
    const [n, along] = [Math.floor(Math.hypot(u1 - u0, v1 - v0) / 12), Math.abs(u1 - u0) > Math.abs(v1 - v0)];
    for (let i = 1; i < n; i++) {
      const [u, v] = [u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * i) / n];
      if (Math.hypot(u, v) > PAD + 4) mark(yellow, along ? 0.3 : 5, along ? 5 : 0.3, v, u);
    }
  }

  // ---------- the stand: a thick ring on six legs, over a steel plate

  k.add(dark, new THREE.CylinderGeometry(7.4, 7.8, 2.2, 36, 1, true), 0, y0 + STAND - 1.1, 0);
  k.add(dark, new THREE.CylinderGeometry(4.9, 4.9, 2.2, 36, 1, true).scale(-1, 1, 1), 0, y0 + STAND - 1.1, 0);
  for (const y of [STAND, STAND - 2.2]) k.add(dark, new THREE.RingGeometry(4.9, y === STAND ? 7.4 : 7.8, 36).rotateX(y === STAND ? -Math.PI / 2 : Math.PI / 2), 0, y0 + y, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + 0.5;
    bar(dark, [Math.cos(a) * 6.3, STAND - 2, Math.sin(a) * 6.3], [Math.cos(a) * 7.2, 0, Math.sin(a) * 7.2], 0.75);
  }
  k.add(grey, new THREE.CylinderGeometry(5.6, 6.2, 0.9, 6), 0, y0 + 0.45, 0);
  solid(15, 60, 15, 0, 30, 0);

  // ---------- the tower: four columns, floors, braces, and arms to the rocket that swing away

  const [tx, half, tall] = [15.5, 4, 84];
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) block(steel, 0.7, tall, 0.7, tx + i * half, 0, j * half, false);
  for (let y = 6; y <= tall; y += 6) {
    for (const s of [-1, 1]) {
      block(steel, half * 2, 0.4, 0.4, tx, y, s * half, false);
      block(steel, 0.4, 0.4, half * 2, tx + s * half, y, 0, false);
      const up = (y / 6) % 2 ? 1 : -1;
      bar(steel, [tx - half * up, y - 6, s * half], [tx + half * up, y, s * half], 0.16);
      bar(steel, [tx + s * half, y - 6, -half * up], [tx + s * half, y, half * up], 0.16);
    }
    if (y % 12 === 0) {
      block(grey, half * 2 - 0.6, 0.12, half * 2 - 0.6, tx, y, 0, false);
      k.add(flood, new THREE.BoxGeometry(0.3, 0.5, 1.4), tx - half - 0.3, y0 + y - 1, 2.6);
    }
  }
  block(dark, 3, tall, 3, tx, 0, 0, false); // the lift
  solid(9, tall, 9, tx, tall / 2, 0);
  bar(grey, [tx, tall, 0], [tx, tall + 14, 0], 0.12);
  k.add(beacon, new THREE.SphereGeometry(0.55, 10, 8), tx, y0 + tall + 14, 0);
  const arms = new THREE.Group();
  const a = kit();
  for (const [y, long, w] of [[24, 7.2, 1], [42, 7.2, 1], [SEAT - 1.5, 9.6, 2.2]]) {
    a.add(steel, new THREE.BoxGeometry(long, 0.35, w), -long / 2, y, 0);
    a.add(steel, new THREE.BoxGeometry(long, 0.35, w), -long / 2, y + 2.4, 0);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) a.add(steel, new THREE.BoxGeometry(0.18, 2.4, 0.18), -(i + 0.5) * (long / 5), y + 1.2, (s * w) / 2);
  }
  a.add(plaster, new THREE.BoxGeometry(2.4, 2.6, 3), -9.4, SEAT - 0.1, 0); // the white room at the ship's door
  a.into(arms);
  arms.position.set(tx - half, y0, 0);
  group.add(arms);

  // ---------- lightning masts, and the wires between them

  const masts: [number, number][] = [[54, 44], [-54, 44], [58, -42]];
  for (const [x, z] of masts) {
    for (let y = 0; y < 96; y += 12) k.add(Math.floor(y / 12) % 2 ? plaster : steel, new THREE.CylinderGeometry(0.75 - (y + 12) * 0.0055, 0.75 - y * 0.0055, 12, 8), x, y0 + y + 6, z);
    k.add(beacon, new THREE.SphereGeometry(0.45, 8, 6), x, y0 + 96.6, z);
    solid(1.6, 20, 1.6, x, 10, z);
  }
  masts.forEach(([x, z], i) => {
    const [x2, z2] = masts[(i + 1) % 3];
    let last: [number, number, number] = [x, 96, z];
    for (let s = 1; s <= 8; s++) {
      const t = s / 8;
      const next: [number, number, number] = [x + (x2 - x) * t, 96 - Math.sin(t * Math.PI) * 7, z + (z2 - z) * t];
      bar(dark, last, next, 0.05);
      last = next;
    }
  });

  // ---------- the assembly hall: as high as the rocket on its stand, its door shut

  const [hw, hh, hd] = [52, 88, 64];
  const [hx, hz] = [HALL.v, HALL.u];
  block(plaster, hw, hh, hd, hx, 0, hz);
  const panels = std(0xffffff, 0.8);
  {
    const p = positionLocal;
    const seam = smoothstep(0.485, 0.497, fract(p.y.div(5.5)).sub(0.5).abs()).max(smoothstep(0.488, 0.498, fract(p.x.add(p.z).div(8)).sub(0.5).abs()));
    panels.colorNode = mix(vec3(0.8, 0.79, 0.76), vec3(0.5, 0.5, 0.49), seam);
  }
  for (const s of [-1, 1]) {
    k.add(panels, new THREE.PlaneGeometry(hd, hh).rotateY((s * Math.PI) / 2), hx + s * (hw / 2 + 0.06), y0 + hh / 2, hz);
    k.add(panels, new THREE.PlaneGeometry(hw, hh).rotateY(s > 0 ? 0 : Math.PI), hx, y0 + hh / 2, hz + s * (hd / 2 + 0.06));
  }
  // The door on the road's side: tall leaves, one behind the other, a light over it.
  for (let i = 0; i < 6; i++) block(i % 2 ? grey : dark, 0.5, 78, 4.2, hx - hw / 2 - 0.4 - (i % 2) * 0.25, 0, hz - 10.5 + i * 4.2, false);
  for (const s of [-1, 1]) k.add(flood, new THREE.BoxGeometry(0.5, 1, 3), hx - hw / 2 - 0.6, y0 + 80, hz + s * 14);
  const title = words('AKASHGANGA', 1024, 160, 138);
  const sign = written(title, 0x20252b, 2.6);
  k.add(sign, new THREE.PlaneGeometry(56, 8.75).rotateY(Math.PI), hx, y0 + hh - 10, hz - hd / 2 - 0.2); // to those who come in by the road
  k.add(sign, new THREE.PlaneGeometry(48, 7.5).rotateY(Math.PI / 2), hx + hw / 2 + 0.2, y0 + hh - 10, hz);
  k.add(beacon, new THREE.SphereGeometry(0.6, 10, 8), hx, y0 + hh + 0.8, hz);
  block(plaster, 26, 14, 40, hx + hw / 2 + 13, 0, hz);

  // ---------- tanks, the water tower, the control building, floodlights

  for (const i of [0, 1, 2]) {
    const [x, z] = [190 + i * 20, 150];
    k.add(plaster, new THREE.SphereGeometry(7.2, 28, 18), x, y0 + 10, z);
    for (let j = 0; j < 6; j++) bar(grey, [x + Math.cos(j * 1.047) * 5.6, 0, z + Math.sin(j * 1.047) * 5.6], [x + Math.cos(j * 1.047) * 5.6, 9, z + Math.sin(j * 1.047) * 5.6], 0.26);
    solid(12, 16, 12, x, 8, z);
  }
  bar(grey, [183, 2.2, 150], [16, 2.2, 6], 0.32); // the fuel line
  k.add(plaster, new THREE.CylinderGeometry(9, 6, 8, 28), -120, y0 + 44, 150);
  k.add(plaster, new THREE.CylinderGeometry(9, 9, 6, 28), -120, y0 + 51, 150);
  k.add(plaster, new THREE.CylinderGeometry(2.4, 3, 40, 18), -120, y0 + 20, 150);
  solid(6, 40, 6, -120, 20, 150);
  const glass = std(0x24323d, 0.12, 0.4);
  glass.emissiveNode = color(0xffdca8).mul(night.mul(step(0.12, fract(uv().x.mul(12))).mul(0.6).add(0.1)));
  block(plaster, 44, 9, 18, -90, 0, -336);
  k.add(glass, new THREE.PlaneGeometry(40, 4), -90, y0 + 5.4, -336 + 9.08);
  block(grey, 46, 0.5, 21, -90, 9, -335, false);
  const name = words(l.name.toUpperCase(), 1024, 96, 60);
  k.add(written(name, 0x2a2e34, 3), new THREE.PlaneGeometry(38, 3.6), -90, y0 + 11.6, -336 + 8);
  for (const [x, z] of [[-26, -52], [26, -52], [-44, 20]]) {
    k.add(grey, new THREE.CylinderGeometry(0.22, 0.38, 24, 8), x, y0 + 12, z);
    k.add(flood, new THREE.BoxGeometry(2.6, 1.8, 0.5), x, y0 + 24.4, z, Math.atan2(-x, -z));
    solid(0.8, 24, 0.8, x, 12, z);
  }

  // ---------- the countdown board, beside where one boards

  const clock = canvasTexture(512, 160, () => undefined);
  textures.push(clock);
  const digits = std(0x0a0a0a, 0.4);
  digits.emissiveNode = texture(clock).rgb.mul(night.mul(2).add(1.6));
  let shown = '';
  function count(text: string) {
    if (text === shown) return;
    shown = text;
    const g = (clock.image as HTMLCanvasElement).getContext('2d')!;
    g.fillStyle = '#0a0a0a';
    g.fillRect(0, 0, 512, 160);
    g.fillStyle = '#ffb347';
    g.font = '700 118px ui-monospace, Menlo, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 84);
    clock.needsUpdate = true;
  }
  count('T-10:00');
  // Turned to whoever stops to board.
  const turn = Math.PI - 0.62;
  const [bx, bz] = [14, -18];
  k.add(digits, new THREE.PlaneGeometry(7, 2.2).rotateY(turn), bx + Math.sin(turn) * 0.23, y0 + 3.2, bz + Math.cos(turn) * 0.23);
  k.add(dark, new THREE.BoxGeometry(7.5, 2.7, 0.4).rotateY(turn), bx, y0 + 3.2, bz);
  for (const s of [-1, 1]) block(dark, 0.3, 1.9, 0.3, bx + s * 2.6 * Math.cos(turn), 0, bz - s * 2.6 * Math.sin(turn));
  solid(6, 4.4, 5, bx, 2.2, bz);

  k.into(group);

  // ---------- the rocket, lit by the floods at night

  function lit<T extends { group: THREE.Group }>(o: T): T {
    const done = new Set<THREE.Material>();
    o.group.traverse((c) => {
      if (!(c instanceof THREE.Mesh)) return;
      const m = c.material as THREE.Material;
      c.castShadow = c.receiveShadow = !m.transparent;
      if (done.has(m) || !(m instanceof THREE.MeshStandardNodeMaterial) || m.emissiveNode) return;
      done.add(m);
      m.emissiveNode = (m.colorNode ? vec3(m.colorNode as THREE.Node<'vec3'>) : color(m.color)).mul(night.mul(0.42));
    });
    o.group.rotation.x = -Math.PI / 2;
    group.add(o.group);
    return o;
  }
  const booster = lit(createBooster());
  const ships: ReturnType<typeof createShip>[] = [];
  /** The ship last flown: it stands on the booster, and it is what comes home. */
  function ship() {
    const own = (ships[flown.k] ??= lit(createShip(LOOKS[flown.k])));
    for (const s of Object.values(ships)) s.group.visible = s === own;
    return own;
  }
  /** The whole rocket upright, the ship's middle `y` m up. */
  function seat(y = SEAT) {
    const { group: hull, pose } = ship();
    hull.position.set(0, y0 + y, 0);
    hull.rotation.x = -Math.PI / 2;
    pose(0, 0, 0, 0);
    booster.group.position.set(0, y0 + y - 9.2, 0);
    booster.pose(0);
  }
  seat();

  // ---------- steam and smoke

  const quad = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(2, 2);
  quad.setIndex(plane.index);
  quad.setAttribute('position', plane.getAttribute('position'));
  quad.instanceCount = PUFFS;
  const [spots, looks] = [4, 2].map((n) => new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * n), n).setUsage(THREE.DynamicDrawUsage));
  quad.setAttribute('spot', spots);
  quad.setAttribute('looks', looks);
  const fire = uniform(0);
  const flame = uniform(new THREE.Vector2()); // where it is, in the smoke's own frame
  const fog = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  {
    const spot = attribute<'vec4'>('spot', 'vec4');
    const p = attribute<'vec3'>('position', 'vec3');
    const look = varying(attribute<'vec2'>('looks', 'vec2'));
    const spread = cameraWorldMatrix.mul(vec4(p.xy.mul(spot.w), 0, 0)).xyz; // turned to the eye
    fog.positionNode = spot.xyz.add(spread);
    const up = varying(spot.y.add(spread.y).sub(y0)); // m over the ground, where it thins to nothing: no hard edge
    const at = varying(p.xy);
    const lumps = mx_fractal_noise_float(vec3(at.mul(1.5), look.y.add(time.mul(0.12))), 4, 2.1, 0.55).toVar();
    const lit = at.y.mul(0.26).add(lumps.mul(0.42)).add(0.62); // its tops in the light, its folds dark
    const glow = varying(exp(spot.xz.sub(flame).length().div(-11)).mul(exp(spot.y.sub(y0).div(-16)))); // near the engines, and nowhere else
    fog.colorNode = mix(vec3(0.95, 0.94, 0.92), vec3(0.05, 0.055, 0.075), night).mul(lit).add(vec3(1, 0.52, 0.2).mul(fire).mul(glow).mul(lumps.mul(0.6).add(0.8)));
    fog.opacityNode = smoothstep(1, 0.25, at.length().add(lumps.mul(0.42))).mul(look.x).mul(smoothstep(0, 7, up));
  }
  const puffs = new THREE.Mesh(quad, fog);
  puffs.frustumCulled = puffs.visible = false;
  puffs.renderOrder = 5;
  puffs.rotation.y = -l.yaw; // set out along the world's own ways, as the camera's are
  const [sin, cos] = [Math.sin(l.yaw), Math.cos(l.yaw)];
  group.add(puffs);
  const born = new Float32Array(PUFFS).fill(-1);
  const lie = Array.from({ length: PUFFS }, (_, i) => ({ a: i * 2.399, out: 0.6 + ((i * 7) % 10) / 14, seed: (i * 3.7) % 11, x: 0, y: 0, z: 0 }));
  let next = 0;
  let owed = 0;
  /** `rate` puffs a second from under the engines `y` m up over (x, z); those there are drift on. */
  function smoke(dt: number, rate: number, x = 0, z = 0, y = 6) {
    flame.value.set(cos * x + sin * z, cos * z - sin * x);
    owed += rate * dt;
    while (owed >= 1) {
      owed--;
      born[next] = 0;
      Object.assign(lie[next], { x, z, y });
      next = (next + 1) % PUFFS;
    }
    let any = false;
    for (let i = 0; i < PUFFS; i++) {
      if (born[i] < 0) continue;
      const t = (born[i] += dt);
      const p = lie[i];
      const gone = t / 9;
      if (gone >= 1) {
        born[i] = -1;
        looks.setXY(i, 0, 0);
        continue;
      }
      any = true;
      const r = 46 * p.out * (1 - Math.exp(-t * 0.75));
      const [x, z] = [p.x + Math.cos(p.a) * r, p.z + Math.sin(p.a) * r];
      spots.setXYZW(i, cos * x + sin * z, y0 + Math.max(2, p.y - t * 30) + 5 * gone + 22 * gone * gone, cos * z - sin * x, 4 + 21 * Math.sqrt(gone));
      looks.setXY(i, 0.62 * Math.min(1, t * 4) * (1 - gone) ** 1.3, p.seed);
    }
    puffs.visible = any;
    spots.needsUpdate = looks.needsUpdate = true;
  }

  const undo: (() => void)[] = []; // what `lay` changed
  const settle = () => group.position.set(l.x - origin.x, 0, l.z - origin.z);
  group.rotation.y = l.yaw;
  settle();

  return {
    group,
    booster,
    count,
    seat,
    smoke,
    /** How bright the engines light the smoke. */
    fire,
    /** `on`: all of it is drawn, in the picture or not, down to the flames and the smoke (none of it alight), so that the launch finds its shaders made. */
    lay(on: boolean) {
      for (const back of undo.splice(0)) back();
      if (!on) return;
      group.traverse((o) => {
        if (!o.frustumCulled) return;
        o.frustumCulled = false;
        undo.push(() => (o.frustumCulled = true));
      });
      for (const o of [puffs, ...ship().parts, ...booster.parts]) {
        if (o.visible) continue;
        o.visible = true;
        undo.push(() => (o.visible = false));
      }
    },
    /** 0: at the rocket, 1: swung clear of it. */
    swing: (t: number) => (arms.rotation.y = -t * 1.7),
    /** The ship alone, level, its nose out to sea, its middle `y` m over the landing pad. The booster is home before it. */
    hover(y: number, lift: number, skids: number) {
      const { group: hull, pose } = ship();
      hull.position.set(LANDING.v, y0 + PAINT + y, LANDING.u);
      hull.rotation.x = 0;
      pose(0, lift, skids, 0);
    },
    /** Follow the floating origin. */
    update() {
      settle();
      if (placed.x !== origin.x || placed.z !== origin.z) {
        [placed.x, placed.z] = [origin.x, origin.z];
        body.setTranslation({ x: group.position.x, y: 0, z: group.position.z }, false);
      }
    },
    dispose() {
      physics.removeRigidBody(body);
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
      for (const t of textures) t.dispose();
      group.removeFromParent();
    },
  };
}
export type LaunchView = ReturnType<typeof createLaunchView>;
