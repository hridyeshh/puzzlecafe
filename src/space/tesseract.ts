// The shelves past the end of the fall (fourth.ts), drawn. Every book, board and speck of dust is one box that stays put, so
// a slice turned into time only draws it out along the shelf; what changes with the hour is the light, which falls through
// from behind: each shelf stands before its place's sky. All in one draw call; far shelves are flat pictures of near ones.
import * as THREE from 'three/webgpu';
import { Fn, attribute, dot, exp, float, floor, fract, mix, select, smoothstep, step, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { CELL, DAY, type Fourth, type Shelf, TALL, THICK, WIDE, luck, middle, moment, outside, placeAt } from './fourth.ts';

const [FINE, FAR] = [13.5, 54]; // m: how far off shelves have real books, and how far off there are any
const LOOKS = 4; // different fillings
const ROWS = 5;
const [CLOTH, NAMED, WOOD, SKY, CARD, BAR, DUST] = [0, 1, 2, 3, 4, 5, 6];
const CLOTHS = ['#2c4638', '#6d2a2c', '#223453', '#a87d2c', '#cbbd9f', '#1f1f22', '#9c5236', '#a87f7b', '#7f8f72', '#55616e', '#4b3a55', '#8d3b2f'];
const NAMES = { across: 4, down: 16 }; // of the page the names are written on

/** x along the shelf, y up, d out toward who looks; half sizes; how far it leans; what it is, its colour and its own number. */
type Piece = [x: number, y: number, d: number, hx: number, hy: number, hd: number, lean: number, kind: number, r: number, g: number, b: number, seed: number];

/** One filling: the frame, the sky behind, and five rows of books with the place's own by itself in the middle. */
function fill(look: number): Piece[] {
  let n = 0;
  const roll = () => luck(look * 1009 + 7, n++);
  const wood: [number, number, number] = [0.075, 0.05, 0.036];
  const list: Piece[] = [[0, 0, 0, WIDE, TALL, 0.012, 0, SKY, 0, 0, 0, luck(look, 99)]];
  for (const x of [-1, 1]) list.push([x * WIDE, 0, 0, 0.045, TALL + 0.04, THICK + 0.012, 0, WOOD, ...wood, 0]);
  const pitch = (2 * TALL) / ROWS;
  for (let r = 0; r <= ROWS; r++) list.push([0, -TALL + r * pitch, 0, WIDE, r % ROWS ? 0.022 : 0.045, THICK, 0, WOOD, ...wood, 0]);
  const c = new THREE.Color();
  for (let r = 0; r < ROWS; r++) {
    const floor = -TALL + r * pitch + 0.022;
    const own = r === (ROWS - 1) / 2;
    if (own) list.push([0, floor + 0.35, THICK * 0.52, 0.098, 0.35, THICK * 0.44, 0, NAMED, 0.16, 0.026, 0.03, 0.5]);
    for (let x = -WIDE + 0.06; x < WIDE - 0.1; ) {
      const thick = 0.05 + 0.1 * roll() ** 1.4;
      const tall = 0.46 + 0.25 * roll();
      if (x + thick > WIDE - 0.05) break;
      if (own && x + thick > -0.52 && x < 0.52) {
        x = 0.52;
        continue;
      }
      const lean = roll() < 0.07 ? (roll() - 0.3) * 0.28 : 0;
      const deep = THICK * (0.34 + 0.12 * roll());
      c.set(CLOTHS[Math.floor(roll() * CLOTHS.length)]).multiplyScalar(0.55 + 0.6 * roll());
      list.push([x + thick / 2, floor + tall / 2, THICK - deep - 0.03 * roll(), thick / 2 - 0.002, tall / 2, deep, lean, CLOTH, c.r, c.g, c.b, roll()]);
      x += thick + Math.abs(lean) * tall;
      if (roll() < 0.12) x += 0.08 + 0.34 * roll(); // where somebody has taken some out
    }
  }
  return list;
}

export function createTesseract(shelves: Shelf[]) {
  const looks = Array.from({ length: LOOKS }, (_, k) => fill(k));
  // The far ones: a picture of each filling, see-through where there is no book.
  const card = document.createElement('canvas');
  [card.width, card.height] = [LOOKS * 256, 320];
  const ink = card.getContext('2d')!;
  looks.forEach((list, k) => {
    ink.save();
    ink.translate(k * 256 + 128, 160);
    ink.scale(128 / WIDE, -160 / TALL);
    for (const [x, y, , hx, hy, , lean, kind, r, g, b] of list) {
      if (kind === SKY) continue;
      ink.fillStyle = new THREE.Color(r, g, b).getStyle();
      ink.beginPath();
      ink.moveTo(x - hx, y - hy);
      ink.lineTo(x + hx, y - hy);
      ink.lineTo(x + hx + lean * hy * 2, y + hy);
      ink.lineTo(x - hx + lean * hy * 2, y + hy);
      ink.fill();
    }
    ink.restore();
  });
  const cards = new THREE.CanvasTexture(card);
  cards.colorSpace = THREE.SRGBColorSpace;
  cards.anisotropy = 8;
  // The names, as they go down a spine.
  const page = document.createElement('canvas');
  [page.width, page.height] = [NAMES.across * 512, NAMES.down * 128];
  const pen = page.getContext('2d')!;
  Object.assign(pen, { fillStyle: '#fff', textAlign: 'center', textBaseline: 'middle' });
  shelves.slice(0, NAMES.across * NAMES.down).forEach(({ name }, k) => {
    let size = 84;
    do pen.font = `600 ${size}px ui-serif, Georgia, serif`;
    while (pen.measureText(name).width > 488 && (size -= 4) > 24);
    pen.fillText(name, ((k % NAMES.across) + 0.5) * 512, (Math.floor(k / NAMES.across) + 0.52) * 128);
  });
  const names = new THREE.CanvasTexture(page);
  names.anisotropy = 8;

  // The light of every hour (across) of the year (up), worked out once.
  // And, for hours that go by too fast to see, the mean of the day and of the year: nothing here may flicker.
  const [HOURS, DAYS] = [192, 32];
  const whole: number[][] = [];
  const skies = (['above', 'edge', 'land'] as const).map((which) => {
    const px = new Uint16Array(DAYS * 4);
    const year = [0, 0, 0, 0];
    const page = new Uint16Array(HOURS * DAYS * 4);
    for (let y = 0; y < DAYS; y++) {
      const day = [0, 0, 0, 0];
      for (let x = 0; x < HOURS; x++) {
        const o = outside(((x + 0.5) / HOURS) * 24, (y + 0.5) / DAYS);
        const v = [...o[which], o.high];
        page.set(v.map((c) => THREE.DataUtils.toHalfFloat(c)), (y * HOURS + x) * 4);
        v.forEach((c, k) => (day[k] += c / HOURS));
      }
      px.set(day.map((c) => THREE.DataUtils.toHalfFloat(c)), y * 4);
      day.forEach((c, k) => (year[k] += c / DAYS));
    }
    whole.push(year);
    const [t, mean] = [[page, HOURS] as const, [px, 1] as const].map(([data, across]) => {
      const t = new THREE.DataTexture(data, across, DAYS, THREE.RGBAFormat, THREE.HalfFloatType);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.needsUpdate = true;
      return t;
    });
    return { t, mean };
  });

  const U = {
    eye: uniform(new THREE.Vector3()), // from the middle of its cell
    turned: uniform(new THREE.Vector3(1, 1, 1)), // how far things are drawn out, each way
    time: uniform(new THREE.Vector3()), // hours for a metre of the picture, each way
    now: uniform(new THREE.Vector2()), // the hour (of a day) and time of year on from when each place was found
    pick: uniform(new THREE.Vector4()), // the middle of the shelf faced, and whether there is one
    out: uniform(new THREE.Vector3()), // which way its book goes
    push: uniform(0),
    blur: uniform(new THREE.Vector2()), // 0–1: how far the light of an hour has run into the day's, and the day's into the year's
  };

  // ---------- the boxes

  const box = new THREE.BoxGeometry(1, 1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(box.index);
  for (const k of ['position', 'normal']) g.setAttribute(k, box.getAttribute(k));
  const MOST = 26_000;
  const parts = ['spot', 'wide', 'cloth', 'when'].map((name) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
    a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, a);
    return a;
  });
  const [spots, halves, cloths, whens] = parts.map((a) => a.array as Float32Array);
  let n = 0;
  const put = (at: number[], kind: number, half: number[], lean: number, cloth: number[], when: number[]) => {
    if (n >= MOST) return;
    const o = n++ * 4;
    spots.set([at[0], at[1], at[2], kind], o);
    halves.set([half[0], half[1], half[2], lean], o);
    cloths.set(cloth, o);
    whens.set(when, o);
  };
  const starts = shelves.map((s) => moment(s, 0));
  const cell = [NaN, NaN, NaN];
  /** All there is about the cell the eye is in, seen from its side. */
  function lay() {
    n = 0;
    const reach = Math.ceil(FAR / CELL);
    const [ci, cj, ck] = cell;
    for (let i = -reach; i <= reach; i++)
      for (let k = -reach; k <= reach; k++) {
        // The bars along the corners of the cells, each all the way across.
        if (Math.hypot(i + 0.5, k + 0.5) * CELL < FAR) {
          const [a, b] = [(i + 0.5) * CELL, (k + 0.5) * CELL];
          const tone = [0.16, 0.13, 0.1, luck(ci + i, ck + k)];
          put([a, 0, b], BAR, [0.022, FAR, 0.022], 0, tone, [0, 0, 0, 1]);
          put([0, a, b], BAR, [FAR, 0.022, 0.022], 0, tone, [0, 0, 0, 1]);
          put([a, b, 0], BAR, [0.022, 0.022, FAR], 0, tone, [0, 0, 0, 1]);
        }
        for (let j = -reach; j <= reach; j++)
          for (const face of [0, 1] as const) {
            const at = middle({ i, j, k, face });
            const far = Math.hypot(...at);
            if (far > FAR) continue;
            const wall = { i: i + ci, j: j + cj, k: k + ck, face };
            const p = placeAt(wall, shelves.length);
            const look = Math.floor(luck(wall.i * 3 + face, wall.j, wall.k) * LOOKS);
            const front = Math.sign(-at[face ? 0 : 2]);
            const when = [starts[p].hour, starts[p].year, p, front * (face + 1)];
            if (far > FINE) {
              put(at, CARD, face ? [THICK * 0.6, TALL, WIDE] : [WIDE, TALL, THICK * 0.6], 0, [0, 0, 0, look], when);
              continue;
            }
            for (const [x, y, d, hx, hy, hd, lean, kind, r, gr, b, seed] of looks[look]) {
              // The same from both sides, as from the front.
              const side = face ? -front * x : front * x;
              put(face ? [at[0] + d * front, at[1] + y, at[2] + side] : [at[0] + side, at[1] + y, at[2] + d * front], kind, face ? [hd, hy, hx] : [hx, hy, hd], face ? -front * lean : front * lean, [r, gr, b, seed], when);
            }
          }
      }
    for (let k = 0; k < 900; k++) {
      const at = [0, 1, 2].map((a) => (luck(k, a, 5) - 0.5) * CELL * 3);
      const s = 0.003 + 0.004 * luck(k, 4);
      put(at, DUST, [s, s, s], 0, [0.8, 0.75, 0.66, luck(k, 3)], [luck(k, 6) * 24, 0.4, 0, 1]);
    }
    g.instanceCount = n;
    for (const a of parts) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * 4);
      a.needsUpdate = true;
    }
  }

  // ---------- how they look

  const [spot, wide, cloth, when] = ['spot', 'wide', 'cloth', 'when'].map((k) => attribute(k, 'vec4') as unknown as THREE.Node<'vec4'>);
  const corner = attribute('position', 'vec3') as unknown as THREE.Node<'vec3'>;
  const normal = attribute('normal', 'vec3') as unknown as THREE.Node<'vec3'>;
  const is = (kind: number) => step(spot.w.sub(kind).abs(), 0.5);
  const crossX = step(when.w.abs(), 1.5); // 1: the shelf runs along x
  const picked = is(NAMED).mul(U.pick.w).mul(step(spot.xyz.sub(U.pick.xyz).length(), 0.7));
  const place = Fn(() => {
    const own = corner.mul(wide.xyz).mul(2).toVar();
    const lean = corner.y.add(0.5).mul(wide.y).mul(2).mul(wide.w);
    own.x.addAssign(lean.mul(crossX));
    own.z.addAssign(lean.mul(crossX.oneMinus()));
    // The book that is pushed: out at the back, over and down.
    const gone = U.push.mul(picked).toVar();
    const tip = gone.mul(gone).mul(4.5).toVar();
    const deep = dot(own, U.out).toVar();
    const high = own.y.toVar();
    own.addAssign(U.out.mul(deep.mul(tip.cos()).add(high.mul(tip.sin())).sub(deep)));
    own.y.assign(high.mul(tip.cos()).sub(deep.mul(tip.sin())));
    const p = own.add(spot.xyz).sub(U.eye).add(U.out.mul(gone.mul(3.4))).toVar();
    p.y.subAssign(smoothstep(0.1, 1, gone).pow(2).mul(5));
    // The sky is a picture on the back of the shelf: what is past it is drawn just before it, as small as it looks out there.
    const wall = dot(U.pick.xyz.sub(U.eye), U.out).sub(0.03);
    p.mulAssign(mix(float(1), wall.div(dot(p, U.out).max(0.01)).min(1), step(0.001, gone)));
    return p.mul(U.turned);
  })();
  const seen = varying(place as unknown as THREE.Node<'vec3'>, 'vSeen') as unknown as THREE.Node<'vec3'>;
  const q = varying(corner, 'vCorner') as unknown as THREE.Node<'vec3'>;

  const m = new THREE.NodeMaterial();
  m.fog = false;
  m.positionNode = place;
  m.fragmentNode = Fn(() => {
    const d = seen.length().toVar();
    const front = when.w.sign().toVar();
    // Along the shelf (to the right of who looks), and out from it: −0.5 to 0.5.
    const [h, out] = [mix(q.z.negate(), q.x, crossX).mul(front).toVar(), mix(q.x, q.z, crossX).mul(front).toVar()];
    const facing = mix(normal.x, normal.z, crossX).mul(front).greaterThan(0.5).toVar();
    // What time it is just there, and the light of that hour.
    const time = dot(seen, U.time).toVar();
    const hour = vec2(when.x.add(U.now.x).add(time).div(DAY), when.y.add(U.now.y).add(time.div(8766))).toVar();
    const [above, edge, land] = skies.map(({ t, mean }, k) => mix(mix(texture(t, hour).level(float(0)), texture(mean, hour).level(float(0)), U.blur.x), vec4(whole[k][0], whole[k][1], whole[k][2], whole[k][3]), U.blur.y).toVar());
    const glow = edge.rgb.mul(0.6).add(above.rgb.mul(0.4)).toVar();
    const dim = glow.mul(0.1).add(vec3(0.03, 0.026, 0.023)).toVar(); // the other shelves' light on this one

    /** The place's own sky, over its own hills: `x`, `y` in metres from the middle. */
    const outdoors = Fn(([x, y, seed]: [THREE.Node<'float'>, THREE.Node<'float'>, THREE.Node<'float'>]) => {
      const hill = x.mul(1.3).add(seed.mul(40)).sin().mul(0.13).add(x.mul(3.7).add(seed.mul(17)).sin().mul(0.05)).sub(0.12).toVar();
      const sky = mix(edge.rgb, above.rgb, smoothstep(0, 1.5, y.sub(hill))).toVar();
      const sun = vec2(x, y.sub(above.a.mul(1.75)).add(0.12)).length().toVar();
      sky.addAssign(edge.rgb.mul(exp(sun.mul(-3.2)).mul(1.1).add(smoothstep(0.17, 0.15, sun).mul(5))).mul(smoothstep(-0.2, 0, above.a)));
      const grid = vec2(x, y).mul(11).toVar();
      const luck = fract(dot(floor(grid), vec2(127.1, 311.7)).sin().mul(43758.5453)).toVar();
      sky.addAssign(smoothstep(0.12, 0.02, fract(grid).sub(0.5).length()).mul(step(0.86, luck)).mul(smoothstep(-0.1, -0.35, above.a)).mul(0.7));
      return mix(land.rgb.mul(smoothstep(-1.4, 0, y.sub(hill)).mul(0.7).add(0.3)), sky, smoothstep(-0.006, 0.006, y.sub(hill))).mul(1.75);
    });
    const kind = spot.w.toVar();
    const flat = vec2(h.mul(2 * WIDE), q.y.mul(2 * TALL)).toVar();
    const behind = out.negate().add(0.5).pow(1.7).toVar(); // how near the light: 1 at the back
    const isKind = (k: number) => kind.sub(k).abs().lessThan(0.5);
    const round = h.mul(2).abs().pow(3).mul(0.62).oneMinus().toVar();
    // Cloth: the back of a book, dim; its sides catch what comes through.
    const rule = (at: number) => smoothstep(0.0075, 0.003, q.y.abs().sub(at).abs().mul(wide.y).mul(2));
    const lines = rule(0.4).add(rule(0.43)).add(rule(0.28).mul(step(0.5, cloth.a))).mul(step(0.3, fract(cloth.a.mul(7)))).min(1);
    const gilt = vec3(1, 0.74, 0.36);
    const spine = mix(cloth.rgb.mul(round), gilt.mul(0.5), lines.mul(0.75)).mul(dim.mul(2.1));
    const sides = cloth.rgb.mul(0.5).add(0.16).mul(glow).mul(behind).mul(1.5).toVar();
    // The place's own: its name down the back, in gold.
    const row = floor(when.z.div(NAMES.across).add(0.001)).toVar();
    const column = when.z.sub(row.mul(NAMES.across));
    const [u, v] = [q.y.negate().div(0.8).add(0.5), h.div(0.86).add(0.5)];
    const letters = texture(names, vec2(column.add(u.clamp(0.002, 0.998)).div(NAMES.across), row.add(v.oneMinus().clamp(0.01, 0.99)).div(NAMES.down).oneMinus())).a;
    const own = mix(cloth.rgb.mul(round).mul(dim.mul(2.6)), gilt.mul(picked.mul(1.5).add(0.42)), letters.max(rule(0.45).max(rule(0.47))));
    const book = select(facing, select(isKind(NAMED), own, spine), sides);
    // Wood; and the far ones, a picture with the sky let in.
    const board = cloth.rgb.mul(dim.mul(1.6)).add(cloth.rgb.mul(3.2).mul(glow).mul(select(facing, float(0), behind)));
    const far = texture(cards, vec2(cloth.a.add(h).add(0.5).div(LOOKS), q.y.add(0.5)));
    const sky = outdoors(flat.x, flat.y, when.x.mul(0.37).add(when.z.mul(0.11))).toVar();
    const afar = select(facing, mix(sky.mul(0.8), far.rgb.mul(dim.mul(1.9)), far.a), vec3(0.01));
    const col = select(isKind(SKY), sky, select(isKind(CARD), afar, select(isKind(WOOD), board, select(isKind(BAR), cloth.rgb.mul(0.32), select(isKind(DUST), cloth.rgb.mul(glow).mul(0.7), book))))).toVar();
    // Air: it goes dark with distance, and holds a little of the light.
    const clear = exp(d.div(-21)).mul(smoothstep(FAR, FAR * 0.7, d)).toVar();
    return vec4(mix(vec3(0.0075, 0.008, 0.0125).add(glow.mul(0.012)), col, clear), 1);
  })();

  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0, 0, 0);
  scene.add(mesh);
  const turn = new THREE.Quaternion();
  /** Is there a shelf between the eye and what is `to` of it? */
  function hidden(to: THREE.Vector3): boolean {
    const eye = U.eye.value;
    for (const [n, a] of [[2, 0], [0, 2]]) {
      const [from, by] = [eye.getComponent(n), to.getComponent(n)];
      for (let p = Math.floor(Math.min(from, from + by) / CELL) - 0.5; p * CELL < Math.max(from, from + by); p++) {
        const k = (p * CELL - from) / by; // how far along it goes through the shelves standing there
        if (!(k > 0.01 && k < 0.97)) continue;
        const [x, y] = [eye.getComponent(a) + to.getComponent(a) * k, eye.y + to.y * k];
        if (Math.abs(x - Math.round(x / CELL) * CELL) < WIDE && Math.abs(y - Math.round(y / CELL) * CELL) < TALL) return true;
      }
    }
    return false;
  }
  return {
    scene,
    turn,
    shelves,
    /** As `f` has it now. */
    set(f: Fourth) {
      const now = f.at.map((x) => Math.round(x / CELL));
      if (now.some((c, a) => c !== cell[a])) {
        now.forEach((c, a) => (cell[a] = c));
        lay();
      }
      U.eye.value.fromArray(f.at.map((x, a) => x - cell[a] * CELL));
      U.turned.value.set(1, 1, 1).setComponent(f.along, f.stretch);
      U.time.value.set(0, 0, 0).setComponent(f.along, f.later * f.sine);
      U.now.value.set(f.w % DAY, (f.w / 8766) % 1);
      const pace = Math.abs(f.speed()) / DAY;
      U.blur.value.set(THREE.MathUtils.smoothstep(pace, 0.7, 1.8), THREE.MathUtils.smoothstep(pace / 365, 0.4, 1.2));
      U.push.value = f.push;
      if (f.wall) {
        const at = middle(f.wall).map((x, a) => x - cell[a] * CELL);
        U.pick.value.set(at[0], at[1], at[2], 1);
        const a = f.wall.face ? 0 : 2;
        U.out.value.set(0, 0, 0).setComponent(a, Math.sign(at[a] - U.eye.value.getComponent(a)));
      } else U.pick.value.w = 0;
      turn.setFromEuler(new THREE.Euler(f.pitch, f.yaw + f.swing, 0, 'YXZ'));
    },
    /** The names of the shelves about, and which way they are from the eye. */
    near(f: Fourth): { name: string; at: THREE.Vector3 }[] {
      const list: { name: string; at: THREE.Vector3 }[] = [];
      if (f.fold > 0.02 || f.pushing) return list;
      for (let i = -2; i <= 2; i++)
        for (let j = -1; j <= 1; j++)
          for (let k = -2; k <= 2; k++)
            for (const face of [0, 1] as const) {
              const wall = { i: i + cell[0], j: j + cell[1], k: k + cell[2], face };
              const w = f.wall;
              if (w && w.i === wall.i && w.j === wall.j && w.k === wall.k && w.face === face) continue;
              const at = new THREE.Vector3(...middle(wall)).sub(U.eye.value).sub(new THREE.Vector3(...cell).multiplyScalar(CELL));
              if (at.length() < 13 && Math.abs(at.getComponent(face ? 0 : 2)) > 1.5 && !hidden(at)) list.push({ name: shelves[placeAt(wall, shelves.length)].name, at });
            }
      return list;
    },
    dispose() {
      g.dispose();
      m.dispose();
      for (const t of [cards, names, ...skies.flatMap((s) => [s.t, s.mean])]) t.dispose();
    },
  };
}
export type Tesseract = ReturnType<typeof createTesseract>;
