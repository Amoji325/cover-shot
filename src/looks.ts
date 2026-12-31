// The looks. Each one repaints every pixel in a window, on the graphics chip. Some
// also have a drawing on top: see drawings.ts.
import type { Need } from './trackers';

export interface Look { name: string; about: string; needs?: Need[] }

export const LOOKS: Look[] = [
  { name: 'Dark Grain', about: 'Harsh black and white film' },
  { name: 'Motion Capture', about: 'A skeleton that follows you', needs: ['body', 'face'] },
  { name: 'Diagram', about: 'An ink drawing with labels', needs: ['face', 'body'] },
  { name: 'Normal Map', about: 'Carved out of colored light' },
  { name: 'Wireframe', about: 'A mesh over everything, and your face in 3D', needs: ['face'] },
  { name: '2 AM', about: 'Teal shadows, coral glow' },
  { name: 'Two Ink', about: 'Dots and two colors, like a poster' },
  { name: 'Cassette', about: 'Faded color and light leaks' },
  { name: 'First Snow', about: 'Cold, pale and mostly empty' },
  { name: 'Contact Sheet', about: 'Nine frames from one roll' },
];

export const VERTEX = `
attribute vec2 aCorner;
uniform mat3 uPlace; // from the window to the screen
varying vec2 vSpot;
void main() {
  vec2 p = (uPlace * vec3(aCorner, 1.0)).xy;
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
  vSpot = aCorner;
}`;

/** "c" is a spot in the window, 0 to 1 each way. "q" is the same spot with the
 *  window's shape taken into account, so dots stay round in a wide window. */
export const FRAGMENT = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec2 vSpot;
uniform sampler2D uVideo;
uniform sampler2D uDrawing;
uniform mat3 uFrom;    // from the window to the camera picture
uniform vec2 uShape;   // the window's width and height, if its area were 1
uniform vec2 uLevels;  // the darkest and brightest parts of what it shows
uniform float uTime;
uniform float uMirror; // 1 when the picture is flipped like a mirror
uniform float uShown;  // fades a new window in
uniform int uLook;     // -1 is the plain camera

vec3 camera(vec2 p) {
  p = clamp(p, 0.001, 0.999);
  return texture2D(uVideo, vec2(mix(p.x, 1.0 - p.x, uMirror), p.y)).rgb;
}
vec3 scene(vec2 c) {
  // Stretch from dark to bright first, so the looks work in a dim room.
  return clamp((camera((uFrom * vec3(c, 1.0)).xy) - uLevels.x) / (uLevels.y - uLevels.x), 0.0, 1.0);
}
float light(vec2 c) { return dot(scene(c), vec3(0.299, 0.587, 0.114)); }
float random(vec2 p) {
  vec3 q = fract(p.xyx * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float grain(vec2 q, float cells) { return random(floor(q * cells) + mod(floor(uTime * 12.0), 40.0) * 17.0) - 0.5; }
float soft(vec2 c, float r) {
  vec2 s = r / uShape;
  return (light(c) * 2.0 + light(c + vec2(s.x, 0.0)) + light(c - vec2(s.x, 0.0)) + light(c + vec2(0.0, s.y)) + light(c - vec2(0.0, s.y))) / 6.0;
}
/** Which way, and how fast, it gets brighter here. (The Sobel operator: OpenCV has the same one.) */
vec2 slope(vec2 c, float r) {
  vec2 s = r / uShape;
  float tl = light(c + vec2(-s.x, -s.y)), t = light(c + vec2(0.0, -s.y)), tr = light(c + vec2(s.x, -s.y));
  float l = light(c + vec2(-s.x, 0.0)), rr = light(c + vec2(s.x, 0.0));
  float bl = light(c + vec2(-s.x, s.y)), b = light(c + vec2(0.0, s.y)), br = light(c + vec2(s.x, s.y));
  return vec2(tr + 2.0 * rr + br - tl - 2.0 * l - bl, bl + 2.0 * b + br - tl - 2.0 * t - tr);
}

vec3 darkGrain(vec2 c, vec2 q) {
  float l = smoothstep(0.24, 0.86, soft(c, 0.002));
  l *= 1.0 - 0.7 * smoothstep(0.38, 0.85, length(c - 0.5));
  float clumps = grain(q, 210.0) * 0.6 + grain(q + 3.7, 430.0) * 0.6;
  l += clumps * (0.16 + 0.75 * l * (1.0 - l) * 1.6);
  return clamp(l, 0.0, 1.0) * vec3(0.96, 0.97, 0.95);
}

vec3 motionCapture(vec2 c, vec2 q) {
  float l = pow(light(c), 1.25);
  return l * vec3(0.15, 0.34, 0.29) + grain(q, 300.0) * 0.05;
}

vec3 diagram(vec2 c, vec2 q) {
  float ink = smoothstep(0.55, 1.5, length(slope(c, 0.0035)));
  float l = soft(c, 0.006);
  float across = abs(fract((q.x + q.y) * 52.0) - 0.5) * 2.0;
  float back = abs(fract((q.x - q.y) * 52.0) - 0.5) * 2.0;
  ink = max(ink, smoothstep(0.22, 0.02, across - (0.34 - l) * 0.9) * 0.8 * step(l, 0.40));
  ink = max(ink, smoothstep(0.22, 0.02, back - (0.15 - l) * 1.6) * 0.8 * step(l, 0.20));
  return mix(vec3(0.955, 0.968, 0.975), vec3(0.06, 0.09, 0.24), clamp(ink, 0.0, 1.0));
}

vec3 normalMap(vec2 c) {
  vec2 g = slope(c, 0.004) * 0.55 + slope(c, 0.016) * 0.45;
  return normalize(vec3(-g.x, g.y, 0.62)) * 0.5 + 0.5;
}

vec3 wireframe(vec2 c, vec2 q) {
  float h = soft(c, 0.014) * 0.5 + soft(c, 0.028) * 0.5;
  vec2 p = q * 30.0 + vec2(1.1, -2.4) * h; // brightness pushes the grid out of shape
  vec2 w = max(fwidth(p), 0.0001);
  vec2 near = abs(fract(p - 0.5) - 0.5) / w;
  vec2 lines = (1.0 - min(near, 1.0)) * (1.0 - smoothstep(0.3, 0.8, w));
  return mix(mix(vec3(0.23, 0.26, 0.33), vec3(0.55, 0.60, 0.69), h), vec3(0.95, 0.97, 1.0), max(lines.x, lines.y) * 0.8);
}

vec3 twoAm(vec2 c, vec2 q) {
  float glow = 0.0;
  for (int i = 0; i < 16; i++) {
    float a = float(i) * 2.399, r = 0.02 * sqrt(float(i) + 0.5);
    glow += smoothstep(0.62, 1.0, light(c + vec2(cos(a), sin(a)) * r / uShape));
  }
  glow /= 16.0;
  float l = smoothstep(0.04, 0.96, light(c));
  vec3 tone = mix(vec3(0.012, 0.07, 0.10), vec3(0.05, 0.40, 0.43), smoothstep(0.0, 0.55, l));
  tone = mix(tone, vec3(1.0, 0.70, 0.62), smoothstep(0.5, 1.0, l));
  tone += vec3(0.95, 0.28, 0.30) * glow * 0.55;
  tone *= 1.0 - 0.55 * smoothstep(0.35, 0.85, length(c - 0.5));
  return tone + grain(q, 420.0) * 0.17;
}

vec3 firstSnow(vec2 c, vec2 q) {
  vec3 tone = mix(vec3(0.36, 0.44, 0.55), vec3(0.95, 0.97, 1.0), smoothstep(0.02, 0.8, light(c)));
  tone = mix(tone, vec3(0.93, 0.955, 0.985), 1.0 - smoothstep(0.05, 0.55, c.y));
  for (int i = 0; i < 3; i++) {
    float layer = float(i);
    vec2 p = q * (9.0 + layer * 8.0) + vec2(sin(uTime * 0.4 + layer * 2.0) * 0.6, -uTime * (0.9 - layer * 0.15));
    vec2 id = floor(p);
    vec2 spot = vec2(random(id + layer), random(id + 9.7 + layer)) * 0.7 + 0.15;
    float flake = smoothstep(0.13 - layer * 0.02, 0.03, length(fract(p) - spot)) * step(0.45, random(id + 3.3));
    tone = mix(tone, vec3(1.0), flake * (0.95 - layer * 0.2) * smoothstep(0.1, 0.7, c.y));
  }
  return tone + grain(q, 500.0) * 0.03;
}

vec3 cassette(vec2 c, vec2 q) {
  vec3 tone = vec3(scene(c + vec2(0.006, 0.0)).r, scene(c).g, scene(c - vec2(0.006, 0.0)).b);
  tone = (tone + scene(c + vec2(0.0, 0.004)) + scene(c - vec2(0.0, 0.004))) / 3.0;
  tone = mix(vec3(dot(tone, vec3(0.299, 0.587, 0.114))), tone, 0.72) * vec3(0.80, 0.72, 0.66) + vec3(0.20, 0.13, 0.15);
  float leak = smoothstep(0.55, 1.05, c.x + 0.16 * sin(c.y * 4.0 + uTime * 0.5)) * (0.6 + 0.4 * sin(c.y * 2.3 + 1.0));
  tone = 1.0 - (1.0 - tone) * (1.0 - leak * vec3(1.0, 0.42, 0.20));
  float low = smoothstep(0.75, 1.1, c.y + 0.1 * sin(c.x * 5.0 - uTime * 0.4)) * smoothstep(0.2, 0.7, c.x);
  tone = 1.0 - (1.0 - tone) * (1.0 - low * vec3(0.85, 0.20, 0.55) * 0.7);
  return tone + 0.015 * sin(c.y * 900.0) + grain(q, 380.0) * 0.06;
}

float dots(vec2 q, float amount, float angle, float cells) {
  float s = sin(angle), k = cos(angle);
  return smoothstep(0.09, -0.09, length(fract(mat2(k, -s, s, k) * q * cells) - 0.5) - sqrt(clamp(amount, 0.0, 1.0)) * 0.72);
}
vec3 twoInk(vec2 c, vec2 q) {
  vec3 tone = mix(vec3(0.86, 0.95, 0.90), vec3(1.0, 0.47, 0.13), dots(q + 0.004, 1.0 - smoothstep(0.25, 0.85, light(c + vec2(0.007, -0.004))), 0.35, 62.0));
  tone = mix(tone, vec3(0.20, 0.10, 0.42), dots(q, 1.0 - smoothstep(0.10, 0.50, light(c)), 1.10, 74.0));
  return tone + (random(floor(q * 600.0)) - 0.5) * 0.05;
}

vec3 contactSheet(vec2 c, vec2 q) {
  vec3 film = vec3(0.075, 0.07, 0.085);
  vec2 p = (c - 0.04) / 0.92 * 3.0;
  vec2 id = floor(p);
  vec2 inside = (fract(p) - vec2(0.05, 0.05)) / vec2(0.90, 0.80);
  if (min(id.x, id.y) < 0.0 || max(id.x, id.y) > 2.0 || min(inside.x, inside.y) < 0.0 || max(inside.x, inside.y) > 1.0) return film;
  float n = id.x + id.y * 3.0;
  float zoom = 1.0 - 0.09 * mod(n * 2.0, 5.0);
  float l = light((inside - 0.5) * zoom + 0.5 + vec2(sin(n * 2.1), cos(n * 1.7)) * (1.0 - zoom) * 0.45);
  l = clamp((l - 0.5) * 1.35 + 0.5 + 0.09 * sin(n * 3.0), 0.0, 1.0);
  return l * vec3(1.0, 0.985, 0.95) + grain(q, 460.0) * 0.08;
}

void main() {
  vec2 c = vSpot;
  if (uLook < 0) { gl_FragColor = vec4(camera(c), 1.0); return; }
  vec2 q = c * uShape;
  vec3 tone;
  if (uLook == 0) tone = darkGrain(c, q);
  else if (uLook == 1) tone = motionCapture(c, q);
  else if (uLook == 2) tone = diagram(c, q);
  else if (uLook == 3) tone = normalMap(c);
  else if (uLook == 4) tone = wireframe(c, q);
  else if (uLook == 5) tone = twoAm(c, q);
  else if (uLook == 6) tone = twoInk(c, q);
  else if (uLook == 7) tone = cassette(c, q);
  else if (uLook == 8) tone = firstSnow(c, q);
  else tone = contactSheet(c, q);
  vec4 drawing = texture2D(uDrawing, c);
  gl_FragColor = vec4(tone * (1.0 - drawing.a) + drawing.rgb, uShown);
}`;
