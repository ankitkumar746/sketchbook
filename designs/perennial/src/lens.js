import { Effect, EffectAttribute } from 'postprocessing';
import { Uniform, Vector2 } from 'three';

/**
 * Shallow focus in one pass: each pixel gathers a small disc of neighbours, and a
 * neighbour only counts if its own blur is wide enough to reach here.
 * (Library depth of field uses about ten passes; that alone cost ~30 ms on a laptop GPU.)
 */
const LENS = /* glsl */ `
uniform float focus, range, strength; uniform vec2 pixel;
float blurOf(float depth){
  float z = -getViewZ(depth);
  return clamp((abs(z - focus) - range) * 0.55, 0.0, 1.0) * strength;
}
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor){
  if (strength < 0.01) { outputColor = inputColor; return; }
  float own = blurOf(depth), z0 = -getViewZ(depth);
  vec3 sum = inputColor.rgb; float total = 1.0;
  for (int i = 1; i <= 18; i++) {
    float f = sqrt(float(i) / 18.0), a = float(i) * 2.399963;
    vec2 at = uv + vec2(cos(a), sin(a)) * f * strength * pixel;
    float d = readDepth(at), b = blurOf(d);
    if (-getViewZ(d) > z0) b = min(b, own * 2.0); // what lies behind must not smear over sharp things
    float w = smoothstep(f * strength - 0.7, f * strength + 0.7, b);
    vec3 c = texture2D(inputBuffer, at).rgb;
    w *= 1.0 + 1.5 * smoothstep(0.7, 1.6, max(c.r, max(c.g, c.b)));
    sum += c * w; total += w;
  }
  outputColor = vec4(sum / total, inputColor.a);
}`;
export class LensEffect extends Effect {
  constructor() {
    super('LensEffect', LENS, {
      attributes: EffectAttribute.CONVOLUTION | EffectAttribute.DEPTH,
      uniforms: new Map([['focus', new Uniform(6)], ['range', new Uniform(1.15)], ['strength', new Uniform(0)], ['pixel', new Uniform(new Vector2())]]),
    });
  }
  /** Blur radius in CSS pixels at an 800 px tall window. */
  set(name, value) { this.uniforms.get(name).value = value; }
  get(name) { return this.uniforms.get(name).value; }
}
