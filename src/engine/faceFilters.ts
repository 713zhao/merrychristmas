// AR holiday accessories drawn on detected faces, plus a quick client-side
// "face swap" that pastes a feathered face patch from a reference photo.

import type { FaceCharacter, FaceStyle } from '../types'
import { circle, coin, glow, heartPath, linear, ph, radial, roundRect, star, type Ctx } from './draw'
import { theme } from './theme'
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
    case 'partyhat':
      partyHat(ctx, g, t)
      break
    case 'glasses':
      partyGlasses(ctx, g, t)
      break
    case 'tiara':
      tiara(ctx, g, t)
      break
    case 'fortune':
      fortuneCap(ctx, g, t)
      rosyCheeks(ctx, g, 0.3)
      break
    case 'zodiac':
      zodiacProps(ctx, g, t)
      break
    case 'hearts':
      heartBopper(ctx, g, t)
      break
    case 'bunny':
      bunny(ctx, g, t)
      break
    case 'witch':
      witchHat(ctx, g, t)
      break
  }
}

// ---------------------------------------------------------------- festival props

function partyHat(ctx: Ctx, g: FaceGeom, t: number) {
  const w = g.w
  const cols = theme().colors.length > 2 ? theme().colors : ['#ff6b9a', '#ffd84d', '#6bd4ff']
  const anchor = up(g.pts(FOREHEAD), g.angle, w * 0.08)
  at(ctx, anchor, g.angle + 0.12, () => {
    const bw = 0.42 * w, hh = 1.05 * w
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(-bw, 0)
    ctx.lineTo(0, -hh)
    ctx.lineTo(bw, 0)
    ctx.quadraticCurveTo(0, 0.12 * w, -bw, 0)
    ctx.closePath()
    ctx.fillStyle = linear(ctx, -bw, 0, bw, 0, [[0, cols[0]], [0.55, cols[0]], [1, '#00000033']])
    ctx.fill()
    ctx.clip()
    // diagonal stripes
    ctx.fillStyle = cols[1]
    for (let k = -3; k < 6; k++) {
      ctx.beginPath()
      const y0 = -k * 0.22 * w
      ctx.moveTo(-bw, y0); ctx.lineTo(bw, y0 - 0.3 * w); ctx.lineTo(bw, y0 - 0.38 * w); ctx.lineTo(-bw, y0 - 0.08 * w)
      ctx.fill()
    }
    for (let k = 0; k < 7; k++) circle(ctx, Math.sin(k * 2.3) * bw * 0.5, -hh * (0.15 + k * 0.11), 0.03 * w, cols[2 % cols.length])
    ctx.restore()
    // shading
    ctx.beginPath(); ctx.moveTo(-bw, 0); ctx.lineTo(0, -hh); ctx.lineTo(-bw * 0.35, 0); ctx.closePath()
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill()
    // fringe band + pom-pom
    for (let i = 0; i <= 10; i++) circle(ctx, -bw + (2 * bw * i) / 10, 0.02 * w, 0.06 * w, i % 2 ? cols[1] : '#ffffff')
    const bob = Math.sin(ph(t, 5)) * 0.02 * w
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2
      ctx.strokeStyle = cols[k % cols.length]
      ctx.lineWidth = 0.035 * w
      ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(0, -hh + bob); ctx.lineTo(Math.cos(a) * 0.14 * w, -hh + bob + Math.sin(a) * 0.14 * w); ctx.stroke()
    }
    circle(ctx, 0, -hh + bob, 0.06 * w, '#ffffff')
  })
}

function partyGlasses(ctx: Ctx, g: FaceGeom, t: number) {
  const w = g.w
  const th = theme()
  const l = mid(g.pts(EYE_L_OUT), g.pts(EYE_L_IN))
  const r = mid(g.pts(EYE_R_OUT), g.pts(EYE_R_IN))
  const c = mid(l, r)
  const half = Math.hypot(r.x - l.x, r.y - l.y) / 2
  const shape = th.id === 'valentine' || th.id === 'mothers' ? 'heart' : th.id === 'newyear' ? 'round' : 'star'
  const frame = shape === 'heart' ? '#ff3d7f' : th.id === 'fathers' ? '#1f2937' : '#e5b53a'
  at(ctx, c, g.angle, () => {
    const lr = w * 0.2
    for (const sx of [-1, 1]) {
      const x = sx * half
      ctx.save()
      if (shape === 'heart') heartPath(ctx, x, -0.01 * w, lr * 2.3)
      else if (shape === 'star') {
        ctx.beginPath()
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 ? lr * 0.62 : lr * 1.18
          const a = (i * Math.PI) / 5 - Math.PI / 2
          ctx.lineTo(x + Math.cos(a) * rad, Math.sin(a) * rad)
        }
        ctx.closePath()
      } else { ctx.beginPath(); ctx.arc(x, 0, lr, 0, Math.PI * 2) }
      ctx.fillStyle = shape === 'heart' ? 'rgba(255,80,140,0.35)' : th.id === 'fathers' ? 'rgba(20,20,30,0.7)' : 'rgba(255,215,120,0.22)'
      ctx.fill()
      ctx.lineWidth = w * 0.06
      ctx.strokeStyle = frame
      ctx.stroke()
      ctx.lineWidth = w * 0.02
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'
      ctx.stroke()
      ctx.restore()
    }
    ctx.strokeStyle = frame
    ctx.lineWidth = w * 0.05
    ctx.beginPath(); ctx.moveTo(-half + w * 0.18, -0.03 * w); ctx.quadraticCurveTo(0, -0.1 * w, half - w * 0.18, -0.03 * w); ctx.stroke()
    if (th.id === 'newyear') {
      // the year across the top of the frames, novelty-glasses style
      ctx.font = `700 ${w * 0.34}px "Cinzel Decorative", Georgia, serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      ctx.lineWidth = w * 0.05
      ctx.strokeStyle = '#6b4a0e'
      ctx.strokeText(String(th.year), 0, -lr * 1.05)
      ctx.fillStyle = linear(ctx, 0, -lr * 1.6, 0, -lr, [[0, '#fff3c0'], [0.5, '#f2c14e'], [1, '#b8860b']])
      ctx.fillText(String(th.year), 0, -lr * 1.05)
      const tw = Math.sin(ph(t, 3.5)) * 0.5 + 0.5
      star(ctx, half * 0.9, -lr * 1.7, w * 0.06 * (0.4 + tw), '#ffffff', 4, 0.3)
    }
  })
}

function tiara(ctx: Ctx, g: FaceGeom, t: number) {
  const w = g.w
  const anchor = up(g.pts(FOREHEAD), g.angle, w * 0.1)
  at(ctx, anchor, g.angle, () => {
    const bw = 0.5 * w
    ctx.beginPath()
    ctx.moveTo(-bw, 0)
    const peaks = 7
    for (let i = 0; i <= peaks * 2; i++) {
      const x = -bw + (2 * bw * i) / (peaks * 2)
      const k = 1 - Math.abs(i - peaks) / peaks
      const hgt = i % 2 ? 0.1 * w : (0.14 + k * 0.28) * w
      ctx.lineTo(x, -hgt)
    }
    ctx.lineTo(bw, 0)
    ctx.quadraticCurveTo(0, 0.08 * w, -bw, 0)
    ctx.closePath()
    ctx.fillStyle = linear(ctx, 0, -0.45 * w, 0, 0.05 * w, [[0, '#fff6cf'], [0.4, '#f2c14e'], [1, '#a8730f']])
    ctx.fill()
    ctx.strokeStyle = '#8a5c08'
    ctx.lineWidth = w * 0.012
    ctx.stroke()
    const gems = ['#ff4d8d', '#4dc3ff', '#ff4d8d']
    gems.forEach((c, i) => {
      const x = (i - 1) * 0.3 * w
      const y = i === 1 ? -0.2 * w : -0.09 * w
      circle(ctx, x, y, i === 1 ? 0.07 * w : 0.045 * w, radial(ctx, x - 0.015 * w, y - 0.015 * w, 0, 0.07 * w, [[0, '#ffffff'], [0.4, c], [1, '#00000088']]))
    })
    for (let i = 0; i < 3; i++) {
      const tw = Math.max(0, Math.sin(ph(t, 3) + i * 2.1))
      star(ctx, (-0.4 + i * 0.4) * w, (-0.3 - (i % 2) * 0.12) * w, 0.07 * w * tw, '#ffffff', 4, 0.3)
    }
  })
}

function fortuneCap(ctx: Ctx, g: FaceGeom, t: number) {
  const w = g.w
  const anchor = up(g.pts(FOREHEAD), g.angle, w * 0.1)
  at(ctx, anchor, g.angle, () => {
    // round silk skullcap with a gold band, a red knot on top and a lucky coin in front
    ctx.beginPath()
    ctx.ellipse(0, 0, 0.6 * w, 0.52 * w, 0, Math.PI, 0)
    ctx.closePath()
    ctx.fillStyle = radial(ctx, -0.2 * w, -0.35 * w, 0.05 * w, 0.75 * w, [[0, '#ff5a4a'], [0.55, '#c8101e'], [1, '#6e0710']])
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,200,90,0.6)'
    ctx.lineWidth = w * 0.015
    for (const k of [-0.5, 0, 0.5]) {
      ctx.beginPath(); ctx.ellipse(0, 0, Math.abs(k) * 0.6 * w + 0.001, 0.52 * w, 0, Math.PI, 0); ctx.stroke()
    }
    ctx.fillStyle = linear(ctx, 0, -0.1 * w, 0, 0.04 * w, [[0, '#ffe28a'], [1, '#b8860b']])
    roundRect(ctx, -0.62 * w, -0.1 * w, 1.24 * w, 0.14 * w, 0.05 * w)
    ctx.fill()
    const bob = Math.sin(ph(t, 4)) * 0.015 * w
    circle(ctx, 0, -0.55 * w + bob, 0.09 * w, radial(ctx, -0.03 * w, -0.58 * w, 0, 0.1 * w, [[0, '#ff8a7a'], [1, '#b00d18']]))
    coin(ctx, 0, -0.2 * w, 0.13 * w)
  })
}

function zodiacProps(ctx: Ctx, g: FaceGeom, t: number) {
  const w = g.w
  const z = theme().zodiac?.en ?? 'Goat'
  const anchor = up(g.pts(FOREHEAD), g.angle, w * 0.02)
  at(ctx, anchor, g.angle, () => {
    ctx.lineCap = 'round'
    for (const s of [-1, 1]) {
      if (z === 'Goat' || z === 'Ox') {
        // curled horns
        ctx.strokeStyle = linear(ctx, s * 0.2 * w, 0, s * 0.7 * w, -0.4 * w, [[0, '#f5ead0'], [1, '#b79b6b']])
        ctx.lineWidth = 0.11 * w
        ctx.beginPath()
        ctx.moveTo(s * 0.22 * w, -0.05 * w)
        ctx.bezierCurveTo(s * 0.3 * w, -0.5 * w, s * 0.85 * w, -0.45 * w, s * 0.75 * w, -0.08 * w)
        ctx.quadraticCurveTo(s * 0.68 * w, 0.12 * w, s * 0.52 * w, 0.02 * w)
        ctx.stroke()
        ctx.strokeStyle = 'rgba(120,90,50,0.45)'
        ctx.lineWidth = 0.02 * w
        for (let k = 0; k < 5; k++) {
          const a = 0.2 + k * 0.17
          ctx.beginPath(); ctx.arc(s * 0.52 * w, -0.22 * w, (0.12 + k * 0.03) * w, -Math.PI * a - 0.3, -Math.PI * a + 0.3); ctx.stroke()
        }
        // floppy ears
        ctx.save()
        ctx.translate(s * 0.55 * w, 0.12 * w)
        ctx.rotate(s * 1.3)
        ctx.beginPath(); ctx.ellipse(0, 0, 0.08 * w, 0.2 * w, 0, 0, Math.PI * 2)
        ctx.fillStyle = '#f3e9da'; ctx.fill()
        ctx.beginPath(); ctx.ellipse(0, 0, 0.04 * w, 0.13 * w, 0, 0, Math.PI * 2)
        ctx.fillStyle = '#f5b8b0'; ctx.fill()
        ctx.restore()
      } else if (z === 'Rabbit') {
        bunnyEar(ctx, s, w, t)
      } else if (z === 'Dragon') {
        ctx.strokeStyle = '#e5b53a'
        ctx.lineWidth = 0.08 * w
        ctx.beginPath(); ctx.moveTo(s * 0.25 * w, -0.05 * w); ctx.quadraticCurveTo(s * 0.35 * w, -0.5 * w, s * 0.55 * w, -0.75 * w); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(s * 0.33 * w, -0.35 * w); ctx.lineTo(s * 0.55 * w, -0.4 * w); ctx.stroke()
      } else {
        // round animal ears in the zodiac's colour
        const col = z === 'Tiger' ? '#f59e0b' : z === 'Pig' ? '#f9a8d4' : z === 'Rat' ? '#9ca3af' : '#a16207'
        circle(ctx, s * 0.45 * w, -0.25 * w, 0.18 * w, col)
        circle(ctx, s * 0.45 * w, -0.25 * w, 0.1 * w, '#fbcfe8')
      }
    }
  })
}

function bunnyEar(ctx: Ctx, s: number, w: number, t: number) {
  ctx.save()
  ctx.translate(s * 0.25 * w, -0.05 * w)
  ctx.rotate(s * (0.18 + Math.sin(ph(t, 2.2) + s) * 0.06))
  ctx.beginPath(); ctx.ellipse(0, -0.42 * w, 0.14 * w, 0.42 * w, 0, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'; ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 0.015 * w; ctx.stroke()
  ctx.beginPath(); ctx.ellipse(0, -0.4 * w, 0.07 * w, 0.32 * w, 0, 0, Math.PI * 2)
  ctx.fillStyle = '#ffb6c8'; ctx.fill()
  ctx.restore()
}

function bunny(ctx: Ctx, g: FaceGeom, t: number) {
  const w = g.w
  const anchor = up(g.pts(FOREHEAD), g.angle, w * 0.06)
  at(ctx, anchor, g.angle, () => {
    ctx.strokeStyle = '#ffb6c8'
    ctx.lineWidth = 0.05 * w
    ctx.beginPath(); ctx.ellipse(0, 0.12 * w, 0.58 * w, 0.2 * w, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke()
    for (const s of [-1, 1]) bunnyEar(ctx, s, w, t)
  })
  const nose = g.pts(NOSE_TIP)
  circle(ctx, nose.x, nose.y, w * 0.05, '#ff8fab')
  rosyCheeks(ctx, g, 0.3)
}

function heartBopper(ctx: Ctx, g: FaceGeom, t: number) {
  const w = g.w
  const anchor = up(g.pts(FOREHEAD), g.angle, w * 0.06)
  at(ctx, anchor, g.angle, () => {
    ctx.strokeStyle = '#d6336c'
    ctx.lineWidth = 0.05 * w
    ctx.beginPath(); ctx.ellipse(0, 0.12 * w, 0.58 * w, 0.2 * w, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke()
    for (const s of [-1, 1]) {
      const sway = Math.sin(ph(t, 3.2) + s) * 0.06 * w
      const tip = { x: s * 0.45 * w + sway, y: -0.62 * w }
      ctx.strokeStyle = '#444'
      ctx.lineWidth = 0.02 * w
      ctx.beginPath(); ctx.moveTo(s * 0.3 * w, -0.08 * w); ctx.quadraticCurveTo(s * 0.32 * w, -0.4 * w, tip.x, tip.y); ctx.stroke()
      heartPath(ctx, tip.x, tip.y - 0.05 * w, 0.32 * w)
      ctx.fillStyle = linear(ctx, tip.x, tip.y - 0.2 * w, tip.x, tip.y + 0.1 * w, [[0, '#ff8fb1'], [1, '#e8204a']])
      ctx.fill()
    }
  })
  rosyCheeks(ctx, g, 0.4)
}

function witchHat(ctx: Ctx, g: FaceGeom, t: number) {
  const w = g.w
  const anchor = up(g.pts(FOREHEAD), g.angle, w * 0.1)
  at(ctx, anchor, g.angle - 0.08, () => {
    // brim
    ctx.beginPath(); ctx.ellipse(0, 0, 0.95 * w, 0.2 * w, 0, 0, Math.PI * 2)
    ctx.fillStyle = '#1f1530'; ctx.fill()
    // crooked cone
    ctx.beginPath()
    ctx.moveTo(-0.45 * w, -0.02 * w)
    ctx.quadraticCurveTo(-0.3 * w, -0.7 * w, 0.1 * w, -1.05 * w)
    ctx.quadraticCurveTo(0.35 * w, -1.25 * w, 0.62 * w, -1.08 * w)
    ctx.quadraticCurveTo(0.3 * w, -0.95 * w, 0.28 * w, -0.65 * w)
    ctx.quadraticCurveTo(0.42 * w, -0.3 * w, 0.45 * w, -0.02 * w)
    ctx.closePath()
    ctx.fillStyle = linear(ctx, -0.45 * w, 0, 0.45 * w, -0.8 * w, [[0, '#2d1b4e'], [1, '#120a20']])
    ctx.fill()
    // band + buckle
    ctx.fillStyle = '#8b3fd9'
    ctx.beginPath(); ctx.moveTo(-0.45 * w, -0.02 * w); ctx.lineTo(0.45 * w, -0.02 * w); ctx.lineTo(0.42 * w, -0.17 * w); ctx.lineTo(-0.41 * w, -0.17 * w); ctx.closePath(); ctx.fill()
    ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 0.03 * w
    ctx.strokeRect(-0.1 * w, -0.16 * w, 0.2 * w, 0.13 * w)
    const tw = Math.max(0, Math.sin(ph(t, 2.6)))
    star(ctx, 0.2 * w, -0.6 * w, 0.06 * w * (0.5 + tw), '#ffd36b', 5, 0.45)
  })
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
