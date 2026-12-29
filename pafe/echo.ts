import * as THREE from 'three/webgpu';
import { Fn, If, Loop, bool, float, ivec2, max, min, screenCoordinate, screenSize, select, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';

/**
 * Every other frame, made from the one before it instead of drawn. Between two refreshes nearly everything on screen is
 * a still world seen by a camera that moved, and the game knows exactly how it moved. So the last finished picture is
 * kept with its depth, and each pixel of the next frame looks up where that bit of the world was in it: one full-screen
 * pass in place of the shadow map, the scene, the bloom and every draw call that goes with them. Nothing is guessed about
 * the future and nothing waits (it is moved to where the camera is now, not blended between two frames), so the picture
 * is as quick to answer the wheel as if it had been drawn.
 *
 * One thing on screen moves by itself: the car. What lies in its box, or in the shadow its box throws, moves with it.
 * Whatever else moves (other cars near by, a cut, a spin) is for the host to say: it draws that frame in full.
 *
 * The search: a pixel knows where it is, not where it came from, and only the old picture has depth. So it guesses (the
 * road's plane gives a guess right to a pixel or two for most of the picture below the horizon), asks the depth there
 * where that point is now, and moves the guess by the miss; three rounds bring the road at 120 km/h within half a pixel.
 */

/** The cubic filter's lobes: at 1 an echoed frame keeps ~88% of a drawn one's finest contrast (0.5, Catmull-Rom's, 79%). */
const LOBE = 1;

type Vec2 = THREE.Node<'vec2'>;
type Vec4 = THREE.Node<'vec4'>;

/**
 * `depth` is the scene pass's own, multisampled or not (WebGPU reads both). `lens` is what the finished picture was
 * multiplied by for its place on the screen (a vignette), which stays with the screen as the picture moves.
 */
export function createEcho(o: { renderer: THREE.WebGPURenderer; camera: THREE.PerspectiveCamera; depth: THREE.Texture; lens: (uv: Vec2) => THREE.Node<'float'> }) {
  const { renderer, camera } = o;
  const held = new THREE.RenderTarget(1, 1, { depthBuffer: false });
  held.texture.name = 'echo';

  // From the held picture's clip space: to the clip space now, for what stands still and for what goes with the car; and
  // to the car's box (−1 to 1 inside it).
  const still = uniform(new THREE.Matrix4());
  const carried = uniform(new THREE.Matrix4());
  const boxed = uniform(new THREE.Matrix4());
  const sun = uniform(new THREE.Vector3(0, 1, 0)); // toward it, in the box's space
  const ground = uniform(new THREE.Matrix3()); // now's screen to the held picture's, for points on the road's plane
  const facing = uniform(new THREE.Vector3()); // dot (x, y, 1) of now's screen: over 0 where that plane is in view
  const round = uniform(new THREE.Vector4()); // the screen now round the car and its shadow, there and where they were (px: left, top, right, bottom)
  const middle = uniform(new THREE.Vector2()); // of the car, px
  const fresh = uniform(1); // 1: show the held picture as it is

  const show = new THREE.RenderPipeline(renderer);
  show.outputColorTransform = false;
  show.outputNode = Fn(() => {
    const at = screenCoordinate.xy.toVar();
    const size = screenSize.toVar();
    /** The held picture's clip-space point at pixel `px`. */
    const point = (px: Vec2): Vec4 => {
      const q = px.clamp(vec2(0.5), size.sub(0.5)).toVar();
      const depth = texture(o.depth).load(ivec2(q)).r;
      return vec4(q.div(size).mul(vec2(2, -2)).add(vec2(-1, 1)), depth, 1);
    };
    /** Where a clip-space point lands, in pixels. */
    const land = (v: Vec4): Vec2 => v.xy.div(v.w).mul(vec2(0.5, -0.5)).add(0.5).mul(size);
    /** In the car's box, or behind it from the sun: a ray toward the sun crosses the box (the slab test). */
    const goes = (p: Vec4) => {
      const b = boxed.mul(p).toVar();
      const q = b.xyz.div(b.w).toVar();
      const [m, n] = [vec3(-1).sub(q).div(sun).toVar(), vec3(1).sub(q).div(sun).toVar()];
      const [lo, hi] = [min(m, n).toVar(), max(m, n).toVar()];
      return min(hi.x, min(hi.y, hi.z)).greaterThan(max(max(lo.x, lo.y), max(lo.z, 0)));
    };

    const from = at.toVar();
    If(fresh.lessThan(0.5), () => {
      const found = bool(false).toVar();
      const close = at.x.greaterThan(round.x).and(at.y.greaterThan(round.y)).and(at.x.lessThan(round.z)).and(at.y.lessThan(round.w)).toVar();
      // The car first: it stands in front of whatever is behind it.
      If(close, () => {
        const q = at.toVar();
        Loop(2, () => {
          q.addAssign(at.sub(land(carried.mul(point(q)))));
        });
        const p = point(q).toVar();
        If(goes(p).and(at.sub(land(carried.mul(p))).length().lessThan(2)), () => {
          from.assign(q);
          found.assign(true);
        });
      });
      If(found.not(), () => {
        const ndc = at.div(size).mul(vec2(2, -2)).add(vec2(-1, 1)).toVar();
        const g = ground.mul(vec3(ndc, 1)).toVar();
        const q = select(facing.dot(vec3(ndc, 1)).greaterThan(1e-4), g.xy.div(g.z).mul(vec2(0.5, -0.5)).add(0.5).mul(size), at).toVar();
        Loop(3, () => {
          q.addAssign(at.sub(land(still.mul(point(q)))));
        });
        // By an edge (a trunk against the hills) the search can hop from one side to the other: start again from the
        // pixel itself, and keep the closer.
        const miss = at.sub(land(still.mul(point(q)))).length().toVar();
        If(miss.greaterThan(1.5), () => {
          const r = at.toVar();
          Loop(3, () => {
            r.addAssign(at.sub(land(still.mul(point(r)))));
          });
          If(at.sub(land(still.mul(point(r)))).length().lessThan(miss), () => {
            q.assign(r);
          });
        });
        // What the car hid and no longer does: the ground just outside it.
        If(close, () => {
          const out = at.sub(middle).normalize().mul(size.y.mul(0.008)).toVar();
          Loop(4, () => {
            If(goes(point(q)), () => {
              q.addAssign(out);
            });
          });
        });
        // Past the edge of the held picture (a turn brings a strip into view): the picture mirrored there.
        from.assign(q.abs().min(size.mul(2).sub(q)));
      });
    });

    // Read with a cubic filter (nine bilinear reads folded into five): a plain bilinear read would soften every other
    // frame, which shimmers. Its lobes are deeper than Catmull-Rom's 0.5, to come out as crisp as a drawn frame.
    const base = from.sub(0.5).floor().add(0.5).toVar();
    const f = from.sub(base).toVar();
    const w0 = f.mul(f.mul(f.mul(-LOBE).add(2 * LOBE)).sub(LOBE)).toVar();
    const w1 = f.mul(f).mul(f.mul(2 - LOBE).sub(3 - LOBE)).add(1).toVar();
    const w2 = f.mul(f.mul(f.mul(LOBE - 2).add(3 - 2 * LOBE)).add(LOBE)).toVar();
    const w3 = f.mul(f).mul(f.mul(LOBE).sub(LOBE)).toVar();
    const w12 = w1.add(w2).toVar();
    const p0 = base.sub(1).div(size).toVar();
    const p3 = base.add(2).div(size).toVar();
    const p12 = base.add(w2.div(w12)).div(size).toVar();
    const read = (x: THREE.Node<'float'>, y: THREE.Node<'float'>) => texture(held.texture, vec2(x, y)).level(float(0)).rgb;
    const colour = vec3(texture(held.texture).load(ivec2(at)).rgb).toVar();
    If(fresh.lessThan(0.5), () => {
      const weights = [w12.x.mul(w0.y), w0.x.mul(w12.y), w12.x.mul(w12.y), w3.x.mul(w12.y), w12.x.mul(w3.y)].map((w) => w.toVar());
      const sum = weights.reduce<THREE.Node<'float'>>((a, w) => a.add(w), float(0));
      colour.assign(
        read(p12.x, p0.y).mul(weights[0])
          .add(read(p0.x, p12.y).mul(weights[1]))
          .add(read(p12.x, p12.y).mul(weights[2]))
          .add(read(p3.x, p12.y).mul(weights[3]))
          .add(read(p12.x, p3.y).mul(weights[4]))
          .div(sum)
          .mul(o.lens(at.div(size)).div(o.lens(from.div(size))))
          .clamp(0, 1),
      );
    });
    return vec4(colour, 1);
  })();

  // As they were when the held picture was drawn.
  const view = new THREE.Matrix4(); // its clip space back to the world
  const project = new THREE.Matrix4();
  const car = new THREE.Matrix4(); // the car's place in the world, undone
  const eye = new THREE.Vector3();
  let ready = false;

  const now = new THREE.Matrix4();
  const place = new THREE.Matrix4();
  const was = new THREE.Matrix4();
  // What moves with the car: its box, in its own space.
  const box = new THREE.Matrix4();
  const unbox = new THREE.Matrix4();
  const half = new THREE.Vector3();
  const centre = new THREE.Vector3();
  const corner = new THREE.Vector3();
  const shade = new THREE.Vector3();
  const size = new THREE.Vector2();
  const [a, b] = [new THREE.Matrix3(), new THREE.Matrix3()];
  /** (X, Z, 1) on the level at height y to clip x, y, w under view-projection m. */
  const plane = (out: THREE.Matrix3, { elements: e }: THREE.Matrix4, y: number) =>
    out.set(e[0], e[8], e[4] * y + e[12], e[1], e[9], e[5] * y + e[13], e[3], e[11], e[7] * y + e[15]);

  return {
    /** The car's size: the box round its model, in the car's own space. */
    size(of: THREE.Box3) {
      of.getSize(half).multiplyScalar(0.5);
      of.getCenter(centre);
      box.makeTranslation(centre).scale(half);
      unbox.copy(box).invert();
    },
    /** Draw this frame in full with `draw`, and keep it. */
    draw(draw: () => void, body: THREE.Object3D) {
      renderer.getDrawingBufferSize(size);
      if (held.width !== size.x || held.height !== size.y) held.setSize(size.x, size.y);
      renderer.setRenderTarget(held);
      draw();
      renderer.setRenderTarget(null);
      fresh.value = 1;
      show.render();
      camera.updateMatrixWorld();
      project.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      view.copy(project).invert();
      eye.setFromMatrixPosition(camera.matrixWorld);
      car.compose(body.position, body.quaternion, corner.setScalar(1)).invert();
      ready = true;
    },
    /** This frame from the last: the camera and the car (`body`) as they are now, `light` toward the sun, the road at
     * height `y`. */
    again(body: THREE.Object3D, light: THREE.Vector3, y: number) {
      camera.updateMatrixWorld();
      now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      place.compose(body.position, body.quaternion, corner.setScalar(1));
      still.value.multiplyMatrices(now, view);
      carried.value.multiplyMatrices(place, car).multiply(view).premultiply(now);
      boxed.value.multiplyMatrices(unbox, car).multiply(view);
      sun.value.copy(light).transformDirection(car).divide(half);
      for (const k of ['x', 'y', 'z'] as const) if (Math.abs(sun.value[k]) < 1e-4) sun.value[k] = 1e-4; // divided by
      ground.value.multiplyMatrices(plane(a, project, y), plane(b, now, y).invert());
      facing.value.set(b.elements[2], b.elements[5], b.elements[8]);
      // The car's box and its shadow on the road, as a rectangle of the screen.
      const r = round.value.set(Infinity, Infinity, -Infinity, -Infinity);
      const low = Math.max(0.12, light.y);
      was.copy(car).invert();
      for (let i = 0; i < 32; i++) {
        corner.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).applyMatrix4(box).applyMatrix4(i & 16 ? was : place);
        if (i & 8) corner.addScaledVector(shade.copy(light).negate(), Math.max(0, corner.y - y) / low);
        corner.applyMatrix4(camera.matrixWorldInverse);
        corner.z = Math.min(corner.z, -camera.near);
        corner.applyMatrix4(camera.projectionMatrix);
        const [px, py] = [(corner.x * 0.5 + 0.5) * size.x, (0.5 - corner.y * 0.5) * size.y];
        r.set(Math.min(r.x, px), Math.min(r.y, py), Math.max(r.z, px), Math.max(r.w, py));
      }
      corner.copy(centre).applyMatrix4(place).project(camera);
      middle.value.set((corner.x * 0.5 + 0.5) * size.x, (0.5 - corner.y * 0.5) * size.y);
      fresh.value = 0;
      show.render();
      ready = false; // one frame from each: the next is drawn
    },
    /** Whether the camera as it is now can be shown from the last frame: that was drawn in full and kept, at the size the
     * canvas is now, and the view has neither jumped (a cut) nor turned past its edge by over 1.5% of the screen. */
    fits() {
      if (!ready || renderer.getDrawingBufferSize(size).x !== held.width || size.y !== held.height) return false;
      camera.updateMatrixWorld();
      if (corner.setFromMatrixPosition(camera.matrixWorld).distanceTo(eye) > 2.5) return false;
      now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
      for (let i = 0; i < 4; i++) {
        corner.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, 1).applyMatrix4(now).applyMatrix4(project); // a corner, far off, then
        if (Math.abs(corner.x) > 1.03 || Math.abs(corner.y) > 1.03 || corner.z > 1.01) return false;
      }
      return true;
    },
    /** Forget the held picture: the world was moved under it (a rebase), or something else was on screen. */
    drop() {
      ready = false;
    },
    held,
  };
}
