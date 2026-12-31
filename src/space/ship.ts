// The ship: what every look of it shares (tiles, the engines' light, skids, the glow of coming in), and its booster. The
// drive draws it on its launcher and coming home; space draws it everywhere else. Shapes are in looks.ts.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraProjectionMatrix, dot, exp, float, floor, fract, max, mix, modelViewMatrix, mx_fractal_noise_float, mx_noise_float, normalLocal, normalView, normalize, positionLocal, positionView, smoothstep, step, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { kit } from '../props.ts';
import { type Look, type Section, loft } from './looks.ts';
import { mulberry32 } from '../world/hash.ts';

/** Which of the ships (looks.ts) was last flown: the drive shows it on its launcher, and coming home. */
export const flown = { k: 0 };

/** White tiles above, black ones where the heat comes: a dark line round each, no two quite the same shade. */
function tiles(edge: boolean) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0.05 });
  const p = positionLocal;
  const n = normalLocal;
  const across = mix(vec2(p.x, p.z), vec2(p.y.mul(1.4), p.z), step(0.75, n.x.abs()));
  const cell = vec2(across.x.div(0.74), across.y.div(1.18).add(floor(across.x.div(0.74)).mul(0.5))).toVar();
  const id = floor(cell).toVar();
  const e = fract(cell).sub(0.5).abs().toVar();
  const line = smoothstep(0.476, 0.492, max(e.x, e.y.add(0.008)));
  const shade = fract(id.x.mul(12.9898).add(id.y.mul(78.233)).sin().mul(43758.5453)).toVar();
  const grime = mx_fractal_noise_float(vec3(p.x.mul(1.4), p.y, p.z.mul(0.22)), 3, 2, 0.5).mul(0.5).add(0.5);
  const belly = smoothstep(-0.12, -0.3, n.y).max(smoothstep(8.2, 8.7, p.z)).max(edge ? step(0.8, n.x.abs()).mul(0.9) : 0);
  // A dark band back from the windscreen, and one at the tail.
  const band = step(p.x.abs(), 0.86).mul(step(p.z, 4.1)).mul(step(-6.6, p.z)).mul(step(0.3, n.y));
  const white = vec3(0.79, 0.79, 0.77).mul(shade.mul(0.13).add(0.87)).mul(mix(float(1), grime.mul(0.4).add(0.68), 0.75));
  const black = vec3(0.035, 0.036, 0.04).mul(shade.mul(0.5).add(0.8));
  m.colorNode = mix(mix(mix(white, vec3(0.19, 0.195, 0.205).mul(shade.mul(0.3).add(0.85)), band), black, belly), vec3(0.02), line.mul(0.78));
  m.roughnessNode = mix(float(0.55), float(0.82), belly).add(shade.sub(0.5).mul(0.14)).add(line.mul(0.1));
  return m;
}

/** What throws the ship up through the thick air, and comes away high up: the ship sits on its top, nose first. Its top is
 * at (0, 0, 0) and it hangs down −z; `push` 0–1. */
export const BOOSTER = { long: 46, wide: 4.2, neck: 5.5 };
export function createBooster() {
  const push = uniform(0);
  const thin = uniform(0);
  const group = new THREE.Group();
  const k = kit();
  const std = (hex: number, roughness: number, metalness = 0) => new THREE.MeshStandardNodeMaterial({ color: hex, roughness, metalness });
  const steel = std(0xffffff, 0.5, 0.1);
  {
    // Rings welded one on the next, soot toward the engines, a black band under the ship.
    const along = positionLocal.z.negate().toVar();
    const seam = smoothstep(0.03, 0, fract(along.div(1.84)).sub(0.5).abs().sub(0.485).negate().max(0)).mul(0.28);
    const streak = mx_noise_float(vec3(positionLocal.x.mul(0.9), positionLocal.y.mul(0.9), along.mul(0.09))).mul(0.5).add(0.5);
    const soot = smoothstep(26, 46, along).mul(streak.mul(0.5).add(0.3));
    const band = step(along, 7.4).mul(step(5.9, along)).max(step(along, 0.5));
    steel.colorNode = mix(vec3(0.8, 0.8, 0.79), vec3(0.09), soot.max(band.mul(0.96))).mul(seam.oneMinus()).mul(streak.mul(0.12).add(0.9));
  }
  const [dark, metal] = [std(0x1b1d20, 0.6, 0.3), std(0x6b7076, 0.45, 0.6)];
  const { long, wide, neck } = BOOSTER;
  const lie = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2); // a cylinder along z
  k.add(steel, lie(new THREE.CylinderGeometry(3, wide, neck, 40)), 0, 0, -neck / 2);
  k.add(steel, lie(new THREE.CylinderGeometry(wide, wide, long - neck, 40)), 0, 0, -neck - (long - neck) / 2);
  k.add(dark, lie(new THREE.CylinderGeometry(wide, wide + 0.35, 2.4, 40)), 0, 0, -long + 0.6);
  for (const a of [0, 1, 2, 3]) {
    const [c, s] = [Math.cos((a * Math.PI) / 2 + 0.78), Math.sin((a * Math.PI) / 2 + 0.78)];
    k.add(metal, new THREE.BoxGeometry(3.4, 0.24, 2.6).rotateZ((a * Math.PI) / 2 + 0.78), c * (wide + 1.6), s * (wide + 1.6), -neck - 2.4); // fins that steer it down
    k.add(metal, new THREE.BoxGeometry(0.5, 0.9, 30).rotateZ((a * Math.PI) / 2 + 0.78), c * (wide + 0.12), s * (wide + 0.12), -28); // pipes
  }
  for (let i = 0; i < 13; i++) {
    const [r, a] = i ? [i < 5 ? 1.5 : 3.25, i < 5 ? (i * Math.PI) / 2 : ((i - 5) * Math.PI) / 4] : [0, 0];
    k.add(metal, lie(new THREE.CylinderGeometry(0.34, 0.62, 1.3, 14, 1, true)), Math.cos(a) * r, Math.sin(a) * r, -long - 1);
  }
  k.into(group);
  const m = new THREE.NodeMaterial();
  Object.assign(m, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  const down = uv().y.oneMinus().toVar();
  const churn = mx_fractal_noise_float(vec3(positionLocal.x.mul(0.5), positionLocal.z.mul(0.5), positionLocal.y.mul(0.16).add(time.mul(26))), 3, 2.2, 0.55).mul(0.32).add(0.9);
  const rim = normalView.dot(normalize(positionView)).abs().pow(1.3);
  const cells = down.mul(26).sin().mul(0.5).add(0.5).mul(smoothstep(0.6, 0, down)).mul(thin.oneMinus()).mul(0.5).add(0.75);
  const flame = mix(vec3(1, 0.86, 0.66), vec3(1, 0.36, 0.1), smoothstep(0.02, 0.6, down));
  // Not fragmentNode: that writes one target, and on High the drive is drawn into two.
  m.colorNode = vec4(flame.mul(exp(down.mul(-3.1))).mul(smoothstep(0, 0.01, down)).mul(rim).mul(churn).mul(cells).mul(push).mul(mix(float(7), float(2), thin)), push.sign()); // out, it must not add to the alpha either: over 1 is what shines (main.ts)
  const spread = thin.mul(5).add(1);
  m.positionNode = Fn(() => {
    const d = positionLocal.y.negate().div(74).toVar();
    return vec3(positionLocal.x.mul(mix(float(1), spread, d)), positionLocal.y, positionLocal.z.mul(mix(float(1), spread, d)));
  })();
  const plume = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 6.4, 74, 32, 24, true).translate(0, -37, 0).rotateX(0), m);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 40, 24, 12, true).translate(0, -20, 0), m);
  const fire = new THREE.Group().add(plume, inner);
  fire.rotation.x = Math.PI / 2; // −y to −z
  fire.position.z = -long - 1.4;
  fire.traverse((o) => (o.frustumCulled = false));
  group.add(fire);
  return {
    group,
    parts: [fire], // shown at times only
    pose(p: number, rare = 0) {
      push.value = p;
      thin.value = rare;
      fire.visible = p > 0.004;
    },
  };
}
export type Booster = ReturnType<typeof createBooster>;

const glow = () => Object.assign(new THREE.NodeMaterial(), { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });

/** What comes out of an engine, down −y: a blue-white core in a longer, fainter skirt, shorter and wider in thick air (`thin` 0). */
export function jet(long: number, wide: number, strength: THREE.Node<'float'>, blue: number, thin: THREE.Node<'float'>) {
  const m = glow();
  m.side = THREE.DoubleSide;
  const down = uv().y.oneMinus().toVar(); // 0 at the nozzle
  const flicker = mx_noise_float(vec3(down.mul(5).sub(time.mul(23)), uv().x.mul(6), time.mul(3))).mul(0.16).add(1);
  const rim = normalView.dot(normalize(positionView)).abs().pow(1.4);
  const diamonds = down.mul(19).sin().mul(0.5).add(0.5).mul(smoothstep(0.55, 0, down)).mul(thin.oneMinus()).mul(0.7).add(0.65);
  const c = mix(vec3(1, 0.96, 0.92), vec3(0.22, 0.42, 1), down.pow(0.5).mul(blue));
  m.colorNode = vec4(c.mul(exp(down.mul(mix(float(-3.6), float(-5.4), thin)))).mul(smoothstep(0, 0.02, down)).mul(rim).mul(flicker).mul(diamonds).mul(strength).mul(mix(float(5), float(blue > 0.9 ? 1.1 : 3.4), thin)), strength.sign()); // as the booster's
  const cone = new THREE.CylinderGeometry(wide * 0.55, wide * 1.15, long, 24, 12, true).translate(0, -long / 2, 0);
  return new THREE.Mesh(cone, m);
}

/**
 * Coming in from space: the air ahead of it glows. A thin sheet round the hull, bright where it meets the wind and along
 * its edges, and streaks of it torn off and carried back past the eye. `size`: 1 for something as big as a ship.
 */
export function plasma(shell: Section[], U: { heat: THREE.Node<'float'>; wind: THREE.Node<'vec3'> }, size = 1) {
  const hot = mix(vec3(1, 0.24, 0.05), vec3(1, 0.7, 0.46), smoothstep(0.3, 1, U.heat));
  const group = new THREE.Group();
  {
    const m = glow();
    const out = normalize(positionLocal.mul(vec3(1, 2.4, 0.7)));
    const into = dot(normalize(positionLocal.mul(vec3(0.5, 3, 0.35))), U.wind).toVarying();
    m.positionNode = positionLocal.add(out.mul(smoothstep(-0.4, 0.9, dot(out, U.wind)).mul(0.55 * size).add(0.12 * size)));
    const edge = normalView.dot(normalize(positionView)).abs().oneMinus().toVar();
    const flow = mx_fractal_noise_float(positionLocal.mul(0.8 / size).add(U.wind.mul(time.mul(9))), 2, 2.2, 0.55).mul(0.5).add(0.75);
    const sheet = smoothstep(0, 0.9, into).pow(1.4).mul(0.9).add(edge.pow(3).mul(smoothstep(-0.9, 0.3, into)).mul(0.8));
    m.fragmentNode = vec4(hot.mul(sheet).mul(flow).mul(U.heat).mul(2.6), 1);
    group.add(new THREE.Mesh(loft(shell), m));
  }
  // The streaks start at the hull's edge and lie along the wind, each turned to the eye.
  const STREAKS = 110;
  const ribbon = new THREE.InstancedBufferGeometry();
  {
    const strip = new THREE.PlaneGeometry(1, 1, 1, 10).translate(0, 0.5, 0);
    ribbon.setIndex(strip.index);
    ribbon.setAttribute('position', strip.getAttribute('position'));
    ribbon.instanceCount = STREAKS;
    const [from, how] = [new Float32Array(STREAKS * 3), new Float32Array(STREAKS * 4)];
    const roll = mulberry32(7);
    for (let i = 0; i < STREAKS; i++) {
      const k = Math.min(shell.length - 1.001, roll() ** 1.3 * shell.length);
      const [p, q, t] = [shell[Math.floor(k)], shell[Math.floor(k) + 1], k % 1];
      const at = p.map((v, j) => v + (q[j] - v) * t);
      const side = i % 2 ? 1 : -1;
      const low = roll() < 0.4 ? roll() : 1; // some from under the belly
      from.set([at[1] * side * low * 0.98, at[3] * (low < 1 ? 0.95 : 0.3), at[0]], i * 3);
      how.set([roll(), roll(), roll(), roll()], i * 4);
    }
    ribbon.setAttribute('start', new THREE.InstancedBufferAttribute(from, 3));
    ribbon.setAttribute('chance', new THREE.InstancedBufferAttribute(how, 4));
  }
  const wake = new THREE.Mesh(ribbon, glow());
  {
    const m = wake.material as THREE.NodeMaterial;
    m.side = THREE.DoubleSide;
    const p = attribute<'vec3'>('position', 'vec3');
    const how = attribute<'vec4'>('chance', 'vec4');
    const long = how.x.mul(how.x).mul(46 * size).add(9 * size).mul(U.heat.mul(0.5).add(0.6));
    const [across, along, one] = [p.x.mul(2).toVarying(), p.y.toVarying(), how.toVarying()];
    m.vertexNode = Fn(() => {
      // Lifted a little by the flow round the ship, and swinging the farther back it is.
      const sway = how.zw.sub(0.5).mul(p.y.mul(p.y)).mul(5).add(vec2(time.mul(how.z.mul(9).add(5)).sin(), time.mul(how.w.mul(8).add(6)).cos()).mul(p.y).mul(0.7)).mul(size);
      const at = attribute<'vec3'>('start', 'vec3').sub(U.wind.mul(p.y.mul(long))).add(vec3(sway.x, sway.y.add(p.y.mul(1.4 * size)), 0));
      const seen = modelViewMatrix.mul(vec4(at, 1)).toVar();
      const way = modelViewMatrix.mul(vec4(U.wind, 0)).xy.toVar();
      const side = vec2(way.y.negate(), way.x).div(way.length().max(1e-3));
      return cameraProjectionMatrix.mul(vec4(seen.xy.add(side.mul(p.x).mul(p.y.mul(1.5).add(0.35)).mul(how.y.mul(0.9 * size).add(0.4 * size))), seen.zw));
    })();
    const flick = mx_noise_float(vec3(along.mul(3.2).sub(time.mul(one.z.mul(4).add(6))), one.x.mul(40), one.y.mul(40))).mul(0.6).add(0.62);
    const tint = mix(hot, vec3(0.75, 0.16, 0.24), smoothstep(0, 0.6, along));
    m.fragmentNode = vec4(tint.mul(smoothstep(1, 0, across.abs()).pow(1.6)).mul(exp(along.mul(-2.6))).mul(smoothstep(1, 0.7, along)).mul(flick).mul(U.heat).mul(1.7), 1);
    wake.frustumCulled = false;
  }
  group.add(wake);
  return group;
}

/** How hot, how hard it pushes, and so on: shared by whichever scene shows the ship. */
export function createShip(look: Look) {
  const U = { heat: uniform(0), push: uniform(0), lift: uniform(0), wind: uniform(new THREE.Vector3(0, 0, 1)), thin: uniform(1) };
  const group = new THREE.Group();
  const k = kit();
  const std = (hex: number, roughness: number, metalness = 0) => new THREE.MeshStandardNodeMaterial({ color: hex, roughness, metalness });
  const skin = tiles(look.edge);
  const [metal, dark, trim] = [std(0x6d7278, 0.42, 0.75), std(0x15171a, 0.6, 0.3), std(0xc9c9c4, 0.6)];
  const glass = std(0x05080c, 0.06, 0.2);
  glass.emissiveNode = vec3(0.32, 0.5, 0.62).mul(smoothstep(0.25, -0.1, positionLocal.y.sub(1.42)).mul(0.05));
  const throat = std(0x0a0a0b, 0.8);
  throat.emissiveNode = vec3(0.55, 0.78, 1).mul(U.push.mul(14));
  const under = std(0x0a0a0b, 0.8);
  under.emissiveNode = vec3(0.6, 0.8, 1).mul(U.lift.mul(10));
  look.build(k.add, { skin, metal, dark, trim, glass });
  // The main engines: wide slots, and what stands round them. Under it, the thrusters it lands on.
  for (const [x, y, z, w, h] of look.engines) {
    k.add(dark, new THREE.BoxGeometry(w + 0.5, h + 0.48, 1.2), x, y, z + 0.62);
    k.add(throat, new THREE.PlaneGeometry(w, h).rotateY(Math.PI), x, y, z);
    for (const e of [-1, 1]) k.add(metal, new THREE.BoxGeometry(w + 0.3, 0.12, 0.75), x, y + e * (h / 2 + 0.06), z - 0.13);
  }
  for (const [x, y, z] of look.lifts) {
    k.add(metal, new THREE.CylinderGeometry(0.72, 0.8, 0.16, 20), x, y, z);
    k.add(under, new THREE.CircleGeometry(0.56, 20).rotateX(Math.PI / 2), x, y - 0.1, z);
  }
  k.into(group);

  // Skids, folded into the belly in flight.
  const gear = new THREE.Group();
  const g = kit();
  for (const [x, z] of look.skids) {
    g.add(metal, new THREE.CylinderGeometry(0.11, 0.13, 2.05, 10), x, -1.175, z);
    g.add(metal, new THREE.CylinderGeometry(0.05, 0.05, 1.3, 8).rotateX(0.7), x, -1.3, z - 0.5);
    g.add(dark, new THREE.BoxGeometry(0.55, 0.16, 1.7), x, -2.22, z);
  }
  g.into(gear);
  // What is up in the hull of each leg, for when it stands tall.
  const more = new THREE.Group();
  const up = kit();
  for (const [x, z] of look.skids) up.add(metal, new THREE.CylinderGeometry(0.08, 0.08, 0.85, 10), x, 0.275, z);
  up.into(more);
  gear.add(more);
  group.add(gear);

  const flames = new THREE.Group();
  for (const [x, y, z, w, h] of look.engines) for (const [long, wide, blue] of [[11, 0.72, 0.5], [21, 1.15, 1]]) {
    const j = jet(long, wide, U.push, blue, U.thin);
    j.rotation.x = Math.PI / 2; // back along −z
    j.scale.set(w / 1.5, 1, h / 1.32);
    j.position.set(x, y, z - 0.08);
    flames.add(j);
  }
  for (const [x, y, z] of look.lifts) {
    const j = jet(5, 0.5, U.lift, 0.8, U.thin);
    j.position.set(x, y - 0.08, z);
    flames.add(j);
  }
  group.add(flames);

  const burning = plasma(look.shell, U);
  group.add(burning);

  return {
    group,
    U,
    parts: [gear, flames], // shown at times only, in the drive too (the glow of coming in is space's alone)
    /** 0 to 1: engine, landing thrusters, skids out, and how the air ahead burns (`wind`: the way it goes, in its own frame); `tall`: m it stands up on them. */
    pose(push: number, lift: number, skids: number, heat: number, wind?: THREE.Vector3, tall = 0) {
      U.push.value = push;
      U.lift.value = lift;
      U.heat.value = heat;
      if (wind) U.wind.value.copy(wind);
      gear.visible = skids > 0.01;
      gear.position.y = (1 - skids) * 1.4 - tall;
      more.visible = tall > 0.2;
      flames.visible = push > 0.005 || lift > 0.005;
      burning.visible = heat > 0.004;
    },
  };
}
