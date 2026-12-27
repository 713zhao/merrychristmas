// Small canvas drawing helpers shared by backgrounds, overlays and face filters.

export type Ctx = CanvasRenderingContext2D

// ---------------------------------------------------------------- seamless loops (GIF export)
// When LOOP > 0 every animation must repeat exactly every LOOP seconds, so each
// oscillator's rate is snapped to a whole number of cycles per loop.
let LOOP = 0
export function setLoop(seconds: number) {
  LOOP = seconds
}
export function loopSeconds() {
  return LOOP
}
/** Phase of an oscillator with angular rate k (rad/s) at time t. */
export function ph(t: number, k: number): number {
  if (!LOOP) return k * t
  const cycles = Math.round((k * LOOP) / (2 * Math.PI))
  return ((2 * Math.PI * cycles) / LOOP) * t
}

/** Deterministic PRNG so procedural scenes look identical in preview and export. */
export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function linear(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1)
  for (const [o, c] of stops) g.addColorStop(o, c)
  return g
}

export function radial(ctx: Ctx, x: number, y: number, r0: number, r1: number, stops: [number, string][]) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1)
  for (const [o, c] of stops) g.addColorStop(o, c)
  return g
}

export function circle(ctx: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient) {
  ctx.beginPath()
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
}

export function glow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha = 1) {
  ctx.save()
  ctx.globalAlpha *= alpha
  circle(ctx, x, y, r, radial(ctx, x, y, 0, r, [[0, color], [1, 'rgba(0,0,0,0)']]))
  ctx.restore()
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2))
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

export function star(ctx: Ctx, x: number, y: number, r: number, fill: string, points = 5, inner = 0.45) {
  ctx.beginPath()
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? r : r * inner
    const a = (i * Math.PI) / points - Math.PI / 2
    const px = x + Math.cos(a) * rad
    const py = y + Math.sin(a) * rad
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

/** A layered pine tree. `base` is the ground y, `h` total height. */
export function pine(
  ctx: Ctx,
  x: number,
  base: number,
  h: number,
  fill: string,
  opts: { snow?: boolean; snowColor?: string; trunk?: string } = {},
) {
  const { snow = true, snowColor = '#f4f8fc', trunk = '#4a2e1c' } = opts
  ctx.fillStyle = trunk
  ctx.fillRect(x - h * 0.035, base - h * 0.12, h * 0.07, h * 0.12)
  for (let i = 3; i >= 0; i--) {
    const ty = base - h * (1 - i * 0.2)
    const by = base - h * (0.55 - i * 0.15)
    const hw = h * (0.12 + i * 0.07)
    ctx.beginPath()
    ctx.moveTo(x, ty)
    ctx.lineTo(x + hw, by)
    ctx.quadraticCurveTo(x, by + h * 0.05, x - hw, by)
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
    if (snow) {
      const sy = ty + (by - ty) * 0.42
      const sw = hw * 0.42
      ctx.beginPath()
      ctx.moveTo(x, ty)
      ctx.lineTo(x + sw, sy)
      ctx.quadraticCurveTo(x + sw * 0.5, sy + h * 0.025, x + sw * 0.15, sy - h * 0.005)
      ctx.quadraticCurveTo(x - sw * 0.3, sy + h * 0.03, x - sw, sy)
      ctx.closePath()
      ctx.fillStyle = snowColor
      ctx.fill()
    }
  }
}

export function present(ctx: Ctx, x: number, y: number, w: number, h: number, color: string, ribbon: string) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = 'rgba(0,0,0,0.15)'
  ctx.fillRect(x + w * 0.7, y, w * 0.3, h)
  ctx.fillStyle = ribbon
  ctx.fillRect(x + w * 0.42, y, w * 0.16, h)
  ctx.fillRect(x, y + h * 0.4, w, h * 0.16)
  // bow
  const bx = x + w / 2
  ctx.beginPath()
  ctx.ellipse(bx - w * 0.13, y - h * 0.06, w * 0.14, h * 0.09, -0.5, 0, Math.PI * 2)
  ctx.ellipse(bx + w * 0.13, y - h * 0.06, w * 0.14, h * 0.09, 0.5, 0, Math.PI * 2)
  ctx.fill()
}

/** Draws an image to fully cover the rect, cropping the overflow (CSS object-fit: cover). */
export function drawCover(ctx: Ctx, img: CanvasImageSource & { width: number; height: number }, w: number, h: number, sw?: number, sh?: number) {
  const iw = sw ?? img.width
  const ih = sh ?? img.height
  if (!iw || !ih) return
  const s = Math.max(w / iw, h / ih)
  const dw = iw * s
  const dh = ih * s
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh)
}

export const BULB_COLORS = ['#ff4d4d', '#ffd84d', '#4dd2ff', '#6dff7a', '#ff8cf0', '#ffa94d']

/** Heart centred on (x, y), `s` = overall width. */
export function heartPath(ctx: Ctx, x: number, y: number, s: number) {
  const k = s / 2
  ctx.beginPath()
  ctx.moveTo(x, y + k * 0.9)
  ctx.bezierCurveTo(x - k * 1.6, y - k * 0.1, x - k * 0.8, y - k * 1.3, x, y - k * 0.45)
  ctx.bezierCurveTo(x + k * 0.8, y - k * 1.3, x + k * 1.6, y - k * 0.1, x, y + k * 0.9)
  ctx.closePath()
}

/** Chinese red lantern (palace style) hanging from (x, y); `w` = body width. */
export function lantern(ctx: Ctx, x: number, y: number, w: number, glowA = 1, char = '') {
  const h = w * 0.82
  const cy = y + w * 0.16 + h / 2
  ctx.save()
  // glow
  ctx.globalAlpha = 0.55 * glowA
  circle(ctx, x, cy, w * 1.1, radial(ctx, x, cy, 0, w * 1.1, [[0, 'rgba(255,90,40,0.75)'], [1, 'rgba(255,60,20,0)']]))
  ctx.globalAlpha = 1
  // string + top cap
  ctx.strokeStyle = '#d4a017'
  ctx.lineWidth = Math.max(1, w * 0.025)
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + w * 0.12); ctx.stroke()
  ctx.fillStyle = '#c8961a'
  roundRect(ctx, x - w * 0.22, y + w * 0.1, w * 0.44, w * 0.09, w * 0.02); ctx.fill()
  roundRect(ctx, x - w * 0.22, cy + h / 2 - w * 0.02, w * 0.44, w * 0.09, w * 0.02); ctx.fill()
  // body
  ctx.beginPath()
  ctx.ellipse(x, cy, w / 2, h / 2, 0, 0, Math.PI * 2)
  ctx.fillStyle = radial(ctx, x - w * 0.12, cy - h * 0.15, w * 0.05, w * 0.62, [[0, '#ffb36b'], [0.35, '#f03a24'], [0.8, '#b8121a'], [1, '#7a0a10']])
  ctx.fill()
  // ribs
  ctx.strokeStyle = 'rgba(120,10,10,0.45)'
  ctx.lineWidth = Math.max(1, w * 0.018)
  for (const k of [-0.62, -0.3, 0, 0.3, 0.62]) {
    ctx.beginPath()
    ctx.ellipse(x, cy, Math.abs(k) * w * 0.5 + 0.001, h / 2, 0, 0, Math.PI * 2)
    if (k === 0) { ctx.moveTo(x, cy - h / 2); ctx.lineTo(x, cy + h / 2) }
    ctx.stroke()
  }
  if (char) {
    ctx.fillStyle = '#ffd36b'
    ctx.font = `${w * 0.42}px "Ma Shan Zheng", "KaiTi", serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(char, x, cy + w * 0.02)
  }
  // tassel
  const ty = cy + h / 2 + w * 0.07
  ctx.strokeStyle = '#e8b923'
  ctx.lineWidth = Math.max(1, w * 0.02)
  ctx.beginPath(); ctx.moveTo(x, ty); ctx.lineTo(x, ty + w * 0.1); ctx.stroke()
  ctx.fillStyle = '#e8202a'
  ctx.beginPath()
  ctx.moveTo(x - w * 0.07, ty + w * 0.1); ctx.lineTo(x + w * 0.07, ty + w * 0.1)
  ctx.lineTo(x + w * 0.1, ty + w * 0.42); ctx.lineTo(x - w * 0.1, ty + w * 0.42)
  ctx.closePath(); ctx.fill()
  ctx.restore()
}

/** Old Chinese gold coin (round with a square hole), centre (x, y), radius r. */
export function coin(ctx: Ctx, x: number, y: number, r: number, squash = 1) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(1, squash)
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.rect(-r * 0.3, -r * 0.3, r * 0.6, r * 0.6)
  ctx.fillStyle = radial(ctx, -r * 0.35, -r * 0.35, r * 0.1, r * 1.2, [[0, '#fff4b0'], [0.45, '#f2c14e'], [1, '#a8730f']])
  ctx.fill('evenodd')
  ctx.strokeStyle = 'rgba(120,70,0,0.6)'
  ctx.lineWidth = r * 0.1
  ctx.beginPath(); ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2); ctx.stroke()
  ctx.restore()
}
