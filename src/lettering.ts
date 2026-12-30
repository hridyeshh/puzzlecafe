// The words painted on the world's boards, stones, lorries and gates (world/things.ts says what and where): every letter
// of them a quad read from one picture of the alphabet, all in one draw.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, mix, normalLocal, positionLocal, sin, smoothstep, step, texture, varying, vec2, vec3 } from 'three/tsl';
import { night } from './daylight.ts';
import type { Words } from './world/things.ts';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-.&';
const [WIDE, HIGH] = [1024, 512]; // px of the picture
const FONT = 72; // px
const [ABOVE, BELOW] = [62, 24]; // px of a letter's cell over and under the line it stands on
const EDGE = 5; // px left empty on either side of a letter, so its mipmaps do not bleed
const SPACE = FONT * 0.3; // px

interface Letter {
  u: number;
  v: number; // the cell's lower left corner in the picture, 0–1
  wide: number; // px the letter takes on the line
}
/** The alphabet's picture, and where each letter is in it; `tall`: px a capital stands. */
function draw() {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [WIDE, HIGH];
  const g = canvas.getContext('2d')!;
  g.font = `700 ${FONT}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  g.fillStyle = '#fff';
  const letters = new Map<string, Letter>();
  let [x, y] = [0, 0];
  for (const ch of LETTERS) {
    const wide = g.measureText(ch).width;
    if (x + wide + 2 * EDGE > WIDE) [x, y] = [0, y + ABOVE + BELOW];
    g.fillText(ch, x + EDGE, y + ABOVE);
    letters.set(ch, { u: x / WIDE, v: 1 - (y + ABOVE + BELOW) / HIGH, wide });
    x += Math.ceil(wide) + 2 * EDGE;
  }
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 8;
  return { map, letters, tall: g.measureText('H').actualBoundingBoxAscent };
}

const material = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.7 });
material.polygonOffset = true; // it lies on its board
material.polygonOffsetFactor = material.polygonOffsetUnits = -4;
const picture = texture(new THREE.Texture());
{
  const at = attribute('iAt', 'vec4'); // x, y, z, yaw
  const box = attribute('iBox', 'vec4'); // m from the words' middle to its left edge and its foot; its width and height
  const cell = attribute('iCell', 'vec4'); // its lower left corner in the picture, its width there, and the ink: 0 black, 1 white, 2 yellow
  const [c, s] = [cos(at.w), sin(at.w)];
  material.positionNode = Fn(() => {
    normalLocal.assign(vec3(s, 0, c));
    const x = box.x.add(positionLocal.x.mul(box.z));
    return vec3(x.mul(c), box.y.add(positionLocal.y.mul(box.w)), x.mul(s).negate()).add(at.xyz);
  })();
  const ink = varying(cell.w);
  const hue = mix(mix(vec3(0.012, 0.011, 0.01), vec3(0.85, 0.82, 0.74), step(0.5, ink)), vec3(0.86, 0.56, 0.05), step(1.5, ink));
  material.colorNode = hue;
  const mask = picture.sample(varying(cell.xy.add(attribute('position', 'vec3').xy.mul(vec2(cell.z, (ABOVE + BELOW) / HIGH))))).a;
  material.opacityNode = smoothstep(0.2, 0.7, mask);
  material.emissiveNode = hue.mul(night.mul(0.35)).mul(step(0.5, ink));
}

/** All the letters in one draw, `room` of them at most. */
function batch(room: number) {
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0);
  geometry.setIndex(quad.index);
  for (const name of ['position', 'normal']) geometry.setAttribute(name, quad.getAttribute(name));
  for (const name of ['iAt', 'iBox', 'iCell']) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage));
  geometry.instanceCount = 0;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = mesh.visible = false;
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  mesh.name = 'lettering';
  return { geometry, mesh, room };
}

/** Every loaded tile's words, drawn about `origin` (the floating origin's world place). */
export function createLettering(scene: THREE.Scene, origin: { x: number; z: number }) {
  const { map, letters, tall } = draw();
  picture.value = map;
  const tiles = new Map<string, Words[]>();
  let stale = false;
  let made = batch(512);
  scene.add(made.mesh);
  function write() {
    const all = [...tiles.values()].flat();
    const count = all.reduce((n, w) => n + w.text.length, 0);
    if (count > made.room) {
      made.mesh.removeFromParent();
      made.geometry.dispose();
      made = batch(2 ** Math.ceil(Math.log2(count)));
      scene.add(made.mesh);
    }
    const [at, box, cell] = ['iAt', 'iBox', 'iCell'].map((name) => made.geometry.getAttribute(name) as THREE.InstancedBufferAttribute);
    let n = 0;
    for (const w of all) {
      const shown = [...w.text].map((ch) => letters.get(ch)); // a space, or a letter the picture does not have, is a gap
      const long = shown.reduce((sum, l) => sum + (l?.wide ?? SPACE), 0); // px
      const m = Math.min(w.size / tall, w.room / long); // m a px
      let x = -long / 2;
      for (const l of shown) {
        if (l) {
          at.array.set([w.x - origin.x, w.y, w.z - origin.z, w.yaw], n * 4);
          box.array.set([(x - EDGE) * m, (-tall / 2 - BELOW) * m, (l.wide + 2 * EDGE) * m, (ABOVE + BELOW) * m], n * 4);
          cell.array.set([l.u, l.v, (l.wide + 2 * EDGE) / WIDE, w.ink === 'black' ? 0 : w.ink === 'white' ? 1 : 2], n * 4);
          n++;
        }
        x += l?.wide ?? SPACE;
      }
    }
    for (const a of [at, box, cell]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * 4);
      a.needsUpdate = n > 0;
    }
    made.geometry.instanceCount = n;
    made.mesh.visible = n > 0;
  }
  return {
    set(key: string, words: Words[]) {
      tiles.set(key, words);
      stale = true;
    },
    remove(key: string) {
      if (tiles.delete(key)) stale = true;
    },
    /** The origin moved. */
    shift: () => void (stale = true),
    update() {
      if (stale) write();
      stale = false;
    },
    /** For the warm-up: drawn (or not) whether or not there are any words. */
    warm(on: boolean) {
      made.mesh.visible = on || made.geometry.instanceCount > 0;
    },
  };
}
