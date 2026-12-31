// Under the sea: what the water does to the light (the scene's fog reads it, daylight.ts), the surface seen from below,
// and what swims past the tunnels' glass.
import * as THREE from 'three/webgpu';
import { cameraPosition, color, float, mix, positionLocal, positionWorld, positionView, smoothstep, time, uniform, vec2, vec3 } from 'three/tsl';
import { night } from './daylight.ts';
import { noise2 } from './noise.ts';
import { mulberry32 } from './world/hash.ts';

/** 0–1: how far the camera is under the sea. */
export const deep = uniform(0);

type Vec3 = THREE.Node<'vec3'>;
/** The colour of open water along unit direction `dir`: light comes from above. */
const open = (dir: Vec3) => {
  const up = dir.y.mul(0.5).add(0.5);
  const day = mix(color(0x04364f), color(0x2ba6bd), up.pow(1.6));
  return mix(day, mix(color(0x01080f), color(0x06283a), up), night) as Vec3;
};
const AIR = 11; // m round the camera that is the tunnel's own air
/** `rgb` seen through the water between it and the camera: red goes first. */
export const throughWater = (rgb: Vec3): Vec3 => {
  const m = positionView.length().sub(AIR).max(0);
  const left = vec3(-0.032, -0.013, -0.0105).mul(m).exp();
  return rgb.mul(left).add(open(positionWorld.sub(cameraPosition).normalize() as Vec3).mul(left.oneMinus())) as Vec3;
};

const DOME = 380; // m: nothing is seen past this under water
const SCHOOLS = 12;
const FISH = 26; // in each
const SWIM = 200; // m of the tunnel they pass up and down, half of it behind the camera

/** A fish `1` long, nose to +z: a slim body and a tail. */
function fish(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(0.5, 8, 6).scale(0.16, 0.36, 0.8).toNonIndexed();
  const tail = new THREE.ConeGeometry(0.24, 0.32, 4).rotateX(Math.PI / 2).scale(0.12, 1.1, 1).translate(0, 0, -0.48).toNonIndexed();
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) g.setAttribute(name, new THREE.Float32BufferAttribute([...body.getAttribute(name).array, ...tail.getAttribute(name).array], 3));
  return g;
}

/** A whale `1` long, nose to +z. */
function whale(): THREE.BufferGeometry {
  const profile = [[0, 0.5], [0.05, 0.47], [0.095, 0.36], [0.115, 0.18], [0.11, 0], [0.085, -0.18], [0.045, -0.34], [0.018, -0.46], [0, -0.48]];
  const body = new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)).reverse(), 14).rotateX(Math.PI / 2).toNonIndexed();
  const fluke = (s: number) => new THREE.SphereGeometry(0.5, 8, 4).scale(0.2, 0.012, 0.09).rotateY(s * 0.5).translate(s * 0.085, 0, -0.49).toNonIndexed();
  const fin = (s: number) => new THREE.SphereGeometry(0.5, 8, 4).scale(0.24, 0.014, 0.07).rotateY(s * 0.7).rotateZ(-s * 0.35).translate(s * 0.17, -0.05, 0.16).toNonIndexed();
  const g = new THREE.BufferGeometry();
  const parts = [body, fluke(1), fluke(-1), fin(1), fin(-1)];
  for (const name of ['position', 'normal']) g.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap((p) => [...p.getAttribute(name).array]), 3));
  return g;
}

export function createDeep(scene: THREE.Scene) {
  // The water all round, and the surface overhead: bright where the light comes straight down, broken into moving nets.
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false });
  {
    const dir = positionLocal.normalize() as Vec3;
    const up = dir.y.max(0.02);
    const away = float(17).div(up); // m along the view to the surface
    const p = cameraPosition.xz.add(dir.xz.mul(away));
    const net = noise2(p.mul(0.16).add(vec2(time.mul(0.12), time.mul(0.07)))).add(noise2(p.mul(0.23).sub(vec2(time.mul(0.09), time.mul(0.13)))));
    const bright = net.abs().oneMinus().clamp(0, 1).pow(4).mul(smoothstep(0.1, 0.6, dir.y)).mul(away.mul(-0.014).exp());
    material.colorNode = open(dir).add(mix(color(0xa8f2f0), color(0x16405c), night).mul(bright.mul(1.7)));
  }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(DOME, 32, 20), material);
  dome.frustumCulled = false;
  dome.visible = false;

  const random = mulberry32(83);
  const COLOURS = [0xf2b63c, 0x5fd0e6, 0xe8705a, 0xd8e4ea, 0x8f7be0];
  const silver = new THREE.MeshStandardNodeMaterial({ roughness: 0.45, metalness: 0.15 });
  const shoal = new THREE.InstancedMesh(fish(), silver, SCHOOLS * FISH);
  shoal.frustumCulled = false;
  const swimmers = Array.from({ length: SCHOOLS * FISH }, (_, i) => {
    shoal.setColorAt(i, new THREE.Color(COLOURS[Math.floor(i / FISH) % COLOURS.length]).multiplyScalar(0.7 + random() * 0.5));
    return { a: random() * 6.28, r: 1.5 + random() * 5, y: (random() - 0.5) * 4, s: 0.55 + random() * 0.5, w: 0.25 + random() * 0.25 };
  });
  const schools = Array.from({ length: SCHOOLS }, (_, n) => ({ side: n % 2 ? 1 : -1, off: 10.5 + random() * 11, y: 2 + random() * 7, at: ((n + random()) * SWIM) / SCHOOLS, v: (n % 3 ? 1 : -1) * (1.6 + random() * 1.6) }));
  const giant = new THREE.Mesh(whale(), new THREE.MeshStandardNodeMaterial({ color: 0x33464f, roughness: 0.75 }));
  giant.scale.setScalar(19);
  const life = new THREE.Group().add(shoal, giant);
  life.visible = false;
  scene.add(dome, life);

  const [m, q, pos, ahead, size] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const Z = new THREE.Vector3(0, 0, 1);
  let clock = 0;
  return {
    /** Is the camera under water (so the sea's surface and the sky are not to be drawn)? */
    get on() {
      return deep.value > 0.5;
    },
    /** `dt` s on: `near` the tunnel, `under` the sea or not; `along(s)`: the point s m ahead along the tunnel from the camera (x, road's height, z and its direction), local. */
    update(dt: number, camera: THREE.Camera, near: boolean, under: boolean, along: ((s: number) => [number, number, number, number, number]) | null) {
      deep.value = Math.min(1, Math.max(0, deep.value + (under ? dt : -dt) * 2.5));
      const on = deep.value > 0.5;
      dome.visible = on || near; // on the way down at no size, for its shader to be there by the time it is all there is to see
      dome.scale.setScalar(on ? 1 : 0);
      life.visible = on && !!along;
      dome.position.copy(camera.position);
      if (!life.visible || !along) return;
      clock += dt;
      // Schools pass up and down beside the glass, behind the camera and ahead.
      schools.forEach((g, n) => {
        const s = ((((g.at + g.v * clock) % SWIM) + SWIM) % SWIM) - SWIM / 2;
        const [x, y, z, dx, dz] = along(s);
        for (let i = 0; i < FISH; i++) {
          const f = swimmers[n * FISH + i];
          const t = f.a + clock * f.w;
          const across = g.side * g.off + Math.cos(t) * f.r * 0.6;
          const on = Math.sin(t) * f.r * 1.4;
          pos.set(x - dz * across + dx * on, y + g.y + f.y + Math.sin(t * 1.7) * 0.5, z + dx * across + dz * on);
          const go = Math.sign(g.v) * 3 + Math.cos(t) * f.r * f.w * 1.4;
          const slide = -Math.sin(t) * f.r * f.w * 0.6;
          ahead.set(-dz * slide + dx * go, 0, dx * slide + dz * go).normalize();
          q.setFromUnitVectors(Z, ahead);
          shoal.setMatrixAt(n * FISH + i, m.compose(pos, q, size.setScalar(f.s)));
        }
      });
      shoal.instanceMatrix.needsUpdate = true;
      // A whale, over the tube and across it now and then.
      const s = ((clock * 3.2) % 300) - 120;
      const [x, y, z, dx, dz] = along(s);
      const across = Math.sin(clock * 0.045) * 26;
      giant.position.set(x - dz * across, y + 11.5 + Math.sin(clock * 0.3), z + dx * across);
      giant.rotation.set(Math.sin(clock * 0.3) * 0.06, Math.atan2(dx, dz), 0);
    },
  };
}
