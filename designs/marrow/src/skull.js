import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { U, CRUMBLE } from './plants/shared.js';
import { STIR } from './rng.js';

const NOISE3 = /* glsl */ `
${STIR}float h3(vec3 p){ uvec3 b = floatBitsToUint(p + 0.0); return float(stir(b.x + stir(b.y + stir(b.z + 0x3c6ef373u))) >> 8) / 16777216.0; }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;

/** Old bone: ivory, darker in hollows, pitted, with moss staining where moss will grow. */
export async function loadSkull(base, file) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [gltf, ao] = await Promise.all([file.then((r) => r.arrayBuffer()).then((data) => loader.parseAsync(data, base)), new THREE.TextureLoader().loadAsync(`${base}skull-ao.webp`)]);
  ao.flipY = false; ao.anisotropy = 4;
  let mesh;
  gltf.scene.traverse((o) => { if (o.isMesh) mesh = o; });
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, aoMap: ao, aoMapIntensity: 1 });
  material.onBeforeCompile = (s) => {
    for (const k of ['uStand', 'uBare', 'uOrder', 'uDecay']) s.uniforms[k] = U[k];
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 _moss; varying float vMoss, vOrder; varying vec3 vBone;${CRUMBLE}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMoss = _moss.x; vOrder = orderOf(vMoss); vBone = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uDecay; varying float vMoss, vOrder; varying vec3 vBone; uniform float uStand;${CRUMBLE}${NOISE3}\nfloat gMoss; uniform mat3 normalMatrix;
float relief(vec3 p){ return n3(p * 31.0) * 0.5 + n3(p.yzx * 73.0 + p * 21.0) * 0.22; }`)
      .replace('#include <color_fragment>', `
        float cavity = texture2D(aoMap, vAoMapUv).r;
        float broad = n3(vBone * 3.1) * 0.6 + n3(vBone * 8.3) * 0.4;
        float fine = n3(vBone * 38.0), pits = n3(vBone.zxy * 71.0 + vBone * 29.0);
        vec3 bone = mix(vec3(0.72,0.60,0.42), vec3(0.83,0.76,0.62), smoothstep(0.25, 0.75, broad));
        bone = mix(bone, vec3(0.50,0.34,0.18), 0.55 * smoothstep(0.52, 0.86, n3(vBone * 5.2 + 7.0)) * (0.5 + 0.5 * fine));
        bone = mix(vec3(0.17,0.095,0.045), bone, smoothstep(0.05, 0.72, cavity + 0.12 * (fine - 0.5)));
        bone *= 1.0 - 0.16 * smoothstep(0.6, 0.95, pits);
        gMoss = smoothstep(vMoss - 0.02, vMoss + 0.18, uStand) * (1.0 - step(0.985, vMoss)) * (1.0 - crumbled(vOrder));
        gMoss *= smoothstep(0.05, 0.6, gMoss + fine * 0.55 - 0.1);
        vec3 green = mix(vec3(0.035,0.06,0.014), vec3(0.12,0.16,0.035), fine);
        green = mix(green, mix(vec3(0.05,0.03,0.014), vec3(0.17,0.11,0.05), fine), smoothstep(0.0, 0.9, uDecay * 1.3 - 0.3 * broad)); // dead moss
        diffuseColor.rgb = mix(bone, green, gMoss * 0.92);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness + 0.18 * (fine - 0.4), 0.95, gMoss);')
      .replace('#include <normal_fragment_maps>', `
        {
          // slope of the surface noise, sampled in 3D so it needs no UVs and stays smooth
          const float e = 0.004;
          float r0 = relief(vBone);
          vec3 slope = vec3(relief(vBone + vec3(e,0.,0.)), relief(vBone + vec3(0.,e,0.)), relief(vBone + vec3(0.,0.,e))) - r0;
          vec3 g = normalMatrix * (slope / e) * 0.0075;
          normal = normalize(normal - (g - normal * dot(g, normal)));
        }`)
      // light bleeds a little past the terminator, as it does in bone
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0,0.62,0.38) * directionalLights[0].color * 0.16 * (1.0 - gMoss)
            * smoothstep(-0.45, 0.05, dot(normal, directionalLights[0].direction)) * (1.0 - smoothstep(0.05, 0.5, dot(normal, directionalLights[0].direction))) * RECIPROCAL_PI;
        #endif`);
  };
  mesh.material = material;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
