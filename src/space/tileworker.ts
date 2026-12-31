// Builds one square of a world's ground off the main thread: heights, normals and shades on a grid, with a skirt hung round
// its edge to hide the step to a coarser neighbour. globe.ts asks for them.
import type { Body } from './bodies.ts';
import { type Dem, type Ground, makeGround, newSpot, shade } from './ground.ts';

export const N = 64; // squares along a tile's side
/** A tile: its cube face, how many times that was halved, and which one it is. */
export interface Ask {
  id: number;
  face: number;
  level: number;
  i: number;
  j: number;
}
export interface Tile {
  id: number;
  centre: [number, number, number]; // m from the world's middle, in its own frame
  position: Float32Array; // m from the centre
  normal: Int8Array;
  shade: Uint8Array; // its colour over 2, and open water
  plane: Float32Array; // m across the face, less whole 512s of metres
  round: number; // m from the centre to its farthest point
  low: number; // the lowest and highest ground on it, m
  high: number;
}

export const FACES: [number, number, number][][] = [
  [[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
];
/** The unit direction at (s, t) of a face, each −1 to 1. */
export function onFace(face: number, s: number, t: number, out: number[]): number[] {
  const [a, b, c] = FACES[face];
  const [u, v] = [Math.tan((s * Math.PI) / 4), Math.tan((t * Math.PI) / 4)];
  const l = 1 / Math.sqrt(1 + u * u + v * v);
  for (let k = 0; k < 3; k++) out[k] = (c[k] + a[k] * u + b[k] * v) * l;
  return out;
}

/** How many times a face is halved, at most: its points are then about 1.3 m apart, closer on a small world. */
export const deepest = (b: Body) => Math.max(1, Math.ceil(Math.log2((b.radius * Math.PI) / 2 / N / Math.min(1.6, b.radius / 300))));

/** The corners of the triangles, the same for every tile: the grid, then the skirt. */
export function triangles(): Uint16Array {
  const out: number[] = [];
  const at = (i: number, j: number) => j * (N + 1) + i;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) out.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
  const rim = edge();
  const first = (N + 1) ** 2;
  rim.forEach((a, k) => {
    const n = (k + 1) % rim.length;
    out.push(a, first + k, rim[n], rim[n], first + k, first + n);
  });
  return new Uint16Array(out);
}
/** The grid's points round its edge, in order. */
function edge(): number[] {
  const out: number[] = [];
  const at = (i: number, j: number) => j * (N + 1) + i;
  for (let i = 0; i < N; i++) out.push(at(i, 0));
  for (let j = 0; j < N; j++) out.push(at(N, j));
  for (let i = N; i > 0; i--) out.push(at(i, N));
  for (let j = N; j > 0; j--) out.push(at(0, j));
  return out;
}

const RIM = edge();
const P = 512; // m: what the plane coordinates are taken less whole ones of (the ground textures repeat in it)
export function build(b: Body, ground: Ground, { id, face, level, i, j }: Ask): Tile {
  const R = b.radius;
  const wide = 2 / 2 ** level;
  const fine = (R * (Math.PI / 4) * wide) / N;
  const M = N + 3; // one more all round, for the normals
  const [points, spots] = [new Float64Array(M * M * 3), Array.from({ length: M * M }, newSpot)];
  const d = [0, 0, 0];
  for (let q = 0; q < M; q++) for (let p = 0; p < M; p++) {
    onFace(face, -1 + (i + (p - 1) / N) * wide, -1 + (j + (q - 1) / N) * wide, d);
    const o = q * M + p;
    const r = R + ground.at(d[0], d[1], d[2], fine, spots[o]).h;
    points.set([d[0] * r, d[1] * r, d[2] * r], o * 3);
  }
  onFace(face, -1 + (i + 0.5) * wide, -1 + (j + 0.5) * wide, d);
  const mid = R + ground.at(d[0], d[1], d[2], fine, newSpot()).h;
  const centre: [number, number, number] = [d[0] * mid, d[1] * mid, d[2] * mid];
  const count = (N + 1) ** 2 + RIM.length;
  const t: Tile = { id, centre, position: new Float32Array(count * 3), normal: new Int8Array(count * 4), shade: new Uint8Array(count * 4), plane: new Float32Array(count * 2), round: 0, low: Infinity, high: -Infinity };
  // Across the face in metres: near enough true to scale at the size of a stone, which is all it is for.
  const [across, up] = [((-1 + i * wide) * R * Math.PI) / 4, ((-1 + j * wide) * R * Math.PI) / 4];
  const [ox, oy] = [across - Math.floor(across / P) * P, up - Math.floor(up / P) * P];
  const tone: [number, number, number] = [0, 0, 0];
  for (let q = 0; q <= N; q++) for (let p = 0; p <= N; p++) {
    const [o, k] = [((q + 1) * M + p + 1) * 3, q * (N + 1) + p];
    const [x, y, z] = [points[o], points[o + 1], points[o + 2]];
    const [w, e, s, n] = [o - 3, o + 3, o - M * 3, o + M * 3];
    const [ax, ay, az] = [points[e] - points[w], points[e + 1] - points[w + 1], points[e + 2] - points[w + 2]];
    const [bx, by, bz] = [points[n] - points[s], points[n + 1] - points[s + 1], points[n + 2] - points[s + 2]];
    let [nx, ny, nz] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    const l = Math.hypot(nx, ny, nz) || 1;
    [nx, ny, nz] = [nx / l, ny / l, nz / l];
    const r = Math.hypot(x, y, z);
    const spot = spots[o / 3];
    shade(b, spot, 1 - (nx * x + ny * y + nz * z) / r, tone);
    t.position.set([x - centre[0], y - centre[1], z - centre[2]], k * 3);
    t.normal.set([nx * 127, ny * 127, nz * 127, 0], k * 4);
    t.shade.set([Math.min(255, tone[0] * 127.5), Math.min(255, tone[1] * 127.5), Math.min(255, tone[2] * 127.5), spot.sea * 255], k * 4);
    t.plane.set([ox + p * fine, oy + q * fine], k * 2);
    t.low = Math.min(t.low, r - R);
    t.high = Math.max(t.high, r - R);
    t.round = Math.max(t.round, Math.hypot(x - centre[0], y - centre[1], z - centre[2]));
  }
  // The skirt: the edge again, lower.
  const first = (N + 1) ** 2;
  const drop = 1 - Math.min(0.02, (fine * 3 + (t.high - t.low) * 0.1) / R);
  RIM.forEach((a, k) => {
    for (let c = 0; c < 3; c++) t.position[(first + k) * 3 + c] = (t.position[a * 3 + c] + centre[c]) * drop - centre[c];
    t.normal.copyWithin((first + k) * 4, a * 4, a * 4 + 4);
    t.shade.copyWithin((first + k) * 4, a * 4, a * 4 + 4);
    t.plane.copyWithin((first + k) * 2, a * 2, a * 2 + 2);
  });
  return t;
}

if (typeof self !== 'undefined' && typeof document === 'undefined') {
  let world: Body;
  let ground: Ground;
  self.onmessage = ({ data }: MessageEvent<{ world: Body; dem: Dem } | Ask>) => {
    if ('world' in data) [world, ground] = [data.world, makeGround(data.world, data.dem)];
    else {
      const t = build(world, ground, data);
      (self as unknown as Worker).postMessage(t, [t.position.buffer, t.normal.buffer, t.shade.buffer, t.plane.buffer]);
    }
  };
}
