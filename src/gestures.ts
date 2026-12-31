// Turns hand positions into actions: make a window, pick one up, let it go.
import { distance, findFrame, follow, furthestMove, mix, toBox, type Box, type Point, type Quad } from './frame';
import type { Collage } from './collage';

const HOLD_MS = 800; // keep a frame still this long to make a window
const STILL = 0.035; // movement allowed while holding, in screen heights
const LOST_MS = 350; // a hand or a frame can vanish this long before it counts
const REST_MS = 600; // wait after letting go, so opening your hands isn't read as a frame

// Fingers are "pinched" once they're this close and "open" again only once they're
// clearly apart. The gap between the two stops flickering. Both are measured
// against the size of the palm, so they work at any distance from the camera.
const CLOSES = 0.26;
const OPENS = 0.42;

export interface Hand { id: string; points: Point[]; pinched: boolean; pinch: Point; gap: number; seen: number; trail: Point[] }

export type Happening =
  | { type: 'made' }
  | { type: 'full' }
  | { type: 'grabbed' }
  | { type: 'placed' }
  | { type: 'thrown' };

const palm = (h: Point[]) => distance(h[0]!, h[9]!);

/** How far apart the thumb and index fingertips are, in palms. A fist also brings
 *  them together, but it folds the index finger in toward the wrist. */
export function pinchGap(h: Point[]): number {
  const size = palm(h) || 1;
  if (distance(h[8]!, h[0]!) < size * 0.95) return 1;
  return distance(h[4]!, h[8]!) / size;
}

export class Gestures {
  hands: Hand[] = [];
  /** The window being framed right now, before it's made. */
  draft: Box | null = null;
  /** 0 to 1: how long the frame has been held still. */
  held = 0;
  private quad: Quad | null = null;
  private frameSeen = 0;
  private anchor: Quad | null = null;
  private stillSince = 0;
  private waiting = false; // a window was just made; the hands have to move apart first
  private restUntil = 0;
  private count = 0;

  constructor(private collage: Collage) {}

  /** Call with the newest hands, in screen heights, each time the tracker looks. */
  update(seen: Point[][], now: number): Happening[] {
    const happened: Happening[] = [];
    this.match(seen, now);
    this.pinches(now, happened);
    this.framing(now, happened);
    return happened;
  }

  /** The tracker can list hands in a different order each time. Match each one to
   *  the closest hand from last time. */
  private match(seen: Point[][], now: number) {
    const pairs = this.hands
      .flatMap((hand) => seen.map((points) => ({ hand, points, gap: distance(hand.points[9]!, points[9]!) })))
      .sort((a, b) => a.gap - b.gap);
    const [usedHands, usedPoints] = [new Set<Hand>(), new Set<Point[]>()];
    for (const { hand, points, gap } of pairs) {
      if (usedHands.has(hand) || usedPoints.has(points) || gap > 0.5) continue;
      usedHands.add(hand);
      usedPoints.add(points);
      hand.points = points;
      hand.seen = now;
    }
    for (const points of seen) {
      if (usedPoints.has(points)) continue;
      this.hands.push({ id: `hand-${++this.count}`, points, pinched: false, pinch: mix(points[4]!, points[8]!, 0.5), gap: 1, seen: now, trail: [] });
    }
    for (const hand of this.hands) if (hand.seen === now) hand.trail = [...hand.trail.slice(-27), hand.points[9]!];
  }

  private pinches(now: number, happened: Happening[]) {
    const moves = new Map<string, Point>();
    for (const hand of this.hands) {
      const visible = hand.seen === now;
      if (visible) {
        hand.gap = pinchGap(hand.points);
        const target = mix(hand.points[4]!, hand.points[8]!, 0.5);
        hand.pinch = mix(hand.pinch, target, Math.min(1, 0.35 + distance(hand.pinch, target) * 12));
      }
      const lost = now - hand.seen > LOST_MS;
      const letGo = lost || (visible && hand.gap > OPENS);
      if (hand.pinched && letGo) {
        hand.pinched = false;
        // Fast hands blur, and the tracker loses them. The window still flies off.
        const result = this.collage.release(hand.id);
        if (result) happened.push({ type: result });
        this.restUntil = now + REST_MS;
      } else if (!hand.pinched && visible && hand.gap < CLOSES) {
        hand.pinched = true;
        hand.pinch = mix(hand.points[4]!, hand.points[8]!, 0.5);
        if (this.collage.grab(hand.id, hand.pinch, now)) happened.push({ type: 'grabbed' });
      }
      if (hand.pinched && visible) moves.set(hand.id, hand.pinch);
    }
    this.collage.drag(moves, now);
    this.hands = this.hands.filter((hand) => now - hand.seen <= LOST_MS);
  }

  private framing(now: number, happened: Happening[]) {
    const ready = now >= this.restUntil && this.hands.every((hand) => !hand.pinched);
    const found = ready ? findFrame(this.hands.filter((hand) => hand.seen === now).map((hand) => hand.points)) : null;
    if (found) {
      this.quad = this.quad ? follow(this.quad, found) : found;
      this.frameSeen = now;
      if (!this.anchor || furthestMove(this.anchor, this.quad) > STILL) {
        this.anchor = this.quad;
        this.stillSince = now;
      }
    } else if (!ready || now - this.frameSeen > LOST_MS) {
      this.quad = this.anchor = null;
      this.waiting = false;
    }
    this.draft = this.quad && !this.waiting ? toBox(this.quad) : null;
    this.held = this.draft ? Math.min(1, (now - this.stillSince) / HOLD_MS) : 0;
    if (!this.draft || this.held < 1) return;
    this.waiting = true;
    this.held = 0;
    happened.push({ type: this.collage.full ? 'full' : 'made' });
  }

  /** Takes the finished frame. Call it when update() says a window was made. */
  take(): Box | null {
    const box = this.quad && toBox(this.quad);
    this.draft = null;
    return box;
  }

  forget() {
    for (const hand of this.hands) this.collage.release(hand.id);
    this.hands = [];
    this.quad = this.anchor = this.draft = null;
    this.waiting = false;
    this.held = 0;
  }
}
