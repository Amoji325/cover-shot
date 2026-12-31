// Draws the camera with the cover inside the frame, and saves finished covers.
import { invert, squareCrop, squareToQuad, type Quad } from './frame';
import { drawWords, SHADER, VERTEX } from './looks';

export type Source = HTMLVideoElement | HTMLCanvasElement;
export interface View { quad: Quad | null; shown: number; held: number; look: number; mirror: boolean }

const UNIT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** WebGL wants matrices column by column. */
const columns = (m: number[]) => [m[0]!, m[3]!, m[6]!, m[1]!, m[4]!, m[7]!, m[2]!, m[5]!, m[8]!];

const sizeOf = (source: Source): [number, number] =>
  source instanceof HTMLVideoElement ? [source.videoWidth, source.videoHeight] : [source.width, source.height];

export class Stage {
  private gl: WebGLRenderingContext;
  private places: Record<string, WebGLUniformLocation | null> = {};
  private video: WebGLTexture;
  private wordTextures = new Map<number, WebGLTexture>();
  private title = '';
  private artist = '';
  private started = performance.now();
  private small = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  private levels = { dark: 0, bright: 1 };
  private frames = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw new Error('no-webgl');
    this.gl = gl;
    const program = gl.createProgram()!;
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, SHADER]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    for (const name of ['uVideo', 'uWords', 'uToCover', 'uToScreen', 'uSize', 'uTime', 'uMirror', 'uSaving', 'uShown', 'uHeld', 'uLevels', 'uCrop', 'uLook']) {
      this.places[name] = gl.getUniformLocation(program, name);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // one triangle covers everything
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'at'), 2, gl.FLOAT, false, 0, 0);
    this.video = this.texture();
    gl.uniform1i(this.places.uVideo!, 0);
    gl.uniform1i(this.places.uWords!, 1);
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

  setWords(title: string, artist: string): void {
    if (title === this.title && artist === this.artist && this.wordTextures.size) return;
    this.title = title;
    this.artist = artist;
    this.wordTextures.forEach((texture) => this.gl.deleteTexture(texture));
    this.wordTextures.clear();
  }

  private useWords(look: number): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE1);
    const ready = this.wordTextures.get(look);
    if (ready) { gl.bindTexture(gl.TEXTURE_2D, ready); return; }
    const square = document.createElement('canvas');
    drawWords(square, look, this.title, this.artist);
    const texture = this.texture();
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); // keeps the edges of letters clean
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, square);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.wordTextures.set(look, texture);
  }

  private prepare(source: Source, view: View, width: number, height: number, saving: boolean): void {
    const { gl, places } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.video);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    this.useWords(view.look);
    const toScreen = view.quad ? squareToQuad(view.quad) : UNIT;
    gl.uniformMatrix3fv(places.uToScreen!, false, columns(toScreen));
    gl.uniformMatrix3fv(places.uToCover!, false, columns(view.quad ? invert(toScreen) : UNIT));
    gl.uniform2f(places.uSize!, width, height);
    gl.uniform1f(places.uTime!, (performance.now() - this.started) / 1000);
    gl.uniform1f(places.uMirror!, view.mirror ? 1 : 0);
    gl.uniform1f(places.uSaving!, saving ? 1 : 0);
    gl.uniform1f(places.uShown!, view.quad ? view.shown : 0);
    gl.uniform1f(places.uHeld!, view.held);
    gl.uniform2f(places.uLevels!, this.levels.dark, this.levels.bright);
    const [across, down] = saving && view.quad ? squareCrop(view.quad, sizeOf(source)[0] / sizeOf(source)[1]) : [1, 1];
    gl.uniform2f(places.uCrop!, across, down);
    gl.uniform1i(places.uLook!, view.look);
    gl.viewport(0, 0, width, height);
  }

  /** Finds the darkest and brightest parts of what's inside the frame. Eases toward
   *  them, so the picture doesn't flicker. */
  measure(source: Source, view: View, ease = 1): void {
    if (!view.quad) return;
    const W = 32;
    const H = 32;
    const [width, height] = sizeOf(source);
    const inside = (v: number) => Math.max(0, Math.min(1, v));
    const xs = view.quad.map((p) => inside(view.mirror ? 1 - p.x : p.x));
    const ys = view.quad.map((p) => inside(p.y));
    const [left, top] = [Math.min(...xs), Math.min(...ys)];
    this.small.canvas.width = W;
    this.small.canvas.height = H;
    this.small.drawImage(source, left * width, top * height, Math.max(1, (Math.max(...xs) - left) * width), Math.max(1, (Math.max(...ys) - top) * height), 0, 0, W, H);
    const { data } = this.small.getImageData(0, 0, W, H);
    const light = Array.from({ length: W * H }, (_, i) => (data[i * 4]! * 0.299 + data[i * 4 + 1]! * 0.587 + data[i * 4 + 2]! * 0.114) / 255).sort((a, b) => a - b);
    const dark = Math.min(light[Math.floor(light.length * 0.03)]!, 0.3);
    const bright = Math.max(light[Math.floor(light.length * 0.97)]!, dark + 0.35); // don't blow up a nearly black shot
    this.levels.dark += (dark - this.levels.dark) * ease;
    this.levels.bright += (bright - this.levels.bright) * ease;
  }

  draw(source: Source, view: View): void {
    if (this.frames++ % 4 === 0) this.measure(source, view, view.shown < 0.3 ? 1 : 0.2);
    this.prepare(source, view, this.canvas.width, this.canvas.height, false);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  /** Lays the framed part of the picture flat as a square image. */
  save(source: Source, view: View, size: number): HTMLCanvasElement {
    const { gl } = this;
    const target = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    this.prepare(source, view, size, size, true);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const image = new ImageData(size, size);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(image.data.buffer));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(buffer);
    gl.deleteTexture(target);
    const out = document.createElement('canvas');
    out.width = out.height = size;
    out.getContext('2d')!.putImageData(image, 0, 0);
    return out;
  }
}
