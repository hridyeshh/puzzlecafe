// Draws what people have put along the country's roads and about its villages (world/things.ts places it, pieces.ts
// shapes it): one material for every kind, and one draw for each kind however many tiles it stands in.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Fn, If, abs, attribute, cameraPosition, cameraViewMatrix, cameraWorldMatrix, color, cos, float, floor, fract, fwidth, hash, int, max, mix, normalLocal, normalWorldGeometry, property, select, sin, smoothstep, step, time, uniform, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { night } from './daylight.ts';
import { readGround } from './groundmaps.ts';
import { mirrorable } from './mirror.ts';
import { noise2 } from './noise.ts';
import { type Sent, isMade, learnPiece, pieceOf } from './pieces.ts';
import { AFLOAT, BRICK, CAR, CLAD, CLOTH, COLOURS, FINS, GLASS, HIDE, JAALI, PAINT, PANE, PANELS, PLANK, RIBBON, SCREEN, SOLAR, STOREY, SUNLIT, TIN, VAST, WATER, WEAVE } from './shape.ts';
import { THING } from './tile.ts';
import { cover, mist, snowCover, wet, winter } from './weather.ts';
import { LAUNCH_KINDS } from './world/launch.ts';
import { COURSE, KINDS, type Kind } from './world/things.ts';

type Float = THREE.Node<'float'>;
type Vec3 = THREE.Node<'vec3'>;

const LAMPLIGHT = vec3(1.25, 0.78, 0.36);

const adding = () => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
// The pools of light the lamps throw on the ground: discs added to it after dark, brightest under the lamp.
const poolMaterial = adding();
poolMaterial.polygonOffset = true;
poolMaterial.polygonOffsetFactor = poolMaterial.polygonOffsetUnits = -4;
{
  const at = attribute('iAt', 'vec4'); // x, y, z, how strong
  const p = attribute('position', 'vec3');
  poolMaterial.positionNode = p.mul(attribute('iOwn', 'vec4').x).add(at.xyz);
  const fall = varying(p.xz).length().oneMinus().max(0).toVar();
  poolMaterial.colorNode = LAMPLIGHT.mul(fall.mul(fall)).mul(varying(at.w)).mul(night.mul(0.09));
}

// The lights seen from miles off, over the fog: a mast's red ones blinking, a lighthouse's flashing as its beams go round.
const glowMaterial = adding();
const beamMaterial = adding();
glowMaterial.fog = beamMaterial.fog = false;
beamMaterial.side = THREE.DoubleSide;
{
  const at = attribute('iAt', 'vec4'); // x, y, z, size
  const own = attribute('iOwn', 'vec4'); // its colour, and when in its round it starts; 10 more for one that sweeps
  const p = attribute('position', 'vec3');
  const sweeps = step(5, own.w);
  const heading = time.mul(0.5).add(own.w);
  const to = cameraPosition.sub(at.xyz);
  const away = to.length().toVar();
  // At least a few pixels wide however far off, and drawn a little nearer than it is, out of the lamp's own glass.
  const wide = max(at.w, away.mul(0.0045));
  glowMaterial.positionNode = at.xyz.add(to.div(away).mul(at.w.mul(0.4).min(away.mul(0.5)))).add(cameraWorldMatrix.mul(vec4(p.xy.mul(wide), 0, 0)).xyz);
  const flash = abs(vec2(sin(heading), cos(heading)).dot(to.xz.normalize())).pow(160).mul(1.6).add(0.12);
  const blink = smoothstep(0.5, 0.56, fract(time.mul(0.55).add(own.w))).mul(smoothstep(1, 0.9, fract(time.mul(0.55).add(own.w))));
  const fall = varying(p.xy).length().oneMinus().max(0).toVar();
  glowMaterial.colorNode = varying(own.xyz.mul(mix(blink, flash, sweeps))).mul(fall.pow(3).mul(5).add(fall.mul(fall).mul(0.3))).mul(night.mul(0.94).add(0.06));

  const [c, s] = [cos(heading), sin(heading)];
  const round = (v: Vec3) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
  const LONG = 420;
  const place = round(p.mul(vec3(17, 17, LONG))).add(at.xyz);
  beamMaterial.positionNode = place;
  const edge = varying(round(attribute('normal', 'vec3'))).normalize().dot(varying(cameraPosition.sub(place)).normalize()).abs();
  const out = varying(abs(p.z));
  beamMaterial.colorNode = varying(own.xyz).mul(edge.mul(edge)).mul(out.oneMinus().max(0).pow(2)).mul(night.mul(mist.mul(0.2).add(wet.mul(0.08)).add(0.055)));
}

// Smoke from a chimney and steam from a kettle: puffs that rise, drift with the wind, widen and thin out.
const smokeMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
{
  const at = attribute('iAt', 'vec4'); // x, y, z, how wide its chimney is
  const own = attribute('iOwn', 'vec4'); // where in its life it is, how much smoke, a number of its own
  const p = attribute('position', 'vec3');
  const life = fract(time.mul(0.045).add(own.x)).toVar();
  const size = at.w.mul(life.mul(5.5).add(0.7));
  const lift = vec3(life.pow(1.5).mul(9), life.mul(life.mul(-0.45).add(1)).mul(12), life.pow(1.4).mul(5)).mul(at.w.add(0.35));
  smokeMaterial.positionNode = at.xyz.add(lift).add(cameraWorldMatrix.mul(vec4(p.xy.mul(size), 0, 0)).xyz);
  const spot = varying(p.xy);
  const billow = noise2(spot.mul(1.1).add(varying(own.z.mul(9))).add(vec2(0, time.mul(-0.1)))).mul(0.5).add(0.75);
  smokeMaterial.colorNode = mix(vec3(0.62, 0.6, 0.57), vec3(0.02, 0.021, 0.026), night);
  smokeMaterial.opacityNode = smoothstep(1, 0.15, spot.length()).mul(billow).mul(varying(smoothstep(0, 0.07, life).mul(life.oneMinus().pow(1.6)).mul(own.y))).clamp(0, 1);
}
const PUFFS = 9; // of smoke from each chimney, one after another

/** Where a ship is by now, from its place, and which way it heads (sine and cosine): round a long ellipse (`shipOf` in
 * world/things.ts), slowing as it turns; at anchor it swings a little. `own`: its yaw, its number, and in w half its course (100 m; below 0: made fast). */
function voyage(own: THREE.Node<'vec4'>) {
  const long = own.w.max(0).mul(100);
  const round = time.mul(3.6).div(long.max(100)).add(own.y.mul(Math.PI * 2));
  const [u, v] = [cos(round), sin(round)];
  const [s, c] = [sin(own.x), cos(own.x)];
  const over = (a: Float, b: Float) => vec2(a.mul(s).add(b.mul(c)), a.mul(c).sub(b.mul(s)));
  const moored = own.x.add(sin(time.mul(0.05).add(own.y.mul(40))).mul(0.14).mul(step(-0.001, own.w)));
  const heading = mix(vec2(sin(moored), cos(moored)), over(v.negate(), u.mul(COURSE)).normalize(), step(0.01, own.w));
  return { off: over(u, v.mul(COURSE)).mul(long), sin: heading.x, cos: heading.y };
}
// A ship's lights, going with it: small and steady, a few pixels wide however far off.
const lanternMaterial = adding();
lanternMaterial.fog = false;
{
  const at = attribute('iAt', 'vec4'); // the ship's place, its light's height over the water, and its size
  const own = attribute('iOwn', 'vec4'); // as the ship's own; z: how far forward of its middle it hangs
  const p = attribute('position', 'vec3');
  const { off, sin: s, cos: c } = voyage(own);
  const place = at.xyz.add(vec3(off.x.add(s.mul(own.z)), 0, off.y.add(c.mul(own.z)))).toVar();
  const wide = max(at.w, cameraPosition.sub(place).length().mul(0.003));
  lanternMaterial.positionNode = place.add(cameraWorldMatrix.mul(vec4(p.xy.mul(wide), 0, 0)).xyz);
  const fall = varying(p.xy).length().oneMinus().max(0).toVar();
  lanternMaterial.colorNode = LAMPLIGHT.mul(fall.pow(3).mul(4).add(fall.mul(fall).mul(0.35))).mul(night);
}

const eye = uniform(new THREE.Vector2()); // where the camera is, over the ground: birds keep off from it (in every pass alike)
const material = new THREE.MeshStandardNodeMaterial();
{
  // How brightly it shines at night (below 0: how much lamplight falls on it; for what flutters, how freely), and what it
  // is made of (shape.ts).
  const skin = attribute('skin', 'vec2');
  const at = attribute('iAt', 'vec4'); // x, y, z, size
  const own = attribute('iOwn', 'vec4'); // yaw, its own number (0–1), how cold its place is, how far it leans
  const course = voyage(own);
  const sails = step(AFLOAT - 0.5, skin.y);
  const [c, s] = [mix(cos(own.x), course.cos, sails), mix(sin(own.x), course.sin, sails)];
  const turned = (v: Vec3, c: Float, s: Float) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
  material.positionNode = Fn(() => {
    const v = attribute('position', 'vec3').toVar();
    const size = at.w.toVar();
    const way = floor(skin.y.div(100)).toVar();
    If(way.equal(1), () => {
      // Blown about: pushed along the way it faces, both its sides alike.
      const t = time.mul(3.4).add(v.x.add(v.z).mul(1.9)).add(own.y.mul(60));
      v.addAssign(abs(attribute('normal', 'vec3')).mul(sin(t).add(sin(t.mul(2.3).add(v.y.mul(3))).mul(0.5)).add(0.5)).mul(skin.x.mul(0.1)));
    }).ElseIf(way.equal(2), () => {
      // Turning about its own z, as a windmill does.
      const t = time.mul(own.y.mul(0.5).add(0.9)).add(own.y.mul(40));
      const [tc, ts] = [cos(t).toVar(), sin(t).toVar()];
      const about = (p: Vec3) => vec3(p.x.mul(tc).sub(p.y.mul(ts)), p.x.mul(ts).add(p.y.mul(tc)), p.z);
      v.assign(about(v));
      normalLocal.assign(about(normalLocal));
    }).ElseIf(way.equal(3), () => {
      // A wire: as long as its span, up or down with the ground.
      v.z.mulAssign(size);
      v.y.addAssign(v.z.mul(own.w));
      size.assign(1);
    }).ElseIf(way.equal(4), () => {
      v.mulAssign(step(own.y, 0.2));
    }).ElseIf(way.equal(6), () => {
      // A cable car: from one end of its span to the other and back, a stop at each, upright all the way.
      const there = abs(fract(time.mul(0.0145).add(own.y)).mul(2).sub(1)).mul(2).sub(1).mul(1.16).clamp(-1, 1);
      const along = there.mul(skin.x).mul(size.mul(20).sub(5)).toVar();
      v.z.addAssign(along);
      v.y.addAssign(along.mul(own.w));
      size.assign(1);
    }).ElseIf(way.equal(9), () => {
      // Afloat: up and down with the swell, and rolling and pitching a little.
      const beat = time.add(own.y.mul(50)).toVar();
      const swell = select(own.w.equal(0), float(1), own.w.mul(own.w).clamp(0.2, 1)).mul(0.22); // m: little on a lake, or at a pier
      const [roll, pitch] = [sin(beat.mul(0.83)).mul(0.045), sin(beat.mul(0.98).add(1)).mul(0.02)];
      v.assign(vec3(v.x.sub(v.y.mul(roll)), v.y.add(v.x.mul(roll)).add(v.z.mul(pitch)).add(sin(beat.mul(0.98)).mul(swell)), v.z.sub(v.y.mul(pitch))));
    });
    normalLocal.assign(turned(normalLocal, c, s));
    const place = turned(v, c, s).mul(size).add(at.xyz).add(vec3(course.off.x, 0, course.off.y).mul(sails)).toVar();
    If(way.equal(7), () => {
      const round = time.mul(0.09).add(own.y.mul(40)).toVar();
      const yaw = round.negate().add(Math.PI);
      place.assign(turned(v, cos(yaw), sin(yaw)).mul(size).add(at.xyz).add(vec3(cos(round).mul(46), sin(round.mul(1.7)).mul(7), sin(round).mul(46))));
    }).ElseIf(way.equal(5), () => {
      // A bird, off its feet as the camera comes near: up, and round over the place until it has gone.
      const up = smoothstep(52, 14, at.xz.sub(eye).length().add(own.y.mul(16))).toVar();
      const wing = mix(float(1), up, skin.x);
      v.x.mulAssign(mix(float(0.1), float(1), wing));
      v.y.addAssign(sin(time.mul(own.y.mul(3).add(13)).add(own.y.mul(40))).mul(abs(v.x)).mul(0.75).mul(up).mul(skin.x));
      const round = time.mul(0.42).add(own.y.mul(40)).toVar();
      const turn = round.negate().sub(own.x).add(Math.PI); // to face the way it goes, from the way it stood
      const yaw = own.x.add(turn.sub(floor(turn.div(Math.PI * 2)).mul(Math.PI * 2)).sub(Math.PI).mul(up)).toVar();
      const ring = vec3(cos(round), 0, sin(round)).mul(own.y.mul(16).add(16));
      place.assign(turned(v, cos(yaw), sin(yaw)).mul(size).add(at.xyz).add(ring.add(vec3(0, own.y.mul(9).add(9), 0)).mul(up)));
    });
    return place;
  })();

  // Everything is read on the piece's own faces, in metres, so nothing swims as it moves or as the origin jumps.
  const spot = varying(attribute('position', 'vec3'));
  const facing = varying(attribute('normal', 'vec3'));
  const paint = varying(attribute('color', 'vec3'));
  const made = varying(skin.y);
  const shine = varying(skin.x.mul(step(99.5, skin.y).mul(step(skin.y, 199.5)).oneMinus()).mul(step(skin.y, 499.5).add(sails))); // but for what flutters, and wings
  const tone = varying(own.y);
  const cold = varying(own.z);
  const [vc, vs] = [varying(c), varying(s)];
  const colours = uniformArray<'vec3'>(
    COLOURS.flat().map((hex) => {
      const k = new THREE.Color(hex);
      return new THREE.Vector3(k.r, k.g, k.b);
    }),
    'vec3',
  );
  const tilt = property('vec3', 'pieceTilt');
  const dull = property('float', 'pieceDull');
  const light = property('vec3', 'pieceLight');
  material.colorNode = Fn(() => {
    const what = floor(made.add(0.5)).mod(100).toVar();
    const n = facing.normalize().toVar();
    const side = n.abs().toVar();
    const top = step(max(side.x, side.z), side.y).toVar(); // a face looking up or down
    const east = step(side.z, side.x).toVar(); // or one looking along x
    const flat = (v: Vec3) => mix(mix(v.xy, v.zy, east), v.xz, top);
    const bent = (a: Float | number, b: Float | number) => mix(mix(vec3(a, b, 0), vec3(0, b, a), east), vec3(a, 0, b), top);
    const plane = { uv: flat(spot).toVar(), dx: flat(spot.dFdx()).toVar(), dy: flat(spot.dFdy()).toVar() };
    const p = plane.uv;
    const pixel = max(fwidth(p.x), fwidth(p.y)).toVar(); // m across one
    // Two noises, read before the branches (a read in one would have no derivatives): old paint's patches, and the grain
    // of planks, the rust on tin or a cow's markings.
    const worn = noise2(p.mul(0.9).add(tone.mul(70))).toVar();
    const grain = noise2(p.mul(select(what.equal(PLANK), vec2(1.5, 26), select(what.equal(TIN), vec2(1.7, 0.6), vec2(1.3)))).add(tone.mul(31))).toVar();
    const hue = paint.toVar();
    dull.assign(0.88);
    tilt.assign(n);
    light.assign(vec3(0));
    hue.mulAssign(worn.mul(0.1).add(1));
    hue.assign(mix(hue, hue.mul(vec3(0.72, 0.62, 0.5)), smoothstep(0.9, 0, spot.y.add(worn.mul(0.35))).mul(0.6))); // dust and splashes up from the ground
    If(what.greaterThan(0.5).and(what.lessThan(12.5)), () => {
      const r = readGround(int(what.sub(0.5)), plane, step(VAST - 0.5, made).mul(2.25).add(0.25)).toVar();
      hue.mulAssign(mix(float(1), r.x, 0.8).max(0.1));
      tilt.assign(n.add(bent(r.y, r.z).mul(0.7)));
      dull.assign(r.w.mul(0.4).add(0.6));
    }).ElseIf(what.equal(TIN), () => {
      const wave = p.x.div(0.12).mul(Math.PI * 2);
      const near = smoothstep(0.06, 0.02, pixel);
      tilt.assign(n.add(bent(cos(wave).mul(0.7).mul(near), 0)));
      const rust = smoothstep(0.15, 0.6, grain);
      hue.assign(mix(hue, vec3(0.19, 0.075, 0.03), rust.mul(0.75)).mul(sin(wave).mul(0.14).mul(near).add(1)));
      dull.assign(mix(float(0.42), float(0.9), rust));
    }).ElseIf(what.equal(PLANK), () => {
      const row = p.y.div(0.16);
      const gap = smoothstep(0.42, 0.5, abs(fract(row).sub(0.5))).mul(smoothstep(0.08, 0.02, pixel));
      const board = hash(floor(row).add(40).add(floor(tone.mul(97)).mul(13)));
      hue.mulAssign(board.mul(0.4).add(0.78).mul(grain.mul(0.16).add(1)).mul(gap.mul(-0.6).add(1)));
    }).ElseIf(what.equal(BRICK), () => {
      const row = floor(p.y.div(0.075));
      const along = p.x.div(0.23).add(row.mul(0.5));
      const near = smoothstep(0.05, 0.015, pixel);
      const mortar = max(smoothstep(0.4, 0.46, abs(fract(p.y.div(0.075)).sub(0.5))), smoothstep(0.46, 0.485, abs(fract(along).sub(0.5)))).mul(near);
      hue.assign(mix(hue.mul(hash(row.mul(17).add(floor(along)).add(500)).mul(0.4).mul(near).add(0.8)), vec3(0.42, 0.38, 0.32), mortar));
    }).ElseIf(what.equal(PANE), () => {
      dull.assign(0.12);
      light.assign(color(0xffc77a).mul(step(0.4, hash(floor(tone.mul(1000)).add(floor(p.x.div(1.4).add(20)).mul(7))))).mul(night.mul(1.6)));
    }).ElseIf(what.equal(WEAVE), () => {
      const near = smoothstep(0.03, 0.008, pixel);
      hue.mulAssign(sin(p.x.mul(130)).mul(sin(p.y.mul(130))).mul(0.4).mul(near).add(0.9));
    }).ElseIf(what.equal(SCREEN), () => {
      // A film on it after dark: shots of a few seconds each, a sky over a land, somebody crossing it.
      const shot = floor(time.div(5.3)).toVar();
      const pick = (k: number) => hash(shot.mul(3).add(k));
      const [x, y] = [p.x.div(17.6), p.y.sub(3.4).div(9.4)];
      const land = sin(x.mul(9).add(shot.mul(7)).add(time.mul(0.2))).mul(0.05).add(sin(x.mul(23).add(shot.mul(3))).mul(0.018)).add(pick(1).mul(0.25).add(0.25)).toVar();
      const sky = mix(mix(vec3(0.95, 0.5, 0.22), vec3(0.3, 0.55, 0.95), step(0.5, pick(2))), vec3(0.95, 0.86, 0.66), y);
      const figure = smoothstep(0.05, 0.035, vec2(x.sub(fract(time.mul(0.07).add(pick(5)))).add(0.5), y.sub(land).sub(0.07).mul(0.42)).length());
      const picture = mix(mix(mix(vec3(0.16, 0.12, 0.08), vec3(0.08, 0.16, 0.09), pick(3)), sky, smoothstep(land, land.add(0.01), y)), vec3(0.03), figure);
      light.assign(picture.mul(night.mul(0.42)).mul(sin(time.mul(23)).mul(0.03).add(1)));
      hue.mulAssign(night.mul(-0.8).add(1));
    }).ElseIf(what.equal(SOLAR), () => {
      // Cells 16 cm wide in panels of 1 by 2 m, silver lines between.
      const near = smoothstep(0.05, 0.012, pixel);
      const line = (a: Float, w: number) => smoothstep(0.5 - w, 0.5 - w * 0.5, abs(fract(a).sub(0.5)));
      const rail = max(line(p.x, 0.02), line(p.y.div(2.3), 0.01));
      hue.assign(mix(paint, vec3(0.4, 0.42, 0.45), max(rail.mul(0.9), max(line(p.x.mul(6), 0.05), line(p.y.mul(6), 0.05)).mul(near).mul(0.35))));
      dull.assign(0.1);
    }).ElseIf(what.equal(WATER), () => {
      dull.assign(0.05);
    }).ElseIf(what.equal(SUNLIT), () => {
      light.assign(paint.mul(night.oneMinus().mul(cover.mul(-0.85).add(1)).mul(5)));
    }).ElseIf(what.greaterThan(GLASS - 0.5), () => {
      // A big building's wall. Every edge is as soft as a pixel is wide, and from far off the windows run together.
      const cell = vec2(p.x.div(3.3).add(0.5), p.y.div(STOREY)).toVar();
      const [no, at] = [floor(cell).toVar(), fract(cell).toVar()];
      const soft = pixel.div(3.3).max(0.004).toVar();
      const band = (x: Float, from: number, to: number) => smoothstep(soft.negate().add(from), soft.add(from), x).mul(smoothstep(soft.negate().add(to), soft.add(to), x).oneMinus());
      const is = (k: number) => step(0.5, what.sub(k).abs()).oneMinus();
      const near = smoothstep(0.12, 0.03, pixel).toVar();
      const hole = p.div(0.62).fract().sub(0.5).abs();
      const pierced = mix(float(0.42), smoothstep(0.42, 0.34, hole.x.add(hole.y)), smoothstep(0.3, 0.08, pixel)).mul(band(at.x, 0.03, 0.97)).mul(band(at.y, 0.05, 0.95));
      const open = is(GLASS).mul(band(at.x, 0.02, 0.98)).mul(band(at.y, 0.015, 0.985))
        .add(is(RIBBON).mul(band(at.y, 0.3, 0.8)).mul(band(cell.x.mul(2).fract(), 0.03, 0.97)))
        .add(is(FINS).mul(band(at.x, 0.3, 0.7)).mul(band(at.y, 0.08, 0.92)))
        .add(is(JAALI).mul(pierced))
        .add(is(PANELS).mul(band(at.x, 0.2, 0.8)).mul(band(at.y, 0.34, 0.76)));
      const share = is(GLASS).mul(0.94).add(is(RIBBON).mul(0.47)).add(is(FINS).mul(0.34)).add(is(JAALI).mul(0.36)).add(is(PANELS).mul(0.25));
      const pane = mix(open, share, smoothstep(0.9, 2.4, pixel)).mul(top.oneMinus()).toVar();
      // The wall itself: the joints between its panels, the ribs of its sheet; its roof, where it looks up.
      const joint = max(band(at.x, 0.012, 0.988), 0).mul(band(at.y, 0.01, 0.99)).oneMinus().mul(near);
      hue.mulAssign(joint.mul(is(PANELS).add(is(CLAD).mul(0.5))).mul(-0.4).add(1));
      hue.mulAssign(sin(p.x.mul(Math.PI * 2 / 0.32)).mul(0.1).mul(near).mul(is(CLAD)).add(1));
      hue.assign(mix(hue, vec3(0.3, 0.29, 0.27).mul(worn.mul(0.16).add(1)), top.mul(is(CLAD).oneMinus())));
      // Glass: the sky in it, higher up the lighter; blinds let down in some, as far as whoever works there likes.
      const room = hash(no.x.mul(13).add(no.y.mul(37)).add(floor(tone.mul(997))).add(east.mul(411)).add(900)).toVar();
      const blind = step(room.mul(0.9).add(0.34), at.y).mul(is(JAALI).oneMinus()).mul(step(0.4, room.mul(7.3).fract())).toVar();
      const sky = mix(vec3(0.03, 0.05, 0.065), vec3(0.16, 0.25, 0.33), smoothstep(0, 46, p.y).mul(0.55).add(room.mul(0.3)).add(at.y.mul(0.15)));
      const edge = is(GLASS).mul(smoothstep(0.2, 0.22, at.y).oneMinus());
      hue.assign(mix(hue, mix(mix(mix(sky, paint, 0.16), vec3(0.5, 0.47, 0.41), blind.mul(0.7)), paint.mul(0.3), edge.mul(0.7)), pane));
      dull.assign(mix(mix(float(0.86), float(0.42), is(CLAD)), mix(float(0.09), float(0.5), blind), pane.mul(is(JAALI).mul(-0.8).add(1))));
      const used = step(0.5, hash(floor(no.x.mul(0.5)).mul(11).add(no.y.mul(53)).add(floor(tone.mul(331))).add(700)));
      light.assign(mix(color(0xffc37a), color(0xcfe4ff), step(0.62, room.mul(3.7).fract())).mul(used).mul(pane).mul(edge.oneMinus()).mul(at.y.mul(0.8).add(0.35)).mul(is(JAALI).mul(-0.55).add(1)).mul(night.mul(0.75)));
    }).ElseIf(what.greaterThan(PAINT - 0.5), () => {
      const set = what.sub(PAINT);
      hue.mulAssign(colours.element(int(set.mul(6).add(floor(tone.mul(5.99))).add(0.5))));
      // An awning has white stripes; a cow, some white of her own.
      const [cloth, hide] = [step(CLOTH - 0.5, what).mul(step(what, CLOTH + 0.5)), step(HIDE - 0.5, what).mul(step(what, HIDE + 0.5))];
      hue.assign(mix(hue, vec3(0.75, 0.72, 0.64), step(0.5, fract(p.x.div(0.62))).mul(top).mul(cloth)));
      hue.assign(mix(hue, vec3(0.62, 0.57, 0.48), smoothstep(0.1, 0.3, grain).mul(hide)));
      dull.assign(select(what.equal(CAR), float(0.3), mix(float(0.55), float(0.92), step(CLOTH - 0.5, what))));
    });
    // Rain darkens and slicks it; snow lies on what looks up.
    hue.mulAssign(wet.mul(-0.22).add(1));
    dull.mulAssign(wet.mul(-0.35).mul(top.mul(0.6).add(0.4)).add(1));
    const lying = max(snowCover, winter).mul(cold).mul(smoothstep(0.45, 0.8, normalWorldGeometry.y)).mul(smoothstep(-0.7, 0.1, worn));
    hue.assign(mix(hue, vec3(0.62, 0.64, 0.68), lying));
    light.addAssign(paint.mul(shine.max(0)).add(hue.mul(LAMPLIGHT).mul(shine.min(0).negate())).mul(night.mul(1.4)));
    return hue;
  })();
  material.roughnessNode = dull;
  material.normalNode = cameraViewMatrix.mul(vec4(turned(tilt, vc, vs), 0)).xyz.normalize();
  material.emissiveNode = light;
}

const SHAPE = ['position', 'normal', 'color', 'skin'];
const MOVED = 20; // m the camera goes before the pieces near it are sorted again
const SHADED = 78; // m from the camera within which a piece casts a shadow: the shadow map reaches 60 m from the car (a big one, from further by its size)
const LATE = new Set<Kind>(LAUNCH_KINDS); // the launch centre's: their shapes are made only once some are in sight

/** All the pieces of a kind in one draw, `room` of them at most. */
function batch(kind: Kind, room: number) {
  const at = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const own = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.InstancedBufferGeometry();
  for (const name of SHAPE) geometry.setAttribute(name, pieceOf(kind).shape.getAttribute(name));
  geometry.setAttribute('iAt', at);
  geometry.setAttribute('iOwn', own);
  geometry.instanceCount = 0; // until it is filled (three's own default is endless)
  const mesh = mirrorable(new THREE.Mesh(geometry, material));
  mesh.visible = false;
  mesh.frustumCulled = false; // all round the camera: some of it is in view
  mesh.matrixAutoUpdate = false;
  mesh.castShadow = kind !== 'wire';
  mesh.receiveShadow = true;
  mesh.name = `piece ${kind}`; // for devtools and benches
  pieceOf(kind).shape.computeBoundingSphere();
  const made = { at, own, room, mesh, count: 0, cast: 0, reach: pieceOf(kind).shape.boundingSphere!.radius };
  // Only the nearest go into the shadow map: they come in order, so its first few.
  mesh.onBeforeShadow = () => void (geometry.instanceCount = made.cast);
  mesh.onAfterShadow = () => void (geometry.instanceCount = made.count);
  return made;
}
/** Free a batch's instances, not the shape it shares. */
function drop(mesh: THREE.Mesh) {
  mesh.removeFromParent();
  for (const name of SHAPE) mesh.geometry.deleteAttribute(name);
  mesh.geometry.dispose();
}

const DISC = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
const QUAD = new THREE.PlaneGeometry(2, 2);
const BEAMS = mergeGeometries([0, Math.PI].map((yaw) => new THREE.CylinderGeometry(1, 0.05, 1, 18, 5, true).translate(0, 0.5, 0).rotateX(Math.PI / 2).rotateY(yaw)));
const SCATTERED = { lamplight: [DISC, poolMaterial], beacons: [QUAD, glowMaterial], beams: [BEAMS, beamMaterial], smoke: [QUAD, smokeMaterial], lanterns: [QUAD, lanternMaterial] } as const;
type Scattered = keyof typeof SCATTERED;
const NAMES = Object.keys(SCATTERED) as Scattered[];
/** Copies of one small shape, eight numbers each (iAt, iOwn), in one draw; room for `least` of them. */
function scatter(name: Scattered, least: number) {
  const [shape, material] = SCATTERED[name];
  const room = 2 ** Math.ceil(Math.log2(Math.max(16, least)));
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(shape.index);
  for (const n of ['position', 'normal']) geometry.setAttribute(n, shape.getAttribute(n));
  for (const n of ['iAt', 'iOwn']) geometry.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage));
  geometry.instanceCount = 0;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = mesh.visible = false;
  mesh.matrixAutoUpdate = false;
  mesh.name = name; // for devtools and benches
  return {
    mesh,
    /** Stand them at `rows`; false if there is no room for so many. */
    fill(rows: number[][]): boolean {
      const n = rows.length;
      if (n > room) return false;
      for (const [k, name] of ['iAt', 'iOwn'].entries()) {
        const a = geometry.getAttribute(name) as THREE.InstancedBufferAttribute;
        rows.forEach((r, i) => a.array.set(r.slice(k * 4, k * 4 + 4), i * 4));
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * 4);
        a.needsUpdate = n > 0;
      }
      geometry.instanceCount = n;
      return true;
    },
    /** Free its instances, not the shape it shares. */
    drop() {
      mesh.removeFromParent();
      geometry.setIndex(null);
      for (const n of ['position', 'normal']) geometry.deleteAttribute(n);
      geometry.dispose();
    },
  };
}

/** Every loaded tile's pieces, drawn about `origin` (the floating origin's world place). */
export function createThings(scene: THREE.Scene, origin: { x: number; z: number }) {
  const threads = typeof Worker !== 'undefined';
  /** Have these kinds' shapes made, on a thread of their own. */
  const make = (kinds: readonly Kind[]) => {
    const maker = new Worker(new URL('./shapeworker.ts', import.meta.url), { type: 'module' });
    let left = kinds.length;
    maker.onmessage = (e: MessageEvent<Sent>) => {
      learnPiece(e.data);
      if (LATE.has(e.data.kind)) sorted.x = Infinity; // it is waited for
      if (--left === 0) maker.terminate();
    };
    maker.postMessage(kinds);
  };
  if (threads) make(KINDS.filter((k) => !LATE.has(k))); // long before the first tiles are in
  let late = false; // the others are asked for
  const tiles = new Map<string, { x: number; z: number; records: Float32Array }>();
  const batches = new Map<number, ReturnType<typeof batch>>();
  const scattered = Object.fromEntries(NAMES.map((n) => [n, scatter(n, 64)])) as Record<Scattered, ReturnType<typeof scatter>>;
  for (const n of NAMES) scene.add(scattered[n].mesh);
  let sorted = { x: Infinity, z: Infinity }; // the camera's world place when they were last sorted
  /** Every kind's pieces into its batch, those nearest to world (x, z) first. */
  function sort(x: number, z: number) {
    sorted = { x, z };
    const lists = KINDS.map((): { d: number; r: Float32Array; i: number; x: number; z: number }[] => []);
    for (const t of tiles.values()) {
      const r = t.records;
      for (let i = 0; i < r.length; i += THING) lists[r[i + 5]].push({ d: Math.hypot(t.x + r[i] - x, t.z + r[i + 2] - z), r, i, x: t.x - origin.x, z: t.z - origin.z });
    }
    lists.forEach((list, kind) => {
      if (threads && list.length > 0 && LATE.has(KINDS[kind]) && !isMade(KINDS[kind])) {
        if (!late) make(LAUNCH_KINDS);
        late = true;
        list.length = 0; // until it has a shape
      }
      const n = list.length;
      let b = batches.get(kind);
      if (n > (b?.room ?? 0)) {
        if (b) drop(b.mesh);
        batches.set(kind, (b = batch(KINDS[kind], Math.max(16, 2 ** Math.ceil(Math.log2(n))))));
        scene.add(b.mesh);
      }
      if (!b) return;
      list.sort((p, q) => p.d - q.d);
      for (const [k, { r, i, x, z }] of list.entries()) {
        b.at.array.set([r[i] + x, r[i + 1], r[i + 2] + z, r[i + 4]], k * 4);
        b.own.array.set([r[i + 3], r[i + 7], r[i + 8], r[i + 6]], k * 4);
      }
      b.count = n;
      const shaded = Math.max(SHADED, 70 + b.reach);
      b.cast = list.findIndex((o) => o.d > shaded);
      if (b.cast < 0) b.cast = n;
      for (const a of [b.at, b.own]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * 4);
        a.needsUpdate = n > 0;
      }
      (b.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
      b.mesh.visible = n > 0;
    });
    // Under every lamp a pool of light; every beacon, and the smoke from every chimney.
    const rows: Record<Scattered, number[][]> = { lamplight: [], beacons: [], beams: [], smoke: [], lanterns: [] };
    for (const [kind, list] of lists.entries()) {
      if (list.length === 0) continue;
      const { lamps, beacons, vents } = pieceOf(KINDS[kind]);
      if (lamps.length + beacons.length + vents.length === 0) continue;
      for (const { r, i, x, z } of list) {
        const [c, s, size, tone] = [Math.cos(r[i + 3]), Math.sin(r[i + 3]), r[i + 4], r[i + 7]];
        const at = (lx: number, ly: number, lz: number) => [r[i] + x + (lx * c + lz * s) * size, r[i + 1] + ly * size, r[i + 2] + z + (lz * c - lx * s) * size];
        for (const [lx, ly, lz, power, pool = true] of lamps) {
          if (!pool || (pool === 'only' && tone >= 0.2)) continue;
          const [px, , pz] = at(lx, 0, lz);
          rows.lamplight.push([px, r[i + 1] + 0.08, pz, power / (1 + ly * ly * 0.12), 1.6 + 1.7 * ly, 0, 0, 0]);
        }
        for (const [lx, ly, lz, hex, wide, sweep] of beacons) {
          if (sweep === 'afloat') {
            rows.lanterns.push([r[i] + x, r[i + 1] + ly * size, r[i + 2] + z, wide, r[i + 3], tone, lz, r[i + 6]]);
            continue;
          }
          const { r: red, g, b } = new THREE.Color(hex);
          const row = [...at(lx, ly, lz), wide, red, g, b, tone * 6 + (sweep ? 10 : 0)];
          rows.beacons.push(row);
          if (sweep) rows.beams.push(row);
        }
        for (const [lx, ly, lz, wide] of vents) for (let k = 0; k < PUFFS; k++) rows.smoke.push([...at(lx, ly, lz), wide, tone + k / PUFFS, Math.min(0.55, 0.2 + wide * 0.13), k + tone, 0]);
      }
    }
    for (const n of NAMES) {
      if (scattered[n].fill(rows[n])) continue;
      scattered[n].drop();
      scattered[n] = scatter(n, rows[n].length);
      scattered[n].fill(rows[n]);
      scene.add(scattered[n].mesh);
    }
  }
  return {
    /** Tile `key`, centred on world (x, z): its pieces, as records of THING numbers (tile.ts). */
    set(key: string, x: number, z: number, records: Float32Array) {
      tiles.set(key, { x, z, records });
      sorted.x = Infinity;
    },
    remove(key: string) {
      if (tiles.delete(key)) sorted.x = Infinity;
    },
    /** The origin moved. */
    shift: () => void (sorted.x = Infinity),
    /** Sort and rebuild what changed, for a camera at world (x, z). */
    update(x: number, z: number) {
      if (Math.hypot(x - sorted.x, z - sorted.z) > MOVED) sort(x, z);
      eye.value.set(x - origin.x, z - origin.z);
      for (const n of NAMES) {
        const { mesh } = scattered[n];
        mesh.visible = (n === 'smoke' || n === 'beacons' || night.value > 0.02) && (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount > 0;
      }
    },
  };
}
