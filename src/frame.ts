// The geometry: 21 points on each hand in, a rectangle out. Nothing here touches
// the camera or the page, so it can be tested with made-up hands.

export interface Point { x: number; y: number }
/** Top left, top right, bottom right, bottom left. */
export type Quad = [Point, Point, Point, Point];
const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const plus = (a: Point, b: Point, times = 1): Point => ({ x: a.x + b.x * times, y: a.y + b.y * times });
export const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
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

  let points: Point[];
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
    points = [a.at, plus(a.at, along, height), b.at, plus(a.at, side, width)];
  } else {
    if (dot(aOpens, minus(b.at, a.at)) <= 0 || dot(bOpens, minus(a.at, b.at)) <= 0) return null;
    const foot = (hand: Corner) => mix(hand.thumb, hand.at, Math.max(0, Math.min(1, (hand.angle - 55) / 25)));
    points = [a.index, b.index, foot(b), foot(a)];
  }
  const quad = inOrder(points);
  return isUsable(quad) ? quad : null;
}

/** Sorts four corners clockwise, starting from the top left. */
export function inOrder(points: Point[]): Quad {
  const center = { x: points.reduce((s, p) => s + p.x, 0) / 4, y: points.reduce((s, p) => s + p.y, 0) / 4 };
  const around = [...points].sort((p, q) => Math.atan2(p.y - center.y, p.x - center.x) - Math.atan2(q.y - center.y, q.x - center.x));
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

/** A rectangle that can be turned: its center, its size, and its angle in radians. */
export interface Box { x: number; y: number; w: number; h: number; turn: number }

/** The tidy rectangle closest to four corners. A slight tilt is nearly always an
 *  accident, so small angles are straightened. */
export function toBox([a, b, c, d]: Quad): Box {
  const middle = mix(mix(a, c, 0.5), mix(b, d, 0.5), 0.5);
  const across = plus(minus(b, a), minus(c, d));
  const raw = Math.atan2(across.y, across.x);
  const [ignore, keep] = [0.14, 0.3];
  const turn = raw * Math.max(0, Math.min(1, (Math.abs(raw) - ignore) / (keep - ignore)));
  return { ...middle, w: (distance(a, b) + distance(d, c)) / 2, h: (distance(a, d) + distance(b, c)) / 2, turn };
}

/** Where a spot on the screen falls inside a box: 0 to 1 across, 0 to 1 down. */
export function within(box: Box, p: Point): Point {
  const [cos, sin] = [Math.cos(box.turn), Math.sin(box.turn)];
  const away = minus(p, box);
  return { x: (away.x * cos + away.y * sin) / box.w + 0.5, y: (away.y * cos - away.x * sin) / box.h + 0.5 };
}

/** The reverse: where a spot inside a box falls on the screen. */
export function outside(box: Box, { x, y }: Point): Point {
  const [cos, sin] = [Math.cos(box.turn), Math.sin(box.turn)];
  const [across, down] = [(x - 0.5) * box.w, (y - 0.5) * box.h];
  return { x: box.x + across * cos - down * sin, y: box.y + across * sin + down * cos };
}

export const corners = (box: Box) =>
  ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([x, y]) => outside(box, { x, y })) as Quad;

/** Moves toward the new position: slowly for small shakes, quickly for real moves. */
export function follow(before: Quad, now: Quad): Quad {
  return before.map((p, i) => {
    const gap = distance(p, now[i]!);
    return mix(p, now[i]!, Math.min(0.9, 0.18 + gap * 9));
  }) as Quad;
}

export const furthestMove = (a: Quad, b: Quad) => Math.max(...a.map((p, i) => distance(p, b[i]!)));
