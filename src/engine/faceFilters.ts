// AR holiday accessories drawn on detected faces, plus a quick client-side
// "face swap" that pastes a feathered face patch from a reference photo.

import type { FaceCharacter, FaceStyle } from '../types'
import { circle, glow, linear, ph, radial, star, type Ctx } from './draw'
import { detectFaces, type Landmarks } from './vision'

// MediaPipe face mesh landmark indices
const FOREHEAD = 10
const CHIN = 152
const CHEEK_L = 234
const CHEEK_R = 454
const EYE_L_OUT = 33
const EYE_R_OUT = 263
const EYE_L_IN = 133
const EYE_R_IN = 362
const NOSE_TIP = 1
const UPPER_LIP = 13
const LOWER_LIP = 14
const CHEEKBONE_L = 50
const CHEEKBONE_R = 280

export interface P { x: number; y: number }

export interface FaceGeom {
  pts: (i: number) => P
  /** face width (cheek to cheek) in canvas px */
  w: number
  /** forehead to chin in canvas px */
  h: number
  /** roll angle in radians */
  angle: number
  center: P
}

export interface Rect { x: number; y: number; w: number; h: number }

/** Maps normalised landmarks into canvas space for a subject drawn into `rect`. */
export function faceGeom(lm: Landmarks, rect: Rect, mirror: boolean): FaceGeom {
  const pts = (i: number): P => {
    const p = lm[i]
    return { x: rect.x + (mirror ? 1 - p.x : p.x) * rect.w, y: rect.y + p.y * rect.h }
  }
  const l = pts(CHEEK_L), r = pts(CHEEK_R)
  const el = pts(EYE_L_OUT), er = pts(EYE_R_OUT)
  let angle = Math.atan2(er.y - el.y, er.x - el.x)
  if (Math.cos(angle) < 0) angle += Math.PI // mirrored: eyes swap sides
  const top = pts(FOREHEAD), chin = pts(CHIN)
  return {
    pts,
    w: Math.hypot(r.x - l.x, r.y - l.y),
    h: Math.hypot(chin.x - top.x, chin.y - top.y),
    angle,
    center: { x: (l.x + r.x) / 2, y: (top.y + chin.y) / 2 },
  }
}

function at(ctx: Ctx, p: P, angle: number, fn: () => void) {
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.rotate(angle)
  fn()
  ctx.restore()
}

/** Point offset from p along the face's "up" direction. */
function up(p: P, angle: number, d: number): P {
  return { x: p.x + Math.sin(angle) * d, y: p.y - Math.cos(angle) * d }
}

function fluffyBand(ctx: Ctx, w: number, hgt: number, color = '#ffffff') {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(0, 0, w / 2, hgt / 2, 0, 0, Math.PI * 2)
  ctx.fill()
  for (let i = 0; i <= 8; i++) circle(ctx, -w / 2 + (w * i) / 8, (i % 2 ? -1 : 1) * hgt * 0.12, hgt * 0.42, color)
  ctx.fillStyle = 'rgba(0,0,0,0.06)'
  ctx.beginPath(); ctx.ellipse(0, hgt * 0.2, w / 2, hgt / 4, 0, 0, Math.PI); ctx.fill()
}

function santaHat(ctx: Ctx, g: FaceGeom, red = '#c8102e') {
  const w = g.w
  const anchor = up(g.pts(FOREHEAD), g.angle, w * 0.12)
  at(ctx, anchor, g.angle, () => {
    ctx.beginPath()
    ctx.moveTo(-0.62 * w, 0)
    ctx.quadraticCurveTo(-0.45 * w, -0.95 * w, 0.25 * w, -0.98 * w)
    ctx.quadraticCurveTo(0.72 * w, -0.98 * w, 0.86 * w, -0.42 * w)
    ctx.lineTo(0.74 * w, -0.4 * w)
    ctx.quadraticCurveTo(0.6 * w, -0.72 * w, 0.32 * w, -0.66 * w)
    ctx.quadraticCurveTo(0.55 * w, -0.3 * w, 0.62 * w, 0)
    ctx.closePath()
    ctx.fillStyle = linear(ctx, -0.6 * w, 0, 0.6 * w, -0.8 * w, [[0, red], [0.6, '#e4283f'], [1, '#8d0b20']])
    ctx.fill()
    fluffyBand(ctx, 1.4 * w, 0.3 * w)
    circle(ctx, 0.82 * w, -0.4 * w, 0.14 * w, '#ffffff')
    circle(ctx, 0.78 * w, -0.44 * w, 0.06 * w, '#f1f1f1')
  })
}

function beard(ctx: Ctx, g: FaceGeom) {
  const w = g.w
  const mouth = g.pts(UPPER_LIP)
  const lower = g.pts(LOWER_LIP)
  const open = Math.hypot(lower.x - mouth.x, lower.y - mouth.y)
  at(ctx, mouth, g.angle, () => {
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.moveTo(-0.6 * w, -0.25 * w)
    ctx.quadraticCurveTo(-0.68 * w, 0.85 * w, 0, 1.08 * w)
    ctx.quadraticCurveTo(0.68 * w, 0.85 * w, 0.6 * w, -0.25 * w)
    ctx.quadraticCurveTo(0.3 * w, open + 0.1 * w, 0, open + 0.12 * w)
    ctx.quadraticCurveTo(-0.3 * w, open + 0.1 * w, -0.6 * w, -0.25 * w)
    ctx.fill()
    // curls around the edge, plus a soft inner layer for depth
    for (let i = 0; i <= 14; i++) {
      const a = Math.PI * (i / 14)
      circle(ctx, Math.cos(a) * 0.56 * w, 0.28 * w + Math.sin(a) * 0.7 * w, 0.14 * w, i % 2 ? '#fafafa' : '#ededed')
    }
    for (let i = 1; i < 6; i++) {
      const a = Math.PI * (i / 6)
      circle(ctx, Math.cos(a) * 0.3 * w, 0.45 * w + Math.sin(a) * 0.35 * w, 0.12 * w, '#f4f4f4')
    }
    // moustache
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.ellipse(s * 0.17 * w, -0.06 * w, 0.2 * w, 0.085 * w, s * -0.25, 0, Math.PI * 2)
      ctx.fillStyle = '#f7f7f7'
      ctx.fill()
    }
  })
}

function rosyCheeks(ctx: Ctx, g: FaceGeom, alpha = 0.45) {
  for (const i of [CHEEKBONE_L, CHEEKBONE_R]) {
    const p = g.pts(i)
    glow(ctx, p.x, p.y + g.w * 0.03, g.w * 0.17, `rgba(255,90,120,${alpha})`)
  }
}

function mrsClaus(ctx: Ctx, g: FaceGeom) {
  const w = g.w
  const anchor = up(g.pts(FOREHEAD), g.angle, w * 0.1)
  at(ctx, anchor, g.angle, () => {
    // bonnet-style cap
    ctx.beginPath()
    ctx.ellipse(0, -0.12 * w, 0.62 * w, 0.42 * w, 0, Math.PI, 0)
    ctx.fillStyle = linear(ctx, 0, -0.5 * w, 0, 0, [[0, '#a10d24'], [1, '#d81f3a']])
    ctx.fill()
    // frilly trim
    for (let i = 0; i <= 12; i++) circle(ctx, -0.66 * w + (1.32 * w * i) / 12, -0.08 * w, 0.075 * w, '#ffffff')
    star(ctx, 0.35 * w, -0.38 * w, 0.09 * w, '#d4af37')
  })
  // round gold glasses
  const l = mid(g.pts(EYE_L_OUT), g.pts(EYE_L_IN))
  const r = mid(g.pts(EYE_R_OUT), g.pts(EYE_R_IN))
  ctx.save()
  ctx.strokeStyle = '#c9a227'
  ctx.lineWidth = w * 0.025
  for (const p of [l, r]) {
    ctx.beginPath(); ctx.arc(p.x, p.y, w * 0.13, 0, Math.PI * 2); ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(l.x + (r.x - l.x) * 0.3, l.y + (r.y - l.y) * 0.3)
  ctx.lineTo(l.x + (r.x - l.x) * 0.7, l.y + (r.y - l.y) * 0.7)
  ctx.stroke()
  ctx.restore()
  rosyCheeks(ctx, g)
}

function mid(a: P, b: P): P {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function elf(ctx: Ctx, g: FaceGeom, skin: string) {
  const w = g.w
  // pointy ears (drawn first so the face edge overlaps nothing important)
  for (const [i, side] of [[CHEEK_L, -1], [CHEEK_R, 1]] as const) {
    const p = up(g.pts(i), g.angle, w * 0.12)
    at(ctx, p, g.angle, () => {
      ctx.beginPath()
      ctx.moveTo(0, -0.12 * w)
      ctx.quadraticCurveTo(side * 0.25 * w, -0.25 * w, side * 0.42 * w, -0.42 * w)
      ctx.quadraticCurveTo(side * 0.3 * w, 0.05 * w, 0, 0.14 * w)
      ctx.closePath()
      ctx.fillStyle = skin
      ctx.fill()
      ctx.strokeStyle = 'rgba(120,60,40,0.35)'
      ctx.lineWidth = w * 0.015
      ctx.stroke()
    })
  }
  const anchor = up(g.pts(FOREHEAD), g.angle, w * 0.12)
  at(ctx, anchor, g.angle, () => {
    ctx.beginPath()
    ctx.moveTo(-0.6 * w, 0)
    ctx.quadraticCurveTo(-0.2 * w, -0.6 * w, 0.2 * w, -1.25 * w)
    ctx.quadraticCurveTo(0.3 * w, -0.6 * w, 0.6 * w, 0)
    ctx.closePath()
    ctx.fillStyle = linear(ctx, -0.6 * w, 0, 0.6 * w, -1 * w, [[0, '#1d7a3e'], [1, '#0f4a25']])
    ctx.fill()
    // striped band
    ctx.save()
    ctx.beginPath(); ctx.rect(-0.66 * w, -0.13 * w, 1.32 * w, 0.26 * w); ctx.clip()
    for (let i = -8; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#c8102e' : '#ffffff'
      ctx.beginPath()
      ctx.moveTo(i * 0.12 * w, -0.13 * w)
      ctx.lineTo((i + 1) * 0.12 * w, -0.13 * w)
      ctx.lineTo((i + 1) * 0.12 * w + 0.1 * w, 0.13 * w)
      ctx.lineTo(i * 0.12 * w + 0.1 * w, 0.13 * w)
      ctx.fill()
    }
    ctx.restore()
    circle(ctx, 0.2 * w, -1.27 * w, 0.09 * w, '#d4af37')
    circle(ctx, 0.18 * w, -1.3 * w, 0.03 * w, '#fff6c2')
  })
  rosyCheeks(ctx, g, 0.3)
}

function reindeer(ctx: Ctx, g: FaceGeom, t: number) {
  const w = g.w
  const anchor = up(g.pts(FOREHEAD), g.angle, w * 0.05)
  at(ctx, anchor, g.angle, () => {
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const s of [-1, 1]) {
      // ears
      ctx.save()
      ctx.translate(s * 0.48 * w, 0.02 * w)
      ctx.rotate(s * 1.0)
      ctx.beginPath(); ctx.ellipse(0, -0.12 * w, 0.09 * w, 0.2 * w, 0, 0, Math.PI * 2)
      ctx.fillStyle = '#8b5a2b'; ctx.fill()
      ctx.beginPath(); ctx.ellipse(0, -0.12 * w, 0.045 * w, 0.13 * w, 0, 0, Math.PI * 2)
      ctx.fillStyle = '#f2b8a0'; ctx.fill()
      ctx.restore()
      // antlers
      ctx.strokeStyle = '#6b3f1d'
      ctx.lineWidth = 0.075 * w
      const bx = s * 0.25 * w
      ctx.beginPath()
      ctx.moveTo(bx, -0.05 * w)
      ctx.quadraticCurveTo(bx + s * 0.05 * w, -0.5 * w, bx + s * 0.32 * w, -0.85 * w)
      ctx.stroke()
      ctx.lineWidth = 0.055 * w
      const branches: [number, number, number, number][] = [
        [0.06, -0.35, -0.12, -0.6],
        [0.15, -0.6, 0.05, -0.92],
        [0.22, -0.7, 0.48, -0.78],
      ]
      for (const [x0, y0, x1, y1] of branches) {
        ctx.beginPath()
        ctx.moveTo(bx + s * x0 * w, y0 * w)
        ctx.lineTo(bx + s * x1 * w, y1 * w)
        ctx.stroke()
      }
    }
  })
  const nose = g.pts(NOSE_TIP)
  const pulse = 0.75 + 0.25 * Math.sin(ph(t, 4))
  glow(ctx, nose.x, nose.y, w * 0.3, 'rgba(255,40,40,0.55)', pulse)
  circle(ctx, nose.x, nose.y, w * 0.11, radial(ctx, nose.x - w * 0.03, nose.y - w * 0.03, 0, w * 0.12, [[0, '#ff7a7a'], [0.5, '#e01b1b'], [1, '#9c0b0b']]))
  circle(ctx, nose.x - w * 0.035, nose.y - w * 0.04, w * 0.025, 'rgba(255,255,255,0.8)')
}

function animeExtras(ctx: Ctx, g: FaceGeom, t: number) {
  rosyCheeks(ctx, g, 0.55)
  for (const [i, s] of [[EYE_L_OUT, -1], [EYE_R_OUT, 1]] as const) {
    const p = g.pts(i)
    const tw = 0.6 + 0.4 * Math.sin(ph(t, 5) + s)
    star(ctx, p.x + s * g.w * 0.12, p.y - g.w * 0.16, g.w * 0.06 * tw, '#fffbe0', 4, 0.35)
  }
  // blush lines
  ctx.save()
  ctx.strokeStyle = 'rgba(230,80,110,0.6)'
  ctx.lineWidth = g.w * 0.012
  for (const i of [CHEEKBONE_L, CHEEKBONE_R]) {
    const p = g.pts(i)
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath()
      ctx.moveTo(p.x + k * g.w * 0.05, p.y)
      ctx.lineTo(p.x + k * g.w * 0.05 - g.w * 0.025, p.y + g.w * 0.05)
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** Average colour of a small patch on the raw frame, for skin-tone matched ears. */
export function sampleSkin(raw: HTMLCanvasElement, lm: Landmarks): string {
  try {
    const p = lm[CHEEKBONE_L]
    const x = Math.round(p.x * raw.width)
    const y = Math.round(p.y * raw.height)
    const d = raw.getContext('2d', { willReadFrequently: true })!.getImageData(Math.max(0, x - 2), Math.max(0, y - 2), 4, 4).data
    let r = 0, g = 0, b = 0
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2] }
    const n = d.length / 4
    return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`
  } catch {
    return '#f1c27d'
  }
}

export function drawFaceAccessories(
  ctx: Ctx,
  g: FaceGeom,
  character: FaceCharacter,
  style: FaceStyle,
  t: number,
  skin: string,
  facePatch: FacePatch | null,
) {
  if (character === 'custom' && facePatch) drawFacePatch(ctx, g, facePatch)
  if (style === 'anime') animeExtras(ctx, g, t)
  switch (character) {
    case 'santa':
      beard(ctx, g)
      santaHat(ctx, g)
      rosyCheeks(ctx, g, 0.35)
      break
    case 'mrsclaus':
      mrsClaus(ctx, g)
      break
    case 'elf':
      elf(ctx, g, skin)
      break
    case 'reindeer':
      reindeer(ctx, g, t)
      break
  }
}

// ---------------------------------------------------------------- client-side face swap

export interface FacePatch {
  canvas: HTMLCanvasElement
}

const patchCache = new Map<string, FacePatch | 'pending' | 'failed'>()

/** Builds (asynchronously, once per URL) an upright, feathered face patch from a reference photo. */
export function getFacePatch(url: string | null): FacePatch | null {
  if (!url) return null
  const hit = patchCache.get(url)
  if (hit === 'pending' || hit === 'failed') return null
  if (hit) return hit
  patchCache.set(url, 'pending')
  const img = new Image()
  img.onload = () => {
    const lm = detectFaces(img, true)[0]
    if (!lm) {
      patchCache.delete(url) // retry later (models may not be loaded yet)
      return
    }
    patchCache.set(url, buildPatch(img, lm))
  }
  img.onerror = () => patchCache.set(url, 'failed')
  img.src = url
  return null
}

function buildPatch(img: HTMLImageElement, lm: Landmarks): FacePatch {
  const rect = { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight }
  const g = faceGeom(lm, rect, false)
  const pw = 256
  const ph = Math.round(pw * (g.h / g.w) * 1.1)
  const c = document.createElement('canvas')
  c.width = pw
  c.height = ph
  const ctx = c.getContext('2d')!
  const s = pw / (g.w * 1.0)
  ctx.translate(pw / 2, ph / 2)
  ctx.scale(s, s)
  ctx.rotate(-g.angle)
  ctx.translate(-g.center.x, -g.center.y)
  ctx.drawImage(img, 0, 0)
  // feathered ellipse alpha
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.translate(pw / 2, ph / 2)
  ctx.scale(1, ph / pw)
  const grad = ctx.createRadialGradient(0, 0, pw * 0.3, 0, 0, pw * 0.5)
  grad.addColorStop(0, 'rgba(0,0,0,1)')
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = grad
  ctx.fillRect(-pw / 2, -pw / 2, pw, pw)
  return { canvas: c }
}

function drawFacePatch(ctx: Ctx, g: FaceGeom, patch: FacePatch) {
  const pw = g.w * 1.0
  const ph = pw * (patch.canvas.height / patch.canvas.width)
  at(ctx, g.center, g.angle, () => {
    ctx.globalAlpha = 0.97
    ctx.drawImage(patch.canvas, -pw / 2, -ph / 2, pw, ph)
  })
}
