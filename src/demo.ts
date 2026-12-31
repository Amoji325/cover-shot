// What plays before the camera is on: a drawn person waving, with a finished
// collage around them. It shows the idea without asking for anything.
import type { Box, Point } from './frame';
import type { Seen, Spot } from './trackers';

export const DEMO = { width: 1280, height: 800 };
const wide = DEMO.width / DEMO.height;

/** Where the drawn person's joints are. The numbers match the body tracker's. */
export function demoSeen(t: number): Seen {
  const sway = Math.sin(t * 0.9) * 0.014;
  const wave = Math.sin(t * 2.4) * 0.05;
  const head = { x: 0.8 + sway * 1.7, y: 0.37 };
  const spots: [number, number, number][] = [
    [0, head.x, head.y + 0.02], [2, head.x - 0.042, head.y - 0.018], [5, head.x + 0.042, head.y - 0.018], [7, head.x - 0.112, head.y + 0.005], [8, head.x + 0.112, head.y + 0.005],
    [9, head.x - 0.03, head.y + 0.062], [10, head.x + 0.03, head.y + 0.062], [11, 0.605 + sway, 0.645], [12, 0.995 + sway, 0.645],
    [13, 0.52, 0.88], [14, 1.165, 0.79], [15, 0.6, 1.1], [16, 1.21 + wave, 0.52], [23, 0.69, 1.2], [24, 0.91, 1.2],
  ];
  const body: Spot[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  for (const [i, x, y] of spots) body[i] = { x, y, visibility: 1 };
  // An open hand, fanned out from the wrist.
  const wrist = body[16]!;
  const lean = wave * 2.4;
  const go = (angle: number, reach: number): Point => ({ x: wrist.x + Math.sin(angle + lean) * reach, y: wrist.y - Math.cos(angle + lean) * reach });
  const hand = [wrist, ...[-0.95, -0.36, -0.08, 0.2, 0.5].flatMap((angle, i) => [0.45, 0.68, 0.85, 1].map((part) => go(angle, part * [0.115, 0.172, 0.185, 0.172, 0.14][i]!)))];
  const trail = Array.from({ length: 24 }, (_, i) => {
    const then = Math.sin((t - (24 - i) * 0.035) * 2.4) * 0.05;
    return { x: 1.21 + then + Math.sin(then * 2.4) * 0.09, y: 0.43 };
  });
  return { hands: [hand], trails: [trail], body, face: null };
}

const shape = (x: number, y: number, w: number, h = w): Box => ({ x, y, w, h, turn: 0 });
const HEAD = shape(0.8, 0.42, 0.5, 0.52);
const HAND = shape(1.17, 0.5, 0.46, 0.46);
const WIDE = shape(0.88, 0.56, 0.98, 0.72);
/** The finished collage. Every few seconds one window changes its look. */
export function demoPanes(t: number, only: number | 'mix') {
  const turn = Math.floor(t / 2.2);
  const pick = (slot: number, looks: number[]) => (only === 'mix' ? looks[Math.floor((turn + slot) / 4) % looks.length]! : only);
  const drift = (n: number) => ({ x: Math.sin(t * 0.31 + n * 2) * 0.012, y: Math.cos(t * 0.27 + n) * 0.012 });
  const place = (id: number, look: number, from: Box, at: Box) => ({ id: -id, look, from, at: { ...at, x: at.x + drift(id).x, y: at.y + drift(id).y } });
  return [
    place(1, pick(0, [2, 3]), WIDE, shape(0.4, 0.74, 0.62, 0.42)),
    place(2, pick(1, [0, 5]), HEAD, shape(0.33, 0.33, 0.44, 0.48)),
    place(3, pick(2, [1, 9]), WIDE, shape(1.27, 0.77, 0.54, 0.38)),
    place(4, pick(3, [6, 4]), HAND, shape(1.4, 0.27, 0.32, 0.4)),
  ];
}
/** What the look buttons show. */
export const SAMPLE = shape(0.93, 0.52, 0.86);

export function paintScene(canvas: HTMLCanvasElement, t: number): void {
  if (canvas.width !== DEMO.width) [canvas.width, canvas.height] = [DEMO.width, DEMO.height];
  const H = canvas.height;
  const g = canvas.getContext('2d')!;
  g.setTransform(H, 0, 0, H, 0, 0); // from here on, 1 is the height of the picture
  const sky = g.createLinearGradient(0, 0, 0, 0.85);
  sky.addColorStop(0, '#5f7fc4'); sky.addColorStop(0.55, '#e7a9a8'); sky.addColorStop(1, '#ffd9a0');
  g.fillStyle = sky;
  g.fillRect(0, 0, wide, 1);
  g.fillStyle = '#fff3d1';
  g.beginPath(); g.arc(1.08, 0.36, 0.15, 0, 7); g.fill();
  const hill = (base: number, height: number, wave: number, shift: number, color: string) => {
    g.fillStyle = color;
    g.beginPath(); g.moveTo(0, 1);
    for (let x = 0; x <= wide + 0.02; x += 0.012) g.lineTo(x, base - Math.sin(x / wave + shift) * height - Math.sin(x / (wave * 0.37) + shift * 2) * height * 0.3);
    g.lineTo(wide, 1); g.fill();
  };
  hill(0.64, 0.075, 0.25, 0.6, '#8d7fae');
  hill(0.76, 0.055, 0.2, 2.4, '#5d5c8c');
  g.fillStyle = '#34325a';
  for (const [x, s] of [[0.14, 1], [0.27, 0.7], [1.38, 1.05], [1.5, 0.75]] as const) {
    g.beginPath(); g.moveTo(x - 0.06 * s, 0.88); g.lineTo(x, 0.88 - 0.27 * s); g.lineTo(x + 0.06 * s, 0.88); g.fill();
  }
  hill(0.88, 0.03, 0.28, 4.1, '#34325a');
  person(g, demoSeen(t), t);
  g.setTransform(1, 0, 0, 1, 0, 0);
}

function person(g: CanvasRenderingContext2D, { body, hands }: Seen, t: number) {
  const b = body!;
  const [skin, shade, hair, hoodie, fold] = ['#c98b63', '#a96c4b', '#211a33', '#e8e4f0', '#b9b2cf'];
  g.lineCap = g.lineJoin = 'round';
  const stroke = (points: Point[], color: string, width: number) => {
    g.strokeStyle = color; g.lineWidth = width;
    g.beginPath(); points.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke();
  };
  const [left, right, head] = [b[11]!, b[12]!, { x: (b[7]!.x + b[8]!.x) / 2, y: b[0]!.y - 0.02 }];
  // Arms, body, neck.
  stroke([right, b[14]!, b[16]!], fold, 0.125);
  stroke([b[14]!, b[16]!], hoodie, 0.105);
  g.fillStyle = hoodie;
  g.beginPath();
  g.moveTo(left.x - 0.05, 1.02);
  g.quadraticCurveTo(left.x - 0.07, left.y - 0.05, head.x - 0.07, 0.56);
  g.lineTo(head.x + 0.07, 0.56);
  g.quadraticCurveTo(right.x + 0.07, right.y - 0.05, right.x + 0.03, 1.02);
  g.fill();
  stroke([{ x: left.x + 0.05, y: 0.8 }, { x: left.x + 0.06, y: 1.02 }], fold, 0.012);
  stroke([{ x: right.x - 0.06, y: 0.8 }, { x: right.x - 0.07, y: 1.02 }], fold, 0.012);
  stroke([{ x: head.x, y: 0.45 }, { x: head.x, y: 0.545 }], shade, 0.095);
  stroke([{ x: head.x - 0.085, y: 0.55 }, { x: head.x, y: 0.605 }, { x: head.x + 0.085, y: 0.55 }], fold, 0.035);
  for (const side of [-1, 1]) stroke([{ x: head.x + side * 0.035, y: 0.61 }, { x: head.x + side * 0.04, y: 0.72 }], fold, 0.009);
  // Head and hair.
  g.fillStyle = hair;
  g.beginPath(); g.ellipse(head.x, head.y - 0.045, 0.132, 0.125, 0, 0, 7); g.fill();
  g.fillStyle = shade;
  for (const ear of [b[7]!, b[8]!]) { g.beginPath(); g.ellipse(ear.x, ear.y, 0.018, 0.028, 0, 0, 7); g.fill(); }
  g.fillStyle = skin;
  g.beginPath(); g.ellipse(head.x, head.y + 0.005, 0.105, 0.128, 0, 0, 7); g.fill();
  g.fillStyle = hair;
  g.beginPath();
  g.moveTo(head.x - 0.115, head.y - 0.02);
  g.quadraticCurveTo(head.x - 0.1, head.y - 0.1, head.x - 0.02, head.y - 0.075);
  g.quadraticCurveTo(head.x + 0.06, head.y - 0.05, head.x + 0.115, head.y - 0.02);
  g.quadraticCurveTo(head.x + 0.12, head.y - 0.17, head.x, head.y - 0.165);
  g.quadraticCurveTo(head.x - 0.12, head.y - 0.17, head.x - 0.115, head.y - 0.02);
  g.fill();
  // Face. It blinks.
  const open = (t % 3.7) < 0.12 ? 0.002 : 0.014;
  for (const eye of [b[2]!, b[5]!]) {
    g.fillStyle = hair;
    g.beginPath(); g.ellipse(eye.x, eye.y, 0.011, open, 0, 0, 7); g.fill();
    stroke([{ x: eye.x - 0.022, y: eye.y - 0.034 }, { x: eye.x + 0.02, y: eye.y - 0.036 }], hair, 0.008);
  }
  stroke([{ x: b[0]!.x, y: b[0]!.y - 0.018 }, { x: b[0]!.x + 0.01, y: b[0]!.y + 0.014 }, { x: b[0]!.x - 0.004, y: b[0]!.y + 0.016 }], shade, 0.007);
  g.strokeStyle = '#7c3a34'; g.lineWidth = 0.009;
  g.beginPath(); g.arc(head.x, b[9]!.y - 0.03, 0.045, 0.6, Math.PI - 0.6); g.stroke();
  // The waving hand.
  const h = hands[0]!;
  stroke([h[0]!, h[9]!], skin, 0.085);
  stroke([h[5]!, h[17]!], skin, 0.05);
  for (const tip of [4, 8, 12, 16, 20]) stroke([h[tip - 3]!, h[tip]!], skin, tip === 4 ? 0.032 : 0.028);
  stroke([mid(b[14]!, b[16]!, 0.86), b[16]!], fold, 0.108);
}
const mid = (a: Point, b: Point, k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
