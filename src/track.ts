// A race track's trackside, made when the car comes near it (PLAN 6.5): red-and-white kerbs on the corners, gravel
// run-off on their outsides, steel barriers and tyre walls with colliders, the start/finish gantry, the start line and
// grid boxes, grandstands, the pit building, sponsor boards with the brands' posters, floodlights that glow at night, and
// a paperboxd café and bookstore in the paddock. All in the track's own frame, merged per material (props.ts' kit), so
// a track is a few dozen draws; it follows the floating origin.
import * as THREE from 'three/webgpu';
import { abs, color, fract, mix, step, texture, uv, vec2 } from 'three/tsl';
import { BRANDS } from './brands.ts';
import { night } from './daylight.ts';
import { RAPIER, addFixed, addWalls } from './physics.ts';
import { type Prop, canvasTexture, kit, makeProp, posterMaterial } from './props.ts';
import { TRACK_HALF } from './world/roads.ts';
import { type Track, accessLane, circuit, indexAt, kerbs, layoutOf, paddock } from './world/tracks.ts';

const KERB = 1.2; // m wide, just outside the asphalt
const GRAVEL = 8; // m of gravel past the kerb on a corner's outside
const STEEL = 12; // m from the centreline to the barriers along the straights
const TYRES = 20; // m from the centreline to the tyre walls on corners' outsides

const std = (hex: number, roughness = 0.8, metalness = 0) => new THREE.MeshStandardNodeMaterial({ color: hex, roughness, metalness });

export function createTrackView(physics: RAPIER.World, t: Track, origin: { x: number; z: number }) {
  const group = new THREE.Group();
  const body = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(t.x - origin.x, 0, t.z - origin.z));
  const placed = { x: origin.x, z: origin.z };
  const solid = (hx: number, hy: number, hz: number, x: number, y: number, z: number, yaw: number) =>
    addFixed(physics, RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }), body);

  // Materials of its own (the paddock's café and the boards bring theirs from props.ts).
  const kerb = std(0xffffff, 0.7);
  kerb.colorNode = mix(color(0xd62828), color(0xf2f2ee), step(0.5, fract(uv().x)));
  const flat = <M extends THREE.Material>(m: M, offset: number): M => Object.assign(m, { polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset });
  flat(kerb, -3);
  const gravel = flat(std(0xb59c74, 1), -2);
  const paint = flat(std(0xf2f2ee, 0.8), -4);
  const chequer = flat(std(0xffffff, 0.8), -4);
  const cells = uv().mul(vec2(28, 2));
  chequer.colorNode = mix(color(0x111111), color(0xf2f2ee), abs(step(0.5, fract(cells.x)).sub(step(0.5, fract(cells.y)))));
  const steel = std(0xa9afb5, 0.45, 0.45);
  const tyres = std(0x1d1e20, 0.95);
  const concrete = std(0x9a958d, 0.95);
  const seats = std(0x2e4a7a, 0.7);
  const roof = std(0xe8e8e4, 0.5, 0.3);
  const plaster = std(0xeeeeea, 0.9);
  const glass = std(0x1b2430, 0.2, 0.3);
  glass.emissiveNode = color(0xffe2b0).mul(night.mul(0.9));
  const head = std(0x333333, 0.5);
  head.emissiveNode = color(0xfff6e0).mul(night.mul(6).add(0.05));
  const bannerMap = canvasTexture(1024, 128, (g) => {
    for (let x = 0; x < 1024; x += 32) {
      for (let y = 0; y < 128; y += 32) {
        g.fillStyle = ((x + y) / 32) % 2 ? '#111111' : '#f2f2ee';
        g.fillRect(x, y, 32, 32);
      }
    }
    g.fillStyle = '#d62828';
    g.fillRect(224, 16, 576, 96);
    g.fillStyle = '#ffffff';
    g.font = '700 60px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t.name.toUpperCase(), 512, 66);
  });
  const banner = std(0xffffff, 0.6);
  banner.colorNode = texture(bannerMap);
  banner.emissiveNode = texture(bannerMap).mul(night.mul(0.7));
  const doorsMap = canvasTexture(2048, 144, (g) => {
    g.fillStyle = '#1c1f26';
    g.fillRect(0, 0, 2048, 144);
    for (let d = 0; d < 8; d++) {
      const x = 24 + d * 252;
      g.fillStyle = '#c9ccd1';
      g.fillRect(x, 30, 224, 114);
      g.fillStyle = '#9da1a8';
      for (let y = 36; y < 144; y += 10) g.fillRect(x, y, 224, 3);
      g.fillStyle = '#d62828';
      g.fillRect(x, 0, 224, 24);
      g.fillStyle = '#ffffff';
      g.font = '700 20px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(`PIT ${d + 1}`, x + 112, 13);
    }
  });
  const doors = std(0xffffff, 0.8);
  doors.colorNode = texture(doorsMap);
  doors.emissiveNode = texture(doorsMap).mul(night.mul(0.5));
  const own = [kerb, gravel, paint, chequer, steel, tyres, concrete, seats, roof, plaster, glass, head, banner, doors];

  // The circuit in the track's frame: points, tangents, and points off to its right (d > 0) or left (d < 0).
  const c = circuit(t);
  const n = c.x.length;
  const at = (k: number) => ((k % n) + n) % n;
  const px = (k: number) => c.x[at(k)] - t.x;
  const pz = (k: number) => c.z[at(k)] - t.z;
  const tangent = (k: number): [number, number] => {
    const [dx, dz] = [px(k + 1) - px(k - 1), pz(k + 1) - pz(k - 1)];
    const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  };
  const yawAt = (k: number) => Math.atan2(...tangent(k));
  /** The point `along` m ahead of point k and `d` m to its right (right of (tx, tz) is (-tz, tx)). */
  const off = (k: number, d: number, along = 0): [number, number] => {
    const [tx, tz] = tangent(k);
    return [px(k) + tx * along - tz * d, pz(k) + tz * along + tx * d];
  };
  /** Which side of point k faces away from the track's middle: 1 its right, -1 its left. */
  const outward = (k: number) => (-tangent(k)[1] * px(k) + tangent(k)[0] * pz(k) > 0 ? 1 : -1);
  const spacing = c.length / n; // m between circuit points
  const y0 = t.level;
  const k0 = kit();

  /** A flat strip along the circuit from point `from` to `to` (wrapping), between offsets d0 and d1, at height y. */
  function strip(material: THREE.Material, from: number, to: number, d0: number, d1: number, y: number, uLength = 1) {
    const count = at(to - from);
    const pos: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    let u = 0;
    for (let i = 0; i <= count; i++) {
      const k = from + i;
      if (i > 0) u += Math.hypot(px(k) - px(k - 1), pz(k) - pz(k - 1));
      pos.push(...[off(k, d0), off(k, d1)].flatMap(([x, z]) => [x, y, z]));
      uvs.push(u / uLength, 0, u / uLength, 1);
      if (i > 0) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    if (g.getAttribute('normal').getY(0) < 0) {
      for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
      g.setIndex(index);
      g.computeVertexNormals();
    }
    k0.add(material, g, 0, 0, 0);
  }
  const walls: Record<number, number[]> = {}; // pieces for their colliders, by how wide they are
  /** A box `w` wide, `h` tall, between two points on the ground, with a collider. */
  function wall(material: THREE.Material, a: [number, number], b: [number, number], w: number, h: number) {
    const [mx, mz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.01) return;
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    k0.add(material, new THREE.BoxGeometry(w, h, l + 0.05), mx, y0 + h / 2, mz, yaw);
    (walls[w] ??= []).push(mx, y0 + h / 2, mz, yaw, l / 2, h / 2, 0);
  }
  /** A prop from props.ts baked into the track's meshes at (x, z), its front (+z) turned by `yaw`, with its colliders. */
  function bake(prop: Prop, x: number, z: number, yaw: number) {
    prop.object.position.set(x, y0, z);
    prop.object.rotation.y = yaw;
    prop.object.updateMatrixWorld(true);
    prop.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      k0.add(m.material, m.geometry.clone().applyMatrix4(m.matrixWorld), 0, 0, 0);
    });
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    for (const b of prop.boxes) solid(b.hx, b.hy, b.hz, x + b.x * cos + b.z * sin, y0 + b.y, z - b.x * sin + b.z * cos, yaw);
  }

  // Kerbs both sides of every corner; gravel on its outside.
  const corners = kerbs(c);
  const outside = new Int8Array(n); // the outside of the corner a point is in (0 on the straights)
  for (const r of corners) {
    for (let i = 0; i <= at(r.to - r.from); i++) outside[at(r.from + i)] = r.side;
    for (const s of [1, -1]) strip(kerb, r.from, r.to, s * (TRACK_HALF - 0.1), s * (TRACK_HALF + KERB), y0 + 0.1, 2);
    strip(gravel, r.from - 2, r.to + 2, r.side * (TRACK_HALF + KERB), r.side * (TRACK_HALF + KERB + GRAVEL), y0 + 0.04);
  }

  // The pits: the access lane meets the circuit at the pit point, from outside; the pit building stands before it.
  const l = layoutOf(t);
  const pit = indexAt(t, c, l.pit);
  const sOut = outward(pit);
  const lane = accessLane(t).map(([x, z]): [number, number] => [x - t.x, z - t.z]); // as roads.ts lays it
  const fromLane = (x: number, z: number) => {
    const [[ax, az], [bx, bz]] = lane;
    const [dx, dz] = [bx - ax, bz - az];
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(ax + dx * u - x, az + dz * u - z);
  };

  // Barriers: steel along the straights and the insides of corners, tyre walls round their outsides; open for the lane.
  const reach = (k: number, s: number) => (outside[at(k)] === s ? TYRES : STEEL);
  for (let k = 0; k < n; k++) {
    for (const s of [1, -1]) {
      const [a, b] = [off(k, s * reach(k, s)), off(k + 1, s * reach(k + 1, s))];
      if (fromLane((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) < 10) continue;
      if (outside[at(k)] === s || outside[at(k + 1)] === s) wall(tyres, a, b, 1.2, 1);
      else wall(steel, a, b, 0.3, 0.9);
    }
  }
  for (const [w, pieces] of Object.entries(walls)) addWalls(physics, pieces, body, Number(w) / 2);

  // The start/finish: a chequered line, a gantry over it, and grid boxes on the straight before it.
  {
    const yaw = yawAt(0);
    k0.add(chequer, new THREE.PlaneGeometry(2 * TRACK_HALF, 1).rotateX(-Math.PI / 2), px(0), y0 + 0.09, pz(0), yaw);
    for (const s of [1, -1]) {
      const [x, z] = off(0, s * (TRACK_HALF + 1.6));
      k0.add(steel, new THREE.BoxGeometry(0.5, 7, 0.5), x, y0 + 3.5, z, yaw);
      solid(0.25, 3.5, 0.25, x, y0 + 3.5, z, yaw);
    }
    const span = 2 * (TRACK_HALF + 1.6) + 0.5;
    k0.add(steel, new THREE.BoxGeometry(span, 1.8, 0.3), px(0), y0 + 6.3, pz(0), yaw);
    const [tx, tz] = tangent(0);
    for (const s of [1, -1]) k0.add(banner, new THREE.PlaneGeometry(span - 0.6, 1.6).rotateY(s > 0 ? 0 : Math.PI), px(0) + tx * s * 0.16, y0 + 6.3, pz(0) + tz * s * 0.16, yaw);
    for (let g = 0; g < 14; g++) {
      const back = 20 + 7 * Math.floor(g / 2) + (g % 2) * 3.5;
      const k = -Math.round(back / spacing);
      const [x, z] = off(k, g % 2 ? -3.5 : 3.5);
      const yawK = yawAt(k);
      const lines = [new THREE.BoxGeometry(2.6, 0.02, 0.15), new THREE.BoxGeometry(0.15, 0.02, 3).translate(1.25, 0, -1.5), new THREE.BoxGeometry(0.15, 0.02, 3).translate(-1.25, 0, -1.5)];
      for (const geometry of lines) k0.add(paint, geometry, x, y0 + 0.085, z, yawK);
    }
  }

  // Grandstands on the main straight, across the track from the pits.
  const keep: [number, number, number][] = []; // places floodlights keep clear of: x, z, radius
  for (const f of l.stands) {
    const k = indexAt(t, c, f);
    const s = -outward(k);
    const yaw = yawAt(k);
    for (let i = 0; i < 6; i++) {
      const h = 0.7 * (i + 1);
      const [x, z] = off(k, s * (17 + 2.4 * i + 1.2));
      k0.add(concrete, new THREE.BoxGeometry(2.4, h, 60), x, y0 + h / 2, z, yaw);
      k0.add(seats, new THREE.BoxGeometry(1.6, 0.35, 59), x, y0 + h + 0.17, z, yaw);
    }
    const [bx, bz] = off(k, s * (17 + 14.6));
    k0.add(concrete, new THREE.BoxGeometry(0.4, 9, 60), bx, y0 + 4.5, bz, yaw);
    for (const along of [-28, -9.5, 9.5, 28]) {
      const [cx, cz] = off(k, s * (17 + 14.4), along);
      k0.add(steel, new THREE.BoxGeometry(0.35, 9.5, 0.35), cx, y0 + 4.75, cz, yaw);
    }
    const [rx, rz] = off(k, s * (17 + 7));
    k0.add(roof, new THREE.BoxGeometry(17, 0.3, 62), rx, y0 + 9.6, rz, yaw);
    const [mx, mz] = off(k, s * (17 + 7.4));
    solid(7.6, 4.8, 30, mx, y0 + 4.8, mz, yaw);
    keep.push([mx, mz, 50]);
  }

  // The pit building, its garage doors to the track, ending well before the lane.
  {
    const k = pit - Math.round(72 / spacing);
    const yaw = yawAt(k);
    const [x, z] = off(k, sOut * 30);
    k0.add(plaster, new THREE.BoxGeometry(12, 7, 64), x, y0 + 3.5, z, yaw);
    k0.add(glass, new THREE.BoxGeometry(12.2, 1.4, 64.2), x, y0 + 5.6, z, yaw);
    k0.add(roof, new THREE.BoxGeometry(13, 0.3, 66), x, y0 + 7.15, z, yaw);
    const [fx, fz] = off(k, sOut * 23.95);
    k0.add(doors, new THREE.PlaneGeometry(64, 4.5).rotateY((sOut * Math.PI) / 2), fx, y0 + 2.25, fz, yaw);
    solid(6, 3.5, 32, x, y0 + 3.5, z, yaw);
    keep.push([x, z, 50]);
  }

  // The paddock: a paperboxd café and a bookstore either side of the lane, their fronts to it, met on the way in.
  for (const p of paddock(t)) {
    const [x, z] = [p.x - t.x, p.z - t.z];
    bake(makeProp({ kind: p.kind, x: 0, z: 0, h: 0, yaw: 0, pad: 0, pick: 0, variant: t.id }), x, z, p.yaw);
    keep.push([x, z, 30]);
  }

  // Sponsor boards outside the barriers, each brand in turn.
  l.boards.forEach((f, i) => {
    const k = indexAt(t, c, f);
    const s = outside[k] || outward(k);
    const d = s * ((outside[k] ? TYRES : STEEL) + 3);
    const [x, z] = off(k, d);
    if (fromLane(x, z) < 15) return;
    const board = makeProp({ kind: 'hoarding', x, z, h: y0, yaw: 0, pad: 0, pick: 16 });
    const brand = BRANDS[i % BRANDS.length];
    (board.object.getObjectByName('poster') as THREE.Mesh).material = posterMaterial(brand.posters[Math.floor(i / BRANDS.length) % brand.posters.length]);
    const [tx, tz] = tangent(k);
    bake(board, x, z, Math.atan2(tz * s, -tx * s)); // facing the track
  });

  // Floodlights every ~300 m round the outside, clear of the stands, the pits and the lane; their heads glow at night.
  const every = Math.round(300 / spacing);
  for (let k = 0; k + every / 2 < n; k += every) {
    const s = outward(k);
    const [x, z] = off(k, s * ((outside[k] === s ? TYRES : STEEL) + 8));
    if (fromLane(x, z) < 20 || keep.some(([kx, kz, r]) => Math.hypot(kx - x, kz - z) < r)) continue;
    k0.add(steel, new THREE.CylinderGeometry(0.22, 0.35, 22, 8), x, y0 + 11, z);
    k0.add(head, new THREE.BoxGeometry(3.2, 1.6, 0.5), x, y0 + 22.4, z, yawAt(k) + Math.PI / 2);
    solid(0.35, 11, 0.35, x, y0 + 11, z, 0);
  }

  k0.into(group);
  group.position.set(t.x - origin.x, 0, t.z - origin.z);

  return {
    group,
    /** Follow the floating origin. */
    update() {
      group.position.set(t.x - origin.x, 0, t.z - origin.z);
      if (placed.x !== origin.x || placed.z !== origin.z) {
        [placed.x, placed.z] = [origin.x, origin.z];
        body.setTranslation({ x: group.position.x, y: 0, z: group.position.z }, false);
      }
    },
    /** Take it out of the world: its colliders, its merged geometry, and the materials that are its own. */
    dispose() {
      physics.removeRigidBody(body);
      const mine = new Set<THREE.Material>(own);
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        if (mine.has(m.material as THREE.Material)) (m.material as THREE.Material).dispose();
      });
      bannerMap.dispose();
      doorsMap.dispose();
      group.removeFromParent();
    },
  };
}
