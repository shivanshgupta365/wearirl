/**
 * Pass 0 — camera passthrough.
 *
 * The compositor's occlusion stack (TECH-PLAN §4.4) grows on top of this:
 *   pass 0  video            <- you are here
 *   pass 1  rear layer
 *   pass 2  garment mesh
 *   pass 3  skin re-composite
 *   pass 4  accessories
 *   pass 5  front hair
 */

export const PASSTHROUGH_VERT = /* glsl */ `#version 300 es
in vec2 aPos;
out vec2 vUv;

uniform vec2  uUvScale;   // <1 on an axis = crop that axis ("cover" fit)
uniform float uMirror;    // 1.0 = mirror horizontally

void main() {
  vec2 uv = aPos * 0.5 + 0.5;

  // WebGL texture origin is bottom-left; video data arrives top-left.
  uv.y = 1.0 - uv.y;

  // A mirror shows you your own reflection, not a video of you.
  uv.x = mix(uv.x, 1.0 - uv.x, uMirror);

  vUv = (uv - 0.5) * uUvScale + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

export const PASSTHROUGH_FRAG = /* glsl */ `#version 300 es
precision highp float;

in  vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;

void main() {
  fragColor = texture(uTex, vUv);
}`;

export const ACCESSORY_VERT = /* glsl */ `#version 300 es
in vec2 aPos;
in vec2 aUv;
out vec2 vUv;

void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

export const ACCESSORY_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform float uOpacity;

void main() {
  vec4 color = texture(uTex, vUv);
  fragColor = vec4(color.rgb, color.a * uOpacity);
}`;

export const MASKED_VIDEO_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform sampler2D uMask;
uniform vec2 uMaskTexel;
uniform int uMaskMode;

float selected(vec2 uv) {
  float category = floor(texture(uMask, uv).r * 255.0 + 0.5);
  if (uMaskMode == 1) return (category == 2.0 || category == 3.0) ? 1.0 : 0.0;
  return category == 1.0 ? 1.0 : 0.0;
}

void main() {
  float coverage = selected(vUv) * 0.4;
  coverage += selected(vUv + vec2(uMaskTexel.x, 0.0)) * 0.15;
  coverage += selected(vUv - vec2(uMaskTexel.x, 0.0)) * 0.15;
  coverage += selected(vUv + vec2(0.0, uMaskTexel.y)) * 0.15;
  coverage += selected(vUv - vec2(0.0, uMaskTexel.y)) * 0.15;
  if (coverage < 0.05) discard;
  vec4 video = texture(uTex, vUv);
  fragColor = vec4(video.rgb, smoothstep(0.08, 0.92, coverage));
}`;

export function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('gl.createShader returned null');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile failed: ${log}`);
  }
  return shader;
}

export function linkProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string,
): WebGLProgram {
  const vert = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const program = gl.createProgram();
  if (!program) throw new Error('gl.createProgram returned null');
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);

  // Shaders are refcounted by the program; safe to release our handles.
  gl.deleteShader(vert);
  gl.deleteShader(frag);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Program link failed: ${log}`);
  }
  return program;
}
