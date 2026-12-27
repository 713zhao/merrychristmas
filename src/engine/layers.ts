// Building blocks shared by every animation template: background, subject
// (with face accessories), and the festive overlays.

import type { Effects, FaceCharacter, FaceStyle, GreetingText, Sticker, SubjectTransform, Template } from '../types'
import { getScene, sceneStatic } from './backgrounds'
import { drawCover, ph, roundRect, type Ctx } from './draw'
import { drawFaceAccessories, faceGeom, sampleSkin, type FacePatch, type Rect } from './faceFilters'
import { drawFrame, drawGreeting, drawLights, drawSnow, drawSparkles, drawStickers } from './overlays'
import type { ProcessedSubject } from './subject'
import { drawQrBadge } from './qrBadge'
import type { RenderTheme } from './theme'

export type BgSource = { kind: 'scene'; id: string } | { kind: 'image'; img: HTMLImageElement | null }

export interface RenderSettings {
  transform: SubjectTransform
  faceStyle: FaceStyle
  faceCharacter: FaceCharacter
  text: GreetingText
  effects: Effects
  stickers: Sticker[]
  template?: Template
  /** festival look (particles, lights, year); Christmas when absent */
  theme?: RenderTheme
}

/** Real-time voice analysis (see audioMix.ts). Values are 0..1. */
export interface AudioFeatures {
  level: number
  bass: number
  mid: number
  treble: number
  /** seconds since each recent syllable onset, newest first */
  onsetAges: number[]
}

/** When things happen in a video (see planTimeline in exporter.ts). */
export interface Timeline {
  duration: number
  /** the voice / clip sound starts this many seconds in */
  voiceDelay: number
  /** storyboard beat boundaries [end of beat 1, end of beat 2] */
  beats: [number, number]
  /** moment of the celebratory finale burst */
  finaleAt: number
  /** music swells from here (storyboard sign-off) */
  swellAt: number | null
}

export interface RenderInputs {
  bg: BgSource
  subject: (ProcessedSubject & { mirror: boolean }) | null
  t: number
  /** 0..1 loudness of the voice track, used to animate still photos in video mode */
  audioLevel?: number
  /** voice analysis; templates fall back to a gentle demo rhythm when absent */
  audio?: AudioFeatures
  timeline?: Timeline
  /** single still image (PNG): templates show their "hero" moment */
  still?: boolean
  animateStill?: boolean
  facePatch: FacePatch | null
  showPlaceholder?: boolean
}

export const unit = (W: number) => W / 1080

/**
 * Where the subject is drawn. Cut-outs keep their full height (transparent sides may
 * overflow), but a framed photo card is also limited by width so landscape clips fit.
 */
export function subjectRect(W: number, H: number, tr: SubjectTransform, sw: number, sh: number, fitWidth = false): Rect {
  let h = tr.scale * H
  let w = h * (sw / sh)
  const maxW = W * 0.88 * (tr.scale / 0.66)
  if (fitWidth && w > maxW) {
    w = maxW
    h = w / (sw / sh)
  }
  return { x: tr.x * W - w / 2, y: tr.y * H - h / 2, w, h }
}

export function drawBackground(ctx: Ctx, W: number, H: number, bg: BgSource, t: number) {
  if (bg.kind === 'scene') {
    const scene = getScene(bg.id)
    ctx.drawImage(sceneStatic(scene, W, H), 0, 0)
    scene.drawDynamic?.(ctx, W, H, t)
  } else {
    ctx.fillStyle = '#163a2b'
    ctx.fillRect(0, 0, W, H)
    if (bg.img?.complete && bg.img.naturalWidth) drawCover(ctx, bg.img, W, H, bg.img.naturalWidth, bg.img.naturalHeight)
  }
}

/** Subject rectangle for this frame, including the gentle "talking" bounce of still photos. */
export function placeSubject(W: number, H: number, s: RenderSettings, inp: RenderInputs): Rect | null {
  const subj = inp.subject
  if (!subj) return null
  let rect = subjectRect(W, H, s.transform, subj.width, subj.height, !subj.masked)
  if (inp.animateStill) {
    const u = unit(W)
    const lvl = inp.audioLevel ?? 0
    const k = 1 + lvl * 0.06 + Math.sin(ph(inp.t, 1.6)) * 0.01
    const cx = rect.x + rect.w / 2
    const by = rect.y + rect.h
    rect = { w: rect.w * k, h: rect.h * k, x: cx - (rect.w * k) / 2, y: by - rect.h * k - Math.abs(Math.sin(ph(inp.t, 2.2))) * 8 * u - lvl * 18 * u }
  }
  return rect
}

export interface SubjectLook {
  /** glow around cut-outs */
  glowColor?: string
  glowBlur?: number
  /** skip the face accessories (drawn separately) */
  noAccessories?: boolean
}

/** Draws the subject (cut-out with glow, or a photo card) and its face accessories into `rect`. */
export function drawSubjectAt(ctx: Ctx, W: number, s: RenderSettings, inp: RenderInputs, rect: Rect, look: SubjectLook = {}) {
  const subj = inp.subject
  if (!subj) return
  const u = unit(W)
  ctx.save()
  if (subj.mirror) {
    ctx.translate(rect.x + rect.w, rect.y)
    ctx.scale(-1, 1)
  } else ctx.translate(rect.x, rect.y)
  if (subj.masked) {
    ctx.shadowColor = look.glowColor ?? 'rgba(255,236,180,0.55)'
    ctx.shadowBlur = (look.glowBlur ?? 28) * u
    ctx.drawImage(subj.canvas, 0, 0, rect.w, rect.h)
  } else {
    // photo-card look when the background is not removed
    const pad = 14 * u
    ctx.shadowColor = 'rgba(0,0,0,0.45)'
    ctx.shadowBlur = 30 * u
    ctx.fillStyle = '#faf7f2'
    roundRect(ctx, -pad, -pad, rect.w + pad * 2, rect.h + pad * 2, 28 * u)
    ctx.fill()
    if (look.glowColor) {
      ctx.shadowColor = look.glowColor
      ctx.shadowBlur = (look.glowBlur ?? 28) * u
      ctx.fill()
    }
    ctx.shadowColor = 'transparent'
    roundRect(ctx, 0, 0, rect.w, rect.h, 18 * u)
    ctx.clip()
    ctx.drawImage(subj.canvas, 0, 0, rect.w, rect.h)
  }
  ctx.restore()
  if (!look.noAccessories) drawAccessories(ctx, W, s, inp, rect)
}

export function drawAccessories(ctx: Ctx, W: number, s: RenderSettings, inp: RenderInputs, rect: Rect) {
  const subj = inp.subject
  if (!subj?.faces.length || (s.faceCharacter === 'none' && s.faceStyle !== 'anime')) return
  const u = unit(W)
  const skin = s.faceCharacter === 'elf' ? sampleSkin(subj.raw, subj.faces[0]) : ''
  ctx.save()
  if (!subj.masked) {
    roundRect(ctx, rect.x - 14 * u, rect.y - 14 * u, rect.w + 28 * u, rect.h + 28 * u, 28 * u)
    ctx.clip()
  }
  for (const lm of subj.faces) {
    drawFaceAccessories(ctx, faceGeom(lm, rect, subj.mirror), s.faceCharacter, s.faceStyle, inp.t, skin, inp.facePatch)
  }
  ctx.restore()
}

/** Head position within the subject (0..1, mirrored like the picture), if a face was found. */
export function headPosition(inp: RenderInputs): { x: number; y: number } | null {
  const lm = inp.subject?.faces[0]
  if (!lm?.[1]) return null
  return { x: inp.subject!.mirror ? 1 - lm[1].x : lm[1].x, y: lm[1].y }
}

export interface OverlaySkip {
  snow?: boolean
  lights?: boolean
  greeting?: boolean
  frame?: boolean
}

export function drawOverlays(ctx: Ctx, W: number, H: number, s: RenderSettings, t: number, skip: OverlaySkip = {}) {
  if (s.effects.snow && !skip.snow) drawSnow(ctx, W, H, t)
  if (s.effects.sparkles) drawSparkles(ctx, W, H, t)
  if (!skip.frame) drawFrame(ctx, W, H, s.effects.frame)
  if (s.effects.lights && !skip.lights) drawLights(ctx, W, H, t)
  drawStickers(ctx, W, H, s.stickers)
  if (s.effects.qr) drawQrBadge(ctx, W, H, { textAtTop: s.text.position === 'top', framed: s.effects.frame !== 'none' && !skip.frame, lights: s.effects.lights && !skip.lights })
  if (!skip.greeting) drawGreeting(ctx, W, H, s.text, s.effects.lights && !skip.lights)
}

export function drawPlaceholder(ctx: Ctx, W: number, H: number, tr: SubjectTransform) {
  const u = unit(W)
  const h = tr.scale * H * 0.8
  const cx = tr.x * W
  const cy = tr.y * H
  ctx.save()
  ctx.globalAlpha = 0.55
  ctx.setLineDash([18 * u, 14 * u])
  ctx.lineWidth = 6 * u
  ctx.strokeStyle = '#faf7f2'
  ctx.fillStyle = 'rgba(250,247,242,0.12)'
  ctx.beginPath()
  ctx.arc(cx, cy - h * 0.22, h * 0.16, 0, Math.PI * 2)
  ctx.fill(); ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(cx - h * 0.34, cy + h * 0.42)
  ctx.quadraticCurveTo(cx - h * 0.32, cy, cx, cy - h * 0.02)
  ctx.quadraticCurveTo(cx + h * 0.32, cy, cx + h * 0.34, cy + h * 0.42)
  ctx.closePath()
  ctx.fill(); ctx.stroke()
  ctx.setLineDash([])
  ctx.globalAlpha = 0.9
  ctx.fillStyle = '#faf7f2'
  ctx.font = `600 ${40 * u}px Fredoka, sans-serif`
  ctx.textAlign = 'center'
  ctx.fillText('Your selfie goes here', cx, cy + h * 0.55)
  ctx.restore()
}

/** Classic layout: scene, subject, overlays. */
export function renderClassic(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs): Rect | null {
  drawBackground(ctx, W, H, inp.bg, inp.t)
  const rect = placeSubject(W, H, s, inp)
  if (rect) drawSubjectAt(ctx, W, s, inp, rect)
  else if (inp.showPlaceholder) drawPlaceholder(ctx, W, H, s.transform)
  drawOverlays(ctx, W, H, s, inp.t)
  return rect
}

// ---------------------------------------------------------------- small math helpers

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
export const easeInOut = (x: number) => {
  const k = clamp01(x)
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
}
export const easeOutBack = (x: number) => {
  const k = clamp01(x)
  const c1 = 1.70158
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2)
}
export const easeOutBounce = (x: number) => {
  let k = clamp01(x)
  const n1 = 7.5625
  const d1 = 2.75
  if (k < 1 / d1) return n1 * k * k
  if (k < 2 / d1) return n1 * (k -= 1.5 / d1) * k + 0.75
  if (k < 2.5 / d1) return n1 * (k -= 2.25 / d1) * k + 0.9375
  return n1 * (k -= 2.625 / d1) * k + 0.984375
}

/** Reusable offscreen canvases, one per name and size. */
const scratch = new Map<string, HTMLCanvasElement>()
export function scratchCanvas(name: string, w: number, h: number): HTMLCanvasElement {
  const key = name
  let c = scratch.get(key)
  if (!c) {
    c = document.createElement('canvas')
    scratch.set(key, c)
  }
  w = Math.max(1, Math.round(w))
  h = Math.max(1, Math.round(h))
  if (c.width !== w || c.height !== h) {
    c.width = w
    c.height = h
  } else c.getContext('2d')!.clearRect(0, 0, w, h)
  return c
}
