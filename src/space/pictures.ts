// The worlds' pictures (public/space): each loaded once when first asked for, and turned from a flat map into a cube, which
// has no seam and no pinched poles.
import * as THREE from 'three/webgpu';
import { Fn, asin, atan, cos, float, mix, positionWorld, sin, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import type { Body } from './bodies.ts';
import { noise3 } from './noise3.ts';

/** Where a direction falls on a flat map of the world, 180° W at the left and the north at the top. */
export const flat = (d: THREE.Node<'vec3'>) => vec2(atan(d.z.negate(), d.x).div(2 * Math.PI).add(0.5), asin(d.y.clamp(-1, 1)).div(Math.PI).add(0.5));

export async function loadFlat(name: string, colour = true): Promise<THREE.Texture> {
  // As a bitmap the browser unpacks it on a thread of its own; an <img> it would unpack here, as it goes to the GPU: 0.1 s each.
  const image = await new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY' }).loadAsync(`/space/${name}.avif`);
  const t = new THREE.Texture(image);
  t.flipY = false; // it is
  t.needsUpdate = true;
  t.onUpdate = () => image.close(); // it is on the GPU
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
export async function loadHeights(name: string): Promise<Int16Array> {
  const r = await fetch(`/space/${name}.bin`);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return new Int16Array(await r.arrayBuffer());
}

const cubes = new Map<string, Promise<THREE.CubeTexture>>();
/** The picture `name` as a cube, by directions in the world's own frame. */
export function cubeOf(renderer: THREE.WebGPURenderer, name: string, colour = true): Promise<THREE.CubeTexture> {
  let p = cubes.get(name);
  if (!p) cubes.set(name, (p = loadFlat(name, colour).then((map) => {
    const image = map.image as { width: number };
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    const d = positionWorld.normalize();
    const cube = bake(renderer, texture(map, flat(d)).level(float(0)), image.width / 4, colour);
    map.dispose();
    return cube;
  })));
  return p;
}

/** Belts and storms for a giant nobody has a picture of, from its colours and its name. */
export function bandsOf(renderer: THREE.WebGPURenderer, b: Body): Promise<THREE.CubeTexture> {
  let p = cubes.get(b.id);
  if (p) return p;
  let n = 0;
  for (const c of b.id) n = (n * 31 + c.charCodeAt(0)) % 9973;
  const seed = n * 0.37;
  const colour = Fn(() => {
    const d = positionWorld.normalize().toVar();
    const lat = asin(d.y.clamp(-1, 1)).toVar();
    const lean = noise3(d.mul(7).add(seed)).mul(0.045).add(noise3(d.mul(21).add(seed)).mul(0.016));
    const y = lat.add(lean).toVar();
    const belts = noise3(vec3(seed, y.mul(4.2), 1)).mul(0.7).add(noise3(vec3(seed + 9, y.mul(12), 4)).mul(0.4)).add(noise3(vec3(seed, y.mul(33), 7)).mul(0.2)).toVar();
    const streaks = noise3(vec3(d.x.mul(5), y.mul(46).add(seed), d.z.mul(5))).toVar();
    const [low, high, steep] = b.skin.tones.map((c) => vec3(...c));
    const tone = mix(low, high, smoothstep(-0.45, 0.4, belts.add(streaks.mul(0.22)))).toVar();
    tone.assign(mix(tone, steep, smoothstep(0.12, 0.5, noise3(vec3(seed + 31, y.mul(6.5), 2)).add(streaks.mul(0.15))).mul(0.6)));
    for (let k = 0; k < 4; k++) {
      // Storms: ovals, each a slow whirl.
      const [lon, at] = [((n * (k + 3)) % 628) / 100, (((n * (k + 7)) % 200) / 100 - 1) * 0.75];
      const wide = 0.045 + (((n * (k + 1)) % 100) / 100) ** 2 * 0.12;
      const e = d.z.negate().mul(Math.cos(lon)).sub(d.x.mul(Math.sin(lon)));
      const inFront = smoothstep(0, 0.2, d.x.mul(Math.cos(lon)).sub(d.z.mul(Math.sin(lon))));
      const r = vec2(e.div(wide * 1.7), lat.sub(at).div(wide)).length().toVar();
      const whirl = noise3(vec3(r.mul(3), sin(r.mul(9)), cos(r.mul(7)).add(seed)));
      tone.assign(mix(tone, mix(k % 2 ? high : steep, high, whirl.add(0.5).clamp(0, 1).mul(0.5)), smoothstep(1.05, 0.8, r).mul(inFront).mul(0.85)));
    }
    return tone;
  })();
  p = Promise.resolve(bake(renderer, colour, 512, true));
  cubes.set(b.id, p);
  return p;
}
/** Let go of the pictures made for the worlds in `list`. */
export function forget(list: Iterable<Body>) {
  for (const b of list) {
    if (b.air?.haze.deck?.map !== 'bands') continue;
    void cubes.get(b.id)?.then((t) => t.dispose());
    cubes.delete(b.id);
  }
}

/** Bakes a colour of the direction (positionWorld, from the middle) into a cube `size` px a side. */
export function bake(renderer: THREE.WebGPURenderer, colour: THREE.Node, size: number, eightBit = false, also?: THREE.Object3D): THREE.CubeTexture {
  const target = new THREE.CubeRenderTarget(size, { type: eightBit ? THREE.UnsignedByteType : THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: eightBit ? THREE.SRGBColorSpace : THREE.NoColorSpace });
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false });
  m.colorNode = colour as never;
  const room = new THREE.Scene();
  const box = new THREE.Mesh(new THREE.BoxGeometry(200, 200, 200), m);
  room.add(box);
  if (also) room.add(also);
  const tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  new THREE.CubeCamera(0.1, 1000, target).update(renderer as never, room);
  renderer.toneMapping = tone;
  box.geometry.dispose();
  m.dispose();
  return target.texture as THREE.CubeTexture;
}
