import * as THREE from 'three';

/** Loose petals. Position is a function of time, fading in with the last stretch of scroll. */
export function buildPetals(count, random) {
  const g = new THREE.PlaneGeometry(1, 1, 4, 5);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2, v = p.getY(i) + 0.5;
    p.setXYZ(i, u * 0.5 * Math.sin(Math.PI * (0.1 + 0.72 * v)), v - 0.5, 0.28 * u * u - 0.3 * (v - 0.5) ** 2);
  }
  g.computeVertexNormals();
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => random()), 4));
  const uniforms = { uFall: { value: 0 }, uTime: { value: 0 } };
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.55 });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aSeed; uniform float uFall, uTime; varying float vPick; varying float vAlong;
        mat3 spin(float a, float b){ float c = cos(a), s = sin(a), d = cos(b), e = sin(b);
          return mat3(c,0.,-s, 0.,1.,0., s,0.,c) * mat3(1.,0.,0., 0.,d,e, 0.,-e,d); }`)
      .replace('#include <beginnormal_vertex>', `
        float t = uTime * (0.045 + 0.03 * aSeed.w) + aSeed.x;
        float f = fract(t);
        mat3 turn = spin(uTime * (0.4 + aSeed.y) + aSeed.z * 6.3, uTime * (0.5 + aSeed.x) + aSeed.y * 6.3);
        vPick = fract(aSeed.z * 7.7); vAlong = uv.y;
        vec3 objectNormal = turn * normal;`)
      .replace('#include <begin_vertex>', `
        float size = (0.05 + 0.045 * aSeed.y) * uFall * smoothstep(0.0, 0.08, f) * (1.0 - smoothstep(0.9, 1.0, f));
        vec3 transformed = turn * position * size;
        transformed += vec3((aSeed.y - 0.5) * 4.6 + 0.35 * sin(uTime * 0.6 + aSeed.x * 20.0) + f * 0.5,
                            2.1 - f * 4.4, (aSeed.z - 0.4) * 2.8 + 0.2 * cos(uTime * 0.5 + aSeed.w * 20.0));`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vPick; varying float vAlong;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vPick > 0.45 ? vec3(0.76,0.06,0.035) : vec3(0.86,0.80,0.76), vec3(0.80,0.30,0.20), 0.25 * vAlong);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * 0.22;');
  };
  const mesh = new THREE.InstancedMesh(g, material, count);
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, new THREE.Matrix4());
  mesh.frustumCulled = false;
  mesh.userData.uniforms = uniforms;
  return mesh;
}

/** Pollen by day, fireflies by night. */
export function buildMotes(count, random) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [(random() - 0.5) * 6.5, (random() - 0.5) * 4.6, (random() - 0.5) * 4.5]).flat(), 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(Array.from({ length: count }, random), 1));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uTint: { value: new THREE.Color() }, uGlow: { value: 0 }, uScale: { value: 1 }, uFly: { value: 0 } },
    vertexShader: `attribute float aSeed; uniform float uTime, uScale, uFly; varying float vA;
      void main(){ float s = aSeed * 40.0; vec3 p = position + vec3(sin(uTime*0.21+s), sin(uTime*0.17+s*1.7), cos(uTime*0.19+s*0.6)) * (0.25 + 0.3 * uFly);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        float pulse = mix(0.6 + 0.4 * sin(uTime + s), pow(0.5 + 0.5 * sin(uTime * (0.7 + aSeed) + s), 3.0), uFly);
        vA = pulse * mix(1.0, step(aSeed, 0.4), uFly);
        gl_PointSize = uScale * (0.03 + 0.035 * aSeed) * mix(1.0, 2.2, uFly) / -mv.z; }`,
    fragmentShader: `uniform vec3 uTint; uniform float uGlow; varying float vA;
      void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.0);
        gl_FragColor = vec4(uTint * uGlow * (a * 0.55 + 0.8 * (1.0 - smoothstep(0.0, 0.35, d))) * vA, 1.0); }`,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = false; points.renderOrder = 5;
  return points;
}

/** The title hangs behind the skull, so the skull rises in front of it. */
export async function buildTitle(text) {
  // a blocked font should cost the lettering, not the whole scene
  await document.fonts.load('300 200px "Grenze Gotisch Variable"', text).catch(() => {});
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 640;
  const x = c.getContext('2d');
  x.font = '300 470px "Grenze Gotisch Variable", serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const w = x.measureText(text).width;
  x.translate(1024, 320); x.scale(Math.min(1, 1960 / w), Math.min(1, 1960 / w));
  x.fillStyle = '#fff'; x.fillText(text, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6 * 640 / 2048), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  mesh.position.set(0, 0.62, -1.3);
  mesh.renderOrder = -5;
  return mesh;
}
