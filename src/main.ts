import '@fontsource-variable/archivo/standard.css';
import './styles.css';
import { Collage, MOST } from './collage';
import { DEMO, demoPanes, demoSeen, paintScene, SAMPLE } from './demo';
import type { Point } from './frame';
import { Gestures } from './gestures';
import { drawHints } from './hints';
import { LOOKS } from './looks';
import { Stage } from './stage';
import { Trackers, type Seen } from './trackers';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('video');
const canvas = $<HTMLCanvasElement>('stage');
const hints = $<HTMLCanvasElement>('hints');
const scene = document.createElement('canvas');

const CLIP_SECONDS = 6;
const still = matchMedia('(prefers-reduced-motion: reduce)');

let stage: Stage;
let trackers: Trackers | undefined;
let stream: MediaStream | undefined;
const collage = new Collage();
const gestures = new Gestures(collage);

let choice: number | 'mix' = 'mix'; // one look, or a different one for every window
let upNext = 0;
const born = new Map<number, number>(); // when each window was made, for the fade
let hovering: number | null = null;
let message = { text: '', until: 0 };
let saving = false;
let before = 0;

// ---- Camera ----

async function start() {
  const button = $<HTMLButtonElement>('start');
  button.disabled = true;
  say('Getting the hand tracker ready…');
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotSupportedError');
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    video.srcObject = stream;
    await video.play();
    trackers ??= await Trackers.load();
  } catch (error) {
    stop();
    say(explain(error));
    return;
  } finally {
    button.disabled = false;
  }
  stream.getVideoTracks()[0]?.addEventListener('ended', stop);
  $('intro').hidden = true;
  $('live').hidden = $('bar').hidden = false;
}

function stop() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = undefined;
  video.srcObject = null;
  gestures.forget();
  trackers?.forget();
  $('intro').hidden = false;
  $('live').hidden = $('bar').hidden = true;
  say('');
}

function explain(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') return 'The camera is blocked. Allow it in the address bar, then try again.';
  if (name === 'NotFoundError') return 'No camera found. Connect one, then try again.';
  if (name === 'NotReadableError') return 'Another app is using the camera. Close it, then try again.';
  if (name === 'NotSupportedError') return 'This browser can’t use the camera here. Try Chrome, Edge or Safari.';
  return 'The hand tracker didn’t load. Reload the page to try again.';
}

// ---- Every time the screen refreshes ----

function tick(now: number) {
  requestAnimationFrame(tick);
  if (stream && trackers && video.videoWidth) live(now);
  else demo(now / 1000);
  before = now;
}

function demo(now: number) {
  const t = still.matches ? 4 : now;
  resize(DEMO.width, DEMO.height);
  stage.mirror = false;
  paintScene(scene, t);
  stage.draw(scene, demoPanes(t, choice), demoSeen(t));
  hints.getContext('2d')!.clearRect(0, 0, hints.width, hints.height);
}

const shownPanes = (now: number) => [
  ...collage.panes.map((pane) => ({ ...pane, shown: Math.min(1, (now - (born.get(pane.id) ?? 0)) / 180) })),
  ...(gestures.draft ? [{ id: 0, look: nextLook(), from: gestures.draft, at: gestures.draft }] : []),
];
const seenNow = (): Seen => ({ hands: trackers!.hands, trails: gestures.hands.map((hand) => hand.trail), body: trackers!.body, face: trackers!.face });
const nextLook = () => (choice === 'mix' ? upNext % LOOKS.length : choice);

function live(now: number) {
  resize(video.videoWidth, video.videoHeight);
  collage.wide = video.videoWidth / video.videoHeight;
  stage.mirror = true;
  const panes = shownPanes(now);
  const needs = new Set(panes.flatMap((pane) => LOOKS[pane.look]!.needs ?? []));
  void trackers!.look(video, needs).then((done) => { if (done && stream) react(performance.now()); });
  trackers!.settle();
  collage.step(Math.min(0.05, (now - before) / 1000));
  stage.draw(video, panes, seenNow());
  drawHints(hints, collage, gestures, hovering);
  say(now < message.until ? message.text : advice());
  buttons();
}

function react(now: number) {
  for (const { type } of gestures.update(trackers!.hands, now)) {
    if (type === 'made') {
      const box = gestures.take();
      const pane = box && collage.add(box, nextLook());
      if (!pane) continue;
      born.set(pane.id, now - 180); // it was already showing as a draft
      upNext += 1;
      announce(`${LOOKS[pane.look]!.name}. Drop your hands, or pinch it to move it.`);
    }
    if (type === 'full') announce(`That’s ${MOST} windows, the most you can have. Throw one away first.`);
    if (type === 'thrown') announce('Gone. Undo brings it back.');
  }
}

function advice(): string {
  if (trackers!.loading) return `Getting the ${trackers!.loading} tracker ready…`;
  if (gestures.draft) return 'Hold still to keep it.';
  if (gestures.hands.some((hand) => collage.holding(hand.id))) return 'Drag to move. Let go to drop it.';
  if (collage.panes.length) return '';
  const count = trackers!.hands.length;
  if (count === 0) return 'Hold up both hands.';
  return count === 1 ? 'One hand found. Bring in the other one.' : 'Spread your thumbs and index fingers into Ls.';
}

// ---- Mouse, touch and keyboard ----

const spot = (event: MouseEvent): Point => {
  const box = canvas.getBoundingClientRect();
  return { x: ((event.clientX - box.left) / box.width) * collage.wide, y: (event.clientY - box.top) / box.height };
};
const isLive = () => Boolean(stream && trackers);

function listen() {
  canvas.addEventListener('pointerdown', (event) => {
    if (!isLive()) return;
    if (collage.grab(`pointer-${event.pointerId}`, spot(event), event.timeStamp)) canvas.setPointerCapture(event.pointerId);
    else collage.chosen = null;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!isLive()) return;
    hovering = collage.topAt(spot(event), 0)?.id ?? null;
    canvas.style.cursor = hovering === null ? '' : event.buttons ? 'grabbing' : 'grab';
    const who = `pointer-${event.pointerId}`;
    if (collage.holding(who)) collage.drag(new Map([[who, spot(event)]]), event.timeStamp);
  });
  for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, (event) => {
    if (collage.release(`pointer-${event.pointerId}`) === 'thrown') announce('Gone. Undo brings it back.');
  });
  canvas.addEventListener('pointerleave', () => { hovering = null; });
  canvas.addEventListener('wheel', (event) => {
    const pane = isLive() && collage.topAt(spot(event), 0);
    if (!pane) return;
    event.preventDefault();
    collage.resize(pane.id, Math.exp(-event.deltaY * 0.0015));
  }, { passive: false });
  canvas.addEventListener('keydown', (event) => {
    const id = collage.chosen ?? collage.panes.at(-1)?.id;
    if (!isLive() || id === undefined) return;
    collage.chosen = id;
    const steps: Record<string, () => void> = {
      ArrowLeft: () => collage.nudge(id, -0.02, 0), ArrowRight: () => collage.nudge(id, 0.02, 0),
      ArrowUp: () => collage.nudge(id, 0, -0.02), ArrowDown: () => collage.nudge(id, 0, 0.02),
      '+': () => collage.resize(id, 1.06), '=': () => collage.resize(id, 1.06), '-': () => collage.resize(id, 0.94),
      Delete: () => collage.remove(id), Backspace: () => collage.remove(id),
    };
    if (!steps[event.key]) return;
    event.preventDefault();
    steps[event.key]!();
  });
  addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'z' && isLive() && !(event.target instanceof HTMLInputElement)) { event.preventDefault(); collage.undo(); }
  });

  $('start').addEventListener('click', start);
  $('stop').addEventListener('click', stop);
  $('undo').addEventListener('click', () => collage.undo());
  $('clear').addEventListener('click', () => collage.clear());
  $('remove').addEventListener('click', () => { if (collage.chosen !== null) collage.remove(collage.chosen); });
  $('restyle').addEventListener('click', () => { const pane = collage.find(collage.chosen); if (pane) collage.restyle(pane.id, (pane.look + 1) % LOOKS.length); });
  $('picture').addEventListener('click', () => void afterCountdown(takePicture));
  $('clip').addEventListener('click', () => void afterCountdown(recordClip));
}

function buttons() {
  const set = (id: string, off: boolean) => { const el = $<HTMLButtonElement>(id); if (el.disabled !== off) el.disabled = off; };
  const chosen = Boolean(collage.find(collage.chosen));
  set('restyle', !chosen);
  set('remove', !chosen);
  set('undo', !collage.canUndo);
  set('clear', !collage.panes.length);
  set('picture', saving);
  set('clip', saving);
}

// ---- Saving ----

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Gives you time to step back from the keyboard and pose. */
async function afterCountdown(save: () => Promise<void>) {
  if (saving) return;
  saving = true;
  try {
    for (let n = 3; n > 0 && isLive(); n -= 1) { $('count').textContent = `${n}`; await wait(800); }
    $('count').textContent = '';
    if (isLive()) await save();
  } finally {
    $('count').textContent = '';
    saving = false;
  }
}

async function takePicture() {
  const height = 1440;
  const width = Math.round((height * collage.wide) / 2) * 2;
  const picture = stage.picture(video, shownPanes(performance.now()).filter((pane) => pane.id), seenNow(), width, height);
  $('frame').classList.add('flash');
  setTimeout(() => $('frame').classList.remove('flash'), 180);
  const blob = await new Promise<Blob | null>((resolve) => picture.toBlob(resolve, 'image/jpeg', 0.93));
  if (blob) keep(blob, 'jpg');
}

async function recordClip() {
  const type = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => window.MediaRecorder?.isTypeSupported(t));
  if (!type) { announce('This browser can’t record clips. Save a picture instead.'); return; }
  const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 9_000_000 });
  const parts: Blob[] = [];
  recorder.addEventListener('dataavailable', (event) => parts.push(event.data));
  const finished = new Promise((resolve) => recorder.addEventListener('stop', resolve, { once: true }));
  recorder.start();
  $('frame').classList.add('recording');
  for (let left = CLIP_SECONDS; left > 0 && isLive(); left -= 1) { $('clip').textContent = `Recording… ${left}`; await wait(1000); }
  recorder.stop();
  await finished;
  $('frame').classList.remove('recording');
  $('clip').textContent = `Record ${CLIP_SECONDS} seconds`;
  keep(new Blob(parts, { type: type.split(';')[0] }), type.startsWith('video/mp4') ? 'mp4' : 'webm');
}

let saved = 0;
function keep(blob: Blob, kind: string) {
  saved += 1;
  const url = URL.createObjectURL(blob);
  const item = document.createElement('li');
  const isPicture = kind === 'jpg';
  const view = isPicture ? new Image() : document.createElement('video');
  view.src = url;
  if (view instanceof HTMLVideoElement) Object.assign(view, { controls: true, loop: true, muted: true, playsInline: true });
  else view.alt = `Collage ${saved}`;
  const download = document.createElement('a');
  download.href = url;
  download.download = `cover-shot-${saved}.${kind}`;
  download.textContent = `Download ${isPicture ? 'picture' : 'clip'}`;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'link';
  remove.textContent = 'Delete';
  const showEmpty = () => { $('crate-empty').hidden = $('saves').children.length > 0; };
  remove.addEventListener('click', () => { item.remove(); URL.revokeObjectURL(url); showEmpty(); });
  item.append(view, download, remove);
  $('saves').prepend(item);
  showEmpty();
  announce('Saved. It’s below, ready to download.');
}

// ---- The page ----

function say(text: string) { const el = $('status'); if (el.textContent !== text) el.textContent = text; }
function announce(text: string) { message = { text, until: performance.now() + 2600 }; }

function resize(width: number, height: number) {
  if (canvas.width === width && canvas.height === height) return;
  [canvas.width, canvas.height] = [hints.width, hints.height] = [width, height];
}

/** The look buttons show the real looks, made from the drawn person. */
function showLooks() {
  paintScene(scene, 4);
  stage.mirror = false;
  const size = 300;
  const options = [{ name: 'Surprise me', about: 'A new look for every window', value: 'mix' as const }, ...LOOKS.map((look, i) => ({ ...look, value: i }))];
  $('looks').replaceChildren(...options.map(({ name, about, value }) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'look';
    input.checked = choice === value;
    input.addEventListener('change', () => { choice = value; });
    const picture = document.createElement('canvas');
    [picture.width, picture.height] = [size, size];
    const g = picture.getContext('2d')!;
    const [W, H] = [size * (DEMO.width / DEMO.height), size];
    const at = { x: W / H / 2, y: 0.5, w: 1, h: 1, turn: 0 };
    const cut = (look: number, x: number, width: number) => g.drawImage(stage.picture(scene, [{ id: -100 - look, look, from: SAMPLE, at }], demoSeen(4), W, H), (W - H) / 2 + x, 0, width, H, x, 0, width, H);
    if (value === 'mix') [0, 6, 3, 1].forEach((look, i) => cut(look, (size / 4) * i, size / 4));
    else cut(value, 0, size);
    const words = document.createElement('span');
    const [title, note] = [document.createElement('b'), document.createElement('small')];
    [title.textContent, note.textContent] = [name, about];
    words.append(title, note);
    label.append(input, picture, words);
    return label;
  }));
}

async function begin() {
  try {
    stage = new Stage(canvas);
  } catch {
    say('This browser can’t draw the looks. Try a recent version of Chrome, Edge or Safari.');
    $<HTMLButtonElement>('start').disabled = true;
    return;
  }
  // Words are drawn onto a picture, so the typeface has to be ready first.
  await Promise.all(['300', '500', '600', '800', '900'].map((w) => document.fonts.load(`${w} 40px "Archivo Variable"`))).catch(() => undefined);
  showLooks();
  let typing: ReturnType<typeof setTimeout>;
  for (const id of ['title', 'artist']) $(id).addEventListener('input', () => {
    stage.words = { title: $<HTMLInputElement>('title').value.trim(), artist: $<HTMLInputElement>('artist').value.trim() };
    clearTimeout(typing);
    typing = setTimeout(showLooks, 250);
  });
  listen();
  requestAnimationFrame(tick);
}
void begin();
