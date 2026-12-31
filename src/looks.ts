// The five looks. Each one has a color treatment, which runs on the graphics chip
// for every pixel, and a layout for the words, which is drawn once onto a square.

export interface Look { name: string; about: string }

export const LOOKS: Look[] = [
  { name: '2 AM', about: 'Teal shadows, coral glow, heavy grain' },
  { name: 'First Snow', about: 'Cold, pale and mostly empty' },
  { name: 'Cassette', about: 'Faded color, light leaks, a spine down the side' },
  { name: 'Two Ink', about: 'Dots and two colors, like a printed poster' },
  { name: 'Contact Sheet', about: 'Nine frames from one roll of film' },
];

/** Fragment shader. "cover" is a position on the square cover, from 0 to 1. */
export const SHADER = `
precision highp float;
uniform sampler2D uVideo;
uniform sampler2D uWords;
uniform mat3 uToCover;   // from the screen to the cover
uniform mat3 uToScreen;  // from the cover to the screen
uniform vec2 uSize;      // of what's being drawn, in pixels
uniform float uTime;
uniform float uMirror;   // 1 when the picture is flipped like a mirror
uniform float uSaving;   // 1 when drawing the finished square
uniform float uShown;    // 0 to 1: how much of the frame has faded in
uniform float uHeld;     // 0 to 1: how long the hands have been still
uniform vec2 uCrop;      // how much of the frame to use, across and down
uniform vec2 uLevels;    // the darkest and brightest parts of the shot
uniform int uLook;

vec3 camera(vec2 p) {
  p = clamp(p, 0.001, 0.999);
  return texture2D(uVideo, vec2(mix(p.x, 1.0 - p.x, uMirror), p.y)).rgb;
}
vec3 scene(vec2 cover) {
  vec3 q = uToScreen * vec3((cover - 0.5) * uCrop + 0.5, 1.0);
  // Stretch the shot from dark to bright first, so the looks work in a dim room.
  return clamp((camera(q.xy / q.z) - uLevels.x) / (uLevels.y - uLevels.x), 0.0, 1.0);
}
float light(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float random(vec2 p) {
  vec3 q = fract(p.xyx * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float grain(vec2 cover, float cells) { return random(floor(cover * cells) + mod(floor(uTime * 12.0), 40.0) * 17.0) - 0.5; }

// 1. Dark areas go teal, bright areas go coral, and lights bleed into the dark.
vec3 twoAm(vec2 c) {
  float glow = 0.0;
  for (int i = 0; i < 16; i++) {
    float a = float(i) * 2.399; float r = 0.012 * sqrt(float(i) + 0.5) * 1.6;
    glow += smoothstep(0.62, 1.0, light(scene(c + vec2(cos(a), sin(a)) * r)));
  }
  glow /= 16.0;
  float l = light(scene(c));
  l = smoothstep(0.04, 0.96, l);
  vec3 tone = mix(vec3(0.012, 0.07, 0.10), vec3(0.05, 0.40, 0.43), smoothstep(0.0, 0.55, l));
  tone = mix(tone, vec3(1.0, 0.70, 0.62), smoothstep(0.5, 1.0, l));
  tone += vec3(0.95, 0.28, 0.30) * glow * 0.55;
  tone *= 1.0 - 0.55 * smoothstep(0.35, 0.85, length(c - 0.5));
  // Night comes in from the right, so the title always has something dark behind it.
  tone = mix(tone, vec3(0.01, 0.09, 0.12), smoothstep(0.58, 0.84, c.x) * 0.86);
  return tone + grain(c, 420.0) * 0.17;
}

// 2. Nearly all the color drains out, fog fills the top, and snow falls.
vec3 firstSnow(vec2 c) {
  float l = light(scene(c));
  vec3 tone = mix(vec3(0.36, 0.44, 0.55), vec3(0.95, 0.97, 1.0), smoothstep(0.02, 0.8, l));
  tone = mix(tone, vec3(0.93, 0.955, 0.985), 1.0 - smoothstep(0.22, 0.66, c.y));
  for (int i = 0; i < 3; i++) {
    float layer = float(i);
    float cells = 9.0 + layer * 8.0;
    vec2 p = c * cells + vec2(sin(uTime * 0.4 + layer * 2.0) * 0.6, -uTime * (0.9 - layer * 0.15));
    vec2 id = floor(p);
    vec2 spot = vec2(random(id + layer), random(id + 9.7 + layer)) * 0.7 + 0.15;
    float flake = smoothstep(0.13 - layer * 0.02, 0.03, length(fract(p) - spot)) * step(0.45, random(id + 3.3));
    tone = mix(tone, vec3(1.0), flake * (0.95 - layer * 0.2) * smoothstep(0.1, 0.7, c.y));
  }
  return tone + grain(c, 500.0) * 0.03;
}

// 3. An old tape: soft, faded, colors slightly out of line, light leaking in.
vec3 cassette(vec2 c) {
  vec3 tone = vec3(scene(c + vec2(0.006, 0.0)).r, scene(c).g, scene(c - vec2(0.006, 0.0)).b);
  tone = (tone + scene(c + vec2(0.0, 0.004)) + scene(c - vec2(0.0, 0.004))) / 3.0;
  tone = mix(vec3(light(tone)), tone, 0.72);
  tone = tone * vec3(0.80, 0.72, 0.66) + vec3(0.20, 0.13, 0.15);
  float leak = smoothstep(0.55, 1.05, c.x + 0.16 * sin(c.y * 4.0 + uTime * 0.5)) * (0.6 + 0.4 * sin(c.y * 2.3 + 1.0));
  tone = 1.0 - (1.0 - tone) * (1.0 - leak * vec3(1.0, 0.42, 0.20));
  float leak2 = smoothstep(0.75, 1.1, c.y + 0.1 * sin(c.x * 5.0 - uTime * 0.4)) * smoothstep(0.2, 0.7, c.x);
  tone = 1.0 - (1.0 - tone) * (1.0 - leak2 * vec3(0.85, 0.20, 0.55) * 0.7);
  tone += 0.015 * sin(c.y * 900.0) + grain(c, 380.0) * 0.06;
  return c.x < 0.17 ? vec3(0.95, 0.73, 0.70) : tone;
}

// 4. Midtones become dots of orange, darks become solid purple, slightly out of line.
float dots(vec2 c, float amount, float angle, float cells) {
  float s = sin(angle), k = cos(angle);
  vec2 p = mat2(k, -s, s, k) * c * cells;
  return smoothstep(0.09, -0.09, length(fract(p) - 0.5) - sqrt(clamp(amount, 0.0, 1.0)) * 0.72);
}
vec3 twoInk(vec2 c) {
  float a = light(scene(c + vec2(0.007, -0.004)));
  float b = light(scene(c));
  vec3 tone = vec3(0.86, 0.95, 0.90);
  tone = mix(tone, vec3(1.0, 0.47, 0.13), dots(c + 0.004, 1.0 - smoothstep(0.25, 0.85, a), 0.35, 62.0));
  tone = mix(tone, vec3(0.20, 0.10, 0.42), dots(c, 1.0 - smoothstep(0.10, 0.50, b), 1.10, 74.0));
  return tone + (random(floor(c * 600.0)) - 0.5) * 0.05;
}

// 5. The same shot nine times: a bit closer, a bit to the side, lighter or darker.
vec3 contactSheet(vec2 c) {
  vec2 p = (c - vec2(0.05, 0.045)) / vec2(0.90, 0.83) * 3.0;
  vec2 id = floor(p);
  vec2 inside = (fract(p) - vec2(0.05, 0.05)) / vec2(0.90, 0.78);
  if (id.x < 0.0 || id.y < 0.0 || id.x > 2.0 || id.y > 2.0) return vec3(0.075, 0.07, 0.085);
  if (inside.x < 0.0 || inside.y < 0.0 || inside.x > 1.0 || inside.y > 1.0) return vec3(0.075, 0.07, 0.085);
  float n = id.x + id.y * 3.0;
  float zoom = 1.0 - 0.09 * mod(n * 2.0, 5.0);
  vec2 shift = vec2(sin(n * 2.1), cos(n * 1.7)) * (1.0 - zoom) * 0.45;
  float l = light(scene((inside - 0.5) * zoom + 0.5 + shift));
  l = clamp((l - 0.5) * 1.35 + 0.5 + 0.09 * sin(n * 3.0), 0.0, 1.0);
  return vec3(l) * vec3(1.0, 0.985, 0.95) + grain(c, 460.0) * 0.08;
}

vec3 look(vec2 c) {
  vec3 tone;
  if (uLook == 0) tone = twoAm(c);
  else if (uLook == 1) tone = firstSnow(c);
  else if (uLook == 2) tone = cassette(c);
  else if (uLook == 3) tone = twoInk(c);
  else tone = contactSheet(c);
  vec4 words = texture2D(uWords, c);
  return mix(tone, words.rgb / max(words.a, 0.001), words.a);
}

void main() {
  vec2 here = gl_FragCoord.xy / uSize;
  if (uSaving > 0.5) { gl_FragColor = vec4(look(here), 1.0); return; } // rows come out top first
  here.y = 1.0 - here.y;
  vec3 tone = camera(here);
  if (uShown > 0.0) {
    vec3 q = uToCover * vec3(here, 1.0);
    vec2 c = q.xy / q.z;
    vec2 edge = min(c, 1.0 - c); // how far inside the frame, in cover units
    float inside = min(edge.x, edge.y);
    if (inside > 0.0 && q.z > 0.0) tone = mix(tone, look(c), uShown);
    else tone *= 1.0 - 0.45 * uShown;
    // A thin border that fills in, clockwise from the top left, as the hands hold still.
    if (abs(inside) < 0.012) {
      float around = c.y < 0.02 && c.x < 0.99 ? c.x : c.x > 0.98 ? 1.0 + c.y : c.y > 0.98 ? 2.0 + 1.0 - c.x : 3.0 + 1.0 - c.y;
      tone = mix(tone, max(around, 0.0) / 4.0 < uHeld ? vec3(1.0, 0.42, 0.16) : vec3(1.0), uShown);
    }
  }
  gl_FragColor = vec4(tone, 1.0);
}`;

export const VERTEX = 'attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }';

const FONT = '"Archivo Variable", "Helvetica Neue", sans-serif';

/** Draws the words for a look onto a clear square. */
export function drawWords(target: HTMLCanvasElement, look: number, title: string, artist: string): void {
  const S = (target.width = target.height = 1024);
  const g = target.getContext('2d')!;
  /** Writes one line, squeezing it if it's too long for its space. */
  const write = (text: string, x: number, y: number, size: number, weight: number, color: string, room: number, options: { stretch?: CanvasFontStretch; align?: CanvasTextAlign; turn?: number; fill?: boolean } = {}) => {
    g.save();
    g.translate(x, y);
    g.rotate(((options.turn ?? 0) * Math.PI) / 180);
    if ('fontStretch' in g) g.fontStretch = options.stretch ?? 'normal';
    g.font = `${weight} ${size}px ${FONT}`;
    g.fillStyle = color;
    g.textAlign = options.align ?? 'left';
    const width = g.measureText(text).width || 1;
    if (width > room || options.fill) g.scale(room / width, 1);
    g.fillText(text, 0, 0);
    g.restore();
  };

  if (look === 0) {
    write(title.toLowerCase(), S - 146, 64, 128, 300, '#ffc2b4', S - 300, { turn: 90, stretch: 'expanded' });
    write(artist.toLowerCase(), S - 62, S - 60, 34, 500, '#ffc2b4', 420, { align: 'right' });
  } else if (look === 1) {
    write(title, S / 2, 150, 34, 500, '#33435c', S * 0.7, { align: 'center' });
    write(artist, S / 2, 196, 25, 400, '#5b6c86', S * 0.7, { align: 'center' });
  } else if (look === 2) {
    write(title.toUpperCase(), 118, S - 60, 92, 800, '#5a1230', S - 380, { turn: -90, stretch: 'condensed' });
    write(artist, 80, 60, 32, 600, '#5a1230', 260, { turn: -90, align: 'right' });
    write('Side A', 116, 60, 32, 400, '#5a1230', 260, { turn: -90, align: 'right' });
    g.strokeStyle = '#5a1230';
    g.lineWidth = 3;
    g.strokeRect(22, 22, 130, S - 44);
  } else if (look === 3) {
    g.fillStyle = '#ff7821';
    g.fillRect(0, S * 0.79, S, S * 0.21);
    write(title.toUpperCase(), 40, S - 42, 218, 900, '#331a6b', S - 80, { stretch: 'ultra-condensed', fill: title.length > 5 });
    g.fillStyle = '#331a6b';
    g.fillRect(40, 40, Math.min(560, 60 + artist.length * 23), 62);
    write(artist, 62, 84, 40, 700, '#dbf2e6', 500);
  } else {
    for (let i = 0; i < 9; i += 1) {
      const x = (0.05 + ((i % 3) + 0.05) * 0.3) * S;
      const y = (0.045 + (Math.floor(i / 3) + 0.95) * (0.83 / 3)) * S;
      write(`${i + 14}`, x, y, 21, 600, '#f2b25c', 80);
      write(i % 2 ? '▸' : `${i + 14}A`, x + 0.24 * S, y, 19, 500, '#f2b25c', 60);
    }
    // One frame circled in grease pencil: the pick of the roll.
    g.strokeStyle = '#ff5a4d';
    g.lineWidth = 11;
    g.lineCap = 'round';
    g.beginPath();
    for (let a = -0.4; a < 6.5; a += 0.08) g.lineTo(S * 0.5 + Math.cos(a) * S * (0.158 + a * 0.003), S * 0.452 + Math.sin(a) * S * (0.132 + Math.sin(a * 2.3) * 0.004));
    g.stroke();
    write(title, 60, S - 48, 44, 700, '#f6f1e7', S * 0.55);
    write(artist, S - 60, S - 48, 30, 400, '#f6f1e7', S * 0.32, { align: 'right' });
  }
}
