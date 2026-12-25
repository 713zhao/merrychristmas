// "Santa's Sleigh Ride": you are Santa! Your face appears inside Santa's hat and beard
// as the sleigh and reindeer fly over snowy rooftops on Christmas Eve, dropping
// presents. Video shots: fly-in (wide) → close-up for your voice greeting →
// pull back, and the sleigh flies off across the full moon as the title writes in.
//
// The sleigh, reindeer and sky are pre-rendered 3D-movie-style art (Gemini, keyed and
// trimmed) in /public/sprites; everything else is drawn procedurally.

import { loopSeconds, mulberry32, ph, present, radial, star, type Ctx } from './draw'
import type { Rect } from './faceFilters'
import { drawGrade, drawTitle } from './cinema'
import { drawSnow } from './overlays'
import { clamp01, drawOverlays, easeInOut, lerp, scratchCanvas, unit, type RenderInputs, type RenderSettings, type Timeline } from './layers'

// ================================================================ assets

const ASSETS = { sleigh: '/sprites/sleigh.webp', deerA: '/sprites/deer-a.webp', deerB: '/sprites/deer-b.webp', sky: '/sprites/sky.jpg' }
type AssetKey = keyof typeof ASSETS
const imgs: Partial<Record<AssetKey, HTMLImageElement>> = {}
let loading: Promise<void> | null = null

/** Starts (or waits for) loading the sleigh-ride art. Safe to call often. */
export function loadSleighAssets(): Promise<void> {
  if (!loading) {
    loading = Promise.all(
      (Object.keys(ASSETS) as AssetKey[]).map(
        (k) =>
          new Promise<void>((res) => {
            const im = new Image()
            im.decoding = 'async'
            im.onload = () => {
              imgs[k] = im
              res()
            }
            im.onerror = () => res()
            im.src = ASSETS[k]
          }),
      ),
    ).then(() => undefined)
  }
  return loading
}

const ready = (im?: HTMLImageElement): im is HTMLImageElement => !!im && im.complete && im.naturalWidth > 0

// Sleigh sprite geometry (pixels of sleigh.webp, 899 × 760)
const SW = 899
const SH = 760
const SC = { x: SW / 2, y: SH / 2 }
/** Santa's face in the sprite: where your face goes */
const HOLE = { x: 432, y: 98, rx: 55, ry: 64 }
const HAND = { x: 365, y: 258 }
const SACK = { x: 150, y: 150 }
const RUNNER = { x: 70, y: 600 }
/** reindeer, relative to the sleigh centre, in sleigh-sprite pixels */
const DEER = [
  { key: 'deerB' as const, x: 960, y: -470, w: 420, collar: { x: 0.42, y: 0.4 }, nose: { x: 0.975, y: 0.31 }, phase: 1.3 },
  { key: 'deerA' as const, x: 570, y: -235, w: 520, collar: { x: 0.51, y: 0.43 }, nose: { x: 0.785, y: 0.31 }, phase: 0 },
]

// ================================================================ shots

interface Shot {
  /** where Santa's face is on screen (0..1 of W/H) */
  fx: number
  fy: number
  /** sleigh width as a fraction of the size unit */
  w: number
  /** rotation (radians, negative = climbing) */
  rot: number
  /** 0 = full colour, 1 = dark silhouette */
  sil: number
}

const OFF: Shot = { fx: -0.55, fy: 0.95, w: 0.62, rot: -0.38, sil: 0 }
const WIDE: Shot = { fx: 0.26, fy: 0.6, w: 0.62, rot: -0.33, sil: 0 }
const CLOSE: Shot = { fx: 0.5, fy: 0.42, w: 2.0, rot: -0.08, sil: 0 }

const mix = (a: Shot, b: Shot, k: number): Shot => {
  const e = easeInOut(k)
  return { fx: lerp(a.fx, b.fx, e), fy: lerp(a.fy, b.fy, e), w: lerp(a.w, b.w, e), rot: lerp(a.rot, b.rot, e), sil: lerp(a.sil, b.sil, e) }
}

export const SLEIGH_VOICE_AT = 3.2

/** Timeline: fly-in, close-up for the voice, then the fly-off across the moon. */
export function sleighTimeline(voiceDur: number): Timeline {
  const closeStart = 4.4
  const closeEnd = Math.max(voiceDur > 0 ? SLEIGH_VOICE_AT + voiceDur + 0.4 : 0, 7.6)
  const flyOff = closeEnd + 1.4
  const duration = Math.round((flyOff + 4) * 10) / 10
  return { duration, voiceDelay: voiceDur > 0 ? SLEIGH_VOICE_AT : 0, beats: [closeStart, closeEnd], finaleAt: flyOff, swellAt: flyOff }
}

/** Where the full moon is in the sky picture (0..1), mapped through "cover" to the frame. */
function moonOnScreen(W: number, H: number): { x: number; y: number } {
  const sky = imgs.sky
  const iw = sky?.naturalWidth || 768
  const ih = sky?.naturalHeight || 1344
  const s = Math.max(W / iw, H / ih)
  const ox = (W - iw * s) / 2
  const oy = (H - ih * s) / 2
  return { x: (ox + 0.5 * iw * s) / W, y: (oy + 0.2 * ih * s) / H }
}

function shotAt(lt: number, tl: Timeline, W: number, H: number, still: boolean): Shot {
  if (still || loopSeconds()) return WIDE
  const [c0, c1] = tl.beats
  const fly = tl.finaleAt
  if (lt < 2.4) return mix(OFF, WIDE, lt / 2.4)
  if (lt < c0 - 1.4) return WIDE
  if (lt < c0) return mix(WIDE, CLOSE, (lt - (c0 - 1.4)) / 1.4)
  if (lt < c1) return CLOSE
  if (lt < fly) return mix(CLOSE, WIDE, (lt - c1) / (fly - c1))
  const m = moonOnScreen(W, H)
  const MOON: Shot = { fx: m.x - 0.02, fy: Math.max(m.y + 0.01, 0.26), w: 0.17, rot: -0.2, sil: 1 }
  const k = (lt - fly) / 3
  if (k < 1) {
    // fly up towards the moon, shrinking into a silhouette
    const e = easeInOut(k)
    return { fx: lerp(WIDE.fx, MOON.fx, e), fy: lerp(WIDE.fy, MOON.fy, e) - Math.sin(Math.PI * e) * 0.06, w: lerp(WIDE.w, MOON.w, e), rot: lerp(WIDE.rot, MOON.rot, e), sil: clamp01((e - 0.45) / 0.45) }
  }
  return { ...MOON, fx: MOON.fx + (lt - fly - 3) * 0.05 }
}

/** Screen transform of the sleigh sprite for a shot (k = pixels per sprite pixel). */
function placement(shot: Shot, W: number, H: number, t: number) {
  const S = Math.min(W, H * 0.62)
  const k = (shot.w * S) / SW
  const bob = Math.sin(ph(t, 3)) * 10 * k
  const c = Math.cos(shot.rot)
  const sn = Math.sin(shot.rot)
  const ox = (HOLE.x - SC.x) * k
  const oy = (HOLE.y - SC.y) * k
  // sleigh centre so that the face lands on (fx, fy)
  const cx = shot.fx * W - (ox * c - oy * sn)
  const cy = shot.fy * H - (ox * sn + oy * c) + bob
  const toScreen = (x: number, y: number) => {
    const dx = (x - SC.x) * k
    const dy = (y - SC.y) * k
    return { x: cx + dx * c - dy * sn, y: cy + dx * sn + dy * c }
  }
  return { cx, cy, k, rot: shot.rot, toScreen }
}

// ================================================================ background

let roofCache: { key: string; c: HTMLCanvasElement } | null = null

/** A strip of snowy rooftops with warm windows and chimneys (tiles horizontally). */
function roofTile(W: number, H: number): HTMLCanvasElement {
  const tw = Math.round(W * 1.6)
  const th = Math.round(H * 0.3)
  const key = `${tw}x${th}`
  if (roofCache?.key === key) return roofCache.c
  const c = document.createElement('canvas')
  c.width = tw
  c.height = th
  const g = c.getContext('2d')!
  const u = W / 1080
  const rnd = mulberry32(77)
  const row = (base: number, hMin: number, hMax: number, wMin: number, wMax: number, body: string, light: number) => {
    let x = -20 * u
    while (x < tw) {
      const w = (wMin + rnd() * (wMax - wMin)) * u
      const h = (hMin + rnd() * (hMax - hMin)) * u
      const y = th - base * u - h
      const roof = h * (0.35 + rnd() * 0.25)
      g.fillStyle = body
      g.fillRect(x, y, w, th - y)
      // pitched roof with snow
      g.beginPath()
      g.moveTo(x - 8 * u, y + 2)
      g.lineTo(x + w / 2, y - roof)
      g.lineTo(x + w + 8 * u, y + 2)
      g.closePath()
      g.fill()
      g.fillStyle = '#e8f1ff'
      g.beginPath()
      g.moveTo(x - 10 * u, y + 4 * u)
      g.lineTo(x + w / 2, y - roof - 4 * u)
      g.lineTo(x + w + 10 * u, y + 4 * u)
      g.lineTo(x + w / 2, y - roof + 14 * u)
      g.closePath()
      g.fill()
      // chimney
      if (rnd() > 0.35) {
        const chx = x + w * (0.6 + rnd() * 0.2)
        const chy = y - roof * 0.55
        g.fillStyle = body
        g.fillRect(chx, chy - 34 * u, 22 * u, 40 * u)
        g.fillStyle = '#e8f1ff'
        g.fillRect(chx - 3 * u, chy - 40 * u, 28 * u, 8 * u)
      }
      // windows
      const cols = Math.max(1, Math.floor(w / (46 * u)))
      const rows = Math.max(1, Math.floor((h - 20 * u) / (52 * u)))
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          if (rnd() < 0.3) continue
          const wx = x + (w / cols) * (i + 0.5) - 9 * u
          const wy = y + 18 * u + j * 52 * u
          const glowc = rnd() > 0.2 ? '255,196,100' : '255,150,90'
          g.fillStyle = radial(g, wx + 9 * u, wy + 12 * u, 0, 30 * u, [[0, `rgba(${glowc},${0.45 * light})`], [1, `rgba(${glowc},0)`]])
          g.fillRect(wx - 25 * u, wy - 20 * u, 70 * u, 70 * u)
          g.fillStyle = `rgba(255,${glowc === '255,196,100' ? 214 : 170},120,${light})`
          g.fillRect(wx, wy, 18 * u, 24 * u)
        }
      }
      x += w + (4 + rnd() * 30) * u
    }
  }
  row(70, 90, 170, 110, 190, '#1a2747', 0.8)
  row(0, 120, 230, 150, 260, '#0d1530', 1)
  // snowy ground
  g.fillStyle = '#c9d8ef'
  g.fillRect(0, th - 16 * u, tw, 16 * u)
  roofCache = { key, c }
  return c
}

/** Scroll offset that loops seamlessly in GIFs. */
function scroll(t: number, speed: number, tile: number): number {
  const loop = loopSeconds()
  const v = loop ? (Math.max(1, Math.round((speed * loop) / tile)) * tile) / loop : speed
  return ((t * v) % tile + tile) % tile
}

function drawSky(ctx: Ctx, W: number, H: number, t: number, zoom: number) {
  const sky = imgs.sky
  ctx.save()
  ctx.translate(W / 2, H * 0.4)
  ctx.scale(zoom, zoom)
  ctx.translate(-W / 2, -H * 0.4)
  if (ready(sky)) {
    const s = Math.max(W / sky.naturalWidth, H / sky.naturalHeight)
    ctx.drawImage(sky, (W - sky.naturalWidth * s) / 2, (H - sky.naturalHeight * s) / 2, sky.naturalWidth * s, sky.naturalHeight * s)
  } else {
    ctx.fillStyle = '#0b1a3a'
    ctx.fillRect(0, 0, W, H)
  }
  ctx.restore()
  // twinkling stars and a breathing moon glow
  const u = unit(W)
  const rnd = mulberry32(3)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 40; i++) {
    const x = rnd() * W
    const y = rnd() * H * 0.55
    const tw = Math.max(0, Math.sin(ph(t, 1.2 + rnd() * 2.5) + i * 1.7))
    ctx.globalAlpha = tw * 0.9
    star(ctx, x, y, (4 + rnd() * 7) * u * tw, '#fff8e0', 4, 0.25)
  }
  const m = moonOnScreen(W, H)
  ctx.globalAlpha = 0.25 + 0.1 * Math.sin(ph(t, 0.9))
  ctx.fillStyle = radial(ctx, m.x * W, m.y * H, 0, W * 0.45, [[0, 'rgba(210,230,255,0.9)'], [1, 'rgba(210,230,255,0)']])
  ctx.fillRect(0, 0, W, H)
  ctx.restore()
}

function drawClouds(ctx: Ctx, W: number, H: number, t: number, near: boolean) {
  const tile = W * 1.8
  const off = scroll(t, W * (near ? 0.16 : 0.05), tile)
  const rnd = mulberry32(near ? 41 : 19)
  ctx.save()
  for (let i = 0; i < (near ? 4 : 6); i++) {
    const bx = rnd() * tile
    const y = (near ? 0.55 + rnd() * 0.15 : 0.25 + rnd() * 0.3) * H
    const r = (near ? 0.28 + rnd() * 0.2 : 0.16 + rnd() * 0.12) * W
    for (const rep of [0, tile]) {
      let x = bx - off + rep
      if (x > W + r) x -= tile * 2
      if (x < -r || x > W + r) continue
      ctx.globalAlpha = near ? 0.22 : 0.16
      for (let j = 0; j < 4; j++) {
        const px = x + (j - 1.5) * r * 0.45
        const py = y + Math.sin(j * 2.1) * r * 0.12
        ctx.fillStyle = radial(ctx, px, py, 0, r * 0.55, [[0, 'rgba(225,235,255,0.9)'], [1, 'rgba(225,235,255,0)']])
        ctx.beginPath()
        ctx.arc(px, py, r * 0.55, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  ctx.restore()
}

function drawRooftops(ctx: Ctx, W: number, H: number, t: number) {
  const tile = roofTile(W, H)
  const off = scroll(t, W * 0.3, tile.width)
  const y = H - tile.height
  ctx.drawImage(tile, -off, y)
  ctx.drawImage(tile, tile.width - off, y)
}

// ================================================================ you as Santa

let furCache: HTMLCanvasElement | null = null
/** Santa's own hat brim and beard edge from the sprite, drawn back over your face so it sits inside them. */
function furOverlay(sleigh: HTMLImageElement): HTMLCanvasElement {
  if (furCache) return furCache
  const x0 = HOLE.x - HOLE.rx - 20
  const y0 = HOLE.y - HOLE.ry - 20
  const w = HOLE.rx * 2 + 40
  const h = HOLE.ry * 2 + 40
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(sleigh, -x0, -y0)
  const img = g.getImageData(0, 0, w, h)
  const d = img.data
  const brimY = HOLE.y - HOLE.ry * 0.62 - y0
  const beardY = HOLE.y + HOLE.ry * 0.8 - y0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const r = d[i], gg = d[i + 1], b = d[i + 2]
      const mx = Math.max(r, gg, b)
      const mn = Math.min(r, gg, b)
      const furry = mx > 150 && mx - mn < 60
      let keep = 0
      if (furry && y < brimY) keep = 1
      else if (furry && y > beardY) keep = clamp01((y - beardY) / 10)
      d[i + 3] = Math.round(d[i + 3] * keep)
    }
  }
  g.putImageData(img, 0, 0)
  furCache = c
  ;(c as HTMLCanvasElement & { ox: number; oy: number }).ox = x0
  ;(c as HTMLCanvasElement & { ox: number; oy: number }).oy = y0
  return c
}

/** Your face, scaled and feathered into Santa's face opening (drawn in sprite pixel space). */
function drawFace(ctx: Ctx, inp: RenderInputs, k: number) {
  const subj = inp.subject
  const lm = subj?.faces[0]
  if (!subj || !lm?.length) return false
  let lx0 = 1, lx1 = 0, ly0 = 1, ly1 = 0
  for (const p of lm) {
    const x = subj.mirror ? 1 - p.x : p.x
    if (x < lx0) lx0 = x
    if (x > lx1) lx1 = x
    if (p.y < ly0) ly0 = p.y
    if (p.y > ly1) ly1 = p.y
  }
  const fw = (lx1 - lx0) * subj.width
  const fh = (ly1 - ly0) * subj.height
  if (fw < 4 || fh < 4) return false
  // render at screen resolution for a sharp face
  const res = Math.max(1, k)
  const cw = Math.ceil(HOLE.rx * 2 * res)
  const ch = Math.ceil(HOLE.ry * 2 * res)
  const c = scratchCanvas('sleigh-face', cw, ch)
  const g = c.getContext('2d')!
  const s = (HOLE.ry * 2 * 0.98 * res) / fh
  const fcx = ((lx0 + lx1) / 2) * subj.width
  const fcy = ((ly0 + ly1) / 2) * subj.height - fh * 0.04
  g.save()
  g.translate(cw / 2, ch / 2)
  g.scale(s, s)
  g.translate(-fcx, -fcy)
  if (subj.mirror) {
    g.translate(subj.width, 0)
    g.scale(-1, 1)
  }
  g.drawImage(subj.canvas, 0, 0, subj.width, subj.height)
  g.restore()
  // warm it up to match Santa's lighting
  g.globalCompositeOperation = 'source-atop'
  g.fillStyle = 'rgba(255,170,120,0.12)'
  g.fillRect(0, 0, cw, ch)
  // feathered oval
  g.globalCompositeOperation = 'destination-in'
  g.save()
  g.translate(cw / 2, ch / 2)
  g.scale(1, ch / cw)
  g.fillStyle = radial(g, 0, 0, cw * 0.36, cw / 2, [[0, 'rgba(0,0,0,1)'], [1, 'rgba(0,0,0,0)']])
  g.fillRect(-cw / 2, -cw / 2, cw, cw)
  g.restore()
  g.globalCompositeOperation = 'source-over'
  ctx.drawImage(c, HOLE.x - HOLE.rx, HOLE.y - HOLE.ry, HOLE.rx * 2, HOLE.ry * 2)
  return true
}

function drawTeam(ctx: Ctx, W: number, H: number, t: number, shot: Shot, inp: RenderInputs) {
  const sleigh = imgs.sleigh
  if (!ready(sleigh)) return
  const pl = placement(shot, W, H, t)
  ctx.save()
  if (shot.sil > 0.01) ctx.filter = `brightness(${(1 - shot.sil * 0.88).toFixed(3)})`
  ctx.translate(pl.cx, pl.cy)
  ctx.rotate(pl.rot)
  ctx.scale(pl.k, pl.k)
  ctx.translate(-SC.x, -SC.y)

  // reindeer (lead first, it's further away), galloping on their own rhythm
  const collars: { x: number; y: number }[] = []
  for (const d of DEER) {
    const im = imgs[d.key]
    if (!ready(im)) continue
    const dh = (d.w * im.naturalHeight) / im.naturalWidth
    const bob = Math.sin(ph(t, 5) + d.phase) * 16
    const tilt = Math.sin(ph(t, 5) + d.phase + 0.6) * 0.05
    const x = SC.x + d.x
    const y = SC.y + d.y + bob
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(tilt)
    ctx.drawImage(im, -d.w / 2, -dh / 2, d.w, dh)
    if (d.key === 'deerB' && shot.sil < 0.9) {
      // Rudolph's glowing nose
      const nx = -d.w / 2 + d.nose.x * d.w
      const ny = -dh / 2 + d.nose.y * dh
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.75 + 0.25 * Math.sin(ph(t, 6))
      ctx.fillStyle = radial(ctx, nx, ny, 0, 60, [[0, 'rgba(255,90,80,1)'], [0.3, 'rgba(255,40,40,0.6)'], [1, 'rgba(255,0,0,0)']])
      ctx.beginPath()
      ctx.arc(nx, ny, 60, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
    collars.push({ x: x - d.w / 2 + d.collar.x * d.w, y: y - dh / 2 + d.collar.y * dh })
  }
  // reins from Santa's hand
  ctx.strokeStyle = '#7a1d18'
  ctx.lineWidth = 5
  for (const cpt of collars) {
    ctx.beginPath()
    ctx.moveTo(HAND.x, HAND.y)
    ctx.quadraticCurveTo((HAND.x + cpt.x) / 2, Math.max(HAND.y, cpt.y) + 60, cpt.x, cpt.y)
    ctx.stroke()
  }
  ctx.fillStyle = '#f2c14e'
  for (const cpt of collars) {
    for (let i = 1; i < 4; i++) {
      const k = i / 4
      const x = (1 - k) * (1 - k) * HAND.x + 2 * (1 - k) * k * ((HAND.x + cpt.x) / 2) + k * k * cpt.x
      const y = (1 - k) * (1 - k) * HAND.y + 2 * (1 - k) * k * (Math.max(HAND.y, cpt.y) + 60) + k * k * cpt.y
      ctx.beginPath()
      ctx.arc(x, y, 7, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  ctx.drawImage(sleigh, 0, 0, SW, SH)
  if (shot.sil < 0.6 && drawFace(ctx, inp, pl.k)) {
    const fur = furOverlay(sleigh) as HTMLCanvasElement & { ox: number; oy: number }
    ctx.drawImage(fur, fur.ox, fur.oy)
  }
  ctx.restore()
}

// ================================================================ sparkles and presents

function drawTrail(ctx: Ctx, W: number, H: number, t: number, lt: number, tl: Timeline, still: boolean) {
  const u = unit(W)
  const step = 0.025
  const span = 1.3
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let j = Math.ceil(span / step); j >= 0; j--) {
    const age = j * step
    const te = t - age
    const shot = shotAt(still ? lt : lt - age, tl, W, H, still)
    const p = placement(shot, W, H, te).toScreen(RUNNER.x, RUNNER.y)
    const rnd = mulberry32(Math.round(te * 400) + 9)
    const fade = 1 - age / span
    const scale = shot.w
    for (let q = 0; q < 2; q++) {
      const x = p.x - age * W * 0.35 + (rnd() - 0.5) * 40 * u * scale
      const y = p.y + (rnd() - 0.5) * 30 * u * scale + age * age * H * 0.12
      ctx.globalAlpha = fade * (0.5 + rnd() * 0.5) * (1 - shot.sil * 0.6)
      if (rnd() > 0.5) star(ctx, x, y, (6 + rnd() * 10) * u * Math.min(1.4, scale) * fade, rnd() > 0.5 ? '#fff4c8' : '#ffd36b', 4, 0.3)
      else {
        ctx.fillStyle = rnd() > 0.5 ? '#ffe39a' : '#bfe8ff'
        ctx.beginPath()
        ctx.arc(x, y, (2 + rnd() * 4) * u * Math.min(1.4, scale), 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  ctx.restore()
}

const GIFT_COLORS: [string, string][] = [['#d62839', '#ffd84d'], ['#2a6fdb', '#ffffff'], ['#f2c14e', '#c1121f'], ['#ffffff', '#d62839'], ['#7b2cbf', '#ffd84d']]

/** Presents tossed from the sack, tumbling down to the rooftops with a sparkle. */
function drawGifts(ctx: Ctx, W: number, H: number, t: number, lt: number, tl: Timeline, still: boolean) {
  const loop = loopSeconds()
  const every = loop ? loop / 2 : 1.5
  const life = 2.8
  const u = unit(W)
  const now = still ? 1.1 : t
  const first = Math.floor((now - life) / every)
  for (let n = first; n <= Math.floor(now / every); n++) {
    const tn = n * every
    const age = now - tn
    if (age < 0 || age > life) continue
    const ltn = still ? lt : lt - age
    if (!still && !loop && (ltn < 1 || ltn > tl.finaleAt)) continue
    const shot = shotAt(ltn, tl, W, H, still)
    const p0 = placement(shot, W, H, tn).toScreen(SACK.x, SACK.y)
    const rnd = mulberry32(n * 7 + 3)
    const g = 0.55 * H
    const vx = (rnd() - 0.6) * 0.12 * W
    const vy = -(0.2 + rnd() * 0.1) * H
    const x = p0.x + vx * age
    const y = p0.y + vy * age + 0.5 * g * age * age
    const size = (80 + rnd() * 40) * u * Math.min(1.6, 0.5 + shot.w * 0.6)
    const ground = H * 0.88
    const [col, rib] = GIFT_COLORS[((n % 5) + 5) % 5]
    if (y < ground) {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(age * (rnd() > 0.5 ? 3 : -3))
      ctx.shadowColor = 'rgba(255,220,140,0.6)'
      ctx.shadowBlur = 16 * u
      present(ctx, -size / 2, -size / 2, size, size * 0.85, col, rib)
      ctx.restore()
    } else {
      // landed on a roof: a little puff of magic
      const tLand = (-vy + Math.sqrt(Math.max(0, vy * vy - 2 * g * (p0.y - ground)))) / g
      const k = clamp01((age - tLand) / 0.6)
      if (k < 1) {
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        const lx = p0.x + vx * tLand
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2
          ctx.globalAlpha = 1 - k
          star(ctx, lx + Math.cos(a) * 60 * u * k, ground + Math.sin(a) * 40 * u * k - 20 * u, 14 * u * (1 - k), '#ffe9a8', 4, 0.3)
        }
        ctx.restore()
      }
    }
  }
}

// ================================================================ the template

export function renderSleigh(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs, tl: Timeline, lt: number): Rect | null {
  void loadSleighAssets()
  const t = inp.t
  const still = !!inp.still
  const loop = loopSeconds()
  const movie = !still && !loop
  const shot = shotAt(lt, tl, W, H, still)

  drawSky(ctx, W, H, t, 1 + (shot.w - 0.62) * 0.06)
  drawClouds(ctx, W, H, t, false)
  drawRooftops(ctx, W, H, t)
  drawTrail(ctx, W, H, t, lt, tl, still)
  drawTeam(ctx, W, H, t, shot, inp)
  drawGifts(ctx, W, H, t, lt, tl, still)
  drawClouds(ctx, W, H, t, true)
  if (s.effects.snow) drawSnow(ctx, W, H, t)
  drawGrade(ctx, W, H, t, !loop)

  const since = movie ? lt - tl.finaleAt - 0.6 : 99
  if (since > 0) drawTitle(ctx, W, H, s, since, t)
  drawOverlays(ctx, W, H, s, t, { snow: true, lights: true, greeting: true })

  if (movie && lt < 0.8) {
    ctx.fillStyle = `rgba(0,0,0,${1 - easeInOut(lt / 0.8)})`
    ctx.fillRect(0, 0, W, H)
  }
  return null
}
