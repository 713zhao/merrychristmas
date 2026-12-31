// On-device art styles: plain image processing (no AI model), fast enough to
// run on every video frame at the subject's working size (~540 px).
//
// Every style shares one "toon" pipeline:
//  1. abstraction: an iterated bilateral filter (run on a small copy, so its
//     cost doesn't grow with the photo) wipes out camera noise and skin texture
//     but keeps the edges of shapes, giving clean flat regions;
//  2. ink: difference-of-Gaussians lines on the smoothed brightness, which
//     draws smooth outlines (eyes, mouth, jaw, hair) instead of noisy specks;
//  3. a per-style colour treatment (cel bands, pastel, halftone, washes...).

import type { FaceStyle } from '../types'

export interface ArtStyleInfo {
  id: FaceStyle
  label: string
  icon: string
}

/** Instant styles in picker order. */
export const ART_STYLES: ArtStyleInfo[] = [
  { id: 'original', label: 'Original', icon: '🙂' },
  { id: 'cartoon', label: 'Cartoon', icon: '🎨' },
  { id: 'anime', label: 'Storybook', icon: '🌸' },
  { id: 'comic', label: 'Comic', icon: '💥' },
  { id: 'watercolor', label: 'Watercolour', icon: '🖌️' },
  { id: 'sketch', label: 'Pencil sketch', icon: '✏️' },
  { id: 'popart', label: 'Pop art', icon: '🟨' },
]

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)
const smooth01 = (e0: number, e1: number, v: number) => {
  const t = v <= e0 ? 0 : v >= e1 ? 1 : (v - e0) / (e1 - e0)
  return t * t * (3 - 2 * t)
}

// ------------------------------------------------------------------ buffers

const f32 = new Map<string, Float32Array>()
function fbuf(name: string, n: number): Float32Array {
  let b = f32.get(name)
  if (!b || b.length !== n) f32.set(name, (b = new Float32Array(n)))
  return b
}
const canvases = new Map<string, HTMLCanvasElement>()
function cbuf(name: string, w: number, h: number): HTMLCanvasElement {
  let c = canvases.get(name)
  if (!c) canvases.set(name, (c = document.createElement('canvas')))
  if (c.width !== w || c.height !== h) {
    c.width = w
    c.height = h
  }
  return c
}

/** Pixels of `raw` blurred by down-sampling `f` times and scaling back up. */
function blurred(raw: HTMLCanvasElement, f: number): Uint8ClampedArray {
  const w = raw.width
  const h = raw.height
  const small = cbuf(`bs${f}`, Math.max(1, Math.round(w / f)), Math.max(1, Math.round(h / f)))
  const sctx = small.getContext('2d')!
  sctx.imageSmoothingEnabled = true
  sctx.imageSmoothingQuality = 'medium'
  sctx.drawImage(raw, 0, 0, small.width, small.height)
  const big = cbuf(`bb${f}`, w, h)
  const bctx = big.getContext('2d', { willReadFrequently: true })!
  bctx.imageSmoothingEnabled = true
  bctx.imageSmoothingQuality = 'high'
  bctx.globalCompositeOperation = 'copy'
  bctx.drawImage(small, 0, 0, w, h)
  return bctx.getImageData(0, 0, w, h).data
}

function lumOf(d: Uint8ClampedArray, out: Float32Array): Float32Array {
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114
  return out
}

// ------------------------------------------------------------------ abstraction

const RANGE_LUT = new Float32Array(766)
let lutSigma = -1
function rangeLut(sigma: number) {
  if (sigma === lutSigma) return RANGE_LUT
  lutSigma = sigma
  for (let d = 0; d < RANGE_LUT.length; d++) RANGE_LUT[d] = Math.exp(-(d * d) / (2 * sigma * sigma))
  return RANGE_LUT
}
/** The working grid the last abstraction ran on (its brightness feeds the ink lines). */
const work: { sw: number; sh: number; lum: Float32Array } = { sw: 0, sh: 0, lum: new Float32Array(0) }

// 3x3 tap weights (centre, side, corner), spread out by `dil` pixels per pass
const TAP_W = new Float32Array([0.37, 0.61, 0.37, 0.61, 1, 0.61, 0.37, 0.61, 0.37])

/**
 * One 2-D bilateral pass over a dilated 3x3 neighbourhood (à-trous style):
 * alternating spreads of 1 and 2 px cover a 5x5+ area isotropically with
 * only nine taps a pass, so no horizontal/vertical streaks appear.
 */
function bilateralPass(
  R: Float32Array, G: Float32Array, B: Float32Array,
  R2: Float32Array, G2: Float32Array, B2: Float32Array,
  w: number, h: number, dil: number, lut: Float32Array,
) {
  for (let y = 0; y < h; y++) {
    const ys = [y - dil < 0 ? 0 : y - dil, y, y + dil >= h ? h - 1 : y + dil]
    for (let x = 0; x < w; x++) {
      const xs0 = x - dil < 0 ? 0 : x - dil
      const xs2 = x + dil >= w ? w - 1 : x + dil
      const i = y * w + x
      const r0 = R[i], g0 = G[i], b0 = B[i]
      let ws = 0, rs = 0, gs = 0, bs = 0
      for (let ty = 0; ty < 3; ty++) {
        const row = ys[ty] * w
        for (let tx = 0; tx < 3; tx++) {
          const q = row + (tx === 0 ? xs0 : tx === 1 ? x : xs2)
          const r = R[q], g = G[q], b = B[q]
          const dr = r - r0, dg = g - g0, db = b - b0
          const wt = TAP_W[ty * 3 + tx] * lut[((dr < 0 ? -dr : dr) + (dg < 0 ? -dg : dg) + (db < 0 ? -db : db)) | 0]
          ws += wt
          rs += r * wt
          gs += g * wt
          bs += b * wt
        }
      }
      R2[i] = rs / ws
      G2[i] = gs / ws
      B2[i] = bs / ws
    }
  }
}

/**
 * Edge-preserving smoothing of `raw`, returned at full size (RGBA). An
 * iterated separable bilateral filter runs on a copy of at most `cap` px, then
 * is scaled back up: flat regions don't need the resolution, and the ink lines
 * (thresholded at full size) keep the outlines crisp.
 */
function abstraction(raw: HTMLCanvasElement, iters: number, sigmaR: number, cap: number): Uint8ClampedArray {
  const w = raw.width
  const h = raw.height
  const side = Math.max(w, h)
  const target = Math.min(side, cap, Math.max(160, Math.round(side * 0.7)))
  const k = target / side
  const sw = Math.max(1, Math.round(w * k))
  const sh = Math.max(1, Math.round(h * k))
  const small = cbuf('abs-small', sw, sh)
  const sctx = small.getContext('2d', { willReadFrequently: true })!
  sctx.imageSmoothingEnabled = true
  sctx.imageSmoothingQuality = 'high'
  sctx.globalCompositeOperation = 'copy'
  sctx.drawImage(raw, 0, 0, sw, sh)
  const id = sctx.getImageData(0, 0, sw, sh)
  const d = id.data
  const n = sw * sh
  const R = fbuf('ar', n), G = fbuf('ag', n), B = fbuf('ab', n)
  const R2 = fbuf('ar2', n), G2 = fbuf('ag2', n), B2 = fbuf('ab2', n)
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    R[i] = d[j]
    G[i] = d[j + 1]
    B[i] = d[j + 2]
  }
  const lut = rangeLut(sigmaR)
  // spreads 1, 2, 1, 2...; always an even number of passes so the result ends in R/G/B
  for (let it = 0; it < iters; it++) {
    bilateralPass(R, G, B, R2, G2, B2, sw, sh, 1, lut)
    bilateralPass(R2, G2, B2, R, G, B, sw, sh, 2, lut)
  }
  const lum = fbuf('wlum', n)
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    d[j] = R[i]
    d[j + 1] = G[i]
    d[j + 2] = B[i]
    lum[i] = R[i] * 0.299 + G[i] * 0.587 + B[i] * 0.114
  }
  work.sw = sw
  work.sh = sh
  work.lum = lum
  sctx.putImageData(id, 0, 0)
  const big = cbuf('abs-big', w, h)
  const bctx = big.getContext('2d', { willReadFrequently: true })!
  bctx.imageSmoothingEnabled = true
  bctx.imageSmoothingQuality = 'high'
  bctx.globalCompositeOperation = 'copy'
  bctx.drawImage(small, 0, 0, w, h)
  return bctx.getImageData(0, 0, w, h).data
}

// ------------------------------------------------------------------ ink lines

/** Separable Gaussian blur of a single-channel image. */
function gauss(src: Float32Array, dst: Float32Array, w: number, h: number, sigma: number) {
  const r = Math.max(1, Math.ceil(sigma * 2.5))
  const k = new Float32Array(r * 2 + 1)
  let sum = 0
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma))
  for (let i = 0; i < k.length; i++) k[i] /= sum
  const tmp = fbuf('gtmp', w * h)
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      let a = 0
      for (let i = -r; i <= r; i++) {
        const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i
        a += src[row + xx] * k[i + r]
      }
      tmp[row + x] = a
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let a = 0
      for (let i = -r; i <= r; i++) {
        const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i
        a += tmp[yy * w + x] * k[i + r]
      }
      dst[y * w + x] = a
    }
  }
}

/**
 * Difference-of-Gaussians ink, 0 (none) .. 1 (full) per output pixel. Lines
 * sit on the dark side of each edge, like an inker's outline. The DoG is a
 * smooth field, so it is computed on the small working grid and sampled up
 * bilinearly; the threshold is applied at full size, which keeps lines sharp.
 * `sigma` is in output pixels.
 */
function inkLines(w: number, h: number, sigma: number, lo: number, hi: number): Float32Array {
  const { sw, sh, lum } = work
  const k = sw / w
  const sg = Math.max(0.55, sigma * k)
  const m = sw * sh
  const g1 = fbuf('g1', m)
  const g2 = fbuf('g2', m)
  gauss(lum, g1, sw, sh, sg)
  gauss(lum, g2, sw, sh, sg * 1.6)
  for (let i = 0; i < m; i++) g1[i] = g2[i] - g1[i]
  const ink = fbuf('ink', w * h)
  const fx = (sw - 1) / Math.max(1, w - 1)
  const fy = (sh - 1) / Math.max(1, h - 1)
  for (let y = 0; y < h; y++) {
    const sy = y * fy
    const y0 = sy | 0
    const y1 = y0 + 1 < sh ? y0 + 1 : y0
    const ty = sy - y0
    for (let x = 0; x < w; x++) {
      const sx = x * fx
      const x0 = sx | 0
      const x1 = x0 + 1 < sw ? x0 + 1 : x0
      const tx = sx - x0
      const a = g1[y0 * sw + x0], b = g1[y0 * sw + x1]
      const c = g1[y1 * sw + x0], d = g1[y1 * sw + x1]
      const v = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty
      ink[y * w + x] = smooth01(lo, hi, v)
    }
  }
  return ink
}

// ------------------------------------------------------------------ helpers

/** Fixed per-size paper grain in 0..1 (cheap value noise, generated once). */
const grainCache = new Map<string, Float32Array>()
function paperGrain(w: number, h: number): Float32Array {
  const key = `${w}x${h}`
  const hit = grainCache.get(key)
  if (hit) return hit
  if (grainCache.size > 6) grainCache.clear()
  const g = new Float32Array(w * h)
  let seed = 1234567
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
  const cs = 24
  const cw = Math.ceil(w / cs) + 2
  const lattice = new Float32Array(cw * (Math.ceil(h / cs) + 2))
  for (let i = 0; i < lattice.length; i++) lattice[i] = rnd()
  for (let y = 0; y < h; y++) {
    const fy = y / cs
    const y0 = Math.floor(fy)
    const ty = fy - y0
    const sy = ty * ty * (3 - 2 * ty)
    for (let x = 0; x < w; x++) {
      const fx = x / cs
      const x0 = Math.floor(fx)
      const tx = fx - x0
      const sx = tx * tx * (3 - 2 * tx)
      const a = lattice[y0 * cw + x0], b = lattice[y0 * cw + x0 + 1]
      const c = lattice[(y0 + 1) * cw + x0], d = lattice[(y0 + 1) * cw + x0 + 1]
      g[y * w + x] = ((a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy) * 0.6 + rnd() * 0.4
    }
  }
  grainCache.set(key, g)
  return g
}

/** Cel bands: flat steps with a narrow anti-aliased transition. */
function cel(v: number, step: number, soft: number): number {
  const t = v / step
  const k = Math.floor(t)
  return (k + smooth01(0.5 - soft, 0.5 + soft, t - k)) * step
}

/** The 1st..99th percentile of brightness, so dim and bright photos both use the full range. */
function toneRange(lum: Float32Array): [number, number] {
  const hist = new Uint32Array(256)
  let c = 0
  for (let i = 0; i < lum.length; i += 3) {
    hist[lum[i] | 0]++
    c++
  }
  let lo = 0, hi = 255, acc = 0
  for (let v = 0; v < 256; v++) if ((acc += hist[v]) > c * 0.01) { lo = v; break }
  acc = 0
  for (let v = 255; v >= 0; v--) if ((acc += hist[v]) > c * 0.01) { hi = v; break }
  return [lo, Math.max(lo + 40, hi)]
}

// ------------------------------------------------------------------ entry

/**
 * Stylise `raw` into `out` (same size; `out` must already be sized like `raw`).
 * `live` trades a little smoothness for speed, for camera and video frames.
 */
export function applyArtStyle(raw: HTMLCanvasElement, out: HTMLCanvasElement, style: FaceStyle, live = false) {
  const w = raw.width
  const h = raw.height
  const n = w * h
  const octx = out.getContext('2d', { willReadFrequently: true })!
  const src = raw.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data
  const img = octx.createImageData(w, h)
  const o = img.data
  // line widths scale with the picture, so thumbnails, preview and export match
  const s = Math.max(0.45, Math.max(w, h) / 540)

  if (style === 'original') {
    o.set(src)
  } else {
    const sm = abstraction(raw, live || style === 'sketch' ? 1 : 2, style === 'watercolor' ? 34 : live ? 30 : 26, live ? 280 : 420)
    const lum = lumOf(sm, fbuf('lum', n))
    switch (style) {
      case 'cartoon':
        cartoon(sm, lum, o, w, h, s)
        break
      case 'anime':
        storybook(raw, sm, lum, o, w, h, s)
        break
      case 'comic':
        comic(sm, lum, o, w, h, s)
        break
      case 'watercolor':
        watercolor(raw, sm, lum, o, w, h, s)
        break
      case 'sketch':
        sketch(raw, src, lum, o, w, h, s)
        break
      case 'popart':
        popart(lum, o, w, h, s)
        break
    }
  }
  for (let j = 3; j < n * 4; j += 4) o[j] = 255
  octx.putImageData(img, 0, 0)
}

// ------------------------------------------------------------------ styles

/** Cel-shaded cartoon: vivid flat colour in three or four bands per shape, bold dark outlines. */
function cartoon(sm: Uint8ClampedArray, lum: Float32Array, o: Uint8ClampedArray, w: number, h: number, s: number) {
  const ink = inkLines(w, h, 1.15 * s, 1.2, 4.5)
  const [lo, hi] = toneRange(lum)
  const span = hi - lo
  const step = 255 / 4
  for (let i = 0, j = 0; i < w * h; i++, j += 4) {
    let r = sm[j], g = sm[j + 1], b = sm[j + 2]
    const grey = (r + g + b) / 3
    r = grey + (r - grey) * 1.55
    g = grey + (g - grey) * 1.55
    b = grey + (b - grey) * 1.55
    // brightness: stretched, lifted a little, then cut into flat cel bands
    const L = Math.max(1, lum[i])
    const t = clamp(((L - lo) / span) * 235 + 30)
    const q = (cel(t, step, 0.07) * 0.85 + t * 0.15 + 14) / L
    r *= q
    g *= q
    b *= q
    const a = ink[i] * 0.92
    o[j] = r * (1 - a) + 34 * a
    o[j + 1] = g * (1 - a) + 22 * a
    o[j + 2] = b * (1 - a) + 26 * a
  }
}

/** Storybook: soft pastel cel shading, glowing highlights and fine coloured line work. */
function storybook(raw: HTMLCanvasElement, sm: Uint8ClampedArray, lum: Float32Array, o: Uint8ClampedArray, w: number, h: number, s: number) {
  const ink = inkLines(w, h, 0.85 * s, 1.5, 6)
  const glow = blurred(raw, 9)
  const [lo, hi] = toneRange(lum)
  const span = hi - lo
  const step = 255 / 6
  for (let i = 0, j = 0; i < w * h; i++, j += 4) {
    let r = sm[j], g = sm[j + 1], b = sm[j + 2]
    const grey = (r + g + b) / 3
    r = grey + (r - grey) * 1.2
    g = grey + (g - grey) * 1.2
    b = grey + (b - grey) * 1.2
    const L = Math.max(1, lum[i])
    const t = clamp(((L - lo) / span) * 215 + 40)
    const q = (cel(t, step, 0.16) * 0.7 + t * 0.3) / L
    // pastel: lift towards a warm paper white
    r = r * q * 0.82 + 255 * 0.18
    g = g * q * 0.82 + 246 * 0.18
    b = b * q * 0.82 + 240 * 0.18
    // bloom: the bright areas of the scene glow softly
    const gl = glow[j] * 0.299 + glow[j + 1] * 0.587 + glow[j + 2] * 0.114
    const bloom = gl > 150 ? (gl - 150) * 0.28 : 0
    r += bloom
    g += bloom * 0.95
    b += bloom * 0.9
    // line work in a deeper shade of the local colour, not black
    const a = ink[i] * 0.75
    o[j] = clamp(r * (1 - a * 0.68))
    o[j + 1] = clamp(g * (1 - a * 0.72))
    o[j + 2] = clamp(b * (1 - a * 0.66))
  }
}

/** Comic book: punchy flat colour, halftone dots in the shadows, heavy black ink. */
function comic(sm: Uint8ClampedArray, lum: Float32Array, o: Uint8ClampedArray, w: number, h: number, s: number) {
  const ink = inkLines(w, h, 1.3 * s, 1.0, 4)
  const [lo, hi] = toneRange(lum)
  const span = hi - lo
  const cell = Math.max(3, 5.5 * s)
  const SQ = Math.SQRT1_2
  const step = 255 / 3
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const j = i * 4
      let r = sm[j], g = sm[j + 1], b = sm[j + 2]
      const grey = (r + g + b) / 3
      r = grey + (r - grey) * 1.8
      g = grey + (g - grey) * 1.8
      b = grey + (b - grey) * 1.8
      const L = Math.max(1, lum[i])
      const t = clamp(((L - lo) / span) * 240 + 25)
      const q = (cel(t, step, 0.05) + 30) / L
      r *= q
      g *= q
      b *= q
      // halftone on a 45° grid in the darker half: dot radius grows with the shade
      const tone = 1 - t / 255
      if (tone > 0.3) {
        const u = (x + y) * SQ
        const v = (x - y) * SQ
        const cu = u / cell - Math.floor(u / cell) - 0.5
        const cv = v / cell - Math.floor(v / cell) - 0.5
        const dot = smooth01(-0.06, 0.06, (tone - 0.3) * 0.75 - Math.sqrt(cu * cu + cv * cv))
        const k = 1 - dot * 0.45
        r *= k
        g *= k
        b *= k
      }
      const a = ink[i]
      o[j] = r * (1 - a) + 12 * a
      o[j + 1] = g * (1 - a) + 10 * a
      o[j + 2] = b * (1 - a) + 20 * a
    }
  }
}

/** Soft washes that bleed past the lines, pigment pooling at shape edges, sepia pencil and paper grain. */
function watercolor(raw: HTMLCanvasElement, sm: Uint8ClampedArray, lum: Float32Array, o: Uint8ClampedArray, w: number, h: number, s: number) {
  const n = w * h
  const ink = inkLines(w, h, 0.9 * s, 1.5, 7)
  const wash = blurred(raw, 10)
  const lw = lumOf(wash, fbuf('lw', n))
  const grain = paperGrain(w, h)
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    let r = sm[j] * 0.72 + wash[j] * 0.28
    let g = sm[j + 1] * 0.72 + wash[j + 1] * 0.28
    let b = sm[j + 2] * 0.72 + wash[j + 2] * 0.28
    const grey = (r + g + b) / 3
    r = grey + (r - grey) * 1.7
    g = grey + (g - grey) * 1.7
    b = grey + (b - grey) * 1.7
    // soft wet-edge bands, then thin the paint so the paper glows through
    const L = Math.max(1, r * 0.299 + g * 0.587 + b * 0.114)
    const q = (cel(L, 255 / 6, 0.3) * 0.5 + L * 0.5) / L
    r = 255 - (255 - r * q) * 0.84
    g = 255 - (255 - g * q) * 0.84
    b = 255 - (255 - b * q) * 0.84
    // pigment pools where a shape is darker than its surroundings
    const pool = lum[i] < lw[i] ? Math.min(0.35, (lw[i] - lum[i]) / 55) : 0
    let k = 1 - pool
    const paint = 1 - (r + g + b) / 765
    k *= 1 - (grain[i] - 0.5) * (0.06 + paint * 0.4)
    r *= k
    g *= k
    b *= k
    const a = ink[i] * 0.7
    o[j] = clamp(r * (1 - a) + 96 * a + 3)
    o[j + 1] = clamp(g * (1 - a) + 66 * a + 1)
    o[j + 2] = clamp(b * (1 - a) + 50 * a - 3)
  }
}

/** Graphite on warm paper: clean contour lines, soft tone, cross-hatching in the shadows. */
function sketch(raw: HTMLCanvasElement, src: Uint8ClampedArray, lum: Float32Array, o: Uint8ClampedArray, w: number, h: number, s: number) {
  const ink = inkLines(w, h, 0.8 * s, 1.2, 6)
  const bl = blurred(raw, 7)
  const grain = paperGrain(w, h)
  const [lo, hi] = toneRange(lum)
  const span = hi - lo
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const j = i * 4
      // dodge of the (de-noised) tone by its blur: pencil-like fine detail
      const l = lum[i] * 0.75 + (src[j] * 0.299 + src[j + 1] * 0.587 + src[j + 2] * 0.114) * 0.25
      const b = bl[j] * 0.299 + bl[j + 1] * 0.587 + bl[j + 2] * 0.114
      const dodge = Math.min(1, l / Math.max(8, b))
      let v = 255 * dodge ** 3
      // soft shading so faces keep their form
      const tone = Math.min(1, Math.max(0, (lum[i] - lo) / span))
      v *= 0.8 + 0.2 * tone
      // hatching in the shadows: one direction, then a second as it darkens
      const dark = 1 - tone
      if (dark > 0.5) {
        const p = (x + y) / (3.2 * s)
        if (p - Math.floor(p) < 0.32) v *= 1 - (dark - 0.5) * 0.9
      }
      if (dark > 0.7) {
        const p = (x - y + 4000) / (3.6 * s)
        if (p - Math.floor(p) < 0.3) v *= 1 - (dark - 0.7) * 1.2
      }
      v *= 1 - ink[i] * 0.75
      v *= 0.965 + grain[i] * 0.05
      o[j] = clamp(v * (252 / 255) + 3)
      o[j + 1] = clamp(v * (247 / 255) + 2)
      o[j + 2] = clamp(v * (236 / 255))
    }
  }
}

/** Pop-art screen print: four bold inks picked by tone, plus clean black outlines. */
const POP_INKS: [number, number, number][] = [
  [30, 24, 84], // deep indigo
  [232, 48, 112], // magenta
  [255, 190, 40], // sunflower
  [255, 246, 214], // cream
]
function popart(lum: Float32Array, o: Uint8ClampedArray, w: number, h: number, s: number) {
  const ink = inkLines(w, h, 1.2 * s, 1.5, 5)
  const [lo, hi] = toneRange(lum)
  const span = hi - lo
  const cuts = [0.3, 0.55, 0.8]
  for (let i = 0, j = 0; i < w * h; i++, j += 4) {
    const t = (lum[i] - lo) / span
    // anti-aliased boundaries between the inks
    let r = POP_INKS[0][0], g = POP_INKS[0][1], b = POP_INKS[0][2]
    for (let c = 0; c < 3; c++) {
      const m = smooth01(cuts[c] - 0.015, cuts[c] + 0.015, t)
      if (m <= 0) break
      const ink2 = POP_INKS[c + 1]
      r += (ink2[0] - r) * m
      g += (ink2[1] - g) * m
      b += (ink2[2] - b) * m
    }
    const a = ink[i]
    o[j] = r * (1 - a) + 14 * a
    o[j + 1] = g * (1 - a) + 10 * a
    o[j + 2] = b * (1 - a) + 30 * a
  }
}
