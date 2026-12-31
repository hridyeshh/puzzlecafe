// A wormhole, seen as light goes through it. Its shape is the one in "Visualizing Interstellar's Wormhole" (James, von Tunzelmann,
// Franklin and Thorne 2015): a short throat with a soft lip, joining two flat skies. Every pixel near it follows its ray
// backward, down one side and perhaps out of the other, and looks there: in the picture itself where it can, else in a
// cube of all there is round the ship (stage.ts takes one on each side).
import * as THREE from 'three/webgpu';
import { Break, Fn, If, Loop, abs, atan, cos, cubeTexture, dot, float, int, normalize, select, sin, smoothstep, sqrt, texture, uniform, vec3 } from 'three/tsl';

type F = THREE.Node<'float'>;
type V3 = THREE.Node<'vec3'>;
/** The mouth, in units of its radius: half the length of the throat, and how soft its lip is. */
const THROAT = 0.01;
export const LIP = 0.0715;

/** The circle round the throat, `l` along it from its middle (in mouths): its radius, and how fast that grows. */
export function girth(l: number): [number, number] {
  const x = (2 * Math.max(0, Math.abs(l) - THROAT)) / (Math.PI * LIP);
  return [1 + LIP * (x * Math.atan(x) - 0.5 * Math.log(1 + x * x)), (2 / Math.PI) * Math.atan(x) * Math.sign(l)];
}
/** Follow a ray from `l` out, `angle` off the line to the throat: which side it leaves by (1: this one), and which way it then goes, turned from the line through the eye. */
export function follow(l: number, angle: number, steps = 400): { side: number; way: number } {
  let [p, turn] = [-Math.cos(angle), 0];
  const b = girth(l)[0] * Math.sin(angle);
  for (let k = 0; k < steps; k++) {
    const [r, dr] = girth(l);
    const h = pace(l, r) * (STEPS / steps);
    p += (h / 2) * ((b * b * dr) / r ** 3);
    l += (h / 2) * p;
    const m = girth(l)[0];
    turn += (h * b) / (m * m);
    l += (h / 2) * p;
    const [r2, dr2] = girth(l);
    p += (h / 2) * ((b * b * dr2) / r2 ** 3);
    if (Math.abs(l) > 9 && p * l > 0) break;
  }
  return { side: l > 0 ? 1 : -1, way: turn + Math.atan2(b / girth(l)[0], Math.abs(p)) };
}
const STEPS = 56;
const pace = (l: number, r: number) => Math.min(0.2 * r, 0.42 * LIP + 0.34 * Math.max(0, Math.abs(l) - THROAT));

export function createMouth() {
  const blank = new THREE.CubeTexture();
  const U = {
    from: uniform(new THREE.Vector3(0, 0, 1)), // the way from the throat to the eye
    l: uniform(6), // how far off it is, in mouths
    size: uniform(1), // how wide it has opened, of its mouth
    across: uniform(new THREE.Matrix3()), // from this side's axes to the other's
  };
  const [here, there] = [cubeTexture(blank), cubeTexture(blank)];
  /** `dir`: a pixel's ray; `scene`: the picture; `spot`: where in it a way lies, and (z) whether it is in it at all. */
  const node = (dir: V3, scene: THREE.Texture, uv: THREE.Node<'vec2'>, spot: (d: V3) => V3): V3 =>
    Fn(() => {
      const n = U.from;
      const cosine = dot(dir, n).negate().toVar();
      const side = normalize(dir.add(n.mul(cosine)).add(1e-6)).toVar();
      const sine = sqrt(cosine.mul(cosine).oneMinus().max(0)).toVar();
      const rOf = (l: F) => {
        const x = abs(l).sub(THROAT).max(0).mul(2 / (Math.PI * LIP)).toVar();
        const t = atan(x).toVar();
        return { r: x.mul(t).sub(x.mul(x).add(1).log().mul(0.5)).mul(LIP).add(1).toVar(), dr: t.mul(2 / Math.PI).mul(l.sign()).toVar() };
      };
      const l = U.l.div(U.size).toVar();
      const b = rOf(l).r.mul(sine).toVar();
      const p = cosine.negate().toVar();
      const turn = float(0).toVar();
      const b2 = b.mul(b).toVar();
      Loop({ start: int(0), end: int(STEPS), type: 'int', condition: '<' }, () => {
        const { r, dr } = rOf(l);
        const h = r.mul(0.2).min(abs(l).sub(THROAT).max(0).mul(0.34).add(0.42 * LIP)).toVar();
        p.addAssign(h.mul(0.5).mul(b2).mul(dr).div(r.mul(r).mul(r)));
        l.addAssign(h.mul(0.5).mul(p));
        const m = rOf(l).r;
        turn.addAssign(h.mul(b).div(m.mul(m)));
        l.addAssign(h.mul(0.5).mul(p));
        const e = rOf(l);
        p.addAssign(h.mul(0.5).mul(b2).mul(e.dr).div(e.r.mul(e.r).mul(e.r)));
        If(abs(l).greaterThan(9).and(p.mul(l).greaterThan(0)), () => {
          Break();
        });
      });
      const way = turn.add(atan(b.div(rOf(l).r), abs(p))).toVar();
      const through = l.lessThan(0).toVar();
      const out = select(through, n.mul(cos(way).negate()), n.mul(cos(way))).add(side.mul(sin(way))).toVar();
      const seen = spot(out as unknown as V3).toVar();
      const far = there.sample(U.across.mul(out)).rgb;
      const near = select(seen.z.greaterThan(0.5), texture(scene, seen.xy).level(float(0)).rgb, here.sample(out).rgb);
      // Where nothing is bent any more, leave the picture as it is.
      const bent = smoothstep(9.5, 7.5, b);
      // The machine that holds it open shows only here, at the lip, and only while it opens.
      const lip = vec3(0.3, 0.42, 1).mul(smoothstep(0.05, 0, b.sub(1).abs())).mul(U.size.oneMinus().mul(2.4).add(0.05)).mul(cosine.greaterThan(0).select(float(1), float(0)));
      const c = select(through, far, near);
      return vec3(texture(scene, uv).level(float(0)).rgb.mul(bent.oneMinus()).add(c.mul(bent)).add(lip));
    })() as unknown as V3;
  return { U, node, here, there };
}
