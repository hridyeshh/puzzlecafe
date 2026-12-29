// The GPS: the way by road from one place to another, as the inland grid's nodes to pass in turn (A* over the grid the
// roads are built on: nodes.ts). The coast road and a city's streets are not in that graph, so the route starts at the
// node nearest the car and ends at the one nearest the destination; autodrive and the arrow head for each in turn, and
// last for the destination itself. Pure.
import { COAST_C, type Fields } from './fields.ts';
import { type Link, roundIsle } from './isles.ts';
import { GRID } from './nodes.ts';
import type { Road } from './roads.ts';
import type { Site } from './tracks.ts';
import type { World } from './world.ts';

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

/** The grid's road that (x, z) is on: its points from node to node, and which of them it is at. Null on the coast road and in a city. */
function roadAt(world: World, x: number, z: number): { points: [number, number][]; at: number } | null {
  const { nodeAt } = world.fields.nodes;
  const [ci, cj] = [Math.floor(x / GRID), Math.floor(z / GRID)];
  let best: { points: [number, number][]; at: number } | null = null;
  let bestD = 25;
  for (let i = ci - 2; i <= ci + 2; i++) {
    for (let j = cj - 2; j <= cj + 2; j++) {
      for (const [ni, nj] of [[i + 1, j], [i, j + 1]]) {
        const points = world.roadBetween(...nodeAt(i, j), ...nodeAt(ni, nj));
        points.forEach(([px, pz], at) => {
          const d = Math.hypot(px - x, pz - z);
          if (d < bestD) [bestD, best] = [d, { points, at }];
        });
      }
    }
  }
  return best;
}

type Path = [number, number][];
const far = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The coast road's traces `coast` cut where the other roads, `rest`, end on it, so that they meet there. */
function cut(coast: Path[], rest: Path[]): Path[] {
  const ends = rest.flatMap((r) => [r[0], r[r.length - 1]]);
  return coast.flatMap((r) => {
    const out: Path[] = [[r[0]]];
    for (let k = 0; k + 1 < r.length; k++) {
      const [a, b] = [r[k], r[k + 1]];
      const l = far(a, b) || 1;
      const on = ends
        .map((e) => ({ e, t: ((e[0] - a[0]) * (b[0] - a[0]) + (e[1] - a[1]) * (b[1] - a[1])) / l }))
        .filter(({ e, t }) => t >= 0 && t < l && far(e, [a[0] + ((b[0] - a[0]) * t) / l, a[1] + ((b[1] - a[1]) * t) / l]) < 5)
        .sort((p, q) => p.t - q.t);
      for (const { e } of on) {
        out[out.length - 1].push(e);
        out.push([e]);
      }
      out[out.length - 1].push(b);
    }
    return out.filter((q) => q.length > 1);
  });
}

/**
 * The way to (x1, z1) inside `site` (a track, the airport; or just a place on the coast road), whose roads are not on the grid: by the site's own roads and
 * the country's round it, back from the destination to the car if it is among them, or to the grid node that is best on
 * the way, and by the grid from the car to that. Null if none leads there.
 */
function into(world: World, site: Pick<Site, 'x' | 'z' | 'ring'>, x0: number, z0: number, x1: number, z1: number): [number, number][] | null {
  const { nodeAt, land } = world.fields.nodes;
  const reach = site.ring + 2 * GRID;
  const all = world.mapData(site.x - reach, site.z - reach, site.x + reach, site.z + reach, 32).roads.filter((r) => !r.loop);
  const points = (r: Road): Path => r.x.map((x, k) => [x, r.z[k]]);
  const rest = all.filter((r) => !r.coast).map(points);
  const roads = [...rest, ...cut(all.filter((r) => r.coast).map(points), rest)];
  const lengths = roads.map((r) => r.reduce((m, p, k) => (k ? m + far(p, r[k - 1]) : 0), 0));
  /** The road point nearest (x, z). */
  const nearest = (x: number, z: number) => {
    let [best, road, at] = [Infinity, 0, 0];
    roads.forEach((r, i) => r.forEach((p, k) => {
      const d = far(p, [x, z]);
      if (d < best) [best, road, at] = [d, i, k];
    }));
    return { d: best, road, at };
  };
  // Where the roads' ends meet, and from each the way on to the destination: found nearest first.
  const ends: { p: [number, number]; m: number; on: [number, number][] | null; done: boolean }[] = [];
  const endAt = (p: [number, number]) => ends.find((e) => far(e.p, p) < 2.5) ?? (ends.push({ p, m: Infinity, on: null, done: false }), ends[ends.length - 1]);
  const joined = roads.map((r) => [endAt(r[0]), endAt(r[r.length - 1])]);
  const goal = nearest(x1, z1);
  const offer = (e: (typeof ends)[number], m: number, on: [number, number][]) => {
    if (m < e.m) Object.assign(e, { m, on });
  };
  const r = roads[goal.road];
  const part = (points: [number, number][]) => points.reduce((m, p, k) => (k ? m + far(p, points[k - 1]) : 0), 0);
  offer(joined[goal.road][0], part(r.slice(0, goal.at + 1)), [...r.slice(0, goal.at + 1), [x1, z1]]);
  offer(joined[goal.road][1], part(r.slice(goal.at)), [...r.slice(goal.at).reverse(), [x1, z1]]);
  for (;;) {
    const e = ends.reduce((a, b) => (!b.done && b.m < (a.done ? Infinity : a.m) ? b : a));
    if (e.done || !e.on) break;
    e.done = true;
    joined.forEach(([a, b], i) => {
      if (a === e) offer(b, e.m + lengths[i], [...roads[i].slice().reverse(), ...e.on!]);
      if (b === e) offer(a, e.m + lengths[i], [...roads[i], ...e.on!]);
    });
  }
  const car = nearest(x0, z0);
  if (car.d < 25) {
    if (car.road === goal.road) return [...(car.at <= goal.at ? r.slice(car.at, goal.at + 1) : r.slice(goal.at, car.at + 1).reverse()), [x1, z1]];
    const own = roads[car.road];
    const ways = [own.slice(0, car.at + 1).reverse(), own.slice(car.at)].map((out, k) => ({ out, m: part(out) + joined[car.road][k].m, on: joined[car.road][k].on }));
    const best = ways[0].m < ways[1].m ? ways[0] : ways[1];
    return best.on && [...best.out, ...best.on];
  }
  const nodes = ends.filter((e) => {
    const [i, j] = [Math.floor(e.p[0] / GRID), Math.floor(e.p[1] / GRID)];
    return e.on && land(i, j) && far(nodeAt(i, j), e.p) < 2.5;
  });
  if (!nodes.length) return null;
  const node = nodes.reduce((a, b) => (b.m + far(b.p, [x0, z0]) < a.m + far(a.p, [x0, z0]) ? b : a));
  return [...directions(world, x0, z0, node.p[0], node.p[1]), ...node.on!];
}

/** The island (x, z) is on, or on the bridge or in the tunnel to, and which of that link's points it is at. Null on the mainland and where a link leaves it. */
function offshore(world: World, x: number, z: number) {
  const { isles } = world.fields;
  const on = isles.on(x, z);
  if (on) return on.s < 30 ? null : { isle: on.isle, l: on.l, k: Math.round(on.s / on.l.s[1]) };
  const isle = isles.at(x, z, 30);
  return isle?.links.length ? { isle, l: null, k: 0 } : null;
}

/** The ways from (x, z), out at sea at `o`, to the mainland: straight back along the link it is on, or round the island and over each. */
function ashore(o: NonNullable<ReturnType<typeof offshore>>, x: number, z: number): [number, number][][] {
  const points = (l: Link): [number, number][] => l.x.map((lx, k) => [lx, l.z[k]]);
  const out: [number, number][][] = o.l ? [points(o.l).slice(0, o.k + 1).reverse()] : [];
  const landed = o.l ? points(o.l).slice(o.k) : [];
  const [x0, z0] = landed.at(-1) ?? [x, z];
  for (const l of o.isle.links) if (l !== o.l) out.push([...landed, ...roundIsle(o.isle, x0, z0, l.x.at(-1)!, l.z.at(-1)!), ...points(l).reverse()]);
  return out;
}

/** The way from (x0, z0) to (x1, z1) when either is out on an island or its links, by the bridge or the tunnel that makes it shortest. */
function overseas(world: World, x0: number, z0: number, x1: number, z1: number): [number, number][] | null {
  const [a, b] = [offshore(world, x0, z0), offshore(world, x1, z1)];
  if (!a && !b) return null;
  if (a && b && a.isle === b.isle) {
    // Both here: along the one link, or by the ring road between them.
    const along = (l: Link): [number, number][] => l.x.map((x, k) => [x, l.z[k]]);
    if (a.l && a.l === b.l) return [...(a.k <= b.k ? along(a.l).slice(a.k, b.k + 1) : along(a.l).slice(b.k, a.k + 1).reverse()), [x1, z1]];
    const to = (o: typeof a) => (o.l ? along(o.l).slice(o.k) : []);
    const [p, q] = [to(a), to(b)];
    return [...p, ...roundIsle(a.isle, ...(p.at(-1) ?? ([x0, z0] as const)), ...(q.at(-1) ?? ([x1, z1] as const))), ...q.reverse(), [x1, z1]];
  }
  // By road all the way, whichever link that takes: a long hop (the coast road is not on the grid) counts three times.
  const cost = (p: [number, number][]) => p.reduce((m, [x, z], k) => {
    const d = k ? Math.hypot(x - p[k - 1][0], z - p[k - 1][1]) : 0;
    return m + (d > 300 ? 3 * d : d);
  }, 0);
  let best: [number, number][] | null = null;
  for (const out of a ? ashore(a, x0, z0) : [[[x0, z0]] as [number, number][]]) {
    for (const back of b ? ashore(b, x1, z1) : [[[x1, z1]] as [number, number][]]) {
      const way = [...out, ...directions(world, ...out.at(-1)!, ...back.at(-1)!), ...back.slice().reverse(), [x1, z1] as [number, number]];
      if (!best || cost(way) < cost(best)) best = way;
    }
  }
  return best;
}

const TURN = 600; // m further it will send a car facing the other way, rather than have it turn round

/**
 * The way from (x0, z0) to (x1, z1) along the roads: from the road the car is on to the one the destination is on, as the
 * roads' own points. (With only the nodes to head for, autodrive could take the wrong way out of the last one.) `yaw`: the
 * way the car faces, if that matters. Just the destination when no road leads there.
 */
export function directions(world: World, x0: number, z0: number, x1: number, z1: number, yaw?: number): [number, number][] {
  const sea = overseas(world, x0, z0, x1, z1);
  if (sea) return sea;
  /** Is (x, z) on the coast road? */
  const coastal = (x: number, z: number) => Math.abs(world.fields.continent(x, z) - COAST_C) < 0.01;
  const site = world.fields.trackAt(x1, z1, 0) ?? (coastal(x1, z1) ? { x: x1, z: z1, ring: 0 } : null);
  const inside = site && into(world, site, x0, z0, x1, z1);
  if (inside) return inside;
  const back = coastal(x0, z0) && into(world, { x: x0, z: z0, ring: 0 }, x1, z1, x0, z0);
  if (back) return [...back.reverse(), [x1, z1]];
  const [from, to] = [roadAt(world, x0, z0), roadAt(world, x1, z1)];
  // Out by either end of the one road, in by either end of the other: the shortest of the four.
  const outs = from ? [from.points.slice(from.at), from.points.slice(0, from.at + 1).reverse()] : [null];
  const ins = to ? [to.points.slice(0, to.at + 1), to.points.slice(to.at).reverse()] : [null];
  let best: [number, number][] = [[x1, z1]];
  let bestM = Infinity;
  const offer = (path: [number, number][]) => {
    const ahead = path[Math.min(3, path.length - 1)];
    let m = yaw !== undefined && (ahead[0] - x0) * Math.sin(yaw) + (ahead[1] - z0) * Math.cos(yaw) < 0 ? TURN : 0;
    for (let k = 0; k + 1 < path.length; k++) m += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]);
    if (m < bestM) [bestM, best] = [m, path];
  };
  if (from && to && Math.hypot(from.points[0][0] - to.points[0][0], from.points[0][1] - to.points[0][1]) + Math.hypot(from.points.at(-1)![0] - to.points.at(-1)![0], from.points.at(-1)![1] - to.points.at(-1)![1]) < 1) {
    offer([...(from.at <= to.at ? from.points.slice(from.at, to.at + 1) : from.points.slice(to.at, from.at + 1).reverse()), [x1, z1]]); // on the same road
  }
  for (const out of outs) {
    for (const last of ins) {
      const [a, b] = [out?.at(-1) ?? [x0, z0], last?.[0] ?? [x1, z1]];
      let nodes = route(world.fields, ...(a as [number, number]), ...(b as [number, number]));
      if (nodes.length === 1 && Math.hypot(a[0] - b[0], a[1] - b[1]) > 1) continue; // no way through
      if (!out) nodes = progress(nodes, x0, z0).path;
      const between = nodes.flatMap((p, k) => (k > 0 ? [...world.roadBetween(...nodes[k - 1], ...p), p] : [p]));
      offer([...(out ?? []), ...between, ...(last ?? []), [x1, z1]]);
    }
  }
  return best;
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
