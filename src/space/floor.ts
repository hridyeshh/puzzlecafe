// The ground of a world as it is drawn close to: flat triangles between the points of its finest squares (tileworker.ts), so
// that wheels roll on what is seen and not on the finer hills that are not drawn. Pure; tested in rover.test.ts.
import { Vector3 } from 'three';
import type { Body } from './bodies.ts';
import { type Ground, newSpot } from './ground.ts';
import type { Floor } from './rover.ts';
import { FACES, N, deepest, onFace } from './tileworker.ts';

interface Point {
  at: Vector3;
  sea: number;
  ice: number;
}

/** Fills in the ground under a point of the world's own frame (metres from its middle). */
export function makeFloor(b: Body, ground: Ground) {
  const across = N * 2 ** deepest(b); // squares along a face
  const fine = ((b.radius * Math.PI) / 2) / across;
  const seen = new Map<number, Point>();
  const [d, spot] = [[0, 0, 0], newSpot()];
  function point(face: number, i: number, j: number): Point {
    const key = (face * (across + 1) + i) * (across + 1) + j;
    let p = seen.get(key);
    if (!p) {
      if (seen.size > 6000) seen.clear();
      onFace(face, -1 + (2 * i) / across, -1 + (2 * j) / across, d);
      const r = b.radius + ground.at(d[0], d[1], d[2], fine, spot).h;
      seen.set(key, (p = { at: new Vector3(d[0] * r, d[1] * r, d[2] * r), sea: spot.sea, ice: spot.ice }));
    }
    return p;
  }
  const [e, w] = [new Vector3(), new Vector3()];
  return (at: Vector3, out: Floor) => {
    const [x, y, z] = [Math.abs(at.x), Math.abs(at.y), Math.abs(at.z)];
    const face = x >= y && x >= z ? (at.x > 0 ? 0 : 1) : y >= z ? (at.y > 0 ? 2 : 3) : at.z > 0 ? 4 : 5;
    const [a, c, o] = FACES[face];
    const deep = at.x * o[0] + at.y * o[1] + at.z * o[2];
    const along = (v: number[]) => ((Math.atan((at.x * v[0] + at.y * v[1] + at.z * v[2]) / deep) * 4) / Math.PI + 1) * 0.5 * across;
    const [p, q] = [along(a), along(c)];
    const [i, j] = [Math.min(across - 1, Math.max(0, Math.floor(p))), Math.min(across - 1, Math.max(0, Math.floor(q)))];
    const [u, v] = [p - i, q - j];
    const [p00, p11] = [point(face, i, j), point(face, i + 1, j + 1)];
    const third = u >= v ? point(face, i + 1, j) : point(face, i, j + 1);
    if (u >= v) {
      e.copy(third.at).sub(p00.at);
      w.copy(p11.at).sub(third.at);
    } else {
      e.copy(p11.at).sub(third.at);
      w.copy(third.at).sub(p00.at);
    }
    out.at.copy(p00.at).addScaledVector(e, u).addScaledVector(w, v);
    out.up.copy(e).cross(w).normalize();
    if (out.up.dot(at) < 0) out.up.negate();
    out.wet = Math.max(p00.sea, p11.sea, third.sea) > 0.5;
    out.ice = p00.ice > 0.5;
  };
}
