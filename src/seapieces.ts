// What is on the sea and drawn up beside it (`ships` and `landings` in world/things.ts), shaped in code like the rest of
// pieces.ts. Bows and fronts are toward +z; y is 0 at the water, or on the sand.
import { AFLOAT, FLUTTER, PAINT, PANE, PLANK, Shape, WEAVE } from './shape.ts';
import { folk, hull, sail, windows } from './wonderpieces.ts';

const [WHITE, DARK, STEEL, TIMBER, BAMBOO, BULB] = [0xefece2, 0x23211f, 0x8d9296, 0x6b4a30, 0xb79a5e, 0xffe2b0];

/** The whole of a shape rides the sea (things.ts). */
export function afloat(s: Shape): Shape {
  for (const g of s.parts) {
    const skin = g.getAttribute('skin');
    for (let k = 0; k < skin.count; k++) skin.setY(k, skin.getY(k) + AFLOAT);
  }
  return s;
}
/** Outline points from a to b, bulging `belly` m to the right of the way there. */
const bow = (a: [number, number], b: [number, number], belly: number, n = 7) =>
  Array.from({ length: n + 1 }, (_, k): [number, number] => {
    const [t, l] = [k / n, Math.hypot(b[0] - a[0], b[1] - a[1])];
    const out = (belly * 4 * t * (1 - t)) / l;
    return [a[0] + (b[0] - a[0]) * t + (b[1] - a[1]) * out, a[1] + (b[1] - a[1]) * t - (b[0] - a[0]) * out];
  });

export const SEASIDE = {
  // A trading dhow: a raking bow, a high stern with an awning over it, two lateen sails.
  dhow() {
    const s = new Shape();
    const yaw = Math.PI / 2 - 0.22; // the sails' x runs aft
    hull(s, 19, 5, 1.2, 0.8, 0x6f4a2e, { rise: [2, 1.7], stern: 0.72, skin: PLANK, deck: 0xa07a50 });
    s.box(3.7, 1.5, 4.2, 0x7d5536, 0, 1.1, -6.3, { skin: PLANK }).box(4, 0.14, 4.5, 0x9a734b, 0, 2.6, -6.3, { skin: PLANK });
    for (const side of [1, -1]) windows(s, 3, 1.2, 0.6, 0.55, side * 1.87, 1.7, -6.3, (side * Math.PI) / 2);
    for (const x of [-1.8, 1.8]) for (const z of [-8.2, -4.4]) s.drum(0.05, 0.05, 1.9, TIMBER, x, 2.7, z, { n: 4 });
    s.sheet(4.1, 4.4, 0.18, 0xffffff, 0, 4.65, -6.3, { skin: PAINT });
    for (const [z, tall, k] of [[1.6, 11, 1], [-4.6, 8.4, 0.62]]) {
      s.bar([0, 1, z - 0.4], [0, tall, z + 0.7], 0.2, TIMBER);
      const [tack, peak, clew] = [[-6.4 * k, 0], [5.4 * k, 12.4 * k], [6.2 * k, 0.7 * k]] as [number, number][];
      const up = tall - 7.4 * k;
      sail(s, [...bow(tack, clew, 0.5 * k), ...bow(clew, peak, -0.9 * k).slice(1)], 0xe9dfc6, 0.14, up, z, yaw);
      const at = ([a, b]: [number, number]): [number, number, number] => [0.14 + a * Math.cos(yaw), up + b, z - a * Math.sin(yaw)];
      s.bar(at([tack[0] * 1.06, tack[1] - 0.5 * k]), at([peak[0] * 1.05, peak[1] * 1.04]), 0.13, 0x8a6a45);
      s.line(at(clew), [0, 1.6, z - 6.6 * k], 0.2, 0.04, DARK, 4);
    }
    for (const [x, z] of [[0.8, 4.4], [-0.7, -1.6], [0.5, -7.6]]) folk(s, x, z < -4 ? 2.7 : 1, z, [0x9c3128, 0xe6e0d2, 0x2f6f9c][Math.round(Math.abs(z)) % 3], z > 0 ? 0xc9b27a : 0);
    s.box(1.6, 0.9, 1.6, 0xb79a5e, 0.2, 1, -0.6, { skin: WEAVE }).box(1.1, 0.7, 1.2, 0x8f7a45, -0.9, 1, 3.2, { skin: WEAVE });
    return afloat(s).lamp(0, 3.9, -6.3, 1.4, false).beacon(0, 12.4, 1.6, BULB, 0.5, 'afloat');
  },
  // A fishing boat of the coast: a high flared bow, everything painted, the wheelhouse aft, nets on the boom.
  trawler() {
    const s = new Shape();
    hull(s, 14, 4.4, 1.15, 0.7, 0xffffff, { rise: [1.9, 0.35], stern: 0.8, skin: PAINT, deck: 0x9a8a70 });
    for (const side of [1, -1]) {
      for (let k = 0; k < 9; k++) {
        const z = -5.6 + k * 1.15;
        s.drum(0.24, 0.24, 0.16, DARK, side * (2.24 - 0.02 * k), 0.55, z, { n: 8, turn: [0, 0, Math.PI / 2] }); // tyres along her sides
      }
    }
    s.box(2.7, 2.1, 3.3, WHITE, 0, 1.1, -3.6).box(3.1, 0.14, 3.9, 0xffffff, 0, 3.2, -3.5, { skin: PAINT }).box(2.74, 0.35, 3.34, 0xffffff, 0, 1.4, -3.6, { skin: PAINT });
    windows(s, 3, 0.8, 0.62, 0.7, 0, 2.15, -1.94);
    for (const side of [1, -1]) windows(s, 2, 1.1, 0.7, 0.65, side * 1.36, 2.15, -3.4, (side * Math.PI) / 2);
    s.drum(0.09, 0.13, 6.8, STEEL, 0, 1, -0.6, { n: 6 }).bar([0, 3, -0.6], [0, 5.6, 4.6], 0.1, STEEL).bar([0, 5.4, -0.6], [0, 4.2, -5.6], 0.09, STEEL);
    for (const [a, b] of [[[0, 7.6, -0.6], [0, 2.8, 6.4]], [[0, 7.6, -0.6], [0, 1.6, -6.6]], [[0, 5.6, 4.6], [0.4, 1.4, 2.2]]] as [number, number, number][][]) s.line(a, b, 0.2, 0.035, DARK, 5);
    s.ball(0.85, 0x2f7f74, 0.3, 1.5, 2.3, { scale: [1.2, 0.65, 1.3], n: 8, skin: WEAVE }).ball(0.6, 0xb8683a, -1, 1.35, 1.1, { scale: [1, 0.6, 1.2], n: 8, skin: WEAVE });
    for (const [k, hex] of [0xe3812b, 0xe8d23a, 0xe3812b, 0xd8d8d0].entries()) s.ball(0.2, hex, 1.6 - 0.25 * k, 1.35, 3.4 + 0.5 * k, { n: 7 });
    s.box(0.7, 0.5, 1, 0x3d7fb5, -1.3, 1.05, 3.7).box(0.7, 0.5, 1, 0xc9402f, -0.4, 1.05, 4.2);
    folk(s, 0.9, 1.05, 0.6, 0xd0a03a);
    folk(s, -0.6, 1.05, 3, 0x3c6f4a, 0xc9b27a);
    for (let k = 0; k < 7; k++) sail(s, [[0, 0], [0.42, 0], [0.21, -0.5]], [0xe8872b, 0xeeeae0, 0x3f8f5a][k % 3], 0, 7 - k * 0.64, 0.1 + k * 0.86, Math.PI / 2);
    s.ball(0.12, BULB, 0, 3.05, -1.7, { glow: 6, n: 6 });
    return afloat(s).lamp(0, 3, -1.5, 2.6, false).beacon(0, 7.9, -0.6, BULB, 0.6, 'afloat');
  },
  // A container ship waiting its turn at the port, miles out.
  freighter() {
    const s = new Shape();
    s.fine = 9; // she is lit from far off
    hull(s, 152, 25, 8, 3, 0x7d2a22, { rise: [4.5, 0.6], stern: 0.86, deck: 0x5f5a52 });
    s.box(25.3, 1, 118, 0x2b3340, 0, 7.4, -8);
    s.box(23, 21, 11, WHITE, 0, 8.4, -58).box(30, 2.6, 5, WHITE, 0, 27, -55.6).box(9, 25, 7, 0x2f5f8c, 0, 8.4, -67);
    for (let f = 0; f < 6; f++) windows(s, 9, 2.3, 1.3, 1.1, 0, 11 + f * 3, -52.46);
    s.box(28, 1.2, 0.2, 0x2f3b42, 0, 27.8, -53.05, { skin: PANE }).drum(0.4, 0.6, 12, STEEL, 0, 29.6, -56, { n: 5 });
    const hues = [0x9c3128, 0x2f5f8c, 0xb7702f, 0x3c6f4a, 0xb9b4a6, 0x7a3b4a, 0x35707a];
    for (let bay = 0; bay < 7; bay++) {
      for (let row = 0; row < 9; row++) {
        const high = 3 + ((bay * 5 + row * 3) % 4) - (bay === 6 ? 2 : 0);
        for (let k = 0; k < high; k++) s.box(2.36, 2.5, 12, hues[(bay * 7 + row * 5 + k * 3 + ((row * k) % 3)) % 7], (row - 4) * 2.45, 8.4 + k * 2.59, 48 - bay * 14.2);
      }
    }
    s.drum(0.5, 0.7, 13, WHITE, 0, 11, 66, { n: 6 });
    return s.lamp(0, 31, -50, 60, false).beacon(0, 25, 66, BULB, 2.2, 'afloat').beacon(0, 42.5, -56, BULB, 2.2, 'afloat').beacon(9, 19, -52, BULB, 2.6, 'afloat').beacon(-9, 13, -52, BULB, 2.6, 'afloat');
  },
  // A boat of the shore, drawn up on the sand: long and narrow, high at both ends, painted, her net heaped in her.
  vallam() {
    const s = new Shape();
    const y = 0.28;
    hull(s, 8.6, 1.75, 0.72, 0.3, 0xffffff, { rise: [0.95, 0.6], stern: 0.42, skin: PAINT, deck: 0x8a6a48 }, 0, y);
    for (const side of [1, -1]) s.bar([side * 0.84, 0.86 + y, -1.9], [side * 0.8, 0.86 + y, 1.3], 0.09, WHITE);
    for (const z of [-2.4, -0.7, 1]) s.box(1.5, 0.07, 0.26, 0xb58a58, 0, 0.66 + y, z, { skin: PLANK });
    s.ball(0.62, 0x2f8f86, 0, 0.72 + y, 0.2, { scale: [1, 0.55, 1.5], n: 8, skin: WEAVE }).ball(0.35, 0xc9743a, 0.1, 0.78 + y, -1.5, { scale: [1.2, 0.55, 1.2], n: 7, skin: WEAVE });
    for (const [k, hex] of [0xe3812b, 0xe8e2d0, 0xe3812b].entries()) s.ball(0.13, hex, 0.35 - 0.3 * k, 0.98 + y, 0.5 + 0.2 * k, { n: 6 });
    s.bar([0.5, 0.95 + y, -3.2], [0.62, 1.02 + y, 1.6], 0.06, 0xc7a878).bar([-0.5, 0.95 + y, -2.6], [-0.6, 1.02 + y, 2.1], 0.06, 0xc7a878);
    s.box(0.34, 0.5, 0.42, DARK, 0, 1.05 + y, -3.9).bar([0, 1 + y, -4.05], [0, 0.35 + y, -5.1], 0.07, STEEL);
    for (const z of [-2.2, 1.9]) s.drum(0.12, 0.12, 2.3, 0x8f6f4a, 0, 0, z, { n: 7, turn: [0, 0, Math.PI / 2] }); // the rollers she was hauled up on
    return s;
  },
  // Nets hung up to dry on poles.
  nets() {
    const s = new Shape();
    for (const [k, x] of [-4.2, 0, 4.2].entries()) s.drum(0.05, 0.07, 3 + 0.2 * (k % 2), BAMBOO, x, -0.2, 0, { n: 5 });
    for (const [k, x] of [-2.1, 2.1].entries()) {
      const at = s.line([x - 2.1, 2.8, 0], [x + 2.1, 2.8, 0], 0.3, 0.03, DARK, 6);
      // Its cords, near enough together to read as a net and far enough apart to see through.
      const cord = (u: number, v: number): [number, number, number] => [x + (u - 0.5) * 4.1, at(u)[1] - v * 2.1, 0.2 * Math.sin(u * 13 + k) * (0.3 + v)];
      const look = { skin: FLUTTER, glow: (_x: number, y: number) => Math.min(0.6, Math.max(0, (2.7 - y) / 3)) };
      const hex = [0x3f8f86, 0x3b6f9c][k];
      for (let i = 0; i <= 18; i++) for (let j = 0; j < 4; j++) s.bar(cord(i / 18, j / 4), cord(i / 18, (j + 1) / 4), 0.022, hex, look);
      for (let j = 0; j <= 9; j++) for (let i = 0; i < 9; i++) s.bar(cord(i / 9, j / 9), cord((i + 1) / 9, j / 9), j === 9 ? 0.05 : 0.022, hex, look);
    }
    for (let k = 0; k < 9; k++) s.ball(0.09, k % 3 ? 0xe3812b : WHITE, -4 + k, 0.62 + 0.1 * Math.sin(k * 2), 0.12, { n: 5 });
    return s.ball(0.8, 0x34776f, 5.4, 0.2, 0.3, { scale: [1.2, 0.5, 1], n: 8, skin: WEAVE });
  },
  // The day's catch drying in the sun, on racks of bamboo and matting.
  fishrack() {
    const s = new Shape();
    for (const z of [-1.7, 1.7]) {
      for (const x of [-2.6, 0, 2.6]) for (const e of [-0.6, 0.6]) s.drum(0.035, 0.04, 0.95, BAMBOO, x, -0.15, z + e, { n: 4 });
      s.box(5.6, 0.04, 1.5, 0xc2a878, 0, 0.8, z, { skin: WEAVE });
      for (let k = 0; k < 44; k++) s.box(0.09, 0.025, 0.3, k % 5 ? 0xb9bfc2 : 0x93999b, -2.6 + (k % 22) * 0.247, 0.84, z + (k < 22 ? -0.36 : 0.32) + 0.05 * Math.sin(k * 9), { turn: [0, 0.3 * Math.sin(k * 5), 0] });
    }
    return s.drum(0.42, 0.34, 0.36, 0x9a7b4a, 3.4, 0, 0.5, { n: 10, skin: WEAVE }).drum(0.38, 0.38, 0.02, 0xa9b0b3, 3.4, 0.35, 0.5, { n: 10 });
  },
  // A Chinese fishing net, as they stand along the shore at Fort Kochi: a square net let down into the tide from the end of
  // two great leaning poles, and lifted again by five people and a tail of stones.
  cheena() {
    const s = new Shape();
    const [hinge, tip, pole] = [[0, 1.5, 0], [0, 11.5, 11.4], 0x6d5136] as [[number, number, number], [number, number, number], number];
    for (const x of [-2.3, 0, 2.3]) for (const z of [-4.6, -1.8, 1]) s.drum(0.13, 0.15, 5.2, 0x5b4632, x, -3.8, z, { n: 6 });
    s.box(5.4, 0.12, 6.6, 0x9a7b54, 0, 1.38, -1.8, { skin: PLANK });
    for (const x of [-1.9, 1.9]) s.bar([x, 1.45, 0.6], tip, 0.24, pole).bar([x, 1.45, 0.3], [0, 12.6, -2.4], 0.17, pole);
    for (let k = 1; k < 5; k++) s.bar([-1.9 * (1 - k / 5), 1.45 + 2.01 * k, 0.6 + 2.16 * k], [1.9 * (1 - k / 5), 1.45 + 2.01 * k, 0.6 + 2.16 * k], 0.1, pole);
    const corner = (a: number, b: number): [number, number, number] => [a * 6.6, 4.1, 11.4 + b * 6.6];
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) s.line(tip, corner(a, b), -1.5, 0.12, 0x8a6f4a, 6);
    // The net: its cords, hanging in a bowl from the four corners.
    const deep = (u: number, v: number) => 4.1 - 2.5 * (1 - u * u) * (1 - v * v) - 0.5 * (1 - Math.min(1, u * u + v * v) / 2);
    const N = 11;
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j < N; j++) {
        const [u, v, w] = [(i / N) * 2 - 1, (j / N) * 2 - 1, ((j + 1) / N) * 2 - 1];
        const thick = i === 0 || i === N ? 0.06 : 0.028;
        s.bar([u * 6.6, deep(u, v), 11.4 + v * 6.6], [u * 6.6, deep(u, w), 11.4 + w * 6.6], thick, 0x55685f).bar([v * 6.6, deep(v, u), 11.4 + u * 6.6], [w * 6.6, deep(w, u), 11.4 + u * 6.6], thick, 0x55685f);
      }
    }
    // Ropes back to the tail, and the stones on it that weigh against the net.
    s.line([0, 12.6, -2.4], tip, 0.3, 0.06, 0x8f7a55, 5);
    s.line([0, 12.6, -2.4], [0, 4.6, -7.2], 0.3, 0.06, 0x8f7a55, 5);
    for (let k = 0; k < 6; k++) {
      const [x, y, z] = [(k % 2 ? 0.5 : -0.5) * (1 + 0.2 * k), 1.7 + 0.45 * k, -5.6 - 0.32 * k];
      s.bar([0, 4.6, -7.2], [x, y + 0.3, z], 0.03, 0x8f7a55).ball(0.36, [0x77706a, 0x8b847a, 0x66605a][k % 3], x, y, z, { scale: [1, 0.85, 0.9], n: 7 });
    }
    folk(s, -1.3, 1.5, -3.6, 0xe6e0d2);
    folk(s, 1.1, 1.5, -3, 0x2f6f9c, 0xc9b27a);
    folk(s, 0.2, 1.5, -4.3, 0xb8683a);
    s.ball(0.08, BULB, hinge[0], 3.6, -0.2, { glow: 5, n: 6 });
    return s.lamp(0, 3.6, -0.6, 1.4, false);
  },
} satisfies Record<string, () => Shape>;
