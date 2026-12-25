// Festive overlays. All are pure functions of (size, time) so preview, PNG and
// video export render identically.

import type { FrameStyle, GreetingText, Sticker } from '../types'
import { BULB_COLORS, circle, glow, loopSeconds, mulberry32, ph, star, type Ctx } from './draw'

interface Flake { x: number; y: number; r: number; speed: number; drift: number; phase: number }
const flakes: Flake[] = (() => {
  const r = mulberry32(2024)
  return Array.from({ length: 140 }, () => ({
    x: r(),
    y: r(),
    r: 0.6 + r() * 2.4,
    speed: 0.03 + r() * 0.07,
    drift: 0.01 + r() * 0.03,
    phase: r() * Math.PI * 2,
  }))
})()

export function drawSnow(ctx: Ctx, w: number, h: number, t: number) {
  const u = w / 1080
  ctx.save()
  const loop = loopSeconds()
  for (const f of flakes) {
    let y: number
    let alpha = 0.55 + f.r / 6
    if (loop) {
      // seamless loop: each flake falls for one loop period, fading in and out,
      // starting at its own phase so the field never pulses as a whole
      const tau = (((t / loop + f.phase / (Math.PI * 2)) % 1) + 1) % 1
      y = ((f.y + tau * loop * f.speed * 1.6) % 1.05) * h - 0.02 * h
      alpha *= Math.sin(Math.PI * tau)
    } else {
      y = ((f.y + t * f.speed) % 1.05) * h - 0.02 * h
    }
    const x = (((f.x + Math.sin(ph(t, 0.6) + f.phase) * f.drift) % 1) + 1) % 1 * w
    const rad = f.r * u * 3
    ctx.globalAlpha = alpha
    circle(ctx, x, y, rad, '#ffffff')
  }
  ctx.restore()
}

export function drawLights(ctx: Ctx, w: number, h: number, t: number) {
  const u = w / 1080
  const n = 16
  const sag = h * 0.05
  ctx.save()
  ctx.strokeStyle = '#1b2a1f'
  ctx.lineWidth = 3 * u
  ctx.beginPath()
  ctx.moveTo(-10, h * 0.01)
  ctx.quadraticCurveTo(w / 2, h * 0.01 + sag * 2, w + 10, h * 0.01)
  ctx.stroke()
  for (let i = 0; i < n; i++) {
    const tt = (i + 0.5) / n
    const x = tt * w
    const y = h * 0.01 + 2 * tt * (1 - tt) * sag * 2
    const col = BULB_COLORS[i % BULB_COLORS.length]
    const on = 0.5 + 0.5 * Math.sin(ph(t, 3) + i * 1.3)
    glow(ctx, x, y + 22 * u, 60 * u, col, 0.25 + on * 0.5)
    ctx.fillStyle = '#2a3a2e'
    ctx.fillRect(x - 6 * u, y, 12 * u, 12 * u)
    ctx.beginPath()
    ctx.ellipse(x, y + 24 * u, 10 * u, 16 * u, 0, 0, Math.PI * 2)
    ctx.fillStyle = col
    ctx.globalAlpha = 0.6 + on * 0.4
    ctx.fill()
    ctx.globalAlpha = 1
  }
  ctx.restore()
}

export function drawSparkles(ctx: Ctx, w: number, h: number, t: number) {
  const r = mulberry32(7)
  const u = w / 1080
  for (let i = 0; i < 24; i++) {
    const x = r() * w
    const y = r() * h
    const phase = r() * 6.28
    const s = Math.max(0, Math.sin(ph(t, 2.2) + phase))
    if (s < 0.05) continue
    ctx.globalAlpha = s
    star(ctx, x, y, (10 + r() * 14) * u * s, '#fff4c2', 4, 0.3)
  }
  ctx.globalAlpha = 1
}

export function drawFrame(ctx: Ctx, w: number, h: number, frame: FrameStyle) {
  const u = w / 1080
  if (frame === 'none') return
  ctx.save()
  if (frame === 'gold') {
    ctx.strokeStyle = '#d4af37'
    ctx.lineWidth = 14 * u
    ctx.strokeRect(28 * u, 28 * u, w - 56 * u, h - 56 * u)
    ctx.lineWidth = 3 * u
    ctx.strokeRect(50 * u, 50 * u, w - 100 * u, h - 100 * u)
    for (const [x, y] of [[50, 50], [w / u - 50, 50], [50, h / u - 50], [w / u - 50, h / u - 50]]) {
      star(ctx, x * u, y * u, 22 * u, '#d4af37')
    }
  } else if (frame === 'candy') {
    const bw = 34 * u
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.rect(bw, bw, w - bw * 2, h - bw * 2)
    ctx.clip('evenodd')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#c8102e'
    ctx.lineWidth = 16 * u
    for (let d = -h; d < w + h; d += 48 * u) {
      ctx.beginPath(); ctx.moveTo(d, 0); ctx.lineTo(d - h, h); ctx.stroke()
    }
  } else if (frame === 'holly') {
    for (const [cx, cy, rot] of [[0, 0, 0], [w, 0, Math.PI / 2], [w, h, Math.PI], [0, h, -Math.PI / 2]] as const) {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(rot)
      for (const [a, len] of [[0.25, 170], [0.8, 150], [1.3, 170]] as const) {
        ctx.save()
        ctx.rotate(a)
        ctx.beginPath()
        const L = len * u
        ctx.moveTo(0, 0)
        for (let k = 1; k <= 4; k++) ctx.quadraticCurveTo(L * (k - 0.5) / 4, (k % 2 ? 1 : -1) * 34 * u - 6 * u, L * k / 4, k === 4 ? 0 : 18 * u)
        for (let k = 4; k >= 1; k--) ctx.quadraticCurveTo(L * (k - 0.5) / 4, (k % 2 ? -1 : 1) * 34 * u + 6 * u, L * (k - 1) / 4, k === 1 ? 0 : -18 * u)
        ctx.fillStyle = '#1f6b3a'
        ctx.fill()
        ctx.strokeStyle = '#2f8a4c'
        ctx.lineWidth = 3 * u
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L, 0); ctx.stroke()
        ctx.restore()
      }
      for (const [bx, by] of [[52, 44], [76, 64], [44, 76]]) {
        circle(ctx, bx * u, by * u, 17 * u, '#c8102e')
        circle(ctx, bx * u - 5 * u, by * u - 5 * u, 5 * u, 'rgba(255,255,255,0.7)')
      }
      ctx.restore()
    }
  }
  ctx.restore()
}

export function drawStickers(ctx: Ctx, w: number, h: number, stickers: Sticker[]) {
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const s of stickers) {
    const size = s.size * w
    ctx.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`
    ctx.fillText(s.emoji, s.x * w, s.y * h)
  }
  ctx.restore()
}

export function wrapLines(ctx: Ctx, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line)
      line = word
    } else line = test
  }
  if (line) lines.push(line)
  return lines
}

export function drawGreeting(ctx: Ctx, w: number, h: number, text: GreetingText, hasLights: boolean) {
  const u = w / 1080
  const scriptFont = /Great Vibes/.test(text.font)
  const titleSize = (scriptFont ? 150 : 124) * u * (w > h ? 0.8 : 1)
  const subSize = 50 * u
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `700 ${titleSize}px "${text.font}", Georgia, serif`
  const titleLines = text.title.trim() ? wrapLines(ctx, text.title.trim(), w * 0.86) : []
  ctx.font = `600 ${subSize}px Fredoka, "Segoe UI", sans-serif`
  const subLines = text.subtitle.trim() ? wrapLines(ctx, text.subtitle.trim(), w * 0.8) : []
  const lineH = titleSize * 1.05
  const blockH = titleLines.length * lineH + (subLines.length ? subLines.length * subSize * 1.3 + 16 * u : 0)
  let y = text.position === 'top' ? h * 0.06 + (hasLights ? 70 * u : 20 * u) + titleSize * 0.85 : h - h * 0.06 - blockH + titleSize * 0.85

  ctx.font = `700 ${titleSize}px "${text.font}", Georgia, serif`
  ctx.lineJoin = 'round'
  for (const line of titleLines) {
    ctx.shadowColor = 'rgba(0,0,0,0.55)'
    ctx.shadowBlur = 18 * u
    ctx.shadowOffsetY = 6 * u
    ctx.strokeStyle = 'rgba(22,58,43,0.9)'
    ctx.lineWidth = 12 * u
    ctx.strokeText(line, w / 2, y)
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = text.color
    ctx.fillText(line, w / 2, y)
    y += lineH
  }
  y += 16 * u - lineH + subSize * 1.3
  ctx.font = `600 ${subSize}px Fredoka, "Segoe UI", sans-serif`
  for (const line of subLines) {
    ctx.shadowColor = 'rgba(0,0,0,0.6)'
    ctx.shadowBlur = 10 * u
    ctx.fillStyle = text.color
    ctx.fillText(line, w / 2, y)
    y += subSize * 1.3
  }
  ctx.restore()
}
