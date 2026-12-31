import { describe, expect, it } from 'vitest';
import { apply, findFrame, follow, inOrder, invert, squareCrop, squareToQuad, type Point, type Quad } from './frame';

/** A simple hand: a corner with a finger and a thumb. Angles are in degrees, 0 is right and 90 is up. */
function hand(at: Point, index: number, thumb: number, reach = 0.2): Point[] {
  const go = (angle: number, length: number): Point => ({
    x: at.x + Math.cos((angle * Math.PI) / 180) * length, y: at.y - Math.sin((angle * Math.PI) / 180) * length,
  });
  const points = Array.from({ length: 21 }, () => at);
  points[0] = go((index + thumb) / 2 + 180, reach * 0.8); // wrist, behind the corner
  points[2] = at; points[5] = at;
  points[4] = go(thumb, reach * 0.75);
  points[8] = go(index, reach);
  return points;
}
const near = (quad: Quad | null, expected: [number, number][], within = 0.03) => {
  expect(quad).not.toBeNull();
  quad!.forEach((p, i) => { expect(Math.abs(p.x - expected[i]![0])).toBeLessThan(within); expect(Math.abs(p.y - expected[i]![1])).toBeLessThan(within); });
};

describe('findFrame', () => {
  it('reads the director pose: opposite corners', () => {
    const frame = findFrame([hand({ x: 0.3, y: 0.8 }, 90, 0), hand({ x: 0.8, y: 0.3 }, 270, 180)]);
    near(frame, [[0.3, 0.3], [0.8, 0.3], [0.8, 0.8], [0.3, 0.8]]);
  });
  it('reads the other director pose, with the second hand turned a quarter', () => {
    const frame = findFrame([hand({ x: 0.3, y: 0.8 }, 90, 0), hand({ x: 0.8, y: 0.3 }, 180, 270)]);
    near(frame, [[0.3, 0.3], [0.8, 0.3], [0.8, 0.8], [0.3, 0.8]]);
  });
  it('gives the same frame whichever hand is seen first', () => {
    const [a, b] = [hand({ x: 0.3, y: 0.8 }, 90, 0), hand({ x: 0.8, y: 0.3 }, 270, 180)];
    expect(findFrame([b, a])!.map((p) => p.x.toFixed(3))).toEqual(findFrame([a, b])!.map((p) => p.x.toFixed(3)));
  });
  it('keeps the frame square when the hands are tilted', () => {
    const frame = findFrame([hand({ x: 0.3, y: 0.8 }, 100, 10), hand({ x: 0.8, y: 0.3 }, 280, 190)])!;
    const [tl, tr, br] = frame;
    const corner = (tr.x - tl.x) * (br.x - tr.x) + (tr.y - tl.y) * (br.y - tr.y);
    expect(Math.abs(corner)).toBeLessThan(1e-9); // a right angle
  });
  it('reads two upright Ls, side by side', () => {
    near(findFrame([hand({ x: 0.3, y: 0.7 }, 90, 0), hand({ x: 0.7, y: 0.7 }, 90, 180)]), [[0.3, 0.5], [0.7, 0.5], [0.7, 0.7], [0.3, 0.7]]);
  });
  it('reads two Cs, using the thumbs as the bottom corners', () => {
    const frame = findFrame([hand({ x: 0.2, y: 0.5 }, 22, -22), hand({ x: 0.8, y: 0.5 }, 158, 202)])!;
    expect(frame[0].x).toBeGreaterThan(0.35); // starts at the fingertips, not at the palm
    expect(frame[3].y).toBeGreaterThan(0.53);
  });
  it('ignores one hand, a fist, hands pointing apart and a tiny gap', () => {
    const left = hand({ x: 0.3, y: 0.8 }, 90, 0);
    expect(findFrame([left])).toBeNull();
    expect(findFrame([left, hand({ x: 0.8, y: 0.3 }, 270, 262)])).toBeNull();
    expect(findFrame([hand({ x: 0.8, y: 0.3 }, 90, 0), hand({ x: 0.3, y: 0.8 }, 270, 180)])).toBeNull();
    expect(findFrame([left, hand({ x: 0.34, y: 0.76 }, 270, 180)])).toBeNull();
  });
});

it('sorts corners clockwise from the top left', () => {
  const corners = [{ x: 0.9, y: 0.8 }, { x: 0.1, y: 0.2 }, { x: 0.1, y: 0.9 }, { x: 0.8, y: 0.1 }];
  expect(inOrder(corners)).toEqual([corners[1], corners[3], corners[0], corners[2]]);
});

it('straightens a tilted shot and puts it back', () => {
  const quad: Quad = [{ x: 0.2, y: 0.25 }, { x: 0.7, y: 0.1 }, { x: 0.8, y: 0.75 }, { x: 0.15, y: 0.9 }];
  const out = squareToQuad(quad);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([x, y], i) => {
    const p = apply(out, { x: x!, y: y! });
    expect(p.x).toBeCloseTo(quad[i]!.x); expect(p.y).toBeCloseTo(quad[i]!.y);
  });
  const back = apply(invert(out), apply(out, { x: 0.37, y: 0.62 }));
  expect(back.x).toBeCloseTo(0.37); expect(back.y).toBeCloseTo(0.62);
});

it('smooths shaking more than real movement', () => {
  const at = (x: number): Quad => [{ x, y: 0 }, { x: x + 1, y: 0 }, { x: x + 1, y: 1 }, { x, y: 1 }];
  expect(follow(at(0), at(0.002))[0].x / 0.002).toBeLessThan(0.25);
  expect(follow(at(0), at(0.1))[0].x / 0.1).toBeGreaterThan(0.85);
});

// Points the hand tracker gave for real, relaxed hands: the thumbs are only half
// spread, so neither hand is a clean L.
it('relaxed hands at opposite corners still make an upright frame', () => {
  const hands = [
    [[0.453, 0.065], [0.545, 0.101], [0.61, 0.17], [0.648, 0.243], [0.688, 0.292], [0.549, 0.261], [0.571, 0.367], [0.579, 0.432], [0.582, 0.485], [0.49, 0.269], [0.493, 0.388], [0.492, 0.462], [0.487, 0.519], [0.439, 0.262], [0.423, 0.367], [0.414, 0.434], [0.405, 0.485], [0.399, 0.245], [0.373, 0.325], [0.355, 0.375], [0.34, 0.418]],
    [[1.196, 0.956], [1.106, 0.918], [1.046, 0.852], [1.007, 0.781], [0.971, 0.732], [1.105, 0.756], [1.083, 0.652], [1.075, 0.588], [1.072, 0.537], [1.163, 0.746], [1.163, 0.631], [1.165, 0.557], [1.17, 0.503], [1.214, 0.753], [1.231, 0.65], [1.243, 0.585], [1.253, 0.536], [1.253, 0.772], [1.279, 0.697], [1.299, 0.648], [1.315, 0.606]],
  ].map((hand) => hand.map(([x, y]) => ({ x: x!, y: y! })));
  const frame = findFrame(hands)!;
  expect(frame).not.toBeNull();
  const [topLeft, topRight, bottomRight] = frame;
  expect(topLeft.x).toBeCloseTo(0.58, 1);
  expect(topLeft.y).toBeCloseTo(0.21, 1);
  expect(bottomRight.x).toBeCloseTo(1.08, 1);
  expect(bottomRight.y).toBeCloseTo(0.81, 1);
  expect(Math.abs(topRight.y - topLeft.y)).toBeLessThan(0.05);
});

it('crops a wide frame to a square instead of squashing it', () => {
  // Twice as wide as it is tall, on a 2:1 picture.
  const [across, down] = squareCrop([{ x: 0.2, y: 0.3 }, { x: 0.6, y: 0.3 }, { x: 0.6, y: 0.7 }, { x: 0.2, y: 0.7 }], 2);
  expect(across / down).toBeCloseTo(0.5);
});
