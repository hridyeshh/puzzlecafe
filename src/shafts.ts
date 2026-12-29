// Light in the air: the sun's shafts between trees and round hills, and the headlights' beams in the dark, rain and mist.
// A march through the sun's own shadow map along each pixel's view ray, at a quarter of the resolution, laid over the
// frame where depths match.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, exp, float, ivec2, max, min, screenCoordinate, screenSize, screenUV, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { night, smog } from './daylight.ts';
import { cover, damp, mist, wet } from './weather.ts';

const SCALE = 0.25;
const REACH = 95; // m the march goes: the shadow map covers 60 m round the car
const STEPS = 14;

export class Shafts extends THREE.TempNode<'vec3'> {
  private target = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private quad: THREE.QuadMesh | null = null;
  private size = new THREE.Vector2();
  private full = uniform(new THREE.Vector2()); // px, the scene's
  private toWorld = uniform(new THREE.Matrix4());
  private eye = uniform(new THREE.Vector3());
  private toShadow = uniform(new THREE.Matrix4());
  private sun = uniform(new THREE.Vector3());
  private sunlight = uniform(new THREE.Vector3()); // its colour, as much as the air scatters a metre
  private beamFrom = uniform(new THREE.Vector3());
  private beamTo = uniform(new THREE.Vector3());
  private beam = uniform(new THREE.Vector3());
  private on = uniform(0);
  private depth: THREE.TextureNode;
  private camera: THREE.PerspectiveCamera;
  private light: THREE.DirectionalLight;
  private head: () => THREE.SpotLight;

  /** `pass`: the scene's, for its depth; `light`: the sun or moon; `head`: the car's headlights. */
  constructor(o: { pass: { getTextureNode(name: string): THREE.TextureNode }; camera: THREE.PerspectiveCamera; light: THREE.DirectionalLight; head: () => THREE.SpotLight }) {
    super('vec3');
    this.updateBeforeType = THREE.NodeUpdateType.FRAME;
    this.depth = o.pass.getTextureNode('depth');
    this.camera = o.camera;
    this.light = o.light;
    this.head = o.head;
    this.target.texture.name = 'shafts';
  }

  private march() {
    const { depth, full, toWorld, eye, toShadow, sun, sunlight, beamFrom, beamTo, beam } = this;
    const shadows = this.light.shadow.map!.depthTexture!;
    return Fn(() => {
      const at = ivec2(screenUV.mul(full));
      const far = toWorld.mul(vec4(screenUV.mul(vec2(2, -2)).add(vec2(-1, 1)), (depth.load(at) as unknown as THREE.Node<'vec4'>).r, 1)).toVar();
      const ray = far.xyz.div(far.w).sub(eye).toVar();
      const length = ray.length().toVar();
      ray.divAssign(length);
      const reach = min(length, float(REACH)).toVar();
      const stride = reach.div(STEPS).toVar();
      // Each pixel of a 4 × 4 block starts elsewhere in its stride; the blur that lays it over the frame evens them out.
      const px = screenCoordinate.xy.floor().mod(4).toVar();
      const start = px.x.add(px.y.mul(4)).mul(7).mod(16).add(0.5).div(16).toVar();
      const facing = ray.dot(sun).toVar();
      const g = 0.72; // most of it is scattered onward, so the shafts show toward the sun
      const phase = float(1 - g * g).div(float(1 + g * g).sub(facing.mul(2 * g)).pow(1.5)).mul(0.25).add(0.12).toVar();
      const got = vec3(0).toVar();
      const lit = float(0).toVar();
      const beamed = float(0).toVar();
      Loop(STEPS, ({ i }: { i: THREE.Node<'int'> }) => {
        const t = float(i).add(start).mul(stride).toVar();
        const p = eye.add(ray.mul(t)).toVar();
        const s = toShadow.mul(vec4(p, 1)).xyz.toVar();
        const edge = smoothstep(0.5, 0.36, max(s.x.sub(0.5).abs(), s.y.sub(0.5).abs())); // nothing past the map's edge, and no line there
        const open = (texture(shadows, vec2(s.x, s.y.oneMinus())) as unknown as { compare(z: THREE.Node): THREE.Node<'float'> }).compare(s.z.sub(0.002));
        lit.addAssign(open.mul(edge));
        // The headlights' cone: brightest near the lamps and along its middle.
        const from = p.sub(beamFrom).toVar();
        const along = from.dot(beamTo).toVar();
        const off = from.sub(beamTo.mul(along)).length();
        beamed.addAssign(smoothstep(along.mul(0.42).add(0.35), 0, off).mul(smoothstep(0, 1.5, along)).mul(float(9).div(along.mul(along).add(24))));
      });
      got.assign(sunlight.mul(lit).mul(phase).add(beam.mul(beamed)).mul(stride));
      return vec4(got, length);
    })();
  }

  override updateBefore({ renderer }: THREE.NodeFrame): undefined {
    const { shadow } = this.light;
    // Low sun through clear or misty air shows shafts; high noon next to none; cloud cover puts them out.
    const day = 1 - night.value;
    const low = 1 - THREE.MathUtils.smoothstep(this.light.position.y - this.light.target.position.y, 60, 150);
    const air = day * (0.0014 + 0.006 * low + 0.007 * mist.value + 0.006 * damp.value) * (1 - 0.92 * cover.value);
    const dark = Math.max(0, night.value - 0.15) * (0.012 + 0.05 * mist.value + 0.035 * wet.value + 0.02 * smog.value);
    if (!renderer || !shadow.map || !this.light.castShadow || (air < 0.0005 && dark < 0.001)) {
      this.on.value = 0;
      return;
    }
    this.on.value = 1;
    const c = this.light.color;
    this.sunlight.value.set(c.r, c.g, c.b).multiplyScalar(air);
    this.beam.value.set(1, 0.9, 0.72).multiplyScalar(dark);
    const head = this.head();
    head.getWorldPosition(this.beamFrom.value);
    head.target.getWorldPosition(this.beamTo.value).sub(this.beamFrom.value).normalize();
    this.sun.value.subVectors(this.light.position, this.light.target.position).normalize();
    this.eye.value.setFromMatrixPosition(this.camera.matrixWorld);
    this.toWorld.value.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    this.toShadow.value.copy(shadow.matrix);
    renderer.getDrawingBufferSize(this.full.value);
    this.size.copy(this.full.value).multiplyScalar(SCALE).ceil();
    if (this.target.width !== this.size.x || this.target.height !== this.size.y) this.target.setSize(this.size.x, this.size.y);
    if (!this.quad) {
      const material = new THREE.NodeMaterial();
      material.fragmentNode = this.march();
      this.quad = new THREE.QuadMesh(material);
      this.quad.name = 'Shafts';
    }
    const [target, mrt] = [renderer.getRenderTarget(), renderer.getMRT()];
    renderer.setMRT(null);
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer as THREE.WebGPURenderer);
    renderer.setRenderTarget(target);
    renderer.setMRT(mrt);
  }

  override setup(builder: THREE.NodeBuilder) {
    (builder as unknown as { getNodeProperties(n: unknown): Record<string, unknown> }).getNodeProperties(this).depth = this.depth; // the scene is drawn first
    const { depth, toWorld, eye, on, target } = this;
    return Fn(() => {
      const sum = vec3(0).toVar();
      If(on.greaterThan(0.5), () => {
        const w = toWorld.mul(vec4(screenUV.mul(vec2(2, -2)).add(vec2(-1, 1)), (depth.load(ivec2(screenCoordinate.xy)) as unknown as THREE.Node<'vec4'>).r, 1)).toVar();
        const here = min(w.xyz.div(w.w).sub(eye).length(), float(400)).toVar();
        const texel = vec2(1 / SCALE).div(screenSize).toVar();
        const weight = float(1e-4).toVar();
        for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const v = texture(target.texture, screenUV.add(texel.mul(vec2(x, y)))).level(float(0)).toVar(); // each four texels: the 4 × 4 block
          const k = exp(min(v.w, float(400)).sub(here).abs().div(here.mul(0.12).add(1)).negate()).add(1e-3).toVar();
          sum.addAssign(v.rgb.mul(k));
          weight.addAssign(k);
        }
        sum.divAssign(weight);
      });
      return sum;
    })();
  }
}
