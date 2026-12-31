// The airport's buildings and marks, made when the car comes near it (as a race track's are, track.ts): the terminal with
// its jet bridges, the tower, two hangars, two planes at their stands, the runway's and taxiways' paint, and their lights.
// All in the airport's own frame: x to the left of the runway's way, z along it. Simple shapes, but for the planes.
import * as THREE from 'three/webgpu';
import { color, fract, step, texture, time, uv } from 'three/tsl';
import { night } from './daylight.ts';
import { RAPIER, addFixed } from './physics.ts';
import { GEAR } from './planes.ts';
import { airliner } from './planeview.ts';
import { canvasTexture, kit } from './props.ts';
import { APRON, type Airport, RUNWAY, airportRoads } from './world/airport.ts';

const PAINT = 0.075; // m over the ground: just over the road's surface (chunk.ts)
const STANDS = [-70, -20]; // where along the apron planes are parked
const FRONT = 48; // the terminal's wall on the apron

export const std = (hex: number, roughness = 0.8, metalness = 0) => new THREE.MeshStandardNodeMaterial({ color: hex, roughness, metalness });
/** Something that glows `strength` at night, and a little by day. */
export function lamp(hex: number, strength: number, day = 0.6) {
  const m = std(0x222222, 0.5);
  m.emissiveNode = color(hex).mul(night.mul(strength).add(day));
  return m;
}

export function createAirportView(physics: RAPIER.World, a: Airport, origin: { x: number; z: number }) {
  const group = new THREE.Group();
  const facing = { x: 0, y: Math.sin(a.yaw / 2), z: 0, w: Math.cos(a.yaw / 2) };
  const body = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(a.x - origin.x, 0, a.z - origin.z).setRotation(facing));
  const placed = { x: origin.x, z: origin.z };
  const y0 = a.level;
  const k = kit();
  const solid = (w: number, h: number, d: number, x: number, y: number, z: number) => addFixed(physics, RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y0 + y, z), body);
  /** A box standing `y` m up (its bottom), solid unless said not to be. */
  const block = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, hard = true) => {
    k.add(m, new THREE.BoxGeometry(w, h, d), x, y0 + y + h / 2, z);
    if (hard) solid(w, h, d, x, y + h / 2, z);
  };

  const flat = <M extends THREE.Material>(m: M): M => Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
  const [white, yellow] = [flat(std(0xeeeeea, 0.8)), flat(std(0xe3b233, 0.8))];
  const concrete = flat(std(0x8f8c85, 0.95));
  const [plaster, metal, roof, dark] = [std(0xe9e7e1, 0.85), std(0x9aa1a8, 0.5, 0.4), std(0xd9dcdf, 0.45, 0.35), std(0x2a2e34, 0.7)];
  const glass = std(0x24323d, 0.12, 0.4);
  glass.emissiveNode = color(0xffdca8).mul(night.mul(step(0.12, fract(uv().x.mul(28))).mul(0.55).add(0.1))); // mullions
  const cab = std(0x1d3a3c, 0.1, 0.4);
  cab.emissiveNode = color(0x9fe0d0).mul(night.mul(0.35));
  const orange = std(0xe8642a, 0.8);
  const [bulb, green, red, blue, flood] = [lamp(0xfff1d0, 14), lamp(0x2dff6a, 12), lamp(0xff2a1a, 12), lamp(0x2f62ff, 14, 0.3), lamp(0xfff6e0, 7, 0.05)];
  const beacon = std(0x331111, 0.5);
  beacon.emissiveNode = color(0xff2a1a).mul(step(0.6, fract(time.mul(0.7))).mul(night.mul(16).add(1)));

  // ---------- paint

  /** A painted rectangle `w` m across by `d` m along, its middle at (x, z). */
  const mark = (m: THREE.Material, w: number, d: number, x: number, z: number) => k.add(m, new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), x, y0 + PAINT, z);
  const { v: run, from, to, half } = RUNWAY;
  for (let u = from + 110; u <= to - 110; u += 50) mark(white, 0.9, 30, run, u);
  const signs: THREE.Texture[] = [];
  for (const end of [1, -1]) {
    const start = end > 0 ? from : to; // where a plane going this way comes over
    for (let i = -4; i < 4; i++) mark(white, 1.8, 30, run + (i + 0.5) * 4.2 + Math.sign(i + 0.5) * 1, start + end * 24);
    for (const s of [-1, 1]) mark(white, 6, 45, run + s * 9, start + end * 300);
    // Its number: the compass heading in tens of degrees, north being −z.
    const heading = Math.round((((Math.atan2(Math.sin(a.yaw) * end, -Math.cos(a.yaw) * end) * 180) / Math.PI + 360) % 360) / 10) || 36;
    const map = canvasTexture(256, 384, (g) => {
      g.fillStyle = '#ffffff';
      g.font = '700 230px "Helvetica Neue", Helvetica, Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.setTransform(1, 0, 0, 1.5, 0, 0);
      g.fillText(String(heading).padStart(2, '0'), 128, 134);
    });
    const m = flat(std(0xeeeeea, 0.8));
    m.opacityNode = texture(map).a;
    m.transparent = true;
    k.add(m, new THREE.PlaneGeometry(14, 21).rotateX(-Math.PI / 2), run, y0 + PAINT, start + end * 58, end > 0 ? Math.PI : 0); // read by one coming in
    signs.push(map);
  }
  // The taxiways' yellow lines, down the middle of each and in to the stands.
  for (const r of airportRoads()) {
    if (r.half < 8 || r.half === half) continue;
    const [[u0, v0], [u1, v1]] = [r.from, r.to];
    mark(yellow, Math.abs(v1 - v0) + 0.3, Math.abs(u1 - u0) + 0.3, (v0 + v1) / 2, (u0 + u1) / 2);
  }
  for (const u of [...STANDS, 40]) {
    mark(yellow, 34, 0.3, 17, u);
    mark(yellow, 0.3, 8, 34, u);
  }

  // ---------- lights: the runway's white, green where it starts and red where it ends, the taxiways' blue

  const light = (m: THREE.Material, x: number, z: number) => k.add(m, new THREE.BoxGeometry(0.45, 0.4, 0.45), x, y0 + 0.2, z);
  for (let u = from; u <= to; u += 40) for (const s of [-1, 1]) if (s < 0 || ![from, -APRON.u, APRON.u, to].some((c) => Math.abs(c - u) < 14)) light(bulb, run + s * (half + 1.5), u);
  for (let i = -5; i <= 5; i++) {
    light(green, run + i * 3.6, from - 3);
    light(red, run + i * 3.6, to + 3);
    if (Math.abs(i) < 4) for (const back of [30, 60, 90]) light(bulb, run + i * 2.4, from - back); // on the way in
  }
  for (let u = from + 30; u <= to - 30; u += 40) for (const s of [-1, 1]) if (![-APRON.u, APRON.u].some((c) => Math.abs(c - u) < 14)) light(blue, -70 + s * 9.5, u);

  // ---------- the terminal, on the apron: glass to the planes and to the road, a vaulted roof, its name over the doors

  const [deep, long] = [32, 170];
  block(plaster, deep, 10, long, FRONT + deep / 2, 0, 0);
  for (const side of [0, 1]) {
    const pane = new THREE.PlaneGeometry(long - 6, 6.4).rotateY(side ? Math.PI / 2 : -Math.PI / 2);
    k.add(glass, pane, FRONT + side * deep + (side ? 0.08 : -0.08), y0 + 5, 0);
  }
  const vault = new THREE.Shape().moveTo(-deep / 2 - 5, 0).quadraticCurveTo(0, 9, deep / 2 + 5, 0).lineTo(deep / 2 + 5, -0.6).quadraticCurveTo(0, 8.2, -deep / 2 - 5, -0.6);
  k.add(roof, new THREE.ExtrudeGeometry(vault, { depth: long + 8, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -(long + 8) / 2), FRONT + deep / 2, y0 + 10, 0);
  const name = canvasTexture(1024, 128, (g) => {
    g.fillStyle = '#ffffff';
    g.font = '600 92px ui-serif, Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(a.name.toUpperCase(), 512, 68);
  });
  signs.push(name);
  const letters = std(0x2a2e34, 0.6);
  letters.opacityNode = texture(name).a;
  letters.transparent = true;
  letters.emissiveNode = color(0xffd9a0).mul(night.mul(3));
  for (const side of [0, 1]) k.add(letters, new THREE.PlaneGeometry(36, 4.5).rotateY(side ? Math.PI / 2 : -Math.PI / 2), FRONT + side * deep + (side ? 0.3 : -0.3), y0 + 9.4, 0);
  // Its canopy over the forecourt.
  block(roof, 9, 0.4, 90, FRONT + deep + 4.5, 5, 0, false);
  for (const u of [-42, -21, 0, 21, 42]) block(metal, 0.4, 5, 0.4, FRONT + deep + 8, 0, u);

  // ---------- planes at their stands, noses to the terminal, a jet bridge to each: a car fits under both

  const parked = airliner();
  parked.children.filter((o) => (o as THREE.Sprite).isSprite).forEach((o) => parked.remove(o)); // its landing lights are off
  for (const u of STANDS) {
    const plane = u === STANDS[0] ? parked : parked.clone();
    plane.position.set(20, y0 + GEAR, u);
    plane.rotation.y = Math.PI / 2;
    group.add(plane);
    solid(38, 3.8, 3.8, 19, 4.1, u);
    for (const [x, z] of [[20.2, -3.3], [20.2, 3.3], [34.7, 0]]) solid(1.4, 3, 1.2, x, 1.5, u + z);
  }
  for (const u of [...STANDS, 40]) {
    block(plaster, 14, 2.8, 2.6, FRONT - 7, 3.6, u + 6);
    block(metal, 0.7, 3.6, 0.7, FRONT - 11, 0, u + 6);
  }

  // ---------- the tower, the hangars, the apron's floodlights, the windsock

  k.add(plaster, new THREE.CylinderGeometry(2.6, 3.6, 30, 16), 66, y0 + 15, 172);
  k.add(cab, new THREE.CylinderGeometry(6, 4.4, 4.2, 8), 66, y0 + 32.1, 172);
  k.add(roof, new THREE.CylinderGeometry(6.6, 6.6, 0.7, 8), 66, y0 + 34.5, 172);
  k.add(metal, new THREE.CylinderGeometry(0.12, 0.2, 7, 6), 66, y0 + 38, 172);
  k.add(beacon, new THREE.SphereGeometry(0.5, 10, 8), 66, y0 + 41.7, 172);
  solid(7, 30, 7, 66, 15, 172);
  for (const u of [222, 290]) {
    // A vault along x, open to the taxiway side with its doors shut.
    const bow = new THREE.CylinderGeometry(26, 26, 44, 28, 1, false, Math.PI / 2, Math.PI).rotateZ(Math.PI / 2);
    k.add(roof, bow.scale(1, 0.62, 1), 22, y0, u);
    for (let i = -4; i <= 4; i++) block(i % 2 ? metal : dark, 0.3, 9.6 - Math.abs(i) * 0.55, 4.6, -0.2, 0, u + i * 4.7, false);
    solid(44, 15, 50, 22, 7.5, u);
    mark(concrete, 58, 44, -31, u);
  }
  for (const u of [-115, -45, 10, 90]) {
    k.add(metal, new THREE.CylinderGeometry(0.2, 0.35, 20, 8), 41, y0 + 10, u);
    k.add(flood, new THREE.BoxGeometry(0.6, 1.4, 3.4), 40.6, y0 + 20.4, u);
    solid(0.7, 20, 0.7, 41, 10, u);
  }
  k.add(metal, new THREE.CylinderGeometry(0.08, 0.1, 6, 6), run + 34, y0 + 3, from + 120);
  k.add(orange, new THREE.CylinderGeometry(0.28, 0.55, 3.6, 12, 1, true).rotateX(-1.25), run + 34, y0 + 5.6, from + 121.7);

  k.into(group);
  const settle = () => group.position.set(a.x - origin.x, 0, a.z - origin.z);
  group.rotation.y = a.yaw;
  settle();

  return {
    group,
    /** Follow the floating origin. */
    update() {
      settle();
      if (placed.x !== origin.x || placed.z !== origin.z) {
        [placed.x, placed.z] = [origin.x, origin.z];
        body.setTranslation({ x: group.position.x, y: 0, z: group.position.z }, false);
      }
    },
    /** Take it out of the world, but not what the planes are made of: the ones in the air are made of it too. */
    dispose() {
      physics.removeRigidBody(body);
      const planes = new Set<THREE.Material>();
      parked.traverse((o) => planes.add((o as THREE.Mesh).material as THREE.Material));
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || planes.has(m.material as THREE.Material)) return;
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
      for (const t of signs) t.dispose();
      group.removeFromParent();
    },
  };
}
