import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const file = (f) => new URL(`../public/${f}`, import.meta.url);
const garden = JSON.parse(fs.readFileSync(file('garden.json')));
await MeshoptDecoder.ready;
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).readBinary(new Uint8Array(fs.readFileSync(file('skull.glb'))));
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(prim.getAttribute('POSITION').getArray()), 3));
geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(prim.getIndices().getArray()), 1));
const bvh = new MeshBVH(geo);
const points = (a) => Array.from({ length: a.length / 3 }, (_, i) => new THREE.Vector3(...a.slice(i * 3, i * 3 + 3)));

test('stems never pass through bone once clear of their root', () => {
  for (const s of garden.stems) {
    const pts = points(s.pts);
    const start = s.twig ? 1 : Math.max(2, pts.findIndex((p) => p.distanceTo(pts[0]) > 0.1));
    for (let i = start; i < pts.length; i++) {
      const step = pts[i].clone().sub(pts[i - 1]);
      const hit = bvh.raycastFirst(new THREE.Ray(pts[i - 1], step.clone().normalize()), THREE.DoubleSide, 0, step.length());
      assert.equal(hit, null, `${s.kind} from ${s.site} crosses bone`);
    }
  }
});
test('every opening has stems and ferns, and every flower type appears', () => {
  for (const site of ['eyeL', 'eyeR', 'nose', 'jawL', 'jawR', 'templeL', 'templeR']) {
    assert.ok(garden.stems.some((s) => s.site === site), `${site} has no stems`);
    assert.ok(garden.fronds.some((s) => s.site === site), `${site} has no ferns`);
  }
  for (const kind of ['poppy', 'peony', 'gold', 'anemone', 'blossom', 'foxglove', 'sprig']) assert.ok(garden.stems.some((s) => s.kind === kind), kind);
});
test('everything finishes growing before the scroll ends', () => {
  for (const s of [...garden.stems, ...garden.fronds, ...garden.ivy]) {
    assert.ok(s.t0 > 0 && s.t0 < s.t1 && s.t1 <= 0.83, `${s.kind ?? 'plant'} ${s.t0}..${s.t1}`);
  }
});
test('flowers open one after another, not all at once', () => {
  const opening = garden.stems.filter((s) => !s.twig && !['sprig', 'foxglove'].includes(s.kind)).map((s) => s.t1).sort((a, b) => a - b);
  for (let i = 1; i < opening.length; i++) assert.ok(opening[i] - opening[i - 1] < 0.05, 'gap in the wave');
  for (const t of opening) assert.ok(opening.filter((u) => u >= t && u < t + 0.05).length <= opening.length * 0.4, 'too many together');
});
test('moss sits on the bone', () => {
  const m = fs.readFileSync(file('moss.bin'));
  const a = new Int16Array(m.buffer, m.byteOffset, m.length / 2);
  for (let i = 0; i < a.length; i += 8 * 37) {
    const d = bvh.closestPointToPoint(new THREE.Vector3(a[i], a[i + 1], a[i + 2]).divideScalar(8192), {}).distance;
    assert.ok(d < 0.002, `tuft ${i / 8} floats ${d}`);
  }
});
