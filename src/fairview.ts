// A village's fair (villages.ts says where): a big wheel, a roundabout, stalls and strings of bulbs, turning and lit once
// it is dark, standing still and shut by day. Made when the car comes near it, like a race track's trackside (track.ts).
import * as THREE from 'three/webgpu';
import { color, fract, select, step, time, uv } from 'three/tsl';
import { night } from './daylight.ts';
import { RAPIER, addFixed } from './physics.ts';
import { kit } from './props.ts';
import type { Fair } from './world/villages.ts';

const HUB = 13; // m the wheel's axle is up
const RIM = 10.5;
const CABINS = 12;

const std = (hex: number, roughness = 0.8, metalness = 0) => new THREE.MeshStandardNodeMaterial({ color: hex, roughness, metalness });
/** Striped cloth, `n` pairs of stripes round (or along) it. */
function striped(a: number, b: number, n: number) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, side: THREE.DoubleSide });
  m.colorNode = select(fract(uv().x.mul(n)).lessThan(0.5), color(a), color(b));
  m.emissiveNode = m.colorNode.mul(night.mul(0.22)); // lit from under
  return m;
}
/** Bulbs: glowing at night; with a `turn` (0–2), each in its turn. */
function bulbs(hex: number, turn = -1) {
  const m = std(0xd8cfbd, 0.5);
  const on = turn < 0 ? night : night.mul(step(0.5, fract(time.mul(0.8).add(turn / 3))).mul(0.8).add(0.2));
  m.emissiveNode = color(hex).mul(on.mul(9));
  return m;
}

// Shared by every fair, and compiled in the warm-up (fairSample), so that coming near one stalls nothing.
const [steel, wood, cream] = [std(0xdfe3e6, 0.45, 0.3), std(0x7d5a3a, 0.9), std(0xf1e6cc, 0.8)];
const [warm, a, b, d] = [bulbs(0xffc873), bulbs(0xff3d6e, 0), bulbs(0xffc53d, 1), bulbs(0x37d6ff, 2)];
const cloths = [striped(0xc62f36, 0xf4ead6, 5), striped(0x1f6f8b, 0xf4ead6, 5), striped(0xe09a2b, 0xf4ead6, 5)];
const canopy = striped(0xc62f36, 0xf4ead6, 10);
/** A bit of each of its materials, for the warm-up. */
export const fairSample = () => {
  const bits = kit();
  for (const m of [steel, wood, cream, warm, a, b, d, ...cloths, canopy]) bits.add(m, new THREE.BoxGeometry(0.1, 0.1, 0.1), 0, 0, 0);
  return bits.into(new THREE.Group());
};

export function createFairView(physics: RAPIER.World, fair: Fair, height: (x: number, z: number) => number, origin: { x: number; z: number }) {
  const [s, c] = [Math.sin(fair.yaw), Math.cos(fair.yaw)];
  const base = height(fair.x, fair.z);
  const facing = { x: 0, y: Math.sin(fair.yaw / 2), z: 0, w: Math.cos(fair.yaw / 2) };
  const body = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(fair.x - origin.x, base, fair.z - origin.z).setRotation(facing));
  const placed = { x: origin.x, z: origin.z };
  /** The ground at (x, z) of the fair's own frame (+z its front), m over its middle. */
  const at = (x: number, z: number) => height(fair.x + x * c + z * s, fair.z - x * s + z * c) - base;
  const solid = (desc: RAPIER.ColliderDesc, x: number, y: number, z: number) => addFixed(physics, desc.setTranslation(x, y, z), body);

  const group = new THREE.Group();
  const still = kit();

  // The wheel: two A-frames, and the turning part in a group of its own.
  const wz = -9;
  const foot = Math.min(at(-7, wz), at(7, wz), at(0, wz));
  for (const z of [-1.9, 1.9]) {
    for (const x of [-6, 6]) {
      const leg = new THREE.CylinderGeometry(0.2, 0.28, Math.hypot(6, HUB + 1), 8).rotateZ(Math.atan2(x, HUB + 1));
      still.add(steel, leg, x / 2, foot + (HUB - 1) / 2, wz + z);
      solid(RAPIER.ColliderDesc.cuboid(0.5, 2, 0.4), x * 0.9, foot + 1.6, wz + z);
    }
  }
  still.add(steel, new THREE.CylinderGeometry(0.4, 0.4, 4.6, 12).rotateX(Math.PI / 2), 0, foot + HUB, wz);
  const wheel = new THREE.Group();
  wheel.position.set(0, foot + HUB, wz);
  const spin = kit();
  for (const z of [-1.3, 1.3]) {
    spin.add(steel, new THREE.TorusGeometry(RIM, 0.12, 6, 48), 0, 0, z);
    spin.add(steel, new THREE.TorusGeometry(RIM * 0.55, 0.08, 6, 36), 0, 0, z);
    for (let k = 0; k < CABINS; k++) {
      const t = (k / CABINS) * Math.PI * 2;
      spin.add(steel, new THREE.BoxGeometry(RIM, 0.12, 0.12).translate(RIM / 2, 0, 0).rotateZ(t), 0, 0, z);
      for (let r = 2; r < RIM; r += 1.1) spin.add([a, b, d][k % 3], new THREE.BoxGeometry(0.2, 0.2, 0.2), Math.cos(t) * r, Math.sin(t) * r, z * 1.12);
    }
    for (let k = 0; k < 60; k++) spin.add([a, b, d][k % 3], new THREE.BoxGeometry(0.24, 0.24, 0.24), Math.cos(k * 0.10472) * RIM, Math.sin(k * 0.10472) * RIM, z * 1.12);
  }
  spin.into(wheel);
  const cabin = kit();
  cabin.add(cloths[0], new THREE.ConeGeometry(1.15, 0.7, 12), 0, -0.6, 0);
  cabin.add(cream, new THREE.CylinderGeometry(0.95, 0.75, 0.9, 12), 0, -2.1, 0);
  for (const x of [-0.8, 0.8]) cabin.add(steel, new THREE.BoxGeometry(0.06, 1.3, 0.06), x, -1.3, 0);
  const cabins = Array.from({ length: CABINS }, () => cabin.into(new THREE.Group()));
  group.add(wheel, ...cabins);

  // The roundabout: a floor, a striped top edged with bulbs, and horses that rise and fall.
  const [rx, rz] = [-13, 8];
  const low = Math.max(at(rx - 4, rz), at(rx + 4, rz), at(rx, rz - 4), at(rx, rz + 4)) + 0.1;
  still.add(wood, new THREE.CylinderGeometry(5, 5.2, 3, 28), rx, low - 1.2, rz);
  solid(RAPIER.ColliderDesc.cylinder(2.6, 5), rx, low + 1, rz);
  const round = new THREE.Group();
  round.position.set(rx, low + 0.3, rz);
  const ride = kit();
  ride.add(cream, new THREE.CylinderGeometry(0.9, 0.9, 3.6, 12), 0, 1.8, 0);
  ride.add(canopy, new THREE.ConeGeometry(5.3, 1.9, 40, 1, true), 0, 4.5, 0);
  for (let k = 0; k < 30; k++) ride.add([a, b, d][k % 3], new THREE.BoxGeometry(0.2, 0.2, 0.2), Math.cos(k * 0.20944) * 5.25, 3.5, Math.sin(k * 0.20944) * 5.25);
  for (let k = 0; k < 10; k++) {
    const t = k * 0.62832;
    const [hx, hz, hy] = [Math.cos(t) * 3.9, Math.sin(t) * 3.9, 1.1 + 0.35 * Math.sin(k * 2.1)];
    ride.add(steel, new THREE.CylinderGeometry(0.04, 0.04, 3.5, 6), hx, 1.8, hz);
    ride.add([cream, wood][k % 2], new THREE.CapsuleGeometry(0.28, 0.8, 4, 10).rotateX(Math.PI / 2), hx, hy, hz, -t);
    ride.add([cream, wood][k % 2], new THREE.BoxGeometry(0.2, 0.75, 0.3).translate(0, 0.45, 0.6), hx, hy, hz, -t);
  }
  ride.into(round);
  group.add(round);

  // Stalls along both sides of the way in from the road, lit inside, their backs outward.
  const stalls: [number, number, number][] = [[12, 15, -0.4], [15.5, 9.5, -0.8], [17, 3, -1.3], [-4.5, 17, 0.1], [16, -4, -1.7]];
  stalls.forEach(([x, z, turn], k) => {
    const y = at(x, z);
    const put = (m: THREE.Material, g: THREE.BufferGeometry, px: number, py: number, pz: number) => still.add(m, g.translate(px, 0, pz), x, y + py, z, turn);
    put(wood, new THREE.BoxGeometry(3.6, 2, 0.7), 0, 0.1, 1);
    put(cream, new THREE.BoxGeometry(3.6, 4, 0.12), 0, 0.9, -1.2);
    for (const px of [-1.75, 1.75]) put(steel, new THREE.BoxGeometry(0.1, 4, 0.1), px, 0.9, 1.3);
    put(cloths[k % 3], new THREE.PlaneGeometry(4.2, 3.6).rotateX(-1.2), 0, 3.1, 0.3);
    for (let i = -3; i <= 3; i++) put(warm, new THREE.BoxGeometry(0.16, 0.16, 0.16), i * 0.55, 2.45, 1.7);
    solid(RAPIER.ColliderDesc.cuboid(2, 1.6, 1.6), x, y + 1.4, z);
  });

  // Bulbs strung between poles, sagging.
  const poles = [[-20, 16], [-7, 20], [7, 20], [20, 14], [21, -3], [11, -16], [-11, -16], [-21, -2]].map(([x, z]) => [x, at(x, z) + 5.2, z]);
  poles.forEach(([x, y, z], k) => {
    still.add(steel, new THREE.CylinderGeometry(0.06, 0.09, 6.4, 6), x, y - 3.2, z);
    if (k === 1) return; // the way in
    const [nx, ny, nz] = poles[(k + 1) % poles.length];
    for (let i = 1; i < 14; i++) {
      const t = i / 14;
      still.add([a, b, d, warm][i % 4], new THREE.BoxGeometry(0.17, 0.22, 0.17), x + (nx - x) * t, y + (ny - y) * t - 1.6 * 4 * t * (1 - t) * 0.6, z + (nz - z) * t);
    }
  });
  still.into(group);
  group.rotation.y = fair.yaw;
  const settle = () => group.position.set(fair.x - origin.x, base, fair.z - origin.z);
  settle();
  let [turned, pace] = [0, 0];

  return {
    group,
    /** One step of `dt` s: it turns while it is `open`. */
    update(dt = 0, open = false) {
      settle();
      if (placed.x !== origin.x || placed.z !== origin.z) {
        [placed.x, placed.z] = [origin.x, origin.z];
        body.setTranslation({ x: group.position.x, y: base, z: group.position.z }, false);
      }
      pace += ((open ? 1 : 0) - pace) * Math.min(1, dt * 0.4);
      turned += dt * pace;
      wheel.rotation.z = turned * 0.16;
      round.rotation.y = turned * 0.55;
      cabins.forEach((g, k) => {
        const t = wheel.rotation.z + ((k + 0.5) / CABINS) * Math.PI * 2;
        g.position.set(Math.cos(t) * RIM, foot + HUB + Math.sin(t) * RIM, wz);
      });
    },
    dispose() {
      physics.removeRigidBody(body);
      group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      group.removeFromParent();
    },
  };
}
