// Rings: ice in a sheet thinner than a house is tall and wider than any world. From afar they are a flat picture in two
// halves, what lies behind the planet and what lies before it; from near by, the ice itself, boulder by boulder, going
// round with the ship. Lit as such sheets are (Chandrasekhar's single scattering): the side away from the sun is dark
// where the ice is thick and shines where it is thin.
import * as THREE from 'three/webgpu';
import { Fn, attribute, dot, exp, float, fract, normalize, positionLocal, positionView, select, sin, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { mulberry32 } from '../world/hash.ts';
import type { Body } from './bodies.ts';
import { reversed } from './globe.ts';
import { noise3 } from './noise3.ts';

type F = THREE.Node<'float'>;
type V3 = THREE.Node<'vec3'>;
const TILE = 360; // m: the boulders about the eye come round again after this
const DEEP = 13; // m from the top of the sheet to its bottom
const NEAR = 25_000; // m: nearer than this the sheet is drawn about the eye, where its own great size would shake it

/** The sheet as it is at the eye. */
export interface Ice {
  of: Body;
  r: number; // m from the planet's middle
  z: number; // m the eye is over the middle of the sheet
  shift: [number, number]; // m the eye has gone through it, outward and along
  out: THREE.Vector3; // the ways out, and up from it
  pole: THREE.Vector3;
}

/** How thick the ice is `r01` of the way from the rings' inner edge to their outer, and its colour. */
const iceOf = (b: Body, map: THREE.Texture, r01: F): { tone: V3; much: F } => {
  if (b.id !== 'saturn') {
    // Uranus has threads of soot.
    const thread = smoothstep(0.03, 0.004, r01.mul(9.02).fract().sub(0.5).abs()).mul(0.4).toVar();
    return { tone: vec3(0.12), much: thread.mul(smoothstep(0, 0.02, r01)).mul(smoothstep(1, 0.98, r01)) as F };
  }
  const s = texture(map, vec2(r01, 0.5)).level(float(0)).toVar();
  return { tone: vec3(1, 0.93, 0.83).mul(s.rgb.dot(vec3(0.4, 0.5, 0.1)).div(s.a.max(0.2)).mul(1.35).clamp(0.2, 1)) as unknown as V3, much: s.a.min(0.985) as unknown as F };
};
/** What is left of the sunlight at `p` (of the planet's radii, own frame) once the rings have had theirs. */
export const underRings = (b: Body, map: THREE.Texture, p: V3, sun: V3): F => {
  const t = p.y.negate().div(select(sun.y.abs().greaterThan(1e-4), sun.y, float(1e-4)));
  const [from, to] = [b.rings![0] / b.radius, b.rings![1] / b.radius];
  const r01 = p.add(sun.mul(t)).xz.length().sub(from).div(to - from).toVar();
  const much = iceOf(b, map, r01.clamp(0, 1)).much;
  return select(t.greaterThan(0).and(r01.greaterThan(0)).and(r01.lessThan(1)), much.mul(0.9).oneMinus(), float(1)) as unknown as F;
};
/** What comes from a sheet through which a ray meets `much` ice: `up` and `mu` are how steeply sun and eye look at it. */
const glow = (tone: V3, much: F, lit: THREE.Node<'bool'>, up: F, mu: F, phase: F): V3 => {
  const deep = much.oneMinus().max(0.01).log().negate().mul(1.1).toVar();
  const [a, b] = [up.max(0.03).toVar(), mu.max(0.02).toVar()];
  const front = a.div(a.add(b)).mul(exp(deep.mul(float(1).div(a).add(float(1).div(b))).negate()).oneMinus());
  const gap = select(a.sub(b).abs().lessThan(0.004), float(0.004), a.sub(b));
  const back = a.div(gap).mul(exp(deep.div(a).negate()).sub(exp(deep.div(b).negate()))).max(0);
  return tone.mul(select(lit, front, back).mul(phase.add(1).div(2).max(0).pow(1.5).mul(2.4).add(0.5)).mul(0.17).add(much.mul(0.0025))) as unknown as V3;
};

function boulders() {
  const random = mulberry32(17);
  /** One lump of ice, its corners pushed in and out. */
  const lump = (fine: number) => {
    const g = new THREE.IcosahedronGeometry(1, fine); // each face has corners of its own
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const [x, y, z] = [p.getX(k), p.getY(k), p.getZ(k)];
      const s = 0.78 + 0.2 * Math.sin(x * 3.1 + 1) * Math.sin(y * 2.7 + 2) + 0.16 * Math.sin(z * 5.3 + x * 2) + 0.07 * Math.sin(y * 11 + z * 7);
      p.setXYZ(k, x * s, y * s * 0.86, z * s * 1.1);
    }
    return g;
  };
  const make = (count: number, from: number, to: number, fine: number) => {
    const base = lump(fine);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', base.getAttribute('position'));
    const [spot, turn] = [new Float32Array(count * 4), new Float32Array(count * 4)];
    for (let k = 0; k < count; k++) {
      // As many as there are of each size in the rings: an eighth as many twice as wide.
      const size = 1 / Math.sqrt(1 / from ** 2 + (1 / to ** 2 - 1 / from ** 2) * random());
      spot.set([random(), (random() + random() + random()) / 3, random(), size], k * 4);
      const q = new THREE.Quaternion().random();
      const v = new THREE.Vector4(q.x, q.y, q.z, q.w);
      turn.set([v.x, v.y, v.z, v.w], k * 4);
    }
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(spot, 4));
    g.setAttribute('face', new THREE.InstancedBufferAttribute(turn, 4));
    g.instanceCount = count;
    return g;
  };
  return [make(1300, 1.5, 7, 2), make(9000, 0.45, 1.5, 0)];
}

export function createRings(b: Body, map: THREE.Texture, webgl = false) {
  const [from, to] = b.rings!;
  const U = {
    sun: uniform(new THREE.Vector3()), // in the planet's own frame
    eye: uniform(new THREE.Vector3()), // m from its middle, in it
    light: uniform(new THREE.Vector3(1, 1, 1)),
    scale: uniform(1), // m to one of the units it is drawn in
    cut: uniform(0), // m about the eye left out
  };
  const g = new THREE.RingGeometry(from, to, 720, 1).rotateX(-Math.PI / 2);
  const half = (before: boolean) => {
    const m = new THREE.NodeMaterial();
    Object.assign(m, { transparent: true, side: THREE.DoubleSide, depthWrite: false, depthTest: false });
    m.fragmentNode = Fn(() => {
      const p = positionLocal;
      const away = positionView.length().mul(U.scale).toVar();
      const { tone, much } = iceOf(b, map, p.xz.length().sub(from).div(to - from));
      const toEye = normalize(U.eye.sub(p)).toVar();
      const along = dot(p, U.sun);
      const off = p.sub(U.sun.mul(along)).length();
      const day = select(along.lessThan(0), smoothstep(b.radius * 0.985, b.radius * 1.01, off), float(1));
      const lit = U.sun.y.sign().equal(U.eye.y.sign());
      const c = glow(tone, much, lit, U.sun.y.abs(), toEye.y.abs(), dot(U.sun, toEye)).mul(day.mul(0.99).add(0.01)).mul(U.light);
      // Before or behind the planet: on this side of the circle where its edge is seen, or beyond it.
      const side = dot(p, U.eye).sub(b.radius ** 2);
      const mine = (before ? side.greaterThan(0) : side.lessThanEqual(0)).and(away.greaterThan(U.cut));
      const through = exp(much.oneMinus().max(0.01).log().mul(1.1).div(toEye.y.abs().max(0.03))).oneMinus();
      const a = select(mine, through, float(0)).toVar();
      return vec4(c.mul(select(mine, float(1), float(0))), a);
    })();
    Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    return mesh;
  };
  const [behind, before] = [half(false), half(true)];

  // ---------- from among it: x outward, y up from the sheet, z along the way it goes round (backward)
  const N = {
    z: uniform(0),
    shift: uniform(new THREE.Vector2()),
    sun: uniform(new THREE.Vector3(0, 1, 0)),
    r01: uniform(0),
    ship: uniform(new THREE.Vector3(0, 1e6, 0)),
    planet: uniform(0.3), // how much light the planet throws on it
  };
  const field = new THREE.Group();
  field.visible = false;
  /** Lumpiness of the ice: its own weight draws it into streaks. `p`: m through the sheet; repeats in TILE for its finest. */
  const streaks = (p: THREE.Node<'vec2'>, away: F): F => {
    const u = p.div(TILE).toVar();
    const small = noise3(vec3(u.x.mul(16).add(u.y.mul(8)), 0.4, u.y.mul(8))).mul(smoothstep(9000, 1500, away));
    const mid = noise3(vec3(u.x.mul(2).add(u.y), 3.4, u.y.mul(0.5))).mul(smoothstep(40_000, 9000, away));
    return small.mul(0.6).add(mid.mul(0.55)) as unknown as F;
  };
  if (b.id === 'saturn') {
    const sheet = new THREE.NodeMaterial();
    Object.assign(sheet, { transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    reversed(sheet, webgl);
    sheet.fragmentNode = Fn(() => {
      const p = positionLocal.xz.toVar();
      const away = positionView.length().toVar();
      const { tone, much } = iceOf(b, map, N.r01.add(p.x.div(to - from)));
      const at = p.add(N.shift).toVar();
      const lumps = streaks(at, away);
      const grit = noise3(vec3(at.x.div(2.6), 1.7, at.y.div(2.6))).mul(0.6).add(noise3(vec3(at.x.div(9), 5.1, at.y.div(9))).mul(0.6)).mul(smoothstep(1400, 200, away)).toVar();
      const thick = much.mul(lumps.mul(0.5).add(grit.mul(0.5)).add(0.96)).clamp(0, 0.985).toVar();
      const toEye = normalize(vec3(p.x.negate(), N.z, p.y.negate())).toVar();
      const lit = N.sun.y.sign().equal(N.z.sign());
      const c = glow(tone.mul(lumps.mul(0.28).add(grit.mul(0.7)).add(1).max(0.1)) as unknown as V3, thick, lit, N.sun.y.abs(), toEye.y.abs(), dot(N.sun, toEye));
      // Close by it is boulders, with only their dust between them.
      const near = smoothstep(150, 40, away).mul(0.75).oneMinus();
      const through = exp(thick.oneMinus().max(0.01).log().mul(1.1).div(toEye.y.abs().max(0.05))).oneMinus();
      const a = through.mul(near).mul(smoothstep(NEAR, NEAR * 0.97, away)).toVar();
      return vec4(c.mul(U.light).mul(near), a);
    })();
    const disc = new THREE.Mesh(new THREE.CircleGeometry(NEAR, 96).rotateX(-Math.PI / 2), sheet);
    disc.renderOrder = 2;
    const rock = new THREE.NodeMaterial();
    reversed(rock, webgl);
    const spot = attribute<'vec4'>('spot', 'vec4');
    const face = attribute<'vec4'>('face', 'vec4');
    const flat = fract(spot.xz.sub(N.shift.div(TILE)).add(0.5)).sub(0.5).mul(TILE);
    rock.positionNode = Fn(() => {
      const mid = vec3(flat.x, spot.y.sub(0.5).mul(DEEP).sub(N.z), flat.y).toVar();
      const crowd = streaks(flat.add(N.shift) as THREE.Node<'vec2'>, float(0));
      const edge = smoothstep(TILE * 0.49, TILE * 0.36, flat.length());
      const size = spot.w.mul(edge).mul(smoothstep(-0.5, 0.1, crowd)).toVar();
      // The ship shoulders it aside.
      const gap = mid.sub(N.ship).toVar();
      const far = gap.length().max(0.01).toVar();
      mid.addAssign(gap.div(far).mul(smoothstep(19, 5, far)).mul(12));
      const v = positionLocal.mul(size).toVar();
      const t = face.xyz.cross(v).mul(2).toVar();
      return mid.add(v).add(t.mul(face.w)).add(face.xyz.cross(t));
    })();
    const own = positionLocal.toVarying(); // where the corner came to
    rock.fragmentNode = Fn(() => {
      const n = normalize(own.dFdx().cross(own.dFdy())).toVar();
      const toEye = normalize(own.negate()).toVar();
      n.assign(n.mul(dot(n, toEye).sign()));
      const grain = noise3(own.add(vec3(N.shift.x, N.z, N.shift.y)).mul(1.3)).toVar();
      const facing = dot(n, N.sun).max(0);
      // The deeper it lies from the sunlit side, the more there is between it and the sun.
      const deep = float(DEEP / 2).sub(own.y.add(N.z).mul(N.sun.y.sign())).max(0).div(DEEP);
      const sunlit = exp(deep.mul(-0.35).div(N.sun.y.abs().max(0.06)));
      const round = float(0.05).add(N.planet.mul(n.x.negate().mul(0.5).add(0.5)).mul(0.12)).add(sunlit.mul(0.035));
      const tone = vec3(0.86, 0.83, 0.78).mul(grain.mul(0.14).add(0.94)).mul(smoothstep(-0.5, 0.4, sin(spot.x.mul(97))).mul(0.25).add(0.75));
      return vec4(tone.mul(facing.mul(sunlit).add(round)).div(Math.PI).mul(U.light), 1);
    })();
    for (const geometry of boulders()) field.add(new THREE.Mesh(geometry, rock));
    field.add(disc);
    for (const o of field.children) o.frustumCulled = false;
  }

  const [m4, z, inv] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion()];
  return {
    behind,
    before,
    field,
    /** `rel`: the planet's middle from the eye; `q`: how it is turned; `way`: to its star; `ship`: from the eye. */
    set(rel: THREE.Vector3, q: THREE.Quaternion, way: THREE.Vector3, light: THREE.Vector3, ice?: Ice, ship?: THREE.Vector3) {
      const d = rel.length();
      const units = 1e6 / d;
      for (const o of [behind, before]) {
        o.position.copy(rel).multiplyScalar(units);
        o.quaternion.copy(q);
        o.scale.setScalar(units);
      }
      inv.copy(q).invert();
      U.eye.value.copy(rel).negate().applyQuaternion(inv);
      U.sun.value.copy(way).applyQuaternion(inv);
      U.light.value.copy(light);
      U.scale.value = 1 / units;
      field.visible = !!ice && Math.abs(ice.z) < 6000 && field.children.length > 0;
      U.cut.value = field.visible ? NEAR : 0;
      if (!ice || !field.visible) return;
      z.copy(ice.out).cross(ice.pole);
      field.quaternion.setFromRotationMatrix(m4.makeBasis(ice.out, ice.pole, z));
      inv.copy(field.quaternion).invert();
      N.z.value = ice.z || 0.01;
      N.shift.value.set(ice.shift[0], ice.shift[1]);
      N.sun.value.copy(way).applyQuaternion(inv);
      N.r01.value = (ice.r - from) / (to - from);
      N.planet.value = (b.radius / ice.r) ** 2 * Math.max(0, 0.5 - way.dot(ice.out) * -0.5);
      N.ship.value.copy(ship ?? z.set(0, 1e6, 0)).applyQuaternion(inv);
      field.children.at(-1)!.position.y = -ice.z;
    },
  };
}
export type Rings = ReturnType<typeof createRings>;
export { TILE };
