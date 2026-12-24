import * as THREE from 'three';
import { petalShape } from './air.js';
import { petalFalls, leafFalls, bellFalls, droop, wilt } from './cycle.js';

const POOL = 420; // most pieces in the air at once
const DRY = new THREE.Color(0.22, 0.12, 0.05);
const LOOSE = { poppy: [0.72, 0.06, 0.035], blossom: [0.76, 0.7, 0.66], peony: [0.84, 0.42, 0.52], gold: [0.88, 0.58, 0.05], anemone: [0.38, 0.09, 0.53], daisy: [0.8, 0.78, 0.72] };
const V = () => new THREE.Vector3();
const at = V(), tip = V(), face = V(), side = V(), size = V(), m = new THREE.Matrix4(), turn = new THREE.Matrix4(), q = new THREE.Quaternion();

/** Petals and leaves that drop off dying plants and flutter down. The attached ones vanish at the same moment. */
export class Shed {
  constructor(heads, leaves, bells, random) {
    const items = [];
    const add = (when, colour, w, h, place) => items.push({ when: when - 0.02, colour: new THREE.Color(...colour).lerp(DRY, 0.2 + 0.35 * random()), w, h, place });
    for (const group of heads) {
      const { name, shape, petals } = group.kind;
      for (const h of group.list) petals.userData.list.forEach(([angle, layer, seed], i) => {
        if (name === 'daisy' && i % 4) return;
        const long = shape[0] * (1 - 0.1 * layer);
        add(petalFalls(h.phase, seed, layer), LOOSE[name], long * Math.min(1.1, shape[1] * 1.3), long, (decay) => {
          m.copy(h.matrix);
          tip.set(Math.cos(angle), 0.35 + 0.25 * layer, Math.sin(angle)).normalize();
          return { flex: h.now.flex, phase: h.phase };
        });
      });
    }
    leaves.forEach((mesh, kind) => mesh.userData.list.forEach((l, i) => {
      if (i % 4) return; // the rest shrivel away
      add(leafFalls(l.phase, l.tint), [0.2, 0.2, 0.05], kind ? 0.7 : 0.34, kind ? 0.7 : 0.9, () => { m.copy(l.matrix); tip.set(0, 1, 0); return l; });
    }));
    for (const l of bells.userData.list) add(bellFalls(l.phase, l.birth), [0.55, 0.15, 0.4], 0.5, 0.8, () => { m.copy(l.matrix); tip.set(0, 1, 0); return l; });
    this.items = items.sort((a, b) => a.when - b.when);
    this.next = 0; this.last = 0;

    const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.65 });
    material.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * 0.16;'); };
    this.mesh = new THREE.InstancedMesh(petalShape(), material, POOL);
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.loose = Array.from({ length: POOL }, (_, i) => {
      this.mesh.setMatrixAt(i, m.makeScale(0, 0, 0)); this.mesh.setColorAt(i, DRY);
      return { alive: false, pos: V(), speed: V(), q: new THREE.Quaternion(), axis: V(), size: V(), age: 0, seed: random() };
    });
    this.random = random; this.slot = 0;
  }

  /** `down` is gravity in the skull's own space. */
  tick(decay, figure, down, dt) {
    if (decay < this.last) this.next = this.items.findIndex((i) => i.when > decay);
    if (this.next < 0) this.next = this.items.length;
    this.last = decay;
    for (; this.next < this.items.length && this.items[this.next].when <= decay; this.next++) this.drop(this.items[this.next], decay, figure, down);
    let alive = 0;
    this.loose.forEach((l, i) => {
      if (!l.alive) return;
      alive++;
      l.age += dt;
      const flutter = l.age * (2.2 + l.seed) + l.seed * 40;
      // falls to a steady speed, sliding from side to side as a flat thing does
      l.speed.x += (Math.sin(flutter) * 0.42 - l.speed.x * 1.4) * dt;
      l.speed.z += (Math.cos(flutter * 0.8) * 0.3 - l.speed.z * 1.4) * dt;
      l.speed.y += (-(0.62 + 0.3 * l.seed) - l.speed.y) * 1.9 * dt;
      l.pos.addScaledVector(l.speed, dt);
      l.q.premultiply(q.setFromAxisAngle(l.axis, dt * (0.8 + 2 * l.seed) * Math.min(1, l.age * 1.5)));
      if (l.pos.y < -3) l.alive = false;
      size.copy(l.size).multiplyScalar(l.alive ? Math.min(1, 0.35 + l.age * 3) * Math.min(1, (l.pos.y + 3) * 1.6) : 0);
      this.mesh.setMatrixAt(i, m.compose(l.pos, l.q, size));
    });
    this.mesh.visible = alive > 0;
    this.mesh.instanceMatrix.needsUpdate = alive > 0;
  }

  drop(item, decay, figure, down) {
    const l = this.loose[this.slot], i = this.slot;
    this.slot = (this.slot + 1) % POOL;
    const from = item.place(decay); // sets m and tip
    const scale = side.setFromMatrixColumn(m, 0).length();
    at.setFromMatrixPosition(m);
    if (from.phase >= 0) at.addScaledVector(down, droop(from.flex, wilt(from.phase, decay)));
    tip.transformDirection(m); face.setFromMatrixColumn(m, 1);
    if (Math.abs(face.dot(tip)) > 0.99 * face.length()) face.setFromMatrixColumn(m, 2);
    at.addScaledVector(tip, item.h * scale * 0.5).applyMatrix4(figure.matrixWorld);
    tip.transformDirection(figure.matrixWorld); face.transformDirection(figure.matrixWorld);
    side.crossVectors(tip, face).normalize(); face.crossVectors(side, tip);
    l.q.setFromRotationMatrix(turn.makeBasis(side, tip, face));
    l.pos.copy(at); l.speed.set(0, 0, 0); l.age = 0; l.alive = true;
    l.axis.set(this.random() - 0.5, (this.random() - 0.5) * 0.6, this.random() - 0.5).normalize();
    l.size.set(item.w, item.h, item.h).multiplyScalar(scale);
    this.mesh.setColorAt(i, item.colour); this.mesh.instanceColor.needsUpdate = true;
  }

  /** The same puff of air that moves the other petals. */
  puff(ray, strength) {
    for (const l of this.loose) {
      if (!l.alive) continue;
      ray.closestPointToPoint(l.pos, at);
      at.subVectors(l.pos, at);
      const d = at.length();
      if (d < 1.1) l.speed.addScaledVector(at.normalize().addScaledVector(ray.direction, 0.45), 1.5 * strength * Math.exp(-d * d * 4));
    }
  }
  reset() { for (const l of this.loose) l.alive = false; this.mesh.visible = false; this.last = 0; this.next = 0; }
}
