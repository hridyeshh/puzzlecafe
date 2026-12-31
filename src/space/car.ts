// The ship's car as it is drawn: the wedge (art-src/space/car), its good half twice over, on wheels woven of wire that give
// where they bear, with flames at its corners and its tail. How it moves is rover.ts's, and where it goes outing.ts's.
import * as THREE from 'three/webgpu';
import { Fn, dot, mix, mx_noise_float, normalLocal, positionLocal, smoothstep, step, texture, uniform, vec3 } from 'three/tsl';
import { kit, loadModel } from '../props.ts';
import type { Section } from './looks.ts';
import { AXLE, DROOP, GIVE, RADIUS, TRACK, type Wheel } from './rover.ts';
import { jet, plasma } from './ship.ts';

/** What meets the air first (looks.ts): the glow of coming in is laid round it. */
const SHELL: Section[] = [[2.45, 0.35, 0.2, 0, 0.5], [1.9, 0.98, 0.42, -0.12, 0.6], [0.9, 1.13, 0.72, -0.14, 0.6], [-0.4, 1.15, 0.87, -0.14, 0.62], [-1.6, 1.1, 0.8, -0.12, 0.65], [-2.05, 0.85, 0.45, -0.02, 0.7]];
/** The thrusters under it, on its left: the middle of each one's mouth, and the way its flame goes. */
const NOZZLES: [at: [number, number, number], way: [number, number, number]][] = [
  [[0.93, -0.04, 1.9], [0.42, -0.83, 0.37]],
  [[1.11, -0.01, -0.77], [0.7, -0.66, 0.25]],
  [[0.93, 0, -1.92], [0.5, -0.66, -0.55]],
];
const SLOT = { y: 0.775, z: -1.71, wide: 1.06 }; // its engine's, under the lip at its tail

/** The wires of a wheel: two sets wound against each other, from one edge of its rim over the tread to the other. */
function weave(): THREE.BufferGeometry {
  const [EACH, ALONG, THICK, WIND] = [66, 12, 0.0027, 0.6];
  const [at, normal, index]: number[][] = [[], [], []];
  const [p, next, t, out, side, n] = Array.from({ length: 6 }, () => new THREE.Vector3());
  /** `s` −1 to 1 from edge to edge, `a` how far round. */
  const spot = (s: number, a: number, to: THREE.Vector3) => {
    const [sin, cos] = [Math.sin(s * 2.62), Math.cos(s * 2.62)]; // boxier than a circle: a flat tread
    const r = 0.305 + (RADIUS - 0.309) * Math.sign(cos) * Math.abs(cos) ** 0.72;
    return to.set(0.128 * Math.sign(sin) * Math.abs(sin) ** 0.72, Math.cos(a) * r, Math.sin(a) * r);
  };
  for (let w = 0; w < EACH * 2; w++) {
    const hand = w % 2 ? 1 : -1;
    const from = (w * Math.PI) / EACH;
    const base = at.length / 3;
    for (let k = 0; k <= ALONG; k++) {
      const s = (k / ALONG) * 2 - 1;
      spot(s, from + hand * s * WIND, p);
      t.copy(spot(s + 0.02, from + hand * (s + 0.02) * WIND, next)).sub(p).normalize();
      out.set(p.x * 1.6, p.y * 0.4, p.z * 0.4).addScaledVector(t, -out.dot(t)).normalize();
      side.copy(t).cross(out);
      for (let q = 0; q < 3; q++) {
        const turn = (q * 2 * Math.PI) / 3;
        n.copy(out).multiplyScalar(Math.cos(turn)).addScaledVector(side, Math.sin(turn));
        at.push(p.x + n.x * THICK, p.y + n.y * THICK, p.z + n.z * THICK);
        normal.push(n.x, n.y, n.z);
      }
      if (k === ALONG) continue;
      for (let q = 0; q < 3; q++) {
        const [a, b] = [base + k * 3 + q, base + k * 3 + ((q + 1) % 3)];
        index.push(a, b, a + 3, b, b + 3, a + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}

/** All of how it looks that changes. */
export interface Pose {
  wheels: Wheel[];
  steer: number;
  /** m/s² of its thrusters along its left, up and nose, and of the engine at its tail. */
  jets: THREE.Vector3;
  tail: number;
  burn: number;
  wind: THREE.Vector3;
  brake: boolean;
}

export async function createCar(stage: { fill: THREE.HemisphereLight }) {
  const { geometry, material: paint } = await loadModel('/space/car.glb');
  const U = {
    up: uniform(new THREE.Vector3(0, 1, 0)), // from the world it is on
    above: uniform(stage.fill.color), // how light the sky is there, and the land
    below: uniform(stage.fill.groundColor),
    heat: uniform(0),
    wind: uniform(new THREE.Vector3(0, 0, 1)),
    thin: uniform(1), // 1 where there is no air
    tail: uniform(0),
    press: uniform(0), // the thrusters on top, that hold it down
    lamps: uniform(0),
    brake: uniform(0),
    dust: uniform(0), // 0–1: how much of the ground it wears, and what colour that is
    tone: uniform(new THREE.Vector3(0.3, 0.3, 0.3)),
  };
  /** What metal and glass show: the land below and the sky above, as light as they are; blurred as the surface is dull. */
  const sight = Fn((_: unknown, builder: THREE.NodeBuilder) => {
    const c = builder.context as unknown as Record<'getUV' | 'getTextureLevel', (from: unknown, builder: unknown) => THREE.Node>;
    const high = dot(c.getUV(null, builder) as THREE.Node<'vec3'>, U.up);
    const soft = (c.getTextureLevel(null, builder) as THREE.Node<'float'>).mul(0.9).add(0.03);
    const [below, above] = [U.below, U.above] as unknown as THREE.Node<'vec3'>[];
    return mix(below, above, smoothstep(soft.negate(), soft, high)).div(Math.PI);
  })() as unknown as THREE.Node;
  const std = (hex: number, roughness: number, metalness = 0) => Object.assign(new THREE.MeshStandardNodeMaterial({ color: hex, roughness, metalness }), { envNode: sight });
  const [wire, plate, alloy, dark] = [std(0x9a9da0, 0.42, 0.9), std(0xbdb9b0, 0.38, 0.9), std(0xd2d5d8, 0.3, 1), std(0x131416, 0.7, 0.2)];

  const group = new THREE.Group();
  // ---------- its body
  const skin = std(0xffffff, paint.roughness, paint.metalness);
  Object.assign(skin, { normalMap: paint.normalMap, roughnessMap: paint.roughnessMap, metalnessMap: paint.metalnessMap });
  {
    const p = positionLocal;
    const low = smoothstep(0.42, -0.1, p.y).max(smoothstep(-1.2, -2, p.z).mul(0.75)).mul(0.92).add(0.08); // thickest where the wheels throw it
    const worn = low.mul(mx_noise_float(p.mul(5)).mul(0.35).add(0.75)).mul(U.dust).clamp(0, 0.85);
    skin.colorNode = mix(texture(paint.map!).rgb, U.tone, worn);
    const strip = (y: number, from: number, to: number) => step(p.y.sub(y).abs(), 0.017).mul(step(from, p.x.abs())).mul(step(p.x.abs(), to));
    const lamp = strip(0.152, 0.21, 0.53).mul(step(2, p.z)).mul(U.lamps.mul(26).add(0.35));
    const red = strip(0.27, 0.34, 0.86).mul(step(p.z, -1.7)).mul(U.brake.mul(9).add(0.5));
    const into = smoothstep(-0.1, 1, dot(normalLocal, U.wind));
    skin.emissiveNode = vec3(1, 0.96, 0.88).mul(lamp).add(vec3(1, 0.05, 0.02).mul(red)).add(vec3(1, 0.2, 0.05).mul(into.pow(3)).mul(U.heat.mul(U.heat)).mul(6));
  }
  for (const side of [1, -1]) {
    const half = new THREE.Mesh(geometry, skin);
    half.scale.x = side;
    group.add(half);
  }
  const k = kit();
  k.add(dark, new THREE.BoxGeometry(1.55, 0.42, 3.7), 0, 0.12, -0.1); // what is behind its arches
  const throat = std(0x0a0a0b, 0.8);
  throat.emissiveNode = vec3(0.55, 0.78, 1).mul(U.tail.mul(16));
  k.add(throat, new THREE.PlaneGeometry(SLOT.wide, 0.05).rotateY(Math.PI), 0, SLOT.y, SLOT.z);
  // Small mouths on top of its corners.
  const from = new THREE.Raycaster();
  const tops = [1.36, -1.4].map((z) => {
    from.set(new THREE.Vector3(0.84, 3, z), new THREE.Vector3(0, -1, 0));
    return from.intersectObject(group.children[0])[0]?.point ?? new THREE.Vector3(0.84, 0.5, z);
  });
  for (const { y, z } of tops) for (const side of [1, -1]) k.add(dark, new THREE.CylinderGeometry(0.055, 0.065, 0.03, 16), 0.84 * side, y + 0.005, z);
  k.into(group);

  // ---------- its wheels
  /** What is under the ground there is pressed up to it, and out to the sides. */
  const give = Fn(() => {
    const flat = uniform(new THREE.Vector3(-1, 0, 1)).onObjectUpdate(({ object }, self) => void self.value.copy((object as THREE.Object3D).userData.flat as THREE.Vector3)); // the way down (its y and z), and how far off the ground is
    const p = positionLocal;
    const deep = p.y.mul(flat.x).add(p.z.mul(flat.y)).sub(flat.z).max(0).toVar();
    return vec3(p.x.mul(deep.mul(3).add(1)), p.y.sub(flat.x.mul(deep)), p.z.sub(flat.y.mul(deep)));
  })();
  wire.positionNode = plate.positionNode = give;
  const woven = weave();
  const treads = kit();
  for (let i = 0; i < 18; i++) for (const side of [1, -1]) treads.add(plate, new THREE.BoxGeometry(0.108, 0.005, 0.024).rotateY(side * 0.56).translate(side * 0.044, RADIUS - 0.001, 0).rotateX(((i + (side > 0 ? 0 : 0.08)) * Math.PI) / 9), 0, 0, 0);
  const hubs = kit();
  const dish = [[0, 0.05], [0.046, 0.05], [0.05, 0.036], [0.075, 0.03], [0.186, 0.05], [0.2, 0.07], [0.214, 0.074], [0.216, 0.084], [0.205, 0.088]].map(([r, h]) => new THREE.Vector2(r, h)).reverse();
  for (const side of [1, -1]) hubs.add(alloy, new THREE.LatheGeometry(dish, 40).rotateZ((-side * Math.PI) / 2), 0, 0, 0);
  hubs.add(dark, new THREE.CylinderGeometry(0.262, 0.262, 0.11, 36, 1, true).rotateZ(Math.PI / 2), 0, 0, 0); // what it runs on should the wire give all it can
  for (let i = 0; i < 10; i++) hubs.add(dark, new THREE.BoxGeometry(0.1, 0.05, 0.012).translate(0, 0.238, 0).rotateX((i * Math.PI) / 5), 0, 0, 0);
  const wheels = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => {
    const [post, spin] = [new THREE.Group(), new THREE.Group()];
    post.position.set(x * TRACK, 0, z * AXLE);
    const arms = kit();
    arms.add(dark, new THREE.BoxGeometry(0.07, 0.2, 0.12), -x * 0.13, 0, 0);
    for (const y of [-0.08, 0.08]) arms.add(dark, new THREE.CylinderGeometry(0.018, 0.018, 0.42, 8).rotateZ(Math.PI / 2), -x * 0.33, y, 0);
    arms.into(post);
    const flat = new THREE.Vector3(-1, 0, RADIUS);
    spin.add(new THREE.Mesh(woven, wire));
    treads.into(spin);
    hubs.into(spin);
    for (const m of spin.children) m.userData.flat = flat;
    post.add(spin);
    group.add(post);
    return { post, spin, flat, turned: 0 };
  });

  // ---------- its flames
  const flames = new THREE.Group();
  const down = new THREE.Vector3(0, -1, 0);
  const jets = [1, -1].flatMap((side) =>
    NOZZLES.map(([[x, y, z], [a, b, c]]) => {
      const much = uniform(0);
      const way = new THREE.Vector3(a * side, b, c).normalize();
      const j = jet(1.5, 0.13, much, 0.85, U.thin);
      j.position.set(x * side, y, z);
      j.quaternion.setFromUnitVectors(down, way);
      flames.add(j);
      return { much, way };
    }),
  );
  for (const { y, z } of tops) for (const side of [1, -1]) {
    const j = jet(0.9, 0.09, U.press, 0.85, U.thin);
    j.position.set(0.84 * side, y + 0.02, z);
    j.rotation.x = Math.PI;
    flames.add(j);
  }
  for (const [long, wide, blue] of [[1.5, 0.66, 0.5], [3.6, 0.86, 1]]) {
    const j = jet(long, wide, U.tail, blue, U.thin);
    j.rotation.x = Math.PI / 2; // back along −z
    j.scale.set(SLOT.wide / 1.2, 1, 0.13);
    j.position.set(0, SLOT.y, SLOT.z - 0.02);
    flames.add(j);
  }
  group.add(flames);
  const burning = plasma(SHELL, U, 0.3);
  group.add(burning);
  group.traverse((o) => {
    if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent) o.castShadow = o.receiveShadow = true;
  });

  return {
    group,
    U,
    /** As it is now; `dt` s of the world's clock have gone by. */
    pose(o: Pose, dt: number) {
      for (const [i, w] of wheels.entries()) {
        const { press, rim } = o.wheels[i];
        w.turned = (w.turned + (rim / RADIUS) * dt) % (2 * Math.PI);
        w.post.position.y = press * (1 - GIVE) - DROOP;
        w.post.rotation.y = i < 2 ? o.steer : 0;
        w.spin.rotation.x = w.turned;
        w.flat.set(-Math.cos(w.turned), Math.sin(w.turned), press > 0 ? RADIUS - GIVE * press : 1);
      }
      let lit = 0;
      for (const { much, way } of jets) {
        const push = Math.max(0, -way.dot(o.jets));
        lit = Math.max(lit, (much.value = Math.min(1, Math.sqrt(push / 14))));
      }
      U.press.value = Math.min(1, Math.sqrt(Math.max(0, -o.jets.y) / 9));
      U.tail.value = Math.min(1, Math.sqrt(Math.max(0, o.tail) / 16));
      flames.visible = lit > 0.02 || U.press.value > 0.02 || U.tail.value > 0.02;
      U.brake.value += ((o.brake ? 1 : 0) - U.brake.value) * 0.3;
      U.heat.value = o.burn;
      U.wind.value.copy(o.wind);
      burning.visible = o.burn > 0.004;
    },
  };
}
export type Car = Awaited<ReturnType<typeof createCar>>;
