// The railway as drawn: its viaduct for some way either side of the car, solid piers, a station at each end, the train
// (train.ts runs it) and the signal a race ends at. Simple shapes.
import * as THREE from 'three/webgpu';
import { color, fract, step, uv } from 'three/tsl';
import { night } from './daylight.ts';
import { mirrorable } from './mirror.ts';
import { RAPIER, addFixed } from './physics.ts';
import { kit } from './props.ts';
import { CARS, LONG, type createTrain } from './train.ts';
import { ROAD_HALF } from './world/roads.ts';
import { STEP, railAt } from './world/railway.ts';
import type { World } from './world/world.ts';

const SPAN = 2 * STEP; // m from pier to pier
const VIEW = 2100; // m of it drawn either way
const SOLID = 260; // m either way its piers can be hit
const SHIFT = 200; // m the car goes along before it is laid out again
const TALL = 10; // m the pier is modelled at

const std = (hex: number, roughness = 0.85, metalness = 0) => new THREE.MeshStandardNodeMaterial({ color: hex, roughness, metalness });

export function createRailView(scene: THREE.Scene, physics: RAPIER.World, world: World, trains: ReturnType<typeof createTrain>) {
  const [rail, rails] = [world.railway!, world.rails!];
  const many = (parts: ReturnType<typeof kit>, count: number) =>
    (parts.into(new THREE.Group()).children as THREE.Mesh[]).map((p) => {
      const mesh = new THREE.InstancedMesh(p.geometry, p.material, count);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = mesh.visible = false;
      scene.add(mesh);
      return mesh;
    });

  // One span of the deck, its rails' tops at 0, and one pier under its near end.
  const [stone, ballast, steel] = [std(0xb3a996), std(0x6b645b, 1), std(0x9a9fa3, 0.35, 0.8)];
  const deck = kit();
  deck.add(stone, new THREE.BoxGeometry(5.6, 1.1, SPAN + 0.3), 0, -0.95, 0);
  deck.add(ballast, new THREE.BoxGeometry(3.6, 0.3, SPAN + 0.3), 0, -0.28, 0);
  for (const s of [-1, 1]) {
    deck.add(stone, new THREE.BoxGeometry(0.35, 0.8, SPAN + 0.3), s * 2.65, -0.1, 0);
    deck.add(steel, new THREE.BoxGeometry(0.09, 0.16, SPAN + 0.3), s * 0.8, -0.08, 0);
  }
  const post = kit();
  post.add(stone, new THREE.BoxGeometry(4.6, 0.9, 2.6), 0, -0.45, 0);
  post.add(stone, new THREE.CylinderGeometry(1.15, 1.35, TALL, 14), 0, -TALL / 2, 0);
  const slots = Math.ceil((2 * VIEW) / SPAN) + 2;
  const [spans, piers] = [many(deck, slots), many(post, slots)];

  // The train: a red engine and blue coaches with cream bands, their windows lit at night.
  const [red, blue, cream, roof, dark] = [std(0xa8261d, 0.45), std(0x1f4e79, 0.5), std(0xeee3c6, 0.5), std(0x8b9096, 0.6, 0.2), std(0x1b1d20, 0.8)];
  const glass = std(0x1d2730, 0.15, 0.3);
  glass.emissiveNode = color(0xffd79a).mul(step(0.18, fract(uv().x.mul(11))).mul(night.mul(1.8).add(0.03)));
  const lamp = std(0x222222);
  lamp.emissiveNode = color(0xfff0cf).mul(night.mul(26).add(5));
  const body = (parts: ReturnType<typeof kit>, paint: THREE.Material, long: number) => {
    parts.add(paint, new THREE.BoxGeometry(2.9, 2.5, long), 0, 2.35, 0);
    parts.add(roof, new THREE.CylinderGeometry(1.45, 1.45, long, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 0.34, 1), 0, 3.6, 0);
    parts.add(dark, new THREE.BoxGeometry(2.3, 0.6, long - 1), 0, 0.85, 0);
    for (const end of [-1, 1]) for (const z of [-1.2, 1.2]) for (const x of [-0.8, 0.8]) parts.add(dark, new THREE.CylinderGeometry(0.46, 0.46, 0.14, 14).rotateZ(Math.PI / 2), x, 0.46, end * (long / 2 - 3.2) + z);
    for (const s of [-1, 1]) parts.add(cream, new THREE.BoxGeometry(0.03, 0.34, long), s * 1.46, 1.75, 0);
  };
  const coach = kit();
  body(coach, blue, LONG - 0.7);
  for (const s of [-1, 1]) coach.add(glass, new THREE.PlaneGeometry(LONG - 3, 0.95).rotateY((s * Math.PI) / 2), s * 1.47, 2.75, 0);
  const engine = kit();
  body(engine, red, LONG - 1.6);
  engine.add(glass, new THREE.PlaneGeometry(2.3, 0.85), 0, 2.95, LONG / 2 - 0.78);
  for (const x of [-0.85, 0, 0.85]) engine.add(lamp, new THREE.BoxGeometry(0.34, 0.26, 0.1), x, x ? 1.5 : 3.85, LONG / 2 - 0.78);
  for (const s of [-1, 1]) engine.add(glass, new THREE.PlaneGeometry(2, 0.8).rotateY((s * Math.PI) / 2), s * 1.47, 2.8, LONG / 2 - 2.6);
  const [head, coaches] = [many(engine, 1), many(coach, CARS - 1)];
  for (const m of [...head, ...coaches]) {
    mirrorable(m);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  // The signal a race ends at: a mast with a chequered board, lit.
  const flag = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 });
  const check = step(0.5, fract(uv().x.mul(4))).add(step(0.5, fract(uv().y.mul(2)))).mod(2);
  flag.colorNode = color(0xffffff).mul(check.mul(0.94).add(0.03));
  flag.emissiveNode = flag.colorNode.mul(night.mul(0.7).add(0.08));
  const signal = kit();
  for (const s of [-1, 1]) signal.add(steel, new THREE.BoxGeometry(0.25, 7.6, 0.25), s * 2.65, 3.6, 0);
  signal.add(flag, new THREE.BoxGeometry(5.6, 2.2, 0.15), 0, 7.2, 0);
  const goal = signal.into(new THREE.Group());
  goal.visible = false;
  scene.add(goal);

  // The stations it ends at, on the viaduct: a platform beside the line and a roof over both.
  const halt = kit();
  halt.add(stone, new THREE.BoxGeometry(16, 1.4, CARS * LONG + 10), 0, -1.1, 0);
  halt.add(stone, new THREE.BoxGeometry(4.5, 1.1, CARS * LONG + 10), 5.2, 0.4, 0);
  halt.add(roof, new THREE.CylinderGeometry(11, 11, CARS * LONG - 10, 24, 1, true, -0.85, 1.7).rotateX(Math.PI / 2).rotateZ(Math.PI), 0, -1.2, 0);
  for (let z = -70; z <= 70; z += 20) for (const s of [-1, 1]) halt.add(steel, new THREE.CylinderGeometry(0.16, 0.16, 6.6, 8), s * 7.6, 2.8, z);
  roof.side = THREE.DoubleSide;
  const stops = [0, rail.length].map((m) => {
    const g = halt.into(new THREE.Group());
    g.userData.m = m ? m - (CARS * LONG) / 2 : (CARS * LONG) / 2;
    const buffer = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 0.8), red);
    buffer.position.set(0, 0.7, (m ? 1 : -1) * ((CARS * LONG) / 2 - 2)); // where the line ends
    g.add(buffer);
    g.visible = false;
    scene.add(g);
    return g;
  });

  const [q, up, ahead, v, scale, matrix] = [new THREE.Quaternion(), new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(1, 1, 1), new THREE.Matrix4()];
  /** Place instance `k` of each of `meshes` at `m` along the railway, `turned` round or not. */
  const put = (meshes: THREE.InstancedMesh[], k: number, m: number, origin: { x: number; z: number }, turned = false) => {
    const p = railAt(rail, m);
    q.setFromEuler(up.set(turned ? p.pitch : -p.pitch, p.yaw + (turned ? Math.PI : 0), 0));
    matrix.compose(v.set(p.x - origin.x, p.y, p.z - origin.z), q, scale);
    for (const mesh of meshes) mesh.setMatrixAt(k, matrix);
  };
  let feet: RAPIER.RigidBody | null = null;
  const laid = { k: -1, x: 0, z: 0 }; // the railway's point it was last laid out round, and the origin then

  function lay(k: number, origin: { x: number; z: number }) {
    Object.assign(laid, { k, x: origin.x, z: origin.z });
    if (feet) physics.removeRigidBody(feet);
    feet = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const middle = Math.round((k * STEP) / SPAN) * SPAN;
    let [n, stood] = [0, 0];
    for (let m = Math.max(0, middle - VIEW); m < Math.min(rail.length, middle + VIEW); m += SPAN) {
      put(spans, n++, m + SPAN / 2, origin);
      const p = railAt(rail, m);
      const [cx, cz] = [Math.floor(p.x / 256), Math.floor(p.z / 256)];
      const near = Math.abs(m - middle) < 700; // the roads farther off are not looked at: a pier on one shows from close by only
      if (near && world.area(cx, cz).index.near(p.x, p.z, { d: 0, h: 0 }).d < ROAD_HALF + 2) continue; // a road goes under it here
      const foot = Math.max(6, p.y - (near ? world.heightAt(p.x, p.z) : world.fields.smooth(p.x, p.z)) + 2);
      matrix.compose(v.set(p.x - origin.x, p.y - 1.5, p.z - origin.z), q.setFromEuler(up.set(0, p.yaw, 0)), ahead.set(1, (foot - 1.5) / TALL, 1));
      for (const mesh of piers) mesh.setMatrixAt(stood, matrix);
      stood++;
      if (Math.abs(m - middle) < SOLID) addFixed(physics, RAPIER.ColliderDesc.cylinder(foot / 2, 1.3).setTranslation(p.x - origin.x, p.y - foot / 2, p.z - origin.z), feet);
    }
    for (const [meshes, count] of [[spans, n], [piers, stood]] as const) {
      for (const mesh of meshes) {
        mesh.count = count;
        mesh.visible = count > 0;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    for (const g of stops) {
      const p = railAt(rail, g.userData.m);
      g.visible = Math.abs(g.userData.m - middle) < VIEW;
      g.position.set(p.x - origin.x, p.y, p.z - origin.z);
      g.rotation.y = p.yaw;
    }
  }

  return {
    /** What to show once in the warm-up, for the shaders. */
    warm: () => [...head, ...coaches, goal],
    /** The car is at world (x, z). */
    update(x: number, z: number, origin: { x: number; z: number }) {
      const by = rails.near(x, z, 1900);
      if (!by) {
        if (laid.k >= 0) {
          for (const mesh of [...spans, ...piers]) mesh.visible = false;
          for (const g of stops) g.visible = false;
          if (feet) physics.removeRigidBody(feet);
          [feet, laid.k] = [null, -1];
        }
      } else if (laid.k < 0 || Math.abs(by.k - laid.k) * STEP > SHIFT || laid.x !== origin.x || laid.z !== origin.z) lay(by.k, origin);
      const t = trains.on;
      for (const mesh of [...head, ...coaches]) mesh.visible = !!t;
      goal.visible = trains.goal !== null;
      if (t) {
        for (let k = 0; k < CARS; k++) put(k ? coaches : head, Math.max(0, k - 1), Math.max(0, Math.min(rail.length, t.at - t.way * (k + 0.5) * LONG)), origin, t.way < 0);
        for (const mesh of [...head, ...coaches]) mesh.instanceMatrix.needsUpdate = true;
      }
      if (trains.goal !== null) {
        const p = railAt(rail, trains.goal);
        goal.position.set(p.x - origin.x, p.y, p.z - origin.z);
        goal.rotation.y = p.yaw + (t!.way > 0 ? Math.PI : 0);
      }
    },
  };
}
