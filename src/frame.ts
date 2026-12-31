// The geometry: 21 points on each hand in, a rectangle out. Nothing here touches
// the camera or the page, so it can be tested with made-up hands.

export interface Point { x: number; y: number }
/** Top left, top right, bottom right, bottom left. */
export type Quad = [Point, Point, Point, Point];
/** A 3 by 3 grid of numbers, row by row. */
export type Matrix = number[];

const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const plus = (a: Point, b: Point, times = 1): Point => ({ x: a.x + b.x * times, y: a.y + b.y * times });
const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const size = (a: Point) => Math.hypot(a.x, a.y);
const unit = (a: Point): Point => ({ x: a.x / (size(a) || 1), y: a.y / (size(a) || 1) });
export const distance = (a: Point, b: Point) => size(minus(a, b));

interface Corner { at: Point; index: Point; thumb: Point; angle: number }

/** Reads one hand as an L: the index finger, the thumb, and the corner between
 *  them. Returns null if the finger and thumb aren't spread. */
function readHand(hand: Point[]): Corner | null {
  const [wrist, thumbBase, thumb, indexBase, index] = [0, 2, 4, 5, 8].map((i) => hand[i]!) as [Point, Point, Point, Point, Point];
  const at = mix(thumbBase, indexBase, 0.5);
  const up = minus(index, at);
  const across = minus(thumb, at);
  const palm = distance(wrist, indexBase);
  const angle = (Math.acos(Math.max(-1, Math.min(1, dot(unit(up), unit(across))))) * 180) / Math.PI;
  if (angle < 30 || size(up) < palm * 0.55 || size(across) < palm * 0.3) return null;
  return { at, index, thumb, angle };
}

/** Finds the rectangle two hands are making.
 *
 *  Opposite corners: one L upright and one upside down, the way film directors do
 *  it. The corners of the two hands are opposite corners of the frame.
 *
 *  Side by side: each hand is one side of the frame, from the tip of the index
 *  finger down to the corner (for an L) or the thumb (for a C). */
export function findFrame(hands: Point[][]): Quad | null {
  if (hands.length < 2) return null;
  const a = readHand(hands[0]!);
  const b = readHand(hands[1]!);
  if (!a || !b) return null;

  const [aUp, aAcross] = [unit(minus(a.index, a.at)), unit(minus(a.thumb, a.at))];
  const [bUp, bAcross] = [unit(minus(b.index, b.at)), unit(minus(b.thumb, b.at))];
  // Which way each hand opens. Two hands holding opposite corners open toward each
  // other on a slant. Two Cs also face each other, but straight across.
  const aOpens = unit(plus(aUp, aAcross));
  const bOpens = unit(plus(bUp, bAcross));
  const slanted = Math.abs(aOpens.y - bOpens.y) / 2 > 0.38;

  let corners: Point[];
  if (dot(aOpens, bOpens) < -0.5 && slanted) {
    // Either finger of the second hand can run along the first hand's index finger.
    const [bAlong, bSide] = dot(aUp, bUp) < dot(aUp, bAcross) ? [bUp, bAcross] : [bAcross, bUp];
    const along = unit(minus(aUp, bAlong));
    const roughSide = unit(minus(aAcross, bSide));
    const side = unit(plus(roughSide, along, -dot(roughSide, along))); // make it a right angle
    const diagonal = minus(b.at, a.at);
    const height = dot(diagonal, along);
    const width = dot(diagonal, side);
    if (height <= 0 || width <= 0) return null; // the hands open away from each other
    corners = [a.at, plus(a.at, along, height), b.at, plus(a.at, side, width)];
  } else {
    if (dot(aOpens, minus(b.at, a.at)) <= 0 || dot(bOpens, minus(a.at, b.at)) <= 0) return null;
    const foot = (hand: Corner) => mix(hand.thumb, hand.at, Math.max(0, Math.min(1, (hand.angle - 55) / 25)));
    corners = [a.index, b.index, foot(b), foot(a)];
  }
  const quad = inOrder(corners);
  return isUsable(quad) ? quad : null;
}

/** Sorts four corners clockwise, starting from the top left. */
export function inOrder(corners: Point[]): Quad {
  const center = { x: corners.reduce((s, p) => s + p.x, 0) / 4, y: corners.reduce((s, p) => s + p.y, 0) / 4 };
  const around = [...corners].sort((p, q) => Math.atan2(p.y - center.y, p.x - center.x) - Math.atan2(q.y - center.y, q.x - center.x));
  const start = around.reduce((best, p, i) => (p.x + p.y < around[best]!.x + around[best]!.y ? i : best), 0);
  return [0, 1, 2, 3].map((i) => around[(start + i) % 4]!) as Quad;
}

/** Big enough to see, not a sliver, and with every corner pointing outward. */
function isUsable(quad: Quad): boolean {
  let area = 0;
  for (let i = 0; i < 4; i += 1) {
    const [p, q, r] = [quad[i]!, quad[(i + 1) % 4]!, quad[(i + 2) % 4]!];
    const turn = (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
    if (turn <= 0) return false;
    area += (p.x * q.y - q.x * p.y) / 2;
  }
  const across = (distance(quad[0], quad[1]) + distance(quad[3], quad[2])) / 2;
  const down = (distance(quad[0], quad[3]) + distance(quad[1], quad[2])) / 2;
  return area > 0.012 && Math.max(across / down, down / across) < 5;
}

/** The transform that stretches a flat square onto the four corners. Its inverse
 *  takes a tilted shot and lays it flat. (Paul Heckbert's square-to-quad method.) */
export function squareToQuad([p0, p1, p2, p3]: Quad): Matrix {
  const [dx1, dx2, sx] = [p1.x - p2.x, p3.x - p2.x, p0.x - p1.x + p2.x - p3.x];
  const [dy1, dy2, sy] = [p1.y - p2.y, p3.y - p2.y, p0.y - p1.y + p2.y - p3.y];
  const d = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / d;
  const h = (dx1 * sy - sx * dy1) / d;
  return [
    p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x, p0.x,
    p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y, p0.y,
    g, h, 1,
  ];
}

export function invert(m: Matrix): Matrix {
  const [a, b, c, d, e, f, g, h, i] = m as [number, number, number, number, number, number, number, number, number];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d]
    .map((v) => v / det);
}

export function apply(m: Matrix, { x, y }: Point): Point {
  const w = m[6]! * x + m[7]! * y + m[8]!;
  return { x: (m[0]! * x + m[1]! * y + m[2]!) / w, y: (m[3]! * x + m[4]! * y + m[5]!) / w };
}

/** Moves toward the new position: slowly for small shakes, quickly for real moves. */
export function follow(before: Quad, now: Quad): Quad {
  return before.map((p, i) => {
    const gap = distance(p, now[i]!);
    return mix(p, now[i]!, Math.min(0.9, 0.18 + gap * 9));
  }) as Quad;
}

/** How much of the frame to keep so it fits a square without stretching anyone's
 *  face, trimming a little off each edge to lose the fingertips. */
export function squareCrop(quad: Quad, wide: number): [number, number] {
  const real = quad.map((p) => ({ x: p.x * wide, y: p.y })) as Quad;
  const across = distance(real[0], real[1]) + distance(real[3], real[2]);
  const down = distance(real[0], real[3]) + distance(real[1], real[2]);
  const keep = 0.94;
  return across > down ? [(keep * down) / across, keep] : [keep, (keep * across) / down];
}

export const furthestMove = (a: Quad, b: Quad) => Math.max(...a.map((p, i) => distance(p, b[i]!)));
