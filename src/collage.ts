// The windows on the screen: where they are, what they show, and what happens when
// one is picked up, resized or thrown. Knows nothing about hands or drawing.
//
// Distances are in screen heights, so a right angle is always a right angle.
import { distance, within, type Box, type Point } from './frame';

export interface Pane {
  id: number;
  look: number;
  /** The part of the camera picture it shows. Stays put when the window moves. */
  from: Box;
  /** Where it is on the screen. */
  at: Box;
  /** Set while it's flying off after a throw. */
  flying?: Point & { spin: number };
}

export const MOST = 6;
const SMALLEST = 0.12;
const LARGEST = 1.6;
const THROW = 1.5; // screen heights per second
const REACH = 0.035; // how far outside a window a pinch still counts

export class Collage {
  /** From the back to the front. */
  panes: Pane[] = [];
  chosen: number | null = null;
  private grips = new Map<string, { id: number; at: Point; trail: { at: Point; time: number }[]; moved: boolean }>();
  private past: Pane[][] = [];
  private nextId = 1;
  private lastSmall = '';

  constructor(public wide = 16 / 9) {}

  private remember() {
    this.past.push(this.panes.filter((p) => !p.flying).map((p) => ({ ...p, at: { ...p.at } })));
    if (this.past.length > 40) this.past.shift();
    this.lastSmall = '';
  }
  /** Many small steps in a row, like turning a scroll wheel, undo as one. */
  private rememberOnce(what: string) {
    if (this.lastSmall === what) return;
    this.remember();
    this.lastSmall = what;
  }
  get canUndo() { return this.past.length > 0; }
  undo() {
    const before = this.past.pop();
    if (!before) return;
    this.grips.clear();
    this.panes = before;
    if (!before.some((p) => p.id === this.chosen)) this.chosen = null;
  }

  get full() { return this.panes.filter((p) => !p.flying).length >= MOST; }

  add(box: Box, look: number): Pane | null {
    if (this.full) return null;
    this.remember();
    const pane = { id: this.nextId++, look, from: { ...box }, at: { ...box } };
    this.panes.push(pane);
    return pane;
  }

  find(id: number | null) { return this.panes.find((p) => p.id === id && !p.flying); }

  /** The front window at this spot. */
  topAt(spot: Point, reach = REACH): Pane | undefined {
    return [...this.panes].reverse().find((p) => {
      if (p.flying) return false;
      const { x, y } = within(p.at, spot);
      const [across, down] = [reach / p.at.w, reach / p.at.h];
      return x > -across && x < 1 + across && y > -down && y < 1 + down;
    });
  }

  // ---- Picking up. "who" is a hand or the mouse. ----

  grab(who: string, spot: Point, time: number): Pane | null {
    const pane = this.topAt(spot);
    if (!pane) return null;
    this.remember();
    this.panes = [...this.panes.filter((p) => p !== pane), pane]; // bring it to the front
    this.chosen = pane.id;
    this.grips.set(who, { id: pane.id, at: spot, trail: [{ at: spot, time }], moved: false });
    return pane;
  }

  holding(who: string) { return this.grips.get(who)?.id ?? null; }
  isHeld(id: number) { return [...this.grips.values()].some((g) => g.id === id); }

  /** One grip moves the window. Two grips on the same window also resize and turn it. */
  drag(moves: Map<string, Point>, time: number) {
    const byPane = new Map<number, { from: Point; to: Point }[]>();
    for (const [who, to] of moves) {
      const grip = this.grips.get(who);
      if (!grip) continue;
      byPane.set(grip.id, [...(byPane.get(grip.id) ?? []), { from: grip.at, to }]);
      grip.moved ||= distance(grip.trail[0]!.at, to) > 0.004;
      grip.at = to;
      // The last tenth of a second or so, or the last two sightings if the tracker is slow.
      const recent = grip.trail.filter((t) => time - t.time < 130);
      grip.trail = [...(recent.length ? recent : grip.trail.slice(-1)), { at: to, time }];
    }
    for (const [id, [one, two]] of byPane) {
      const pane = this.find(id);
      if (!pane || !one) continue;
      const both = two && [...this.grips.values()].filter((g) => g.id === id).length === 2;
      if (both) pull(pane.at, one, two);
      else if ([...this.grips.values()].filter((g) => g.id === id).length === 1) {
        pane.at.x += one.to.x - one.from.x;
        pane.at.y += one.to.y - one.from.y;
      }
    }
  }

  /** Letting go while moving fast throws the window away. */
  release(who: string): 'thrown' | 'placed' | null {
    const grip = this.grips.get(who);
    if (!grip) return null;
    this.grips.delete(who);
    const pane = this.find(grip.id);
    if (!pane || this.isHeld(pane.id)) return null;
    if (!grip.moved) this.past.pop(); // only a tap, so there's nothing to undo
    const [first, last] = [grip.trail[0]!, grip.trail.at(-1)!];
    const seconds = (last.time - first.time) / 1000;
    const speed = seconds > 0.02 ? { x: (last.at.x - first.at.x) / seconds, y: (last.at.y - first.at.y) / seconds } : { x: 0, y: 0 };
    const offScreen = pane.at.x < 0 || pane.at.x > this.wide || pane.at.y < 0 || pane.at.y > 1;
    if (Math.hypot(speed.x, speed.y) < THROW && !offScreen) return 'placed';
    pane.flying = { ...speed, spin: speed.x * 0.8 };
    if (this.chosen === pane.id) this.chosen = null;
    return 'thrown';
  }

  // ---- The same things without hands ----

  resize(id: number, by: number) {
    const pane = this.find(id);
    if (!pane) return;
    this.rememberOnce(`resize ${id}`);
    scale(pane.at, by);
  }
  nudge(id: number, x: number, y: number) {
    const pane = this.find(id);
    if (!pane) return;
    this.rememberOnce(`nudge ${id}`);
    pane.at.x = Math.max(0, Math.min(this.wide, pane.at.x + x));
    pane.at.y = Math.max(0, Math.min(1, pane.at.y + y));
  }
  restyle(id: number, look: number) {
    const pane = this.find(id);
    if (!pane) return;
    this.remember();
    this.panes = this.panes.map((p) => (p === pane ? { ...p, look } : p));
  }
  remove(id: number) {
    if (!this.find(id)) return;
    this.remember();
    this.panes = this.panes.filter((p) => p.id !== id);
    this.letGoOf(id);
  }
  clear() {
    if (!this.panes.length) return;
    this.remember();
    this.panes = [];
    this.grips.clear();
    this.chosen = null;
  }
  private letGoOf(id: number) {
    for (const [who, grip] of this.grips) if (grip.id === id) this.grips.delete(who);
    if (this.chosen === id) this.chosen = null;
  }

  /** Moves whatever is flying, and forgets it once it's out of sight. */
  step(seconds: number) {
    for (const { at, flying } of this.panes) {
      if (!flying) continue;
      flying.y += 3.2 * seconds; // gravity
      at.x += flying.x * seconds;
      at.y += flying.y * seconds;
      at.turn += flying.spin * seconds;
    }
    this.panes = this.panes.filter(({ at, flying }) => {
      const reach = Math.hypot(at.w, at.h) / 2;
      return !flying || (at.x > -reach && at.x < this.wide + reach && at.y > -reach * 4 && at.y < 1 + reach);
    });
  }
}

function scale(at: Box, by: number) {
  const size = Math.max(at.w, at.h);
  const allowed = Math.max(SMALLEST / Math.min(at.w, at.h), Math.min(LARGEST / size, by));
  at.w *= allowed;
  at.h *= allowed;
  return allowed;
}

/** Stretches, turns and moves a window so both grips stay where they took hold. */
function pull(at: Box, one: { from: Point; to: Point }, two: { from: Point; to: Point }) {
  const before = distance(one.from, two.from);
  const after = distance(one.to, two.to);
  if (before < 0.02 || after < 0.02) return;
  const by = scale(at, after / before);
  const angle = Math.atan2(two.to.y - one.to.y, two.to.x - one.to.x) - Math.atan2(two.from.y - one.from.y, two.from.x - one.from.x);
  const [cos, sin] = [Math.cos(angle) * by, Math.sin(angle) * by];
  const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const [from, to] = [middle(one.from, two.from), middle(one.to, two.to)];
  const [x, y] = [at.x - from.x, at.y - from.y];
  at.x = to.x + x * cos - y * sin;
  at.y = to.y + x * sin + y * cos;
  at.turn += Math.atan2(Math.sin(angle), Math.cos(angle));
}
