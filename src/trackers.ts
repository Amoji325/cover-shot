// Finds hands, bodies and faces in the video. The models are MediaPipe's, from
// Google. They run in the browser, so no video is sent anywhere.
import { mix, type Point } from './frame';

export interface Spot extends Point { z?: number; visibility?: number }
/** Everything the looks can draw on, in screen heights and mirrored like the picture. */
export interface Seen { hands: Point[][]; trails: Point[][]; body: Spot[] | null; face: Spot[] | null }
export type Need = 'body' | 'face';

interface Model {
  setOptions(options: object): void;
  onResults(callback: (results: Record<string, unknown>) => void): void;
  initialize(): Promise<void>;
  send(input: { image: HTMLVideoElement }): Promise<void>;
}
type Maker = new (config: { locateFile: (file: string) => string }) => Model;

const MODELS = {
  hands: { folder: 'hands', maker: 'Hands', options: { maxNumHands: 2, modelComplexity: 1, minDetectionConfidence: 0.6, minTrackingConfidence: 0.5 } },
  body: { folder: 'pose', maker: 'Pose', options: { modelComplexity: 0, smoothLandmarks: true, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 } },
  face: { folder: 'face_mesh', maker: 'FaceMesh', options: { maxNumFaces: 1, refineLandmarks: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 } },
};

/** Picks at most one extra tracker for this turn: the one that has waited longest.
 *  Hands run every time, because they're what you control things with. */
export function whoseTurn(needs: Iterable<Need>, lastRun: Record<Need, number>, now: number, rest = 55): Need | null {
  const waiting = [...needs].filter((need) => now - lastRun[need] >= rest).sort((a, b) => lastRun[a] - lastRun[b]);
  return waiting[0] ?? null;
}

export class Trackers {
  hands: Point[][] = [];
  body: Spot[] | null = null;
  face: Spot[] | null = null;
  loading: Need | null = null;
  private next: { body: Spot[] | null; face: Spot[] | null } = { body: null, face: null };
  private models: { hands?: Model; body?: Model; face?: Model } = {};
  private asked = new Set<Need>();
  private queue: Promise<unknown> = Promise.resolve();
  private lastRun = { body: 0, face: 0 };
  private busy = false;
  private wide = 1;

  static async load(): Promise<Trackers> {
    const trackers = new Trackers();
    await trackers.add('hands');
    return trackers;
  }

  private async add(name: keyof typeof MODELS) {
    const { folder, maker, options } = MODELS[name];
    const from = new URL(`trackers/${folder}/`, document.baseURI).href;
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `${from}${folder}.js`;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`The ${name} tracker did not load.`));
      document.head.append(script);
    });
    const model = new (window as unknown as Record<string, Maker>)[maker]!({ locateFile: (file) => from + file });
    model.setOptions(options);
    model.onResults((results) => this.read(name, results));
    await model.initialize();
    this.models[name] = model;
  }

  /** Loads the body or face tracker the first time a look needs it. They load one
   *  at a time, because these packages share names and trip over each other. */
  want(need: Need) {
    if (this.asked.has(need)) return;
    this.asked.add(need);
    this.queue = this.queue.then(async () => {
      this.loading = need;
      await this.add(need).catch(() => undefined); // the look still works, just without its drawing
      this.loading = null;
    });
  }

  private read(name: keyof typeof MODELS, results: Record<string, unknown>) {
    const place = (points: Spot[]) => points.map((p) => ({ x: (1 - p.x) * this.wide, y: p.y, z: (p.z ?? 0) * this.wide, visibility: p.visibility }));
    if (name === 'hands') this.hands = ((results.multiHandLandmarks as Spot[][] | undefined) ?? []).map(place);
    else if (name === 'body') this.next.body = results.poseLandmarks ? place(results.poseLandmarks as Spot[]) : null;
    else this.next.face = (results.multiFaceLandmarks as Spot[][] | undefined)?.[0] ? place((results.multiFaceLandmarks as Spot[][])[0]!) : null;
  }

  /** Looks at this frame. Returns false if it's still working on the last one. */
  async look(video: HTMLVideoElement, needs: Set<Need>): Promise<boolean> {
    if (this.busy || !this.models.hands) return false;
    this.busy = true;
    try {
      this.wide = video.videoWidth / video.videoHeight;
      await this.models.hands.send({ image: video });
      needs.forEach((need) => this.want(need));
      const ready = [...needs].filter((need) => this.models[need]);
      const turn = whoseTurn(ready, this.lastRun, performance.now());
      if (turn) {
        await this.models[turn]!.send({ image: video });
        this.lastRun[turn] = performance.now();
      }
    } finally {
      this.busy = false;
    }
    return true;
  }

  /** Eases the body and face toward where they were last seen, so they move
   *  smoothly even though they're only checked every other frame. */
  settle() {
    for (const name of ['body', 'face'] as const) {
      const [before, next] = [this[name], this.next[name]];
      this[name] = before && next
        ? next.map((p, i) => ({ ...p, ...mix(before[i]!, p, 0.45) }))
        : next;
    }
  }

  forget() {
    this.hands = [];
    this.body = this.face = this.next.body = this.next.face = null;
  }
}
