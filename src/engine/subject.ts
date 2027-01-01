// Turns a camera frame / video / photo into a processed "subject" layer:
// downscaled, optionally stylised (cartoon/anime), optionally background-removed,
// plus face landmarks for the AR accessories.

import type { FaceStyle } from '../types'
import { applyArtStyle } from './artStyles'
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
  private faces: Landmarks[] = []
  private hasMask = false
  private lastVision = 0
  private staticKey = ''
  /** moving average of how long one vision pass takes (ms), to throttle on slow devices */
  private visionCost = 0
  /** a still photo is only re-styled when something about it changes */
  private outKey = ''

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
      // At most ~12 passes a second (the mask and landmarks are reused in between),
      // and never more than ~30% of the time, so phones stay cool and the UI smooth.
      const interval = Math.max(80, this.visionCost * 2.5)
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

    const masked = opts.removeBg && this.hasMask
    const outKey = opts.isStatic ? `${key}:${opts.style}:${masked}:${this.faces.length}` : ''
    if (outKey && outKey === this.outKey) {
      return { canvas: this.out, raw: this.raw, width: w, height: h, faces: this.faces, masked }
    }
    this.outKey = outKey

    // --- style
    const octx = this.out.getContext('2d', { willReadFrequently: true })!
    octx.globalCompositeOperation = 'copy'
    if (opts.style === 'original') {
      octx.drawImage(this.raw, 0, 0)
    } else {
      applyArtStyle(this.raw, this.out, opts.style, !opts.isStatic)
    }

    // --- background removal
    if (masked) {
      octx.globalCompositeOperation = 'destination-in'
      octx.drawImage(this.mask, 0, 0, w, h)
    }
    octx.globalCompositeOperation = 'source-over'

    return { canvas: this.out, raw: this.raw, width: w, height: h, faces: this.faces, masked }
  }
}
