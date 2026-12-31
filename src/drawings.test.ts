import { expect, it } from 'vitest';
import { spread } from './drawings';
import { whoseTurn } from './trackers';

it('spreads labels out so none overlap or leave the window', () => {
  const rows = spread([10, 11, 12, 95], 10, 5, 90);
  rows.slice(1).forEach((y, i) => expect(y - rows[i]!).toBeGreaterThanOrEqual(10));
  expect(rows[0]).toBeGreaterThanOrEqual(5);
  expect(rows.at(-1)).toBeLessThanOrEqual(90);
});

it('takes turns between the body and face trackers', () => {
  const last = { body: 0, face: 0 };
  const order = [];
  for (let now = 100; now < 700; now += 33) {
    const turn = whoseTurn(['body', 'face'], last, now);
    if (turn) { last[turn] = now; order.push(turn); }
  }
  expect(order.slice(0, 6)).toEqual(['body', 'face', 'body', 'face', 'body', 'face']);
  expect(whoseTurn([], last, 1000)).toBeNull();
});
