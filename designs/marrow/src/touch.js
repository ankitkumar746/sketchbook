import { Vector2, Vector3, Matrix4, Raycaster } from 'three';
import { along } from './plants/shared.js';
import { growth } from './timeline.js';

const caster = new Raycaster(), spot = new Vector2(), inverse = new Matrix4(), near = new Vector3();

/** The line from the camera through a point on the page. */
export function rayAt(x, y, camera) {
  camera.updateMatrixWorld();
  caster.setFromCamera(spot.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera);
  return caster.ray;
}

/** `p` is how much of the vines on the bone has grown, `stand` of everything else. Finds the plant under the pointer: { at, tip, phase, flex, push } in the skull's space, or null. */
export function plantAt(x, y, camera, figure, skull, { heads, stems, fronds }, p, stand) {
  figure.updateMatrixWorld();
  const world = rayAt(x, y, camera);
  const wall = caster.intersectObject(skull, false)[0]?.distance ?? Infinity; // plants behind the bone can't be touched
  const ray = world.clone().applyMatrix4(inverse.copy(figure.matrixWorld).invert());
  let best = null;
  const offer = (at, radius, rank, phase, flex) => {
    const depth = near.subVectors(at, ray.origin).dot(ray.direction);
    if (depth <= 0 || depth > wall + 0.06) return;
    const miss = ray.distanceToPoint(at) / radius;
    if (miss < 1 && (!best || miss + rank < best.score)) best = { score: miss + rank, at: at.clone(), radius, phase, flex };
  };
  const left = (s) => s.pieces?.find((q) => q.state)?.from ?? 1; // what has not snapped off yet
  for (const group of heads) for (const h of group.list) if (h.now?.size > 0.05 && left(h) === 1) offer(h.now.pos, Math.max(0.08, h.now.size * group.kind.shape[0]), 0, h.phase ?? -1, h.now.flex);
  for (const s of stems) {
    const g = Math.min(left(s), growth(s.pieces ? stand : p, s.t0, s.t1));
    for (let i = 1; i <= 8 && g > 0.05; i++) offer(along(s.pts, g * 0.999 * i / 8).pos, 0.12, 1, s.phase, s.flex[0] + (s.flex[1] - s.flex[0]) * g * i / 8);
  }
  for (const f of fronds) {
    if (stand < f.t1 - 0.1 || left(f) < 1) continue;
    for (const s of [0.4, 0.65, 0.9]) offer(new Vector3(...f.pos).addScaledVector(near.set(...f.dir), f.len * s * 0.9).addScaledVector(near.set(...f.bend), f.len * s * s * s * 0.4), 0.13, 1, f.phase, f.len * s);
  }
  if (!best) return null;
  // backwards, away from the finger, and a little away from the side that was touched
  ray.closestPointToPoint(best.at, near);
  const tip = near.clone(), push = best.at.clone().sub(near).multiplyScalar(0.3 / best.radius).addScaledVector(ray.direction, 1);
  // a stem bends but doesn't shorten, so most of the push along it is lost
  near.copy(best.at).normalize();
  push.addScaledVector(near, -0.6 * push.dot(near));
  return { ...best, tip, push };
}
