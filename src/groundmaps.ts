// The ground's PBR textures (CC0; sources, and how each is packed, in art-src/ground): grass, straw, sand, rock, asphalt,
// leaf litter, moss, scree, river pebbles, mud, snow and banded rock, as the layers of one texture array. One read of a
// layer gives its detail (its lightness, with the shade in its hollows, over its own mean), its relief (the normal's x and
// y) and its roughness. Detail carries no hue: the land's own colours do, or a layer's mean colour (`COLOURS`), warmed a
// little as it gets lighter, as the map's own hue was. So any number of layers costs a pixel only the ones it shows.
import * as THREE from 'three/webgpu';
import { float, int, texture, uniformArray, vec3, vec4 } from 'three/tsl';

export const GRASS = 0;
export const STRAW = 1;
export const SAND = 2;
export const ROCK = 3;
export const ASPHALT = 4;
export const LITTER = 5;
export const MOSS = 6;
export const SCREE = 7;
export const PEBBLES = 8;
export const MUD = 9;
export const SNOW = 10;
export const STRATA = 11;
/**
 * Per layer: its file, how often it repeats (m; a power of two, so it lines up across the floating origin's jumps, which
 * are whole 256 m chunks), its mean colour (linear) and how its hue shifts with its lightness: pack.py prints the last two.
 */
const LAYERS: [name: string, size: number, colour: number[], warm: number[]][] = [
  ['grass', 4, [0.127, 0.161, 0.034], [-0.01, 0, 0.06]],
  ['straw', 4, [0.158, 0.119, 0.049], [0.09, -0.05, 0.36]],
  ['sand', 8, [0.227, 0.174, 0.11], [-0.08, 0.02, 0.21]],
  ['rock', 8, [0.232, 0.145, 0.084], [-0.08, 0.03, 0.07]],
  ['asphalt', 4, [0.112, 0.11, 0.098], [0, 0, 0.02]],
  ['litter', 4, [0.198, 0.118, 0.046], [-0.07, 0.03, 0.22]],
  ['moss', 4, [0.292, 0.248, 0.12], [0.04, -0.03, 0.4]],
  ['scree', 4, [0.197, 0.156, 0.11], [-0.03, 0.01, 0.09]],
  ['pebbles', 4, [0.232, 0.195, 0.155], [-0.02, 0.01, 0.01]],
  ['mud', 4, [0.079, 0.062, 0.041], [-0.02, 0, 0.04]],
  ['snow', 8, [0.379, 0.379, 0.389], [0, 0.01, -0.07]],
  ['strata', 16, [0.213, 0.092, 0.034], [-0.05, 0.03, 0.06]],
];
const COUNT = LAYERS.length;

let side = 0; // px a layer's side
const array = new THREE.DataArrayTexture(new Uint8Array(4 * COUNT).fill(128), 1, 1, COUNT); // plain, until they are in
array.wrapS = array.wrapT = THREE.RepeatWrapping;
array.minFilter = THREE.LinearMipmapLinearFilter;
array.magFilter = THREE.LinearFilter;
array.generateMipmaps = true;
array.anisotropy = 8;

/** Load the layers, `size` px a side (1024 is what the files hold). A layer that fails to load stays plain. */
export async function loadGround(size: number) {
  side = size;
  const data = new Uint8Array(side * side * 4 * COUNT).fill(128);
  await Promise.all(LAYERS.map(async ([name], layer) => {
    const blob = await (await fetch(`/ground/${name}.avif`)).blob();
    const image = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const g = new OffscreenCanvas(side, side * 1.5).getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(image, 0, 0, side, side * 1.5);
    image.close();
    const px = g.getImageData(0, 0, side, side * 1.5).data;
    const half = side / 2;
    for (let y = 0; y < side; y++) {
      let to = (layer * side + (side - 1 - y)) * side * 4; // bottom row first, so v runs up the picture as its normals do
      let from = y * side * 4;
      const rough = (side + (y >> 1)) * side * 4; // the roughness, half the size, below
      for (let x = 0; x < side; x++, to += 4, from += 4) {
        data[to] = px[from];
        data[to + 1] = px[from + 1];
        data[to + 2] = px[from + 2];
        data[to + 3] = px[rough + Math.min(half - 1, x >> 1) * 4];
      }
    }
  }).map((p) => p.catch((e) => console.warn('ground texture', e))));
  array.dispose();
  array.image = { data, width: side, height: side, depth: COUNT };
  array.needsUpdate = true;
}

/** Where a texture is read: coordinates in metres, and their screen derivatives taken where every pixel runs them, so a
 * texture can be read inside a branch only some pixels take (WGSL allows only reads with given derivatives there). */
export interface Plane {
  uv: THREE.Node<'vec2'>;
  dx: THREE.Node<'vec2'>;
  dy: THREE.Node<'vec2'>;
}
const SIZES = uniformArray<'float'>(LAYERS.map((l) => l[1]), 'float');
const HUES = uniformArray<'vec3'>(LAYERS.map((l) => new THREE.Vector3(...l[2])), 'vec3');
const WARMTH = uniformArray<'vec3'>(LAYERS.map((l) => new THREE.Vector3(...l[3])), 'vec3');

/** Layer `layer` (a number, or a node picking one) at plane c: x its detail (1: its mean), y and z its slope (−1 to 1),
 * w its roughness. `scale` reads it larger. */
export function readGround(layer: number | THREE.Node<'int'>, c: Plane, scale: number | THREE.Node<'float'> = 1): THREE.Node<'vec4'> {
  const size = (typeof layer === 'number' ? float(LAYERS[layer][1]) : SIZES.element(layer)).mul(scale);
  const v = texture(array, c.uv.div(size)).depth(typeof layer === 'number' ? int(layer) : layer).grad(c.dx.div(size), c.dy.div(size));
  return vec4(v.r.mul(2), v.gb.mul(2).sub(1), v.a);
}
/** A layer's own colour at detail d, and the hue shift alone, for ground whose colour is the land's. */
export const ownColour = (layer: number | THREE.Node<'int'>) => (typeof layer === 'number' ? vec3(...(LAYERS[layer][2] as [number, number, number])) : HUES.element(layer));
export const warmth = (layer: number | THREE.Node<'int'>, d: THREE.Node<'float'>) =>
  (typeof layer === 'number' ? vec3(...(LAYERS[layer][3] as [number, number, number])) : WARMTH.element(layer)).mul(d.sub(1)).add(1);
