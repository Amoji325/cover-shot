import '@fontsource-variable/archivo/standard.css';
import './styles.css';
import { driftingFrame, paintScene } from './demo';
import { findFrame, follow, furthestMove, type Quad } from './frame';
import { HandTracker } from './hands';
import { LOOKS } from './looks';
import { Stage, type View } from './stage';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('video');
const canvas = $<HTMLCanvasElement>('stage');
const scene = document.createElement('canvas');

const HOLD_MS = 1100; // how long to keep still before it saves
const STILL = 0.022; // movement allowed while holding, as a share of the picture
const LOST_MS = 350; // keep the frame this long if the tracker loses a hand
const COVER_SIZE = 1200;

let stage: Stage;
let tracker: HandTracker | undefined;
let stream: MediaStream | undefined;

let choice: number | 'mix' = 'mix'; // one look, or a new one for every frame
let look = 0;
let quad: Quad | null = null;
let shown = 0;
let seenAt = 0;
let lost = false; // the last look, a while after seeing the hands, didn't find them
let anchor: Quad | null = null; // where the hands were when they stopped moving
let stillSince = 0;
let saved = false; // this frame has been saved; wait for a new one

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
    tracker ??= await HandTracker.load();
  } catch (error) {
    stop();
    say(explain(error));
    return;
  } finally {
    button.disabled = false;
  }
  stream.getVideoTracks()[0]?.addEventListener('ended', stop);
  forget();
  look = choice === 'mix' ? 0 : choice;
  $('intro').hidden = true;
  $('live').hidden = false;
}

function stop() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = undefined;
  video.srcObject = null;
  forget();
  $('intro').hidden = false;
  $('live').hidden = true;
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

function forget() {
  quad = null;
  anchor = null;
  shown = 0;
  saved = false;
}

// ---- Every time the screen refreshes ----

function tick(now: number) {
  requestAnimationFrame(tick);
  if (stream && tracker && video.videoWidth) live(now);
  else demo(now / 1000);
}

function demo(t: number) {
  resize(960, 600);
  paintScene(scene, t);
  const turn = Math.floor(t / 3.6);
  const current = choice === 'mix' ? turn % LOOKS.length : choice;
  const part = (t / 3.6) % 1;
  const fade = choice === 'mix' ? Math.min(1, part * 9, (1 - part) * 9) : 1;
  stage.draw(scene, { quad: driftingFrame(t), shown: fade, held: 0, look: current, mirror: false });
  tag(LOOKS[current]!.name);
}

function live(now: number) {
  resize(video.videoWidth, video.videoHeight);
  const wide = video.videoWidth / video.videoHeight;
  void tracker!.look(video).then((done) => { if (done && stream) track(wide, performance.now()); });

  if (quad && lost) {
    shown = Math.max(0, shown - 0.08);
    if (shown === 0) endFrame();
  } else if (quad) shown = Math.min(1, shown + 0.12);

  const held = anchor && !saved ? Math.min(1, (now - stillSince) / HOLD_MS) : 0;
  stage.draw(video, view(held));
  if (quad && held >= 1) keep();
  tag(quad ? LOOKS[look]!.name : '');
  if (!quad) say(tracker!.hands.length === 1 ? 'One hand found. Bring in the other one.' : tracker!.hands.length ? 'Spread your thumbs and index fingers into Ls.' : 'Hold up both hands.');
  else say(saved ? 'Saved. Drop your hands, then make a new frame.' : 'Hold still to save it.');
}

const view = (held: number): View => ({ quad, shown, held, look, mirror: true });

/** Takes the newest hand positions and moves the frame toward them. */
function track(wide: number, now: number) {
  // Flip left and right to match the mirror. Work in square units, so that a right
  // angle in real life is a right angle in the numbers too.
  const hands = tracker!.hands.map((hand) => hand.map((p) => ({ x: (1 - p.x) * wide, y: p.y })));
  const found = findFrame(hands);
  if (!found) {
    lost = now - seenAt > LOST_MS;
    return;
  }
  lost = false;
  const next = found.map((p) => ({ x: p.x / wide, y: p.y })) as Quad;
  quad = quad ? follow(quad, next) : next;
  seenAt = now;
  if (!anchor || furthestMove(anchor, quad) > STILL) { anchor = quad; stillSince = now; }
}

/** The hands came down. The next frame gets the next look. */
function endFrame() {
  forget();
  if (choice === 'mix') look = (look + 1) % LOOKS.length;
}

// ---- Saving ----

function keep() {
  if (!quad || saved) return;
  saved = true;
  const cover = stage.save(video, view(0), COVER_SIZE);
  document.body.classList.add('flash');
  setTimeout(() => document.body.classList.remove('flash'), 180);
  cover.toBlob((blob) => {
    if (!blob) return;
    const title = $<HTMLInputElement>('title').value.trim() || 'Untitled';
    const url = URL.createObjectURL(blob);
    const item = document.createElement('li');
    const image = new Image();
    image.src = url;
    image.alt = `${title}, in the ${LOOKS[look]!.name} look`;
    const download = document.createElement('a');
    download.href = url;
    download.download = `${title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'cover'}.jpg`;
    download.textContent = 'Download';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'link';
    remove.textContent = 'Delete';
    remove.addEventListener('click', () => { item.remove(); URL.revokeObjectURL(url); showCrate(); });
    item.append(image, download, remove);
    $('covers').prepend(item);
    showCrate();
  }, 'image/jpeg', 0.92);
}
const showCrate = () => { $('crate-empty').hidden = $('covers').children.length > 0; };

// ---- The page ----

function say(text: string) { const el = $('status'); if (el.textContent !== text) el.textContent = text; }
function tag(text: string) { const el = $('look-name'); if (el.textContent !== text) el.textContent = text; }

function resize(width: number, height: number) {
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
}

/** The look buttons show the real looks, made from the painted scene. */
function showLooks() {
  paintScene(scene, 5);
  const square: Quad = [{ x: 0.24, y: 0.06 }, { x: 0.8, y: 0.06 }, { x: 0.8, y: 0.956 }, { x: 0.24, y: 0.956 }];
  stage.measure(scene, { quad: square, shown: 1, held: 0, look: 0, mirror: false });
  const options = [{ name: 'Surprise me', about: 'A new look for every frame', value: 'mix' as const }, ...LOOKS.map((l, i) => ({ ...l, value: i }))];
  $('looks').replaceChildren(...options.map(({ name, about, value }) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'look';
    input.checked = choice === value;
    input.addEventListener('change', () => { choice = value; if (value !== 'mix') look = value; });
    const picture = value === 'mix' ? document.createElement('span') : stage.save(scene, { quad: square, shown: 1, held: 0, look: value, mirror: false }, 320);
    picture.className = value === 'mix' ? 'mix' : '';
    const words = document.createElement('span');
    words.innerHTML = '<b></b><small></small>';
    words.querySelector('b')!.textContent = name;
    words.querySelector('small')!.textContent = about;
    label.append(input, picture, words);
    return label;
  }));
}

function readWords() {
  stage.setWords($<HTMLInputElement>('title').value.trim() || 'Untitled', $<HTMLInputElement>('artist').value.trim() || 'Unknown artist');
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
  await Promise.all(['300', '500', '800', '900'].map((w) => document.fonts.load(`${w} 40px "Archivo Variable"`))).catch(() => undefined);
  readWords();
  showLooks();
  let typing: ReturnType<typeof setTimeout>;
  for (const id of ['title', 'artist']) $(id).addEventListener('input', () => { readWords(); clearTimeout(typing); typing = setTimeout(showLooks, 250); });
  $('start').addEventListener('click', start);
  $('stop').addEventListener('click', stop);
  $('save').addEventListener('click', () => { saved = false; keep(); });
  requestAnimationFrame(tick);
}
void begin();
