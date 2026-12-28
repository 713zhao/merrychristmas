// On-device art styles: plain image processing (no AI model), fast enough to
// run on every video frame at the subject's working size (~540 px).
//
// Each style reads the raw frame plus one or two blurred copies (made by
// down/up-sampling on a canvas, which is fast in every browser) and writes the
// stylised pixels into `out`.

import type { FaceStyle } from '../types'

export interface ArtStyleInfo {
  id: FaceStyle
  label: string
  icon: string
}

/** Instant styles in picker order. */
export const ART_STYLES: ArtStyleInfo[] = [
  { id: 'original', label: 'Original', icon: '🙂' },
  { id: 'anime', label: 'Storybook', icon: '🌸' },
  { id: 'watercolor', label: 'Watercolour', icon: '🖌️' },
  { id: 'sketch', label: 'Pencil sketch', icon: '✏️' },
  { id: 'comic', label: 'Comic', icon: '💥' },
  { id: 'popart', label: 'Pop art', icon: '🟨' },
  { id: 'cartoon', label: 'Cartoon', icon: '🎨' },
]

const blurCanvases = new Map<number, HTMLCanvasElement>()
const scratch = new Map<number, HTMLCanvasElement>()

/** Pixels of `raw` blurred by down-sampling `f` times and scaling back up. */
function blurred(raw: HTMLCanvasElement, f: number): Uint8ClampedArray {
  const w = raw.width
  const h = raw.height
  let small = scratch.get(f)
  if (!small) scratch.set(f, (small = document.createElement('canvas')))
  small.width = Math.max(1, Math.round(w / f))
  small.height = Math.max(1, Math.round(h / f))
  const sctx = small.getContext('2d')!
  sctx.imageSmoothingEnabled = true
  sctx.imageSmoothingQuality = 'medium'
  sctx.drawImage(raw, 0, 0, small.width, small.height)
  let big = blurCanvases.get(f)
  if (!big) blurCanvases.set(f, (big = document.createElement('canvas')))
  if (big.width !== w || big.height !== h) {
    big.width = w
    big.height = h
  }
  const bctx = big.getContext('2d', { willReadFrequently: true })!
  bctx.imageSmoothingEnabled = true
  bctx.imageSmoothingQuality = 'high'
  bctx.globalCompositeOperation = 'copy'
  bctx.drawImage(small, 0, 0, w, h)
  return bctx.getImageData(0, 0, w, h).data
}

function lumOf(d: Uint8ClampedArray, n: number, out?: Float32Array): Float32Array {
  const l = out && out.length === n ? out : new Float32Array(n)
  for (let i = 0, j = 0; i < n; i++, j += 4) l[i] = d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114
  return l
}

/** |gx|+|gy| Sobel magnitude at pixel i (caller keeps x,y off the border). */
function sobel(l: Float32Array, i: number, w: number): number {
  const tl = l[i - w - 1], t = l[i - w], tr = l[i - w + 1]
  const lf = l[i - 1], rt = l[i + 1]
  const bl = l[i + w - 1], bm = l[i + w], br = l[i + w + 1]
  const gx = -tl - 2 * lf - bl + tr + 2 * rt + br
  const gy = -tl - 2 * t - tr + bl + 2 * bm + br
  return Math.abs(gx) + Math.abs(gy)
}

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
  // coarse blotches (for watercolour washes) on a 24 px lattice
  const cs = 24
  const cw = Math.ceil(w / cs) + 2
  const ch = Math.ceil(h / cs) + 2
  const lattice = new Float32Array(cw * ch)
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
      const blot = (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy
      g[y * w + x] = blot * 0.6 + rnd() * 0.4
    }
  }
  grainCache.set(key, g)
  return g
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)

let lumA: Float32Array | undefined
let lumB: Float32Array | undefined

/**
 * Stylise `raw` into `out` (same size). `out` must already be sized like `raw`.
 */
export function applyArtStyle(raw: HTMLCanvasElement, out: HTMLCanvasElement, style: FaceStyle) {
  const w = raw.width
  const h = raw.height
  const n = w * h
  const octx = out.getContext('2d', { willReadFrequently: true })!
  const src = raw.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data
  const img = octx.createImageData(w, h)
  const o = img.data

  switch (style) {
    case 'cartoon':
    case 'anime':
      cartoon(src, blurred(raw, style === 'anime' ? 4 : 3), o, w, h, style === 'anime')
      break
    case 'watercolor':
      watercolor(src, blurred(raw, 4), blurred(raw, 11), o, w, h)
      break
    case 'sketch':
      sketch(src, blurred(raw, 6), o, w, h)
      break
    case 'comic':
      comic(src, blurred(raw, 3), o, w, h)
      break
    case 'popart':
      popart(src, blurred(raw, 2), o, w, h)
      break
    default:
      o.set(src)
  }
  for (let j = 3; j < n * 4; j += 4) o[j] = 255
  octx.putImageData(img, 0, 0)
}

// ------------------------------------------------------------------ styles

function cartoon(src: Uint8ClampedArray, sp: Uint8ClampedArray, o: Uint8ClampedArray, w: number, h: number, anime: boolean) {
  const n = w * h
  // Edges come from a lightly-smoothed luminance so skin texture and noise don't
  // turn into ink; only real contours (face outline, eyes, mouth, clothes) do.
  const lum = (lumA = lumA?.length === n ? lumA : new Float32Array(n))
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    lum[i] = (src[j] * 0.299 + src[j + 1] * 0.587 + src[j + 2] * 0.114) * 0.5 + (sp[j] * 0.299 + sp[j + 1] * 0.587 + sp[j + 2] * 0.114) * 0.5
  }
  const levels = anime ? 9 : 7
  const step = 255 / (levels - 1)
  const sat = anime ? 1.15 : 1.35
  const lift = anime ? 22 : 8
  const edgeThresh = anime ? 260 : 190
  const edgeDark = anime ? 0.6 : 0.25
  // soft posterise: blend towards the quantised level so gradients keep some shape
  const quant = (v: number) => {
    const c = clamp(v)
    return c * 0.35 + Math.round(c / step) * step * 0.65
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const j = i * 4
      let r = sp[j], g = sp[j + 1], b = sp[j + 2]
      const grey = (r + g + b) / 3
      r = grey + (r - grey) * sat + lift
      g = grey + (g - grey) * sat + lift
      b = grey + (b - grey) * sat + lift
      if (anime) {
        // gentle pastel: lift shadows, warm the highlights a touch
        r = r * 0.9 + 28
        g = g * 0.9 + 22
        b = b * 0.9 + 24
      }
      // posterise the brightness only (per-channel steps make rainbow bands)
      const L = Math.max(1, r * 0.299 + g * 0.587 + b * 0.114)
      const q = quant(L) / L
      r *= q
      g *= q
      b *= q
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) {
        const mag = sobel(lum, i, w)
        if (mag > edgeThresh) {
          const k = Math.max(edgeDark, 1 - (mag - edgeThresh) / 160) // anti-aliased ink
          r *= k
          g *= k
          b *= k
        }
      }
      o[j] = r
      o[j + 1] = g
      o[j + 2] = b
    }
  }
}

/** Soft washes, pigment pooling at the edges of shapes, brown pencil under-drawing and paper grain. */
function watercolor(src: Uint8ClampedArray, sm: Uint8ClampedArray, wash: Uint8ClampedArray, o: Uint8ClampedArray, w: number, h: number) {
  const n = w * h
  const ls = (lumA = lumOf(sm, n, lumA))
  const lw = (lumB = lumOf(wash, n, lumB))
  const grain = paperGrain(w, h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const j = i * 4
      // colour bleeds: the detail softly mixed into the broad wash
      let r = sm[j] * 0.45 + wash[j] * 0.55
      let g = sm[j + 1] * 0.45 + wash[j + 1] * 0.55
      let b = sm[j + 2] * 0.45 + wash[j + 2] * 0.55
      const grey = (r + g + b) / 3
      r = grey + (r - grey) * 1.55
      g = grey + (g - grey) * 1.55
      b = grey + (b - grey) * 1.55
      // thin the paint so the paper glows through
      const thin = 0.8
      r = 255 - (255 - r) * thin
      g = 255 - (255 - g) * thin
      b = 255 - (255 - b) * thin
      // pigment pools where a shape is darker than its surroundings
      const pool = ls[i] < lw[i] ? Math.min(0.42, (lw[i] - ls[i]) / 45) : 0
      let k = 1 - pool
      // paper granulation, stronger in the paint than on the white
      const paint = 1 - (r + g + b) / 765
      k *= 1 - (grain[i] - 0.5) * (0.08 + paint * 0.45)
      r *= k
      g *= k
      b *= k
      // light sepia pencil lines from the sharp frame keep the face readable
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) {
        const i0 = j - w * 4
        const i1 = j + w * 4
        const l = (q: number) => src[q] * 0.299 + src[q + 1] * 0.587 + src[q + 2] * 0.114
        const gx = l(i0 + 4) + 2 * l(j + 4) + l(i1 + 4) - l(i0 - 4) - 2 * l(j - 4) - l(i1 - 4)
        const gy = l(i1 - 4) + 2 * l(i1) + l(i1 + 4) - l(i0 - 4) - 2 * l(i0) - l(i0 + 4)
        const mag = Math.abs(gx) + Math.abs(gy)
        if (mag > 140) {
          const a = Math.min(0.7, (mag - 140) / 200)
          r = r * (1 - a) + 92 * a
          g = g * (1 - a) + 64 * a
          b = b * (1 - a) + 48 * a
        }
      }
      o[j] = clamp(r + 3)
      o[j + 1] = clamp(g + 1)
      o[j + 2] = clamp(b - 3)
    }
  }
}

/** Graphite on warm paper: colour-dodge line art, soft tone and cross-hatching in the shadows. */
const SKETCH_LUT = (() => {
  const t = new Float32Array(256)
  for (let v = 0; v < 256; v++) t[v] = 255 * Math.pow(v / 255, 2.6)
  return t
})()
function sketch(src: Uint8ClampedArray, bl: Uint8ClampedArray, o: Uint8ClampedArray, w: number, h: number) {
  const n = w * h
  const grain = paperGrain(w, h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const j = i * 4
      const l = src[j] * 0.299 + src[j + 1] * 0.587 + src[j + 2] * 0.114
      const b = bl[j] * 0.299 + bl[j + 1] * 0.587 + bl[j + 2] * 0.114
      // colour dodge of the luminance by its inverted blur = pencil line art
      const dodge = Math.min(255, (255 * l) / Math.max(8, b))
      let v = SKETCH_LUT[dodge | 0]
      // soft tonal shading so faces keep their form
      v *= 0.72 + 0.28 * (b / 255)
      // hatching in the shadows: two diagonal directions as it gets darker
      const dark = 1 - b / 255
      if (dark > 0.45 && (x + y) % 5 === 0) v *= 1 - (dark - 0.45) * 0.9
      if (dark > 0.62 && (x - y + 1000) % 6 === 0) v *= 1 - (dark - 0.62) * 1.1
      v *= 0.96 + grain[i] * 0.06
      o[j] = clamp(v * (252 / 255))
      o[j + 1] = clamp(v * (247 / 255))
      o[j + 2] = clamp(v * (236 / 255))
    }
  }
  void n
}

/** Comic book: flat bold colours, halftone dots in the mid-tones and heavy ink. */
function comic(src: Uint8ClampedArray, sm: Uint8ClampedArray, o: Uint8ClampedArray, w: number, h: number) {
  const n = w * h
  const lum = (lumA = lumOf(sm, n, lumA))
  const cell = Math.max(4, Math.round(Math.max(w, h) / 110))
  const step = 255 / 4
  const SQ = Math.SQRT1_2
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const j = i * 4
      let r = sm[j], g = sm[j + 1], b = sm[j + 2]
      const grey = (r + g + b) / 3
      r = grey + (r - grey) * 1.55
      g = grey + (g - grey) * 1.55
      b = grey + (b - grey) * 1.55
      // flat tones: posterise the brightness only, so skin keeps its hue
      const L = Math.max(1, lum[i])
      const q = Math.min(255, (Math.round(L / step) * step + 28) / L)
      r *= q
      g *= q
      b *= q
      // halftone on a 45° grid: dot radius grows as the tone darkens
      const u = (x + y) * SQ
      const v = (x - y) * SQ
      const cu = u / cell - Math.floor(u / cell) - 0.5
      const cv = v / cell - Math.floor(v / cell) - 0.5
      const d = Math.sqrt(cu * cu + cv * cv)
      const tone = 1 - lum[i] / 255
      if (tone > 0.18 && d < tone * 0.62) {
        r *= 0.62
        g *= 0.62
        b *= 0.68
      }
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) {
        const mag = sobel(lum, i, w)
        if (mag > 120) {
          const k = Math.max(0.05, 1 - (mag - 120) / 110)
          r *= k
          g *= k
          b *= k
        }
      }
      o[j] = r
      o[j + 1] = g
      o[j + 2] = b
    }
  }
  void src
}

/** Pop-art screen print: four bold inks picked by tone, plus black outlines. */
const POP_INKS: [number, number, number][] = [
  [30, 24, 84], // deep indigo
  [232, 48, 112], // magenta
  [255, 190, 40], // sunflower
  [255, 246, 214], // cream
]
function popart(src: Uint8ClampedArray, sm: Uint8ClampedArray, o: Uint8ClampedArray, w: number, h: number) {
  const n = w * h
  const lum = (lumA = lumOf(sm, n, lumA))
  // stretch the frame's own tone range so every photo uses all four inks
  let lo = 255, hi = 0
  for (let i = 0; i < n; i += 7) {
    const v = lum[i]
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  const span = Math.max(40, hi - lo)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const j = i * 4
      const t = (lum[i] - lo) / span
      const ink = POP_INKS[t < 0.28 ? 0 : t < 0.52 ? 1 : t < 0.78 ? 2 : 3]
      let k = 1
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) {
        const mag = sobel(lum, i, w)
        if (mag > 150) k = Math.max(0, 1 - (mag - 150) / 90)
      }
      o[j] = ink[0] * k
      o[j + 1] = ink[1] * k
      o[j + 2] = ink[2] * k
    }
  }
  void src
}
