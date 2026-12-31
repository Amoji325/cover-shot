// What plays before the camera is on: a small painted scene, with the frame
// drifting over it. It shows the idea without asking for anything.
import type { Quad } from './frame';

export function paintScene(canvas: HTMLCanvasElement, t: number): void {
  const W = (canvas.width = 960);
  const H = (canvas.height = 600);
  const g = canvas.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, H * 0.75);
  sky.addColorStop(0, '#5f7fc4'); sky.addColorStop(0.55, '#e7a9a8'); sky.addColorStop(1, '#ffd9a0');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff3d1';
  g.beginPath(); g.arc(610, 285, 74, 0, 7); g.fill();
  const hill = (base: number, height: number, wave: number, shift: number, color: string) => {
    g.fillStyle = color;
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) g.lineTo(x, base - Math.sin(x / wave + shift) * height - Math.sin(x / (wave * 0.37) + shift * 2) * height * 0.3);
    g.lineTo(W, H); g.fill();
  };
  hill(390, 46, 150, 0.6, '#8d7fae');
  hill(450, 34, 120, 2.4, '#5d5c8c');
  // A house with its lights on.
  g.fillStyle = '#2c2a4d'; g.fillRect(330, 372, 118, 82);
  g.beginPath(); g.moveTo(316, 376); g.lineTo(389, 318); g.lineTo(462, 376); g.fill();
  g.fillStyle = '#ffd36b'; g.fillRect(352, 398, 26, 28); g.fillRect(400, 398, 26, 28);
  hill(520, 22, 170, 4.1, '#34325a');
  // Trees, and a car going by.
  g.fillStyle = '#1f1d3c';
  for (const [x, s] of [[120, 1], [190, 0.72], [742, 1.1], [826, 0.8], [880, 0.95]] as const) {
    g.beginPath(); g.moveTo(x - 34 * s, 506); g.lineTo(x, 506 - 150 * s); g.lineTo(x + 34 * s, 506); g.fill();
  }
  g.fillRect(0, 546, W, 54);
  const car = ((t * 70) % (W + 300)) - 150;
  g.fillStyle = '#d9574f'; g.beginPath(); g.roundRect(car, 520, 104, 28, 8); g.roundRect(car + 22, 500, 58, 26, 8); g.fill();
  g.fillStyle = '#fff6cf'; g.beginPath(); g.arc(car + 102, 533, 6, 0, 7); g.fill();
  g.fillStyle = '#12112a'; for (const w of [24, 82]) { g.beginPath(); g.arc(car + w, 549, 11, 0, 7); g.fill(); }
}

/** A frame that drifts and tilts slowly. */
export function driftingFrame(t: number): Quad {
  const x = 0.5 + Math.sin(t * 0.37) * 0.09;
  const y = 0.52 + Math.cos(t * 0.29) * 0.05;
  const tilt = Math.sin(t * 0.43) * 0.1;
  const half = 0.36 + Math.sin(t * 0.31) * 0.03;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([dx, dy], i) => {
    const [px, py] = [dx! * half + (i === 1 ? 0.02 : 0), dy! * half];
    return { x: x + (px * Math.cos(tilt) - py * Math.sin(tilt)) * 0.625, y: y + px * Math.sin(tilt) + py * Math.cos(tilt) };
  }) as Quad;
}
