// "Firework Portrait": the user's selfie becomes a 3D portrait made of glowing
// firework sparks. A rocket rises and bursts, the sparks fly together into your
// face (with real depth from the face mesh), the camera orbits around it, then
// it explodes again and the sparks re-form into the festival's word (2027, 福…).
//
// Every spark's whole flight is computed in the vertex shader from a few
// per-spark attributes and the time, so the CPU does almost nothing per frame.

import { detectFaces, ensureVision, segmentInto, warmUpFaces, type Landmarks } from './vision'
import { drawQrBadge, ensureQr } from './qrBadge'
import { delaunay } from './faceMovie'

export interface SparkleTheme {
  /** what the sparks re-form into at the end */
  word: string
  /** spark colours for the word and the bursts */
  palette: string[]
  /** night sky: top and bottom colour */
  sky: [string, string]
  title: string
  subtitle: string
  font: string
}

// ------------------------------------------------------------------ the face, as points

interface Cloud {
  /** xyz per spark (face units: the face is 1 tall, centred on the nose, y down, z towards camera) */
  pos: Float32Array
  col: Float32Array
  n: number
  /** the face as a textured 3D mesh (the glowing "hologram" under the sparks) */
  mesh: { pos: Float32Array; uv: Float32Array; alpha: Float32Array; tris: Uint16Array; tex: HTMLCanvasElement; lo: number; hi: number }
}

const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]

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
        if (r.length) return r[0].map((q) => ({ ...q, x: (x0 + q.x * side) / W, y: (y0 + q.y * side) / H, z: (q.z * side) / W }))
      }
    }
  }
  return null
}

/** Point-in-polygon (even-odd). */
function inside(px: number, py: number, poly: number[]): boolean {
  let c = false
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1]
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

/**
 * Depth of the face surface on a grid, from the 478 landmarks: each grid cell
 * takes the depth of the nearest few landmarks (inverse-distance weighted).
 */
function faceDepth(lm: Landmarks, W: number, H: number, gx: number, gy: number, cell: number, x0: number, y0: number, zScale: number): Float32Array {
  const d = new Float32Array(gx * gy)
  const P = lm.slice(0, 468).map((q) => [q.x * W, q.y * H, -q.z * W * zScale])
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      const x = x0 + (i + 0.5) * cell, y = y0 + (j + 0.5) * cell
      // 4 nearest
      let b0 = 1e18, b1 = 1e18, b2 = 1e18, b3 = 1e18, z0 = 0, z1 = 0, z2 = 0, z3 = 0
      for (const [px, py, pz] of P) {
        const dd = (px - x) ** 2 + (py - y) ** 2
        if (dd < b3) {
          if (dd < b0) { b3 = b2; z3 = z2; b2 = b1; z2 = z1; b1 = b0; z1 = z0; b0 = dd; z0 = pz }
          else if (dd < b1) { b3 = b2; z3 = z2; b2 = b1; z2 = z1; b1 = dd; z1 = pz }
          else if (dd < b2) { b3 = b2; z3 = z2; b2 = dd; z2 = pz }
          else { b3 = dd; z3 = pz }
        }
      }
      const w0 = 1 / (b0 + 1), w1 = 1 / (b1 + 1), w2 = 1 / (b2 + 1), w3 = 1 / (b3 + 1)
      d[j * gx + i] = (z0 * w0 + z1 * w1 + z2 * w2 + z3 * w3) / (w0 + w1 + w2 + w3)
    }
  }
  return d
}

/** Finds the person in the photo and turns them into a coloured 3D point cloud. */
export async function buildCloud(src: HTMLImageElement | HTMLCanvasElement, target = 15000): Promise<Cloud | null> {
  await warmUpFaces()
  if (!(await ensureVision())) throw new Error('Face tracking could not start on this device.')
  const tex = toCanvas(src, 900)
  const lm = findFace(tex)
  if (!lm) return null
  const W = tex.width, H = tex.height
  const img = tex.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data
  // person mask (hair, shoulders); falls back to an ellipse around the face
  const maskC = document.createElement('canvas')
  const hasMask = segmentInto(tex, maskC)
  const mask = hasMask ? maskC.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, maskC.width, maskC.height).data : null
  const mw = maskC.width, mh = maskC.height

  // face frame: centre at the nose, 1 unit = forehead-to-chin height
  const fh = Math.hypot((lm[10].x - lm[152].x) * W, (lm[10].y - lm[152].y) * H)
  const cx = lm[1].x * W, cy = lm[1].y * H
  const oval = FACE_OVAL.flatMap((i) => [lm[i].x * W, lm[i].y * H])
  // region: head and shoulders
  const rx0 = cx - fh * 1.35, rx1 = cx + fh * 1.35, ry0 = cy - fh * 1.2, ry1 = cy + fh * 1.45
  // grid step for about `target` sparks (the face gets twice the density)
  const area = (rx1 - rx0) * (ry1 - ry0) * 0.9
  const step = Math.max(1, Math.sqrt(area / target))
  const gx = Math.ceil((rx1 - rx0) / step), gy = Math.ceil((ry1 - ry0) / step)
  const zScale = 1
  const depth = faceDepth(lm, W, H, gx, gy, step, rx0, ry0, zScale)
  // depth of the face rim, so the outline sits at 0
  const rimZ = FACE_OVAL.reduce((a, i) => a - lm[i].z * W, 0) / FACE_OVAL.length

  // brightness range inside the face, so dark features (eyes, brows, glasses) read as gaps
  const lums: number[] = []
  for (let y = Math.floor(cy - fh * 0.5); y < cy + fh * 0.5; y += 3) {
    for (let x = Math.floor(cx - fh * 0.4); x < cx + fh * 0.4; x += 3) {
      if (x < 0 || y < 0 || x >= W || y >= H || !inside(x, y, oval)) continue
      const j = (y * W + x) * 4
      lums.push(img[j] * 0.3 + img[j + 1] * 0.59 + img[j + 2] * 0.11)
    }
  }
  lums.sort((a, b) => a - b)
  const lo = lums[Math.floor(lums.length * 0.04)] ?? 40
  const hi = lums[Math.floor(lums.length * 0.97)] ?? 220
  const pos: number[] = []
  const col: number[] = []
  let seed = 9871
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const add = (x: number, y: number) => {
    const xi = Math.min(W - 1, Math.max(0, Math.round(x))), yi = Math.min(H - 1, Math.max(0, Math.round(y)))
    const inFace = inside(x, y, oval)
    let m = 0
    if (mask) m = mask[(Math.min(mh - 1, Math.round((y / H) * mh)) * mw + Math.min(mw - 1, Math.round((x / W) * mw))) * 4 + 3] / 255
    else m = ((x - cx) / (fh * 0.85)) ** 2 + ((y - cy + fh * 0.15) / (fh * 0.95)) ** 2 < 1 ? 1 : 0
    if (!inFace && m < 0.5) return
    const u = (x - cx) / fh, v = (y - cy) / fh
    let z: number
    if (inFace) {
      const gi = Math.min(gx - 1, Math.max(0, Math.floor((x - rx0) / step)))
      const gj = Math.min(gy - 1, Math.max(0, Math.floor((y - ry0) / step)))
      z = (depth[gj * gx + gi] - rimZ) / fh
    } else {
      // hair / head: an ellipsoid; shoulders: a gently curved plane behind
      const hx = u / 0.78, hy = (v + 0.18) / 0.92
      const hz = 1 - hx * hx - hy * hy
      z = hz > 0 && v < 0.62 ? Math.sqrt(hz) * 0.45 - 0.12 : -0.35 - 0.12 * u * u
    }
    const j = (yi * W + xi) * 4
    const r = img[j], g = img[j + 1], b = img[j + 2]
    const L = r * 0.3 + g * 0.59 + b * 0.11
    // tone 0..1 (stretched, slightly gamma'd), keeps the photo's hue
    let tone = Math.min(1, Math.max(0, (L - lo) / Math.max(30, hi - lo))) ** 1.25
    if (!inFace) tone = Math.max(0.14, Math.min(0.42, tone * 0.5)) // hair and clothes: a soft glow, the face stays the star
    const k = (0.12 + tone * 1.05) / Math.max(12, L)
    const sat = 1.3
    const c = (ch: number) => Math.min(1.2, Math.max(0, L + (ch - L) * sat) * k)
    pos.push(u, v, z)
    col.push(c(r), c(g), c(b))
  }
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      const x = rx0 + (i + rnd()) * step, y = ry0 + (j + rnd()) * step
      add(x, y)
      // two extra sparks in the face, where the likeness lives
      for (let e = 0; e < 2; e++) {
        const x2 = rx0 + (i + rnd()) * step, y2 = ry0 + (j + rnd()) * step
        if (inside(x2, y2, oval)) add(x2, y2)
      }
    }
  }
  const n = pos.length / 3
  if (n < 500) return null
  // the face mesh, in the same face units as the sparks
  const nm = 468
  const mpos = new Float32Array(nm * 3), muv = new Float32Array(nm * 2), px = new Float32Array(nm * 2)
  for (let i = 0; i < nm; i++) {
    mpos[i * 3] = (lm[i].x * W - cx) / fh
    mpos[i * 3 + 1] = (lm[i].y * H - cy) / fh
    mpos[i * 3 + 2] = (-lm[i].z * W - rimZ) / fh
    muv[i * 2] = lm[i].x
    muv[i * 2 + 1] = lm[i].y
    px[i * 2] = lm[i].x * W
    px[i * 2 + 1] = lm[i].y * H
  }
  const ovalSet = new Set(FACE_OVAL)
  const tris = delaunay(px, nm)
  const clean: number[] = []
  for (let k = 0; k < tris.length; k += 3) if (!(ovalSet.has(tris[k]) && ovalSet.has(tris[k + 1]) && ovalSet.has(tris[k + 2]))) clean.push(tris[k], tris[k + 1], tris[k + 2])
  const alpha = new Float32Array(nm).fill(1)
  for (const i of FACE_OVAL) alpha[i] = 0
  return { pos: new Float32Array(pos), col: new Float32Array(col), n, mesh: { pos: mpos, uv: muv, alpha, tris: new Uint16Array(clean), tex, lo, hi } }
}

// ------------------------------------------------------------------ the word

/** Points that fill the festival word, about `n` of them, centred, ~2.6 units wide. */
function wordPoints(word: string, n: number, font: string): Float32Array {
  const c = document.createElement('canvas')
  c.width = 900
  c.height = 400
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let size = 300
  ctx.font = `900 ${size}px ${font}`
  while (ctx.measureText(word).width > 860 && size > 60) {
    size -= 10
    ctx.font = `900 ${size}px ${font}`
  }
  ctx.fillText(word, 450, 210)
  const d = ctx.getImageData(0, 0, 900, 400).data
  const filled: number[] = []
  for (let y = 0; y < 400; y += 2) for (let x = 0; x < 900; x += 2) if (d[(y * 900 + x) * 4 + 3] > 128) filled.push(x, y)
  const out = new Float32Array(n * 3)
  const m = filled.length / 2
  let seed = 4242
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < n; i++) {
    const k = m ? Math.floor(rnd() * m) : 0
    const x = m ? filled[k * 2] + rnd() * 2 : 450, y = m ? filled[k * 2 + 1] + rnd() * 2 : 200
    out[i * 3] = ((x - 450) / 900) * 2.6
    out[i * 3 + 1] = ((y - 210) / 900) * 2.6
    out[i * 3 + 2] = (rnd() - 0.5) * 0.12
  }
  return out
}

// ------------------------------------------------------------------ GPU

// timeline (seconds)
const T_BURST = 1.0 // rocket explodes
const T_FORMED = 2.9 // portrait formed
const T_BLAST = 8.0 // portrait explodes
const T_WORD = 10.0 // word formed
export const SPARKLE_DURATION = 13.5

const VS = `
attribute vec3 aFace; attribute vec3 aWord; attribute vec3 aCol; attribute vec4 aRnd;
uniform float uT; uniform float uYaw; uniform float uPitch; uniform float uAspect; uniform float uScale; uniform float uPx;
uniform vec3 uWordCol[4];
varying vec3 vCol; varying float vA;
const float T_BURST = ${T_BURST.toFixed(2)}; const float T_FORMED = ${T_FORMED.toFixed(2)};
const float T_BLAST = ${T_BLAST.toFixed(2)}; const float T_WORD = ${T_WORD.toFixed(2)};
float ease(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
vec3 sphere(vec4 r) {
  float th = r.x * 6.2831853; float ph = acos(2.0 * r.y - 1.0);
  return vec3(sin(ph) * cos(th), cos(ph), sin(ph) * sin(th));
}
void main() {
  float t = uT;
  vec3 dir = sphere(aRnd);
  vec3 origin = vec3(0.0, 0.1, 0.0);
  vec3 p; vec3 col = aCol; float a = 1.0; float size = 1.0;
  // the spark's own little delay, so they don't move as one block
  float lag = aRnd.z * 0.6;
  if (t < T_BURST) {
    p = origin; a = 0.0;
  } else if (t < T_BLAST) {
    // burst outwards, then fly into the portrait
    float bt = t - T_BURST;
    vec3 burst = origin + dir * (1.6 + aRnd.w) * (1.0 - exp(-bt * 3.5)) + vec3(0.0, 0.25 * bt * bt, 0.0);
    float k = ease((t - T_BURST - 0.35 - lag) / (T_FORMED - T_BURST - 0.6));
    p = mix(burst, aFace, k);
    // burst sparks are firework coloured, then take the photo's colour
    vec3 fire = uWordCol[int(mod(aRnd.x * 37.0, 4.0))];
    col = mix(fire * 1.2, aCol, k);
    a = min(1.0, bt * 4.0);
    size = mix(1.6, 1.0, k);
    // a gentle living shimmer once formed
    p += 0.006 * vec3(sin(t * 3.0 + aRnd.x * 40.0), cos(t * 2.6 + aRnd.y * 40.0), 0.0) * k;
  } else {
    // explode the portrait, then gather into the word
    float bt = t - T_BLAST;
    vec3 boom = aFace + dir * (1.2 + aRnd.w * 1.4) * (1.0 - exp(-bt * 3.0)) + vec3(0.0, 0.35 * bt * bt, 0.0);
    float k = ease((t - T_BLAST - 0.5 - lag) / (T_WORD - T_BLAST - 0.9));
    p = mix(boom, aWord, k);
    vec3 fire = uWordCol[int(mod(aRnd.y * 53.0, 4.0))];
    col = mix(mix(aCol, fire, min(1.0, bt * 2.0)) * 1.15, fire, k);
    size = mix(1.5, 0.9, k);
    p += 0.01 * vec3(sin(t * 4.0 + aRnd.x * 50.0), cos(t * 3.4 + aRnd.y * 50.0), 0.0) * k;
  }
  // camera orbit
  float cy = cos(uYaw), sy = sin(uYaw), cp = cos(uPitch), sp = sin(uPitch);
  vec3 q = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
  q = vec3(q.x, q.y * cp - q.z * sp, q.y * sp + q.z * cp);
  float dist = 3.4 - q.z;
  vec2 s = (q.xy + vec2(0.0, 0.12)) * (2.6 / dist);
  gl_Position = vec4(s.x / uAspect * uScale, -s.y * uScale, 0.0, 1.0);
  // twinkle
  float tw = 0.75 + 0.35 * sin(t * (6.0 + aRnd.w * 8.0) + aRnd.x * 30.0);
  float bright = max(aCol.r, max(aCol.g, aCol.b));
  gl_PointSize = max(1.2, uPx * 5.2 * (3.4 / dist) * size * tw * (0.45 + 0.75 * min(1.0, bright)) * (0.8 + aRnd.y * 0.4));
  vCol = col * (0.85 + 0.3 * tw);
  vA = a;
}`
const FS = `
precision mediump float;
varying vec3 vCol; varying float vA;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r2 = dot(d, d) * 4.0;
  if (r2 > 1.0) discard;
  float glow = exp(-r2 * 3.2);
  gl_FragColor = vec4(vCol * glow * vA * 0.7, 0.0);
}`

const MESH_VS = `
attribute vec3 aPos; attribute vec2 aUv; attribute float aA;
uniform float uYaw; uniform float uPitch; uniform float uAspect; uniform float uScale;
varying vec2 vUv; varying float vA;
void main() {
  vec3 p = aPos;
  float cy = cos(uYaw), sy = sin(uYaw), cp = cos(uPitch), sp = sin(uPitch);
  vec3 q = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
  q = vec3(q.x, q.y * cp - q.z * sp, q.y * sp + q.z * cp);
  float dist = 3.4 - q.z;
  vec2 s = (q.xy + vec2(0.0, 0.12)) * (2.6 / dist);
  gl_Position = vec4(s.x / uAspect * uScale, -s.y * uScale, 0.0, 1.0);
  vUv = aUv; vA = aA;
}`
const MESH_FS = `
precision mediump float;
uniform sampler2D uTex; uniform float uFade; uniform float uLo; uniform float uHi;
varying vec2 vUv; varying float vA;
void main() {
  vec3 c = texture2D(uTex, vUv).rgb;
  c = clamp((c - uLo) / (uHi - uLo), 0.0, 1.0);
  // warm, glowing light
  c = pow(c, vec3(1.2)) * vec3(1.0, 0.93, 0.86);
  gl_FragColor = vec4(c * vA * uFade * 0.46, 0.0);
}`

const ease = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

function hex(c: string): [number, number, number] {
  const n = parseInt(c.replace('#', ''), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

export class SparklePortrait {
  readonly canvas = document.createElement('canvas')
  readonly duration = SPARKLE_DURATION
  private gl: WebGLRenderingContext
  private glCanvas = document.createElement('canvas')
  private ctx: CanvasRenderingContext2D
  private n: number
  private u: Record<string, WebGLUniformLocation | null> = {}
  private bg: HTMLCanvasElement
  private sparkProg!: WebGLProgram
  private sparkBufs: { loc: number; buf: WebGLBuffer; size: number }[] = []
  private meshProg!: WebGLProgram
  private meshBufs: { loc: number; buf: WebGLBuffer; size: number }[] = []
  private meshIdx!: WebGLBuffer
  private meshCount = 0
  private mu: Record<string, WebGLUniformLocation | null> = {}
  private greeting: HTMLCanvasElement
  /** extra yaw from dragging the preview */
  userYaw = 0
  private t0 = 0
  private playing = false
  private pausedAt = 0

  private constructor(cloud: Cloud, private theme: SparkleTheme, W: number, H: number) {
    this.canvas.width = W
    this.canvas.height = H
    this.ctx = this.canvas.getContext('2d')!
    this.glCanvas.width = W
    this.glCanvas.height = H
    const gl = this.glCanvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false })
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
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
    gl.useProgram(p)
    for (const k of ['uT', 'uYaw', 'uPitch', 'uAspect', 'uScale', 'uPx', 'uWordCol']) this.u[k] = gl.getUniformLocation(p, k)
    // extra ambient sparks far behind, for depth
    const amb = 700
    const n = cloud.n + amb
    this.n = n
    const face = new Float32Array(n * 3)
    face.set(cloud.pos)
    const col = new Float32Array(n * 3)
    col.set(cloud.col)
    let seed = 777
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let i = cloud.n; i < n; i++) {
      face[i * 3] = (rnd() - 0.5) * 7
      face[i * 3 + 1] = (rnd() - 0.5) * 9
      face[i * 3 + 2] = -2 - rnd() * 3
      const c = hex(theme.palette[i % theme.palette.length])
      col.set([c[0] * 0.5, c[1] * 0.5, c[2] * 0.5], i * 3)
    }
    const word = wordPoints(theme.word, n, theme.font)
    // ambient sparks stay ambient in the word phase too
    for (let i = cloud.n; i < n; i++) word.set(face.subarray(i * 3, i * 3 + 3), i * 3)
    const rnds = new Float32Array(n * 4)
    for (let i = 0; i < rnds.length; i++) rnds[i] = rnd()
    this.sparkProg = p
    const bind = (name: string, data: Float32Array, size: number) => {
      const b = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, b)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
      this.sparkBufs.push({ loc: gl.getAttribLocation(p, name), buf: b, size })
    }
    bind('aFace', face, 3)
    bind('aWord', word, 3)
    bind('aCol', col, 3)
    bind('aRnd', rnds, 4)
    const pal = [0, 1, 2, 3].flatMap((i) => hex(theme.palette[i % theme.palette.length]))
    gl.uniform3fv(this.u.uWordCol, new Float32Array(pal))
    gl.uniform1f(this.u.uAspect, W / H)
    gl.uniform1f(this.u.uScale, 0.8)
    gl.uniform1f(this.u.uPx, W / 720)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    this.setupMesh(cloud.mesh, W, H)
    gl.useProgram(p)
    this.bg = this.makeBackground()
    this.greeting = this.makeGreeting()
  }

  private compile(vs: string, fs: string): WebGLProgram {
    const gl = this.gl
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      return s
    }
    const p = gl.createProgram()!
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs))
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs))
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
    return p
  }

  private setupMesh(m: Cloud['mesh'], W: number, H: number) {
    const gl = this.gl
    const p = this.compile(MESH_VS, MESH_FS)
    this.meshProg = p
    gl.useProgram(p)
    for (const k of ['uYaw', 'uPitch', 'uAspect', 'uScale', 'uTex', 'uFade', 'uLo', 'uHi']) this.mu[k] = gl.getUniformLocation(p, k)
    const bind = (name: string, data: Float32Array, size: number) => {
      const b = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, b)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
      this.meshBufs.push({ loc: gl.getAttribLocation(p, name), buf: b, size })
    }
    bind('aPos', m.pos, 3)
    bind('aUv', m.uv, 2)
    bind('aA', m.alpha, 1)
    this.meshIdx = gl.createBuffer()!
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.meshIdx)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.tris, gl.STATIC_DRAW)
    this.meshCount = m.tris.length
    const tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, m.tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.uniform1i(this.mu.uTex, 0)
    gl.uniform1f(this.mu.uAspect, W / H)
    gl.uniform1f(this.mu.uScale, 0.8)
    gl.uniform1f(this.mu.uLo, m.lo / 255)
    gl.uniform1f(this.mu.uHi, m.hi / 255)
  }

  private use(p: WebGLProgram, bufs: { loc: number; buf: WebGLBuffer; size: number }[]) {
    const gl = this.gl
    gl.useProgram(p)
    for (let i = 0; i < 8; i++) gl.disableVertexAttribArray(i)
    for (const b of bufs) {
      if (b.loc < 0) continue
      gl.bindBuffer(gl.ARRAY_BUFFER, b.buf)
      gl.enableVertexAttribArray(b.loc)
      gl.vertexAttribPointer(b.loc, b.size, gl.FLOAT, false, 0, 0)
    }
  }

  static async create(photo: HTMLImageElement | HTMLCanvasElement, theme: SparkleTheme, qrUrl: string): Promise<SparklePortrait | null> {
    const [cloud] = await Promise.all([buildCloud(photo), ensureQr(qrUrl)])
    if (!cloud) return null
    return new SparklePortrait(cloud, theme, 720, 1280)
  }

  // --- clock (wall time; the studio drives it)
  play() {
    this.t0 = performance.now() - this.pausedAt * 1000
    this.playing = true
  }
  restart() {
    this.pausedAt = 0
    this.play()
  }
  pause() {
    this.pausedAt = this.time()
    this.playing = false
  }
  time(): number {
    return this.playing ? (performance.now() - this.t0) / 1000 : this.pausedAt
  }
  dispose() {
    this.playing = false
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }

  private makeBackground(): HTMLCanvasElement {
    const W = this.canvas.width, H = this.canvas.height
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const ctx = c.getContext('2d')!
    const g = ctx.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, this.theme.sky[0])
    g.addColorStop(1, this.theme.sky[1])
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    // soft glow behind the portrait
    const rg = ctx.createRadialGradient(W / 2, H * 0.45, 10, W / 2, H * 0.45, W * 0.8)
    rg.addColorStop(0, 'rgba(255,210,140,0.16)')
    rg.addColorStop(1, 'rgba(255,210,140,0)')
    ctx.fillStyle = rg
    ctx.fillRect(0, 0, W, H)
    // stars
    let seed = 99
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let i = 0; i < 160; i++) {
      ctx.globalAlpha = 0.25 + rnd() * 0.6
      ctx.fillStyle = '#fff'
      const r = rnd() * 1.4 + 0.3
      ctx.beginPath()
      ctx.arc(rnd() * W, rnd() * H * 0.85, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    // distant skyline
    ctx.fillStyle = 'rgba(5,8,20,0.9)'
    let x = 0
    while (x < W) {
      const bw = 24 + rnd() * 60, bh = 40 + rnd() * 140
      ctx.fillRect(x, H - bh, bw, bh)
      for (let k = 0; k < bh / 14; k++) {
        if (rnd() < 0.35) {
          ctx.fillStyle = 'rgba(255,214,120,0.55)'
          ctx.fillRect(x + 4 + rnd() * (bw - 10), H - bh + 6 + k * 14, 3, 4)
          ctx.fillStyle = 'rgba(5,8,20,0.9)'
        }
      }
      x += bw + 2
    }
    return c
  }

  private makeGreeting(): HTMLCanvasElement {
    const W = this.canvas.width
    const u = W / 720
    const c = document.createElement('canvas')
    c.width = W
    c.height = Math.round(260 * u)
    const ctx = c.getContext('2d')!
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const y = 120 * u
    ctx.font = `bold ${70 * u}px ${this.theme.font}`
    const g = ctx.createLinearGradient(0, y - 40 * u, 0, y + 40 * u)
    g.addColorStop(0, '#fff6c8')
    g.addColorStop(0.5, '#f5c542')
    g.addColorStop(1, '#c08a1a')
    ctx.shadowColor = 'rgba(255,190,80,0.6)'
    ctx.shadowBlur = 22 * u
    ctx.fillStyle = g
    ctx.fillText(this.theme.title, W / 2, y, W * 0.92)
    ctx.shadowBlur = 10 * u
    ctx.font = `italic ${38 * u}px ${this.theme.font}`
    ctx.fillStyle = '#fffaf0'
    ctx.fillText(this.theme.subtitle, W / 2, y + 74 * u, W * 0.9)
    return c
  }

  /** Draws the frame at time `t` (seconds). */
  draw(t: number) {
    const { gl, ctx } = this
    const W = this.canvas.width, H = this.canvas.height
    ctx.drawImage(this.bg, 0, 0)
    // the rocket rising before the first burst
    if (t < T_BURST) {
      const k = t / T_BURST
      const x = W / 2 + Math.sin(k * 5) * 6
      const y = H * (0.98 - 0.52 * k * (2 - k))
      const g = ctx.createLinearGradient(x, y, x, y + 160)
      g.addColorStop(0, 'rgba(255,240,200,0.95)')
      g.addColorStop(1, 'rgba(255,170,60,0)')
      ctx.strokeStyle = g
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x, y + 160)
      ctx.stroke()
      ctx.fillStyle = '#fff6dc'
      ctx.beginPath()
      ctx.arc(x, y, 5, 0, Math.PI * 2)
      ctx.fill()
    }
    // camera: still while forming, then a slow orbit around the portrait
    const orbit = t < T_FORMED ? 0 : Math.sin((t - T_FORMED) * 0.75) * 0.62
    const yaw = orbit * (t < T_BLAST ? 1 : Math.max(0, 1 - (t - T_BLAST))) + this.userYaw
    gl.viewport(0, 0, W, H)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    const pitch = -0.06 + Math.sin(t * 0.5) * 0.04
    // the glowing face, while the portrait is formed
    const fade = ease((t - T_FORMED + 0.6) / 0.7) * (1 - ease((t - T_BLAST + 0.15) / 0.35))
    if (fade > 0.01) {
      this.use(this.meshProg, this.meshBufs)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.meshIdx)
      gl.uniform1f(this.mu.uYaw, yaw)
      gl.uniform1f(this.mu.uPitch, pitch)
      gl.uniform1f(this.mu.uFade, fade)
      gl.drawElements(gl.TRIANGLES, this.meshCount, gl.UNSIGNED_SHORT, 0)
    }
    this.use(this.sparkProg, this.sparkBufs)
    gl.uniform1f(this.u.uT, t)
    gl.uniform1f(this.u.uYaw, yaw)
    gl.uniform1f(this.u.uPitch, pitch)
    gl.drawArrays(gl.POINTS, 0, this.n)
    // sparks are light: add them on top of the sky
    ctx.globalCompositeOperation = 'lighter'
    ctx.drawImage(this.glCanvas, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    // greeting over the word
    const a = Math.max(0, Math.min(1, (t - T_WORD + 0.3) / 0.8))
    if (a > 0) {
      ctx.globalAlpha = a
      ctx.drawImage(this.greeting, 0, H * 0.1 - (1 - a) * 16)
      ctx.globalAlpha = 1
    }
    drawQrBadge(ctx, W, H, { textAtTop: true, framed: false, lights: false })
  }
}
