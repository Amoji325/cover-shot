// What some looks draw on top of the picture: skeletons, a 3D face, labels.
import { mix, within, type Box, type Point } from './frame';
import { LOOKS } from './looks';
import type { Seen, Spot } from './trackers';

export const FONT = '"Archivo Variable", "Helvetica Neue", sans-serif';
export interface Words { title: string; artist: string }
type G = CanvasRenderingContext2D;

/** Draws a look's drawing onto a clear canvas. "from" is the part of the camera picture the window shows. */
export function draw(g: G, look: number, from: Box, seen: Seen, number: number, { title, artist }: Words): void {
  const { width: W, height: H } = g.canvas;
  const at = (p: Point): Point => { const spot = within(from, p); return { x: spot.x * W, y: spot.y * H }; };
  const unit = Math.min(W, H) / 100;
  switch (LOOKS[look]?.name) {
    case 'Motion Capture': return skeleton(g, at, unit, seen);
    case 'Wireframe': return seen.face ? head(g, at, unit, seen.face, W / from.w) : undefined;
    case 'Diagram': return labels(g, at, unit, seen, number);
    case 'Contact Sheet': film(g, unit);
  }
  if (title || artist) words(g, look, unit, title, artist);
}
/** Looks whose drawing changes all the time, not just when the window changes shape. */
export const isAlive = (look: number) => ['Motion Capture', 'Wireframe', 'Diagram'].includes(LOOKS[look]!.name);
export const hasDrawing = (look: number, { title, artist }: Words) =>
  isAlive(look) || LOOKS[look]!.name === 'Contact Sheet' || ((title || artist) && look >= FIRST_WITH_WORDS);

const FIRST_WITH_WORDS = 5; // the looks from 2 AM on

const visible = (p?: Spot): p is Spot => !!p && (p.visibility ?? 1) > 0.5;

/** Spots on the face where an actor's markers would go. */
const MARKERS = [10, 152, 234, 454, 172, 397, 103, 332, 70, 105, 107, 336, 334, 300, 33, 133, 159, 145, 263, 362, 386, 374, 168, 1, 98, 327, 50, 280, 205, 425, 61, 291, 0, 17, 40, 270];
const FINGERS = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]];
const [LEFT, RIGHT, MIDDLE] = ['#4fd6ff', '#ff8f4a', '#f4f7f5'];
const BONES: [string, number[]][] = [
  [MIDDLE, [11, 12, 24, 23, 11]], [LEFT, [11, 13, 15]], [RIGHT, [12, 14, 16]], [LEFT, [23, 25, 27, 31]], [RIGHT, [24, 26, 28, 32]],
];

function line(g: G, points: Point[], color: string, width: number) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  points.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.stroke();
}
function dot(g: G, { x, y }: Point, radius: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, radius, 0, 7);
  g.fill();
}

function skeleton(g: G, at: (p: Point) => Point, unit: number, { body, face, hands, trails }: Seen) {
  g.lineCap = g.lineJoin = 'round';
  // Where each hand has just been, fading out.
  trails.forEach((trail, n) => {
    const path = trail.map(at);
    for (let i = 1; i < path.length; i += 1) {
      g.globalAlpha = (i / path.length) ** 2 * 0.8;
      line(g, [path[i - 1]!, path[i]!], n ? RIGHT : LEFT, unit * 0.7);
    }
  });
  g.globalAlpha = 1;
  if (body) {
    for (const [color, chain] of BONES) {
      for (let i = 1; i < chain.length; i += 1) {
        const [a, b] = [body[chain[i - 1]!], body[chain[i]!]];
        if (visible(a) && visible(b)) line(g, [at(a), at(b)], color, unit * 1.2);
      }
    }
    if (visible(body[11]) && visible(body[12]) && visible(body[0])) {
      const neck = mix(body[11], body[12], 0.5);
      line(g, [at(neck), at(face ? mix(neck, face[152]!, 0.92) : mix(neck, body[0], 0.55))], MIDDLE, unit * 1.2);
      if (!face) {
        const [nose, ear] = [at(body[0]), at(body[7] ?? body[0])];
        g.strokeStyle = MIDDLE;
        g.lineWidth = unit * 0.7;
        g.beginPath();
        g.arc(nose.x, nose.y, Math.max(unit * 4, Math.hypot(ear.x - nose.x, ear.y - nose.y) * 1.15), 0, 7);
        g.stroke();
      }
    }
    body.forEach((p, i) => { if ((i > 10 ? [11, 12, 13, 14, 23, 24, 25, 26] : face ? [] : [0, 2, 5, 9, 10]).includes(i) && visible(p)) dot(g, at(p), unit * (i < 11 ? 0.8 : 1.6), '#ffffff'); });
  }
  if (face) {
    // Markers on the face, joined along the brows, eyes, lips and jaw.
    const lines = (window as unknown as { FACEMESH_CONTOURS?: [number, number][] }).FACEMESH_CONTOURS ?? [];
    g.strokeStyle = '#d9a6ff';
    g.lineWidth = unit * 0.35;
    g.beginPath();
    for (const [a, b] of lines) { const [p, q] = [at(face[a]!), at(face[b]!)]; g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); }
    g.stroke();
    for (const i of MARKERS) dot(g, at(face[i]!), unit * 0.75, '#ffffff');
  }
  g.font = `500 ${unit * 3.4}px ${FONT}`;
  hands.forEach((hand) => {
    for (const chain of FINGERS) line(g, chain.map((i) => at(hand[i]!)), '#c9f56a', unit * 0.7);
    hand.forEach((p) => dot(g, at(p), unit * 0.85, '#ffffff'));
    // The position the tracker reports, next to the wrist.
    const [wrist, spot] = [at(hand[0]!), hand[0]!];
    g.fillStyle = '#ffffff';
    g.fillText(`x ${spot.x.toFixed(2)}  y ${(1 - spot.y).toFixed(2)}`, wrist.x + unit * 3, wrist.y + unit * 4);
  });
}

/** The 468 face points, joined into triangles and lit from one side. */
function head(g: G, at: (p: Point) => Point, unit: number, face: Spot[], scale: number) {
  const edges = (window as unknown as { FACEMESH_TESSELATION?: [number, number][] }).FACEMESH_TESSELATION;
  if (!edges) return;
  const spots = face.map((p) => ({ ...at(p), z: (p.z ?? 0) * scale }));
  const triangles: { corners: { x: number; y: number }[]; turn: number; shade: number }[] = [];
  for (let i = 0; i + 2 < edges.length; i += 3) {
    const [a, b, c] = [spots[edges[i]![0]]!, spots[edges[i + 1]![0]]!, spots[edges[i + 2]![0]]!];
    const [u, v] = [{ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z }];
    const n = { x: u.y * v.z - u.z * v.y, y: u.z * v.x - u.x * v.z, z: u.x * v.y - u.y * v.x };
    const size = Math.hypot(n.x, n.y, n.z) || 1;
    const facing = Math.sign(n.z) || 1;
    triangles.push({ corners: [a, b, c], turn: n.z, shade: Math.max(0, ((n.x * -0.45 + n.y * -0.5) * facing + Math.abs(n.z) * 0.74) / size) });
  }
  g.lineJoin = 'round';
  g.lineWidth = unit * 0.22;
  for (const { corners, shade } of triangles) {
    const tone = (from: number, to: number) => Math.round(from + (to - from) * shade);
    g.fillStyle = `rgb(${tone(38, 196)} ${tone(43, 206)} ${tone(58, 226)})`;
    g.strokeStyle = 'rgb(247 250 255 / 0.75)';
    g.beginPath();
    corners.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
    g.fill();
    g.stroke();
  }
}

/** Spreads labels down a column so none overlap, staying close to where they want to be. */
export function spread(wanted: number[], gap: number, top: number, bottom: number): number[] {
  const placed = [...wanted];
  for (let i = 0; i < placed.length; i += 1) placed[i] = Math.max(placed[i]!, i ? placed[i - 1]! + gap : top);
  for (let i = placed.length - 1; i >= 0; i -= 1) placed[i] = Math.min(placed[i]!, i < placed.length - 1 ? placed[i + 1]! - gap : bottom);
  return placed;
}

const PARTS: [string, number][] = [['ear', 8], ['shoulder', 11], ['elbow', 14], ['elbow', 13]];
const ROUGH_FACE: [string, number][] = [['eye', 2], ['nose', 0], ['mouth', 9]];
const FINE_FACE: [string, number][] = [['eye', 468], ['nose', 1], ['mouth', 61], ['chin', 152], ['eyebrow', 334]];

function labels(g: G, at: (p: Point) => Point, unit: number, { body, face, hands }: Seen, number: number) {
  const { width: W, height: H } = g.canvas;
  const found: { name: string; spot: Point }[] = [];
  // The face tracker is more exact, so use it for the face when it's running.
  if (face) for (const [name, i] of FINE_FACE) found.push({ name, spot: at(i === 468 ? mix(face[33]!, face[133]!, 0.5) : face[i]!) });
  if (body) for (const [name, i] of [...(face ? [] : ROUGH_FACE), ...PARTS]) if (visible(body[i])) found.push({ name, spot: at(body[i]) });
  for (const hand of hands) found.push({ name: 'thumb', spot: at(hand[4]!) }, { name: 'index finger', spot: at(hand[8]!) }, { name: 'palm', spot: at(hand[9]!) });
  const inView = found.filter(({ spot }) => spot.x > W * 0.05 && spot.x < W * 0.95 && spot.y > H * 0.04 && spot.y < H * 0.92).slice(0, 9);

  const [ink, paper] = ['#0f1740', '#f3f7f9'];
  g.font = `600 ${unit * 5}px ${FONT}`;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const write = (text: string, x: number, y: number) => {
    g.strokeStyle = paper;
    g.lineWidth = unit * 1.8;
    g.strokeText(text, x, y);
    g.fillStyle = ink;
    g.fillText(text, x, y);
  };
  for (const right of [false, true]) {
    const side = inView.filter(({ spot }) => spot.x > W / 2 === right).sort((a, b) => a.spot.y - b.spot.y);
    const rows = spread(side.map(({ spot }) => spot.y - unit * 5), unit * 7.5, unit * 6, H - unit * 14);
    side.forEach(({ name, spot }, i) => {
      const y = rows[i]!;
      g.textAlign = right ? 'right' : 'left';
      const x = right ? W - unit * 4 : unit * 4;
      const end = x + (g.measureText(name).width + unit * 1.5) * (right ? -1 : 1);
      line(g, [{ x: end, y }, spot], paper, unit * 1.5);
      line(g, [{ x: end, y }, spot], ink, unit * 0.5);
      dot(g, spot, unit * 1.1, ink);
      write(name, x, y);
    });
  }
  g.textAlign = 'center';
  write(`Fig. ${number}`, W / 2, H - unit * 6);
}

function film(g: G, unit: number) {
  const { width: W, height: H } = g.canvas;
  g.fillStyle = '#f2b25c';
  g.font = `600 ${unit * 2.2}px ${FONT}`;
  for (let i = 0; i < 9; i += 1) {
    const [x, y] = [(0.04 + ((i % 3) + 0.05) * (0.92 / 3)) * W, (0.04 + (Math.floor(i / 3) + 0.945) * (0.92 / 3)) * H];
    g.fillText(`${i + 14}`, x, y);
    g.fillText(i % 2 ? '▸' : `${i + 14}A`, x + W * 0.24, y);
  }
  // One frame circled in grease pencil: the pick of the roll.
  g.strokeStyle = '#ff5a4d';
  g.lineWidth = unit * 1.1;
  g.lineCap = 'round';
  g.beginPath();
  for (let a = -0.4; a < 6.5; a += 0.08) g.lineTo(W * 0.5 + Math.cos(a) * W * (0.163 + a * 0.003), H * 0.49 + Math.sin(a) * H * (0.147 + Math.sin(a * 2.3) * 0.004));
  g.stroke();
}

/** The title and artist, set differently for each look. */
function words(g: G, look: number, unit: number, title: string, artist: string) {
  const { width: W, height: H } = g.canvas;
  const write = (text: string, x: number, y: number, size: number, weight: number, color: string, room: number, more: { stretch?: CanvasFontStretch; align?: CanvasTextAlign; turn?: number; fill?: boolean } = {}) => {
    if (!text) return;
    g.save();
    g.translate(x, y);
    g.rotate(((more.turn ?? 0) * Math.PI) / 180);
    if ('fontStretch' in g) g.fontStretch = more.stretch ?? 'normal';
    g.font = `${weight} ${size * unit}px ${FONT}`;
    g.textBaseline = 'alphabetic';
    g.fillStyle = color;
    g.textAlign = more.align ?? 'left';
    const width = g.measureText(text).width || 1;
    if (width > room || more.fill) g.scale(room / width, 1); // squeeze it if it's too long
    g.fillText(text, 0, 0);
    g.restore();
  };
  const m = unit * 5;
  switch (LOOKS[look]?.name) {
    case '2 AM':
      write(title.toLowerCase(), W - unit * 14, m, 12, 300, '#ffc2b4', H - unit * 24, { turn: 90, stretch: 'expanded' });
      return write(artist.toLowerCase(), W - m, H - m, 4, 500, '#ffc2b4', W * 0.6, { align: 'right' });
    case 'Two Ink':
      if (title) {
        g.fillStyle = '#ff7821';
        g.fillRect(0, H - unit * 21, W, unit * 21);
        write(title.toUpperCase(), unit * 4, H - unit * 4, 21, 900, '#331a6b', W - unit * 8, { stretch: 'ultra-condensed', fill: title.length > 5 });
      }
      if (artist) {
        g.font = `700 ${unit * 4}px ${FONT}`;
        g.fillStyle = '#331a6b';
        g.fillRect(unit * 4, unit * 4, g.measureText(artist).width + unit * 5, unit * 6.5);
        write(artist, unit * 6.5, unit * 8.7, 4, 700, '#dbf2e6', W * 0.8);
      }
      return;
    case 'Cassette':
      g.fillStyle = '#f2bab2';
      g.fillRect(0, 0, unit * 17, H);
      write(title.toUpperCase(), unit * 12, H - m, 10, 800, '#5a1230', H * 0.62, { turn: -90, stretch: 'condensed' });
      return write(artist, unit * 12, m, 3.4, 600, '#5a1230', H * 0.28, { turn: -90, align: 'right' });
    case 'First Snow':
      write(title, W / 2, unit * 15, 4, 500, '#33435c', W * 0.8, { align: 'center' });
      return write(artist, W / 2, unit * 20, 3, 400, '#5b6c86', W * 0.8, { align: 'center' });
    case 'Contact Sheet':
      write(title, unit * 4, H - unit * 1.2, 3, 700, '#f6f1e7', W * 0.5);
      return write(artist, W - unit * 4, H - unit * 1.2, 3, 400, '#f6f1e7', W * 0.4, { align: 'right' });
  }
}
