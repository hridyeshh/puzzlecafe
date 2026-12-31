// What is far off: the real stars as they stand from wherever the ship is, the Milky Way behind them, the sun, and every
// world too far away to be more than a ball or a point. Drawn first, farthest first, with no depth.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraProjectionMatrix, cameraViewMatrix, cubeTexture, dot, exp, float, max, mix, mx_fractal_noise_float, normalize, positionLocal, positionWorld, screenSize, smoothstep, sqrt, texture, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { Body } from './bodies.ts';
import { type Galaxies, OURS, shapeOf, whereIs } from './galaxies.ts';
import { noise3 } from './noise3.ts';
import { flat } from './pictures.ts';
import { underRings } from './rings.ts';
import type { System } from './systems.ts';

export interface Stars {
  count: number;
  at: Float32Array; // parsecs from the Sun, along our axes
  mag: Float32Array; // absolute
  tone: Float32Array; // colour, its brightest part 1
  warm: Float32Array; // K
}
/** The catalogue: 16 bytes a star (art-src/space/make.py). */
export async function loadStars(): Promise<Stars> {
  const r = await fetch('/space/stars.bin');
  if (!r.ok) throw new Error(`stars: ${r.status}`);
  const d = new DataView(await r.arrayBuffer());
  const count = d.byteLength / 16;
  const [at, mag, tone, warm] = [new Float32Array(count * 3), new Float32Array(count), new Float32Array(count * 3), new Float32Array(count)];
  for (let k = 0; k < count; k++) {
    const o = k * 16;
    at.set([d.getFloat32(o, true), d.getFloat32(o + 8, true), -d.getFloat32(o + 4, true)], k * 3);
    mag[k] = d.getInt16(o + 12, true) / 100;
    warm[k] = warmthOf(d.getInt16(o + 14, true) / 1000);
    tone.set(starTone(warm[k]), k * 3);
  }
  return { count, at, mag, tone, warm };
}
/** Kelvin from a star's colour index, B − V (Ballesteros). */
const warmthOf = (bv: number) => 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
/** The colour of something `k` kelvin hot, its brightest part 1. */
export function starTone(k: number): [number, number, number] {
  // Planck's law at the middles of red, green and blue.
  const at = (nm: number) => (555 / nm) ** 5 / (Math.exp(14_387_769 / (nm * Math.max(900, k))) - 1);
  const c = [at(612), at(549), at(465)];
  const white = [at6500(612), at6500(549), at6500(465)];
  const v = c.map((x, i) => x / white[i]);
  const top = Math.max(...v);
  return v.map((x) => x / top) as [number, number, number];
}
const at6500 = (nm: number) => (555 / nm) ** 5 / (Math.exp(14_387_769 / (nm * 6500)) - 1);

const FAINT = 8.4; // magnitude: no fainter star is drawn
const LONG = 700; // what lies beyond our own stars is drawn so many times as bright as it is, as a long exposure shows it

/** Points of light: instanced squares a few pixels wide, `most` at the most. */
function points(most: number, gain: THREE.Node<'float'>) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const way = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3);
  const shine = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
  g.setAttribute('way', way);
  g.setAttribute('shine', shine);
  g.instanceCount = 0;
  const m = new THREE.NodeMaterial();
  Object.assign(m, { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
  const light = attribute<'vec4'>('shine', 'vec4');
  const wide = float(1.5).add(light.w.mul(gain).max(1e-6).log2().mul(0.32).clamp(0, 2.6)); // px from the middle
  m.vertexNode = Fn(() => {
    const c = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(attribute<'vec3'>('way', 'vec3').mul(1e6), 1))).toVar();
    return vec4(c.xy.add(positionLocal.xy.mul(wide).div(screenSize).mul(2).mul(c.w)), c.z, c.w);
  })();
  const p = positionLocal.xy.toVarying();
  m.fragmentNode = vec4(light.rgb.mul(light.w).mul(gain).mul(exp(dot(p, p).mul(-3.2))), 1);
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return { mesh, geometry: g, way, shine };
}

/** Galaxies too far off to have been painted (whirl.ts): soft ovals, as long and as slim as each looks from here. */
function smudges(most: number, gain: THREE.Node<'float'>, px: THREE.Node<'float'>) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const way = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4); // and how slim
  const along = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3); // its long side, as long as half of it looks (radians)
  const shine = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
  g.setAttribute('way', way);
  g.setAttribute('along', along);
  g.setAttribute('shine', shine);
  g.instanceCount = 0;
  const m = new THREE.NodeMaterial();
  Object.assign(m, { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
  const [w, a] = [attribute<'vec4'>('way', 'vec4'), attribute<'vec3'>('along', 'vec3')];
  const long = a.length().mul(px).max(1e-3); // px, half of it
  const [wide, high] = [long.max(1.6), long.mul(w.w).max(1.6)];
  m.vertexNode = Fn(() => {
    const side = a.normalize().toVar();
    const up = w.xyz.cross(side).toVar();
    const at = w.xyz.add(side.mul(positionLocal.x.mul(wide).div(px))).add(up.mul(positionLocal.y.mul(high).div(px)));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at.mul(1e6), 1)));
  })();
  const light = attribute<'vec4'>('shine', 'vec4').toVarying();
  const each = float(4.3).div(wide.mul(high)).toVarying();
  const r = positionLocal.xy.toVarying().length();
  m.fragmentNode = vec4(light.rgb.mul(light.w).mul(gain).mul(each).mul(exp(r.mul(-3.6))).mul(smoothstep(1, 0.6, r)), 1);
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return { mesh, geometry: g, way, along, shine };
}

/** Where the ship is among the stars, and what else there is to see from there. */
export interface Stand {
  at: THREE.Vector3; // parsecs from the Sun
  sky?: System['sky'];
  galaxies?: Galaxies | null;
  painted?: { cube: THREE.CubeTexture; have: number[]; crowd: Float32Array } | null; // the galaxies near enough to have been, and the bright stars of the one it is in
}

export function createSky(stars: Stars, milky: THREE.Texture) {
  const scene = new THREE.Scene();
  const gain = uniform(1); // of the stars: how far the eye has opened
  const haze = uniform(1); // and of the Milky Way
  const px = uniform(1000); // pixels to a radian
  const field = points(60_000, gain);
  const isles = smudges(9000, haze, px);
  const wanderers = points(64, gain); // worlds too small to be balls
  // The Milky Way, on a box round the eye.
  const back = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false });
  const band = uniform(new THREE.Matrix3()); // how another galaxy's band lies
  const around = flat(band.mul(positionWorld.normalize()) as unknown as THREE.Node<'vec3'>);
  const milkyWay = texture(milky, vec2(around.x.oneMinus(), around.y)).level(float(0)).rgb;
  back.colorNode = milkyWay.mul(0.055).mul(haze);
  const box = new THREE.Mesh(new THREE.BoxGeometry(2e6, 2e6, 2e6), back);
  // Or what there is behind the stars somewhere else, painted for there.
  const elsewhere = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false });
  const way = positionWorld.normalize().toVar();
  const painted = cubeTexture(new THREE.CubeTexture(), way);
  const grain = noise3(way.mul(560)).max(0).pow(2).mul(5); // stars too many to tell apart
  // And knots in the arms, finer than what is painted: where it is blue.
  const blue = smoothstep(0.0, 0.35, painted.b.sub(painted.r).div(painted.b.max(1e-4)).add(0.12));
  const knots = noise3(way.mul(83)).mul(0.5).add(noise3(way.mul(271)).mul(0.5)).mul(blue).add(1).max(0.15);
  elsewhere.colorNode = painted.rgb.mul(0.3).mul(haze).mul(grain.add(0.82)).mul(knots);
  box.frustumCulled = false;
  box.renderOrder = -4;
  isles.mesh.renderOrder = -3;
  field.mesh.renderOrder = -2;
  wanderers.mesh.renderOrder = -1;
  scene.add(box, isles.mesh, field.mesh, wanderers.mesh);

  /** The galaxies as they lie from `at` (pc), but for those in `have`: how many there are to see. */
  function spread(g: Galaxies, at: THREE.Vector3, have: number[], faint: boolean): number {
    const [p, pole, side] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const eye = at.clone().divideScalar(1e6);
    const list: [number, number][] = [];
    for (let k = OURS; k < g.count; k++) {
      if (have.includes(k)) continue;
      const d = whereIs(g, k, p).sub(eye).length();
      // Not the one it is in; nor, from home, the two clouds, which the picture of the Milky Way has.
      if (d < 0.02 || (faint && d < 0.07)) continue;
      const light = 10 ** (-0.4 * ((k === OURS ? -20.9 : g.mag[k]) + 5 * Math.log10(d * 1e5)));
      if (light > 2e-6) list.push([k, light]);
    }
    list.sort((a, b) => b[1] - a[1]).length = Math.min(list.length, 9000);
    list.forEach(([k, light], n) => {
      const s = shapeOf(g, k);
      const d = whereIs(g, k, p).sub(eye).length();
      p.divideScalar(d);
      pole.set(0, 0, 1).applyQuaternion(s.turn);
      const lean = pole.dot(p);
      side.copy(pole).cross(p);
      if (side.lengthSq() < 1e-6) side.set(p.y, -p.x, 0);
      const q = s.bulge === 1 ? s.squash : 0.15;
      isles.way.setXYZW(n, p.x, p.y, p.z, Math.sqrt(q * q + (1 - q * q) * lean * lean));
      side.setLength(Math.min(0.5, s.R / 1000 / d));
      isles.along.setXYZ(n, side.x, side.y, side.z);
      const y = s.young;
      isles.shine.setXYZW(n, 1 - y * 0.25, 0.82 + y * 0.03, 0.6 + y * 0.4, light * LONG * (faint ? 0.12 : 1));
    });
    isles.way.needsUpdate = isles.along.needsUpdate = isles.shine.needsUpdate = true;
    return list.length;
  }
  let seen: Stand | null = null;
  return {
    scene,
    gain,
    haze,
    box,
    field: field.mesh,
    px,
    /** What there is to see from where the ship is. The nearest star, within `skip` pc, is left out: it is the sun here. In another galaxy they are turned, and nearer or farther (System.sky). */
    from(o: Stand, skip = 0.0005) {
      if (seen && seen.at.equals(o.at) && seen.galaxies === o.galaxies && seen.painted === o.painted) return;
      seen = { ...o, at: o.at.clone() };
      const { eye = o.at, turn, near = 1 } = o.sky ?? {};
      band.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion((turn ?? new THREE.Quaternion()).clone().invert()));
      box.material = o.painted ? elsewhere : back;
      if (o.painted) painted.value = o.painted.cube;
      const p = new THREE.Vector3();
      let n = 0;
      const [way, shine] = [field.way.array as Float32Array, field.shine.array as Float32Array];
      for (let k = 0; k < stars.count && n < 60_000; k++) {
        p.set(stars.at[k * 3] - eye.x, stars.at[k * 3 + 1] - eye.y, stars.at[k * 3 + 2] - eye.z);
        if (turn) p.applyQuaternion(turn).multiplyScalar(near);
        const { x, y, z } = p;
        const d = Math.hypot(x, y, z);
        if (d < skip) continue;
        const m = stars.mag[k] + 5 * Math.log10(d) - 5;
        if (m > FAINT) continue;
        way.set([x / d, y / d, z / d], n * 3);
        shine.set([stars.tone[k * 3], stars.tone[k * 3 + 1], stars.tone[k * 3 + 2], 10 ** (-0.4 * m)], n * 4);
        n++;
      }
      // The brightest of the galaxy it is in, though they are thousands of light years off.
      const { crowd, have = [] } = o.painted ?? {};
      if (crowd)
        for (let k = 0; k < crowd.length && n < 60_000; k += 5) {
          p.set(crowd[k], crowd[k + 1], crowd[k + 2]).sub(o.sky!.isle!.at);
          const d = Math.max(0.02, p.length()); // kpc
          way.set([p.x / d, p.y / d, p.z / d], n * 3);
          shine.set([...starTone(crowd[k + 4]), Math.min(0.12, LONG * 10 ** (-0.4 * (crowd[k + 3] + 5 * Math.log10(d) + 10)))], n * 4);
          n++;
        }
      field.geometry.instanceCount = n;
      field.way.needsUpdate = field.shine.needsUpdate = true;
      isles.geometry.instanceCount = o.galaxies ? spread(o.galaxies, o.at, have, !o.painted) : 0;
    },
    /** Worlds seen as points: their ways (unit), and how bright they are (1: magnitude 0). */
    points(list: { way: THREE.Vector3; shine: number; tone: [number, number, number] }[]) {
      list.slice(0, 64).forEach((p, k) => {
        wanderers.way.setXYZ(k, p.way.x, p.way.y, p.way.z);
        wanderers.shine.setXYZW(k, ...p.tone, p.shine);
      });
      wanderers.geometry.instanceCount = Math.min(64, list.length);
      wanderers.way.needsUpdate = wanderers.shine.needsUpdate = true;
    },
  };
}

/** A star near enough to have a face: its disc, boiling, dark toward the edge, in a glow. A square turned to the eye. */
export function createSun() {
  const U = { tone: uniform(new THREE.Vector3(1, 1, 1)), power: uniform(1), grain: uniform(0), seed: uniform(0), core: uniform(0.1) };
  const m = new THREE.NodeMaterial();
  Object.assign(m, { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  m.fragmentNode = Fn(() => {
    const p = uv().sub(0.5).mul(2).div(U.core).toVar(); // 1 at the disc's edge
    const r = p.length().toVar();
    const mu = sqrt(r.mul(r).oneMinus().max(0)).toVar();
    const q = vec3(p, mu).mul(9).add(U.seed);
    // Cells of rising gas, great ones over small ones; dark threads of cooler gas; spots with a grey rim, in two belts.
    const slow = vec3(0, 0, time.mul(0.03)).toVar();
    const boil = noise3(q.mul(0.9).add(slow)).toVar();
    const cells = noise3(q.mul(7).add(boil.mul(0.7)).add(slow.mul(3))).mul(0.55).add(noise3(q.mul(23).sub(slow.mul(4))).mul(0.45)).toVar();
    const thread = smoothstep(0.1, 0.0, noise3(q.mul(0.42).add(7).add(boil.mul(0.5))).abs()).mul(smoothstep(0.12, 0.5, noise3(q.mul(0.2).add(19)))).toVar();
    const belt = smoothstep(0.14, 0.05, p.y.abs().sub(0.34).abs());
    const dark = noise3(q.mul(0.5).add(31).add(cells.mul(0.06))).mul(belt).toVar();
    const spots = smoothstep(0.3, 0.42, dark).mul(0.5).add(smoothstep(0.42, 0.52, dark).mul(0.42));
    const bright = smoothstep(0.12, 0.34, dark).sub(smoothstep(0.34, 0.42, dark)).mul(0.35); // the net of brighter gas about them
    const face = mix(float(1), boil.mul(0.22).add(cells.mul(0.34)).add(bright).add(0.92).max(0.15), U.grain).mul(spots.oneMinus()).mul(thread.mul(U.grain).mul(0.42).oneMinus());
    const limb = mix(vec3(0.5, 0.2, 0.06), vec3(1, 0.86, 0.66), mu.pow(0.55)).toVar();
    limb.assign(mix(vec3(1), limb, U.grain.mul(0.85).add(0.15)));
    const edge = fwidthEdge(r);
    const a = max(r.sub(1), 0.0001).toVar();
    const angle = p.y.atan(p.x);
    const round = vec3(angle.cos(), angle.sin(), time.mul(0.006).add(U.seed)).toVar();
    const rays = noise3(round.mul(vec3(2.2, 2.2, 1))).mul(0.6).add(noise3(round.mul(vec3(9, 9, 2)).add(a.mul(0.4))).mul(0.3)).add(0.8).max(0.1);
    // Flames of gas held up by its magnets, at the edge.
    const flame = smoothstep(0.1, 0.45, noise3(vec3(round.xy.mul(5), a.mul(9).sub(time.mul(0.02)).add(U.seed))).sub(a.mul(5.5)).add(noise3(round.mul(vec3(1.7, 1.7, 1)).add(3)).mul(0.5))).mul(edge.oneMinus()).mul(U.grain);
    const fade = smoothstep(1, 0.55, uv().sub(0.5).length().mul(2));
    const crown = exp(a.mul(-2.6)).mul(0.09).mul(rays).add(float(0.004).div(a.mul(a).add(0.06))).mul(fade);
    return vec4(U.tone.mul(limb.mul(face).mul(edge).add(vec3(crown)).add(vec3(0.85, 0.2, 0.07).mul(flame).mul(0.55))).mul(U.power), max(edge, flame.mul(0.7)));
  })();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  mesh.frustumCulled = false;
  return { mesh, U };
}
/** 1 inside the unit circle, 0 outside, a pixel wide between. */
const fwidthEdge = (r: THREE.Node<'float'>) => {
  const w = r.dFdx().abs().add(r.dFdy().abs()).max(1e-4);
  return r.sub(1).div(w).add(0.5).clamp(0, 1).oneMinus();
};

/** A world far enough off to be a plain ball: its picture (or its colours), the sun on it, and its air as a rim of light. */
export function createBall(b: Body, map: THREE.CubeTexture | null, rings: THREE.Texture) {
  const U = { sun: uniform(new THREE.Vector3(1, 0, 0)), light: uniform(new THREE.Vector3(1, 1, 1)), eye: uniform(new THREE.Vector3(0, 0, 1)) };
  const m = new THREE.NodeMaterial();
  m.depthTest = m.depthWrite = false;
  const d = normalize(positionLocal);
  const n = mx_fractal_noise_float(d.mul(4), 4, 2.2, 0.55).mul(0.5).add(0.5);
  const [low, high] = b.skin.tones;
  let albedo = (map ? cubeTexture(map, d).rgb : mix(vec3(...low), vec3(...high), n)) as THREE.Node<'vec3'>;
  let own = vec3(0) as unknown as THREE.Node<'vec3'>; // light of its own
  if (b.skin.sea !== undefined) {
    // Not the same shores as from near by, but as much sea, with ice at the poles and cloud over it.
    const wet = smoothstep(0.03, -0.03, noise3(d.mul(2.4)).mul(0.7).add(noise3(d.mul(8)).mul(0.3)).sub((b.skin.sea - 0.5) * 0.9));
    if (b.skin.lava) {
      const hot = starTone(b.skin.lava);
      own = vec3(...hot).mul(wet).mul(smoothstep(0.35, 0, noise3(d.mul(40)).abs()).mul(0.5).add(0.12)) as unknown as THREE.Node<'vec3'>;
    } else {
      albedo = mix(albedo, vec3(0.012, 0.034, 0.06), wet) as unknown as THREE.Node<'vec3'>;
      albedo = mix(albedo, vec3(0.88), smoothstep(0.86, 0.92, d.y.abs().add(noise3(d.mul(9)).mul(0.05)))) as unknown as THREE.Node<'vec3'>;
      if (b.air) albedo = mix(albedo, vec3(0.86), smoothstep(0.1, 0.6, noise3(d.mul(vec3(3, 6, 3))).add(noise3(d.mul(vec3(11, 17, 11))).mul(0.5)).add(0.1)).mul(0.85)) as unknown as THREE.Node<'vec3'>;
    }
  }
  const mu = dot(d, U.sun);
  const sunny = b.air || b.skin.gas ? smoothstep(-0.08, 1, mu).pow(1.15) : mu.max(0).pow(0.8);
  const facing = b.rings ? sunny.mul(underRings(b, rings, d as THREE.Node<'vec3'>, U.sun)) : sunny;
  const rim = dot(d, U.eye).max(0).oneMinus().pow(3);
  const gas = b.air?.haze.gas ?? [0, 0, 0];
  const top = Math.max(...gas, 1e-9);
  const thick = Math.min(1, top * 26);
  m.fragmentNode = vec4(albedo.mul(facing).div(Math.PI).add(vec3(gas[0] / top, gas[1] / top, gas[2] / top).mul(rim).mul(smoothstep(-0.25, 0.5, mu)).mul(0.22 * thick)).mul(U.light).add(own), 1);
  const mesh = new THREE.Mesh(BALL, m);
  mesh.frustumCulled = false;
  return { mesh, U };
}
const BALL = new THREE.SphereGeometry(1, 64, 40);
export type Sky = ReturnType<typeof createSky>;
