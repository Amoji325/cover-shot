// Finds hands in the video. MediaPipe Hands, a model from Google, does the
// tracking. It runs in the browser, so no video is sent anywhere.
import type { Point } from './frame';

interface Hands {
  setOptions(options: object): void;
  onResults(callback: (results: { multiHandLandmarks?: Point[][] }) => void): void;
  initialize(): Promise<void>;
  send(input: { image: HTMLVideoElement }): Promise<void>;
}
declare global {
  interface Window { Hands?: new (config: { locateFile: (file: string) => string }) => Hands }
}

export class HandTracker {
  /** 21 points for each hand in view, from 0 to 1 across the picture. */
  hands: Point[][] = [];
  private busy = false;

  private constructor(private model: Hands) {
    model.setOptions({ maxNumHands: 2, modelComplexity: 1, minDetectionConfidence: 0.6, minTrackingConfidence: 0.5 });
    model.onResults((results) => { this.hands = results.multiHandLandmarks ?? []; });
  }

  static async load(): Promise<HandTracker> {
    const folder = new URL('hand-tracker/', document.baseURI).href;
    if (!window.Hands) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `${folder}hands.js`;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('The hand tracker did not load.'));
        document.head.append(script);
      });
    }
    const tracker = new HandTracker(new window.Hands!({ locateFile: (file) => folder + file }));
    await tracker.model.initialize();
    return tracker;
  }

  /** Looks for hands in this frame. Skips it, and says so, if it's still on the last one. */
  async look(video: HTMLVideoElement): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    try { await this.model.send({ image: video }); } finally { this.busy = false; }
    return true;
  }
}
