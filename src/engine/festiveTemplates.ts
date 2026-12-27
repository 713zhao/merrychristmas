// Festival scene engines: New Year (Midnight Countdown, Party Photo Booth) and
// Lunar New Year (Lantern Night, Red Envelope Surprise). Like every template they
// are pure functions of the inputs and time, so preview, PNG, GIF and video match.

import type { FaceCharacter } from '../types'
import { circle, coin, glow, lantern, linear, loopSeconds, mulberry32, ph, radial, roundRect, star, type Ctx } from './draw'
import type { Rect } from './faceFilters'
import { drawGrade, drawTitle, titleLayout } from './cinema'
import { drawParticle, drawSnow } from './overlays'
import { theme } from './theme'
import {
  clamp01,
  drawBackground,
  drawOverlays,
  drawPlaceholder,
  drawSubjectAt,
  easeInOut,
  easeOutBack,
  lerp,
  placeSubject,
  scratchCanvas,
  unit,
  type RenderInputs,
  type RenderSettings,
  type Timeline,
} from './layers'

// ================================================================ timelines

/** voice starts at `at`; video lasts until the voice ends plus an outro */
function withVoice(at: number, voiceDur: number, finaleAt: number, minDur = 10): Timeline {
  const duration = Math.min(32, Math.max(minDur, voiceDur > 0 ? at + voiceDur + 2.6 : minDur))
  return { duration, voiceDelay: voiceDur > 0 ? at : 0, beats: [finaleAt, duration - 2.4], finaleAt, swellAt: null }
}

export const COUNTDOWN_MIDNIGHT = 3.6
export const countdownTimeline = (v: number) => withVoice(COUNTDOWN_MIDNIGHT + 0.9, v, COUNTDOWN_MIDNIGHT)
const BOOTH_SHOTS = [0.6, 1.7, 2.8]
const BOOTH_PRINT = 3.8
export const photoboothTimeline = (v: number) => withVoice(BOOTH_PRINT + 0.2, v, BOOTH_PRINT)
const DOORS = 1.7
export const lanternTimeline = (v: number) => withVoice(DOORS + 0.9, v, DOORS)
const ENVELOPE_OPEN = 1.1
const CARD_OUT = 2.6
export const hongbaoTimeline = (v: number) => withVoice(CARD_OUT + 0.3, v, ENVELOPE_OPEN + 0.4)

/** Bottom of the gold title block (0 when the title sits at the bottom or is empty). */
function titleBottom(ctx: Ctx, W: number, H: number, s: RenderSettings) {
  if (s.text.position !== 'top' || (!s.text.title.trim() && !s.text.subtitle.trim())) return H * 0.03
  return titleLayout(ctx, W, H, s).bottom
}

/** local time: exports run once, the idle preview loops, a GIF / still shows the finished scene */
function clock(inp: RenderInputs, tl: Timeline, settled: number) {
  const loop = loopSeconds()
  if (inp.still) return { lt: settled + 1.5, loop: 0, settledOnly: true }
  if (loop) return { lt: settled + 1.5 + inp.t, loop, settledOnly: true }
  return { lt: inp.timeline ? inp.t : inp.t % tl.duration, loop: 0, settledOnly: false }
}

// ================================================================ shared effects

const blurCache = new Map<string, HTMLCanvasElement>()
/** The background, blurred and dimmed (cached: blurring every frame is too slow on phones). */
function softBackground(inp: RenderInputs, W: number, H: number, blur: number, bright: number): HTMLCanvasElement {
  const src = inp.bg.kind === 'image' ? inp.bg.img?.src ?? 'none' : `scene:${inp.bg.id}`
  const key = `${src}|${W}x${H}|${blur}|${bright}`
  let c = blurCache.get(key)
  if (c) return c
  c = document.createElement('canvas')
  c.width = Math.round(W)
  c.height = Math.round(H)
  const g = c.getContext('2d')!
  const raw = document.createElement('canvas')
  raw.width = c.width
  raw.height = c.height
  drawBackground(raw.getContext('2d')!, W, H, inp.bg, 0)
  g.filter = `blur(${blur}px) brightness(${bright})`
  g.drawImage(raw, -blur * 2, -blur * 2, W + blur * 4, H + blur * 4)
  g.filter = 'none'
  if (inp.bg.kind === 'image' && !(inp.bg.img?.complete && inp.bg.img.naturalWidth)) return c // don't cache a blank
  if (blurCache.size > 12) blurCache.clear()
  blurCache.set(key, c)
  return c
}

/** Zooms the frame around its centre (slow push-ins). */
function zoomed(ctx: Ctx, W: number, H: number, z: number, cy = 0.5) {
  ctx.translate(W / 2, H * cy)
  ctx.scale(z, z)
  ctx.translate(-W / 2, -H * cy)
}

interface BurstOpts {
  n: number
  seed: number
  /** launch direction (radians, 0 = right, -π/2 = up) and cone half-angle */
  angle: number
  spread: number
  speed: number
  gravity: number
  life: number
  size: number
  kind: 'confetti' | 'coins' | 'spark' | 'paper'
}

/** A one-shot particle burst from (x, y), `age` seconds after it fired. */
function burst(ctx: Ctx, x: number, y: number, age: number, o: BurstOpts, u: number) {
  if (age < 0 || age > o.life) return
  const rnd = mulberry32(o.seed)
  const cols = theme().colors
  ctx.save()
  for (let i = 0; i < o.n; i++) {
    const a = o.angle + (rnd() * 2 - 1) * o.spread
    const sp = o.speed * (0.45 + rnd() * 0.75)
    const drag = o.kind === 'confetti' || o.kind === 'paper' ? 1.8 : 0.9
    const k = (1 - Math.exp(-drag * age)) / drag
    const px = x + Math.cos(a) * sp * k
    const py = y + Math.sin(a) * sp * k + 0.5 * o.gravity * age * age * (o.kind === 'confetti' || o.kind === 'paper' ? 0.45 : 1)
    const fade = 1 - clamp01((age - o.life * 0.7) / (o.life * 0.3))
    const spin = rnd() * 6 + age * (4 + rnd() * 8) * (i % 2 ? 1 : -1)
    const flip = Math.cos(age * (6 + rnd() * 8) + i)
    const size = o.size * u * (0.7 + rnd() * 0.6)
    ctx.globalAlpha = fade
    if (o.kind === 'spark') {
      ctx.globalCompositeOperation = 'lighter'
      glow(ctx, px, py, size * 2.2, i % 3 ? '#ffd36b' : '#ff7a3a', 0.8)
      circle(ctx, px, py, size * 0.35, '#fff6d8')
      ctx.globalCompositeOperation = 'source-over'
    } else if (o.kind === 'coins') {
      if (i % 4 === 0) ingot(ctx, px, py, size * 1.1, spin * 0.2)
      else coin(ctx, px, py, size * 0.55, Math.max(0.15, Math.abs(flip)))
    } else if (o.kind === 'paper') {
      drawParticle(ctx, 'confetti', px, py, size, spin, flip, i % 4 ? '#d4141c' : '#ffd36b', i + 1)
    } else drawParticle(ctx, 'confetti', px, py, size, spin, flip, cols[i % cols.length], i)
  }
  ctx.restore()
}

/** Gold ingot (yuanbao). */
function ingot(ctx: Ctx, x: number, y: number, w: number, rot: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  const g = linear(ctx, 0, -w * 0.4, 0, w * 0.3, [[0, '#fff3b0'], [0.5, '#f2c14e'], [1, '#a8730f']])
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.moveTo(-w * 0.55, -w * 0.12)
  ctx.quadraticCurveTo(-w * 0.45, w * 0.28, 0, w * 0.28)
  ctx.quadraticCurveTo(w * 0.45, w * 0.28, w * 0.55, -w * 0.12)
  ctx.quadraticCurveTo(w * 0.3, 0, 0, 0)
  ctx.quadraticCurveTo(-w * 0.3, 0, -w * 0.55, -w * 0.12)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(0, -w * 0.05, w * 0.22, w * 0.18, 0, Math.PI, 0)
  ctx.fill()
  ctx.restore()
}

// ---------------------------------------------------------------- fireworks

interface Shell { t0: number; x: number; y: number; cols: string[]; n: number; kind: 'peony' | 'willow' | 'ring' | 'crackle'; speed: number }
const FW_COLS = [
  ['#ffd36b', '#fff1c4'],
  ['#ff4d6d', '#ffc2cc'],
  ['#6bd4ff', '#e6f8ff'],
  ['#b48cff', '#efe4ff'],
  ['#7cff9b', '#e3ffe9'],
  ['#ff9f43', '#ffe0bd'],
]
const KINDS: Shell['kind'][] = ['peony', 'willow', 'ring', 'crackle']

function shells(count: number, start: number, every: number, seed: number): Shell[] {
  const r = mulberry32(seed)
  return Array.from({ length: count }, (_, i) => ({
    t0: start + i * every + r() * every * 0.5,
    x: 0.14 + r() * 0.72,
    y: 0.1 + r() * 0.26,
    cols: FW_COLS[Math.floor(r() * FW_COLS.length)],
    n: 46 + Math.floor(r() * 30),
    kind: KINDS[Math.floor(r() * KINDS.length)],
    speed: 0.17 + r() * 0.1,
  }))
}
const SHOW = shells(40, 0, 0.55, 2027)

/** Total flash brightness (0..1) of fireworks at time t, for lighting the scene. */
function fireworkFlash(list: Shell[], t: number, loop: number) {
  let f = 0
  for (const sh of list) {
    if (loop && sh.t0 >= loop - 0.3) continue
    let age = t - sh.t0
    if (loop) age = ((age % loop) + loop) % loop
    const tau = age - 0.7
    if (tau > 0 && tau < 0.5) f += (1 - tau / 0.5) * 0.6
  }
  return Math.min(1, f)
}

function drawFireworks(ctx: Ctx, W: number, H: number, t: number, list: Shell[], loop: number, from = -Infinity) {
  const u = unit(W)
  const S = Math.min(W, H * 0.75)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const sh of list) {
    if (sh.t0 < from || (loop && sh.t0 >= loop - 0.3)) continue
    let age = t - sh.t0
    if (loop) age = ((age % loop) + loop) % loop
    if (age < 0) continue
    const bx = sh.x * W
    const by = sh.y * H
    const L = 0.7
    if (age < L) {
      // rising rocket with a sparkling tail
      const k = 1 - Math.pow(1 - age / L, 2)
      const ry = lerp(H * 1.02, by, k)
      for (let j = 0; j < 8; j++) {
        const ty = ry + j * 14 * u
        ctx.globalAlpha = (1 - j / 8) * 0.8
        circle(ctx, bx + Math.sin(j * 3 + age * 30) * 2 * u, ty, (4 - j * 0.35) * u, sh.cols[1])
      }
      continue
    }
    const tau = age - L
    const life = sh.kind === 'willow' ? 2.3 : 1.6
    if (tau > life) continue
    if (tau < 0.35) {
      ctx.globalAlpha = (1 - tau / 0.35) * 0.7
      circle(ctx, bx, by, S * 0.32, radial(ctx, bx, by, 0, S * 0.32, [[0, sh.cols[1]], [0.25, sh.cols[0] + '66'], [1, 'rgba(0,0,0,0)']]))
    }
    const rnd = mulberry32(Math.floor(sh.t0 * 1000) + 7)
    const g = (sh.kind === 'willow' ? 0.2 : 0.11) * H
    const drag = sh.kind === 'willow' ? 1.1 : 1.7
    const pos = (a: number, sp: number, tt: number) => {
      const k = (1 - Math.exp(-drag * tt)) / drag
      return { x: bx + Math.cos(a) * sp * k * S, y: by + Math.sin(a) * sp * k * S + 0.5 * g * tt * tt }
    }
    const fade = Math.pow(1 - tau / life, 1.3)
    for (let i = 0; i < sh.n; i++) {
      const a = (i / sh.n) * Math.PI * 2 + rnd() * 0.2
      const sp = sh.kind === 'ring' ? sh.speed * 1.2 : sh.speed * (0.55 + rnd() * 0.6) * 1.9
      let alpha = fade
      if (sh.kind === 'crackle' && tau > 0.6) alpha *= Math.sin(tau * 38 + i * 2.1) > 0 ? 1 : 0.15
      const p1 = pos(a, sp, tau)
      const p0 = pos(a, sp, Math.max(0, tau - (sh.kind === 'willow' ? 0.22 : 0.1)))
      ctx.globalAlpha = alpha
      ctx.strokeStyle = i % 3 ? sh.cols[0] : sh.cols[1]
      ctx.lineWidth = (sh.kind === 'willow' ? 2.2 : 3) * u
      ctx.beginPath()
      ctx.moveTo(p0.x, p0.y)
      ctx.lineTo(p1.x, p1.y)
      ctx.stroke()
      circle(ctx, p1.x, p1.y, 3.2 * u, sh.cols[1])
    }
  }
  ctx.restore()
}

/** Balloons rising at the sides of the frame. */
function drawBalloons(ctx: Ctx, W: number, H: number, t: number, alpha: number) {
  if (alpha <= 0) return
  const u = unit(W)
  const cols = theme().colors
  const r = mulberry32(99)
  ctx.save()
  ctx.globalAlpha = alpha
  for (let i = 0; i < 8; i++) {
    const side = i % 2 ? 1 : -1
    const x = W / 2 + side * W * (0.36 + r() * 0.12)
    const speed = 0.04 + r() * 0.03
    const start = r()
    // rising in videos; bobbing in place in a looping GIF
    const yk = loopSeconds() ? 0.25 + start * 0.75 + Math.sin(ph(t, 1.2) + i) * 0.02 : (((start + t * speed) % 1.3) + 1.3) % 1.3
    const y = H * (1.15 - yk)
    const bw = (70 + r() * 30) * u
    const sway = Math.sin(ph(t, 1.1) + i) * 10 * u
    const col = cols[i % cols.length]
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'
    ctx.lineWidth = 2 * u
    ctx.beginPath()
    ctx.moveTo(x + sway, y + bw * 0.62)
    ctx.quadraticCurveTo(x - sway, y + bw * 1.3, x + sway * 0.5, y + bw * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(x + sway, y, bw * 0.5, bw * 0.62, 0, 0, Math.PI * 2)
    ctx.fillStyle = radial(ctx, x + sway - bw * 0.18, y - bw * 0.22, bw * 0.05, bw * 0.7, [[0, '#ffffffcc'], [0.25, col], [1, col]])
    ctx.fill()
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.moveTo(x + sway - 8 * u, y + bw * 0.66)
    ctx.lineTo(x + sway + 8 * u, y + bw * 0.66)
    ctx.lineTo(x + sway, y + bw * 0.58)
    ctx.fill()
  }
  ctx.restore()
}

function flash(ctx: Ctx, W: number, H: number, a: number, color = '255,255,255') {
  if (a <= 0) return
  ctx.fillStyle = `rgba(${color},${Math.min(1, a)})`
  ctx.fillRect(0, 0, W, H)
}

/** Big gold metallic text, centred at (x, y). */
function goldText(ctx: Ctx, text: string, x: number, y: number, size: number, font: string, u: number, glowA = 1) {
  ctx.save()
  ctx.font = `700 ${size}px ${font}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.shadowColor = `rgba(255,180,60,${0.8 * glowA})`
  ctx.shadowBlur = 40 * u
  ctx.lineWidth = size * 0.07
  ctx.strokeStyle = '#5a3a06'
  ctx.strokeText(text, x, y)
  ctx.shadowColor = 'transparent'
  ctx.fillStyle = linear(ctx, 0, y - size * 0.5, 0, y + size * 0.45, [[0, '#fffbe6'], [0.35, '#ffe08a'], [0.6, '#d99a2b'], [1, '#fff0b8']])
  ctx.fillText(text, x, y)
  ctx.restore()
}

function subjectWithLight(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs, glowColor: string): Rect | null {
  const rect = placeSubject(W, H, s, inp)
  if (rect) drawSubjectAt(ctx, W, s, inp, rect, { glowColor, glowBlur: 34 })
  else if (inp.showPlaceholder) drawPlaceholder(ctx, W, H, s.transform)
  return rect
}

// ================================================================ 1. Midnight Countdown (New Year)

export function renderCountdown(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs, tl: Timeline): Rect | null {
  const u = unit(W)
  const M = COUNTDOWN_MIDNIGHT
  const { lt, loop, settledOnly } = clock(inp, tl, M)
  const after = lt - M
  const t = loop ? inp.t : lt
  const year = String(theme().year)

  // background: dim before midnight, lit by the fireworks after
  const fl = after > 0 ? fireworkFlash(SHOW, loop ? t : after, loop) : 0
  ctx.save()
  zoomed(ctx, W, H, settledOnly ? 1.05 : 1.12 - 0.07 * easeInOut(lt / (tl.duration || 10)))
  drawBackground(ctx, W, H, inp.bg, t)
  ctx.restore()
  const dim = after < 0 ? 0.45 : Math.max(0.08, 0.45 - after * 0.5) - fl * 0.08
  flash(ctx, W, H, dim, '6,8,24')

  // fireworks in the sky behind you
  if (after > 0) drawFireworks(ctx, W, H, loop ? t : after, SHOW, loop)

  const rect = subjectWithLight(ctx, W, H, s, inp, after > 0 ? `rgba(255,220,150,${0.5 + fl * 0.4})` : 'rgba(150,180,255,0.4)')
  // firework light spilling over you
  if (fl > 0.02) {
    ctx.save()
    ctx.globalCompositeOperation = 'soft-light'
    ctx.globalAlpha = fl * 0.6
    ctx.fillStyle = radial(ctx, W / 2, H * 0.2, 0, H * 0.9, [[0, '#fff2d0'], [1, 'rgba(255,200,120,0)']])
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }

  // confetti cannons at midnight, then a gentle confetti fall
  if (!settledOnly) {
    for (const [sx, seed] of [[-1, 11], [1, 12]] as const) {
      burst(ctx, W / 2 + sx * W * 0.5, H * 1.0, after, { n: 70, seed, angle: -Math.PI / 2 - sx * 0.55, spread: 0.35, speed: H * 1.05, gravity: H * 0.55, life: 3.4, size: 22, kind: 'confetti' }, u)
    }
  }
  if (s.effects.snow && (settledOnly || after > 0.8)) {
    ctx.save()
    ctx.globalAlpha = settledOnly ? 1 : clamp01((after - 0.8) / 1)
    drawSnow(ctx, W, H, t)
    ctx.restore()
  }
  drawGrade(ctx, W, H, t, !loop)

  // the countdown: 3 · 2 · 1
  if (after < 0) {
    const ticks = [M - 3, M - 2, M - 1]
    ctx.save()
    ctx.textAlign = 'center'
    ctx.font = `700 ${40 * u}px "Playfair Display", Georgia, serif`
    ctx.fillStyle = 'rgba(255,236,190,0.9)'
    ctx.globalAlpha = clamp01(lt / 0.4)
    ctx.fillText(`C O U N T I N G   D O W N   T O   ${year.split('').join(' ')}`, W / 2, H * 0.09)
    ctx.restore()
    ticks.forEach((ts, i) => {
      const a = lt - ts
      if (a < 0 || a >= 1) return
      const n = String(3 - i)
      const cx = W / 2, cy = H * 0.27
      const R = Math.min(W, H) * 0.2
      // timer ring sweeping round once per second
      ctx.save()
      ctx.globalAlpha = 0.9 * (1 - clamp01((a - 0.85) / 0.15))
      ctx.strokeStyle = 'rgba(255,230,170,0.25)'
      ctx.lineWidth = 10 * u
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke()
      ctx.strokeStyle = '#ffd36b'
      ctx.shadowColor = '#ffb347'
      ctx.shadowBlur = 24 * u
      ctx.lineCap = 'round'
      ctx.beginPath(); ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01(a / 0.9)); ctx.stroke()
      ctx.restore()
      const inK = easeOutBack(a / 0.3)
      const outK = clamp01((a - 0.78) / 0.22)
      const sc = (1.7 - 0.7 * inK) * (1 + outK * 0.5)
      ctx.save()
      ctx.globalAlpha = clamp01(a / 0.12) * (1 - outK)
      ctx.translate(cx, cy)
      ctx.scale(sc, sc)
      goldText(ctx, n, 0, R * 0.08, R * 1.35, '"Cinzel Decorative", Georgia, serif', u)
      ctx.restore()
    })
  } else {
    // HAPPY NEW YEAR + the year in big gold numerals
    const k = settledOnly ? 1 : easeOutBack(after / 0.6)
    const ys = Math.min(W * 0.3, H * 0.13)
    const yy = Math.max(H * 0.22, titleBottom(ctx, W, H, s) + ys * 0.62)
    ctx.save()
    ctx.translate(W / 2, yy)
    ctx.scale(k, k)
    goldText(ctx, year, 0, 0, ys, '"Cinzel Decorative", Georgia, serif', u, 0.8 + fl * 0.4)
    ctx.restore()
    const rnd = mulberry32(5)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 8; i++) {
      const tw = Math.max(0, Math.sin(ph(t, 3 + i * 0.4) + i * 2))
      star(ctx, W * (0.22 + rnd() * 0.56), yy + (rnd() - 0.5) * ys, 18 * u * tw, '#ffffff', 4, 0.2)
    }
    ctx.restore()
    drawTitle(ctx, W, H, s, settledOnly ? 99 : after - 0.2, t)
    // the midnight flash
    if (!settledOnly) flash(ctx, W, H, 1 - after / 0.35)
  }
  drawOverlays(ctx, W, H, s, t, { snow: true, lights: true, greeting: true })
  if (!settledOnly) flash(ctx, W, H, 1 - lt / 0.5, '0,0,0')
  return rect
}

// ================================================================ 2. Party Photo Booth

const BOOTH_FILTERS = ['saturate(1.15) contrast(1.05)', 'grayscale(1) contrast(1.15) brightness(1.05)', 'saturate(1.5) hue-rotate(-12deg) brightness(1.05)']

function boothPoses(s: RenderSettings): FaceCharacter[] {
  const props = (theme().props ?? []).filter((p) => p !== s.faceCharacter && p !== 'custom')
  return [s.faceCharacter, props[0] ?? 'none', props[1] ?? props[0] ?? 'none']
}

const ids = new WeakMap<object, number>()
let nextId = 1
const idOf = (o: object | null | undefined) => {
  if (!o) return 0
  let id = ids.get(o)
  if (!id) ids.set(o, (id = nextId++))
  return id
}
const boothCache = new Map<string, HTMLCanvasElement>()

/** One photo-booth print: the scene, you with prop `pose`, a look and a little tilt/zoom (cached: a print doesn't change). */
function boothFrame(s: RenderSettings, inp: RenderInputs, i: number, F: number, t: number): HTMLCanvasElement {
  const pose = boothPoses(s)[i]
  const bgKey = inp.bg.kind === 'image' ? `${inp.bg.img?.src}:${inp.bg.img?.complete}` : inp.bg.id
  const key = `${i}|${F}|${pose}|${s.faceStyle}|${idOf(inp.subject?.canvas)}|${idOf(inp.facePatch)}|${bgKey}|${inp.subject?.mirror}|${theme().id}`
  const hit = boothCache.get(key)
  if (hit) return hit
  if (boothCache.size > 9) boothCache.clear()
  const c = document.createElement('canvas')
  c.width = F
  c.height = F
  boothCache.set(key, c)
  const g = c.getContext('2d')!
  const subj = inp.subject
  g.save()
  g.filter = BOOTH_FILTERS[i]
  drawBackground(g, F, F, inp.bg, t)
  g.filter = 'none'
  if (subj) {
    const zoom = [1.25, 1.42, 1.15][i]
    const h = F * zoom
    const w = h * (subj.width / subj.height)
    const head = subj.faces[0]?.[1]
    const hx = head ? (subj.mirror ? 1 - head.x : head.x) : 0.5
    const hy = head ? head.y : 0.3
    const rect = { x: F / 2 - hx * w + [0, -0.04, 0.05][i] * F, y: F * 0.45 - hy * h, w, h }
    g.translate(F / 2, F / 2)
    g.rotate([0, -0.08, 0.06][i])
    g.translate(-F / 2, -F / 2)
    g.filter = BOOTH_FILTERS[i]
    drawSubjectAt(g, F, { ...s, faceCharacter: boothPoses(s)[i] }, inp, rect, { glowColor: 'rgba(255,255,255,0.25)', glowBlur: 12 })
    g.filter = 'none'
  }
  g.restore()
  return c
}

export function renderPhotobooth(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs, tl: Timeline): Rect | null {
  const u = unit(W)
  const { lt, loop, settledOnly } = clock(inp, tl, BOOTH_PRINT)
  const t = loop ? inp.t : lt
  ctx.drawImage(softBackground(inp, W, H, 26 * u, 0.62), 0, 0)
  // sparkly backdrop dots
  const rnd = mulberry32(3)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 40; i++) {
    const tw = 0.5 + 0.5 * Math.sin(ph(t, 2 + rnd() * 2) + i)
    glow(ctx, rnd() * W, rnd() * H, (20 + rnd() * 50) * u, theme().colors[i % theme().colors.length], 0.25 * tw)
  }
  ctx.restore()

  const printed = clamp01((lt - BOOTH_PRINT) / 0.8)
  const settle = settledOnly ? 1 : easeInOut(printed)
  drawBalloons(ctx, W, H, t, settle)

  // the strip: 3 square frames + a caption footer
  const topY = lerp(H * 0.07, titleBottom(ctx, W, H, s) + 24 * u, settle)
  const avail = H * 0.97 - topY
  const F0 = Math.min(W * 0.62, avail / 3.62)
  const m = F0 * 0.07
  const sw = F0 + m * 2, sh = F0 * 3 + m * 4 + F0 * 0.42
  const cx = W / 2
  const cy = topY + sh / 2 + (avail - sh) / 2
  const rot = lerp(0, -0.05, settle)
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(rot)
  ctx.shadowColor = 'rgba(0,0,0,0.5)'
  ctx.shadowBlur = 40 * u
  ctx.shadowOffsetY = 14 * u
  ctx.fillStyle = '#fbf8f1'
  roundRect(ctx, -sw / 2, -sh / 2, sw, sh, 10 * u)
  ctx.fill()
  ctx.shadowColor = 'transparent'
  for (let i = 0; i < 3; i++) {
    const fx = -F0 / 2, fy = -sh / 2 + m + i * (F0 + m)
    const shot = BOOTH_SHOTS[i]
    const age = settledOnly ? 9 : lt - shot
    ctx.fillStyle = '#1d1d22'
    ctx.fillRect(fx, fy, F0, F0)
    if (age >= 0 && (inp.subject || inp.showPlaceholder)) {
      ctx.save()
      // "developing": bright and washed out, settling into the colour
      const dev = clamp01(age / 0.9)
      ctx.globalAlpha = 0.3 + 0.7 * dev
      if (inp.subject) ctx.drawImage(boothFrame(s, inp, i, Math.round(F0), t), fx, fy, F0, F0)
      else {
        // no selfie yet: a friendly stand-in so the strip doesn't read as broken
        ctx.fillStyle = '#2e2e36'
        ctx.fillRect(fx, fy, F0, F0)
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = `${F0 * 0.34}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`
        ctx.fillText(['🙂', '😄', '😜'][i % 3], 0, fy + F0 * 0.44)
        ctx.font = `600 ${F0 * 0.085}px Fredoka, sans-serif`
        ctx.fillStyle = 'rgba(255,255,255,0.6)'
        ctx.fillText('Your photo', 0, fy + F0 * 0.82)
      }
      ctx.globalAlpha = 1
      ctx.fillStyle = `rgba(255,255,255,${(1 - dev) * 0.85})`
      ctx.fillRect(fx, fy, F0, F0)
      ctx.restore()
    }
  }
  // footer caption
  ctx.fillStyle = '#2a2a30'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const cap = s.text.title.trim() || 'Party time!'
  let fs = F0 * 0.15
  ctx.font = `700 ${fs}px "${s.text.font}", Fredoka, sans-serif`
  while (ctx.measureText(cap).width > F0 * 0.95 && fs > 8) { fs *= 0.9; ctx.font = `700 ${fs}px "${s.text.font}", Fredoka, sans-serif` }
  ctx.fillText(cap, 0, sh / 2 - F0 * 0.26)
  ctx.font = `600 ${F0 * 0.07}px Fredoka, sans-serif`
  ctx.fillStyle = '#8a8a90'
  ctx.fillText(`★ ${theme().year} ★`, 0, sh / 2 - F0 * 0.1)
  ctx.restore()

  // camera flashes and the "3, 2, 1" before each shot
  if (!settledOnly) {
    for (const shot of BOOTH_SHOTS) {
      const a = lt - shot
      if (a > -0.6 && a < 0) {
        ctx.save()
        ctx.globalAlpha = 0.85
        goldText(ctx, a > -0.2 ? '📸' : a > -0.4 ? '1' : '2', W / 2, H * 0.1, 90 * u, 'Fredoka, sans-serif', u, 0.5)
        ctx.restore()
      }
      flash(ctx, W, H, a >= 0 ? 0.9 * (1 - a / 0.25) : 0)
    }
  }
  if (s.effects.snow && (settledOnly || printed > 0)) {
    ctx.save()
    ctx.globalAlpha = settle
    drawSnow(ctx, W, H, t)
    ctx.restore()
  }
  if (settledOnly || lt > BOOTH_PRINT + 0.3) drawTitle(ctx, W, H, s, settledOnly ? 99 : lt - BOOTH_PRINT - 0.3, t)
  drawOverlays(ctx, W, H, s, t, { snow: true, lights: true, greeting: true })
  return null
}

// ================================================================ 3. Lantern Night (Lunar New Year, Mid-Autumn)

function door(ctx: Ctx, W: number, H: number, side: -1 | 1, open: number, u: number) {
  const dw = W / 2
  const ang = open * Math.PI * 0.47
  const sx = Math.cos(ang)
  if (sx < 0.02) return
  ctx.save()
  // hinge at the outer edge
  ctx.translate(side < 0 ? 0 : W, 0)
  ctx.scale(sx * (side < 0 ? 1 : -1), 1)
  ctx.fillStyle = linear(ctx, 0, 0, dw, 0, [[0, '#7d0a0f'], [0.5, '#b3141b'], [1, '#8f0c12']])
  ctx.fillRect(0, 0, dw, H)
  // panels
  ctx.strokeStyle = '#d4a017'
  ctx.lineWidth = 6 * u
  ctx.strokeRect(dw * 0.08, H * 0.05, dw * 0.84, H * 0.9)
  ctx.lineWidth = 3 * u
  ctx.strokeRect(dw * 0.13, H * 0.08, dw * 0.74, H * 0.84)
  // gold studs
  for (let r = 0; r < 7; r++)
    for (let c = 0; c < 4; c++) {
      const x = dw * (0.22 + c * 0.19), y = H * (0.14 + r * 0.1)
      circle(ctx, x, y, 11 * u, radial(ctx, x - 3 * u, y - 3 * u, 0, 12 * u, [[0, '#fff3b0'], [0.6, '#d4a017'], [1, '#7a5a08']]))
    }
  // ring knocker near the middle
  const kx = dw * 0.9, ky = H * 0.55
  ctx.strokeStyle = '#e8b923'
  ctx.lineWidth = 9 * u
  ctx.beginPath(); ctx.arc(kx, ky, 38 * u, 0, Math.PI * 2); ctx.stroke()
  circle(ctx, kx, ky - 40 * u, 16 * u, '#e8b923')
  // 福 diamond
  ctx.save()
  ctx.translate(dw * 0.5, H * 0.44)
  ctx.rotate(Math.PI / 4)
  const fsz = dw * 0.36
  ctx.fillStyle = '#e8202a'
  ctx.fillRect(-fsz / 2, -fsz / 2, fsz, fsz)
  ctx.strokeStyle = '#ffd36b'
  ctx.lineWidth = 4 * u
  ctx.strokeRect(-fsz / 2 + 8 * u, -fsz / 2 + 8 * u, fsz - 16 * u, fsz - 16 * u)
  ctx.rotate(-Math.PI / 4)
  if (side > 0) ctx.scale(-1, 1) // the right door is drawn mirrored: keep 福 readable
  ctx.fillStyle = '#1a1a1a'
  ctx.font = `${fsz * 0.72}px "Ma Shan Zheng", "KaiTi", serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('福', 0, fsz * 0.04)
  ctx.restore()
  // shade as it swings away
  ctx.fillStyle = `rgba(0,0,0,${open * 0.5})`
  ctx.fillRect(0, 0, dw, H)
  ctx.restore()
}

/** Sky lanterns drifting up behind you. */
function skyLanterns(ctx: Ctx, W: number, H: number, t: number, u: number) {
  const r = mulberry32(21)
  ctx.save()
  for (let i = 0; i < 16; i++) {
    const depth = 0.4 + r() * 0.6
    const x = r() * W + Math.sin(ph(t, 0.5) + i) * 14 * u
    const sp = 0.025 + r() * 0.03
    const start = r()
    const loop = loopSeconds()
    let y: number
    let fade = 1
    if (loop) {
      // GIF: each lantern drifts up for one loop, fading in and out, so the loop is seamless
      const tau = (((t / loop + start) % 1) + 1) % 1
      y = H * (1.1 - start * 1.1 - tau * loop * sp * depth * 3)
      fade = Math.sin(Math.PI * tau)
    } else y = H * (1.1 - ((((start + t * sp * depth) % 1.2) + 1.2) % 1.2))
    const w = (26 + 30 * depth) * u
    const fl = 0.75 + 0.25 * Math.sin(ph(t, 6 + i) + i)
    ctx.globalAlpha = (0.5 + depth * 0.5) * fade
    glow(ctx, x, y, w * 1.6, 'rgba(255,150,60,0.6)', fl)
    ctx.beginPath()
    ctx.moveTo(x - w * 0.42, y - w * 0.6)
    ctx.lineTo(x + w * 0.42, y - w * 0.6)
    ctx.lineTo(x + w * 0.32, y + w * 0.5)
    ctx.lineTo(x - w * 0.32, y + w * 0.5)
    ctx.closePath()
    ctx.fillStyle = linear(ctx, 0, y - w * 0.6, 0, y + w * 0.5, [[0, '#ffb35c'], [1, '#fff0c2']])
    ctx.fill()
  }
  ctx.restore()
}

/** Red seal stamp with the zodiac animal. */
function seal(ctx: Ctx, x: number, y: number, s: number, ch: string, u: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-0.08)
  ctx.fillStyle = '#c8101e'
  roundRect(ctx, -s / 2, -s / 2, s, s, s * 0.14)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,230,200,0.85)'
  ctx.lineWidth = 3 * u
  roundRect(ctx, -s / 2 + 6 * u, -s / 2 + 6 * u, s - 12 * u, s - 12 * u, s * 0.1)
  ctx.stroke()
  ctx.fillStyle = '#fff4e0'
  ctx.font = `${s * 0.68}px "Ma Shan Zheng", "KaiTi", serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(ch, 0, s * 0.04)
  ctx.restore()
}

export function renderLantern(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs, tl: Timeline): Rect | null {
  const u = unit(W)
  const { lt, loop, settledOnly } = clock(inp, tl, DOORS)
  const t = loop ? inp.t : lt
  const th = theme()
  const moon = th.id === 'midautumn'

  ctx.save()
  zoomed(ctx, W, H, settledOnly ? 1.04 : 1.14 - 0.1 * easeInOut(lt / 4), 0.45)
  drawBackground(ctx, W, H, inp.bg, t)
  ctx.restore()
  flash(ctx, W, H, 0.18, '40,0,0')
  skyLanterns(ctx, W, H, t, u)
  const rect = subjectWithLight(ctx, W, H, s, inp, 'rgba(255,140,60,0.55)')

  // firecrackers popping in the bottom corners (not under the moon)
  if (!moon) {
    const every = loop ? loop / 2 : 2.4
    for (const [side, off, seed] of [[-1, 0, 31], [1, every / 2, 32]] as const) {
      const age = ((((t - off) % every) + every) % every)
      const x = W / 2 + side * W * 0.44, y = H * 0.93
      burst(ctx, x, y, age, { n: 26, seed, angle: -Math.PI / 2 - side * 0.3, spread: 0.9, speed: H * 0.45, gravity: H * 0.5, life: 1.4, size: 18, kind: 'paper' }, u)
      burst(ctx, x, y, age, { n: 22, seed: seed + 5, angle: -Math.PI / 2, spread: 1.4, speed: H * 0.3, gravity: H * 0.2, life: 0.7, size: 10, kind: 'spark' }, u)
      if (age < 0.12) glow(ctx, x, y, 160 * u, 'rgba(255,200,120,0.9)', 1 - age / 0.12)
    }
  }
  if (s.effects.snow) drawSnow(ctx, W, H, t)
  drawGrade(ctx, W, H, t, !loop)

  // palace lanterns swinging in from the top
  const drop = settledOnly ? 1 : easeOutBack(clamp01((lt - DOORS + 0.5) / 0.9))
  if (drop > 0) {
    const L = [[0.08, 0.2, 0.75], [0.22, 0.27, 1], [0.78, 0.27, 1], [0.92, 0.2, 0.75]] as const
    L.forEach(([x, y, sc], i) => {
      const len = H * y * drop
      const sway = Math.sin(ph(t, 1.3) + i * 1.7) * 0.07 + (1 - drop) * 0.3
      ctx.save()
      ctx.translate(W * x, -4 * u)
      ctx.rotate(sway)
      ctx.strokeStyle = '#d4a017'
      ctx.lineWidth = 3 * u
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, len); ctx.stroke()
      lantern(ctx, 0, len, 150 * u * sc, 0.8 + 0.2 * Math.sin(ph(t, 5) + i), i === 1 || i === 2 ? '福' : '')
      ctx.restore()
    })
  }

  // title + zodiac seal
  const since = settledOnly ? 99 : lt - DOORS + 0.1
  if (since > 0) {
    drawTitle(ctx, W, H, s, since, t)
    const z = th.zodiac
    const k = settledOnly ? 1 : easeOutBack(clamp01((since - 0.8) / 0.4))
    if (k > 0) {
      ctx.save()
      ctx.globalAlpha = clamp01(k)
      seal(ctx, W * 0.5, titleBottom(ctx, W, H, s) + 66 * u, 96 * u * k, moon ? '月' : z?.zh ?? '春', u)
      ctx.restore()
    }
  }
  drawOverlays(ctx, W, H, s, t, { snow: true, lights: true, greeting: true })

  // the red doors swing open to reveal the scene
  if (!settledOnly) {
    const open = easeInOut(clamp01((lt - 0.4) / (DOORS - 0.4)))
    if (open < 1) {
      door(ctx, W, H, -1, open, u)
      door(ctx, W, H, 1, open, u)
      if (open > 0 && open < 0.6) glow(ctx, W / 2, H / 2, H * 0.5 * open * 2, 'rgba(255,220,150,0.8)', 1 - open / 0.6)
    }
  }
  return rect
}

// ================================================================ 4. Red Envelope Surprise (Lunar New Year)

function envelope(ctx: Ctx, x: number, y: number, w: number, flapOpen: number, u: number, part: 'back' | 'front') {
  const h = w * 1.42
  const top = y - h / 2
  ctx.save()
  if (part === 'back') {
    ctx.fillStyle = '#8f0c12'
    roundRect(ctx, x - w / 2, top, w, h, 18 * u)
    ctx.fill()
    // flap folding up and over
    const fk = Math.cos(flapOpen * Math.PI)
    if (fk < 0) {
      ctx.beginPath()
      ctx.moveTo(x - w / 2, top)
      ctx.lineTo(x + w / 2, top)
      ctx.lineTo(x, top + fk * h * 0.34)
      ctx.closePath()
      ctx.fillStyle = '#a3111a'
      ctx.fill()
    }
    ctx.restore()
    return
  }
  // front pocket (everything below the mouth)
  ctx.beginPath()
  ctx.moveTo(x - w / 2, top + h * 0.02)
  ctx.lineTo(x, top + h * 0.3)
  ctx.lineTo(x + w / 2, top + h * 0.02)
  ctx.lineTo(x + w / 2, top + h - 18 * u)
  ctx.quadraticCurveTo(x + w / 2, top + h, x + w / 2 - 18 * u, top + h)
  ctx.lineTo(x - w / 2 + 18 * u, top + h)
  ctx.quadraticCurveTo(x - w / 2, top + h, x - w / 2, top + h - 18 * u)
  ctx.closePath()
  ctx.fillStyle = linear(ctx, x - w / 2, top, x + w / 2, top + h, [[0, '#e8202a'], [0.5, '#c8101e'], [1, '#9c0d15']])
  ctx.fill()
  ctx.strokeStyle = '#e8b923'
  ctx.lineWidth = 4 * u
  ctx.beginPath()
  ctx.moveTo(x - w / 2 + 16 * u, top + h * 0.06)
  ctx.lineTo(x, top + h * 0.32)
  ctx.lineTo(x + w / 2 - 16 * u, top + h * 0.06)
  ctx.stroke()
  roundRect(ctx, x - w / 2 + 16 * u, top + h * 0.38, w - 32 * u, h * 0.58, 10 * u)
  ctx.stroke()
  // gold cloud dots
  const r = mulberry32(8)
  ctx.fillStyle = 'rgba(232,185,35,0.35)'
  for (let i = 0; i < 18; i++) circle(ctx, x - w * 0.4 + r() * w * 0.8, top + h * (0.45 + r() * 0.48), (6 + r() * 10) * u, 'rgba(232,185,35,0.25)')
  ctx.fillStyle = '#ffd36b'
  ctx.font = `${w * 0.28}px "Ma Shan Zheng", "KaiTi", serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('大吉', x, top + h * 0.6)
  ctx.fillText('大利', x, top + h * 0.8)
  // closed flap with the gold seal
  const fk = Math.cos(flapOpen * Math.PI)
  if (fk > 0) {
    ctx.beginPath()
    ctx.moveTo(x - w / 2, top)
    ctx.lineTo(x + w / 2, top)
    ctx.lineTo(x, top + fk * h * 0.34)
    ctx.closePath()
    ctx.fillStyle = linear(ctx, 0, top, 0, top + h * 0.34, [[0, '#d01822'], [1, '#a3111a']])
    ctx.fill()
    const sy = top + fk * h * 0.3
    circle(ctx, x, sy, w * 0.14, radial(ctx, x - w * 0.03, sy - w * 0.03, 0, w * 0.15, [[0, '#fff3b0'], [0.6, '#e8b923'], [1, '#9a6b0a']]))
    ctx.fillStyle = '#b3141b'
    ctx.font = `${w * 0.17}px "Ma Shan Zheng", "KaiTi", serif`
    ctx.fillText('福', x, sy + w * 0.01)
  }
  ctx.restore()
}

/** The greeting card inside the envelope: the scene with you in it. */
function cardImage(s: RenderSettings, inp: RenderInputs, cw: number, ch: number, t: number): HTMLCanvasElement {
  const c = scratchCanvas('hongbao-card', cw, ch)
  const g = c.getContext('2d')!
  drawBackground(g, cw, ch, inp.bg, t)
  const rect = placeSubject(cw, ch, s, inp)
  if (rect) drawSubjectAt(g, cw, s, inp, rect, { glowColor: 'rgba(255,200,120,0.5)', glowBlur: 26 })
  else if (inp.showPlaceholder) drawPlaceholder(g, cw, ch, s.transform)
  g.save()
  g.globalCompositeOperation = 'source-over'
  g.fillStyle = radial(g, cw / 2, ch / 2, Math.min(cw, ch) * 0.3, Math.hypot(cw, ch) * 0.6, [[0, 'rgba(60,0,0,0)'], [1, 'rgba(60,0,0,0.45)']])
  g.fillRect(0, 0, cw, ch)
  g.restore()
  return c
}

export function renderHongbao(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs, tl: Timeline): Rect | null {
  const u = unit(W)
  const { lt, loop, settledOnly } = clock(inp, tl, CARD_OUT)
  const t = loop ? inp.t : lt

  // warm red background with slowly turning golden rays
  ctx.drawImage(softBackground(inp, W, H, 24 * u, 0.5), 0, 0)
  ctx.save()
  ctx.globalCompositeOperation = 'soft-light'
  ctx.fillStyle = 'rgba(200,16,30,0.7)'
  ctx.fillRect(0, 0, W, H)
  ctx.restore()
  const rayA = settledOnly ? 0.35 : clamp01((lt - ENVELOPE_OPEN) / 0.5) * 0.55
  if (rayA > 0) {
    ctx.save()
    ctx.translate(W / 2, H * 0.55)
    ctx.rotate(ph(t, 0.15))
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = rayA
    for (let i = 0; i < 14; i++) {
      ctx.rotate((Math.PI * 2) / 14)
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(-H * 0.06, -H)
      ctx.lineTo(H * 0.06, -H)
      ctx.closePath()
      ctx.fillStyle = linear(ctx, 0, 0, 0, -H, [[0, 'rgba(255,214,110,0.55)'], [1, 'rgba(255,214,110,0)']])
      ctx.fill()
    }
    ctx.restore()
  }

  // final card size and place
  const tb = titleBottom(ctx, W, H, s) + 30 * u
  const cw = Math.min(W * 0.8, (H * 0.96 - tb) * 0.8)
  const cardY = tb + (H * 0.96 - tb) / 2
  const ew = Math.min(W * 0.56, H * 0.38)
  const eh = ew * 1.42
  const wobble = settledOnly ? 0 : lt < ENVELOPE_OPEN ? Math.sin(lt * 22) * 0.05 * clamp01(lt / 0.4) * (1 - clamp01((lt - 0.8) / 0.3)) : 0
  const ey = H * 0.6 + (settledOnly ? H : easeInOut(clamp01((lt - CARD_OUT + 0.3) / 0.7)) * H * 0.9)
  const flapOpen = settledOnly ? 1 : clamp01((lt - ENVELOPE_OPEN) / 0.4)
  const rise = settledOnly ? 1 : easeInOut(clamp01((lt - ENVELOPE_OPEN - 0.3) / (CARD_OUT - ENVELOPE_OPEN - 0.3)))

  // card: starts small inside the envelope, slides up and grows to full size
  const k = lerp(0.62, 1, rise)
  const ccw = cw * k * (ew * 0.86 / cw / 0.62) ** (1 - rise)
  const cch = ccw * 1.25
  const cy = lerp(H * 0.6 + eh * 0.1, cardY, rise) + (settledOnly ? Math.sin(ph(t, 1.2)) * 6 * u : rise >= 1 ? Math.sin(ph(t, 1.2)) * 6 * u : 0)

  ctx.save()
  ctx.translate(W / 2, H * 0.6)
  ctx.rotate(wobble)
  ctx.translate(-W / 2, -H * 0.6)
  if (ey < H * 1.6) envelope(ctx, W / 2, ey, ew, flapOpen, u, 'back')
  if (rise > 0) {
    ctx.save()
    if (!settledOnly) {
      // the card comes out of the pocket: nothing of it shows below the envelope mouth
      ctx.beginPath()
      ctx.rect(-W, -H, W * 3, ey - eh / 2 + eh * 0.32 + H)
      ctx.clip()
    }
    drawCard(ctx, s, inp, W / 2, cy, ccw, cch, t, u, rise >= 1 || settledOnly ? Math.sin(ph(t, 0.9)) * 0.012 : 0)
    ctx.restore()
  }
  if (ey < H * 1.6) envelope(ctx, W / 2, ey, ew, flapOpen, u, 'front')
  ctx.restore()

  // coins and gold ingots burst out as it opens, then a rain of lucky coins
  if (!settledOnly) burst(ctx, W / 2, H * 0.6 - eh * 0.4, lt - ENVELOPE_OPEN - 0.25, { n: 46, seed: 88, angle: -Math.PI / 2, spread: 0.75, speed: H * 1.0, gravity: H * 1.0, life: 2.6, size: 44, kind: 'coins' }, u)
  if (s.effects.snow && (settledOnly || lt > CARD_OUT)) {
    ctx.save()
    ctx.globalAlpha = settledOnly ? 1 : clamp01((lt - CARD_OUT) / 0.8)
    drawSnow(ctx, W, H, t)
    ctx.restore()
  }
  if (settledOnly || lt > CARD_OUT - 0.2) drawTitle(ctx, W, H, s, settledOnly ? 99 : lt - CARD_OUT + 0.2, t)
  drawOverlays(ctx, W, H, s, t, { snow: true, lights: true, greeting: true })
  if (!settledOnly) flash(ctx, W, H, (1 - Math.abs(lt - ENVELOPE_OPEN - 0.2) / 0.2) * 0.5, '255,236,180')
  return null
}

function drawCard(ctx: Ctx, s: RenderSettings, inp: RenderInputs, x: number, y: number, w: number, h: number, t: number, u: number, rot: number) {
  const img = cardImage(s, inp, Math.round(w), Math.round(h), t)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  const b = 14 * u
  ctx.shadowColor = 'rgba(0,0,0,0.5)'
  ctx.shadowBlur = 40 * u
  ctx.shadowOffsetY = 12 * u
  ctx.fillStyle = linear(ctx, -w / 2, -h / 2, w / 2, h / 2, [[0, '#fff0b0'], [0.3, '#e8b923'], [0.6, '#fff3c4'], [1, '#b8860b']])
  roundRect(ctx, -w / 2 - b, -h / 2 - b, w + b * 2, h + b * 2, 26 * u)
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.save()
  roundRect(ctx, -w / 2, -h / 2, w, h, 16 * u)
  ctx.clip()
  ctx.drawImage(img, -w / 2, -h / 2, w, h)
  ctx.restore()
  // corner knots
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    ctx.save()
    ctx.translate(sx * (w / 2 - 4 * u), sy * (h / 2 - 4 * u))
    ctx.rotate(Math.PI / 4)
    ctx.fillStyle = '#c8101e'
    ctx.fillRect(-16 * u, -16 * u, 32 * u, 32 * u)
    ctx.strokeStyle = '#ffd36b'
    ctx.lineWidth = 3 * u
    ctx.strokeRect(-10 * u, -10 * u, 20 * u, 20 * u)
    ctx.restore()
  }
  ctx.restore()
}

