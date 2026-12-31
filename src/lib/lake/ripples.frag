#version 300 es
precision highp float;
precision highp sampler2D;

// Adds the ripples up on one square tile of lake: the slope of the surface
// towards the camera, once for each of four distances (r, g, b, a = near to far).
uniform sampler2D uTable; // see rippleTable() in ripples.ts
uniform float uTime;      // 0 to 1 and round again
uniform float uSize;      // the tile, in pixels
out vec4 slope;

void main() {
  vec2 at = gl_FragCoord.xy / uSize;
  vec4 sum = vec4(0.);
  for (int i = 0; i < 128; i++) {
    vec4 wave = texelFetch(uTable, ivec2(i, 0), 0);
    vec4 strength = texelFetch(uTable, ivec2(i, 1), 0);
    sum += strength * cos(6.2831853 * (dot(wave.xy, at) - fract(wave.z * uTime) + wave.w));
  }
  slope = sum / 8. + .5;
}
