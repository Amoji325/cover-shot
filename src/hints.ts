// The lines that show what your hands are doing. They sit on their own layer, so
// they never end up in a saved picture or clip.
import { corners, type Box, type Point } from './frame';
import type { Collage } from './collage';
import type { Gestures } from './gestures';

const [HOT, PLAIN, EDGE] = ['#ff6b29', '#ffffff', 'rgb(27 21 48 / 0.55)'];

export function drawHints(canvas: HTMLCanvasElement, collage: Collage, gestures: Gestures | null, mouse: number | null): void {
  const g = canvas.getContext('2d')!;
  const H = canvas.height;
  const unit = H / 100;
  g.clearRect(0, 0, canvas.width, H);
  g.lineJoin = 'round';
  const at = (p: Point) => [p.x * H, p.y * H] as const;
  const outline = (box: Box, color: string, width: number) => {
    const points = corners(box).map(at);
    for (const [style, size] of [[EDGE, width + unit * 0.35], [color, width]] as const) {
      g.strokeStyle = style;
      g.lineWidth = size;
      g.beginPath();
      points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.stroke();
    }
  };

  for (const pane of collage.panes) {
    if (pane.flying) continue;
    if (collage.isHeld(pane.id)) outline(pane.at, HOT, unit * 0.45);
    else if (pane.id === collage.chosen || pane.id === mouse) outline(pane.at, PLAIN, unit * 0.3);
  }
  if (!gestures) return;

  if (gestures.draft) {
    outline(gestures.draft, PLAIN, unit * 0.3);
    // The outline fills with orange as you hold still.
    const points = [...corners(gestures.draft), corners(gestures.draft)[0]!];
    let left = gestures.held * 4;
    g.strokeStyle = HOT;
    g.lineWidth = unit * 0.9;
    g.beginPath();
    g.moveTo(...at(points[0]!));
    for (let i = 0; i < 4 && left > 0; i += 1, left -= 1) {
      const [a, b] = [points[i]!, points[i + 1]!];
      const part = Math.min(1, left);
      g.lineTo(...at({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part }));
    }
    if (gestures.held > 0.02) g.stroke();
    return;
  }

  // A ring that tightens as your fingers close, so you can see where a pinch will land.
  for (const hand of gestures.hands) {
    if (hand.gap > 0.9) continue;
    const near = collage.topAt(hand.pinch);
    if (!near && !hand.pinched) continue;
    const [x, y] = at(hand.pinch);
    const radius = hand.pinched ? unit * 1.3 : unit * (1.3 + hand.gap * 4);
    for (const [style, size] of [[EDGE, unit * 0.9], [hand.pinched ? HOT : PLAIN, unit * 0.5]] as const) {
      g.strokeStyle = style;
      g.lineWidth = size;
      g.beginPath();
      g.arc(x, y, radius, 0, 7);
      g.stroke();
    }
    if (hand.pinched) { g.fillStyle = HOT; g.fill(); }
  }
}
