// What holds a road up in the air: the slab under a deck, its piers and its lamps, for the islands' bridges
// (isleview.ts) and the cities' skyways (city.ts). The asphalt and the guardrails come with the tiles near the car; a
// plain grey top stands in for them farther off.
import * as THREE from 'three/webgpu';
import type { Road } from './world/roads.ts';

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);

/** Triangles with normals and uv, built up face by face. */
export class Faces {
  pos: number[] = [];
  nor: number[] = [];
  uvs: number[] = [];
  /** A flat quad a, b, c, d, counter-clockwise seen from its front; uv per corner. */
  quad(a: number[], b: number[], c: number[], d: number[], uv = [[0, 0], [0, 0], [0, 0], [0, 0]]) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    const corners = [a, b, c, d];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(...corners[i]);
      this.nor.push(n[0] / l, n[1] / l, n[2] / l);
      this.uvs.push(...uv[i]);
    }
  }
  /** A square beam from a to b, w thick: its four sides. */
  beam(a: THREE.Vector3, b: THREE.Vector3, w: number) {
    const d = b.clone().sub(a).normalize();
    const u = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.95 ? X : Y).normalize().multiplyScalar(w / 2);
    const v = new THREE.Vector3().crossVectors(d, u).normalize().multiplyScalar(w / 2);
    const at = (p: THREE.Vector3, s: number, t: number) => p.clone().addScaledVector(u, s).addScaledVector(v, t).toArray();
    for (const [s0, t0, s1, t1] of [[1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1], [-1, 1, 1, 1]]) this.quad(at(b, s0, t0), at(b, s1, t1), at(a, s1, t1), at(a, s0, t0));
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    return g;
  }
}

export interface Deckwork {
  /** m the slab is deep under the road at point k. */
  deep?: (k: number) => number;
  /** m between piers; 0 for none. `at` picks which of the points may have one. */
  every?: number;
  at?: (k: number) => boolean;
  /** Half the width of a pier, m. */
  pier?: number;
  /** m between lamps; 0 for none. */
  lamps?: number;
}

const EDGE = 0.55; // m the slab reaches past the asphalt (as the tiles' colliders do)

/** The parts of the work under road r, round world point (cx, cz); `ground(x, z)`: what its piers stand on. */
export function deckwork(r: Pick<Road, 'x' | 'z' | 'h' | 'nx' | 'nz' | 'half'>, cx: number, cz: number, ground: (x: number, z: number) => number, o: Deckwork = {}) {
  const { deep = () => 1.5, every = 0, at = () => true, pier = 1.1, lamps = 0 } = o;
  const [slab, top, posts, heads] = [new Faces(), new Faces(), new Faces(), new Faces()];
  const legs: THREE.BufferGeometry[] = [];
  const feet: { x: number; z: number; yaw: number; from: number; to: number }[] = []; // the piers, for colliders
  const out = r.half + EDGE;
  const L = (k: number, d: number, y: number) => [r.x[k] - cx + r.nx[k] * d, r.h[k] + y, r.z[k] - cz + r.nz[k] * d];
  /** Is there none of this same road passing below point k, for a pier there to land on? */
  const clear = (k: number) => !r.x.some((x, j) => r.h[j] < r.h[k] - 4 && Math.hypot(x - r.x[k], r.z[j] - r.z[k]) < out + pier * 1.9 + 1);
  let along = 0;
  let [nextPier, nextLamp] = [every / 2, lamps / 2];
  let side = 1;
  for (let k = 0; k + 1 < r.x.length; k++) {
    const [d0, d1] = [deep(k), deep(k + 1)];
    const foot = out * 0.62; // the box narrows downward
    for (const s of [-1, 1]) {
      slab.quad(L(k, s * out, -0.45), L(k + 1, s * out, -0.45), L(k + 1, s * out, 0.12), L(k, s * out, 0.12));
      slab.quad(L(k, s * foot, -d0), L(k + 1, s * foot, -d1), L(k + 1, s * out, -0.45), L(k, s * out, -0.45));
      slab.quad(L(k, s * r.half, 0.12), L(k + 1, s * r.half, 0.12), L(k + 1, s * out, 0.12), L(k, s * out, 0.12));
    }
    slab.quad(L(k, -foot, -d0), L(k, foot, -d0), L(k + 1, foot, -d1), L(k + 1, -foot, -d1));
    top.quad(L(k, -r.half, -0.05), L(k + 1, -r.half, -0.05), L(k + 1, r.half, -0.05), L(k, r.half, -0.05));
    along += Math.hypot(r.x[k + 1] - r.x[k], r.z[k + 1] - r.z[k]);
    if (every && along >= nextPier && at(k) && clear(k)) {
      nextPier = along + every;
      const [head, base] = [r.h[k] - d0 + 0.1, ground(r.x[k], r.z[k]) - 2];
      if (head - base > 4.5) {
        const yaw = Math.atan2(r.x[k + 1] - r.x[k], r.z[k + 1] - r.z[k]);
        feet.push({ x: r.x[k] - cx, z: r.z[k] - cz, yaw, from: base, to: head });
        legs.push(new THREE.CylinderGeometry(pier, pier * 1.25, head - base, 10).scale(1.5, 1, 1).rotateY(yaw).translate(r.x[k] - cx, (head + base) / 2, r.z[k] - cz));
        legs.push(new THREE.BoxGeometry(2 * foot + 0.6, 1, 2.2).rotateY(yaw).translate(r.x[k] - cx, head - 0.4, r.z[k] - cz));
      }
    }
    if (lamps && along >= nextLamp) {
      nextLamp = along + lamps;
      side = -side;
      const base = new THREE.Vector3(...L(k, side * (r.half + 0.42), 0));
      const high = base.clone().setY(base.y + 7.5);
      const arm = new THREE.Vector3(...L(k, side * (r.half - 1.6), 7.8));
      posts.beam(base, high, 0.16);
      posts.beam(high, arm, 0.1);
      heads.beam(arm.clone().setY(arm.y - 0.02), arm.clone().setY(arm.y - 0.22), 0.5);
    }
  }
  return { slab: slab.geometry(), top: top.geometry(), legs, feet, posts: posts.geometry(), heads: heads.geometry() };
}
