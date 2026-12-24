// Bakes the skull and the garden. Run: npm run assets -- path/to/ScatteringSkull.glb
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { rng, noise3 } from '../src/rng.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const source = process.argv[2];
if (!source || !fs.existsSync(source)) {
  console.error('Usage: npm run assets -- path/to/ScatteringSkull.glb\nDownload: https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/ScatteringSkull');
  process.exit(1);
}
const PITCH = 0.5; // the scan leans back; this brings eye sockets and ears level
const TARGET_TRIANGLES = 90000;
const R = rng(20261224);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- skull ----------
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const src = await io.read(source);
const prim = src.getRoot().listMeshes()[0].listPrimitives()[0];
const attr = (n) => Float32Array.from(prim.getAttribute(n).getArray());
const full = new THREE.BufferGeometry();
full.setAttribute('position', new THREE.BufferAttribute(attr('POSITION'), 3));
full.setAttribute('normal', new THREE.BufferAttribute(attr('NORMAL'), 3));
full.setAttribute('uv', new THREE.BufferAttribute(attr('TEXCOORD_0'), 2));
full.computeBoundingBox();
const c = full.boundingBox.getCenter(V()), k = 2 / full.boundingBox.getSize(V()).y;
full.translate(-c.x, -c.y, -c.z).scale(k, k, k).rotateX(PITCH);
const [index] = MeshoptSimplifier.simplifyWithAttributes(
  Uint32Array.from(prim.getIndices().getArray()), full.attributes.position.array, 3,
  full.attributes.normal.array, 3, [0.4, 0.4, 0.4], null, TARGET_TRIANGLES * 3, 0.01);
const [remap, count] = MeshoptEncoder.reorderMesh(index, true, true);
const pick = (a, n) => { const o = new Float32Array(count * n); remap.forEach((to, from) => { if (to !== 0xffffffff) for (let i = 0; i < n; i++) o[to * n + i] = a[from * n + i]; }); return o; };
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(pick(full.attributes.position.array, 3), 3));
geo.setAttribute('normal', new THREE.BufferAttribute(pick(full.attributes.normal.array, 3), 3));
geo.setAttribute('uv', new THREE.BufferAttribute(pick(full.attributes.uv.array, 2), 2));
geo.setIndex(new THREE.BufferAttribute(index, 1));
const pos = geo.attributes.position, nor = geo.attributes.normal;
const bvh = new MeshBVH(geo.clone());
const cast = (o, d, far = 10) => bvh.raycastFirst(new THREE.Ray(o, d.clone().normalize()), THREE.DoubleSide, 0, far);
const nearest = (p) => bvh.closestPointToPoint(p, {});

// ---------- openings (measured on the unpitched scan, then pitched with it) ----------
const tilt = (v) => v.applyAxisAngle(V(1, 0, 0), PITCH);
const opening = (x, y, z, dx, dy, dz, r) => ({ at: tilt(V(x, y, z)), dir: tilt(V(dx, dy, dz)).normalize(), r });
const OPEN = {
  eyeL: opening(-0.34, 0.19, 0.60, -0.45, 0, 1, 0.10),
  eyeR: opening(0.37, 0.16, 0.58, 0.5, 0, 1, 0.08),
  nose: opening(0.0, 0.0, 0.86, 0, 0, 1, 0.045),
  jawL: opening(-0.50, -0.42, 0.62, -1, 0, 0.15, 0.09),
  jawR: opening(0.52, -0.42, 0.62, 1, 0, 0.15, 0.09),
  templeL: opening(-0.68, -0.12, 0.30, -0.35, 1, 0.1, 0.06),
  templeR: opening(0.70, -0.12, 0.30, 0.35, 1, 0.1, 0.06),
};

// ---------- moss: birth time for any point on the bone, 1 = never ----------
const openings = Object.values(OPEN);
function mossBirth(p, n) {
  const near = Math.min(...openings.map((o) => o.at.distanceTo(p)));
  const blotch = noise3(p.x * 2.3 + 9, p.y * 2.3, p.z * 2.3) * 0.65 + noise3(p.x * 6, p.y * 6 + 4, p.z * 6) * 0.35;
  const teeth = smooth(0.42, 0.2, p.distanceTo(tilt(V(0, -0.42, 1.0))));
  const forehead = smooth(0.75, 0.35, p.distanceTo(tilt(V(0.12, 0.62, 0.55))));
  const cheeks = smooth(0.62, 0.3, p.distanceTo(tilt(V(0.1, -0.22, 0.82))));
  const want = 0.36 * n.y + 0.5 * smooth(0.55, 0.1, near) + 0.3 * smooth(0.3, -0.9, p.z) + blotch * 1.15 - teeth * 1.5 - forehead * 0.75 - cheeks * 0.8;
  if (want < 0.74) return 1;
  return Math.min(0.6, 0.07 + 0.5 * smooth(1.5, 0.74, want));
}

// ---------- write skull.glb ----------
const doc = new Document();
const buf = doc.createBuffer();
const moss = new Uint8Array(count * 4);
for (let i = 0; i < count; i++) moss[i * 4] = Math.round(255 * mossBirth(V().fromBufferAttribute(pos, i), V().fromBufferAttribute(nor, i)));
const acc = (type, a, norm = false) => doc.createAccessor().setType(type).setArray(a).setNormalized(norm).setBuffer(buf);
const n8 = new Int8Array(count * 4);
for (let i = 0; i < count; i++) for (let j = 0; j < 3; j++) n8[i * 4 + j] = Math.round(127 * nor.array[i * 3 + j]);
const outPrim = doc.createPrimitive().setIndices(acc('SCALAR', index))
  .setAttribute('POSITION', acc('VEC3', pos.array))
  .setAttribute('NORMAL', acc('VEC3', nor.array))
  .setAttribute('TEXCOORD_0', acc('VEC2', geo.attributes.uv.array))
  .setAttribute('_MOSS', acc('VEC4', moss, true));
const ao = await sharp(Buffer.from(src.getRoot().listTextures()[0].getImage())).resize(1024, 1024).webp({ quality: 82 }).toBuffer();
fs.mkdirSync(PUBLIC, { recursive: true });
fs.writeFileSync(path.join(PUBLIC, 'skull-ao.webp'), ao);
doc.createScene().addChild(doc.createNode('Skull').setMesh(doc.createMesh('Skull').addPrimitive(outPrim)));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(path.join(PUBLIC, 'skull.glb'), doc);

// ---------- plants ----------
const round = (n) => Math.round(n * 1e4) / 1e4;
const flat = (pts) => pts.flatMap((p) => [round(p.x), round(p.y), round(p.z)]);
const jitter = (r) => V(R.range(-1, 1), R.range(-1, 1), R.range(-1, 1)).multiplyScalar(r);

/** True when the path keeps `gap` from bone after leaving its root and never crosses it. */
function clear(pts, gap, skip) {
  for (let i = skip; i < pts.length; i++) {
    if (nearest(pts[i]).distance < gap) return false;
    const step = pts[i].clone().sub(pts[i - 1]);
    if (cast(pts[i - 1], step, step.length())) return false;
  }
  return true;
}
const SAMPLES = 26;

/** A stem from the wall of an opening, out through it, then bending towards the light. */
function stemPath(site, lean, length) {
  for (let tries = 0; tries < 1500; tries++) {
    const loose = 1 + tries / 900;
    const exit = site.at.clone().add(jitter(site.r));
    const hit = cast(exit.clone().addScaledVector(site.dir, 0.02), site.dir.clone().negate().add(jitter(0.25)), 0.8);
    const root = hit ? hit.point : exit.clone().addScaledVector(site.dir, -0.12);
    const heading = lean.clone().add(jitter(0.32 * loose)).normalize();
    const out = exit.clone().addScaledVector(site.dir, 0.16 + 0.1 * R());
    const mid = out.clone().addScaledVector(heading, length * 0.42).addScaledVector(site.dir, length * 0.12);
    const tip = mid.clone().addScaledVector(heading, length * 0.42).addScaledVector(UP, length * 0.13).add(jitter(length * 0.06));
    const pts = new THREE.CatmullRomCurve3([root, exit, out, mid, tip], false, 'centripetal').getSpacedPoints(SAMPLES - 1);
    const leaves = pts.findIndex((p) => p.distanceTo(root) > 0.1);
    if (leaves > 0 && clear(pts, 0.02, Math.max(2, leaves))) return pts;
  }
  return null;
}

const HEAD = { poppy: 0.24, peony: 0.25, gold: 0.17, anemone: 0.2, blossom: 0.15 }; // open radius
const stems = [], fronds = [], tips = [];
let dropped = 0;
function plant(siteName, kind, n, lean, [lo, hi], [b0, b1]) {
  const site = OPEN[siteName];
  for (let i = 0; i < n; i++) {
    const length = R.range(lo, hi);
    // flower heads need elbow room
    let pts = null;
    for (let tries = 0; tries < 60; tries++) {
      const path = stemPath(site, V(...lean), length * (1 + tries / 200));
      if (!path) break;
      pts = path;
      if (!HEAD[kind] || tips.every((o) => o.p.distanceTo(path.at(-1)) > (o.r + HEAD[kind]) * 0.82)) break;
    }
    if (pts && HEAD[kind]) tips.push({ p: pts.at(-1), r: HEAD[kind] });
    if (!pts) { dropped++; continue; }
    let t0 = R.range(b0, b1), t1 = Math.min(0.74, t0 + 0.26 + 0.05 * length);
    if (HEAD[kind]) { // flowers take turns: golden-ratio steps spread the openings evenly
      t1 = 0.52 + 0.22 * ((tips.length * 0.618034) % 1);
      t0 = t1 - 0.22 - 0.06 * length;
    }
    const parent = { site: siteName, kind, pts: flat(pts), t0: round(t0), t1: round(t1), phase: round(R() * 6.28), size: round(R.range(0.8, 1.2)), hue: round(R()), flex: [0, round(length)] };
    stems.push(parent);
    if (kind !== 'blossom') continue;
    // side shoots, each with its own flower
    for (let j = 0; j < 3; j++) {
      const at = Math.floor(R.range(0.5, 0.94) * (SAMPLES - 1)), from = pts[at];
      const along = pts[at].clone().sub(pts[at - 1]).normalize();
      const side = jitter(1).cross(along).normalize();
      const len = R.range(0.1, 0.2);
      const child = new THREE.CatmullRomCurve3([from, from.clone().addScaledVector(side, len * 0.5).addScaledVector(along, len * 0.35), from.clone().addScaledVector(side, len * 0.8).addScaledVector(along, len * 0.8).addScaledVector(UP, len * 0.25)]).getSpacedPoints(7);
      if (!clear(child, 0.02, 1)) continue;
      const born = t0 + (t1 - t0) * (at / SAMPLES);
      stems.push({ ...parent, twig: true, pts: flat(child), t0: round(born), t1: round(Math.min(0.77, born + 0.14)), size: round(R.range(0.6, 0.95)), hue: round(R()), flex: [round(length * at / SAMPLES), round(length * at / SAMPLES + len)] });
    }
  }
}
function frond(siteName, n, lean, [lo, hi], [b0, b1]) {
  const site = OPEN[siteName];
  for (let i = 0; i < n; i++) {
    let made = false;
    for (let tries = 0; tries < 900 && !made; tries++) {
      const length = R.range(lo, hi);
      const base = site.at.clone().add(jitter(site.r * 0.8)).addScaledVector(site.dir, -0.05);
      const dir = site.dir.clone().multiplyScalar(0.55).add(V(...lean)).add(jitter(0.45)).normalize();
      // droop outwards, away from the skull's middle, and down
      const bend = V(base.x * 1.4, -0.8, 0.45).add(jitter(0.3));
      bend.addScaledVector(dir, -bend.dot(dir)).normalize();
      const pts = [];
      let p = base.clone();
      for (let s = 0; s <= 20; s++) {
        pts.push(p.clone());
        const a = 1.25 * (s / 20) ** 2;
        p.addScaledVector(dir, (Math.cos(a) * length) / 20).addScaledVector(bend, (Math.sin(a) * length) / 20);
      }
      if (!clear(pts, 0.035, 4)) continue;
      const t0 = R.range(b0, b1);
      fronds.push({ site: siteName, pos: flat([base]), dir: flat([dir]), bend: flat([bend]), len: round(length), t0: round(t0), t1: round(t0 + 0.36), phase: round(R() * 6.28), hue: round(R()) });
      made = true;
    }
    if (!made) dropped++;
  }
}

// Order of events: moss, ivy, ferns, leaves, stems with buds, then flowers one after another.
const FERN = [0.24, 0.4], LEAF = [0.26, 0.42], SPIKE = [0.32, 0.42];
// The face has to stay readable: plants leave the sockets low and outwards, never straight at the viewer.
plant('eyeL', 'peony', 1, [-0.8, 0.55, 0.45], [0.55, 0.75], LEAF);
plant('eyeL', 'poppy', 2, [-0.5, 0.95, 0.15], [0.9, 1.25], LEAF);
plant('eyeL', 'gold', 1, [-0.85, 0.2, 0.5], [0.45, 0.7], LEAF);
plant('eyeL', 'sprig', 6, [-0.85, -0.05, 0.4], [0.3, 0.65], LEAF);
frond('eyeL', 5, [-0.8, 0.5, 0.0], [0.55, 1.0], FERN);
plant('eyeR', 'anemone', 1, [0.9, 0.3, 0.35], [0.45, 0.7], LEAF);
plant('eyeR', 'blossom', 2, [0.95, -0.15, 0.35], [0.35, 0.6], LEAF);
plant('eyeR', 'sprig', 6, [0.9, -0.2, 0.4], [0.28, 0.55], LEAF);
frond('eyeR', 4, [0.95, 0.35, 0.0], [0.5, 0.9], FERN);
plant('nose', 'blossom', 1, [-0.3, -0.35, 0.8], [0.2, 0.3], LEAF);
plant('nose', 'sprig', 4, [0.1, -0.5, 0.7], [0.16, 0.3], LEAF);
frond('nose', 2, [0.2, -0.2, 0.6], [0.24, 0.34], FERN);
plant('jawL', 'foxglove', 1, [-0.75, 0.8, 0.1], [1.05, 1.25], SPIKE);
plant('jawL', 'anemone', 1, [-0.85, -0.05, 0.5], [0.45, 0.65], LEAF);
plant('jawL', 'sprig', 6, [-0.8, 0.1, 0.4], [0.3, 0.65], LEAF);
frond('jawL', 5, [-0.7, 0.25, 0.25], [0.55, 0.95], FERN);
plant('jawR', 'peony', 1, [0.9, 0.25, 0.45], [0.55, 0.8], LEAF);
plant('jawR', 'gold', 1, [0.9, -0.15, 0.45], [0.4, 0.6], LEAF);
plant('jawR', 'sprig', 6, [0.8, 0.1, 0.4], [0.3, 0.65], LEAF);
frond('jawR', 5, [0.7, 0.2, 0.25], [0.55, 0.95], FERN);
plant('templeL', 'anemone', 1, [-0.7, 0.85, 0.1], [0.75, 0.95], LEAF);
plant('templeR', 'foxglove', 1, [0.4, 1, 0], [1.0, 1.25], SPIKE);
plant('templeR', 'poppy', 1, [0.75, 0.85, 0.1], [0.8, 1.05], LEAF);
for (const [s, x] of [['templeL', -1], ['templeR', 1]]) {
  plant(s, 'sprig', 5, [x * 0.7, 0.6, 0], [0.35, 0.7], LEAF);
  frond(s, 5, [x * 0.6, 0.6, -0.1], [0.55, 0.9], FERN);
}

// ivy: walks over the bone, or hangs from it
const ivy = [];
const FACE = [OPEN.eyeL.at, OPEN.eyeR.at, OPEN.nose.at];
function crawl(start, dir, steps, t0) {
  const pts = [], normals = [];
  let p = start.clone(), d = dir.clone().normalize();
  for (let i = 0; i < steps; i++) {
    const h = nearest(p);
    const n = p.clone().sub(h.point);
    const f = cast(p.clone().addScaledVector(n.normalize(), 0.02), h.point.clone().sub(p).normalize().lengthSq() ? n.clone().negate() : UP, 0.3);
    p = h.point.clone().addScaledVector(n, 0.016);
    if (!Number.isFinite(n.x) || n.lengthSq() < 0.5 || !f) break;
    if (FACE.some((o) => o.distanceTo(p) < 0.3)) break;
    pts.push(p.clone()); normals.push(n.clone());
    const w = 9.5, turn = (noise3(p.x * w + start.x * 50, p.y * w, p.z * w) - 0.5) * 1.5;
    d.applyAxisAngle(n, turn).addScaledVector(UP, 0.07);
    d.addScaledVector(n, -d.dot(n)).normalize();
    p = p.clone().addScaledVector(d, 0.045).addScaledVector(n, 0.03);
  }
  if (pts.length < 12) { dropped++; return; }
  ivy.push({ pts: flat(pts), normals: flat(normals), t0: round(t0), t1: round(t0 + 0.0125 * pts.length), phase: round(R() * 6.28), hang: false });
}
for (const [name, n] of [['templeL', 5], ['templeR', 5], ['jawL', 2], ['jawR', 2]]) {
  for (let i = 0; i < n; i++) {
    const s = OPEN[name];
    const h = nearest(s.at.clone().add(jitter(0.2)).addScaledVector(s.dir, 0.25));
    const outward = h.point.clone().setY(0).normalize();
    crawl(h.point.clone().addScaledVector(outward, 0.02), V(R.range(-1, 1), 0.8, R.range(-0.8, 0.5)), Math.floor(R.range(24, 44)), R.range(0.12, 0.26));
  }
}
for (let i = 0; i < 200 && ivy.filter((v) => v.hang).length < 13; i++) {
  const h = cast(V(R.range(-0.65, 0.65), -3, R.range(-0.7, 0.9)), UP, 6);
  if (!h || h.point.z > 0.35) continue; // keep the chin, and the closing line under it, clear
  const len = R.range(0.25, 0.6), pts = [], sway = R() * 6.28;
  for (let j = 0; j < 24; j++) {
    const s = j / 23;
    pts.push(h.point.clone().add(V(Math.sin(s * 5 + sway) * 0.05 * s, 0.01 - s * len, Math.cos(s * 4 + sway) * 0.05 * s)));
  }
  if (!clear(pts, 0.01, 3)) continue;
  const t0 = R.range(0.22, 0.45);
  ivy.push({ pts: flat(pts), normals: null, t0: round(t0), t1: round(t0 + 0.12 + 0.2 * len), phase: round(sway), hang: true });
}

// moss tufts, and a few daisies where the moss is thick on top
const tufts = [], daisies = [];
const cum = [], tri = new THREE.Triangle();
let area = 0;
for (let i = 0; i < index.length; i += 3) { tri.setFromAttributeAndIndices(pos, index[i], index[i + 1], index[i + 2]); cum.push((area += tri.getArea())); }
const MOSS = 9000;
for (let i = 0; i < 90000 && tufts.length < MOSS; i++) {
  const t = R() * area;
  let lo = 0, hi = cum.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < t) lo = m + 1; else hi = m; }
  tri.setFromAttributeAndIndices(pos, index[lo * 3], index[lo * 3 + 1], index[lo * 3 + 2]);
  let u = R(), v = R(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
  const p = tri.a.clone().multiplyScalar(1 - u - v).addScaledVector(tri.b, u).addScaledVector(tri.c, v), n = tri.getNormal(V());
  const birth = mossBirth(p, n);
  if (birth >= 1) continue;
  if (cast(p.clone().addScaledVector(n, 0.01), n, 0.06)) continue; // squeezed in a crevice
  tufts.push([p, n, birth + 0.03 * R(), R.range(0.6, 1.3)]);
  if (n.y > 0.45 && p.y > 0.3 && birth < 0.6 && daisies.length < 16 && R() < 0.02 && !daisies.some((d) => d.p.distanceTo(p) < 0.09)) daisies.push({ p, n });
}
const bin = new Int16Array(tufts.length * 8);
tufts.forEach(([p, n, b, s], i) => bin.set([...[p.x, p.y, p.z].map((q) => q * 8192), ...[n.x, n.y, n.z].map((q) => q * 32767), b * 32767, s * 16384].map(Math.round), i * 8));
fs.writeFileSync(path.join(PUBLIC, 'moss.bin'), bin);
fs.writeFileSync(path.join(PUBLIC, 'garden.json'), JSON.stringify({
  stems, fronds, ivy,
  daisies: daisies.map(({ p, n }) => ({ pos: flat([p]), n: flat([n]), t0: round(R.range(0.56, 0.72)), size: round(R.range(0.7, 1.2)), hue: round(R()) })),
}));
const kb = (f) => `${f} ${(fs.statSync(path.join(PUBLIC, f)).size / 1024).toFixed(0)} KB`;
console.log({ triangles: index.length / 3, stems: stems.length, fronds: fronds.length, ivy: ivy.length, tufts: tufts.length, daisies: daisies.length, dropped });
console.log(['skull.glb', 'skull-ao.webp', 'garden.json', 'moss.bin'].map(kb).join(', '));
for (const s of Object.keys(OPEN)) console.log(s, stems.filter((x) => x.site === s && !x.twig).length, 'stems', fronds.filter((x) => x.site === s).length, 'fronds');
