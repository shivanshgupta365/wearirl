import {
  ACCESSORY_FRAG,
  ACCESSORY_VERT,
  MASKED_VIDEO_FRAG,
  PASSTHROUGH_FRAG,
  PASSTHROUGH_VERT,
  linkProgram,
} from './shaders';
import type { FaceTransform, OverlayTransform } from '@/lib/vision/derive';

export class WebGLUnavailableError extends Error {
  constructor() {
    super('WebGL2 is not available in this browser');
    this.name = 'WebGLUnavailableError';
  }
}

let webgl2Support: boolean | null = null;

/**
 * Capability probe, memoised. Call it from an event handler (not render or
 * an effect) so the unsupported branch never causes an SSR/hydration
 * mismatch or a cascading re-render.
 */
export function isWebGL2Supported(): boolean {
  if (webgl2Support !== null) return webgl2Support;
  if (typeof document === 'undefined') return true;
  try {
    webgl2Support = !!document.createElement('canvas').getContext('webgl2');
  } catch {
    webgl2Support = false;
  }
  return webgl2Support;
}

export interface CompositorOptions {
  /** Show the user their reflection rather than a video of themselves. */
  mirror?: boolean;
  /** Cap devicePixelRatio. 2 is plenty; 3 burns fill rate for nothing. */
  maxDpr?: number;
}

export interface AccessoryAsset {
  source: TexImageSource;
  width: number;
  height: number;
}

interface LayerTexture extends AccessoryAsset {
  texture: WebGLTexture;
}

/**
 * Single WebGL2 canvas that owns every draw pass (TECH-PLAN §4.4).
 *
 * Deliberately not Three.js: every pass here is a full-screen quad except
 * one deformable mesh in Phase 4. A scene graph earns nothing at five draw
 * calls and costs ~600KB.
 *
 * Phase 1 implements pass 0 only.
 */
export class Compositor {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private quadBuffer: WebGLBuffer;
  private videoTex: WebGLTexture;
  private accessoryProgram: WebGLProgram;
  private accessoryVao: WebGLVertexArrayObject;
  private accessoryBuffer: WebGLBuffer;
  private accessoryTex: WebGLTexture;
  private accessoryAsset: AccessoryAsset | null = null;
  private layerTextures = new Map<string, LayerTexture>();
  private maskProgram: WebGLProgram;
  private maskVao: WebGLVertexArrayObject;
  private maskTexture: WebGLTexture;
  private maskWidth = 0;
  private maskHeight = 0;
  private maskPrevious: Uint8Array | null = null;
  private maskPrior: Uint8Array | null = null;
  private maskVideoUniform: WebGLUniformLocation | null;
  private maskTextureUniform: WebGLUniformLocation | null;
  private maskUvScaleUniform: WebGLUniformLocation | null;
  private maskMirrorUniform: WebGLUniformLocation | null;
  private maskTexelUniform: WebGLUniformLocation | null;
  private maskModeUniform: WebGLUniformLocation | null;

  private uUvScale: WebGLUniformLocation | null;
  private uMirror: WebGLUniformLocation | null;
  private uTex: WebGLUniformLocation | null;
  private accessoryTexUniform: WebGLUniformLocation | null;
  private accessoryOpacityUniform: WebGLUniformLocation | null;

  private mirror: boolean;
  private maxDpr: number;
  private disposed = false;

  /** Last uploaded video dimensions — re-allocates the texture on change. */
  private texWidth = 0;
  private texHeight = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    opts: CompositorOptions = {},
  ) {
    this.mirror = opts.mirror ?? true;
    this.maxDpr = opts.maxDpr ?? 2;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      desynchronized: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new WebGLUnavailableError();
    this.gl = gl;

    this.program = linkProgram(gl, PASSTHROUGH_VERT, PASSTHROUGH_FRAG);
    this.uUvScale = gl.getUniformLocation(this.program, 'uUvScale');
    this.uMirror = gl.getUniformLocation(this.program, 'uMirror');
    this.uTex = gl.getUniformLocation(this.program, 'uTex');

    this.accessoryProgram = linkProgram(gl, ACCESSORY_VERT, ACCESSORY_FRAG);
    this.accessoryTexUniform = gl.getUniformLocation(this.accessoryProgram, 'uTex');
    this.accessoryOpacityUniform = gl.getUniformLocation(this.accessoryProgram, 'uOpacity');
    this.maskProgram = linkProgram(gl, PASSTHROUGH_VERT, MASKED_VIDEO_FRAG);
    this.maskVideoUniform = gl.getUniformLocation(this.maskProgram, 'uTex');
    this.maskTextureUniform = gl.getUniformLocation(this.maskProgram, 'uMask');
    this.maskUvScaleUniform = gl.getUniformLocation(this.maskProgram, 'uUvScale');
    this.maskMirrorUniform = gl.getUniformLocation(this.maskProgram, 'uMirror');
    this.maskTexelUniform = gl.getUniformLocation(this.maskProgram, 'uMaskTexel');
    this.maskModeUniform = gl.getUniformLocation(this.maskProgram, 'uMaskMode');

    // Full-screen triangle pair in clip space.
    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
    const buffer = gl.createBuffer();
    const vao = gl.createVertexArray();
    if (!buffer || !vao) throw new Error('Failed to allocate GL buffers');
    this.quadBuffer = buffer;
    this.vao = vao;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(this.program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    const maskVao = gl.createVertexArray();
    const maskTexture = gl.createTexture();
    if (!maskVao || !maskTexture) throw new Error('Failed to allocate mask resources');
    this.maskVao = maskVao;
    this.maskTexture = maskTexture;
    gl.bindVertexArray(maskVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const maskPos = gl.getAttribLocation(this.maskProgram, 'aPos');
    gl.enableVertexAttribArray(maskPos);
    gl.vertexAttribPointer(maskPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, maskTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);

    const tex = gl.createTexture();
    if (!tex) throw new Error('Failed to allocate video texture');
    this.videoTex = tex;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    // Video is non-power-of-two: CLAMP + LINEAR, never mipmaps.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);

    const accessoryBuffer = gl.createBuffer();
    const accessoryVao = gl.createVertexArray();
    const accessoryTex = gl.createTexture();
    if (!accessoryBuffer || !accessoryVao || !accessoryTex) throw new Error('Failed to allocate accessory buffers');
    this.accessoryBuffer = accessoryBuffer;
    this.accessoryVao = accessoryVao;
    this.accessoryTex = accessoryTex;
    this.layerTextures.set('accessory', { texture: accessoryTex, source: canvas, width: 1, height: 1 });
    gl.bindVertexArray(accessoryVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, accessoryBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, 24 * Float32Array.BYTES_PER_ELEMENT, gl.DYNAMIC_DRAW);
    const accessoryPos = gl.getAttribLocation(this.accessoryProgram, 'aPos');
    const accessoryUv = gl.getAttribLocation(this.accessoryProgram, 'aUv');
    gl.enableVertexAttribArray(accessoryPos);
    gl.vertexAttribPointer(accessoryPos, 2, gl.FLOAT, false, 4 * Float32Array.BYTES_PER_ELEMENT, 0);
    gl.enableVertexAttribArray(accessoryUv);
    gl.vertexAttribPointer(accessoryUv, 2, gl.FLOAT, false, 4 * Float32Array.BYTES_PER_ELEMENT, 2 * Float32Array.BYTES_PER_ELEMENT);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, accessoryTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);

    gl.clearColor(0.043, 0.043, 0.047, 1);
  }

  get context(): WebGL2RenderingContext {
    return this.gl;
  }

  /** Renderer string, for the debug overlay. */
  rendererInfo(): string {
    const dbg = this.gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return this.gl.getParameter(this.gl.VERSION) as string;
    return this.gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) as string;
  }

  /**
   * Match the drawing buffer to the CSS box × dpr. Returns true if the
   * backing store actually changed size.
   */
  resize(): boolean {
    if (this.disposed || this.gl.isContextLost()) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    const width = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width === width && this.canvas.height === height) {
      return false;
    }
    this.canvas.width = width;
    this.canvas.height = height;
    this.gl.viewport(0, 0, width, height);
    return true;
  }

  clear(): void {
    if (this.disposed || this.gl.isContextLost()) return;
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }

  /**
   * Pass 0. Uploads the current video frame and draws it "cover" style —
   * fill the canvas, crop the overflow, never letterbox or stretch.
   */
  drawVideo(video: HTMLVideoElement): void {
    if (this.disposed || this.gl.isContextLost()) return;
    const { gl } = this;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (vw === 0 || vh === 0) return; // metadata not in yet

    // Layer uploads flip image rows. Video already has an explicit shader
    // transform, so always restore deterministic unpack state before upload.
    gl.activeTexture(gl.TEXTURE0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTex);
    if (vw !== this.texWidth || vh !== this.texHeight) {
      // Define storage independently from the first decoded frame. Some
      // browsers expose video dimensions just before the frame is uploadable;
      // treating that failed upload as allocation makes every later
      // texSubImage2D hit an undefined level.
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, vw, vh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.texWidth = vw;
      this.texHeight = vh;
    }
    // Steady state: upload into defined storage, no reallocation per frame.
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);

    const canvasAspect = this.canvas.width / this.canvas.height;
    const videoAspect = vw / vh;
    // Sampling a sub-range of UV (<1) zooms in, i.e. crops that axis.
    const uvScale: [number, number] =
      canvasAspect > videoAspect
        ? [1, videoAspect / canvasAspect] // canvas wider  -> crop height
        : [canvasAspect / videoAspect, 1]; // canvas taller -> crop width

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTex);
    gl.uniform1i(this.uTex, 0);
    gl.uniform2f(this.uUvScale, uvScale[0], uvScale[1]);
    gl.uniform1f(this.uMirror, this.mirror ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
  }

  setAccessoryAsset(asset: AccessoryAsset | null): void {
    this.accessoryAsset = asset;
    if (!asset || this.disposed) return;
    this.setLayerAsset('accessory', asset);
  }

  setLayerAsset(id: string, asset: AccessoryAsset): void {
    if (this.disposed || this.gl.isContextLost()) return;
    const { gl } = this;
    const existing = this.layerTextures.get(id);
    const texture = existing?.texture ?? gl.createTexture();
    const created = !existing;
    if (!texture) throw new Error('Failed to allocate layer texture');
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    try {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, asset.source);
    } catch (error) {
      if (created) gl.deleteTexture(texture);
      throw error;
    } finally {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    this.layerTextures.set(id, { ...asset, texture });
  }

  drawAccessory(video: HTMLVideoElement, transform: FaceTransform, widthRatio = 1): void {
    if (this.disposed || !this.accessoryAsset || video.videoWidth === 0 || video.videoHeight === 0) return;
    const width = Math.min(0.9, transform.scale * widthRatio * (1 - Math.abs(transform.yaw) * 0.08));
    const imageAspect = this.accessoryAsset.width / Math.max(1, this.accessoryAsset.height);
    const height = width * (video.videoWidth / video.videoHeight) / imageAspect;
    this.drawOverlay(video, 'accessory', { x: transform.x, y: transform.y, width, height, rotation: transform.roll });
  }

  drawOverlay(video: HTMLVideoElement, assetId: string, transform: OverlayTransform): void {
    const asset = this.layerTextures.get(assetId);
    if (this.disposed || this.gl.isContextLost() || !asset || video.videoWidth === 0 || video.videoHeight === 0) return;
    const cos = Math.cos(transform.rotation);
    const sin = Math.sin(transform.rotation);
    const corners = [[-1, -1, 0, 0], [1, -1, 1, 0], [-1, 1, 0, 1], [-1, 1, 0, 1], [1, -1, 1, 0], [1, 1, 1, 1]];
    const sourceVertices = corners.flatMap(([x, y, u, v]) => {
      const rx = x * transform.width / 2;
      const ry = y * transform.height / 2;
      return [transform.x + rx * cos - ry * sin, transform.y + rx * sin + ry * cos, u, v];
    });
    this.drawLayerVertices(video, asset, new Float32Array(sourceVertices), transform.opacity ?? 1);
  }

  setSegmentationMask(mask: { width: number; height: number; data: Uint8Array } | undefined): void {
    if (!mask) {
      this.maskWidth = 0;
      this.maskHeight = 0;
      this.maskPrevious = null;
      this.maskPrior = null;
      return;
    }
    if (this.disposed || this.gl.isContextLost()) return;
    let data = mask.data;
    if (this.maskPrevious?.length === data.length && this.maskPrior?.length === data.length) {
      const smoothed = new Uint8Array(data.length);
      for (let index = 0; index < data.length; index += 1) {
        smoothed[index] = data[index] === this.maskPrevious[index]
          ? data[index]
          : this.maskPrevious[index] === this.maskPrior[index]
            ? this.maskPrevious[index]
            : data[index];
      }
      data = smoothed;
    }
    this.maskPrior = this.maskPrevious;
    this.maskPrevious = new Uint8Array(data);
    this.maskWidth = mask.width;
    this.maskHeight = mask.height;
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, mask.width, mask.height, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    } finally {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }

  drawMaskedVideo(video: HTMLVideoElement, mode: 'skin' | 'hair'): void {
    if (this.disposed || this.gl.isContextLost() || !this.maskWidth || !this.maskHeight || video.videoWidth === 0) return;
    const { gl } = this;
    const uvScale = this.videoUvScale(video);
    gl.useProgram(this.maskProgram);
    gl.bindVertexArray(this.maskVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTex);
    gl.uniform1i(this.maskVideoUniform, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTexture);
    gl.uniform1i(this.maskTextureUniform, 1);
    gl.uniform2f(this.maskUvScaleUniform, uvScale[0], uvScale[1]);
    gl.uniform1f(this.maskMirrorUniform, this.mirror ? 1 : 0);
    gl.uniform2f(this.maskTexelUniform, 1 / this.maskWidth, 1 / this.maskHeight);
    gl.uniform1i(this.maskModeUniform, mode === 'skin' ? 1 : 2);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  /** Draw a garment grid already deformed in normalized camera coordinates. */
  drawMeshOverlay(video: HTMLVideoElement, assetId: string, sourceVertices: Float32Array, opacity = 1): void {
    const asset = this.layerTextures.get(assetId);
    if (!asset || this.disposed || this.gl.isContextLost()) return;
    this.drawLayerVertices(video, asset, sourceVertices, opacity);
  }

  private drawLayerVertices(video: HTMLVideoElement, asset: LayerTexture, sourceVertices: Float32Array, opacity: number): void {
    const { gl } = this;
    const uvScale = this.videoUvScale(video);
    const vertices = new Float32Array(sourceVertices.length);
    for (let index = 0; index < sourceVertices.length; index += 4) {
      const sourceX = this.mirror ? 1 - sourceVertices[index] : sourceVertices[index];
      const screenX = (sourceX - 0.5) / uvScale[0] + 0.5;
      const screenY = (sourceVertices[index + 1] - 0.5) / uvScale[1] + 0.5;
      vertices[index] = screenX * 2 - 1;
      vertices[index + 1] = 1 - screenY * 2;
      vertices[index + 2] = sourceVertices[index + 2];
      vertices[index + 3] = sourceVertices[index + 3];
    }
    gl.useProgram(this.accessoryProgram);
    gl.bindVertexArray(this.accessoryVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.accessoryBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, asset.texture);
    gl.uniform1i(this.accessoryTexUniform, 0);
    gl.uniform1f(this.accessoryOpacityUniform, opacity);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 4);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  private videoUvScale(video: HTMLVideoElement): [number, number] {
    const canvasAspect = this.canvas.width / Math.max(1, this.canvas.height);
    const videoAspect = video.videoWidth / Math.max(1, video.videoHeight);
    return canvasAspect > videoAspect
      ? [1, videoAspect / canvasAspect]
      : [canvasAspect / videoAspect, 1];
  }

  dispose(options: { skipResourceDeletion?: boolean } = {}): void {
    if (this.disposed) return;
    this.disposed = true;
    const { gl } = this;
    // After webglcontextrestored, handles from the lost generation no longer
    // belong to the restored context. Deleting them only creates GL errors;
    // the browser has already reclaimed those resources.
    if (!options.skipResourceDeletion && !gl.isContextLost()) {
      gl.deleteTexture(this.videoTex);
      gl.deleteTexture(this.accessoryTex);
      gl.deleteTexture(this.maskTexture);
      for (const [id, asset] of this.layerTextures) {
        if (id !== 'accessory') gl.deleteTexture(asset.texture);
      }
      gl.deleteBuffer(this.quadBuffer);
      gl.deleteBuffer(this.accessoryBuffer);
      gl.deleteVertexArray(this.vao);
      gl.deleteVertexArray(this.accessoryVao);
      gl.deleteVertexArray(this.maskVao);
      gl.deleteProgram(this.program);
      gl.deleteProgram(this.accessoryProgram);
      gl.deleteProgram(this.maskProgram);
    }
    this.layerTextures.clear();
    this.accessoryAsset = null;
    this.maskPrevious = null;
    this.maskPrior = null;
    this.maskWidth = 0;
    this.maskHeight = 0;
  }
}
