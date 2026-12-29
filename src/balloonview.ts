// The balloons as drawn (balloons.ts flies them): striped envelopes that light up when their burners fire, and baskets.
import * as THREE from 'three/webgpu';
import { cos, float, floor, fract, instanceIndex, mix, positionLocal, select, smoothstep, step, time, uv, vec3 } from 'three/tsl';
import { COUNT, type createBalloons } from './balloons.ts';
import { night } from './daylight.ts';
import { mirrorable } from './mirror.ts';
import { kit } from './props.ts';

const GORES = 24;

export function createBalloonView(scene: THREE.Scene, flock: ReturnType<typeof createBalloons>) {
  // How brightly each one's burner is firing: a couple of seconds in every dozen, each in its own time.
  const own = float(instanceIndex);
  const beat = fract(time.mul(0.085).add(own.mul(0.377)));
  const fire = smoothstep(0, 0.015, beat).mul(smoothstep(0.2, 0.17, beat));

  // The envelope, 17 m across and 20 m tall, its mouth 4 m over the basket's floor, each gore bulging a little.
  const outline = [[1.3, 4], [2.6, 5.6], [5, 8.6], [7.2, 12], [8.4, 15.4], [8.4, 18], [7.4, 20.8], [5.2, 23], [2.4, 24.1], [0.01, 24.4]];
  const skin = new THREE.LatheGeometry(new THREE.SplineCurve(outline.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(28), GORES * 2);
  const cloth = new THREE.MeshStandardNodeMaterial({ roughness: 0.75, side: THREE.DoubleSide });
  const gore = floor(uv().x.mul(GORES));
  const pick = own.mod(4);
  const paint = (a: number, b: number, c: number) => {
    const [ca, cb, cc] = [a, b, c].map((h) => new THREE.Color(h)).map((o) => vec3(o.r, o.g, o.b));
    const stripes = select(gore.mod(3).lessThan(1), cb, ca);
    return mix(stripes, cc, step(0.46, uv().y).mul(step(uv().y, 0.6))); // a band round its middle
  };
  const dress = select(pick.lessThan(1), paint(0xc8321f, 0xf0b429, 0xf4ead2), select(pick.lessThan(2), paint(0x1f5f8b, 0xf4ead2, 0xe2762b), select(pick.lessThan(3), paint(0xe8a13a, 0x8c2f39, 0x2f5d50), paint(0x6a3d8f, 0xf2c14e, 0xf4ead2))));
  cloth.colorNode = dress.mul(cos(fract(uv().x.mul(GORES)).sub(0.5).mul(2)).mul(0.25).add(0.75)); // darker at its seams
  cloth.emissiveNode = dress.mul(vec3(1, 0.62, 0.3)).mul(fire.mul(smoothstep(26, 4, positionLocal.y)).mul(night.mul(1.6).add(0.5)));

  const parts = kit();
  const [wicker, rope] = [new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.95 }), new THREE.MeshStandardMaterial({ color: 0x3a332b, roughness: 0.9 })];
  parts.add(wicker, new THREE.BoxGeometry(1.7, 1.1, 1.3), 0, 0.55, 0);
  parts.add(rope, new THREE.BoxGeometry(1.8, 0.12, 1.4), 0, 1.15, 0);
  for (const [x, z] of [[-0.8, -0.6], [0.8, -0.6], [-0.8, 0.6], [0.8, 0.6]]) parts.add(rope, new THREE.BoxGeometry(0.05, 3, 0.05), x, 2.6, z);
  for (const x of [-0.4, 0.35]) parts.add(rope, new THREE.CapsuleGeometry(0.2, 0.75, 3, 8), x, 1.45, 0); // two people
  const baskets = parts.into(new THREE.Group()).children as THREE.Mesh[];

  const blaze = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  blaze.colorNode = mix(vec3(1, 0.45, 0.12), vec3(0.5, 0.7, 1), smoothstep(0.35, 0, uv().y)).mul(7);
  blaze.opacityNode = fire.mul(smoothstep(1, 0.2, uv().y));

  const many = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = mirrorable(new THREE.InstancedMesh(g, m, COUNT));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = mesh.visible = false;
    scene.add(mesh);
    return mesh;
  };
  const meshes = [many(skin, cloth), ...baskets.map((b) => many(b.geometry, b.material as THREE.Material)), many(new THREE.ConeGeometry(0.4, 2.4, 10, 1, true).translate(0, 4, 0), blaze)];
  meshes[0].castShadow = true;
  const m = new THREE.Matrix4();

  return {
    meshes, // to be shown once in the warm-up, for their shaders
    update(origin: { x: number; z: number }) {
      for (const mesh of meshes) {
        mesh.visible = flock.up.length > 0;
        if (!mesh.visible) continue;
        mesh.count = flock.up.length;
        flock.up.forEach((b, k) => mesh.setMatrixAt(k, m.makeRotationY(k * 1.7).scale(new THREE.Vector3(b.size, b.size, b.size)).setPosition(b.x - origin.x, b.y, b.z - origin.z)));
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
