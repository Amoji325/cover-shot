// Draws the camera and every window on the graphics chip.
import { corners, type Box } from './frame';
import type { Pane } from './collage';
import { draw as sketch, hasDrawing, isAlive, type Words } from './drawings';
import { FRAGMENT, VERTEX } from './looks';
import type { Seen } from './trackers';

export type Source = HTMLVideoElement | HTMLCanvasElement;
type Shown = Pick<Pane, 'id' | 'look' | 'from' | 'at'> & { shown?: number };
interface Kept { canvas: HTMLCanvasElement; texture: WebGLTexture; made: string; dark: number; bright: number; checked: number; used: number }

const UNIFORMS = ['uPlace', 'uVideo', 'uDrawing', 'uFrom', 'uShape', 'uLevels', 'uTime', 'uMirror', 'uShown', 'uLook'];
const WHOLE = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const DRAWING_SIZE = 640;

const sizeOf = (source: Source): [number, number] =>
  source instanceof HTMLVideoElement ? [source.videoWidth, source.videoHeight] : [source.width, source.height];

/** The step from a spot in a box (0 to 1) to a spot on the screen (0 to 1), column by column. */
const matrix = ({ x, y, w, h, turn }: Box, wide: number) => {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return [
    (w * cos) / wide, w * sin, 0,
    (-h * sin) / wide, h * cos, 0,
    (x - (w * cos - h * sin) / 2) / wide, y - (w * sin + h * cos) / 2, 1,
  ];
};

export class Stage {
  words: Words = { title: '', artist: '' };
  mirror = true;
  private gl: WebGLRenderingContext;
  private places: Record<string, WebGLUniformLocation | null> = {};
  private video: WebGLTexture;
  private empty: WebGLTexture;
  private kept = new Map<number, Kept>();
  private started = performance.now();
  private frame = 0;
  private small = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: true, alpha: false });
    if (!gl) throw new Error('no-webgl');
    this.gl = gl;
    gl.getExtension('OES_standard_derivatives');
    const program = gl.createProgram()!;
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, code.trim());
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    for (const name of UNIFORMS) this.places[name] = gl.getUniformLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'aCorner'), 2, gl.FLOAT, false, 0, 0);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.video = this.texture();
    this.empty = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.uniform1i(this.places.uVideo!, 0);
    gl.uniform1i(this.places.uDrawing!, 1);
  }

  private texture(): WebGLTexture {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [key, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]] as const) {
      gl.texParameteri(gl.TEXTURE_2D, key, value);
    }
    return texture;
  }

  /** Draws everything once. "wide" is the picture's width over its height. */
  draw(source: Source, panes: Shown[], seen: Seen): void {
    const { gl, places, canvas } = this;
    const wide = canvas.width / canvas.height;
    this.frame += 1;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.video);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.uniform1f(places.uTime!, (performance.now() - this.started) / 1000);
    gl.uniform1f(places.uMirror!, this.mirror ? 1 : 0);
    gl.uniformMatrix3fv(places.uPlace!, false, WHOLE);
    gl.uniform1i(places.uLook!, -1);
    gl.uniform1f(places.uShown!, 1);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND);
    for (const pane of panes) this.pane(source, pane, seen, wide);
    for (const [id, { texture, used }] of this.kept) {
      if (this.frame - used < 30) continue;
      gl.deleteTexture(texture);
      this.kept.delete(id);
    }
  }

  private pane(source: Source, pane: Shown, seen: Seen, wide: number): void {
    const { gl, places } = this;
    const { look, from, at } = pane;
    gl.activeTexture(gl.TEXTURE1); // making a texture also selects it, so leave the video's slot alone
    const kept = this.kept.get(pane.id) ?? { canvas: document.createElement('canvas'), texture: this.texture(), made: '', dark: 0, bright: 1, checked: -1, used: 0 };
    this.kept.set(pane.id, kept);
    kept.used = this.frame;
    this.measure(source, from, wide, kept);

    const shape = Math.sqrt(at.w / at.h);
    if (hasDrawing(look, this.words)) {
      const [W, H] = [Math.round((DRAWING_SIZE * shape) / 16) * 16, Math.round(DRAWING_SIZE / shape / 16) * 16];
      const made = isAlive(look) ? '' : [look, W, H, this.words.title, this.words.artist].join('|');
      gl.bindTexture(gl.TEXTURE_2D, kept.texture);
      if (!made || made !== kept.made) {
        if (kept.canvas.width !== W || kept.canvas.height !== H) [kept.canvas.width, kept.canvas.height] = [W, H];
        const g = kept.canvas.getContext('2d')!;
        g.clearRect(0, 0, W, H);
        g.save();
        sketch(g, look, from, seen, Math.abs(pane.id) || 1, this.words);
        g.restore();
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, kept.canvas);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        kept.made = made;
      }
    } else gl.bindTexture(gl.TEXTURE_2D, this.empty);

    gl.uniformMatrix3fv(places.uPlace!, false, matrix(at, wide));
    gl.uniformMatrix3fv(places.uFrom!, false, matrix(from, wide));
    gl.uniform2f(places.uShape!, shape, 1 / shape);
    gl.uniform2f(places.uLevels!, kept.dark, kept.bright);
    gl.uniform1f(places.uShown!, pane.shown ?? 1);
    gl.uniform1i(places.uLook!, look);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Finds the darkest and brightest parts of what a window shows, a few times a
   *  second, and eases toward them so the picture doesn't flicker. */
  private measure(source: Source, from: Box, wide: number, kept: Kept): void {
    const first = kept.checked < 0;
    if (!first && this.frame - kept.checked < 6) return;
    kept.checked = this.frame;
    const S = 32;
    const [width, height] = sizeOf(source);
    const inside = (v: number) => Math.max(0, Math.min(1, v));
    const points = corners(from);
    const xs = points.map((p) => inside(this.mirror ? 1 - p.x / wide : p.x / wide));
    const ys = points.map((p) => inside(p.y));
    const [left, top] = [Math.min(...xs), Math.min(...ys)];
    [this.small.canvas.width, this.small.canvas.height] = [S, S];
    this.small.drawImage(source, left * width, top * height, Math.max(1, (Math.max(...xs) - left) * width), Math.max(1, (Math.max(...ys) - top) * height), 0, 0, S, S);
    const { data } = this.small.getImageData(0, 0, S, S);
    const light = Array.from({ length: S * S }, (_, i) => (data[i * 4]! * 0.299 + data[i * 4 + 1]! * 0.587 + data[i * 4 + 2]! * 0.114) / 255).sort((a, b) => a - b);
    const dark = Math.min(light[Math.floor(light.length * 0.03)]!, 0.3);
    const bright = Math.max(light[Math.floor(light.length * 0.97)]!, dark + 0.35); // don't blow up a nearly black shot
    kept.dark += (dark - kept.dark) * (first ? 1 : 0.25);
    kept.bright += (bright - kept.bright) * (first ? 1 : 0.25);
  }

  /** Draws once at another size and hands back a copy. */
  picture(source: Source, panes: Shown[], seen: Seen, width: number, height: number): HTMLCanvasElement {
    const { canvas } = this;
    const before = [canvas.width, canvas.height] as const;
    [canvas.width, canvas.height] = [width, height];
    this.draw(source, panes, seen);
    const copy = document.createElement('canvas');
    [copy.width, copy.height] = [width, height];
    copy.getContext('2d')!.drawImage(canvas, 0, 0);
    [canvas.width, canvas.height] = before;
    return copy;
  }
}
