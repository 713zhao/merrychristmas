// "Movie Magic": a cinematic scene engine for the photo-quality scenes.
//
// Layers, back to front:
//   background (slow dolly-in, parallax, rack focus) → twinkling lights found in the
//   picture itself → volumetric light rays → far particles → you (colour-matched to the
//   scene, with a warm rim light and gentle breathing) → mid particles → fairy-dust
//   comet → near out-of-focus bokeh → colour grade, vignette, film grain →
//   shimmering gold movie title → opening titles, letterbox and light leak.
//
// Like every template it is a pure function of its inputs (plus small caches), so the
// preview, PNG, looping GIF and video export all match.

import { mulberry32, loopSeconds, ph, radial, linear, star, type Ctx } from './draw'
import type { Rect } from './faceFilters'
import { drawSnow, wrapLines } from './overlays'
import { theme } from './theme'
import { photoSceneByUrl, type SceneMood } from './photoScenes'
import {
  clamp01,
  drawAccessories,
  drawBackground,
  drawOverlays,
  drawPlaceholder,
  drawSubjectAt,
  easeInOut,
  headPosition,
  placeSubject,
  scratchCanvas,
  unit,
  type RenderInputs,
  type RenderSettings,
  type Timeline,
} from './layers'

/** Seconds of opening titles before the scene is fully in focus. */
export const CINEMA_INTRO = 2.2

// ================================================================ scene analysis

interface Spot { x: number; y: number; size: number; warm: boolean }
interface SceneInfo {
  spots: Spot[]
  /** average colour of the scene, 0..255 */
  avg: [number, number, number]
  /** where the brightest light comes from (0..1 of the frame) */
  light: { x: number; y: number }
  mood: SceneMood
}

const infoCache = new Map<string, SceneInfo>()

function moodOf(inp: RenderInputs): SceneMood {
  if (inp.bg.kind === 'image') return (inp.bg.img && photoSceneByUrl(inp.bg.img.src)?.mood) || 'snow'
  if (inp.bg.id === 'beach' || inp.bg.id === 'city') return 'tropical'
  if (inp.bg.id === 'fireplace' || inp.bg.id === 'workshop' || inp.bg.id === 'bokeh') return 'indoor'
  return 'snow'
}

/** Finds the bright little lights in the picture (fairy lights, windows, candles) so they can twinkle. */
function sceneInfo(inp: RenderInputs, W: number, H: number): SceneInfo | null {
  const bg = inp.bg
  if (bg.kind === 'image' && !(bg.img?.complete && bg.img.naturalWidth)) return null
  const aw = 120
  const ah = Math.round((aw * H) / W)
  const key = `${bg.kind === 'scene' ? bg.id : bg.img!.src}:${aw}x${ah}`
  const hit = infoCache.get(key)
  if (hit) return hit

  const c = document.createElement('canvas')
  c.width = aw
  c.height = ah
  const g = c.getContext('2d', { willReadFrequently: true })!
  drawBackground(g, aw, ah, bg, 0)
  const d = g.getImageData(0, 0, aw, ah).data
  const L = new Float32Array(aw * ah)
  let sr = 0, sg = 0, sb = 0
  let lx = 0, ly = 0, lw = 0
  for (let i = 0; i < aw * ah; i++) {
    const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2]
    sr += r; sg += gg; sb += b
    const l = 0.299 * r + 0.587 * gg + 0.114 * b
    L[i] = l
    if (l > 200) {
      const w = (l - 200) * (1.2 - (Math.floor(i / aw) / ah) * 0.6)
      lx += (i % aw) * w
      ly += Math.floor(i / aw) * w
      lw += w
    }
  }
  const n = aw * ah
  const cands: (Spot & { l: number })[] = []
  for (let y = 2; y < ah - 2; y++) {
    for (let x = 2; x < aw - 2; x++) {
      const i = y * aw + x
      const l = L[i]
      if (l < 190) continue
      let peak = true
      let bloom = 0
      for (let dy = -2; dy <= 2 && peak; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (!dx && !dy) continue
          const o = L[i + dy * aw + dx]
          if (o > l) { peak = false; break }
          if (o > 170) bloom++
        }
      }
      // skip big flat bright areas (sky, snow): a light is a small bright point
      if (!peak || bloom > 16) continue
      const r = d[i * 4], b = d[i * 4 + 2]
      cands.push({ x: (x + 0.5) / aw, y: (y + 0.5) / ah, size: 0.5 + bloom / 8, warm: r >= b, l })
    }
  }
  cands.sort((a, b) => b.l - a.l)
  const spots: Spot[] = []
  for (const s of cands) {
    if (spots.length >= 80) break
    if (spots.some((o) => Math.hypot((o.x - s.x) * aw, (o.y - s.y) * ah) < 3)) continue
    spots.push({ x: s.x, y: s.y, size: s.size, warm: s.warm })
  }
  const info: SceneInfo = {
    spots,
    avg: [sr / n, sg / n, sb / n],
    light: lw ? { x: lx / lw / aw, y: ly / lw / ah } : { x: 0.5, y: 0.2 },
    mood: moodOf(inp),
  }
  if (infoCache.size > 16) infoCache.clear()
  infoCache.set(key, info)
  return info
}

// ================================================================ camera

interface Cam { z: number; x: number; y: number }

function cameraAt(t: number, lt: number, tl: Timeline, still: boolean): Cam {
  const loop = loopSeconds()
  if (still) return { z: 1.06, x: 0, y: 0 }
  if (loop) {
    const a = ph(t, (2 * Math.PI) / loop)
    return { z: 1.07 + 0.025 * Math.sin(a), x: 0.01 * Math.cos(a), y: 0.006 * Math.sin(a) }
  }
  const p = clamp01(lt / tl.duration)
  return { z: 1.04 + 0.11 * easeInOut(p), x: 0.012 * Math.sin(lt * 0.35), y: -0.012 * p }
}

/** Applies the camera for a layer at a given depth (0 = infinitely far, 1 = you, >1 = in front). */
function withCam(ctx: Ctx, W: number, H: number, cam: Cam, depth: number) {
  const z = 1 + (cam.z - 1) * depth
  ctx.translate(W / 2, H * 0.55)
  ctx.scale(z, z)
  ctx.translate(-W / 2 + cam.x * W * depth, -H * 0.55 + cam.y * H * depth)
}

// ================================================================ particles

interface P { x: number; y: number; r: number; speed: number; sway: number; phase: number; hue: number }
function makeParticles(n: number, seed: number): P[] {
  const rnd = mulberry32(seed)
  return Array.from({ length: n }, () => ({ x: rnd(), y: rnd(), r: rnd(), speed: 0.5 + rnd(), sway: rnd(), phase: rnd() * Math.PI * 2, hue: rnd() }))
}
const FAR = makeParticles(120, 11)
const MID = makeParticles(46, 23)
const NEAR = makeParticles(12, 37)

/** Falling position 0..1 that loops seamlessly in GIFs (a whole number of trips per loop). */
function fall(p: P, t: number, rate: number, up = false): number {
  const loop = loopSeconds()
  const span = 1.12
  let k: number
  if (loop) {
    const trips = Math.max(1, Math.round((loop * rate * p.speed) / span))
    k = p.y + (t * trips * span) / loop
  } else k = p.y + t * rate * p.speed
  const y = ((k % span) + span) % span - 0.06
  return up ? 1 - y : y
}

function swayX(p: P, t: number, amount: number) {
  return ((p.x + Math.sin(ph(t, 0.5 + p.sway * 0.6) + p.phase) * amount) % 1 + 1) % 1
}

type Layer = 'far' | 'mid' | 'near'

function drawParticles(ctx: Ctx, W: number, H: number, t: number, mood: SceneMood, layer: Layer, snowOn: boolean) {
  const u = unit(W)
  const snowy = mood === 'snow' && snowOn
  ctx.save()
  if (layer === 'far') {
    for (const p of FAR) {
      if (snowy) {
        const x = swayX(p, t, 0.012) * W
        const y = fall(p, t, 0.05) * H
        ctx.globalAlpha = 0.45 + p.r * 0.45
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(x, y, (1.4 + p.r * 2.2) * u, 0, Math.PI * 2)
        ctx.fill()
      } else {
        // floating dust motes / glitter that catch the light
        const x = swayX(p, t, 0.03) * W
        const y = fall(p, t, mood === 'tropical' ? 0.03 : 0.015, mood !== 'tropical' && p.hue > 0.5) * H
        const tw = 0.5 + 0.5 * Math.sin(ph(t, 2 + p.sway * 3) + p.phase)
        ctx.globalAlpha = (0.25 + 0.6 * tw) * (0.5 + p.r * 0.5)
        ctx.fillStyle = mood === 'tropical' ? (p.hue > 0.6 ? '#ffc8e8' : '#ffe08a') : '#ffe7b0'
        ctx.beginPath()
        ctx.arc(x, y, (1.2 + p.r * 2) * u, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  } else if (layer === 'mid') {
    ctx.globalCompositeOperation = 'lighter'
    for (const p of MID) {
      const x = swayX(p, t, 0.02) * W
      const y = fall(p, t, snowy ? 0.085 : 0.03) * H
      const r = (snowy ? 4 + p.r * 5 : 3 + p.r * 4) * u
      if (snowy) {
        ctx.globalAlpha = 0.5 + 0.3 * p.r
        ctx.fillStyle = radial(ctx, x, y, 0, r * 1.6, [[0, 'rgba(255,255,255,0.95)'], [0.45, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']])
        ctx.beginPath()
        ctx.arc(x, y, r * 1.6, 0, Math.PI * 2)
        ctx.fill()
      } else {
        const tw = Math.max(0, Math.sin(ph(t, 1.8 + p.sway * 2.4) + p.phase))
        if (tw < 0.05) continue
        ctx.globalAlpha = tw
        star(ctx, x, y, r * (1 + tw), mood === 'tropical' && p.hue > 0.5 ? '#ffd0ee' : '#fff1c4', 4, 0.28)
      }
    }
  } else {
    // near layer: big, soft, out-of-focus shapes drifting past the lens
    ctx.globalCompositeOperation = 'lighter'
    for (const p of NEAR) {
      // keep the big blurry shapes near the edges of the frame, away from your face
      const sx = swayX(p, t, 0.05)
      const x = (sx < 0.5 ? sx * 0.44 - 0.06 : 0.62 + (sx - 0.5) * 0.88) * W
      const y = fall(p, t, snowy ? 0.14 : 0.02, !snowy) * H
      const r = (snowy ? 22 + p.r * 30 : 40 + p.r * 70) * u
      const col = snowy ? '255,255,255' : p.hue > 0.66 ? '255,170,90' : p.hue > 0.33 ? '255,214,130' : '255,120,110'
      ctx.globalAlpha = snowy ? 0.32 + p.r * 0.15 : 0.22 + p.r * 0.14
      ctx.fillStyle = radial(ctx, x, y, r * 0.2, r, [[0, `rgba(${col},0.9)`], [0.7, `rgba(${col},0.55)`], [1, `rgba(${col},0)`]])
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

// ================================================================ light

function drawTwinkles(ctx: Ctx, W: number, H: number, t: number, info: SceneInfo, level: number) {
  const u = unit(W)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const boost = 0.85 + level * 0.6
  info.spots.forEach((s, i) => {
    const tw = 0.5 + 0.5 * Math.sin(ph(t, 1.6 + (i % 7) * 0.45) + i * 2.17)
    const x = s.x * W
    const y = s.y * H
    const r = (7 + s.size * 5) * u * (0.75 + 0.5 * tw)
    const col = s.warm ? '255,214,140' : '220,236,255'
    ctx.globalAlpha = Math.min(1, (0.25 + 0.65 * tw) * boost)
    ctx.fillStyle = radial(ctx, x, y, 0, r * 2.4, [[0, `rgba(255,252,240,0.9)`], [0.25, `rgba(${col},0.55)`], [1, `rgba(${col},0)`]])
    ctx.beginPath()
    ctx.arc(x, y, r * 2.4, 0, Math.PI * 2)
    ctx.fill()
    // the brightest few get a slow-turning star flare
    if (i < 6) {
      const len = (40 + s.size * 22) * u * (0.6 + 0.8 * tw)
      const a = ph(t, 0.25) + i
      ctx.globalAlpha = 0.55 * tw * boost
      ctx.strokeStyle = `rgba(${col},0.9)`
      ctx.lineWidth = 2 * u
      ctx.lineCap = 'round'
      for (let k = 0; k < 2; k++) {
        const aa = a + (k * Math.PI) / 2
        ctx.beginPath()
        ctx.moveTo(x - Math.cos(aa) * len, y - Math.sin(aa) * len)
        ctx.lineTo(x + Math.cos(aa) * len, y + Math.sin(aa) * len)
        ctx.stroke()
      }
    }
  })
  ctx.restore()
}

function drawLightRays(ctx: Ctx, W: number, H: number, t: number, info: SceneInfo) {
  // drawn small and scaled up, so the beams come out soft like real haze
  const k = 1 / 10
  const w = Math.ceil(W * k)
  const h = Math.ceil(H * k)
  const c = scratchCanvas('cine-rays', w, h)
  const g = c.getContext('2d')!
  const ox = info.light.x * w
  const oy = (Math.min(info.light.y, 0.3) - 0.1) * h
  for (let i = 0; i < 6; i++) {
    const base = Math.PI / 2 + (i - 2.5) * 0.22 + Math.sin(ph(t, 0.22) + i * 1.7) * 0.06
    const spread = 0.05 + (i % 3) * 0.025
    const len = h * 1.1
    const a = 0.1 + 0.08 * (0.5 + 0.5 * Math.sin(ph(t, 0.6) + i * 2.3))
    g.fillStyle = linear(g, ox, oy, ox + Math.cos(base) * len, oy + Math.sin(base) * len, [[0, `rgba(255,214,150,${a})`], [0.6, `rgba(255,214,150,${a * 0.4})`], [1, 'rgba(255,214,150,0)']])
    g.beginPath()
    g.moveTo(ox, oy)
    g.lineTo(ox + Math.cos(base - spread) * len, oy + Math.sin(base - spread) * len)
    g.lineTo(ox + Math.cos(base + spread) * len, oy + Math.sin(base + spread) * len)
    g.closePath()
    g.fill()
  }
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(c, 0, 0, W, H)
  ctx.restore()
}

// ================================================================ you

function drawCinemaSubject(ctx: Ctx, W: number, s: RenderSettings, inp: RenderInputs, rect: Rect, info: SceneInfo | null) {
  const subj = inp.subject!
  const u = unit(W)
  if (!subj.masked || !info) {
    drawSubjectAt(ctx, W, s, inp, rect, { glowColor: 'rgba(255,214,140,0.6)', glowBlur: 40, noAccessories: true })
    drawAccessories(ctx, W, s, inp, rect)
    return
  }
  // 1. the cut-out, tinted towards the scene's colour and lit from the scene's light
  const w = Math.max(1, Math.round(rect.w))
  const h = Math.max(1, Math.round(rect.h))
  const lit = scratchCanvas('cine-subj', w, h)
  const g = lit.getContext('2d')!
  g.save()
  if (subj.mirror) {
    g.translate(w, 0)
    g.scale(-1, 1)
  }
  g.drawImage(subj.canvas, 0, 0, w, h)
  g.restore()
  g.globalCompositeOperation = 'source-atop'
  const [r, gg, b] = info.avg
  g.fillStyle = `rgba(${r | 0},${gg | 0},${b | 0},0.16)`
  g.fillRect(0, 0, w, h)
  const fromLeft = info.light.x < 0.5
  g.fillStyle = linear(g, fromLeft ? 0 : w, 0, fromLeft ? w : 0, h * 0.4, [[0, 'rgba(255,205,140,0.22)'], [0.6, 'rgba(255,205,140,0)']])
  g.fillRect(0, 0, w, h)
  g.globalCompositeOperation = 'source-over'

  // 2. warm rim light: a blurred silhouette peeking out on the side of the light
  const rim = scratchCanvas('cine-rim', w, h)
  const rg = rim.getContext('2d')!
  rg.drawImage(lit, 0, 0)
  rg.globalCompositeOperation = 'source-in'
  rg.fillStyle = '#ffe2a8'
  rg.fillRect(0, 0, w, h)
  rg.globalCompositeOperation = 'source-over'

  ctx.save()
  // soft ambient glow so you sit "in" the light of the scene
  ctx.shadowColor = 'rgba(255,196,120,0.45)'
  ctx.shadowBlur = 46 * u
  ctx.globalAlpha = 0.85
  const off = (fromLeft ? -1 : 1) * 5 * u
  ctx.filter = `blur(${Math.max(1, 3 * u)}px)`
  ctx.drawImage(rim, rect.x + off, rect.y - 4 * u, rect.w, rect.h)
  ctx.filter = 'none'
  ctx.shadowColor = 'transparent'
  ctx.globalAlpha = 1
  ctx.drawImage(lit, rect.x, rect.y, rect.w, rect.h)
  ctx.restore()
  drawAccessories(ctx, W, s, inp, rect)
}

// ================================================================ fairy-dust comet

/** Where the comet flies: an arc from low left, over the top of your head (and hat), to the right. */
function cometPoint(k: number, W: number, H: number, rect: Rect | null, crownY: number) {
  const cx = rect ? rect.x + rect.w / 2 : W / 2
  const top = Math.max(H * 0.08, crownY - H * 0.04)
  const cy = Math.min(H * 0.62, top + H * 0.3)
  const rx = Math.max(rect ? rect.w * 0.55 : 0, W * 0.4)
  const ry = cy - top
  const a = Math.PI + 0.35 - k * (Math.PI + 0.7)
  return { x: cx + Math.cos(a) * rx, y: cy - Math.sin(a) * ry }
}

/** Top of the head including a hat (in canvas pixels), from the face landmarks. */
function crownOf(inp: RenderInputs, rect: Rect | null, H: number, hat: boolean): number {
  const lm = inp.subject?.faces[0]
  if (!rect || !lm?.length) return rect ? rect.y + rect.h * 0.05 : H * 0.3
  let lo = 1
  let hi = 0
  for (const p of lm) {
    if (p.y < lo) lo = p.y
    if (p.y > hi) hi = p.y
  }
  // a hat can add most of a face height above the forehead
  return rect.y + rect.h * Math.max(0, lo - (hi - lo) * (hat ? 1.35 : 0.75))
}

/** A sparkling shooting star that swoops over your head and leaves falling glitter. */
function drawComet(ctx: Ctx, W: number, H: number, tc: number, dur: number, trailMax: number, rect: Rect | null, crownY: number) {
  if (tc < 0 || tc > dur + trailMax) return
  const u = unit(W)
  const step = 0.016
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  // glowing ribbon behind the head
  if (tc <= dur + 0.25) {
    const pts: { x: number; y: number }[] = []
    for (let j = 0; j <= 26; j++) {
      const te = Math.min(tc, dur) - j * 0.022
      if (te < 0) break
      pts.push(cometPoint(easeInOut(te / dur), W, H, rect, crownY))
    }
    const fadeOut = 1 - clamp01((tc - dur) / 0.25)
    ctx.lineCap = 'round'
    for (let j = 1; j < pts.length; j++) {
      const f = 1 - j / pts.length
      ctx.globalAlpha = f * 0.75 * fadeOut
      ctx.strokeStyle = j < 6 ? '#fff6d8' : '#ffc86b'
      ctx.lineWidth = (4 + 22 * f) * u
      ctx.beginPath()
      ctx.moveTo(pts[j - 1].x, pts[j - 1].y)
      ctx.lineTo(pts[j].x, pts[j].y)
      ctx.stroke()
    }
  }
  const nTrail = Math.ceil(trailMax / step)
  for (let j = nTrail; j >= 0; j--) {
    const te = tc - j * step // when this bit of glitter was emitted
    if (te < 0 || te > dur) continue
    const age = j * step
    const k = easeInOut(te / dur)
    const p = cometPoint(k, W, H, rect, crownY)
    const rnd = mulberry32(Math.round(te * 1000) + 5)
    const fade = 1 - age / trailMax
    for (let q = 0; q < 3; q++) {
      const x = p.x + (rnd() - 0.5) * 90 * u * Math.min(1, age * 2.5)
      const y = p.y + (rnd() - 0.5) * 40 * u + 420 * u * age * age + 50 * u * age
      const r = (4 + rnd() * 9) * u * (0.4 + fade * 0.9)
      const tw = 0.6 + 0.4 * Math.sin(age * 30 + q * 2)
      ctx.globalAlpha = fade * tw
      if (rnd() > 0.45) star(ctx, x, y, r * 1.8, rnd() > 0.5 ? '#fff6d0' : '#ffd36b', 4, 0.28)
      else {
        ctx.fillStyle = rnd() > 0.4 ? '#ffe39a' : '#cfeeff'
        ctx.beginPath()
        ctx.arc(x, y, r * 0.6, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  if (tc <= dur) {
    const p = cometPoint(easeInOut(tc / dur), W, H, rect, crownY)
    ctx.globalAlpha = 1
    ctx.fillStyle = radial(ctx, p.x, p.y, 0, 130 * u, [[0, 'rgba(255,255,255,1)'], [0.1, 'rgba(255,240,190,0.95)'], [0.35, 'rgba(255,200,90,0.4)'], [1, 'rgba(255,190,80,0)']])
    ctx.beginPath()
    ctx.arc(p.x, p.y, 130 * u, 0, Math.PI * 2)
    ctx.fill()
    star(ctx, p.x, p.y, 40 * u, '#ffffff', 4, 0.16)
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(Math.PI / 4)
    star(ctx, 0, 0, 22 * u, '#fff3c0', 4, 0.2)
    ctx.restore()
  }
  ctx.restore()
}

// ================================================================ finishing

let grain: HTMLCanvasElement | null = null
function grainTile(): HTMLCanvasElement {
  if (grain) return grain
  grain = document.createElement('canvas')
  grain.width = grain.height = 192
  const g = grain.getContext('2d')!
  const img = g.createImageData(192, 192)
  const rnd = mulberry32(99)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (rnd() - 0.5) * 255
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  return grain
}

export function drawGrade(ctx: Ctx, W: number, H: number, t: number, grainOn: boolean) {
  ctx.save()
  // teal shadows, warm highlights
  ctx.globalCompositeOperation = 'soft-light'
  ctx.fillStyle = linear(ctx, 0, 0, 0, H, [[0, 'rgba(40,90,120,0.35)'], [0.55, 'rgba(255,190,120,0.18)'], [1, 'rgba(255,150,80,0.3)']])
  ctx.fillRect(0, 0, W, H)
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = radial(ctx, W / 2, H * 0.48, Math.min(W, H) * 0.35, Math.hypot(W, H) * 0.62, [[0, 'rgba(8,4,0,0)'], [1, 'rgba(8,4,0,0.62)']])
  ctx.fillRect(0, 0, W, H)
  if (grainOn) {
    const tile = grainTile()
    const pat = ctx.createPattern(tile, 'repeat')
    if (pat) {
      const f = Math.floor(t * 24)
      const rnd = mulberry32(f + 1)
      ctx.globalCompositeOperation = 'overlay'
      ctx.globalAlpha = 0.09
      ctx.translate(-rnd() * 192, -rnd() * 192)
      const sc = unit(W) * 1.4
      ctx.scale(sc, sc)
      ctx.fillStyle = pat
      ctx.fillRect(0, 0, (W + 400) / sc, (H + 400) / sc)
    }
  }
  ctx.restore()
}

/** Where the gold title goes: short titles shrink (down to 70%) rather than wrap onto two lines. */
export function titleLayout(ctx: Ctx, W: number, H: number, s: RenderSettings) {
  const text = s.text
  const u = unit(W)
  const script = /Great Vibes/.test(text.font)
  let size = (script ? 150 : 124) * u * (W > H ? 0.8 : 1)
  const subSize = 46 * u
  const fontAt = (px: number) => `700 ${px}px "${text.font}", Georgia, serif`
  const subFont = `italic 700 ${subSize}px "Playfair Display", Georgia, serif`
  const title = text.title.trim()
  ctx.save()
  ctx.font = fontAt(size)
  if (title && title.length <= 24) {
    const w = ctx.measureText(title).width
    if (w > W * 0.86) size = Math.max(size * 0.7, (size * W * 0.86) / w)
    ctx.font = fontAt(size)
  }
  const lines = title ? wrapLines(ctx, title, W * 0.86) : []
  ctx.font = subFont
  const subLines = text.subtitle.trim() ? wrapLines(ctx, text.subtitle.trim(), W * 0.8) : []
  ctx.restore()
  const lineH = size * 1.05
  const blockH = lines.length * lineH + (subLines.length ? subLines.length * subSize * 1.35 + 20 * u : 0)
  const top = text.position === 'top' ? H * 0.05 : H - H * 0.055 - blockH
  return { size, subSize, font: fontAt(size), subFont, lines, subLines, lineH, blockH, top, bottom: top + blockH }
}

/** Metallic gold title that writes itself in letter by letter, with a shimmer sweeping across. */
export function drawTitle(ctx: Ctx, W: number, H: number, s: RenderSettings, since: number, t: number) {
  const text = s.text
  if (!text.title.trim() && !text.subtitle.trim()) return
  const u = unit(W)
  const { size, subSize, font, subFont, lines, subLines, lineH, blockH, top } = titleLayout(ctx, W, H, s)
  const pad = 40 * u
  const cw = Math.round(W)
  const ch = Math.round(blockH + pad * 2)
  const c = scratchCanvas('cine-title', cw, ch)
  const g = c.getContext('2d')!
  g.textBaseline = 'alphabetic'
  g.lineJoin = 'round'
  g.font = font
  let y = pad + size * 0.85
  let gi = 0
  const cps = 16 // letters per second
  for (const line of lines) {
    const chars = [...line]
    const total = g.measureText(line).width
    let x = W / 2 - total / 2
    for (let i = 0; i < chars.length; i++) {
      const ch1 = chars[i]
      const cwid = g.measureText(chars.slice(0, i + 1).join('')).width - g.measureText(chars.slice(0, i).join('')).width
      const k = clamp01((since - gi / cps) / 0.55)
      gi++
      if (k > 0) {
        const e = easeInOut(k)
        g.save()
        g.globalAlpha = e
        g.translate(x + cwid / 2, y + (1 - e) * 26 * u)
        const sc = 0.85 + 0.15 * e
        g.scale(sc, sc)
        g.strokeStyle = 'rgba(48,22,0,0.75)'
        g.lineWidth = 10 * u
        g.textAlign = 'center'
        g.strokeText(ch1, 0, 0)
        g.fillStyle = linear(g, 0, -size * 0.8, 0, size * 0.15, [[0, '#fffbe6'], [0.35, '#ffe08a'], [0.62, '#e0a63a'], [1, '#fff0b8']])
        g.fillText(ch1, 0, 0)
        g.restore()
      }
      x += cwid
    }
    y += lineH
  }
  // shimmer sweep (only over the letters already drawn)
  const loop = loopSeconds()
  const period = 3.2
  const sp = loop ? ((t / loop) % 1) : (((since - 0.6) % period) + period) % period / period
  const sx = -0.3 * W + sp * 1.6 * W
  g.globalCompositeOperation = 'source-atop'
  g.fillStyle = linear(g, sx - 120 * u, 0, sx + 120 * u, ch * 0.4, [[0, 'rgba(255,255,255,0)'], [0.5, 'rgba(255,255,255,0.85)'], [1, 'rgba(255,255,255,0)']])
  g.fillRect(0, 0, cw, ch)
  g.globalCompositeOperation = 'source-over'

  // subtitle fades in once the title is written
  if (subLines.length) {
    const ks = clamp01((since - gi / cps - 0.2) / 0.8)
    if (ks > 0) {
      y += 20 * u - lineH + subSize * 1.35
      g.font = subFont
      g.textAlign = 'center'
      g.globalAlpha = ks
      for (const line of subLines) {
        g.shadowColor = 'rgba(0,0,0,0.8)'
        g.shadowBlur = 12 * u
        g.fillStyle = '#fff3da'
        g.fillText(line, W / 2, y + (1 - ks) * 12 * u)
        y += subSize * 1.35
      }
      g.globalAlpha = 1
      g.shadowColor = 'transparent'
    }
  }

  ctx.save()
  ctx.shadowColor = 'rgba(255,184,80,0.85)'
  ctx.shadowBlur = 34 * u
  ctx.drawImage(c, 0, top - pad)
  ctx.shadowColor = 'transparent'
  // glints twinkling on the letters
  ctx.globalCompositeOperation = 'lighter'
  const rnd = mulberry32(7)
  for (let i = 0; i < 6; i++) {
    const gx = W * (0.2 + rnd() * 0.6)
    const gy = top + rnd() * Math.min(blockH, lines.length * lineH) * 0.8 + size * 0.1
    const tw = Math.max(0, Math.sin(ph(t, 2.4 + i * 0.5) + i * 1.9))
    if (tw < 0.1 || since < 0.5) continue
    ctx.globalAlpha = tw
    star(ctx, gx, gy, (14 + rnd() * 14) * u * tw, '#ffffff', 4, 0.2)
  }
  ctx.restore()
}

function drawIntro(ctx: Ctx, W: number, H: number, lt: number) {
  const u = unit(W)
  // letterbox bars that open up
  const bar = H * 0.1 * (1 - easeInOut((lt - 1.4) / 1.6))
  if (bar > 0.5) {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, W, bar)
    ctx.fillRect(0, H - bar, W, bar)
  }
  // warm light leak sweeping across
  const pl = (lt - 0.8) / 2.6
  if (pl > 0 && pl < 1) {
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.globalAlpha = Math.sin(Math.PI * pl) * 0.55
    const x = -0.3 * W + pl * 1.6 * W
    ctx.fillStyle = radial(ctx, x, H * 0.3, 0, W * 0.8, [[0, 'rgba(255,170,80,0.9)'], [0.5, 'rgba(255,110,60,0.35)'], [1, 'rgba(255,90,40,0)']])
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }
  // fade up from black, with an opening caption
  const black = 1 - easeInOut((lt - 0.8) / 1.0)
  if (black > 0) {
    ctx.fillStyle = `rgba(0,0,0,${black})`
    ctx.fillRect(0, 0, W, H)
  }
  const capA = clamp01(lt / 0.5) * (1 - clamp01((lt - 1.2) / 0.6))
  if (capA > 0) {
    ctx.save()
    ctx.globalAlpha = capA
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 ${40 * u}px "Playfair Display", Georgia, serif`
    ctx.fillStyle = '#f3dca0'
    const label = theme().intro.split(' ').map((w) => w.split('').join(' ')).join('   ')
    ctx.fillText(label, W / 2, H * 0.46)
    const tw = ctx.measureText(label).width
    ctx.fillStyle = linear(ctx, W / 2 - tw / 2, 0, W / 2 + tw / 2, 0, [[0, 'rgba(243,220,160,0)'], [0.5, 'rgba(243,220,160,0.9)'], [1, 'rgba(243,220,160,0)']])
    ctx.fillRect(W / 2 - tw / 2, H * 0.46 + 44 * u, tw, 2 * u)
    ctx.fillRect(W / 2 - tw / 2, H * 0.46 - 46 * u, tw, 2 * u)
    star(ctx, W / 2, H * 0.46 - 46 * u, 10 * u, '#f3dca0', 4, 0.3)
    ctx.restore()
  }
}

// ================================================================ the template

export function renderCinema(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs, tl: Timeline, lt: number): Rect | null {
  const u = unit(W)
  const t = inp.t
  const loop = loopSeconds()
  const still = !!inp.still
  const movie = !still && !loop
  const info = sceneInfo(inp, W, H)
  const mood = info?.mood ?? moodOf(inp)
  const cam = cameraAt(t, lt, tl, still)
  const level = inp.audio?.level ?? inp.audioLevel ?? 0

  // ---- background with rack focus
  ctx.save()
  withCam(ctx, W, H, cam, 0.7)
  const blur = movie ? 18 * u * (1 - easeInOut((lt - 0.5) / (CINEMA_INTRO - 0.5))) : 0
  if (blur > 0.4) ctx.filter = `blur(${blur.toFixed(1)}px)`
  drawBackground(ctx, W, H, inp.bg, t)
  ctx.filter = 'none'
  if (info) drawTwinkles(ctx, W, H, t, info, level)
  ctx.restore()
  if (info && mood === 'indoor') drawLightRays(ctx, W, H, t, info)
  drawParticles(ctx, W, H, t, mood, 'far', s.effects.snow)

  // ---- you
  let rect = placeSubject(W, H, s, inp)
  const head = headPosition(inp)
  if (rect) {
    const k = 1 + 0.006 * Math.sin(ph(t, 1.9))
    const bx = rect.x + rect.w / 2
    const by = rect.y + rect.h
    rect = { w: rect.w * k, h: rect.h * k, x: bx - (rect.w * k) / 2, y: by - rect.h * k }
    ctx.save()
    withCam(ctx, W, H, cam, 1)
    drawCinemaSubject(ctx, W, s, inp, rect, info)
    ctx.restore()
  } else if (inp.showPlaceholder) drawPlaceholder(ctx, W, H, s.transform)
  const headY = rect ? rect.y + rect.h * (head?.y ?? 0.3) : H * 0.4
  const crownY = crownOf(inp, rect, H, s.faceCharacter !== 'none')

  drawParticles(ctx, W, H, t, mood, 'mid', s.effects.snow)

  // ---- fairy-dust comet: after the opening, and again for the finale
  if (still) drawComet(ctx, W, H, 1.45, 2.2, 1.2, rect, crownY)
  else if (loop) drawComet(ctx, W, H, (t % loop) - loop * 0.1, loop * 0.38, Math.min(1, loop * 0.3), rect, crownY)
  else {
    drawComet(ctx, W, H, lt - (CINEMA_INTRO - 0.2), 2.2, 1.4, rect, crownY)
    drawComet(ctx, W, H, lt - (tl.finaleAt - 0.4), 2.0, 1.4, rect, crownY)
  }

  drawParticles(ctx, W, H, t, mood, 'near', s.effects.snow)
  // festival particles (confetti, coins, petals…) on top of the cinematic dust
  if (s.effects.snow && theme().particles !== 'snow') drawSnow(ctx, W, H, t)
  drawGrade(ctx, W, H, t, !loop)

  // finale glow
  if (movie) {
    const f = lt - tl.finaleAt
    if (f > 0 && f < 2.4) {
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      ctx.globalAlpha = Math.sin((Math.PI * f) / 2.4) * 0.3
      ctx.fillStyle = radial(ctx, W / 2, headY, 0, H * 0.7, [[0, 'rgba(255,214,140,1)'], [1, 'rgba(255,214,140,0)']])
      ctx.fillRect(0, 0, W, H)
      ctx.restore()
    }
  }

  // ---- title and the usual extras (stickers, frame, QR badge)
  const since = movie ? lt - (CINEMA_INTRO + 0.1) : 99
  drawTitle(ctx, W, H, s, since, t)
  drawOverlays(ctx, W, H, s, t, { snow: true, lights: true, greeting: true })

  if (movie && lt < CINEMA_INTRO + 1.4) drawIntro(ctx, W, H, lt)
  return rect
}
