// The GPS: the way by road from one place to another, as the inland grid's nodes to pass in turn (A* over the grid the
// roads are built on: nodes.ts). The coast road and a city's streets are not in that graph, so the route starts at the
// node nearest the car and ends at the one nearest the destination; autodrive and the arrow head for each in turn, and
// last for the destination itself. Pure.
import type { Fields } from './fields.ts';
import { GRID } from './nodes.ts';

const LIMIT = 30_000; // nodes it will look at before giving up (about 170 km square)

/** World points to pass on the way from (x0, z0) to (x1, z1), the destination last; just it when no road leads there. */
export function route(f: Fields, x0: number, z0: number, x1: number, z1: number): [number, number][] {
  const { nodeAt, land, exists } = f.nodes;
  /** The land node nearest (x, z), within two cells. */
  const nearest = (x: number, z: number): [number, number] | null => {
    const [ci, cj] = [Math.floor(x / GRID), Math.floor(z / GRID)];
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let i = ci - 2; i <= ci + 2; i++) {
      for (let j = cj - 2; j <= cj + 2; j++) {
        if (!land(i, j)) continue;
        const [nx, nz] = nodeAt(i, j);
        const d = Math.hypot(nx - x, nz - z);
        if (d < bestD) [bestD, best] = [d, [i, j]];
      }
    }
    return best;
  };
  const [a, b] = [nearest(x0, z0), nearest(x1, z1)];
  if (!a || !b) return [[x1, z1]];
  const key = (i: number, j: number) => `${i},${j}`;
  const goal = key(...b);
  const [gx, gz] = nodeAt(...b);
  const cost = new Map<string, number>([[key(...a), 0]]);
  const from = new Map<string, string>();
  // A small open list, scanned for its best: routes look at a few thousand nodes at most.
  const open = new Map<string, [number, number, number]>([[key(...a), [a[0], a[1], 0]]]);
  for (let looked = 0; open.size > 0 && looked < LIMIT; looked++) {
    let at = '';
    let low = Infinity;
    for (const [k, v] of open) if (v[2] < low) [low, at] = [v[2], k];
    const [i, j] = open.get(at)!;
    open.delete(at);
    if (at === goal) {
      const out: [number, number][] = [[x1, z1]];
      for (let k: string | undefined = at; k; k = from.get(k)) out.push(nodeAt(...(k.split(',').map(Number) as [number, number])));
      return out.reverse();
    }
    const [x, z] = nodeAt(i, j);
    // Its four edges: +x, +z, -x, -z (an edge is kept by the node on its low side).
    for (const [ni, nj, ei, ej, dir] of [[i + 1, j, i, j, 0], [i, j + 1, i, j, 1], [i - 1, j, i - 1, j, 0], [i, j - 1, i, j - 1, 1]]) {
      if (!land(ni, nj) || !exists(ei, ej, dir)) continue;
      const [nx, nz] = nodeAt(ni, nj);
      const g = cost.get(at)! + Math.hypot(nx - x, nz - z);
      const k = key(ni, nj);
      if (g >= (cost.get(k) ?? Infinity)) continue;
      cost.set(k, g);
      from.set(k, at);
      open.set(k, [ni, nj, g + Math.hypot(gx - nx, gz - nz)]);
    }
  }
  return [[x1, z1]];
}

/**
 * Following `path` from (x, z): drop the points already reached (within `reach` m, or passed: nearer the next one than
 * this one is) and return what is left of it, with its length in metres.
 */
export function progress(path: [number, number][], x: number, z: number, reach = 220): { path: [number, number][]; left: number } {
  let k = 0;
  while (k + 1 < path.length) {
    const d = Math.hypot(path[k][0] - x, path[k][1] - z);
    const between = Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]);
    if (d > reach && Math.hypot(path[k + 1][0] - x, path[k + 1][1] - z) > between) break;
    k++;
  }
  const rest = path.slice(k);
  let left = Math.hypot(rest[0][0] - x, rest[0][1] - z);
  for (let i = 0; i + 1 < rest.length; i++) left += Math.hypot(rest[i + 1][0] - rest[i][0], rest[i + 1][1] - rest[i][1]);
  return { path: rest, left };
}
