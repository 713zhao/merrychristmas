// "Fancy animation templates": scene engines that turn the same inputs
// (background, processed subject, voice analysis, time) into a signature look.
// Everything is a pure function of its inputs (plus small caches), so the live
// preview, PNG, looping GIF and video export all render the same thing.

import type { Template } from '../types'
import { BULB_COLORS, circle, drawCover, glow, linear, loopSeconds, mulberry32, ph, radial, roundRect, star, type Ctx } from './draw'
import type { Rect } from './faceFilters'
import { drawSnow } from './overlays'
import { CINEMA_INTRO, renderCinema } from './cinema'
import { renderSleigh, sleighTimeline } from './sleigh'
import {
  countdownTimeline,
  hongbaoTimeline,
  lanternTimeline,
  photoboothTimeline,
  renderCountdown,
  renderHongbao,
  renderLantern,
  renderPhotobooth,
} from './festiveTemplates'
import {
  clamp01,
  drawAccessories,
  drawBackground,
  drawOverlays,
  drawPlaceholder,
  drawSubjectAt,
  easeInOut,
  easeOutBack,
  easeOutBounce,
  headPosition,
  lerp,
  placeSubject,
  renderClassic,
  scratchCanvas,
  unit,
  type AudioFeatures,
  type RenderInputs,
  type RenderSettings,
  type Timeline,
} from './layers'

export interface TemplateInfo {
  id: Template
  name: string
  emoji: string
  blurb: string
}

export const TEMPLATES: TemplateInfo[] = [
  { id: 'cinema', name: 'Movie Magic', emoji: '🎞️', blurb: 'Cinematic: opening titles, rack focus, twinkling lights, fairy-dust comet, gold title' },
  { id: 'sleigh', name: "Santa's Sleigh Ride", emoji: '🛷', blurb: 'You are Santa! Fly the reindeer over the rooftops delivering presents' },
  { id: 'classic', name: 'Classic Card', emoji: '💌', blurb: 'You in the scene with festive sparkle, lights and a frame' },
  { id: 'snowglobe', name: 'Snow-Globe Cinema', emoji: '🔮', blurb: 'Inside a glass snow globe, swirling snow, gentle 3D drift' },
  { id: 'singalong', name: 'Sing-Along Stage', emoji: '🎤', blurb: 'Lights, star and sparks dance to your voice' },
  { id: 'storyboard', name: '3-Beat Movie', emoji: '🎬', blurb: 'Wide shot → your greeting → close-up sign-off (16–20 s)' },
  { id: 'papercraft', name: 'Paper-Craft Diorama', emoji: '✂️', blurb: 'Handmade pop-up paper layers, stop-motion feel' },
  { id: 'aurora', name: 'Before & After Aurora', emoji: '🌌', blurb: 'An aurora wipe reveals your festive persona' },
  { id: 'countdown', name: 'Midnight Countdown', emoji: '🎆', blurb: '3 · 2 · 1… fireworks, confetti cannons and the new year in gold' },
  { id: 'photobooth', name: 'Party Photo Booth', emoji: '📸', blurb: 'Flash! Three poses with fun props, printed on a photo strip' },
  { id: 'lantern', name: 'Lantern Night', emoji: '🏮', blurb: 'Red doors swing open: swinging lanterns, firecrackers and lucky coins' },
  { id: 'hongbao', name: 'Red Envelope Surprise', emoji: '🧧', blurb: 'A lucky red envelope bursts open with gold coins and your card' },
]

type Renderer = (ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs) => Rect | null

export function renderTemplate(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs): Rect | null {
  const r: Record<Template, Renderer> = {
    cinema: (c, w, h, st, i) => {
      const tl = timelineOf(i, 'cinema')
      // the idle preview loops the main part; the opening titles play in "Preview with sound" and the video
      const lt = i.timeline ? i.t : CINEMA_INTRO + 0.4 + (i.t % (tl.duration - CINEMA_INTRO - 0.4))
      return renderCinema(c, w, h, st, i, tl, lt)
    },
    sleigh: (c, w, h, st, i) => {
      const tl = timelineOf(i, 'sleigh')
      return renderSleigh(c, w, h, st, i, tl, localTime(i, tl))
    },
    classic: renderClassic,
    snowglobe: renderSnowGlobe,
    singalong: renderSingAlong,
    storyboard: renderStoryboard,
    papercraft: renderPaperCraft,
    aurora: renderAurora,
    countdown: (c, w, h, st, i) => renderCountdown(c, w, h, st, i, timelineOf(i, 'countdown')),
    photobooth: (c, w, h, st, i) => renderPhotobooth(c, w, h, st, i, timelineOf(i, 'photobooth')),
    lantern: (c, w, h, st, i) => renderLantern(c, w, h, st, i, timelineOf(i, 'lantern')),
    hongbao: (c, w, h, st, i) => renderHongbao(c, w, h, st, i, timelineOf(i, 'hongbao')),
  }
  return (r[s.template ?? 'classic'] ?? renderClassic)(ctx, W, H, s, inp)
}

// ================================================================ timing

/** Default timeline when none is given (idle preview): loops every `duration`. */
function timelineOf(inp: RenderInputs, template: Template): Timeline {
  if (inp.timeline) return inp.timeline
  return defaultTimeline(template, 0)
}

export function storyboardBeats(voiceDur: number): { beats: [number, number]; duration: number } {
  const b1 = 4
  const beat2 = Math.min(24, Math.max(8, voiceDur + 0.8))
  const b2 = b1 + beat2
  return { beats: [b1, b2], duration: Math.round((b2 + 5) * 10) / 10 }
}

/** Timeline for a template, given the voice (or clip sound) length and the normal video length. */
export function defaultTimeline(template: Template, voiceDur: number, baseDuration = 10): Timeline {
  if (template === 'storyboard') {
    const { beats, duration } = storyboardBeats(voiceDur)
    return { duration, voiceDelay: beats[0], beats, finaleAt: beats[1] + 2.4, swellAt: beats[1] }
  }
  let duration = baseDuration
  let finaleAt = duration - 2.6
  if (template === 'sleigh') return sleighTimeline(voiceDur)
  if (template === 'countdown') return countdownTimeline(voiceDur)
  if (template === 'photobooth') return photoboothTimeline(voiceDur)
  if (template === 'lantern') return lanternTimeline(voiceDur)
  if (template === 'hongbao') return hongbaoTimeline(voiceDur)
  if (template === 'cinema') {
    // the voice starts as the opening titles clear
    const delay = CINEMA_INTRO - 0.6
    duration = Math.min(32, Math.max(duration, voiceDur + delay + 3))
    return { duration, voiceDelay: voiceDur > 0 ? delay : 0, beats: [CINEMA_INTRO, duration - 2.6], finaleAt: duration - 2.6, swellAt: null }
  }
  if (template === 'singalong' && voiceDur > 0) {
    duration = Math.min(30, Math.max(duration, voiceDur + 3))
    finaleAt = Math.min(voiceDur + 0.15, duration - 2.2)
  }
  return { duration, voiceDelay: 0, beats: [duration * 0.2, duration * 0.7], finaleAt, swellAt: null }
}

/** Local time within the timeline: the idle preview loops, exports run once. */
function localTime(inp: RenderInputs, tl: Timeline) {
  return inp.timeline ? inp.t : inp.t % tl.duration
}

/** Voice analysis, or a gentle demo rhythm so the idle preview / GIF / PNG still feel alive. */
function audioOf(inp: RenderInputs): AudioFeatures {
  if (inp.audio) return inp.audio
  const loop = loopSeconds()
  const syl = loop ? loop / 8 : 0.42
  const t = inp.t
  const age = ((t % syl) + syl) % syl
  const env = Math.exp(-age * 6)
  return {
    level: 0.2 + 0.4 * env,
    bass: 0.3 + 0.35 * Math.max(0, Math.sin(ph(t, 7.5))),
    mid: 0.2 + 0.55 * env,
    treble: 0.3 + 0.35 * Math.sin(ph(t, 11)) ** 2,
    onsetAges: [age, age + syl, age + syl * 2],
  }
}

// ================================================================ shared effects

/** Golden spark bursts, one per syllable onset, flying out from a ring of radius r0 around (x, y). */
function drawSparkBursts(ctx: Ctx, W: number, x: number, y: number, ages: number[], t: number, r0 = 0) {
  const u = unit(W)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const age of ages) {
    if (age < 0 || age > 0.9) continue
    const rnd = mulberry32(Math.round((t - age) * 50) + 17)
    const n = 16
    const fade = 1 - age / 0.9
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.5
      const v = (260 + rnd() * 320) * u
      const px = x + Math.cos(a) * (r0 + v * age)
      const py = y + Math.sin(a) * (r0 * 0.9 + v * age * 0.8) + 380 * u * age * age
      const r = (5 + rnd() * 7) * u * (0.4 + fade)
      ctx.globalAlpha = fade
      glow(ctx, px, py, r * 2.2, '#ffd36b', 0.5)
      star(ctx, px, py, r, i % 3 ? '#ffe9a8' : '#fff7d6', 4, 0.4)
    }
  }
  ctx.restore()
}

const CONFETTI = ['#ff4d6d', '#ffd84d', '#4dd2ff', '#6dff7a', '#ff8cf0', '#ffffff', '#ffb347']

/** Celebratory confetti + snow burst; `age` seconds after it fired. */
function drawConfettiBurst(ctx: Ctx, W: number, H: number, age: number) {
  if (age < 0 || age > 4.2) return
  const u = unit(W)
  const rnd = mulberry32(99)
  const ox = W / 2
  const oy = H * 0.42
  ctx.save()
  const fade = clamp01((4.2 - age) / 1.2)
  for (let i = 0; i < 150; i++) {
    const a = -Math.PI / 2 + (rnd() - 0.5) * Math.PI * 1.5
    const v = (700 + rnd() * 1100) * u
    const drag = Math.exp(-age * 1.1)
    const dist = (v * (1 - drag)) / 1.1
    const x = ox + Math.cos(a) * dist + Math.sin(age * 3 + i) * 20 * u
    const y = oy + Math.sin(a) * dist + 260 * u * age * age * 0.5
    if (y > H + 40 * u) continue
    const snow = i % 4 === 0
    ctx.globalAlpha = fade
    if (snow) {
      circle(ctx, x, y, (4 + rnd() * 5) * u, '#ffffff')
      continue
    }
    const spin = age * (6 + rnd() * 8) + i
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(spin * 0.5)
    ctx.scale(1, Math.cos(spin))
    ctx.fillStyle = CONFETTI[i % CONFETTI.length]
    ctx.fillRect(-9 * u, -5 * u, 18 * u, 10 * u)
    ctx.restore()
  }
  ctx.restore()
}

function vignette(ctx: Ctx, W: number, H: number, strength: number, color = '0,0,0') {
  const g = ctx.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.25, W / 2, H * 0.5, Math.hypot(W, H) * 0.62)
  g.addColorStop(0, `rgba(${color},0)`)
  g.addColorStop(1, `rgba(${color},${strength})`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
}

// ================================================================ 1. Snow-globe cinema

function renderSnowGlobe(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs): Rect | null {
  const u = unit(W)
  const t = inp.t
  const textTop = s.text.position === 'top'
  const R = Math.min(W * 0.4, H * 0.27)
  const cx = W / 2
  const cy = H * (textTop ? 0.53 : 0.44)
  const head = headPosition(inp)
  const headX = head ? head.x - 0.5 : 0
  const driftX = Math.sin(ph(t, 0.45)) * 0.035 + headX * 0.12
  const driftY = Math.cos(ph(t, 0.33)) * 0.02
  const tilt = Math.sin(ph(t, 0.4)) * 0.018 + headX * 0.04

  // warm room with glowing bokeh behind
  ctx.fillStyle = radial(ctx, W / 2, H * 0.4, 0, Math.hypot(W, H) * 0.7, [[0, '#5a2a18'], [0.55, '#2a120b'], [1, '#100605']])
  ctx.fillRect(0, 0, W, H)
  const rb = mulberry32(5)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 34; i++) {
    const bx = rb() * W + Math.sin(ph(t, 0.2) + i) * 14 * u
    const by = rb() * H * 0.72
    const br = (30 + rb() * 70) * u
    const col = ['#ffc35a', '#ff6b4a', '#7dffb0', '#ffe9a8'][i % 4]
    const tw = 0.55 + 0.45 * Math.sin(ph(t, 0.8 + rb()) + i)
    glow(ctx, bx, by, br, col, 0.22 * tw)
  }
  ctx.restore()

  // wooden table
  const tableY = cy + R * 1.02
  ctx.fillStyle = linear(ctx, 0, tableY, 0, H, [[0, '#7a4a2a'], [0.25, '#5b3420'], [1, '#2c180e']])
  ctx.fillRect(0, tableY, W, H - tableY)
  ctx.save()
  ctx.globalAlpha = 0.18
  ctx.strokeStyle = '#2a140a'
  ctx.lineWidth = 3 * u
  const rg = mulberry32(8)
  for (let i = 0; i < 9; i++) {
    const y0 = tableY + (H - tableY) * ((i + rg()) / 9)
    ctx.beginPath()
    for (let x = 0; x <= W; x += 24 * u) ctx.lineTo(x, y0 + Math.sin(x / (90 * u) + i) * 5 * u)
    ctx.stroke()
  }
  ctx.restore()
  ctx.fillStyle = 'rgba(255,200,140,0.12)'
  ctx.fillRect(0, tableY, W, 4 * u)
  // contact shadow
  ctx.fillStyle = radial(ctx, cx, tableY + R * 0.28, 0, R * 1.1, [[0, 'rgba(0,0,0,0.55)'], [1, 'rgba(0,0,0,0)']])
  ctx.beginPath()
  ctx.ellipse(cx, tableY + R * 0.28, R * 1.1, R * 0.22, 0, 0, Math.PI * 2)
  ctx.fill()

  // ---- inside the globe
  let rect: Rect | null = null
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(tilt)
  ctx.beginPath()
  ctx.arc(0, 0, R, 0, Math.PI * 2)
  ctx.clip()
  // scene, slightly magnified and shifted for parallax (far layer moves least)
  const S = Math.round(R * 2.4)
  const inner = scratchCanvas('globe-bg', S, S)
  drawBackground(inner.getContext('2d')!, S, S, inp.bg, t)
  ctx.drawImage(inner, -S / 2 + driftX * R * 0.35, -S / 2 + driftY * R * 0.35)
  // back layer of swirling snow
  drawGlobeSnow(ctx, R, t, 0, u)
  // subject standing in the snow
  if (inp.subject) {
    const sc = s.transform.scale / 0.66
    const h = R * 1.45 * sc
    const w = h * (inp.subject.width / inp.subject.height)
    const fit = !inp.subject.masked && w > R * 1.5 ? R * 1.5 / w : 1
    const x = (s.transform.x - 0.5) * R + driftX * R
    const by = R * 0.86 + (s.transform.y - 0.69) * R + driftY * R
    rect = { x: x - (w * fit) / 2, y: by - h * fit, w: w * fit, h: h * fit }
    drawSubjectAt(ctx, W, s, inp, rect, { glowColor: 'rgba(255,220,170,0.6)', glowBlur: 22 })
  } else if (inp.showPlaceholder) {
    ctx.save()
    ctx.translate(-W / 2, -H * 0.55)
    drawPlaceholder(ctx, W, H, { x: 0.5, y: 0.55, scale: (R * 1.3) / H })
    ctx.restore()
  }
  // snow mound
  ctx.fillStyle = linear(ctx, 0, R * 0.62, 0, R, [[0, '#ffffff'], [1, '#cfe3f5']])
  ctx.beginPath()
  ctx.moveTo(-R, R)
  ctx.quadraticCurveTo(-R * 0.6, R * 0.62, 0, R * 0.72)
  ctx.quadraticCurveTo(R * 0.6, R * 0.62, R, R * 0.78)
  ctx.lineTo(R, R)
  ctx.closePath()
  ctx.fill()
  // front layer of snow (bigger, closer, moves more)
  drawGlobeSnow(ctx, R, t, 1, u)
  // refraction: darker, bluish edge
  ctx.fillStyle = radial(ctx, 0, 0, R * 0.62, R, [[0, 'rgba(180,220,255,0)'], [0.8, 'rgba(160,200,240,0.12)'], [1, 'rgba(20,30,60,0.45)']])
  ctx.fillRect(-R, -R, R * 2, R * 2)
  ctx.restore()

  // ---- glass highlights
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(tilt)
  ctx.lineWidth = 5 * u
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'
  ctx.beginPath()
  ctx.arc(0, 0, R, 0, Math.PI * 2)
  ctx.stroke()
  ctx.save()
  ctx.rotate(-0.65)
  ctx.fillStyle = radial(ctx, 0, -R * 0.62, 0, R * 0.42, [[0, 'rgba(255,255,255,0.6)'], [1, 'rgba(255,255,255,0)']])
  ctx.beginPath()
  ctx.ellipse(0, -R * 0.62, R * 0.36, R * 0.14, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.lineWidth = 10 * u
  ctx.lineCap = 'round'
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'
  ctx.beginPath()
  ctx.arc(0, 0, R * 0.9, 0.15, 0.9)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,190,120,0.25)'
  ctx.lineWidth = 6 * u
  ctx.beginPath()
  ctx.arc(0, 0, R * 0.95, Math.PI * 0.95, Math.PI * 1.2)
  ctx.stroke()
  ctx.restore()

  // ---- wooden base with gold trim
  const topY = cy + R * 0.8
  const baseH = R * 0.42
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.5)'
  ctx.shadowBlur = 24 * u
  ctx.shadowOffsetY = 10 * u
  ctx.fillStyle = linear(ctx, cx - R, 0, cx + R, 0, [[0, '#3b1d10'], [0.35, '#8a4f2c'], [0.55, '#a8653a'], [1, '#3b1d10']])
  ctx.beginPath()
  ctx.moveTo(cx - R * 0.66, topY)
  ctx.lineTo(cx + R * 0.66, topY)
  ctx.lineTo(cx + R * 0.8, topY + baseH)
  ctx.lineTo(cx - R * 0.8, topY + baseH)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = linear(ctx, cx - R, 0, cx + R, 0, [[0, '#8a6a1a'], [0.5, '#ffe08a'], [1, '#8a6a1a']])
  ctx.fillRect(cx - R * 0.7, topY + baseH * 0.12, R * 1.4, baseH * 0.12)
  ctx.fillRect(cx - R * 0.79, topY + baseH * 0.86, R * 1.58, baseH * 0.1)

  drawOverlays(ctx, W, H, s, t)
  return rect
}

/** Two layers of snow swirling around the globe's centre (layer 1 is in front). */
function drawGlobeSnow(ctx: Ctx, R: number, t: number, layer: 0 | 1, u: number) {
  const rnd = mulberry32(300 + layer)
  const n = layer ? 34 : 60
  for (let i = 0; i < n; i++) {
    const a0 = rnd() * Math.PI * 2
    const rr = (0.15 + rnd() * 0.8) * R
    const speed = (layer ? 0.5 : 0.32) + rnd() * 0.3
    const a = a0 + ph(t, speed)
    const x = Math.cos(a) * rr
    const y = Math.sin(a) * rr * 0.75 + Math.sin(ph(t, 1.1) + i) * R * 0.04
    const size = (layer ? 4 + rnd() * 5 : 2 + rnd() * 3) * u
    ctx.globalAlpha = layer ? 0.9 : 0.6
    circle(ctx, x, y, size, '#ffffff')
  }
  ctx.globalAlpha = 1
}

// ================================================================ 2. Audio-reactive sing-along stage

function renderSingAlong(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs): Rect | null {
  const u = unit(W)
  const t = inp.t
  const tl = timelineOf(inp, 'singalong')
  const lt = inp.still ? tl.finaleAt + 0.9 : localTime(inp, tl)
  const a = audioOf(inp)

  drawBackground(ctx, W, H, inp.bg, t)
  // stage lighting: darken, then warm spotlights that breathe with the voice
  ctx.fillStyle = 'rgba(12,4,18,0.5)'
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const side of [-1, 1]) {
    const sx = W / 2 + side * W * 0.42
    const g = ctx.createLinearGradient(sx, 0, W / 2, H * 0.85)
    g.addColorStop(0, `rgba(255,214,140,${0.22 + a.mid * 0.3})`)
    g.addColorStop(1, 'rgba(255,214,140,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(sx - 20 * u, 0)
    ctx.lineTo(sx + 20 * u, 0)
    ctx.lineTo(W / 2 + side * -W * 0.05 + W * 0.2, H * 0.92)
    ctx.lineTo(W / 2 + side * -W * 0.05 - W * 0.2, H * 0.92)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
  // stage floor
  const floorY = H * 0.84
  ctx.fillStyle = linear(ctx, 0, floorY, 0, H, [[0, '#6b3a1e'], [1, '#2a140a']])
  ctx.beginPath()
  ctx.ellipse(W / 2, floorY + H * 0.1, W * 0.75, H * 0.12, 0, Math.PI, 0)
  ctx.lineTo(W, H)
  ctx.lineTo(0, H)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = radial(ctx, W / 2, floorY + H * 0.03, 0, W * 0.4, [[0, `rgba(255,220,160,${0.25 + a.level * 0.35})`], [1, 'rgba(255,220,160,0)']])
  ctx.fillRect(0, floorY - H * 0.05, W, H * 0.2)

  // velvet curtains with scalloped valance
  drawCurtains(ctx, W, H, u)

  // subject with a warm rim glow driven by the vocal mids
  const rect = placeSubject(W, H, s, inp)
  if (rect) {
    const bounce = a.bass * 10 * u
    const r2 = { ...rect, y: rect.y - bounce }
    drawSubjectAt(ctx, W, s, inp, r2, { glowColor: `rgba(255,${170 + Math.round(a.mid * 60)},90,${0.55 + a.mid * 0.45})`, glowBlur: 30 + a.mid * 70 })
  } else if (inp.showPlaceholder) drawPlaceholder(ctx, W, H, s.transform)

  // fairy lights along the valance and curtain edges, brightness = treble + level
  const bulbs: [number, number][] = []
  for (let i = 0; i <= 18; i++) {
    const k = i / 18
    bulbs.push([k * W, H * 0.1 + Math.sin(k * Math.PI * 6) * 8 * u + 22 * u])
  }
  for (let i = 1; i <= 7; i++) {
    bulbs.push([W * 0.13 + Math.sin(i) * 6 * u, H * 0.1 + i * H * 0.085])
    bulbs.push([W * 0.87 - Math.sin(i) * 6 * u, H * 0.1 + i * H * 0.085])
  }
  bulbs.forEach(([bx, by], i) => {
    const band = i % 3 === 0 ? a.bass : i % 3 === 1 ? a.mid : a.treble
    const on = clamp01(0.25 + band * 0.9 + 0.15 * Math.sin(ph(t, 4) + i))
    const col = BULB_COLORS[i % BULB_COLORS.length]
    glow(ctx, bx, by, 46 * u * (0.6 + on), col, 0.2 + on * 0.6)
    circle(ctx, bx, by, 7 * u, col)
  })

  // Christmas star above the singer, bouncing on the bass
  // sits above the head (and any hat), below a top greeting
  const sx = rect ? rect.x + rect.w / 2 : W / 2
  const sy = Math.max(H * (s.text.position === 'top' ? 0.25 : 0.1), rect ? rect.y - rect.h * 0.16 : H * 0.3) - a.bass * 34 * u
  const sr = (52 + a.bass * 22) * u
  glow(ctx, sx, sy, sr * 3, '#ffd36b', 0.35 + a.level * 0.5)
  ctx.save()
  ctx.translate(sx, sy)
  ctx.rotate(Math.sin(ph(t, 1.3)) * 0.12)
  star(ctx, 0, 0, sr, '#ffd84d')
  star(ctx, 0, 0, sr * 0.55, '#fff4c2')
  ctx.restore()

  // equaliser glow at the front of the stage
  const bars = 15
  for (let i = 0; i < bars; i++) {
    const k = i / (bars - 1)
    const band = k < 0.33 ? a.bass : k < 0.66 ? a.mid : a.treble
    const h = (14 + band * 70 + 10 * Math.sin(ph(t, 6) + i * 1.7)) * u
    const x = W * 0.2 + k * W * 0.6
    ctx.fillStyle = `rgba(255,${200 - Math.round(k * 80)},${90 + Math.round(k * 120)},0.75)`
    roundRect(ctx, x - 7 * u, H * 0.965 - h, 14 * u, h, 7 * u)
    ctx.fill()
  }

  // golden spark bursts on every syllable, from the singer's head
  const headPt = rect ? { x: rect.x + rect.w / 2, y: rect.y + rect.h * 0.18 } : { x: W / 2, y: H * 0.45 }
  drawSparkBursts(ctx, W, headPt.x, headPt.y, a.onsetAges, t, rect ? rect.h * 0.24 : 120 * u)

  // celebratory burst on the final phrase
  drawConfettiBurst(ctx, W, H, loopSeconds() ? (t % loopSeconds()) * 1.2 : lt - tl.finaleAt)

  drawOverlays(ctx, W, H, s, t, { lights: true })
  return rect
}

function drawCurtains(ctx: Ctx, W: number, H: number, u: number) {
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? 0 : W
    const wCur = W * 0.13
    ctx.save()
    ctx.fillStyle = linear(ctx, x0, 0, x0 - side * wCur, 0, [[0, '#4a0710'], [0.5, '#8e1424'], [1, '#5a0a14']])
    ctx.beginPath()
    ctx.moveTo(x0, 0)
    ctx.lineTo(x0 - side * wCur, 0)
    ctx.quadraticCurveTo(x0 - side * wCur * 0.7, H * 0.5, x0 - side * wCur * 1.1, H * 0.86)
    ctx.lineTo(x0, H * 0.86)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'
    ctx.lineWidth = 4 * u
    for (let i = 1; i < 4; i++) {
      ctx.beginPath()
      ctx.moveTo(x0 - side * wCur * (i / 4), 0)
      ctx.quadraticCurveTo(x0 - side * wCur * (i / 4) * 0.8, H * 0.5, x0 - side * wCur * (i / 4) * 1.1, H * 0.86)
      ctx.stroke()
    }
    ctx.restore()
  }
  // valance
  const vh = H * 0.1
  ctx.fillStyle = linear(ctx, 0, 0, 0, vh, [[0, '#5a0a14'], [1, '#a3182b']])
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(W, 0)
  ctx.lineTo(W, vh)
  const n = 7
  for (let i = n; i > 0; i--) {
    const x1 = (W * i) / n
    const x0 = (W * (i - 1)) / n
    ctx.quadraticCurveTo((x0 + x1) / 2, vh + 34 * u, x0, vh)
  }
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = '#e8b84a'
  ctx.lineWidth = 6 * u
  ctx.stroke()
}

// ================================================================ 3. Three-beat camera-push storyboard

function renderStoryboard(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs): Rect | null {
  const u = unit(W)
  const t = inp.t
  const tl = timelineOf(inp, 'storyboard')
  const [b1, b2] = tl.beats
  const settled = inp.still || !!loopSeconds()
  const lt = settled ? b2 + 4 : localTime(inp, tl)

  // camera: wide dolly-in → medium → close-up on the face
  const rect0 = placeSubject(W, H, s, { ...inp, animateStill: inp.animateStill && lt > b1 })
  const face = rect0 ? { x: rect0.x + rect0.w / 2, y: rect0.y + rect0.h * 0.28 } : { x: W / 2, y: H * 0.45 }
  const mid = rect0 ? { x: rect0.x + rect0.w / 2, y: rect0.y + rect0.h * 0.45 } : { x: W / 2, y: H / 2 }
  let zoom: number
  let fx: number
  let fy: number
  if (lt < b1) {
    const k = easeInOut(lt / b1)
    zoom = lerp(1, 1.16, k)
    fx = W / 2
    fy = lerp(H * 0.42, H / 2, k)
  } else if (lt < b2) {
    const k = easeInOut((lt - b1) / 1.4)
    const drift = (lt - b1) / (b2 - b1)
    zoom = lerp(1.16, 1.12 + drift * 0.08, k)
    fx = lerp(W / 2, lerp(W / 2, mid.x, 0.5), k)
    fy = lerp(H / 2, lerp(H / 2, mid.y, 0.5), k)
  } else {
    const k = easeInOut((lt - b2) / 1.3)
    zoom = lerp(1.2, 1.42, k) + (settled ? Math.sin(ph(t, 0.6)) * 0.01 : 0)
    // keep the face clear of the sign-off text: below centre when the text is on top
    const faceScreenY = s.text.position === 'top' ? 0.62 : 0.38
    fx = lerp(lerp(W / 2, mid.x, 0.5), face.x, k)
    fy = lerp(lerp(H / 2, mid.y, 0.5), face.y - ((faceScreenY - 0.5) * H) / zoom, k)
  }
  const hw = W / (2 * zoom)
  const hh = H / (2 * zoom)
  fx = Math.min(W - hw, Math.max(hw, fx))
  fy = Math.min(H - hh, Math.max(hh, fy))

  // ---- world (moves with the camera)
  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.scale(zoom, zoom)
  ctx.translate(-fx, -fy)
  drawBackground(ctx, W, H, inp.bg, t)
  let rect: Rect | null = null
  if (rect0) {
    const appear = settled ? 1 : easeInOut((lt - b1 + 0.2) / 1.1)
    if (appear > 0) {
      // soft key light behind the subject
      glow(ctx, rect0.x + rect0.w / 2, rect0.y + rect0.h * 0.4, rect0.h * 0.7, '#ffd9a0', 0.35 * appear)
      rect = { ...rect0, y: rect0.y + (1 - appear) * H * 0.08 }
      ctx.save()
      ctx.globalAlpha = appear
      drawSubjectAt(ctx, W, s, inp, rect)
      ctx.restore()
    }
  } else if (inp.showPlaceholder && lt >= b1) drawPlaceholder(ctx, W, H, s.transform)
  if (s.effects.snow) drawSnow(ctx, W, H, t)
  ctx.restore()

  // ---- screen space
  const vig = lt < b1 ? 0.25 : lerp(0.25, 0.6, easeInOut((lt - b1) / 1.5))
  vignette(ctx, W, H, vig)
  // cinematic letterbox in the establishing shot
  const lb = lt < b1 ? 1 : 1 - easeInOut((lt - b1) / 1)
  if (lb > 0) {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, W, H * 0.075 * lb)
    ctx.fillRect(0, H - H * 0.075 * lb, W, H * 0.075 * lb)
  }
  // establishing title
  if (!settled && lt < b1) {
    const a = clamp01(Math.min((lt - 0.6) / 0.8, (b1 - 0.3 - lt) / 0.6))
    if (a > 0) {
      ctx.save()
      ctx.globalAlpha = a
      ctx.textAlign = 'center'
      ctx.fillStyle = '#fff6dc'
      ctx.shadowColor = 'rgba(0,0,0,0.6)'
      ctx.shadowBlur = 16 * u
      ctx.font = `italic 600 ${44 * u}px "Playfair Display", Georgia, serif`
      ctx.fillText('This Christmas…', W / 2, H * 0.5)
      ctx.restore()
    }
  }
  // lower-third caption while the greeting plays
  if (!settled && lt > b1 + 1 && lt < b2 - 0.2 && s.text.subtitle.trim()) {
    const k = easeOutBack((lt - b1 - 1) / 0.7)
    const out = clamp01((b2 - 0.2 - lt) / 0.4)
    ctx.save()
    ctx.globalAlpha = out
    ctx.font = `600 ${40 * u}px Fredoka, sans-serif`
    const tw = ctx.measureText(s.text.subtitle).width
    const x = lerp(-tw - 80 * u, 60 * u, k)
    const y = H * 0.86
    ctx.fillStyle = 'rgba(20,40,30,0.8)'
    roundRect(ctx, x - 24 * u, y - 52 * u, tw + 48 * u, 74 * u, 18 * u)
    ctx.fill()
    ctx.fillStyle = '#e8b84a'
    ctx.fillRect(x - 24 * u, y - 52 * u, 8 * u, 74 * u)
    ctx.fillStyle = '#fff6dc'
    ctx.fillText(s.text.subtitle, x, y)
    ctx.restore()
  }
  // sign-off: ornament reveal + kinetic greeting text
  if (lt >= b2) {
    drawOrnaments(ctx, W, H, settled ? 3 : lt - b2, t)
    drawKineticTitle(ctx, W, H, s, settled ? 5 : lt - b2 - 0.3, t)
  }
  drawOverlays(ctx, W, H, s, t, { snow: true, greeting: true })
  return rect ? rect : null
}

function drawOrnaments(ctx: Ctx, W: number, H: number, age: number, t: number) {
  const u = unit(W)
  const xs = [0.09, 0.2, 0.8, 0.91]
  const lens = [0.3, 0.42, 0.36, 0.26]
  const cols = ['#d62839', '#e8b84a', '#2a9d8f', '#7b5cff']
  xs.forEach((xf, i) => {
    const k = easeOutBounce((age - i * 0.15) / 1.1)
    if (k <= 0) return
    const L = lens[i] * H * k
    const sw = Math.sin(ph(t, 1.8) + i) * 0.06 * (0.4 + 0.6 * Math.exp(-age * 0.5))
    const x0 = xf * W
    const x = x0 + Math.sin(sw) * L
    const y = Math.cos(sw) * L
    ctx.strokeStyle = 'rgba(255,240,200,0.8)'
    ctx.lineWidth = 2 * u
    ctx.beginPath()
    ctx.moveTo(x0, 0)
    ctx.lineTo(x, y)
    ctx.stroke()
    const r = (i % 2 ? 34 : 42) * u
    ctx.fillStyle = '#c9a227'
    ctx.fillRect(x - r * 0.3, y, r * 0.6, r * 0.35)
    circle(ctx, x, y + r * 1.25, r, radial(ctx, x - r * 0.35, y + r * 0.9, r * 0.1, r * 1.2, [[0, '#ffffff'], [0.25, cols[i]], [1, '#2a0a10']]))
    glow(ctx, x - r * 0.3, y + r * 0.9, r * 0.5, '#ffffff', 0.35)
  })
}

function drawKineticTitle(ctx: Ctx, W: number, H: number, s: RenderSettings, age: number, t: number) {
  if (age < 0) return
  const u = unit(W)
  const title = s.text.title.trim() || 'Merry Christmas!'
  let size = 130 * u
  ctx.save()
  ctx.font = `700 ${size}px "${s.text.font}", Georgia, serif`
  const full = ctx.measureText(title).width
  if (full > W * 0.9) {
    size *= (W * 0.9) / full
    ctx.font = `700 ${size}px "${s.text.font}", Georgia, serif`
  }
  const width = ctx.measureText(title).width
  const y = s.text.position === 'top' ? H * 0.2 : H * 0.8
  let x = W / 2 - width / 2
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  const chars = [...title]
  chars.forEach((ch, i) => {
    const cw = ctx.measureText(ch).width
    const k = easeOutBack((age - i * 0.06) / 0.55)
    if (k > 0.001) {
      ctx.save()
      ctx.translate(x + cw / 2, y - (1 - k) * 140 * u)
      ctx.rotate((1 - clamp01(k)) * (i % 2 ? 0.5 : -0.5))
      ctx.scale(0.4 + 0.6 * k, 0.4 + 0.6 * k)
      ctx.globalAlpha = clamp01(k * 1.5)
      ctx.strokeStyle = 'rgba(22,58,43,0.9)'
      ctx.lineWidth = 12 * u
      ctx.shadowColor = 'rgba(0,0,0,0.5)'
      ctx.shadowBlur = 18 * u
      ctx.strokeText(ch, -cw / 2, 0)
      ctx.shadowColor = 'transparent'
      // shimmer sweeping across the settled letters
      const sh = 0.5 + 0.5 * Math.sin(ph(t, 2.2) - i * 0.45)
      ctx.fillStyle = sh > 0.85 ? '#fff6d0' : s.text.color
      ctx.fillText(ch, -cw / 2, 0)
      ctx.restore()
    }
    x += cw
  })
  const subA = clamp01((age - chars.length * 0.06 - 0.3) / 0.6)
  if (subA > 0 && s.text.subtitle.trim()) {
    ctx.globalAlpha = subA
    ctx.textAlign = 'center'
    ctx.font = `600 ${46 * u}px Fredoka, sans-serif`
    ctx.fillStyle = s.text.color
    ctx.shadowColor = 'rgba(0,0,0,0.6)'
    ctx.shadowBlur = 10 * u
    ctx.fillText(s.text.subtitle, W / 2, y + 74 * u)
  }
  ctx.restore()
}

// ================================================================ 4. Pop-up paper-craft diorama

function renderPaperCraft(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs): Rect | null {
  const u = unit(W)
  // stop-motion: everything moves on 12 fps steps, each layer with a tiny hand-placed jitter
  const loop = loopSeconds()
  let step: number
  let tq: number
  if (loop) {
    // whole number of steps per GIF loop so it wraps seamlessly
    const n = Math.round(loop * 12)
    step = ((Math.floor((inp.t / loop) * n) % n) + n) % n
    tq = (step / n) * loop
  } else {
    step = Math.floor(inp.t * 12)
    tq = step / 12
  }
  const jit = (layer: number) => {
    const r = mulberry32(step * 31 + layer * 7)
    return { dx: (r() - 0.5) * 3 * u, dy: (r() - 0.5) * 3 * u, rot: (r() - 0.5) * 0.004 }
  }
  const layer = (n: number, draw: () => void) => {
    const j = jit(n)
    ctx.save()
    ctx.translate(W / 2 + j.dx, H / 2 + j.dy)
    ctx.rotate(j.rot)
    ctx.translate(-W / 2, -H / 2)
    draw()
    ctx.restore()
  }
  const paperShadow = (blur = 16, off = 8) => {
    ctx.shadowColor = 'rgba(40,20,10,0.38)'
    ctx.shadowBlur = blur * u
    ctx.shadowOffsetY = off * u
    ctx.shadowOffsetX = off * 0.4 * u
  }

  // back plane: the chosen scene, printed on matte paper
  drawBackground(ctx, W, H, inp.bg, tq)
  ctx.fillStyle = 'rgba(255,246,228,0.16)'
  ctx.fillRect(0, 0, W, H)

  // far hills
  layer(1, () => {
    paperShadow(18, 6)
    ctx.fillStyle = '#e9f0f5'
    ctx.beginPath()
    ctx.moveTo(0, H)
    ctx.lineTo(0, H * 0.66)
    ctx.bezierCurveTo(W * 0.2, H * 0.58, W * 0.35, H * 0.7, W * 0.55, H * 0.63)
    ctx.bezierCurveTo(W * 0.75, H * 0.56, W * 0.9, H * 0.66, W, H * 0.61)
    ctx.lineTo(W, H)
    ctx.closePath()
    ctx.fill()
  })
  // row of felt trees
  layer(2, () => {
    const rt = mulberry32(42)
    for (let i = 0; i < 8; i++) {
      const x = (i + 0.5) * (W / 8) + (rt() - 0.5) * 40 * u
      if (Math.abs(x - s.transform.x * W) < W * 0.16) continue // leave room for the subject
      const h = (170 + rt() * 140) * u
      const base = H * 0.72 + rt() * 20 * u
      paperTree(ctx, x, base, h, i % 2 ? '#2f7d4f' : '#3d9a62', u, paperShadow)
    }
  })
  // subject: a paper cut-out with a white border
  const rect = placeSubject(W, H, s, { ...inp, t: tq })
  if (rect) {
    layer(3, () => {
      if (inp.subject!.masked) {
        const cut = paperCutout(inp, rect, u)
        ctx.save()
        paperShadow(20, 10)
        ctx.drawImage(cut, rect.x - cut.width / 2 + rect.w / 2, rect.y - (cut.height - rect.h) / 2)
        ctx.restore()
        drawAccessories(ctx, W, s, { ...inp, t: tq }, rect)
      } else {
        drawSubjectAt(ctx, W, s, { ...inp, t: tq }, rect)
      }
    })
  } else if (inp.showPlaceholder) drawPlaceholder(ctx, W, H, s.transform)

  // front snowbank with paper presents and candy canes
  layer(4, () => {
    paperShadow(14, -4)
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.moveTo(0, H)
    ctx.lineTo(0, H * 0.88)
    for (let i = 0; i <= 6; i++) ctx.quadraticCurveTo(W * (i / 6 - 1 / 12), H * (0.84 + (i % 2) * 0.03), W * (i / 6), H * 0.88)
    ctx.lineTo(W, H)
    ctx.closePath()
    ctx.fill()
    ctx.shadowColor = 'transparent'
    paperShadow(10, 6)
    paperPresent(ctx, W * 0.1, H * 0.86, 120 * u, '#d62839', '#ffd84d')
    paperPresent(ctx, W * 0.82, H * 0.87, 100 * u, '#2a6fdb', '#ffffff')
    paperCandyCane(ctx, W * 0.24, H * 0.87, 150 * u, u)
    paperCandyCane(ctx, W * 0.72, H * 0.88, 120 * u, u)
  })
  // hanging paper stars bobbing on strings
  layer(5, () => {
    const xs = [0.16, 0.38, 0.62, 0.84]
    xs.forEach((xf, i) => {
      const L = H * (0.1 + (i % 2) * 0.06) + Math.sin(ph(tq, 1.6) + i * 1.7) * 10 * u
      ctx.strokeStyle = 'rgba(80,60,40,0.7)'
      ctx.lineWidth = 2 * u
      ctx.beginPath()
      ctx.moveTo(xf * W, 0)
      ctx.lineTo(xf * W, L)
      ctx.stroke()
      ctx.save()
      paperShadow(8, 5)
      ctx.translate(xf * W, L + 30 * u)
      ctx.rotate(Math.sin(ph(tq, 1.2) + i) * 0.2)
      star(ctx, 0, 0, 34 * u, i % 2 ? '#ffd84d' : '#ffffff')
      ctx.restore()
    })
  })
  // paper-dot snow, on the same stop-motion steps
  if (s.effects.snow) drawSnow(ctx, W, H, tq)
  // felt / paper grain over everything
  ctx.save()
  ctx.globalAlpha = 0.16
  ctx.globalCompositeOperation = 'multiply'
  ctx.fillStyle = ctx.createPattern(grainTile(), 'repeat')!
  ctx.fillRect(0, 0, W, H)
  ctx.restore()

  drawOverlays(ctx, W, H, s, tq, { snow: true })
  return rect
}

function paperTree(ctx: Ctx, x: number, base: number, h: number, color: string, u: number, shadow: (b?: number, o?: number) => void) {
  ctx.save()
  shadow(12, 6)
  ctx.fillStyle = '#7a4a2a'
  ctx.fillRect(x - 10 * u, base - h * 0.12, 20 * u, h * 0.14)
  for (let i = 0; i < 3; i++) {
    const w = h * (0.62 - i * 0.14)
    const y = base - h * 0.1 - i * h * 0.26
    ctx.fillStyle = i % 2 ? color : shade(color)
    ctx.beginPath()
    ctx.moveTo(x - w / 2, y)
    ctx.lineTo(x, y - h * 0.42)
    ctx.lineTo(x + w / 2, y)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

const shade = (hex: string) => (hex === '#2f7d4f' ? '#28693f' : '#337f50')

function paperPresent(ctx: Ctx, x: number, base: number, s: number, col: string, ribbon: string) {
  ctx.fillStyle = col
  ctx.fillRect(x - s / 2, base - s, s, s)
  ctx.shadowColor = 'transparent'
  ctx.fillStyle = ribbon
  ctx.fillRect(x - s * 0.08, base - s, s * 0.16, s)
  ctx.fillRect(x - s / 2, base - s * 0.58, s, s * 0.16)
  ctx.beginPath()
  ctx.ellipse(x - s * 0.16, base - s - s * 0.08, s * 0.18, s * 0.1, -0.4, 0, Math.PI * 2)
  ctx.ellipse(x + s * 0.16, base - s - s * 0.08, s * 0.18, s * 0.1, 0.4, 0, Math.PI * 2)
  ctx.fill()
}

function paperCandyCane(ctx: Ctx, x: number, base: number, h: number, u: number) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineWidth = 22 * u
  ctx.strokeStyle = '#ffffff'
  ctx.beginPath()
  ctx.moveTo(x, base)
  ctx.lineTo(x, base - h)
  ctx.arc(x + 30 * u, base - h, 30 * u, Math.PI, 0)
  ctx.stroke()
  ctx.shadowColor = 'transparent'
  ctx.setLineDash([16 * u, 16 * u])
  ctx.strokeStyle = '#d62839'
  ctx.stroke()
  ctx.restore()
}

let grain: HTMLCanvasElement | null = null
function grainTile(): HTMLCanvasElement {
  if (grain) return grain
  grain = document.createElement('canvas')
  grain.width = grain.height = 160
  const g = grain.getContext('2d')!
  const img = g.createImageData(160, 160)
  const r = mulberry32(3)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 200 + r() * 55
    img.data[i] = v
    img.data[i + 1] = v * 0.97
    img.data[i + 2] = v * 0.92
    img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  // a few felt fibres
  g.strokeStyle = 'rgba(120,90,60,0.35)'
  for (let i = 0; i < 40; i++) {
    g.beginPath()
    const x = r() * 160
    const y = r() * 160
    g.moveTo(x, y)
    g.lineTo(x + (r() - 0.5) * 18, y + (r() - 0.5) * 18)
    g.stroke()
  }
  return grain
}

/** The masked subject as a white-bordered paper cut-out. */
function paperCutout(inp: RenderInputs, rect: Rect, u: number): HTMLCanvasElement {
  const subj = inp.subject!
  const b = Math.max(4, Math.round(9 * u))
  const w = Math.round(rect.w + b * 2)
  const h = Math.round(rect.h + b * 2)
  const out = scratchCanvas('paper-out', w, h)
  const sil = scratchCanvas('paper-sil', w, h)
  const sctx = sil.getContext('2d')!
  sctx.save()
  if (subj.mirror) {
    sctx.translate(b + rect.w, b)
    sctx.scale(-1, 1)
  } else sctx.translate(b, b)
  sctx.drawImage(subj.canvas, 0, 0, rect.w, rect.h)
  sctx.restore()
  const octx = out.getContext('2d')!
  // white border: the silhouette, filled white, stamped around in a circle
  const white = scratchCanvas('paper-white', w, h)
  const wctx = white.getContext('2d')!
  wctx.drawImage(sil, 0, 0)
  wctx.globalCompositeOperation = 'source-in'
  wctx.fillStyle = '#fffdf8'
  wctx.fillRect(0, 0, w, h)
  wctx.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    octx.drawImage(white, Math.cos(a) * b, Math.sin(a) * b)
  }
  octx.drawImage(sil, 0, 0)
  return out
}

// ================================================================ 5. Before & after aurora wipe

function renderAurora(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs): Rect | null {
  const u = unit(W)
  const t = inp.t
  const tl = timelineOf(inp, 'aurora')
  const loop = loopSeconds()
  let p: number
  if (inp.still) p = 0.56
  else if (loop) {
    // there and back again within one GIF loop, holding at each end
    const k = 0.5 - 0.5 * Math.cos(ph(t, (2 * Math.PI) / loop))
    p = easeInOut((k - 0.15) / 0.7)
  } else {
    const lt = localTime(inp, tl)
    p = easeInOut((lt - 1.3) / 2.6)
  }

  // "after": the festive persona in the Christmas scene
  const after = scratchCanvas('aurora-after', W, H)
  const actx = after.getContext('2d')!
  drawBackground(actx, W, H, inp.bg, t)
  const rect = placeSubject(W, H, s, inp)
  if (rect) drawSubjectAt(actx, W, s, inp, rect)
  else if (inp.showPlaceholder) drawPlaceholder(actx, W, H, s.transform)

  // "before": the original cozy photo / clip, untouched
  if (inp.subject) {
    ctx.save()
    if (inp.subject.mirror) {
      ctx.translate(W, 0)
      ctx.scale(-1, 1)
    }
    drawCover(ctx, inp.subject.raw, W, H, inp.subject.raw.width, inp.subject.raw.height)
    ctx.restore()
    ctx.fillStyle = 'rgba(255,170,90,0.1)'
    ctx.fillRect(0, 0, W, H)
    vignette(ctx, W, H, 0.45, '40,20,10')
  } else {
    ctx.save()
    ctx.filter = 'grayscale(0.85) brightness(0.8)'
    ctx.drawImage(after, 0, 0)
    ctx.restore()
  }

  // the wipe: a slanted edge sweeping left → right
  const slope = 0.32
  const e = lerp(-W * 0.35, W * 1.35, p)
  const edgeX = (y: number) => e + (y - H / 2) * slope
  if (p > 0.001) {
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(-10, -10)
    ctx.lineTo(edgeX(-10), -10)
    ctx.lineTo(edgeX(H + 10), H + 10)
    ctx.lineTo(-10, H + 10)
    ctx.closePath()
    ctx.clip()
    ctx.drawImage(after, 0, 0)
    ctx.restore()
  }
  if (p > 0.001 && p < 0.999) {
    // aurora shimmer ribbons
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    const ribbons: [string, number, number][] = [
      ['rgba(70,255,170,0.35)', 90, 0],
      ['rgba(90,190,255,0.4)', 44, 1.7],
      ['rgba(200,110,255,0.35)', 26, 3.1],
      ['rgba(255,255,255,0.6)', 7, 0.6],
    ]
    for (const [col, width, phase] of ribbons) {
      ctx.strokeStyle = col
      ctx.lineWidth = width * u
      ctx.shadowColor = col
      ctx.shadowBlur = 30 * u
      ctx.beginPath()
      for (let y = -20; y <= H + 20; y += 18 * u) {
        const x = edgeX(y) + Math.sin(y / (120 * u) + ph(t, 3) + phase) * 18 * u
        if (y === -20) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
    ctx.restore()
    // candy-cane stripe riding the edge
    ctx.save()
    const sw = 16 * u
    ctx.beginPath()
    ctx.moveTo(edgeX(-10) - sw, -10)
    ctx.lineTo(edgeX(-10), -10)
    ctx.lineTo(edgeX(H + 10), H + 10)
    ctx.lineTo(edgeX(H + 10) - sw, H + 10)
    ctx.closePath()
    ctx.clip()
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = '#d62839'
    const off = ((t * 60 * u) % (40 * u)) - 40 * u
    for (let y = off - W; y < H + W; y += 40 * u) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(W, y + W * 0.6)
      ctx.lineTo(W, y + W * 0.6 + 18 * u)
      ctx.lineTo(0, y + 18 * u)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
    // sparkles flying off the edge
    const rs = mulberry32(21)
    for (let i = 0; i < 22; i++) {
      const y = rs() * H
      const x = edgeX(y) + (rs() - 0.2) * 60 * u
      const tw = 0.5 + 0.5 * Math.sin(ph(t, 6 + rs() * 4) + i)
      glow(ctx, x, y, 22 * u, '#d9fff0', 0.5 * tw)
      star(ctx, x, y, (6 + tw * 6) * u, '#ffffff', 4, 0.35)
    }
  }
  // "before" / "after" tags
  ctx.save()
  ctx.font = `700 ${30 * u}px Fredoka, sans-serif`
  const tag = (label: string, x: number, align: CanvasTextAlign, a: number) => {
    if (a <= 0) return
    ctx.globalAlpha = a
    ctx.textAlign = align
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
    const tw = ctx.measureText(label).width
    roundRect(ctx, align === 'left' ? x - 14 * u : x - tw - 14 * u, H * 0.47 - 34 * u, tw + 28 * u, 48 * u, 24 * u)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.fillText(label, x, H * 0.47)
  }
  if (!inp.still) {
    tag('BEFORE', W - 50 * u, 'right', clamp01((0.6 - p) * 4) * (inp.subject ? 1 : 0))
    tag('AFTER ✨', 50 * u, 'left', clamp01((p - 0.4) * 4) * (loop ? 1 : clamp01((1 - p) * 10)))
  }
  ctx.restore()

  // the card's overlays (greeting, frame, lights…) belong to the "after" side;
  // the "before" side only gets the falling snow
  const sidePath = (after: boolean) => {
    ctx.beginPath()
    const xEdge = after ? -10 : W + 10
    ctx.moveTo(xEdge, -10)
    ctx.lineTo(edgeX(-10), -10)
    ctx.lineTo(edgeX(H + 10), H + 10)
    ctx.lineTo(xEdge, H + 10)
    ctx.closePath()
  }
  if (inp.still) {
    // a still before/after card: greeting, frame and badge span the whole picture
    drawOverlays(ctx, W, H, s, t)
    return rect
  }
  if (p < 0.999) {
    ctx.save()
    sidePath(false)
    ctx.clip()
    if (s.effects.snow) drawSnow(ctx, W, H, t)
    ctx.restore()
  }
  if (p > 0.001) {
    ctx.save()
    if (p < 0.999) {
      sidePath(true)
      ctx.clip()
    }
    drawOverlays(ctx, W, H, s, t)
    ctx.restore()
  }
  return rect
}
