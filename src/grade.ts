// Colour grading by place, hour and weather: an ASC CDL (slope, offset, power, saturation) after tone mapping, easing from
// one look to the next. The base look is the concept art's: warm highlights, cool lifted shadows, a little more colour.
// The day sky is painted for that one (daylight.ts), so the others stay close to it.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { night } from './daylight.ts';
import { cover, mist, snowCover, wet } from './weather.ts';
import type { Biome } from './world/places.ts';

type Rgb = [number, number, number];
interface Look { slope: Rgb; offset: Rgb; power: Rgb; saturation: number }
const BASE: Look = { slope: [1.04, 1, 0.95], offset: [0.002, 0.004, 0.008], power: [1, 1, 1], saturation: 1.1 };
/** What each place does to the base look, and the hour and the weather after it: factors, and offsets to add. */
const of = (slope: Rgb, offset: Rgb, power: Rgb, saturation: number): Look => ({ slope, offset, power, saturation });
const PLACE: Partial<Record<Biome | 'city', Look>> = {
  desert: of([1.03, 1, 0.94], [0.004, 0.001, -0.002], [1, 1.01, 1.04], 1.06), // sun-bleached, red in the shade
  rainforest: of([0.98, 1.02, 0.96], [0, 0.003, 0.002], [1.04, 1, 1.03], 1.07), // green to the bottom of the shade
  mountains: of([0.98, 1, 1.03], [-0.002, 0, 0.003], [1.04, 1.03, 1.01], 0.98), // thin, crisp and cool
  city: of([1.02, 1, 1], [0.001, 0.002, 0.006], [1.03, 1.03, 1], 1.1), // neon and sodium over teal shade
};
const GOLDEN = of([1.03, 1, 0.96], [0.003, 0.001, 0.003], [1, 1.01, 1.02], 1.04);
const BLUE = of([0.95, 0.98, 1.05], [0, 0.002, 0.007], [1.02, 1, 0.98], 1.02);
const GREY = of([0.97, 1, 1.02], [0.001, 0.002, 0.003], [1.02, 1.02, 1.01], 0.86);
const WHITE = of([0.99, 1, 1.03], [0, 0.001, 0.004], [1.02, 1.01, 1], 0.96);

const slope = uniform(new THREE.Vector3(...BASE.slope));
const offset = uniform(new THREE.Vector3(...BASE.offset));
const power = uniform(new THREE.Vector3(...BASE.power));
const saturation = uniform(BASE.saturation);
export const tone = { slope, offset, power, saturation };

const [s, o, p] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
let sat = 1;
function lay({ slope: a, offset: b, power: c, saturation: d }: Look, k: number) {
  s.set(s.x * (1 + (a[0] - 1) * k), s.y * (1 + (a[1] - 1) * k), s.z * (1 + (a[2] - 1) * k));
  o.set(o.x + b[0] * k, o.y + b[1] * k, o.z + b[2] * k);
  p.set(p.x * (1 + (c[0] - 1) * k), p.y * (1 + (c[1] - 1) * k), p.z * (1 + (c[2] - 1) * k));
  sat *= 1 + (d - 1) * k;
}

/** Ease toward the look of where the car is, `dt` s on (Infinity: at once); `low`: 1 with the sun near the horizon. */
export function regrade(dt: number, place: Biome | 'city', low: number) {
  s.set(...BASE.slope);
  o.set(...BASE.offset);
  p.set(...BASE.power);
  sat = BASE.saturation;
  const here = PLACE[place];
  if (here) lay(here, 1);
  const dark = night.value;
  lay(GOLDEN, low * (1 - dark) * (1 - cover.value));
  lay(BLUE, dark * (place === 'city' ? 0.4 : 1));
  lay(GREY, Math.min(1, 0.6 * wet.value + 0.5 * mist.value + 0.25 * cover.value) * (1 - 0.6 * dark));
  lay(WHITE, snowCover.value * 0.7);
  const k = 1 - Math.exp(-dt / 2.5);
  slope.value.lerp(s, k);
  offset.value.lerp(o, k);
  power.value.lerp(p, k);
  saturation.value += (sat - saturation.value) * k;
}
