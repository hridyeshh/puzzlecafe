// The sea: a camera-following plane at y = 0 with Gerstner waves, coloured by depth, with foam at the shore.
import * as THREE from 'three/webgpu';
import {
  cameraFar,
  cameraNear,
  cameraPosition,
  color,
  cos,
  float,
  linearDepth,
  max,
  mix,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  time,
  transformNormalToView,
  uniform,
  vec2,
  vec3,
  viewportLinearDepth,
} from 'three/tsl';
import { reflecting, ripples, water } from './mirror.ts';
import { noise2 } from './noise.ts';

const SIZE = 6000; // m across; fog hides the edge long before
const SEGMENTS = 192;
const CELL = SIZE / SEGMENTS; // the plane moves in whole cells, so the waves never swim
const STEEP = 0.6; // Gerstner steepness
// direction x, direction z, wavelength (m), amplitude (m)
const WAVES = [
  [1, 0.25, 64, 0.32],
  [0.62, -0.78, 33, 0.18],
  [-0.35, 0.94, 17, 0.1],
  [0.45, 0.89, 9, 0.05],
];

/** `environment`: what the sea reflects, instead of the scene's environment. */
export function createOcean(environment?: THREE.Node) {
  const offset = uniform(new THREE.Vector2()); // world x, z of the plane's centre
  const xz = positionLocal.xz.add(offset);
  let lift: THREE.Node<'vec3'> = vec3(0, 0, 0);
  let nx: THREE.Node<'float'> = float(0);
  let ny: THREE.Node<'float'> = float(1);
  let nz: THREE.Node<'float'> = float(0);
  // Far out, the waves still rise and fall but tilt the surface less: their normals, sampled ever more sparsely, would
  // band the sky's reflection into stripes.
  const calm = smoothstep(1400, 300, positionWorld.sub(cameraPosition).length());
  for (const [dx, dz, length, amp] of WAVES) {
    const l = Math.hypot(dx, dz);
    const k = (2 * Math.PI) / length;
    const phase = xz.x.mul((dx / l) * k).add(xz.y.mul((dz / l) * k)).sub(time.mul(Math.sqrt(9.81 * k)));
    const c = cos(phase);
    const s = sin(phase);
    lift = lift.add(vec3(c.mul((STEEP * amp * dx) / l), s.mul(amp), c.mul((STEEP * amp * dz) / l)));
    nx = nx.sub(c.mul((dx / l) * k * amp).mul(calm));
    ny = ny.sub(s.mul(STEEP * k * amp).mul(calm));
    nz = nz.sub(c.mul((dz / l) * k * amp).mul(calm));
  }

  // Ripples too small to move the surface, only to tilt it: they break up the sun and what the sea mirrors.
  const tilt = ripples(xz).mul(0.13);
  nx = nx.mul(0.7).sub(tilt.x);
  nz = nz.mul(0.7).sub(tilt.y);

  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.05, metalness: 0, transparent: true });
  if (environment) material.envNode = reflecting(environment, 0.85);
  material.positionNode = positionLocal.add(lift);
  material.normalNode = transformNormalToView(vec3(nx, ny, nz).normalize());
  // Metres of water between the surface and whatever is behind it along the view ray.
  const depth = viewportLinearDepth.sub(linearDepth()).mul(cameraFar.sub(cameraNear));
  // Foam where the water thins at the shore, and surf lines that roll in toward the beach.
  const surf = smoothstep(0.72, 1, sin(depth.mul(2.2).sub(time.mul(1.3)))).mul(smoothstep(3.5, 0.6, depth));
  // Two layers sliding past each other, so the foam churns rather than drifts.
  const churn = noise2(xz.mul(0.35).add(vec2(time.mul(0.5), time.mul(-0.3)))).add(noise2(xz.mul(0.47).add(vec2(time.mul(-0.3), time.mul(-0.4))))).mul(0.3).add(0.5);
  const foam = max(smoothstep(1.2, 0, depth), surf.mul(0.8)).mul(churn);
  // Turquoise over sand, deepening to blue offshore, as in the concept art.
  const tint = mix(mix(color(0x3cb9ba), color(0x1a7d9e), smoothstep(0, 5, depth)), color(0x0b3f6e), smoothstep(5, 16, depth));
  material.colorNode = tint.add(foam.mul(0.6));
  material.opacityNode = max(smoothstep(0, 1.6, depth).mul(0.92), foam);

  // None in the cutting where a road goes down to a tunnel: a box, its middle and direction, half its length and width.
  const cut = uniform(new THREE.Vector4(0, 0, 1, 0));
  const reach = uniform(new THREE.Vector2(0, 0));
  const gone = positionWorld.xz.sub(cut.xy);
  material.maskNode = gone.dot(cut.zw).abs().greaterThan(reach.x).or(gone.x.mul(cut.w).sub(gone.y.mul(cut.z)).abs().greaterThan(reach.y));

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS).rotateX(-Math.PI / 2), material);
  mesh.frustumCulled = false;
  // Right after the clouds, before all other see-through things: its look at the depth behind it ends the render pass, and
  // WebGPU refuses that while a river tile's occlusion query (mirror.ts) is open.
  mesh.renderOrder = -0.5;
  const sea = {
    mesh,
    /** How far off (m) the nearest of it is, for the mirror to choose by. */
    away: 0,
    /** Leave the sea out of a box round local (x, z), along unit (dx, dz); no box: none is left out. */
    leave(box: { x: number; z: number; dx: number; dz: number; long: number; wide: number } | null) {
      reach.value.set(box?.long ?? 0, box?.wide ?? 0);
      if (box) cut.value.set(box.x, box.z, box.dx, box.dz);
    },
    /** Centre the plane under the camera (local x, z), on the grid of its own cells. */
    follow(x: number, z: number, origin: { x: number; z: number }) {
      const wx = Math.round((x + origin.x) / CELL) * CELL;
      const wz = Math.round((z + origin.z) / CELL) * CELL;
      mesh.position.set(wx - origin.x, 0, wz - origin.z);
      offset.value.set(wx, wz);
    },
  };
  water(mesh, () => 0, () => sea.away);
  return sea;
}
