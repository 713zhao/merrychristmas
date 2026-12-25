// Turns a camera frame / video / photo into a processed "subject" layer:
// downscaled, optionally stylised (cartoon/anime), optionally background-removed,
// plus face landmarks for the AR accessories.

import type { FaceStyle } from '../types'
import { detectFaces, segmentInto, visionReady, type Landmarks } from './vision'

export type SubjectSource = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement

export interface ProcessedSubject {
  canvas: HTMLCanvasElement
  /** raw (un-stylised, un-masked) frame, used for sampling skin colour */
  raw: HTMLCanvasElement
  width: number
  height: number
  faces: Landmarks[]
  masked: boolean
}

export interface ProcessOptions {
  removeBg: boolean
  style: FaceStyle
  needFaces: boolean
  /** true for photos: vision runs once and is cached */
  isStatic: boolean
  maxSize?: number
}

export function sourceSize(src: SubjectSource): [number, number] {
  if (src instanceof HTMLVideoElement) return [src.videoWidth, src.videoHeight]
  if (src instanceof HTMLImageElement) return [src.naturalWidth, src.naturalHeight]
  return [src.width, src.height]
}

export function sourceReady(src: SubjectSource): boolean {
  if (src instanceof HTMLVideoElement) return src.readyState >= 2 && src.videoWidth > 0
  if (src instanceof HTMLImageElement) return src.complete && src.naturalWidth > 0
  return src.width > 0
}

function makeCanvas() {
  return document.createElement('canvas')
}

export class SubjectProcessor {
  private raw = makeCanvas()
  private out = makeCanvas()
  private mask = makeCanvas()
  private tmp = makeCanvas()
  private faces: Landmarks[] = []
  private hasMask = false
  private lastVision = 0
  private staticKey = ''
  /** moving average of how long one vision pass takes (ms), to throttle on slow devices */
  private visionCost = 0

  process(src: SubjectSource, opts: ProcessOptions): ProcessedSubject | null {
    if (!sourceReady(src)) return null
    const [sw, sh] = sourceSize(src)
    const max = opts.maxSize ?? 720
    const s = Math.min(1, max / Math.max(sw, sh))
    const w = Math.max(1, Math.round(sw * s))
    const h = Math.max(1, Math.round(sh * s))
    for (const c of [this.raw, this.out]) {
      if (c.width !== w || c.height !== h) {
        c.width = w
        c.height = h
      }
    }
    const rctx = this.raw.getContext('2d', { willReadFrequently: true })!
    rctx.drawImage(src, 0, 0, w, h)

    // --- vision (throttled for video, cached for still images)
    const ready = !!visionReady()
    const key = `${src instanceof HTMLImageElement ? src.src : ''}:${w}x${h}:${opts.removeBg}:${opts.needFaces}:${ready}`
    const now = performance.now()
    const want = opts.removeBg || opts.needFaces
    if (want && ready) {
      // Adaptive: never spend more than ~40% of the time on vision, so the UI,
      // timers and recording stay smooth on slow phones.
      const interval = Math.max(30, this.visionCost * 1.5)
      const due = opts.isStatic ? key !== this.staticKey : now - this.lastVision > interval
      if (due) {
        this.lastVision = now
        this.staticKey = key
        this.hasMask = opts.removeBg ? segmentInto(this.raw, this.mask) : false
        this.faces = opts.needFaces ? detectFaces(this.raw, opts.isStatic) : []
        const cost = performance.now() - now
        if (!opts.isStatic) this.visionCost = this.visionCost ? this.visionCost * 0.8 + cost * 0.2 : cost
      }
    } else {
      this.hasMask = false
      this.faces = []
      this.staticKey = ''
    }

    // --- style
    const octx = this.out.getContext('2d', { willReadFrequently: true })!
    octx.globalCompositeOperation = 'copy'
    if (opts.style === 'original') {
      octx.drawImage(this.raw, 0, 0)
    } else {
      stylise(this.raw, this.out, this.tmp, opts.style)
    }

    // --- background removal
    const masked = opts.removeBg && this.hasMask
    if (masked) {
      octx.globalCompositeOperation = 'destination-in'
      octx.drawImage(this.mask, 0, 0, w, h)
    }
    octx.globalCompositeOperation = 'source-over'

    return { canvas: this.out, raw: this.raw, width: w, height: h, faces: this.faces, masked }
  }
}

/**
 * Cartoon / anime look on the CPU: smooth (down/up-scale), posterise colours and
 * add ink outlines from a Sobel edge pass. Works at the subject's working size.
 */
function stylise(raw: HTMLCanvasElement, out: HTMLCanvasElement, tmp: HTMLCanvasElement, style: FaceStyle) {
  const w = raw.width
  const h = raw.height
  // smoothing by down-up sampling (fast blur that works in every browser)
  const f = style === 'anime' ? 4 : 3
  tmp.width = Math.max(1, Math.round(w / f))
  tmp.height = Math.max(1, Math.round(h / f))
  const tctx = tmp.getContext('2d')!
  tctx.imageSmoothingEnabled = true
  tctx.drawImage(raw, 0, 0, tmp.width, tmp.height)
  const octx = out.getContext('2d', { willReadFrequently: true })!
  octx.globalCompositeOperation = 'copy'
  octx.imageSmoothingEnabled = true
  octx.drawImage(tmp, 0, 0, w, h)
  octx.globalCompositeOperation = 'source-over'

  const smooth = octx.getImageData(0, 0, w, h)
  const sp = smooth.data
  const src = raw.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data

  // Edges come from a lightly-smoothed luminance so skin texture and noise don't
  // turn into ink; only real contours (face outline, eyes, mouth, clothes) do.
  const lum = new Float32Array(w * h)
  for (let i = 0, j = 0; i < lum.length; i++, j += 4) {
    lum[i] = (src[j] * 0.299 + src[j + 1] * 0.587 + src[j + 2] * 0.114) * 0.5 + (sp[j] * 0.299 + sp[j + 1] * 0.587 + sp[j + 2] * 0.114) * 0.5
  }

  const anime = style === 'anime'
  const levels = anime ? 9 : 7
  const step = 255 / (levels - 1)
  const sat = anime ? 1.15 : 1.35
  const lift = anime ? 22 : 8
  const edgeThresh = anime ? 260 : 190 // Sobel |gx|+|gy|
  const edgeDark = anime ? 0.6 : 0.25
  const quant = (v: number) => {
    const c = Math.min(255, Math.max(0, v))
    // soft posterise: blend towards the quantised level so gradients keep some shape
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
      r = quant(r)
      g = quant(g)
      b = quant(b)
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) {
        const tl = lum[i - w - 1], t = lum[i - w], tr = lum[i - w + 1]
        const l = lum[i - 1], rr = lum[i + 1]
        const bl = lum[i + w - 1], bm = lum[i + w], br = lum[i + w + 1]
        const gx = -tl - 2 * l - bl + tr + 2 * rr + br
        const gy = -tl - 2 * t - tr + bl + 2 * bm + br
        const mag = Math.abs(gx) + Math.abs(gy)
        if (mag > edgeThresh) {
          const k = Math.max(edgeDark, 1 - (mag - edgeThresh) / 160) // anti-aliased ink
          r *= k
          g *= k
          b *= k
        }
      }
      sp[j] = r
      sp[j + 1] = g
      sp[j + 2] = b
      sp[j + 3] = 255
    }
  }
  octx.putImageData(smooth, 0, 0)
}
