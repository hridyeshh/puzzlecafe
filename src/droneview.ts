// The cornfield's drone as drawn (drone.ts flies it): a long solar wing on a slim white pod, twin booms to a tail, a
// pusher propeller, nav lights at the wingtips. +z forward, +x its left.
// ponytail: built from boxes and cylinders until the Weave model is picked (art-src/drone/); then loadModel() it here.
import * as THREE from 'three/webgpu';
import { vertexColor } from 'three/tsl';
import type { createDrone } from './drone.ts';
import { night } from './daylight.ts';
import { box, painted } from './police.ts';

const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.25 });
const lit = new THREE.MeshStandardNodeMaterial({ vertexColors: true });
lit.emissiveNode = vertexColor().mul(night.mul(3).add(0.8));

const [WHITE, GREY, CELLS, DARK] = [0xe6e6e1, 0x8d9196, 0x152847, 0x2a2c30];
const SPAN = 9.6; // m, wingtip to wingtip

function build() {
  const half = SPAN / 2;
  const parts: [THREE.BufferGeometry, number][] = [
    [new THREE.CylinderGeometry(0.2, 0.12, 2.4, 14).rotateX(Math.PI / 2).translate(0, 0, 0.1), WHITE], // the pod
    [new THREE.SphereGeometry(0.2, 14, 10).scale(1, 1, 1.8).translate(0, 0, 1.3), WHITE], // its nose
    [new THREE.SphereGeometry(0.13, 12, 8).translate(0, -0.2, 1.0), DARK], // the camera ball under it
    [box(0.5, 0.1, 0.5, 0, 0.18, 0.2), GREY], // the pylon up to the wing
    [box(2.9, 0.05, 0.42, 0, 0.55, -3.1), WHITE], // the tailplane
  ];
  for (const s of [1, -1]) {
    // A wing half, with a little dihedral, solar cells over most of its top.
    parts.push([box(half, 0.07, 0.85, (s * half) / 2, 0.25, 0.2).rotateZ(s * 0.035), WHITE]);
    parts.push([box(half - 0.35, 0.012, 0.66, (s * half) / 2, 0.29, 0.2).rotateZ(s * 0.035), CELLS]);
    parts.push([new THREE.CylinderGeometry(0.05, 0.05, 3.4, 8).rotateX(Math.PI / 2).translate(s * 1.2, 0.22, -1.5), GREY]); // a boom
    parts.push([box(0.05, 0.62, 0.42, s * 1.2, 0.5, -3.05), WHITE]); // its fin
  }
  const group = new THREE.Group();
  const body = new THREE.Mesh(painted(parts), skin);
  body.castShadow = true;
  const tips = new THREE.Mesh(painted([[box(0.08, 0.06, 0.12, half + 0.02, 0.42, 0.2), 0xff2a1e], [box(0.08, 0.06, 0.12, -half - 0.02, 0.42, 0.2), 0x23ff6a], [box(0.06, 0.06, 0.06, 0, 0.6, -3.3), 0xffffff]]), lit);
  const prop = new THREE.Mesh(painted([[box(1.15, 0.05, 0.06, 0, 0, 0), DARK], [new THREE.CylinderGeometry(0.06, 0.03, 0.14, 8).rotateX(Math.PI / 2), GREY]]), skin);
  prop.position.set(0, 0, -1.18);
  group.add(body, tips, prop);
  return { group, prop };
}

export function createDroneView(scene: THREE.Scene) {
  const { group, prop } = build();
  group.visible = false;
  scene.add(group);
  return {
    /** A copy to compile its shaders with during the warm-up. */
    warmer: () => Object.assign(group.clone(), { visible: true }),
    /** Place it as it flies; `origin` is the floating origin. */
    update(d: ReturnType<typeof createDrone>['d'], origin: { x: number; z: number }, dt: number) {
      group.visible = d.phase !== 'off';
      if (!group.visible) return;
      group.position.set(d.x - origin.x, d.y, d.z - origin.z);
      group.rotation.set(-0.04, d.yaw, d.bank, 'YXZ'); // nose a touch up
      prop.rotation.z += dt * Math.min(70, d.speed * 3.5);
    },
  };
}
