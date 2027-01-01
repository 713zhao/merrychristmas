// "Star in a 3D movie": a pre-made cinematic template clip (made once with AI)
// plus a face track recorded for every frame of it. On the phone, the user's
// face from one selfie is turned into a 3D face mesh (MediaPipe's 478 points),
// then drawn with WebGL onto the template actor's face in each frame: it
// follows the head turn and expression, is colour-matched to the scene's light
// and fades out at the edges. Nothing is uploaded and nothing costs per video.

import { ensureVision, detectFaces, warmUpFaces, type Landmarks } from './vision'
import { drawQrBadge, ensureQr } from './qrBadge'
import { createVideo } from './media'
import type { MusicId } from './music'

export interface MovieTemplate {
  id: string
  title: string
  blurb: string
  video: string
  poster: string
  track: string
  music: MusicId
  /** greeting shown over the final shot */
  title1: string
  title2: string
  /** where the greeting sits, so it stays off the face: centre x as a share of the width (default 0.5) and the share of the width it may use */
  greetX?: number
  greetW?: number
  /** 'left': the greeting starts at greetX (a share of the width) instead of being centred on it */
  greetAlign?: 'center' | 'left'
  /** seconds into the clip when the greeting appears (default: near the end) */
  greetAt?: number
  /** an extra line along the bottom of the picture */
  title3?: string
}

const BASE = import.meta.env.BASE_URL
export const MOVIES: MovieTemplate[] = [
  {
    id: 'newyear-2027',
    title: 'Walk into 2027',
    blurb: 'Cross the bridge from 2026 to a golden 2027, high above the clouds.',
    video: `${BASE}movies/newyear-2027.mp4`,
    poster: `${BASE}movies/newyear-2027.jpg`,
    track: `${BASE}movies/newyear-2027.json`,
    music: 'celebration',
    title1: 'Happy New Year!',
    title2: 'Hello 2027 ✨',
  },
  {
    id: 'gear-2027',
    title: 'Forge 2027',
    blurb: 'Heave the giant iron 6 off the factory gears and lock in 2027.',
    video: `${BASE}movies/gear-2027.mp4`,
    poster: `${BASE}movies/gear-2027.jpg`,
    track: `${BASE}movies/gear-2027.json`,
    music: 'celebration',
    title1: 'Happy New Year!',
    title2: '2027, built to last 💪',
    greetX: 0.3,
    greetW: 0.52,
  },
  {
    id: 'crystal-2027',
    title: 'Crystal 2027 on Mars',
    blurb: 'Guide glowing ribbons to turn the crystal 6 into a radiant 7, with helper robots on Mars.',
    video: `${BASE}movies/crystal-2027.mp4`,
    poster: `${BASE}movies/crystal-2027.jpg`,
    track: `${BASE}movies/crystal-2027.json`,
    music: 'celebration',
    title1: 'HAPPY NEW YEAR 2027',
    title2: 'Wishing You Joy, Wonder & New Horizons!',
    title3: 'May the future shine bright',
    greetX: 0.04,
    greetW: 0.5,
    greetAlign: 'left',
    greetAt: 1.2,
  },
  {
    id: 'mars-2027',
    title: 'Mission 2027 on Mars',
    blurb: 'Command the robots to swap the crystal 6 for a 7 on Mars, then lift your visor to reveal it is you.',
    video: `${BASE}movies/mars-2027.mp4`,
    poster: `${BASE}movies/mars-2027.jpg`,
    track: `${BASE}movies/mars-2027.json`,
    music: 'celebration',
    title1: 'HAPPY NEW YEAR 2027',
    title2: 'Wishing You Joy, Wonder & New Horizons!',
    title3: 'May the future shine bright',
    greetX: 0.04,
    greetW: 0.5,
    greetAlign: 'left',
    greetAt: 0.8,
  },
]

interface TrackFrame {
  rgb: [number, number, number]
  /** spread (standard deviation) of the skin colour per channel */
  sd: [number, number, number]
  /** x*10, y*10 (template pixels), z*1000 for each landmark */
  p: number[]
}
interface Track {
  w: number
  h: number
  fps: number
  frames: number
  first: number
  track: (TrackFrame | null)[]
}

const trackCache = new Map<string, Promise<Track>>()
function loadTrack(url: string): Promise<Track> {
  let t = trackCache.get(url)
  if (!t) {
    t = fetch(url).then((r) => {
      if (!r.ok) throw new Error('Could not load the movie')
      return r.json() as Promise<Track>
    })
    t.catch(() => trackCache.delete(url))
    trackCache.set(url, t)
  }
  return t
}

// ------------------------------------------------------------------ the user's face

/** Outline of the face (MediaPipe face-oval indices): fully transparent, so the edge blends. */
const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
/**
 * Upper/lower inner-lip pairs. When the selfie's mouth is closed but the
 * actor's is open, each pair is pulled together so the actor's mouth closes
 * too and the selfie's own closed lips fit (instead of showing his teeth).
 */
const LIP_PAIRS: [number, number][] = [[191, 95], [80, 88], [81, 178], [82, 87], [13, 14], [312, 317], [311, 402], [310, 318], [415, 324]]
/** Skin sample points (cheeks, forehead): the same ones the template track was measured at. */
const SKIN = [50, 280, 151, 9, 205, 425, 117, 346, 101, 330, 108, 337, 199, 6]

export interface UserFace {
  /** the photo, at most 1024 px */
  tex: HTMLCanvasElement
  /** normalised texture coordinates per landmark */
  uv: Float32Array
  tris: Uint16Array
  rgb: [number, number, number]
  sd: [number, number, number]
  mouthOpen: boolean
}

function toCanvas(src: HTMLImageElement | HTMLCanvasElement, max: number): HTMLCanvasElement {
  const w0 = src instanceof HTMLImageElement ? src.naturalWidth : src.width
  const h0 = src instanceof HTMLImageElement ? src.naturalHeight : src.height
  const k = Math.min(1, max / Math.max(w0, h0))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w0 * k))
  c.height = Math.max(1, Math.round(h0 * k))
  c.getContext('2d', { willReadFrequently: true })!.drawImage(src, 0, 0, c.width, c.height)
  return c
}

/** Face landmarks anywhere in the picture: whole frame first, then zoomed crops (small faces). */
function findFace(c: HTMLCanvasElement): Landmarks | null {
  const whole = detectFaces(c, true)
  if (whole.length) return whole[0]
  const W = c.width, H = c.height
  const crop = document.createElement('canvas')
  crop.width = crop.height = 512
  const cctx = crop.getContext('2d')!
  for (const f of [0.6, 0.4]) {
    const side = Math.min(W, H) * f
    for (let cy = side / 2; cy <= H - side / 2 + 1; cy += side / 2) {
      for (let cx = side / 2; cx <= W - side / 2 + 1; cx += side / 2) {
        const x0 = cx - side / 2, y0 = cy - side / 2
        cctx.drawImage(c, x0, y0, side, side, 0, 0, 512, 512)
        const r = detectFaces(crop, true)
        if (r.length) return r[0].map((q) => ({ ...q, x: (x0 + q.x * side) / W, y: (y0 + q.y * side) / H }))
      }
    }
  }
  return null
}

/** Delaunay triangulation (Bowyer-Watson); fine for a few hundred points, done once per photo. */
export function delaunay(pts: Float32Array, n: number): number[] {
  const xs: number[] = [], ys: number[] = []
  for (let i = 0; i < n; i++) {
    xs.push(pts[i * 2])
    ys.push(pts[i * 2 + 1])
  }
  // super-triangle
  const big = 1e5
  xs.push(-big, 0, big)
  ys.push(-big, big, -big)
  type T = { a: number; b: number; c: number; x: number; y: number; r: number }
  const circ = (a: number, b: number, c: number): T => {
    const ax = xs[a], ay = ys[a], bx = xs[b], by = ys[b], cx = xs[c], cy = ys[c]
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)) || 1e-12
    const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d
    const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d
    return { a, b, c, x: ux, y: uy, r: (ax - ux) ** 2 + (ay - uy) ** 2 }
  }
  let tris: T[] = [circ(n, n + 1, n + 2)]
  for (let i = 0; i < n; i++) {
    const px = xs[i], py = ys[i]
    const bad: T[] = []
    const keep: T[] = []
    for (const t of tris) ((px - t.x) ** 2 + (py - t.y) ** 2 < t.r ? bad : keep).push(t)
    const edges = new Map<string, [number, number]>()
    for (const t of bad) {
      for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) {
        const k = u < v ? `${u},${v}` : `${v},${u}`
        if (edges.has(k)) edges.delete(k)
        else edges.set(k, [u, v])
      }
    }
    for (const [u, v] of edges.values()) keep.push(circ(u, v, i))
    tris = keep
  }
  const out: number[] = []
  for (const t of tris) if (t.a < n && t.b < n && t.c < n) out.push(t.a, t.b, t.c)
  return out
}

/** Finds the face in a photo and builds its textured mesh. Null if there is no clear face. */
export async function prepareFace(src: HTMLImageElement | HTMLCanvasElement): Promise<UserFace | null> {
  await warmUpFaces()
  if (!(await ensureVision())) throw new Error('Face tracking could not start on this device.')
  const tex = toCanvas(src, 1024)
  const lm = findFace(tex)
  if (!lm || lm.length < 468) return null
  const n = lm.length
  const uv = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    uv[i * 2] = lm[i].x
    uv[i * 2 + 1] = lm[i].y
  }
  const oval = new Set(FACE_OVAL)
  const px = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    px[i * 2] = uv[i * 2] * tex.width
    px[i * 2 + 1] = uv[i * 2 + 1] * tex.height
  }
  const all = delaunay(px, n)
  const tris: number[] = []
  for (let i = 0; i < all.length; i += 3) {
    const a = all[i], b = all[i + 1], c = all[i + 2]
    if (oval.has(a) && oval.has(b) && oval.has(c)) continue // outside the outline
    tris.push(a, b, c)
  }
  // skin colour statistics at the same points (and relative patch size) as the template
  const ctx = tex.getContext('2d', { willReadFrequently: true })!
  const fh = Math.hypot((lm[10].x - lm[152].x) * tex.width, (lm[10].y - lm[152].y) * tex.height)
  const rad = Math.max(2, Math.round(fh / 40))
  const sum = [0, 0, 0], sq = [0, 0, 0]
  let k = 0
  for (const i of SKIN) {
    const d = ctx.getImageData(Math.round(lm[i].x * tex.width) - rad, Math.round(lm[i].y * tex.height) - rad, rad * 2 + 1, rad * 2 + 1).data
    for (let j = 0; j < d.length; j += 4) {
      for (let c = 0; c < 3; c++) {
        sum[c] += d[j + c]
        sq[c] += d[j + c] * d[j + c]
      }
      k++
    }
  }
  const mean = sum.map((v) => v / k) as [number, number, number]
  const sd = sq.map((v, c) => Math.sqrt(Math.max(1, v / k - mean[c] * mean[c]))) as [number, number, number]
  // is the mouth open in the photo? (gap between the lips relative to the face height)
  const gap = Math.hypot((lm[13].x - lm[14].x) * tex.width, (lm[13].y - lm[14].y) * tex.height) / fh
  return { tex, uv, tris: new Uint16Array(tris), rgb: mean, sd, mouthOpen: gap > 0.035 }
}

// ------------------------------------------------------------------ WebGL face renderer

const VS = `
attribute vec3 aPos; attribute vec2 aUv; attribute float aA;
uniform vec2 uSize; varying vec2 vUv; varying float vA;
void main() {
  vUv = aUv; vA = aA;
  gl_Position = vec4(aPos.x / uSize.x * 2.0 - 1.0, 1.0 - aPos.y / uSize.y * 2.0, clamp(aPos.z, -1.0, 1.0), 1.0);
}`
const FS = `
precision mediump float;
uniform sampler2D uTex; uniform vec3 uMuU; uniform vec3 uMuT; uniform vec3 uScale; uniform float uFade;
varying vec2 vUv; varying float vA;
void main() {
  // colour transfer: the selfie's skin tone and contrast become the scene's
  vec3 c = clamp((texture2D(uTex, vUv).rgb - uMuU) * uScale + uMuT, 0.0, 1.0);
  float a = vA * uFade;
  gl_FragColor = vec4(c * a, a);
}`

class FaceRenderer {
  readonly canvas = document.createElement('canvas')
  private gl: WebGLRenderingContext
  private prog: WebGLProgram
  private pos: WebGLBuffer
  private posData: Float32Array
  private n = 0
  private count = 0
  private face: UserFace | null = null
  private u: { muU: WebGLUniformLocation | null; muT: WebGLUniformLocation | null; scale: WebGLUniformLocation | null; fade: WebGLUniformLocation | null; size: WebGLUniformLocation | null; pos: number }

  constructor(w: number, h: number) {
    this.canvas.width = w
    this.canvas.height = h
    const gl = this.canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, depth: true, antialias: true })
    if (!gl) throw new Error('This device cannot draw 3D (WebGL is off).')
    this.gl = gl
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      return s
    }
    const p = gl.createProgram()!
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS))
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS))
    gl.linkProgram(p)
    this.prog = p
    const U = (n: string) => gl.getUniformLocation(p, n)
    this.u = { muU: U('uMuU'), muT: U('uMuT'), scale: U('uScale'), fade: U('uFade'), size: U('uSize'), pos: gl.getAttribLocation(p, 'aPos') }
    this.pos = gl.createBuffer()!
    this.posData = new Float32Array(0)
  }

  setFace(face: UserFace) {
    const gl = this.gl
    this.face = face
    this.n = face.uv.length / 2
    this.posData = new Float32Array(this.n * 3)
    gl.useProgram(this.prog)
    const bind = (name: string, data: Float32Array, size: number) => {
      const b = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, b)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
      const loc = gl.getAttribLocation(this.prog, name)
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0)
    }
    bind('aUv', face.uv, 2)
    const alpha = new Float32Array(this.n).fill(1)
    for (const i of FACE_OVAL) alpha[i] = 0.3
    bind('aA', alpha, 1)
    const ib = gl.createBuffer()!
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, face.tris, gl.STATIC_DRAW)
    this.count = face.tris.length
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, face.tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }

  /** Draws the face for one template frame; `sx`/`sy` map template pixels to the canvas. */
  draw(f: TrackFrame, sx: number, sy: number, fade: number) {
    const gl = this.gl
    const face = this.face!
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clearDepth(1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const d = this.posData
    for (let i = 0; i < this.n; i++) {
      d[i * 3] = (f.p[i * 3] / 10) * sx
      d[i * 3 + 1] = (f.p[i * 3 + 1] / 10) * sy
      d[i * 3 + 2] = f.p[i * 3 + 2] / 1000 // MediaPipe depth: smaller = nearer
    }
    if (!face.mouthOpen) {
      // close the actor's mouth to fit a closed-mouth selfie
      for (const [a, b] of LIP_PAIRS) {
        for (const o of [0, 1]) {
          const m = (d[a * 3 + o] + d[b * 3 + o]) / 2
          d[a * 3 + o] = m
          d[b * 3 + o] = m
        }
      }
    }
    gl.useProgram(this.prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pos)
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW)
    gl.enableVertexAttribArray(this.u.pos)
    gl.vertexAttribPointer(this.u.pos, 3, gl.FLOAT, false, 0, 0)
    gl.uniform2f(this.u.size, this.canvas.width, this.canvas.height)
    // match the selfie's skin tone and contrast to the light on the actor's face
    const u = this.u
    gl.uniform3f(u.muU, face.rgb[0] / 255, face.rgb[1] / 255, face.rgb[2] / 255)
    gl.uniform3f(u.muT, f.rgb[0] / 255, f.rgb[1] / 255, f.rgb[2] / 255)
    const sc = [0, 1, 2].map((c) => Math.min(1.5, Math.max(0.6, (f.sd?.[c] ?? face.sd[c]) / face.sd[c])))
    gl.uniform3f(u.scale, sc[0], sc[1], sc[2])
    gl.uniform1f(u.fade, fade)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0)
  }
}

// ------------------------------------------------------------------ loading

const videos = new Map<string, HTMLVideoElement>()

/**
 * Starts loading a template's clip and its face track. Call it straight from a
 * tap: iPhones (above all in Low Power Mode) only load and play a video that a
 * tap asked for, and the clip then downloads while the user picks a photo.
 */
export function primeMovie(tpl: MovieTemplate): HTMLVideoElement {
  let v = videos.get(tpl.id)
  if (!v) {
    v = createVideo(tpl.video, { muted: true, loop: false })
    videos.set(tpl.id, v)
    v.load()
  }
  if (v.readyState < 2 && v.paused) {
    // play+pause inside the tap unlocks the element on iOS; load() keeps it downloading
    const pr = v.play()
    v.pause()
    pr?.catch(() => {})
  }
  void loadTrack(tpl.track).catch(() => {})
  warmUpFaces()
  return v
}


export class MovieLoadError extends Error {}

function videoReady(v: HTMLVideoElement, ms: number): Promise<void> {
  if (v.readyState >= 2) return Promise.resolve()
  return new Promise((res, rej) => {
    const done = () => {
      clearTimeout(timer)
      for (const e of ['loadeddata', 'canplay', 'canplaythrough'] as const) v.removeEventListener(e, ok)
      v.removeEventListener('error', bad)
    }
    const ok = () => {
      done()
      res()
    }
    const bad = () => {
      done()
      rej(new MovieLoadError('The movie could not be loaded. Check your connection and tap Try again.'))
    }
    const timer = setTimeout(() => {
      done()
      rej(new MovieLoadError('The movie is taking too long to load. Tap Try again.'))
    }, ms)
    for (const e of ['loadeddata', 'canplay', 'canplaythrough'] as const) v.addEventListener(e, ok)
    v.addEventListener('error', bad)
  })
}

// ------------------------------------------------------------------ the movie

/** Seconds the last shot is held with the greeting after the clip ends. */
const HOLD = 2.2

export class FaceMovie {
  readonly canvas = document.createElement('canvas')
  readonly duration: number
  readonly clipEnd: number
  private ctx: CanvasRenderingContext2D
  private renderer: FaceRenderer
  private frozen = document.createElement('canvas')
  private hasFrozen = false

  private constructor(
    readonly tpl: MovieTemplate,
    readonly video: HTMLVideoElement,
    private track: Track,
    face: UserFace,
    private font: string,
  ) {
    this.canvas.width = track.w
    this.canvas.height = track.h
    this.ctx = this.canvas.getContext('2d')!
    this.renderer = new FaceRenderer(track.w, track.h)
    this.renderer.setFace(face)
    this.frozen.width = track.w
    this.frozen.height = track.h
    this.clipEnd = track.frames / track.fps
    this.duration = this.clipEnd + HOLD
  }

  static async create(tpl: MovieTemplate, face: UserFace, opts: { qrUrl: string; font?: string }): Promise<FaceMovie> {
    const video = primeMovie(tpl)
    const [track] = await Promise.all([loadTrack(tpl.track), ensureQr(opts.qrUrl), videoReady(video, 20000)])
    return new FaceMovie(tpl, video, track, face, opts.font ?? 'Georgia, serif')
  }

  /** The clip element is shared and kept (see primeMovie); just stop it. */
  dispose() {
    this.video.pause()
  }

  /**
   * Draws the movie at time `t` (seconds); `mediaTime` is the clip's own time while it plays.
   * `frame` is an exact decoded clip frame (export); otherwise the playing <video> is drawn.
   */
  draw(t: number, mediaTime: number, frame?: CanvasImageSource) {
    const { ctx, track } = this
    const W = this.canvas.width, H = this.canvas.height
    const clipEnd = track.frames / track.fps
    if (t < clipEnd) {
      ctx.drawImage(frame ?? this.video, 0, 0, W, H)
      const fi = Math.min(track.frames - 1, Math.floor(mediaTime * track.fps + 1e-3))
      const k = fi - track.first
      const f = k >= 0 ? track.track[k] : null
      if (f) {
        // fade the face in over the first frames it appears in
        let run = 0
        while (run < 4 && k - run - 1 >= 0 && track.track[k - run - 1]) run++
        this.renderer.draw(f, W / track.w, H / track.h, (run + 1) / 5)
        ctx.drawImage(this.renderer.canvas, 0, 0)
      }
      if (t > clipEnd - 0.25) {
        this.frozen.getContext('2d')!.drawImage(this.canvas, 0, 0)
        this.hasFrozen = true
      }
    } else if (this.hasFrozen) {
      // hold the last shot with a slow push-in
      const z = 1 + Math.min(1, (t - clipEnd) / HOLD) * 0.04
      ctx.save()
      ctx.translate(W / 2, H * 0.4)
      ctx.scale(z, z)
      ctx.drawImage(this.frozen, -W / 2, -H * 0.4)
      ctx.restore()
    }
    this.drawGreeting(t, clipEnd)
    drawQrBadge(ctx, W, H, { textAtTop: true, framed: false, lights: false })
  }

  private greeting: HTMLCanvasElement | null = null
  private footer: HTMLCanvasElement | null = null

  private textStyle(ctx: CanvasRenderingContext2D, u: number) {
    ctx.shadowColor = 'rgba(30,10,0,0.6)'
    ctx.shadowBlur = 18 * u
    ctx.shadowOffsetY = 4 * u
  }

  private gold(ctx: CanvasRenderingContext2D, y: number, u: number) {
    const g = ctx.createLinearGradient(0, y - 40 * u, 0, y + 40 * u)
    g.addColorStop(0, '#fff6c8')
    g.addColorStop(0.5, '#f5c542')
    g.addColorStop(1, '#b8860b')
    return g
  }

  /** The greeting is drawn once (its glow is costly) and then faded in as an image. */
  private greetingImage(): HTMLCanvasElement {
    if (this.greeting) return this.greeting
    const W = this.canvas.width
    const u = Math.min(W, this.canvas.height) / 720
    const left = this.tpl.greetAlign === 'left'
    const c = document.createElement('canvas')
    c.width = W
    c.height = Math.round(300 * u)
    const ctx = c.getContext('2d')!
    ctx.textAlign = left ? 'left' : 'center'
    ctx.textBaseline = 'middle'
    const gx = W * (this.tpl.greetX ?? 0.5), gw = W * (this.tpl.greetW ?? 0.92)
    // a long title gets a smaller size rather than squashed letters
    let size = 78 * u
    ctx.font = `bold ${size}px ${this.font}`
    while (ctx.measureText(this.tpl.title1).width > gw && size > 30 * u) {
      size -= 2 * u
      ctx.font = `bold ${size}px ${this.font}`
    }
    const y = (left ? 90 : 150) * u
    this.textStyle(ctx, u)
    ctx.fillStyle = this.gold(ctx, y, u)
    ctx.fillText(this.tpl.title1, gx, y, gw)
    let s2 = 40 * u
    ctx.font = `italic ${s2}px ${this.font}`
    while (ctx.measureText(this.tpl.title2).width > gw && s2 > 20 * u) {
      s2 -= 1 * u
      ctx.font = `italic ${s2}px ${this.font}`
    }
    ctx.fillStyle = '#fffaf0'
    ctx.fillText(this.tpl.title2, gx, y + size * 0.55 + s2 * 0.9, gw)
    this.greeting = c
    return c
  }

  private footerImage(text: string): HTMLCanvasElement {
    if (this.footer) return this.footer
    const W = this.canvas.width
    const u = Math.min(W, this.canvas.height) / 720
    const c = document.createElement('canvas')
    c.width = W
    c.height = Math.round(110 * u)
    const ctx = c.getContext('2d')!
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `italic bold ${44 * u}px ${this.font}`
    this.textStyle(ctx, u)
    ctx.fillStyle = this.gold(ctx, 55 * u, u)
    // centred in the space left of the QR badge
    ctx.fillText(text, W * 0.43, 55 * u, W * 0.7)
    this.footer = c
    return c
  }

  private drawGreeting(t: number, clipEnd: number) {
    const at = this.tpl.greetAt ?? clipEnd - 2.4
    const { ctx } = this
    const H = this.canvas.height
    const u = Math.min(this.canvas.width, H) / 720
    const ease = (x: number) => {
      const k = Math.max(0, Math.min(1, x))
      return k * k * (3 - 2 * k)
    }
    const a = ease((t - at) / 0.9)
    if (a > 0) {
      ctx.save()
      ctx.globalAlpha = a
      // left-aligned text slides in from the side, centred text rises
      if (this.tpl.greetAlign === 'left') ctx.drawImage(this.greetingImage(), -(1 - a) * 40 * u, 0)
      else ctx.drawImage(this.greetingImage(), 0, -(1 - a) * 20 * u)
      ctx.restore()
    }
    if (this.tpl.title3) {
      const b = ease((t - at - 1.4) / 1.0)
      if (b > 0) {
        const img = this.footerImage(this.tpl.title3)
        ctx.save()
        ctx.globalAlpha = b
        ctx.drawImage(img, 0, H - img.height - 14 * u + (1 - b) * 16 * u)
        ctx.restore()
      }
    }
  }
}

/** Frame number to draw at: the clip's 24 fps while it plays, ~25 fps while the last shot is held. */
export function drawKey(movie: FaceMovie, t: number): number {
  return t < movie.clipEnd ? Math.floor(movie.video.currentTime * 24) : 100000 + Math.floor((t - movie.clipEnd) * 25)
}

// ------------------------------------------------------------------ export

/** Movie time: the clip's own clock while it plays, then a held last shot. */
export function movieTime(movie: FaceMovie, getEnded: () => number, setEnded: (v: number) => void): number {
  const v = movie.video
  if (!v.ended) return Math.min(v.currentTime, movie.clipEnd - 0.001)
  if (!getEnded()) setEnded(performance.now())
  return movie.clipEnd + (performance.now() - getEnded()) / 1000
}
