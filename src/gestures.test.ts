import { beforeEach, describe, expect, it } from 'vitest';
import { Collage, MOST } from './collage';
import type { Box, Point } from './frame';
import { Gestures } from './gestures';

const PALM = 0.16;
/** A hand pointing up. "gap" is the space between the thumb and index fingertips, in palms. */
function pinching(at: Point, gap: number): Point[] {
  const p = (x: number, y: number) => ({ x: at.x + x * PALM, y: at.y + y * PALM });
  const points = Array.from({ length: 21 }, () => p(0, 0.6));
  points[0] = p(0, 1.5);
  points[9] = p(0, 0.5);
  points[2] = p(-0.35, 0.9); points[5] = p(-0.1, 0.5);
  points[4] = p(-gap / 2, 0); points[8] = p(gap / 2, 0);
  return points;
}
/** An L: the index finger up, the thumb out to the side. */
function ell(at: Point, side: 1 | -1, up: 1 | -1 = 1): Point[] {
  const p = (x: number, y: number) => ({ x: at.x + x * PALM * side, y: at.y - y * PALM * up });
  const points = Array.from({ length: 21 }, () => p(-0.3, 0));
  points[0] = p(-0.6, -0.8); points[9] = p(-0.4, 0.1);
  points[2] = p(0, 0); points[5] = p(0, 0);
  points[4] = p(1, 0); points[8] = p(0, 1.3);
  return points;
}
const FIST = (at: Point) => { const h = pinching(at, 0.1); h[8] = { x: h[0]!.x, y: h[0]!.y - PALM * 0.6 }; h[4] = { ...h[8] }; return h; };

const box: Box = { x: 0.6, y: 0.5, w: 0.4, h: 0.4, turn: 0 };
let collage: Collage;
let gestures: Gestures;
let now: number;
/** Shows the same or moving hands for a while, 30 times a second. */
const show = (ms: number, hands: (part: number) => Point[][]) => {
  const happened: string[] = [];
  const steps = Math.max(1, Math.round(ms / 33));
  for (let i = 1; i <= steps; i += 1) { now += 33; happened.push(...gestures.update(hands(i / steps), now).map((h) => h.type)); }
  return happened;
};
beforeEach(() => { collage = new Collage(16 / 9); gestures = new Gestures(collage); now = 1000; });

describe('making a window', () => {
  const frame = () => [ell({ x: 0.5, y: 0.8 }, 1), ell({ x: 1.1, y: 0.3 }, -1, -1)];
  it('takes a steady frame, once', () => {
    expect(show(3000, frame)).toEqual(['made']);
  });
  it('shows a draft first', () => {
    show(300, frame);
    expect(gestures.draft).not.toBeNull();
    expect(gestures.held).toBeGreaterThan(0.1);
  });
  it('makes another after the hands come down', () => {
    expect([...show(1500, frame), ...show(600, () => []), ...show(1500, frame)]).toEqual(['made', 'made']);
  });
  it('waits while the hands are moving', () => {
    expect(show(3000, (t) => [ell({ x: 0.5 - t * 0.4, y: 0.8 }, 1), ell({ x: 1.1 + t * 0.4, y: 0.3 }, -1, -1)])).toEqual([]);
  });
  it('says when the collage is full', () => {
    for (let i = 0; i < MOST; i += 1) collage.add(box, 0);
    expect(show(1500, frame)).toEqual(['full']);
  });
});

describe('moving a window', () => {
  it('follows a pinch and stays where it was put', () => {
    collage.add(box, 0);
    show(200, () => [pinching({ x: 0.6, y: 0.5 }, 0.9)]);
    show(200, () => [pinching({ x: 0.6, y: 0.5 }, 0.1)]);
    show(1500, (t) => [pinching({ x: 0.6 + t * 0.5, y: 0.5 }, 0.1)]);
    show(400, () => [pinching({ x: 1.1, y: 0.5 }, 0.1)]);
    expect(show(200, () => [pinching({ x: 1.1, y: 0.5 }, 0.9)])).toEqual(['placed']);
    expect(collage.panes[0]!.at.x).toBeCloseTo(1.1, 1);
    expect(collage.panes[0]!.from.x).toBe(0.6); // still shows the same part of the room
  });
  it('ignores a pinch on empty space, and a fist', () => {
    collage.add(box, 0);
    expect(show(300, () => [pinching({ x: 1.4, y: 0.2 }, 0.1)])).toEqual([]);
    expect(show(300, () => [FIST({ x: 0.6, y: 0.5 })])).toEqual([]);
  });
  it('does not flicker when the fingers are almost closed', () => {
    collage.add(box, 0);
    const wobble = show(2000, (t) => [pinching({ x: 0.6, y: 0.5 }, 0.3 + Math.sin(t * 60) * 0.09)]);
    expect(wobble).toEqual(['grabbed']);
  });
  it('picks up the one in front and brings it to the top', () => {
    const back = collage.add(box, 0)!;
    const front = collage.add({ ...box, x: 0.75 }, 1)!;
    expect(collage.topAt({ x: 0.7, y: 0.5 })!.id).toBe(front.id);
    collage.grab('mouse', { x: 0.45, y: 0.5 }, 0);
    expect(collage.panes.at(-1)!.id).toBe(back.id);
  });
  it('keeps hold when the tracker swaps the order of the hands', () => {
    collage.add(box, 0);
    const [a, b] = [pinching({ x: 0.6, y: 0.5 }, 0.1), pinching({ x: 1.5, y: 0.5 }, 0.9)];
    let flip = false;
    expect(show(1000, () => { flip = !flip; return flip ? [a, b] : [b, a]; })).toEqual(['grabbed']);
  });
  it('survives the tracker losing the hand for a moment', () => {
    collage.add(box, 0);
    show(200, () => [pinching({ x: 0.6, y: 0.5 }, 0.1)]);
    expect(show(200, () => [])).toEqual([]);
    expect(collage.holding(gestures.hands[0]!.id)).toBe(1);
  });
});

describe('both hands', () => {
  it('resizes and turns, keeping the grips in place', () => {
    collage.add(box, 0);
    const at = (spread: number, lift: number) => [pinching({ x: 0.6 - spread, y: 0.5 + lift }, 0.1), pinching({ x: 0.6 + spread, y: 0.5 - lift }, 0.1)];
    show(200, () => at(0.1, 0));
    show(1000, (t) => at(0.1 + t * 0.1, 0));
    expect(collage.panes[0]!.at.w).toBeCloseTo(0.8, 1);
    expect(collage.panes[0]!.at.x).toBeCloseTo(0.6, 2);
    show(1000, (t) => at(0.2 * Math.cos(t * 0.5), 0.2 * Math.sin(t * 0.5)));
    show(500, () => at(0.2 * Math.cos(0.5), 0.2 * Math.sin(0.5)));
    expect(collage.panes[0]!.at.turn).toBeCloseTo(-0.5, 1);
  });
  it('is not read as a new frame when they let go', () => {
    collage.add(box, 0);
    show(300, () => [pinching({ x: 0.45, y: 0.5 }, 0.1), pinching({ x: 0.75, y: 0.5 }, 0.1)]);
    show(300, () => [ell({ x: 0.45, y: 0.6 }, 1), ell({ x: 0.75, y: 0.6 }, -1)]);
    expect(gestures.draft).toBeNull();
  });
});

describe('throwing', () => {
  const swing = () => {
    show(200, () => [pinching({ x: 0.6, y: 0.5 }, 0.1)]);
    show(200, (t) => [pinching({ x: 0.6 + t * 0.7, y: 0.5 }, 0.1)]);
  };
  it('lets go of a fast window and it flies off', () => {
    collage.add(box, 0);
    swing();
    expect(show(33, () => [pinching({ x: 1.33, y: 0.5 }, 0.9)])).toEqual(['thrown']);
    for (let i = 0; i < 120; i += 1) collage.step(1 / 60);
    expect(collage.panes).toHaveLength(0);
  });
  it('still counts if the hand blurs and disappears', () => {
    collage.add(box, 0);
    swing();
    expect(show(500, () => [])).toEqual(['thrown']);
  });
  it('can be undone', () => {
    collage.add(box, 0);
    swing();
    show(500, () => []);
    collage.undo();
    expect(collage.panes).toHaveLength(1);
    expect(collage.panes[0]!.at.x).toBeCloseTo(0.6);
  });
});

describe('undo', () => {
  it('skips taps and joins small steps', () => {
    collage.add(box, 0);
    collage.grab('mouse', { x: 0.6, y: 0.5 }, 0);
    collage.release('mouse');
    for (let i = 0; i < 5; i += 1) collage.resize(1, 1.1);
    collage.undo();
    expect(collage.panes[0]!.at.w).toBeCloseTo(0.4);
    collage.undo();
    expect(collage.panes).toHaveLength(0);
  });
});

it('can still throw when the tracker only manages 6 looks a second', () => {
  collage.add(box, 0);
  const look = (x: number) => { now += 165; return gestures.update([pinching({ x, y: 0.5 }, 0.1)], now); };
  look(0.6); look(0.6); look(0.95); look(1.35);
  now += 400;
  expect(gestures.update([], now).map((h) => h.type)).toEqual(['thrown']);
});
