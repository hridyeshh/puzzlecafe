// The inland road grid: jittered nodes every GRID m, which edges between them exist, and which are highways.
// Decided from hashes and continentalness alone, so the land (mountain passes, in fields) and the roads share it.
import { hash, rand } from './hash.ts';

export const GRID = 1024; // m between inland road nodes
export const MS = 8; // m between road vertices, and the marching-squares step (roads.ts)
const EDGE_P = 0.72; // chance a grid edge exists before dead ends are filled in
const RUN = 100; // steps of MS a road runs on past a sea-side node at most
const BEND = MS / 70; // the most it turns in a step

export type Nodes = ReturnType<typeof makeNodes>;

const major = (n: number) => ((n % 3) + 3) % 3 === 0;
/** Highways run along every third grid line. */
export const isHighway = (i: number, j: number, dir: number) => major(dir === 0 ? j : i);

/** Where the road grid's node (i, j) stands: in the middle part of its square, a highway's close to the middle. */
export const nodePoint = (seed: number, i: number, j: number): [number, number] => [
  (i + 0.5 + (rand(seed, i, j, 11) - 0.5) * (major(i) ? 0.12 : 0.6)) * GRID,
  (j + 0.5 + (rand(seed, i, j, 12) - 0.5) * (major(j) ? 0.12 : 0.6)) * GRID,
];

export type Point = [number, number, number, number]; // x, z, unit tangent x, z
/** A road's way from p1 to p2, coming from p0 and going on to p3: where it is at t, 0 to 1. */
export function catmullRom(p0: number[], p1: number[], p2: number[], p3: number[], t: number): Point {
  const t2 = t * t;
  const t3 = t2 * t;
  const pos = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
  const der = (a: number, b: number, c: number, d: number) =>
    0.5 * (c - a + 2 * (2 * a - 5 * b + 4 * c - d) * t + 3 * (3 * b - a - 3 * c + d) * t2);
  const tx = der(p0[0], p1[0], p2[0], p3[0]);
  const tz = der(p0[1], p1[1], p2[1], p3[1]);
  const l = Math.hypot(tx, tz) || 1;
  return [pos(p0[0], p1[0], p2[0], p3[0]), pos(p0[1], p1[1], p2[1], p3[1]), tx / l, tz / l];
}

/** The grid for `seed`; nodes stand where continentalness is over `nodeC`, the coast road where it is `coast`, and no edge is `closed`. Edge (i, j, dir) joins node (i, j) to its +x (dir 0) or +z (1) neighbour. */
export function makeNodes(seed: number, continent: (x: number, z: number) => number, nodeC: number, coast: number, closed: (i: number, j: number, dir: number) => boolean) {
  const highway = isHighway; // their nodes barely move across them, so they run nearly straight
  const nodeAt = (i: number, j: number) => nodePoint(seed, i, j);
  const land = (i: number, j: number) => {
    const [x, z] = nodeAt(i, j);
    return continent(x, z) > nodeC;
  };
  const base = (i: number, j: number, dir: number) => highway(i, j, dir) || (rand(seed, i, j, 20 + dir) < EDGE_P && !closed(i, j, dir));
  // A node's four edges as [i, j, dir]: +x, +z, -x, -z.
  const around = (i: number, j: number) => [[i, j, 0], [i, j, 1], [i - 1, j, 0], [i, j - 1, 1]];
  // Edges a node adds so it is no dead end. Decided from base edges only, so both ends of an edge agree.
  const forced = (i: number, j: number) => {
    const all = around(i, j);
    const missing = all.filter(([a, b, d]) => !base(a, b, d));
    const need = 2 - (all.length - missing.length);
    if (need <= 0) return [];
    return missing
      .filter(([a, b, d]) => !closed(a, b, d))
      .sort((p, q) => hash(seed, p[0], p[1], 30 + p[2]) - hash(seed, q[0], q[1], 30 + q[2]))
      .slice(0, need)
      .map(([a, b, d]) => `${a},${b},${d}`);
  };
  const exists = (i: number, j: number, dir: number) => {
    const bi = i + 1 - dir;
    const bj = j + dir;
    const la = land(i, j);
    const lb = land(bi, bj);
    if (!la && !lb) return false;
    if (base(i, j, dir)) return true;
    const key = `${i},${j},${dir}`;
    return (la && forced(i, j).includes(key)) || (lb && forced(bi, bj).includes(key));
  };
  // Junction unless the road just runs straight through.
  const isJunction = (i: number, j: number) => {
    if (!land(i, j)) return false;
    const e = around(i, j).map(([a, b, d]) => exists(a, b, d));
    const n = e.filter(Boolean).length;
    return n >= 3 || (n === 2 && !(e[0] && e[2]) && !(e[1] && e[3]));
  };

  // A node too near the sea to be a crossroads (or too near a city's ring): the roads that come to it run on, straight
  // ahead, until they reach the coast road or the ring. Now and then none lies ahead. Then the road ends at the node if
  // another comes there too, and bends round toward the coast if none does.
  /** The roads that come to node (i, j), as edges. */
  const arms = (i: number, j: number) => around(i, j).filter(([a, b, d]) => exists(a, b, d));
  /** Edge (a, b, dir)'s way straight on from its sea-side node (i, j) to the coast, or null if there is none ahead. */
  function straight(i: number, j: number, [a, b, dir]: number[]): Point[] | null {
    const [[px, pz], [x, z], [qx, qz]] = [nodeAt(i - 1 + dir, j - dir), nodeAt(i, j), nodeAt(i + 1 - dir, j + dir)];
    const l = Math.hypot(qx - px, qz - pz);
    const [tx, tz] = [(qx - px) / l, (qz - pz) / l];
    const step = a === i && b === j ? -MS : MS;
    const out: Point[] = [];
    for (let k = 1; k <= RUN; k++) {
      out.push([x + tx * step * k, z + tz * step * k, tx, tz]);
      if (continent(out[k - 1][0], out[k - 1][1]) < coast) return out;
    }
    return null;
  }
  /** The points of edge (i, j, dir) beyond its sea-side node, from there to the coast; none if it ends at the node. */
  function onward(i: number, j: number, dir: number): Point[] {
    const la = land(i, j);
    const [a, b] = la ? [i + 1 - dir, j + dir] : [i, j];
    const ahead = straight(a, b, [i, j, dir]);
    if (ahead) return ahead;
    if (arms(a, b).length > 1) return [];
    const [p, q] = [nodeAt(a - 1 + dir, b - dir), nodeAt(a + 1 - dir, b + dir)];
    const sign = la ? 1 : -1;
    let [x, z] = nodeAt(a, b);
    let yaw = Math.atan2((q[1] - p[1]) * sign, (q[0] - p[0]) * sign);
    const out: Point[] = [];
    for (let k = 1; k <= RUN; k++) {
      const down = Math.atan2(continent(x, z - 4) - continent(x, z + 4), continent(x - 4, z) - continent(x + 4, z)) - yaw;
      yaw += Math.max(-BEND, Math.min(BEND, Math.atan2(Math.sin(down), Math.cos(down))));
      x += Math.cos(yaw) * MS;
      z += Math.sin(yaw) * MS;
      out.push([x, z, Math.cos(yaw) * sign, Math.sin(yaw) * sign]);
      if (continent(x, z) < coast) return out;
    }
    return [];
  }

  return { nodeAt, land, highway, exists, isJunction, around, arms, straight, onward };
}
