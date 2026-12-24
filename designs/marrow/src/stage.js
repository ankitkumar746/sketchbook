import * as THREE from 'three';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, VignetteEffect,
  ToneMappingEffect, ToneMappingMode, NoiseEffect, BlendFunction,
} from 'postprocessing';
import { LensEffect } from './lens.js';
import { BACKDROPS } from './backdrops.js';
import { STIR } from './rng.js';

const NOISE = /* glsl */ `
${STIR}float h2(vec2 p){ uvec2 b = floatBitsToUint(p + 0.0); return float(stir(b.x + stir(b.y + 0x3c6ef373u)) >> 8) / 16777216.0; }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n2(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;
const SKY = /* glsl */ `
uniform vec3 top, low, glow; uniform vec2 glowAt, drift;
uniform float glowSize, disc, mist, shafts, foliage, stars, wall, grain, aspect, time;
varying vec2 vUv;
${NOISE}
// soft out-of-focus leaves: overlapping discs with a brighter rim, like a fast lens
float bokeh(vec2 p, float scale, float seed, float fill){
  p *= scale; vec2 c = floor(p); float s = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = c + vec2(x, y); float r = h2(g + seed);
    if (r > fill) continue;
    vec2 o = g + 0.5 + 0.7 * (vec2(h2(g + seed + 3.1), h2(g + seed + 7.7)) - 0.5);
    float d = length(p - o), R = 0.35 + 0.35 * h2(g + seed + 1.3);
    s += (1.0 - smoothstep(R - 0.14, R, d)) * (0.6 + 0.4 * smoothstep(R * 0.4, R, d)) * (0.35 + 0.65 * h2(g + seed + 9.0));
  }
  return s;
}
void main(){
  vec2 q = (vUv - 0.5) * vec2(aspect, 1.0) + drift;
  vec3 c = mix(low, top, smoothstep(-0.42, 0.6, q.y));
  vec2 gp = glowAt * vec2(min(aspect, 1.6) * 0.62, 0.55);
  float d = length(q - gp);
  c = mix(c, glow, exp(-d * d / (glowSize * glowSize * 0.42)) * 0.85);

  if (stars > 0.0) {
    vec2 s = q * 95.0, i = floor(s);
    float r = h2(i);
    float tw = 0.6 + 0.4 * sin(time * (0.6 + r * 2.0) + r * 90.0);
    c += stars * step(0.975, r) * (1.0 - smoothstep(0.02, 0.16 + 0.12 * h2(i + 4.0), length(fract(s) - 0.5))) * tw * smoothstep(-0.25, 0.4, q.y) * 0.8;
  }
  if (disc > 0.0) {
    float R = 0.135; vec2 m = (q - gp) / R;
    float inside = 1.0 - smoothstep(0.975, 1.0, length(m));
    float maria = smoothstep(0.42, 0.68, fbm(m * 1.7 + 4.0));
    c = mix(c, vec3(0.92, 0.93, 1.0) * (1.12 - 0.42 * maria - 0.12 * fbm(m * 9.0)) * (1.0 - 0.18 * dot(m, m)), inside * disc);
  }
  if (foliage > 0.0) {
    float far = 0.0;
    for (int i = 0; i < 3; i++) {
      float f = float(i), x = q.x * (2.1 + f) + f * 5.7 + drift.x * (1.0 + f);
      float trunk = smoothstep(0.60, 0.78, n2(vec2(x * 1.7, q.y * 0.35 + f * 9.0)));
      far = max(far, trunk * (0.75 - 0.2 * f));
    }
    c = mix(c, top * 0.42, far * foliage * 0.75);
    float canopy = smoothstep(0.05, 0.62, abs(q.x) * 0.75 + q.y * 0.65 + 0.25 * fbm(q * 2.2) - 0.12);
    float under = smoothstep(0.12, 0.55, -q.y + 0.22 * fbm(q * 3.0 + 8.0) - 0.05);
    float edge = max(canopy, under);
    c = mix(c, top * 0.5, edge * foliage * 0.7);
    c += foliage * mix(low, glow, 0.45) * bokeh(q + drift * 0.6, 7.0, 2.0, 0.55) * 0.13 * (0.35 + edge);
    c += foliage * glow * bokeh(q + drift, 12.0, 11.0, 0.3) * 0.12 * canopy;
  }
  if (shafts > 0.0) {
    vec2 s = q - gp - vec2(0.0, 0.55); float a = atan(s.x, -s.y);
    float beams = smoothstep(0.42, 0.8, n2(vec2(a * 9.0, time * 0.05)) * 0.65 + n2(vec2(a * 23.0, 5.0 - time * 0.04)) * 0.35);
    c += glow * beams * shafts * 0.34 * (1.0 - smoothstep(0.3, 2.0, length(s)));
  }
  if (mist > 0.0) {
    float m = fbm(vec2(q.x * 1.6 + time * 0.015, q.y * 3.4 - time * 0.006));
    c = mix(c, mix(low, glow, 0.35), mist * smoothstep(0.15, 1.05, m + 0.5 * (1.0 - smoothstep(-0.5, 0.4, q.y))) * 0.85);
  }
  if (grain > 0.0) {
    float fibre = fbm(q * vec2(150.0, 170.0)) - 0.47, stain = fbm(q * 2.4 + 3.0) - 0.47;
    c *= 1.0 + grain * (fibre * 0.075 + stain * 0.11);
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const FULL = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }';
const color = (hex) => new THREE.Color(hex);

export class Stage {
  constructor(canvas, tier) {
    this.tier = tier;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.NoToneMapping; // done in post
    this.renderer = renderer;
    this.frameCount = 0;
    renderer.shadowMap.autoUpdate = false;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.5, 40);
    this.look = { x: 0, y: 0 };

    this.sky = new THREE.ShaderMaterial({
      vertexShader: FULL, fragmentShader: SKY, depthWrite: false,
      uniforms: Object.fromEntries(Object.entries({
        top: color(0), low: color(0), glow: color(0), glowAt: new THREE.Vector2(), drift: new THREE.Vector2(),
        glowSize: 1, disc: 0, mist: 0, shafts: 0, foliage: 0, stars: 0, wall: 0, grain: 0, aspect: 1, time: 0,
      }).map(([k, value]) => [k, { value }])),
    });
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.sky);
    sky.frustumCulled = false; sky.renderOrder = 10; // last of the solid things, so hidden sky costs nothing
    this.scene.add(sky);

    const key = new THREE.DirectionalLight(0xffffff, 1);
    key.position.set(-3.2, 4.6, 4.4);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(tier.shadow);
    Object.assign(key.shadow.camera, { left: -3.1, right: 3.1, top: 3.1, bottom: -3.1, near: 1, far: 14 });
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 3.5;
    this.key = key;
    this.rim = new THREE.DirectionalLight(0xffffff, 1);
    this.rim.position.set(3.6, 2.4, -4.2);
    this.ambient = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
    this.scene.add(key, key.target, this.rim, this.ambient);
    this.scene.environment = this.softboxes();

    // A wall that only shows shadow. Used by the botanical plate.
    this.wall = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), new THREE.ShadowMaterial({ color: 0x24322f, transparent: true }));
    this.wall.position.z = -1.6; this.wall.receiveShadow = true;
    this.scene.add(this.wall);

    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: tier.samples });
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (tier.dof) {
      this.dof = new LensEffect();
      this.dofPass = new EffectPass(this.camera, this.dof);
      this.composer.addPass(this.dofPass);
    }
    this.bloom = new BloomEffect({ mipmapBlur: true, intensity: 0.5, luminanceThreshold: 0.82, luminanceSmoothing: 0.25, radius: 0.7 });
    this.vignette = new VignetteEffect({ offset: 0.32, darkness: 0.42 });
    const noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
    noise.blendMode.opacity.value = 0.035;
    this.composer.addPass(new EffectPass(this.camera, this.bloom, new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), this.vignette, noise));

    this.blend = Object.fromEntries(Object.keys(BACKDROPS).map((k) => [k, 0]));
  }

  /** The reflection map lives only on the GPU, so it has to be redrawn after a lost context. */
  relight() {
    this.scene.environment = this.softboxes();
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Neutral studio reflections. Colour comes from the lights, so one map serves every backdrop. */
  softboxes() {
    const room = new THREE.Scene();
    const panel = (w, h, x, y, z, v) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m);
    };
    room.background = new THREE.Color(0.16, 0.16, 0.16);
    panel(5, 4, -5, 5, 4, 3.2); panel(3, 6, 6, 2, -3, 2.6); panel(8, 8, 0, 8, 0, 1.1); panel(6, 2, 0, -1, 7, 0.5);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const map = pmrem.fromScene(room, 0.05).texture;
    pmrem.dispose();
    return map;
  }

  /** Weighted average over backdrops, so switching cross-fades instead of cutting. */
  mix(field, m) {
    let total = 0, sum = null;
    for (const [name, w] of Object.entries(this.blend)) {
      if (w <= 0.0005) continue;
      const raw = BACKDROPS[name][field];
      const pair = Array.isArray(raw) && field !== 'glowAt' ? raw : [raw, raw];
      if (typeof pair[0] === 'string') {
        sum ??= new THREE.Color(0, 0, 0);
        sum.add(color(pair[0]).lerp(color(pair[1]), m).multiplyScalar(w));
      } else if (field === 'glowAt') {
        sum ??= new THREE.Vector2();
        sum.add(new THREE.Vector2(...raw).multiplyScalar(w));
      } else sum = (sum ?? 0) + (pair[0] + (pair[1] - pair[0]) * m) * w;
      total += w;
    }
    return typeof sum === 'number' ? sum / total : sum.multiplyScalar(1 / total);
  }

  setBackdrop(name, amount) {
    let moving = false;
    for (const k in this.blend) {
      const to = k === name ? 1 : 0;
      this.blend[k] += (to - this.blend[k]) * amount;
      if (Math.abs(to - this.blend[k]) < 0.002) this.blend[k] = to;
      else moving = true;
    }
    return moving;
  }

  light(m, time) {
    const s = this.sky.uniforms;
    for (const k of ['top', 'low', 'glow', 'glowAt']) s[k].value.copy(this.mix(k, m));
    for (const k of ['glowSize', 'disc', 'mist', 'shafts', 'foliage', 'stars', 'wall', 'grain']) s[k].value = this.mix(k, m);
    s.time.value = time;
    this.key.color.copy(this.mix('key', m)); this.key.intensity = this.mix('keyPower', m);
    this.rim.color.copy(this.mix('rim', m)); this.rim.intensity = this.mix('rimPower', m);
    this.ambient.color.copy(this.mix('ambient', m)); this.ambient.groundColor.copy(this.mix('bounce', m));
    const a = this.mix('ambientPower', m);
    this.ambient.intensity = a; this.scene.environmentIntensity = a * 0.38;
    this.wall.material.opacity = s.wall.value; this.wall.visible = s.wall.value > 0.01;
  }

  /** Pulls the camera back on narrow screens so the flowers stay in frame. */
  frame(distance, x, y) {
    const d = distance * this.fit;
    this.look.x += (x - this.look.x) * 0.05;
    this.look.y += (y - this.look.y) * 0.05;
    this.camera.position.set(this.look.x * 0.42, 0.12 + this.look.y * 0.22, d);
    this.camera.lookAt(0, 0.02, 0);
    this.sky.uniforms.drift.value.set(this.look.x * 0.025, this.look.y * 0.015);
    if (this.dof) this.dof.set('focus', d - 0.55);
  }

  /** Shadows move slowly, so in live play they refresh every other frame. */
  render(fresh) {
    if (fresh || this.frameCount++ % 2 === 0) this.renderer.shadowMap.needsUpdate = true;
    this.composer.render();
  }

  get fit() { return Math.max(1, Math.pow(0.95 / this.camera.aspect, 0.88)); }

  resize(w, h, dpr) {
    this.renderer.setPixelRatio(dpr);
    this.composer.setSize(w, h, false);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.sky.uniforms.aspect.value = w / h;
    this.dof?.get('pixel').set(1 / w, 1 / h).multiplyScalar(h / 800);
  }
}
