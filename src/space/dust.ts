// What wheels and engines throw up from the ground of a world, and the tracks that are left on it. Each grain flies by itself,
// as it would there: with no air the whole of its arc, clean, up and down again; in air it is stopped within a step or two,
// and hangs. All in the world's own frame, metres from its middle, so that nothing drifts as the world turns.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraNear, cameraProjectionMatrix, float, fract, mix, modelViewMatrix, positionLocal, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Cast } from './globe.ts';
import { RADIUS, type Rover } from './rover.ts';

const MOST = 12000; // grains in flight
const LEAN = 0.13; // m either way over a tread

/** Where the dust is: what pulls at it, and how soon the air there stops it (s; Infinity where there is none). */
export interface Place {
  pull: THREE.Vector3;
  stops: number;
}

/** `behind`: m to the ground at a pixel; `cast`: the shadow of the ship and the car, which falls on dust too. */
export function createDust(behind: THREE.Node<'float'>, cast: Cast) {
  // Of each grain in flight: where it is, how it goes; how old it is and gets, how wide it was, and how much of it there is.
  const at = new Float64Array(MOST * 3);
  const go = new Float32Array(MOST * 3);
  const own = new Float32Array(MOST * 4);
  let n = 0;
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  g.setIndex(quad.index);
  g.setAttribute('position', quad.getAttribute('position'));
  const spot = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage); // m from the eye, and how wide
  const much = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('spot', spot);
  const flies = new THREE.InstancedBufferAttribute(go, 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('much', much);
  g.setAttribute('flies', flies);
  g.instanceCount = 0;
  const [light, shade] = [uniform(new THREE.Vector3()), uniform(new THREE.Vector3())]; // how light it is, in the sun and out of it
  const m = new THREE.NodeMaterial();
  Object.assign(m, { transparent: true, depthWrite: false, fog: false });
  const p = attribute<'vec3'>('position', 'vec3');
  const s = attribute<'vec4'>('spot', 'vec4');
  // Drawn out along the way it flies, the more the faster.
  const seen = Fn(() => {
    const fly = modelViewMatrix.mul(vec4(attribute<'vec3'>('flies', 'vec3'), 0)).xy.add(vec2(1e-4, 0)).toVar();
    const pace = fly.length();
    const way = fly.div(pace).toVar();
    const long = p.x.mul(s.w).mul(pace.mul(0.35).min(5).add(1));
    const across = p.y.mul(s.w);
    return modelViewMatrix.mul(vec4(s.xyz, 1)).xyz.add(vec3(way.mul(long).add(vec2(way.y.negate(), way.x).mul(across)), 0));
  })().toVarying();
  m.vertexNode = cameraProjectionMatrix.mul(vec4(seen, 1));
  const off = p.xy.toVarying();
  const wide = s.w.toVarying();
  m.fragmentNode = Fn(() => {
    const lit = mix(float(1), cast.lit(seen, 1), cast.on);
    return vec4(shade.add(light.mul(lit)), smoothstep(1, 0.05, off.length()).mul(attribute<'float'>('much', 'float').toVarying()).mul(behind.add(seen.z).div(wide).add(0.35).clamp(0, 1)).mul(smoothstep(1.5, 5, seen.z.negate()))); // a puff fades into the ground it meets, and before the lens
  })();
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.visible = false;

  const [v, w, side0] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let owed = 0; // of a grain, from the last frame
  /** One more: `from` a place, going at `vel`. */
  function add(from: THREE.Vector3, vel: THREE.Vector3, up: THREE.Vector3, o: Place, wide: number, thick: number) {
    if (n === MOST) return;
    const rise = Math.max(0.02, vel.dot(up));
    at.set([from.x, from.y, from.z], n * 3);
    go.set([vel.x, vel.y, vel.z], n * 3);
    // Without air until it is down again; in air until it has thinned out.
    own.set([0, o.stops === Infinity ? Math.min(16, (2 * rise) / Math.max(o.pull.length(), 1e-4)) : 1.1 + Math.random() * 2.2, wide, thick], n * 4);
    n++;
  }

  return {
    mesh,
    light: light.value,
    shade: shade.value,
    /** `dt` s go by; `eye` is in the world's frame, `turn` how that stands. */
    tick(dt: number, o: Place, eye: THREE.Vector3, turn: THREE.Quaternion) {
      const { x: gx, y: gy, z: gz } = o.pull;
      const free = o.stops === Infinity;
      const keep = free ? 1 : Math.exp(-dt / o.stops);
      const [reach, sink] = free ? [dt, dt * dt * 0.5] : [o.stops * (1 - keep), o.stops * dt * 0.1]; // (fine dust falls far slower than a stone)
      for (let k = 0; k < n; k++) {
        const [a, b] = [k * 3, k * 4];
        const age = (own[b] += dt);
        if (age >= own[b + 1]) {
          // The last one takes its place.
          n--;
          at.copyWithin(a, n * 3, n * 3 + 3);
          go.copyWithin(a, n * 3, n * 3 + 3);
          own.copyWithin(b, n * 4, n * 4 + 4);
          k--;
          continue;
        }
        at[a] += go[a] * reach + gx * sink;
        at[a + 1] += go[a + 1] * reach + gy * sink;
        at[a + 2] += go[a + 2] * reach + gz * sink;
        if (free) {
          go[a] += gx * dt;
          go[a + 1] += gy * dt;
          go[a + 2] += gz * dt;
        } else {
          go[a] *= keep;
          go[a + 1] *= keep;
          go[a + 2] *= keep;
        }
        const t = age / own[b + 1];
        const wide = own[b + 2] * (free ? 1 + age * 0.22 : 1 + 6 * Math.sqrt(t));
        spot.setXYZW(k, at[a] - eye.x, at[a + 1] - eye.y, at[a + 2] - eye.z, wide);
        much.setX(k, own[b + 3] * (free ? 1 / (1 + age * 0.55) : Math.min(1, age * 12) * (1 - t) ** 1.6));
      }
      mesh.visible = n > 0;
      g.instanceCount = n;
      if (!n) return;
      mesh.quaternion.copy(turn);
      for (const [buffer, wide] of [[spot, 4], [much, 1], [flies, 3]] as const) {
        buffer.clearUpdateRanges();
        buffer.addUpdateRange(0, n * wide);
        buffer.needsUpdate = true;
      }
    },
    /** From the wheels: what sticks to the wire is carried up behind and let go, and what spins under it is thrown back. */
    wheels(dt: number, r: Rover, o: Place) {
      const [ahead, up, side] = [[0, 0, 1], [0, 1, 0], [1, 0, 0]].map((d) => new THREE.Vector3(...d).applyQuaternion(r.turn));
      const free = o.stops === Infinity;
      for (const [i, wheel] of r.wheels.entries()) {
        const pace = Math.abs(wheel.rim);
        if (!wheel.load || pace < 1.2) continue;
        const hold = Math.min(1, wheel.load / 200); // a wheel that barely touches lifts little
        owed += Math.min(1, pace / 12) ** 1.5 * (0.35 + Math.min(1, Math.abs(wheel.slip) / 2)) * hold * (free ? 1900 : 130) * (i < 2 ? 0.4 : 1) * (1 - n / MOST) * dt;
        const f = w.copy(ahead).applyAxisAngle(up, i < 2 ? r.steer : 0);
        for (; owed >= 1; owed--) {
          const turn = 0.1 + 0.85 * Math.random() ** 1.6; // how far round the wheel it is let go, from the ground: over that its arch is in the way
          const kept = 0.6 + 0.4 * Math.random();
          const fine = free && Math.random() < 0.8; // a veil of it, or a clod
          const from = wheel.spot.clone().addScaledVector(f, -Math.sin(turn) * RADIUS * Math.sign(wheel.rim)).addScaledVector(up, (1 - Math.cos(turn)) * RADIUS + 0.02).addScaledVector(side, (Math.random() * 2 - 1) * LEAN);
          v.copy(r.vel).addScaledVector(f, -wheel.rim * Math.cos(turn) * kept).addScaledVector(up, pace * Math.sin(turn) * kept).addScaledVector(side, (Math.random() - 0.5) * pace * 0.16);
          add(from, v, r.up, o, fine ? 0.03 + Math.random() ** 2 * 0.12 : free ? 0.003 + Math.random() * 0.007 : 0.12 + Math.random() * 0.12, fine ? 0.035 + Math.random() * 0.045 : free ? 0.5 : 0.16 + Math.random() * 0.12);
        }
      }
    },
    /** Under engines that blow down on the ground at `under`: a low sheet of it, outward. `hard` 0–1, `wide` m across. */
    blow(dt: number, under: THREE.Vector3, up: THREE.Vector3, hard: number, wide: number, o: Place) {
      const free = o.stops === Infinity;
      side0.set(up.y, up.z, up.x).cross(up).normalize();
      for (owed += hard * (free ? 1100 : 260) * (1 - n / MOST) * dt; owed >= 1; owed--) {
        const out = w.copy(side0).applyAxisAngle(up, Math.random() * Math.PI * 2);
        const from = under.clone().addScaledVector(out, wide * (0.3 + Math.random() * 0.7)).addScaledVector(up, 0.03);
        const pace = (free ? 9 + 22 * Math.random() : 6 + 10 * Math.random()) * Math.sqrt(hard);
        const steep = free ? 0.03 + 0.14 * Math.random() ** 2 : 0.05 + 0.3 * Math.random();
        add(from, v.copy(out).multiplyScalar(pace * Math.cos(steep)).addScaledVector(up, pace * Math.sin(steep)), up, o, (free ? 0.1 + Math.random() * 0.16 : 0.2 + Math.random() * 0.25) * Math.sqrt(wide), free ? 0.07 + Math.random() * 0.08 : 0.12);
      }
    },
    clear() {
      n = owed = 0;
      mesh.visible = false;
    },
  };
}

const PIECES = 2048; // of a track, each this long:
const PIECE = 0.38; // m

/** The marks of four wheels: strips laid on the ground that darken it, the oldest taken up again. */
export function createTracks(webgl: boolean) {
  const at = new THREE.BufferAttribute(new Float32Array(4 * PIECES * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const how = new THREE.BufferAttribute(new Float32Array(4 * PIECES * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage); // across it −1 or 1, m along it, how deep 0–1
  const index = new Uint32Array(4 * PIECES * 6);
  for (let k = 0; k < 4 * PIECES; k++) {
    const next = (k + 1) % PIECES ? k + 1 : k + 1 - PIECES;
    index.set([k * 2, k * 2 + 1, next * 2, next * 2, k * 2 + 1, next * 2 + 1], k * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', at);
  g.setAttribute('how', how);
  g.setIndex(new THREE.BufferAttribute(index, 1));
  const m = new THREE.NodeMaterial();
  // It takes light away: whatever the ground is, less of it.
  Object.assign(m, { transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true, depthFunc: THREE.GreaterEqualDepth, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor });
  const near = modelViewMatrix.mul(vec4(positionLocal, 1)).xyz.mul(0.9955); // a hair nearer than the ground it lies on, and in the same place on the screen
  const seen = near.toVarying();
  m.vertexNode = cameraProjectionMatrix.mul(vec4(near, 1));
  if (webgl) m.depthNode = cameraNear.div(seen.z.negate()); // as globe.ts's reversed()
  m.fragmentNode = Fn(() => {
    const h = attribute<'vec3'>('how', 'vec3').toVarying();
    const away = seen.length();
    const print = fract(h.y.div(0.145).add(h.x.abs().mul(0.5)));
    const bar = mix(float(0.34), smoothstep(0, 0.1, print).mul(smoothstep(0.46, 0.36, print)), smoothstep(26, 7, away));
    const dark = h.z.mul(bar.mul(0.42).add(0.2)).mul(smoothstep(1, 0.86, h.x.abs())).mul(smoothstep(500, 250, away));
    return vec4(vec3(dark.oneMinus()), 1);
  })();
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  const base = mesh.position; // own frame: what the strips are measured from
  const wheels = Array.from({ length: 4 }, (_, k) => ({ first: k * PIECES, now: 0, along: 0, last: new THREE.Vector3(), down: false }));
  const [side, p] = [new THREE.Vector3(), new THREE.Vector3()];
  /** Piece `k` of a wheel's strip: its two edges about `mid`. */
  function lay(k: number, mid: THREE.Vector3, up: THREE.Vector3, along: number, deep: number) {
    for (const [j, x] of [[0, -1], [1, 1]]) {
      p.copy(mid).sub(base).addScaledVector(side, x * LEAN).addScaledVector(up, 0.012);
      at.setXYZ(k * 2 + j, p.x, p.y, p.z);
      how.setXYZ(k * 2 + j, x, along, deep);
    }
    at.addUpdateRange(k * 6, 6);
    how.addUpdateRange(k * 6, 6);
  }
  return {
    mesh,
    /** Once a frame, with the car where it now is: `soft` 0–1 is how well the ground takes a print. */
    tick(r: Rover, soft: number) {
      for (const a of [at, how]) {
        a.clearUpdateRanges();
        a.needsUpdate = true;
      }
      if (!mesh.visible) base.copy(r.at);
      else if (base.distanceTo(r.at) > 1500) {
        const { x, y, z } = p.copy(base).sub(r.at);
        for (let k = 0; k < at.count; k++) at.setXYZ(k, at.getX(k) + x, at.getY(k) + y, at.getZ(k) + z);
        base.copy(r.at);
        at.addUpdateRange(0, at.array.length);
      }
      mesh.visible = true;
      side.set(1, 0, 0).applyQuaternion(r.turn);
      for (const [i, w] of wheels.entries()) {
        const { spot, load } = r.wheels[i];
        const slot = (k: number) => w.first + ((w.now + k + PIECES) % PIECES);
        /** The strip's end is here now; what comes after it in the ring lies folded up there, unseen. */
        const end = (deep: number) => {
          const along = w.along + spot.distanceTo(w.last);
          lay(slot(0), spot, r.up, along, deep);
          lay(slot(1), spot, r.up, along, 0);
          for (const j of [0, 1]) how.setZ(slot(2) * 2 + j, 0);
          how.addUpdateRange(slot(2) * 6, 6);
        };
        if (!load) {
          w.down = false;
          continue;
        }
        if (!w.down) {
          // Down again: a new strip begins here, after a gap.
          w.down = true;
          w.now = (w.now + 2) % PIECES;
          w.last.copy(spot);
          lay(slot(-1), spot, r.up, w.along, 0);
        }
        const deep = soft * Math.min(1, 0.12 + load / 1400);
        end(deep);
        const far = spot.distanceTo(w.last);
        if (far < PIECE) continue;
        w.along += far;
        w.last.copy(spot);
        w.now = (w.now + 1) % PIECES;
        end(deep);
      }
    },
    clear() {
      how.array.fill(0);
      how.clearUpdateRanges();
      how.needsUpdate = true;
      mesh.visible = false;
      for (const w of wheels) w.down = false;
    },
  };
}
