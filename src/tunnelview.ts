// The inside of the mountain tunnels (world/earthworks.ts): concrete, a painted kerb, the road, and the sodium lamps'
// light on them all, worked out in the shader, so a tunnel costs no lights. What the sun and the sky give it fades out
// a few metres in from a portal.
import * as THREE from 'three/webgpu';
import { Fn, If, attribute, color, exp, float, fract, fwidth, max, mix, positionWorld, select, smoothstep, step, uniform, vec2, vec3 } from 'three/tsl';
import { ASPHALT, type Plane, SCREE, readGround } from './groundmaps.ts';
import { GRAVEL } from './terrain.ts';
import { snowCover, winter } from './weather.ts';
import { LAMPS, type Lining } from './world/earthworks.ts';

/** 0–1: how far in a tunnel the camera is, for the daylight there. */
export const indoors = uniform(0);
export const SODIUM = new THREE.Color(0xffa24a);

const lining = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
{
  const at = attribute('at', 'vec4'); // m along, across, up, and in from the portal
  const face = attribute('face', 'vec4'); // the normal across and up, the part (earthworks.ts), and half the tunnel's width
  const day = exp(at.w.max(0).div(-7));
  const [floor, kerb] = [step(face.z, 0.5), step(0.5, face.z).mul(step(face.z, 1.5))];
  const rel = fract(at.x.div(LAMPS)).sub(0.5).mul(LAMPS).toVar(); // m along from the nearest pair of lamps
  const inside = step(face.z, 2.5); // not a gallery's outside
  const lamp = step(1.5, face.z).mul(inside).mul(smoothstep(0.75, 0.7, rel.abs())).mul(smoothstep(0.17, 0.14, at.z.sub(4.1).abs()));
  const concrete = Fn(() => {
    const [m, across, up] = [at.x, at.y, at.z];
    const uv = vec2(m, select(face.x.abs().greaterThan(face.y.abs()), up, across)).toVar();
    const plane: Plane = { uv, dx: uv.dFdx().toVar(), dy: uv.dFdy().toVar() };
    const [aa, am] = [fwidth(across).toVar(), fwidth(m).toVar()];
    const grain = readGround(ASPHALT, plane, 2).x.toVar();
    const drawn = vec2(0.6, 0.07); // out down the walls
    const stain = readGround(SCREE, { uv: plane.uv.mul(drawn), dx: plane.dx.mul(drawn), dy: plane.dy.mul(drawn) }).x.toVar();
    const out = vec3(0).toVar();
    If(floor.greaterThan(0.5), () => {
      // The road as it is outside, but dry and dusty, its centre line whole: nobody overtakes in here.
      const line = smoothstep(aa.add(0.06), aa.negate().add(0.06), across.abs());
      const edge = smoothstep(aa.add(0.06), aa.negate().add(0.06), across.abs().sub(face.w.sub(1.85)).abs());
      out.assign(mix(color(0x565350).mul(grain.mul(0.5).add(0.45)), color(0xe9e6dc).mul(0.8), line.max(edge)));
    }).Else(() => {
      // Panels cast 8 m at a time, sooty over the crown and streaked by water; whitewashed to shoulder height.
      const joint = smoothstep(am.add(0.03), 0.02, fract(m.div(8)).sub(0.5).abs().sub(0.5).abs().mul(8)).mul(0.45);
      const soot = smoothstep(2.4, 6.5, up).mul(0.45);
      const streak = smoothstep(0.7, 1.9, stain).mul(0.32);
      const bare = color(0x8d887e).mul(grain.mul(0.25).add(0.75)).mul(soot.add(streak).add(joint).oneMinus().max(0.12));
      const wash = smoothstep(0.03, -0.03, up.sub(1.5)).mul(kerb.oneMinus());
      out.assign(mix(bare, color(0xd9d3c4).mul(grain.mul(0.15).add(0.85)).mul(streak.add(joint).oneMinus()), wash));
      // The kerb's face in black and yellow.
      const front = kerb.mul(step(0.5, face.x.abs()));
      out.assign(mix(out, mix(color(0x15130f), color(0xe0a516), smoothstep(-0.02, 0.02, fract(m.div(2)).sub(0.5))), front));
      // A gallery's roof: stones come down off the mountain, and the snow that lies about it.
      const over = step(2.5, face.z).mul(step(0.5, face.y));
      const lying = max(snowCover, winter).max(smoothstep(405, 455, positionWorld.y)).mul(smoothstep(0.35, 0.75, grain.mul(0.4).add(across.abs().mul(0.05))));
      out.assign(mix(out, mix(vec3(GRAVEL[0], GRAVEL[1], GRAVEL[2]).mul(stain.mul(0.7).add(0.4)), vec3(0.86, 0.88, 0.92), lying), over));
    });
    return out;
  })().toVar();
  // The lamps, at the foot of the vault on both sides: how the three nearest on either side light what faces them.
  const lit = Fn(() => {
    const sum = float(0.16).toVar(); // what comes off the walls
    for (const side of [-1, 1]) {
      for (const j of [-1, 0, 1]) {
        const to = vec3(rel.negate().add(j * LAMPS), face.w.sub(0.6).mul(side).sub(at.y), float(4.1).sub(at.z)).toVar();
        const far = to.dot(to).add(1.2).toVar();
        sum.addAssign(to.y.mul(face.x).add(to.z.mul(face.y)).max(0).div(far.mul(far.sqrt())).mul(15));
      }
    }
    return sum;
  })();
  lining.colorNode = concrete.mul(day);
  lining.emissiveNode = mix(concrete.mul(lit).mul(color(SODIUM)).mul(inside), color(0xffc27a).mul(4), lamp);
}

/** The inside of a tile's tunnels. It keeps the sun off the car in there. */
export function liningMesh(l: Lining): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(l.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(l.normal, 3));
  g.setAttribute('at', new THREE.BufferAttribute(l.at, 4));
  g.setAttribute('face', new THREE.BufferAttribute(l.face, 4));
  const mesh = new THREE.Mesh(g, lining);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
/** A scrap of it, for compiling its shader before any streams in. */
export const liningSample = () => liningMesh({ position: new Float32Array(9), normal: new Float32Array(9).fill(0.6), at: new Float32Array(12), face: new Float32Array(12) });
