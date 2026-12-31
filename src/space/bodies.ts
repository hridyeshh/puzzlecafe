// The solar system: where everything is at a given time, how it turns, what it weighs and what air it has. Pure, SI units.
// Axes: +y is the Earth's north pole, +x the March equinox (three.js's, turned from the astronomers' J2000 equator: their
// x, y, z are our x, −z, y). A body's own frame: +y its north pole, longitude 0 on +x, 90° east on −z.
import { Quaternion, Matrix4, Vector3 } from 'three';

const AU = 149_597_870_700;
const RAD = Math.PI / 180;
const DAY = 86_400;
export const G0 = 9.80665;
/** Seconds since J2000 (1 January 2000, 12:00) of a date. */
export const sinceJ2000 = (date: Date) => date.getTime() / 1000 - 946_728_000;
export const dateOf = (t: number) => new Date((t + 946_728_000) * 1000);
const EPOCH = 27 * 365.25 * DAY - 1.25 * DAY + 0; // JD 2461405.5, 31 December 2026: when the small bodies' orbits were read

type RGB = [number, number, number];
/** Air as light goes through it, per km (air.ts draws it). */
export interface Haze {
  top: number; // km above the ground where it ends
  gas: RGB; // what the gas scatters at the ground
  gasFade: number; // km up by which it thins to 1/e
  dust: RGB; // what dust and droplets scatter
  soot: RGB; // and what they swallow
  dustFade: number;
  lean: RGB; // 0–1: how much dust throws light on forward
  veil?: { soot: RGB; at: number; wide: number }; // a layer that swallows light (ozone): km up, km to either side
  deck?: { at: number; thick: number; cover: number; tone: RGB; map?: string }; // clouds: km up, km through, 0–1 of the sky (or a picture's)
}
export interface Air {
  rho: [number, number][]; // kg/m³ at km up, from the ground (or 1 bar) out to where it no longer matters
  kelvin: [number, number][]; // and how warm
  grams: number; // a mole of it
  layers: [string, number][]; // from the ground up: each one's name and its top, km
  haze: Haze;
}
export interface Skin {
  map?: string; // its picture in public/space
  dem?: string; // and its heights
  tones: [RGB, RGB, RGB]; // low, high and steep ground, where there is no picture (or to go with it)
  relief: number; // m: how tall its hills are
  craters: number; // 0–1: how thick they lie
  cracks?: number; // 0–1: ridged ice
  lumps?: number; // of its radius: how far from round it is
  gas?: boolean; // no ground at all
  sea?: number; // 0–1 of it under water (or under molten rock)
  lava?: number; // K: how hot that rock is
  glow?: number; // K: clouds hot enough to shine
}
/** A black hole, or a dead star as heavy: `radius` is its horizon, and `spin` (above) its axis. */
export interface Hole {
  spin: number; // 0–1 of the fastest there can be
  from: number; // where a ship comes to it, in its own masses (GM/c²)
  /** The gas going round it: out to where (masses), how hot at its hottest (K), how bright, and how much it hides. */
  disk?: { out: number; heat: number; gain: number; thick: number };
  film?: boolean; // its clock is the film's (kerr.ts)
  /** Not a hole but a dead star: how long it takes to turn (s), and how far the axis of its magnet leans from the one it turns about (degrees). */
  pulse?: { every: number; lean: number };
}
export interface Body {
  id: string;
  name: string;
  of: string; // what it goes round
  gm: number; // m³/s²
  radius: number; // m
  orbit?: number[]; // a (m), e, i, node, periapsis, mean anomaly on 31 December 2026 (degrees), degrees a day: to the ecliptic
  level?: boolean; // it goes round over the equator of what it goes round, whatever the ecliptic
  built?: true; // by hands: it pulls on nothing, and ships stand on its deck (chakra.ts)
  spin?: [number, number, number, number]; // its pole's right ascension and declination, the prime meridian at J2000, degrees a day; without one it keeps a face to what it goes round
  air?: Air;
  skin: Skin;
  rings?: [number, number]; // m from its middle: from, to
  hot?: number; // K: a star's face
  hole?: Hole;
  note: string;
}

const grey = (a: number, b: number, c: number): [RGB, RGB, RGB] => [[a, a, a], [b, b, b], [c, c, c]];
const ice = (dirt = 0): [RGB, RGB, RGB] => [[0.62 - dirt, 0.63 - dirt, 0.64 - dirt], [0.8 - dirt, 0.81 - dirt, 0.82 - dirt], [0.7 - dirt, 0.7 - dirt, 0.7 - dirt]];
const none: Pick<Haze, 'dust' | 'soot' | 'dustFade' | 'lean'> = { dust: [0, 0, 0], soot: [0, 0, 0], dustFade: 1, lean: [0.7, 0.7, 0.7] };

/** Planets: JPL's elements for 1800 to 2050 (a in au, e, i, mean longitude, longitudes of the periapsis and the node), and how each changes in a century. */
const PLANETS: Record<string, [number[], number[]]> = {
  mercury: [[0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593], [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
  venus: [[0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418]],
  earth: [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0], [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0]],
  mars: [[1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
  jupiter: [[5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
  saturn: [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
  uranus: [[19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503], [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589]],
  neptune: [[30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574], [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664]],
  pluto: [[39.48211675, 0.2488273, 17.14001206, 238.92903833, 224.06891629, 110.30393684], [-0.00031596, 0.0000517, 0.00004818, 145.20780515, -0.04062942, -0.01183482]],
};

const giant = (rho: number, fade: number, warm: number, grams: number): Pick<Air, 'rho' | 'kelvin' | 'grams'> => ({
  rho: [-400, -200, -100, 0, 60, 150, 300, 600, 1000].map((h) => [h, h < 0 ? rho * (1 - (h * 0.4) / fade) ** 1.9 : rho * Math.exp(-h / (fade * (1 + h / 900)))]),
  kelvin: [[-400, warm + 720], [-100, warm + 200], [0, warm], [50, warm * 0.7], [300, warm], [1000, warm * 5]],
  grams,
});

const LIST: Body[] = [
  { id: 'sun', name: 'The Sun', of: '', hot: 5772, gm: 1.32712440041939e20, radius: 695_700_000, spin: [286.13, 63.87, 84.176, 14.1844], skin: { tones: grey(1, 1, 1), relief: 0, craters: 0, gas: true }, note: 'Every other light here is borrowed from it.' },
  { id: 'mercury', name: 'Mercury', of: 'sun', gm: 2.2031868e13, radius: 2_439_400, spin: [281.0103, 61.4155, 329.5988, 6.1385108], skin: { map: 'mercury', tones: grey(0.3, 0.42, 0.36), relief: 1600, craters: 1 }, note: 'Two of its years make one of its days.' },
  {
    id: 'venus', name: 'Venus', of: 'sun', gm: 3.24858592e14, radius: 6_051_800, spin: [272.76, 67.16, 160.2, -1.4813688], skin: { map: 'venus', tones: [[0.42, 0.26, 0.14], [0.6, 0.4, 0.24], [0.34, 0.2, 0.11]], relief: 1400, craters: 0.08 },
    air: {
      rho: [[0, 65], [10, 37.7], [20, 20.4], [30, 10.1], [40, 4.4], [50, 1.59], [60, 0.47], [70, 0.084], [80, 0.0119], [90, 1.1e-3], [100, 7.9e-5], [120, 3e-7], [150, 1e-9], [250, 1e-13]],
      kelvin: [[0, 735], [20, 580], [50, 348], [60, 263], [70, 230], [90, 170], [120, 175], [250, 300]], grams: 43.45,
      layers: [['Lower haze', 31], ['Clear air below the clouds', 48], ['Clouds of sulphuric acid', 68], ['Upper haze', 90], ['Thermosphere', 250]],
      haze: { top: 110, gas: [0.0035, 0.01, 0.03], gasFade: 15.9, dust: [0.006, 0.005, 0.0035], soot: [0.0002, 0.001, 0.004], dustFade: 8, lean: [0.75, 0.75, 0.75], deck: { at: 62, thick: 12, cover: 1, tone: [0.93, 0.83, 0.62], map: 'venusclouds' } },
    },
    note: 'Hot enough to melt lead, under clouds of acid.',
  },
  {
    id: 'earth', name: 'Earth', of: 'sun', gm: 3.98600435e14, radius: 6_371_000, spin: [0, 90, 190.147, 360.9856235], skin: { map: 'earth', dem: 'earth', tones: [[0.2, 0.22, 0.12], [0.42, 0.38, 0.3], [0.3, 0.27, 0.22]], relief: 260, craters: 0 },
    air: {
      rho: [[0, 1.225], [10, 0.4135], [20, 0.08891], [30, 0.01841], [40, 0.003996], [50, 0.001027], [60, 3.097e-4], [70, 8.283e-5], [80, 1.846e-5], [90, 3.416e-6], [100, 5.606e-7], [120, 2.222e-8], [150, 2.076e-9], [200, 2.541e-10], [300, 1.916e-11], [400, 2.803e-12], [700, 3e-14]],
      kelvin: [[0, 288], [11, 217], [20, 217], [32, 228], [47, 271], [51, 271], [71, 215], [86, 187], [100, 195], [120, 360], [200, 855], [400, 996]], grams: 28.96,
      layers: [['Troposphere', 12], ['Stratosphere', 50], ['Mesosphere', 85], ['Thermosphere', 600]],
      haze: { top: 100, gas: [5.802e-3, 13.558e-3, 33.1e-3], gasFade: 8, dust: [3.996e-3, 3.996e-3, 3.996e-3], soot: [4.4e-4, 4.4e-4, 4.4e-4], dustFade: 1.2, lean: [0.8, 0.8, 0.8], veil: { soot: [0.65e-3, 1.881e-3, 0.085e-3], at: 25, wide: 15 }, deck: { at: 5, thick: 1.6, cover: 0.5, tone: [0.96, 0.97, 1], map: 'earthmore' } },
    },
    note: 'Everything you have driven past so far.',
  },
  { id: 'chakra', name: 'Chakra', of: 'earth', gm: 0, radius: 68, built: true, orbit: [6_791_000, 0, 28, 0, 0, 0, 5584.7], spin: [0, 40, 0, 0], skin: { tones: [[0.6, 0.6, 0.6], [0.8, 0.8, 0.8], [0.7, 0.7, 0.7]], relief: 0, craters: 0 }, note: 'A wheel 136 m across, 420 km up. It turns once in 16 seconds, and that makes weight as at home.' },
  { id: 'moon', name: 'The Moon', of: 'earth', gm: 4.9028e12, radius: 1_737_400, skin: { map: 'moon', dem: 'moon', tones: grey(0.26, 0.44, 0.36), relief: 420, craters: 1 }, note: 'Three and a half hours away, if you never stop pushing.' },
  {
    id: 'mars', name: 'Mars', of: 'sun', gm: 4.2828375e13, radius: 3_389_500, spin: [317.681, 52.887, 176.63, 350.89198226], skin: { map: 'mars', dem: 'mars', tones: [[0.36, 0.2, 0.12], [0.62, 0.39, 0.24], [0.42, 0.24, 0.15]], relief: 420, craters: 0.4 },
    air: {
      rho: [[0, 0.02], [10, 8.1e-3], [20, 3.3e-3], [30, 1.3e-3], [40, 5e-4], [60, 7e-5], [80, 7e-6], [100, 6e-7], [120, 5e-8], [150, 2.6e-9], [200, 5e-11], [300, 1e-13]],
      kelvin: [[0, 210], [40, 160], [100, 140], [200, 220]], grams: 43.34,
      layers: [['Dusty lower air', 40], ['Mesosphere', 100], ['Thermosphere', 200]],
      haze: { top: 90, gas: [0.05e-3, 0.12e-3, 0.29e-3], gasFade: 11.1, dust: [0.0165, 0.0145, 0.0115], soot: [0.0004, 0.0017, 0.0042], dustFade: 11.1, lean: [0.62, 0.7, 0.86] },
    },
    note: 'Its sunsets are blue.',
  },
  { id: 'phobos', name: 'Phobos', of: 'mars', gm: 7.087e5, radius: 11_080, orbit: [9.37796e6, 0.0153623, 25.7659, 84.0338, 314.973, 352.973, 1128.8447569], skin: { tones: grey(0.13, 0.2, 0.16), relief: 240, craters: 1, lumps: 0.16 }, note: 'It goes round faster than Mars turns. In fifty million years it falls.' },
  { id: 'deimos', name: 'Deimos', of: 'mars', gm: 9.615e4, radius: 6200, orbit: [2.34593e7, 0.000303606, 24.0944, 81.6802, 48.5833, 49.0679, 285.161879], skin: { tones: grey(0.18, 0.26, 0.21), relief: 80, craters: 0.5, lumps: 0.16 }, note: 'You could throw a ball off it and never see it again.' },
  { id: 'ceres', name: 'Ceres', of: 'sun', gm: 6.26284e10, radius: 469_700, orbit: [4.13889e11, 0.0799062, 10.5861, 80.2471, 73.0609, 318.582, 0.214173775], spin: [291.418, 66.764, 170.65, 952.1532], skin: { tones: grey(0.14, 0.2, 0.17), relief: 1500, craters: 0.9 }, note: 'A third of the whole asteroid belt is in this one.' },
  { id: 'vesta', name: 'Vesta', of: 'sun', gm: 1.7288e10, radius: 261_400, orbit: [3.53204e11, 0.0902742, 7.14391, 103.699, 151.383, 136.966, 0.271677543], spin: [309.031, 42.235, 285.39, 1617.3329428], skin: { tones: [[0.34, 0.32, 0.29], [0.52, 0.5, 0.45], [0.4, 0.38, 0.34]], relief: 2400, craters: 1, lumps: 0.08 }, note: 'Its south is one crater, with a mountain in the middle twice as high as Everest.' },
  { id: 'pallas', name: 'Pallas', of: 'sun', gm: 1.363e10, radius: 256_500, orbit: [4.14251e11, 0.230723, 34.935, 172.888, 311.011, 298.049, 0.213892814], spin: [33, -3, 38, 1105.8036], skin: { tones: grey(0.2, 0.3, 0.25), relief: 2600, craters: 1, lumps: 0.06 }, note: 'Dented all over like a golf ball.' },
  { id: 'psyche', name: 'Psyche', of: 'sun', gm: 1.53e9, radius: 111_000, orbit: [4.37655e11, 0.13584, 3.10247, 149.955, 230.091, 120.003, 0.196967071], spin: [36.2, -7.8, 0, 2059.3], skin: { tones: [[0.22, 0.2, 0.19], [0.42, 0.38, 0.35], [0.32, 0.29, 0.27]], relief: 2200, craters: 0.7, lumps: 0.13 }, note: 'Perhaps the iron heart of a planet that never got finished.' },
  { id: 'eros', name: 'Eros', of: 'sun', gm: 4.463e5, radius: 8420, orbit: [2.18157e11, 0.22284, 10.8286, 304.268, 178.931, 177.235, 0.559676606], spin: [11.35, 17.22, 326.07, 1639.38864745], skin: { tones: [[0.3, 0.25, 0.2], [0.44, 0.38, 0.3], [0.36, 0.3, 0.24]], relief: 220, craters: 0.7, lumps: 0.34 }, note: 'The first asteroid anyone ever landed on.' },
  { id: 'bennu', name: 'Bennu', of: 'sun', gm: 4.89, radius: 245, orbit: [1.68437e11, 0.203654, 6.033, 1.96504, 66.4031, 241.581, 0.824965561], spin: [85.46, -60.36, 135.4, 2011.146], skin: { tones: grey(0.07, 0.13, 0.1), relief: 14, craters: 0.3, lumps: 0.1 }, note: 'A heap of rubble. A piece of it is already in Houston.' },
  { id: 'apophis', name: 'Apophis', of: 'sun', gm: 2.7, radius: 170, orbit: [1.37976e11, 0.191168, 3.34112, 203.892, 126.682, 43.4297, 1.11271739], spin: [250, -75, 0, 282], skin: { tones: grey(0.2, 0.3, 0.25), relief: 12, craters: 0.3, lumps: 0.24 }, note: 'On 13 April 2029 it passes nearer than our satellites.' },
  {
    id: 'jupiter', name: 'Jupiter', of: 'sun', gm: 1.266865319e17, radius: 69_911_000, spin: [268.057, 64.495, 284.95, 870.536], skin: { map: 'jupiter', tones: [[0.66, 0.5, 0.36], [0.86, 0.78, 0.66], [0.5, 0.33, 0.22]], relief: 0, craters: 0, gas: true },
    air: { ...giant(0.16, 27, 165, 2.22), layers: [['Clouds of water', -45], ['Clouds of ammonium hydrosulphide', -15], ['Clouds of ammonia', 25], ['Troposphere', 50], ['Stratosphere', 320], ['Thermosphere', 1000]], haze: { top: 300, gas: [0.9e-3, 2.2e-3, 5.4e-3], gasFade: 27, ...none, dust: [1.5e-3, 1.3e-3, 1e-3], soot: [1e-4, 3e-4, 9e-4], dustFade: 20, deck: { at: 12, thick: 8, cover: 1, tone: [0.86, 0.78, 0.66], map: 'jupiter' } } },
    note: 'No ground. You only go down until something gives.',
  },
  { id: 'io', name: 'Io', of: 'jupiter', gm: 5.959916e12, radius: 1_821_500, orbit: [4.22029e8, 0.00439919, 2.23366, 338.328, 329.494, 293.233, 203.4889583], skin: { tones: [[0.78, 0.7, 0.34], [0.86, 0.82, 0.62], [0.52, 0.28, 0.12]], relief: 900, craters: 0 }, note: 'Four hundred volcanoes, and snow made of sulphur.' },
  { id: 'europa', name: 'Europa', of: 'jupiter', gm: 3.202712e12, radius: 1_560_800, orbit: [6.71172e8, 0.00934577, 2.05487, 326.296, 168.051, 323.88, 101.3747242], skin: { tones: [[0.74, 0.7, 0.62], [0.88, 0.87, 0.84], [0.5, 0.34, 0.24]], relief: 160, craters: 0.05, cracks: 1 }, note: 'Under the ice, more water than in all our seas.' },
  { id: 'ganymede', name: 'Ganymede', of: 'jupiter', gm: 9.887833e12, radius: 2_631_200, orbit: [1.07061e9, 0.00255879, 2.34474, 339.027, 354.649, 323.082, 50.3176072], skin: { tones: [[0.32, 0.29, 0.26], [0.58, 0.55, 0.51], [0.44, 0.41, 0.38]], relief: 500, craters: 0.6, cracks: 0.45 }, note: 'The biggest moon there is. Bigger than Mercury.' },
  { id: 'callisto', name: 'Callisto', of: 'jupiter', gm: 7.179283e12, radius: 2_410_300, orbit: [1.88296e9, 0.00737556, 1.95233, 336.768, 32.5402, 11.4123, 21.5710728], skin: { tones: [[0.19, 0.17, 0.15], [0.42, 0.39, 0.36], [0.3, 0.28, 0.26]], relief: 500, craters: 1 }, note: 'The oldest ground anywhere. Nothing has smoothed it in four billion years.' },
  {
    id: 'saturn', name: 'Saturn', of: 'sun', gm: 3.79312062e16, radius: 58_232_000, spin: [40.589, 83.537, 38.9, 810.7939024], rings: [74_500_000, 140_220_000], skin: { map: 'saturn', tones: [[0.72, 0.62, 0.44], [0.9, 0.82, 0.62], [0.6, 0.5, 0.34]], relief: 0, craters: 0, gas: true },
    air: { ...giant(0.19, 59.5, 134, 2.07), layers: [['Clouds of water', -130], ['Clouds of ammonium hydrosulphide', -40], ['Clouds of ammonia', 30], ['Troposphere', 90], ['Stratosphere', 450], ['Thermosphere', 1000]], haze: { top: 420, gas: [0.7e-3, 1.7e-3, 4.1e-3], gasFade: 50, ...none, dust: [2e-3, 1.7e-3, 1.1e-3], soot: [1e-4, 4e-4, 1.5e-3], dustFade: 36, deck: { at: 30, thick: 14, cover: 1, tone: [0.9, 0.82, 0.62], map: 'saturn' } } },
    note: 'The rings are ten metres thick and wider than the way to the Moon.',
  },
  { id: 'moonlet', name: 'S/2009 S 1, in the rings', of: 'saturn', gm: 0.47, radius: 150, level: true, orbit: [1.16914e8, 0, 0, 0, 0, 40, 762.6567], skin: { tones: ice(0.05), relief: 9, craters: 0.35, lumps: 0.13 }, note: 'A snowball as wide as three football fields, where the ice of the rings lies thickest.' },
  { id: 'mimas', name: 'Mimas', of: 'saturn', gm: 2.503e9, radius: 198_200, orbit: [1.86004e8, 0.0170312, 29.6261, 169.401, 257.946, 156.916, 381.9944948], skin: { map: 'mimas', tones: ice(0.1), relief: 1600, craters: 1 }, note: 'One crater nearly broke it.' },
  { id: 'enceladus', name: 'Enceladus', of: 'saturn', gm: 7.21e9, radius: 252_100, orbit: [2.38419e8, 0.00614042, 28.0455, 169.54, 230.049, 19.7433, 262.731887], skin: { map: 'enceladus', tones: ice(), relief: 420, craters: 0.25, cracks: 0.5 }, note: 'It throws its sea into space, and that is how Saturn got a ring.' },
  { id: 'tethys', name: 'Tethys', of: 'saturn', gm: 4.121e10, radius: 531_000, orbit: [2.94976e8, 0.000963091, 28.4593, 171.664, 245.993, 359.35, 190.6979109], skin: { map: 'tethys', tones: ice(0.06), relief: 1400, craters: 1 }, note: 'Made almost wholly of water, frozen.' },
  { id: 'dione', name: 'Dione', of: 'saturn', gm: 7.311e10, radius: 561_400, orbit: [3.77646e8, 0.00181572, 28.0266, 169.556, 296.593, 120.546, 131.5349307], skin: { map: 'dione', tones: ice(0.1), relief: 1100, craters: 0.9, cracks: 0.2 }, note: 'Cliffs of ice hundreds of metres high, bright enough to see from far off.' },
  { id: 'rhea', name: 'Rhea', of: 'saturn', gm: 1.5394e11, radius: 763_500, orbit: [5.27244e8, 0.000997383, 28.2821, 169.948, 195.387, 80.1518, 79.6900459], skin: { map: 'rhea', tones: ice(0.12), relief: 1300, craters: 1 }, note: 'Old, cold, and hit by everything.' },
  {
    id: 'titan', name: 'Titan', of: 'saturn', gm: 8.978137e12, radius: 2_574_700, orbit: [1.22193e9, 0.0287425, 27.7043, 169.081, 178.437, 289.829, 22.5769756], skin: { map: 'titan', tones: [[0.16, 0.1, 0.05], [0.42, 0.28, 0.14], [0.3, 0.19, 0.1]], relief: 160, craters: 0.05 },
    air: {
      rho: [[0, 5.43], [10, 3.4], [20, 2.05], [40, 0.66], [60, 0.24], [100, 0.036], [150, 0.0092], [200, 0.0032], [300, 4.4e-4], [400, 6.5e-5], [600, 1.5e-6], [800, 5e-8], [1000, 3e-9], [1300, 5e-11]],
      kelvin: [[0, 94], [40, 71], [70, 100], [150, 165], [300, 186], [500, 150], [1000, 160]], grams: 27.8,
      layers: [['Troposphere, methane rain', 44], ['Stratosphere, orange haze', 300], ['Mesosphere', 600], ['Thermosphere', 1300]],
      haze: { top: 520, gas: [1.6e-3, 3.7e-3, 9e-3], gasFade: 40, dust: [0.017, 0.012, 0.0055], soot: [0.0008, 0.0034, 0.0078], dustFade: 58, lean: [0.55, 0.55, 0.55] },
    },
    note: 'Air you could swim in, rivers of methane, and an orange sky.',
  },
  { id: 'hyperion', name: 'Hyperion', of: 'saturn', gm: 3.705e8, radius: 135_000, orbit: [1.48454e9, 0.09133, 27.0608, 169.566, 61.1346, 339.272, 16.9199514], skin: { tones: [[0.22, 0.16, 0.12], [0.52, 0.44, 0.36], [0.36, 0.29, 0.23]], relief: 3600, craters: 1, lumps: 0.18 }, note: 'A sponge. It tumbles, and nobody can say how it will be turned next month.' },
  { id: 'iapetus', name: 'Iapetus', of: 'saturn', gm: 1.2051e11, radius: 734_300, orbit: [3.56398e9, 0.0292697, 16.9692, 138.857, 231.062, 313.897, 4.5379572], skin: { map: 'iapetus', tones: ice(0.2), relief: 1800, craters: 1 }, note: 'One side is soot, the other snow.' },
  {
    id: 'uranus', name: 'Uranus', of: 'sun', gm: 5.7939513e15, radius: 25_362_000, spin: [257.311, -15.175, 203.81, -501.1600928], rings: [41_800_000, 51_200_000], skin: { map: 'uranus', tones: [[0.56, 0.76, 0.8], [0.7, 0.87, 0.9], [0.5, 0.7, 0.76]], relief: 0, craters: 0, gas: true },
    air: { ...giant(0.42, 27.7, 76, 2.64), layers: [['Clouds of hydrogen sulphide', -20], ['Clouds of methane', 5], ['Troposphere', 50], ['Stratosphere', 400], ['Thermosphere', 1000]], haze: { top: 260, gas: [1.5e-3, 4.2e-3, 10e-3], gasFade: 27.7, ...none, dust: [1.2e-3, 2e-3, 2.2e-3], soot: [2.4e-3, 3e-4, 1e-4], dustFade: 26, deck: { at: 2, thick: 6, cover: 1, tone: [0.7, 0.87, 0.9], map: 'uranus' } } },
    note: 'Knocked on its side. Each pole has forty years of day, then forty of night.',
  },
  { id: 'miranda', name: 'Miranda', of: 'uranus', gm: 4.3e9, radius: 235_800, orbit: [1.29873e8, 0.00142817, 97.6551, 163.182, 66.1227, 274.545, 254.6906576], skin: { tones: ice(0.25), relief: 3600, craters: 0.5, cracks: 0.7 }, note: 'A cliff twenty kilometres high. Falling off it takes twelve minutes.' },
  { id: 'ariel', name: 'Ariel', of: 'uranus', gm: 8.346e10, radius: 578_900, orbit: [1.90943e8, 0.00061433, 97.7189, 167.666, 252.925, 56.0444, 142.8356579], skin: { tones: ice(0.22), relief: 1400, craters: 0.6, cracks: 0.5 }, note: 'The brightest of Uranus’s moons, cut by valleys.' },
  { id: 'umbriel', name: 'Umbriel', of: 'uranus', gm: 8.509e10, radius: 584_700, orbit: [2.66009e8, 0.00346839, 97.7153, 167.726, 58.004, 318.731, 86.8688879], skin: { tones: ice(0.42), relief: 1200, craters: 1 }, note: 'Dark, but for one bright ring nobody has explained.' },
  { id: 'titania', name: 'Titania', of: 'uranus', gm: 2.269e11, radius: 788_900, orbit: [4.3636e8, 0.00090124, 97.7618, 167.644, 234.833, 267.261, 41.3514246], skin: { tones: ice(0.3), relief: 1300, craters: 0.8, cracks: 0.3 }, note: 'Queen of the fairies, with a canyon a third of the way round.' },
  { id: 'oberon', name: 'Oberon', of: 'uranus', gm: 2.053e11, radius: 761_400, orbit: [5.83427e8, 0.00179134, 97.9058, 167.708, 220.64, 271.55, 26.7394888], skin: { tones: ice(0.36), relief: 1300, craters: 1 }, note: 'King of the fairies, with a mountain that stands off its edge.' },
  {
    id: 'neptune', name: 'Neptune', of: 'sun', gm: 6.83509997e15, radius: 24_622_000, spin: [299.36, 43.46, 253.18, 536.3128492], skin: { map: 'neptune', tones: [[0.24, 0.4, 0.75], [0.42, 0.6, 0.88], [0.2, 0.32, 0.62]], relief: 0, craters: 0, gas: true },
    air: { ...giant(0.45, 21, 72, 2.61), layers: [['Clouds of hydrogen sulphide', -20], ['Clouds of methane', 10], ['Troposphere', 50], ['Stratosphere', 400], ['Thermosphere', 1000]], haze: { top: 240, gas: [1.6e-3, 4.4e-3, 11e-3], gasFade: 21, ...none, dust: [0.9e-3, 1.5e-3, 2.2e-3], soot: [3.4e-3, 6e-4, 1e-4], dustFade: 20, deck: { at: 2, thick: 6, cover: 1, tone: [0.42, 0.56, 0.86], map: 'neptune' } } },
    note: 'The fastest winds known: two thousand kilometres an hour.',
  },
  { id: 'proteus', name: 'Proteus', of: 'neptune', gm: 2.58e9, radius: 210_000, orbit: [1.17674e8, 0.000283948, 29.0448, 48.731, 47.6094, 151.959, 320.7656228], skin: { tones: grey(0.12, 0.2, 0.16), relief: 3400, craters: 1, lumps: 0.08 }, note: 'As big as a moon can be without going round.' },
  {
    id: 'triton', name: 'Triton', of: 'neptune', gm: 1.428495e12, radius: 1_352_600, orbit: [3.54767e8, 0.00013282, 129.12, 222.925, 100.242, 287.255, 61.2572638], skin: { map: 'triton', tones: [[0.66, 0.58, 0.54], [0.84, 0.79, 0.76], [0.58, 0.52, 0.5]], relief: 240, craters: 0.08, cracks: 0.3 },
    air: { rho: [[0, 1.2e-4], [20, 3.4e-5], [60, 3.2e-6], [120, 2e-7], [300, 1e-10]], kelvin: [[0, 38], [100, 95]], grams: 28, layers: [['Troposphere, geysers', 8], ['Thermosphere', 300]], haze: { top: 90, gas: [0.6e-5, 1.4e-5, 3.4e-5], gasFade: 14.8, dust: [5e-5, 6e-5, 8e-5], soot: [0, 0, 0], dustFade: 10, lean: [0.6, 0.6, 0.6] } },
    note: 'It goes round backwards. It was caught.',
  },
  {
    id: 'pluto', name: 'Pluto', of: 'sun', gm: 8.703e11, radius: 1_188_300, spin: [132.993, -6.163, 302.695, 56.3625225], skin: { map: 'pluto', tones: [[0.42, 0.28, 0.2], [0.82, 0.75, 0.66], [0.55, 0.44, 0.36]], relief: 900, craters: 0.35 },
    air: { rho: [[0, 8e-5], [50, 1.9e-5], [100, 6e-6], [200, 8e-7], [400, 3e-8], [1000, 1e-11]], kelvin: [[0, 40], [25, 105], [400, 70]], grams: 28, layers: [['Troposphere', 4], ['Stratosphere, blue haze', 200], ['Upper air', 1000]], haze: { top: 260, gas: [0.4e-5, 1e-5, 2.4e-5], gasFade: 55, dust: [6e-5, 8.5e-5, 1.3e-4], soot: [0, 0, 0], dustFade: 45, lean: [0.8, 0.82, 0.85] } },
    note: 'A heart of frozen nitrogen, and a blue sky.',
  },
  { id: 'charon', name: 'Charon', of: 'pluto', gm: 1.059e11, radius: 606_000, orbit: [1.95958e7, 0.000161131, 112.888, 227.393, 172.381, 71.6033, 56.362521], skin: { map: 'charon', tones: ice(0.25), relief: 1500, craters: 0.6, cracks: 0.2 }, note: 'It and Pluto never look away from each other.' },
  { id: 'haumea', name: 'Haumea', of: 'sun', gm: 2.67e11, radius: 780_000, orbit: [6.4496e12, 0.193274, 28.2085, 121.786, 240.457, 224.155, 0.00348171673], spin: [282.6, -13, 0, 2206.9], skin: { tones: ice(0.02), relief: 1200, craters: 0.6, lumps: 0.24 }, note: 'It spins so fast, once in four hours, that it is stretched like an egg.' },
  { id: 'makemake', name: 'Makemake', of: 'sun', gm: 2.07e11, radius: 715_000, orbit: [6.82494e12, 0.157567, 29.0224, 79.3259, 297.044, 170.647, 0.00319847909], spin: [270, 60, 0, 378.6], skin: { tones: [[0.5, 0.36, 0.28], [0.8, 0.68, 0.58], [0.6, 0.48, 0.4]], relief: 900, craters: 0.6 }, note: 'Red with age, six hours from the Sun by light.' },
  { id: 'eris', name: 'Eris', of: 'sun', gm: 1.108e12, radius: 1_163_000, orbit: [1.01541e13, 0.439316, 43.9796, 35.9839, 150.873, 212.062, 0.0017624979], spin: [50, 60, 0, 22.8], skin: { tones: ice(-0.04), relief: 700, craters: 0.4 }, note: 'Finding it is what cost Pluto its place.' },
  { id: 'sedna', name: 'Sedna', of: 'sun', gm: 7e10, radius: 498_000, orbit: [8.03277e13, 0.858177, 11.9248, 144.524, 311.184, 358.581, 7.92126195e-5], spin: [30, 60, 0, 839], skin: { tones: [[0.4, 0.2, 0.13], [0.62, 0.36, 0.25], [0.46, 0.26, 0.18]], relief: 900, craters: 0.8 }, note: 'Its year is eleven thousand of ours.' },
];

export const BODIES: ReadonlyMap<string, Body> = new Map(LIST.map((b) => [b.id, b]));
const known = new Map(BODIES); // and those of other stars, once something goes there (systems.ts)
export const learn = (b: Body) => void known.set(b.id, b);
export const body = (id: string) => known.get(id)!;

// ---------- where they are

const TILT = 23.43928 * RAD;
const [COS, SIN] = [Math.cos(TILT), Math.sin(TILT)];
/** From the ecliptic's axes to ours. */
const ecliptic = (x: number, y: number, z: number, out: Vector3) => out.set(x, y * SIN + z * COS, -(y * COS - z * SIN));

/** On an ellipse: a (m), e, and i, node, argument of the periapsis and mean anomaly (radians). */
function kepler(a: number, e: number, i: number, node: number, peri: number, m: number, out: Vector3): Vector3 {
  m = ((((m + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  let E = e > 0.7 ? Math.PI * Math.sign(m || 1) : m;
  for (let k = 0; k < 30; k++) {
    const d = (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-12) break;
  }
  const [x, y] = [a * (Math.cos(E) - e), a * Math.sqrt(1 - e * e) * Math.sin(E)];
  const [cw, sw, cn, sn, ci, si] = [Math.cos(peri), Math.sin(peri), Math.cos(node), Math.sin(node), Math.cos(i), Math.sin(i)];
  return ecliptic((cw * cn - sw * sn * ci) * x + (-sw * cn - cw * sn * ci) * y, (cw * sn + sw * cn * ci) * x + (-sw * sn + cw * cn * ci) * y, sw * si * x + cw * si * y, out);
}

/** The Moon from the Earth's middle: the Astronomical Almanac's short series, good to a third of a degree. */
function moon(t: number, out: Vector3): Vector3 {
  const T = t / DAY / 36525;
  const s = (a: number, b: number) => Math.sin((a + b * T) * RAD);
  const c = (a: number, b: number) => Math.cos((a + b * T) * RAD);
  const lon = 218.32 + 481267.881 * T + 6.29 * s(135, 477198.87) - 1.27 * s(259.3, -413335.36) + 0.66 * s(235.7, 890534.22) + 0.21 * s(269.9, 954397.74) - 0.19 * s(357.5, 35999.05) - 0.11 * s(186.5, 966404.03) - 1.397 * T;
  const lat = 5.13 * s(93.3, 483202.02) + 0.28 * s(228.2, 960400.89) - 0.28 * s(318.3, 6003.15) - 0.17 * s(217.6, -407332.21);
  const far = 6_378_140 / Math.sin((0.9508 + 0.0518 * c(135, 477198.87) + 0.0095 * c(259.3, -413335.36) + 0.0078 * c(235.7, 890534.22) + 0.0028 * c(269.9, 954397.74)) * RAD);
  const [cb, sb] = [Math.cos(lat * RAD), Math.sin(lat * RAD)];
  return ecliptic(far * cb * Math.cos(lon * RAD), far * cb * Math.sin(lon * RAD), far * sb, out);
}

const MOON = 1 / 82.3; // of the Earth and the Moon together: the pair goes round the Sun by its common middle
const near = new Vector3();
/** Where `b` is from the middle of what it goes round, `t` seconds after J2000. */
export function around(b: Body, t: number, out: Vector3): Vector3 {
  const p = PLANETS[b.id];
  if (p) {
    const T = t / DAY / 36525;
    const [a, e, i, L, w, n] = p[0].map((v, k) => v + p[1][k] * T);
    kepler(a * AU, e, i * RAD, n * RAD, (w - n) * RAD, (L - w) * RAD, out);
    return b.id === 'earth' ? out.addScaledVector(moon(t, near), -MOON) : out;
  }
  if (b.id === 'moon') return moon(t, out);
  if (!b.orbit) return out.set(0, 0, 0);
  const [a, e, i, node, peri, m, n] = b.orbit;
  if (b.level) {
    const [ra, dec] = known.get(b.of)!.spin!;
    const w = (m + (n * (t - EPOCH)) / DAY) * RAD;
    const [sr, cr, sd, cd] = [Math.sin(ra * RAD), Math.cos(ra * RAD), Math.sin(dec * RAD), Math.cos(dec * RAD)];
    // From where that equator comes up through ours, and a quarter of the way round from there.
    return out.set(-sr * Math.cos(w) - sd * cr * Math.sin(w), cd * Math.sin(w), -cr * Math.cos(w) + sd * sr * Math.sin(w)).multiplyScalar(a);
  }
  return kepler(a, e, i * RAD, node * RAD, peri * RAD, (m + (n * (t - EPOCH)) / DAY) * RAD, out);
}
const step = new Vector3();
/** Where `b` is from the Sun's middle. */
export function place(b: Body, t: number, out: Vector3): Vector3 {
  around(b, t, out);
  for (let o = known.get(b.of); o?.of; o = known.get(o.of)) out.add(around(o, t, step));
  return out;
}
const [before, after] = [new Vector3(), new Vector3()];
/** How fast `b` goes round what it goes round, m/s. */
export function speedOf(b: Body, t: number, out: Vector3): Vector3 {
  around(b, t - 30, before);
  return out.copy(around(b, t + 30, after)).sub(before).divideScalar(60);
}

const [X, Y, Z, M4] = [new Vector3(), new Vector3(), new Vector3(), new Matrix4()];
/** How `b` is turned: from its own frame to ours. */
export function turned(b: Body, t: number, out: Quaternion): Quaternion {
  if (b.spin) {
    const [ra, dec, w0, rate] = b.spin;
    Y.set(Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.sin(dec * RAD), -Math.cos(dec * RAD) * Math.sin(ra * RAD));
    // The prime meridian is W past where its equator comes up through ours.
    const node = Z.set(-Math.sin(ra * RAD), 0, -Math.cos(ra * RAD));
    const w = (((w0 + (rate * t) / DAY) % 360) + 360) % 360;
    X.copy(node).applyAxisAngle(Y, w * RAD);
  } else {
    around(b, t, X);
    speedOf(b, t, Y).cross(X).negate().normalize(); // up from its orbit
    X.negate().addScaledVector(Y, X.dot(Y)).normalize(); // and its face to what it goes round
  }
  return out.setFromRotationMatrix(M4.makeBasis(X, Y, Z.crossVectors(X, Y)));
}
/** How fast it turns, rad/s, about its own north. */
export const turning = (b: Body) => (b.spin ? b.spin[3] : b.id === 'moon' ? 13.17635815 : (b.orbit?.[6] ?? 0)) * (RAD / DAY);

/** Put a station where a ship that goes round will find it: `ahead` m along its way, in its plane. Its deck (its north) looks
 * away from the world and leans so that the Sun lights it from one side; the ships on it look to where the Sun stands.
 * ponytail: a real ship would take hours to catch it up. Here it is always the right moment to come. */
export function meet(b: Body, at: Vector3, vel: Vector3, t: number, ahead: number) {
  const flat = (v: Vector3) => [v.x, v.y * SIN - v.z * COS, v.y * COS + v.z * SIN]; // in the ecliptic's axes
  const a = b.orbit![0];
  const rate = Math.sqrt(known.get(b.of)!.gm / a ** 3);
  const [nx, ny, nz] = flat(at.clone().cross(vel).normalize());
  const [x, y, z] = flat(at.clone().normalize());
  const node = Math.atan2(nx, -ny);
  const [cn, sn] = [Math.cos(node), Math.sin(node)];
  const now = Math.atan2((cn * y - sn * x) * nz + z * Math.hypot(nx, ny), cn * x + sn * y); // round from the node
  b.orbit = [a, 0, Math.acos(nz) / RAD, node / RAD, 0, (now + ahead / a - rate * (t - EPOCH)) / RAD, (rate * DAY) / RAD];
  const up = around(b, t + 240, new Vector3()).normalize(); // about when the ship is there
  const sun = place(b, t, new Vector3()).normalize().negate();
  const lean = Math.max(-35, Math.min(50, up.angleTo(sun) / RAD - 45)) * RAD;
  const side = sun.addScaledVector(up, -sun.dot(up)).normalize();
  const pole = up.multiplyScalar(Math.cos(lean)).addScaledVector(side, Math.sin(lean));
  side.addScaledVector(pole, -side.dot(pole)).normalize(); // over the deck, to under the Sun
  const right = pole.clone().cross(side.applyAxisAngle(pole, 35 * RAD));
  const ra = Math.atan2(-pole.z, pole.x);
  const zero = new Vector3(-Math.sin(ra), 0, -Math.cos(ra));
  b.spin = [ra / RAD, Math.asin(pole.y) / RAD, Math.atan2(zero.clone().cross(right).dot(pole), zero.dot(right)) / RAD, 0];
}

/** In a body's own frame, the way up at a longitude and latitude (degrees). */
export const upAt = (lon: number, lat: number, out: Vector3) => out.set(Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.sin(lat * RAD), -Math.cos(lat * RAD) * Math.sin(lon * RAD));
export const lonLat = (up: Vector3): [number, number] => [Math.atan2(-up.z, up.x) / RAD, Math.asin(Math.max(-1, Math.min(1, up.y))) / RAD];

/** How far from `b` its pull outweighs what it goes round: what is nearer belongs to it. */
export function reach(b: Body, t: number): number {
  const o = known.get(b.of);
  if (o && b.hole) return (b.hole.from * 4 * b.gm) / 299_792_458 ** 2; // only as near as no engine can hold it off: it may weigh more than its star
  return o ? Math.max(b.built ? 3000 : b.level ? 20_000 : b.radius * 3, around(b, t, step).length() * (b.gm / o.gm) ** 0.4) : Infinity;
}

// ---------- air

/** Between the points of a table, on a straight line (or a straight line of its logarithm). */
function along(table: [number, number][], h: number, log: boolean): number {
  if (h <= table[0][0]) return table[0][1];
  for (let k = 1; k < table.length; k++) {
    const [[h0, a], [h1, b]] = [table[k - 1], table[k]];
    if (h <= h1) return log ? a * (b / a) ** ((h - h0) / (h1 - h0)) : a + ((b - a) * (h - h0)) / (h1 - h0);
  }
  return log ? 0 : table[table.length - 1][1];
}
/** kg/m³ of air `h` m up. */
export const density = (b: Body, h: number) => (b.air ? along(b.air.rho, h / 1000, true) : 0);
export const kelvin = (b: Body, h: number) => (b.air ? along(b.air.kelvin, h / 1000, false) : 3);
/** Pascals. */
export const pressure = (b: Body, h: number) => (b.air ? (density(b, h) * 8.314 * kelvin(b, h)) / (b.air.grams / 1000) : 0);
/** m/s. */
export const soundSpeed = (b: Body, h: number) => (b.air ? Math.sqrt((1.35 * 8.314 * kelvin(b, h)) / (b.air.grams / 1000)) : 300);
/** The layer of air at `h` m, or '' above them all. */
export const layerAt = (b: Body, h: number) => b.air?.layers.find(([, top]) => h / 1000 < top)?.[0] ?? '';
export const airTop = (b: Body) => (b.air ? b.air.rho[b.air.rho.length - 1][0] * 1000 : 0);

// ---------- rings

/** How much of what falls straight on Saturn's rings (or Uranus's) meets ice, `r` m from the middle: 0 to 1. */
export function iceAt(b: Body, r: number): number {
  if (b.id !== 'saturn') return 0;
  const km = r / 1000;
  return km < 74_600 ? 0 : km < 92_000 ? 0.12 : km < 117_580 ? 0.85 : km < 122_170 ? 0.12 : Math.abs(km - 133_589) < 162 ? 0 : km < 136_775 ? 0.45 : 0;
}
