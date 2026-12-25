// Built-in Christmas scenes, rendered procedurally so they work offline, at any
// resolution, and with no licensing concerns. Each scene has a static layer
// (cached per size) and an optional animated layer drawn every frame.

import {
  BULB_COLORS,
  circle,
  glow,
  linear,
  mulberry32,
  ph,
  pine,
  present,
  radial,
  roundRect,
  star,
  type Ctx,
} from './draw'

export interface Scene {
  id: string
  name: string
  drawStatic: (ctx: Ctx, w: number, h: number) => void
  drawDynamic?: (ctx: Ctx, w: number, h: number, t: number) => void
}

// ---------------------------------------------------------------- fireplace
function fireplaceStatic(ctx: Ctx, w: number, h: number) {
  const r = mulberry32(11)
  ctx.fillStyle = linear(ctx, 0, 0, 0, h, [[0, '#4a1717'], [0.75, '#6b2222']])
  ctx.fillRect(0, 0, w, h)
  // damask-ish wallpaper stripes
  ctx.fillStyle = 'rgba(255,215,140,0.05)'
  for (let x = 0; x < w; x += w / 14) ctx.fillRect(x, 0, w / 40, h * 0.78)
  // window with night snow
  const wx = w * 0.7, wy = h * 0.1, ww = w * 0.24, wh = h * 0.24
  ctx.fillStyle = linear(ctx, 0, wy, 0, wy + wh, [[0, '#0f2347'], [1, '#2d4f84']])
  ctx.fillRect(wx, wy, ww, wh)
  for (let i = 0; i < 30; i++) circle(ctx, wx + r() * ww, wy + r() * wh, w * 0.003 * (1 + r()), 'rgba(255,255,255,0.8)')
  ctx.fillStyle = '#f2e6cf'
  ctx.fillRect(wx + ww * 0.48, wy, ww * 0.04, wh)
  ctx.fillRect(wx, wy + wh * 0.48, ww, wh * 0.04)
  ctx.lineWidth = w * 0.012
  ctx.strokeStyle = '#f2e6cf'
  ctx.strokeRect(wx, wy, ww, wh)
  // floor
  const fy = h * 0.8
  ctx.fillStyle = linear(ctx, 0, fy, 0, h, [[0, '#5a331c'], [1, '#2e1a0e']])
  ctx.fillRect(0, fy, w, h - fy)
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'
  ctx.lineWidth = Math.max(1, w * 0.002)
  for (let y = fy; y < h; y += h * 0.035) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke()
  }
  // rug
  ctx.beginPath()
  ctx.ellipse(w / 2, h * 0.92, w * 0.42, h * 0.06, 0, 0, Math.PI * 2)
  ctx.fillStyle = '#8f1d2c'; ctx.fill()
  ctx.lineWidth = w * 0.008; ctx.strokeStyle = '#d4af37'; ctx.stroke()
  // fireplace bricks
  const fx = w * 0.2, fw = w * 0.6, ftop = h * 0.44
  ctx.fillStyle = '#8a3a2a'
  ctx.fillRect(fx, ftop, fw, fy - ftop)
  ctx.strokeStyle = 'rgba(40,10,5,0.45)'
  ctx.lineWidth = Math.max(1, w * 0.002)
  const bh = h * 0.025, bw = w * 0.06
  for (let row = 0, y = ftop; y < fy; y += bh, row++) {
    ctx.beginPath(); ctx.moveTo(fx, y); ctx.lineTo(fx + fw, y); ctx.stroke()
    for (let x = fx + (row % 2 ? bw / 2 : 0); x < fx + fw; x += bw) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + bh); ctx.stroke()
    }
  }
  // opening
  const ox = w * 0.33, ow = w * 0.34, otop = h * 0.56
  ctx.beginPath()
  ctx.moveTo(ox, fy)
  ctx.lineTo(ox, otop + ow * 0.25)
  ctx.quadraticCurveTo(ox + ow / 2, otop - ow * 0.1, ox + ow, otop + ow * 0.25)
  ctx.lineTo(ox + ow, fy)
  ctx.closePath()
  ctx.fillStyle = linear(ctx, 0, otop, 0, fy, [[0, '#0b0605'], [1, '#2a120a']])
  ctx.fill()
  // logs
  ctx.fillStyle = '#5b3520'
  roundRect(ctx, ox + ow * 0.12, fy - h * 0.035, ow * 0.76, h * 0.03, h * 0.015); ctx.fill()
  ctx.fillStyle = '#6e4329'
  roundRect(ctx, ox + ow * 0.2, fy - h * 0.055, ow * 0.6, h * 0.026, h * 0.013); ctx.fill()
  // mantel
  ctx.fillStyle = '#eadcc2'
  ctx.fillRect(fx - w * 0.03, ftop - h * 0.03, fw + w * 0.06, h * 0.035)
  ctx.fillStyle = 'rgba(0,0,0,0.2)'
  ctx.fillRect(fx - w * 0.03, ftop + h * 0.002, fw + w * 0.06, h * 0.006)
  // garland
  for (let i = 0; i <= 40; i++) {
    const x = fx - w * 0.02 + (fw + w * 0.04) * (i / 40)
    const y = ftop - h * 0.005 + Math.sin((i / 40) * Math.PI * 6) * h * 0.008 + h * 0.01
    circle(ctx, x, y, w * 0.016, i % 2 ? '#1f5a35' : '#2b7344')
  }
  for (let i = 0; i < 12; i++) circle(ctx, fx + fw * ((i + 0.5) / 12), ftop + h * 0.018, w * 0.007, BULB_COLORS[i % BULB_COLORS.length])
  // stockings
  const stockings: [number, string][] = [[0.25, '#b22234'], [0.75, '#1f6b45']]
  for (const [sx, col] of stockings) {
    const x = fx + fw * sx, y = ftop + h * 0.01
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.moveTo(x - w * 0.03, y)
    ctx.lineTo(x + w * 0.03, y)
    ctx.lineTo(x + w * 0.03, y + h * 0.08)
    ctx.quadraticCurveTo(x + w * 0.035, y + h * 0.11, x - w * 0.005, y + h * 0.11)
    ctx.lineTo(x - w * 0.06, y + h * 0.11)
    ctx.quadraticCurveTo(x - w * 0.075, y + h * 0.085, x - w * 0.03, y + h * 0.075)
    ctx.closePath(); ctx.fill()
    ctx.fillStyle = '#faf7f2'
    ctx.fillRect(x - w * 0.035, y, w * 0.07, h * 0.022)
  }
  // tree on the left
  const tx = w * 0.1, tbase = h * 0.86, th = h * 0.55
  pine(ctx, tx, tbase, th, '#1d5a36', { snow: false })
  for (let i = 0; i < 26; i++) {
    const fy2 = r()
    const yy = tbase - th * 0.9 + fy2 * th * 0.78
    const half = (0.05 + fy2 * 0.28) * th
    const xx = tx + (r() * 2 - 1) * half * 0.85
    circle(ctx, xx, yy, w * 0.011, ['#b22234', '#d4af37', '#faf7f2', '#4dd2ff'][i % 4])
  }
  star(ctx, tx, tbase - th * 0.98, w * 0.035, '#ffd84d')
  present(ctx, tx - w * 0.06, tbase - h * 0.05, w * 0.08, h * 0.05, '#d4af37', '#b22234')
  present(ctx, tx + w * 0.05, tbase - h * 0.04, w * 0.07, h * 0.04, '#1e5bb5', '#faf7f2')
}

function fireplaceDynamic(ctx: Ctx, w: number, h: number, t: number) {
  const ox = w * 0.33, ow = w * 0.34, base = h * 0.77
  const flick = 0.85 + Math.sin(ph(t, 9)) * 0.08 + Math.sin(ph(t, 23)) * 0.05
  glow(ctx, w / 2, base, w * 0.45 * flick, 'rgba(255,140,40,0.35)')
  for (let i = 0; i < 6; i++) {
    const cx = ox + ow * (0.2 + i * 0.12)
    const fh = h * (0.07 + 0.04 * Math.sin(ph(t, 5 + i) + i * 2) + (i % 3 === 1 ? 0.04 : 0))
    const sway = Math.sin(ph(t, 4) + i) * w * 0.012
    const fw = ow * 0.09
    ctx.beginPath()
    ctx.moveTo(cx - fw, base)
    ctx.quadraticCurveTo(cx - fw * 1.1, base - fh * 0.6, cx + sway, base - fh)
    ctx.quadraticCurveTo(cx + fw * 1.1, base - fh * 0.6, cx + fw, base)
    ctx.closePath()
    ctx.fillStyle = linear(ctx, 0, base, 0, base - fh, [[0, '#ff5a1f'], [0.5, '#ffa52e'], [1, 'rgba(255,230,120,0.6)']])
    ctx.fill()
  }
}

// ---------------------------------------------------------------- forest
function forestStatic(ctx: Ctx, w: number, h: number) {
  const r = mulberry32(22)
  ctx.fillStyle = linear(ctx, 0, 0, 0, h * 0.7, [[0, '#071330'], [0.6, '#1b3463'], [1, '#41679b']])
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 140; i++) circle(ctx, r() * w, r() * h * 0.55, w * 0.0018 * (1 + r() * 1.5), `rgba(255,255,255,${0.4 + r() * 0.6})`)
  glow(ctx, w * 0.78, h * 0.13, w * 0.22, 'rgba(220,230,255,0.35)')
  circle(ctx, w * 0.78, h * 0.13, w * 0.065, '#f4f1e6')
  circle(ctx, w * 0.765, h * 0.12, w * 0.012, 'rgba(0,0,0,0.06)')
  const layers: { y: number; color: string; tree: string; n: number; th: number; snow: string }[] = [
    { y: 0.58, color: '#9db3d3', tree: '#2c4a6b', n: 16, th: 0.13, snow: '#b9cbe3' },
    { y: 0.68, color: '#cfdcee', tree: '#1f4a45', n: 11, th: 0.2, snow: '#e6eef8' },
    { y: 0.8, color: '#f3f7fc', tree: '#143d2c', n: 6, th: 0.34, snow: '#ffffff' },
  ]
  for (const L of layers) {
    for (let i = 0; i < L.n; i++) {
      const x = (i + r() * 0.8) * (w / L.n)
      const th = h * L.th * (0.75 + r() * 0.5)
      // keep the centre of the closest layer clearer for the subject
      if (L.th > 0.3 && x > w * 0.3 && x < w * 0.7) continue
      pine(ctx, x, h * L.y + h * 0.02, th, L.tree, { snowColor: L.snow })
    }
    ctx.beginPath()
    ctx.moveTo(0, h * L.y)
    for (let x = 0; x <= w; x += w / 20) ctx.lineTo(x, h * L.y + Math.sin(x / w * 7 + L.y * 10) * h * 0.012)
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath()
    ctx.fillStyle = L.color
    ctx.fill()
  }
}

// ---------------------------------------------------------------- workshop
function workshopStatic(ctx: Ctx, w: number, h: number) {
  const r = mulberry32(33)
  const plank = w / 10
  for (let i = 0; i < 10; i++) {
    const shade = 110 + Math.floor(r() * 25)
    ctx.fillStyle = `rgb(${shade},${Math.floor(shade * 0.62)},${Math.floor(shade * 0.36)})`
    ctx.fillRect(i * plank, 0, plank + 1, h)
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    ctx.fillRect(i * plank, 0, Math.max(1, w * 0.003), h)
  }
  // window
  const wx = w * 0.34, wy = h * 0.08, ww = w * 0.32, wh = h * 0.22
  ctx.fillStyle = linear(ctx, 0, wy, 0, wy + wh, [[0, '#13254d'], [1, '#3b5f95']])
  ctx.fillRect(wx, wy, ww, wh)
  ctx.fillStyle = '#eef4fb'
  ctx.beginPath(); ctx.moveTo(wx, wy + wh)
  ctx.quadraticCurveTo(wx + ww / 2, wy + wh * 0.65, wx + ww, wy + wh); ctx.fill()
  for (let i = 0; i < 25; i++) circle(ctx, wx + r() * ww, wy + r() * wh * 0.8, w * 0.003, 'rgba(255,255,255,0.85)')
  ctx.strokeStyle = '#3d2414'; ctx.lineWidth = w * 0.014
  ctx.strokeRect(wx, wy, ww, wh)
  ctx.lineWidth = w * 0.008
  ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh)
  ctx.moveTo(wx, wy + wh / 2); ctx.lineTo(wx + ww, wy + wh / 2); ctx.stroke()
  // bunting
  ctx.strokeStyle = '#2b1a0e'; ctx.lineWidth = Math.max(1, w * 0.003)
  ctx.beginPath(); ctx.moveTo(0, h * 0.04); ctx.quadraticCurveTo(w / 2, h * 0.12, w, h * 0.04); ctx.stroke()
  for (let i = 0; i < 14; i++) {
    const tt = (i + 0.5) / 14
    const x = tt * w
    const y = h * 0.04 + 2 * tt * (1 - tt) * h * 0.08 // on the quadratic curve above
    ctx.beginPath(); ctx.moveTo(x - w * 0.025, y); ctx.lineTo(x + w * 0.025, y); ctx.lineTo(x, y + h * 0.04); ctx.closePath()
    ctx.fillStyle = ['#b22234', '#1f6b45', '#d4af37'][i % 3]; ctx.fill()
  }
  // shelves with presents
  const presentColors = ['#b22234', '#1f6b45', '#d4af37', '#1e5bb5', '#faf7f2', '#8e44ad']
  for (const side of [0, 1]) {
    const sx = side ? w * 0.74 : w * 0.02
    const sw = w * 0.24
    for (let s = 0; s < 3; s++) {
      const sy = h * (0.3 + s * 0.16)
      ctx.fillStyle = '#3d2414'
      ctx.fillRect(sx, sy, sw, h * 0.012)
      let x = sx + w * 0.01
      while (x < sx + sw - w * 0.05) {
        const bw = w * (0.04 + r() * 0.04), bh = h * (0.035 + r() * 0.05)
        if (r() < 0.3) {
          circle(ctx, x + bw / 2, sy - bw / 2, bw / 2, presentColors[Math.floor(r() * 6)])
          circle(ctx, x + bw * 0.35, sy - bw * 0.65, bw * 0.12, 'rgba(255,255,255,0.5)')
        } else {
          present(ctx, x, sy - bh, bw, bh, presentColors[Math.floor(r() * 6)], presentColors[Math.floor(r() * 6)])
        }
        x += bw + w * 0.012
      }
    }
  }
  // floor & workbench
  ctx.fillStyle = linear(ctx, 0, h * 0.82, 0, h, [[0, '#4a2a16'], [1, '#26150a']])
  ctx.fillRect(0, h * 0.82, w, h * 0.18)
  for (let i = 0; i < 7; i++) {
    const bw = w * (0.08 + r() * 0.05), bh = h * (0.05 + r() * 0.04)
    const x = i < 4 ? w * 0.02 + i * w * 0.07 : w * 0.62 + (i - 4) * w * 0.11
    present(ctx, x, h * 0.9 - bh, bw, bh, presentColors[i % 6], presentColors[(i + 2) % 6])
  }
  // hanging lamps (bulb glow is in the dynamic layer)
  for (const lx of [0.2, 0.8]) {
    ctx.strokeStyle = '#1b0f07'; ctx.lineWidth = Math.max(1, w * 0.003)
    ctx.beginPath(); ctx.moveTo(w * lx, 0); ctx.lineTo(w * lx, h * 0.13); ctx.stroke()
    ctx.fillStyle = '#1f5a35'
    ctx.beginPath(); ctx.moveTo(w * lx - w * 0.05, h * 0.17); ctx.lineTo(w * lx + w * 0.05, h * 0.17)
    ctx.lineTo(w * lx + w * 0.015, h * 0.13); ctx.lineTo(w * lx - w * 0.015, h * 0.13); ctx.closePath(); ctx.fill()
  }
}

function workshopDynamic(ctx: Ctx, w: number, h: number, t: number) {
  for (const [i, lx] of [0.2, 0.8].entries()) {
    const a = 0.85 + Math.sin(ph(t, 3) + i * 2) * 0.05
    glow(ctx, w * lx, h * 0.19, w * 0.28, 'rgba(255,200,110,0.4)', a)
    circle(ctx, w * lx, h * 0.175, w * 0.018, '#fff1c4')
  }
}

// ---------------------------------------------------------------- tropical beach
function beachStatic(ctx: Ctx, w: number, h: number) {
  const r = mulberry32(44)
  ctx.fillStyle = linear(ctx, 0, 0, 0, h * 0.48, [[0, '#2f8fd1'], [0.65, '#8fd0ee'], [1, '#ffe0a8']])
  ctx.fillRect(0, 0, w, h)
  glow(ctx, w * 0.72, h * 0.34, w * 0.4, 'rgba(255,220,120,0.55)')
  circle(ctx, w * 0.72, h * 0.34, w * 0.08, '#fff2b8')
  // clouds
  for (let i = 0; i < 4; i++) {
    const cx = r() * w, cy = h * (0.08 + r() * 0.18)
    for (let k = 0; k < 5; k++) circle(ctx, cx + (k - 2) * w * 0.03, cy + Math.abs(k - 2) * h * 0.005, w * (0.04 - Math.abs(k - 2) * 0.008), 'rgba(255,255,255,0.85)')
  }
  // sea
  ctx.fillStyle = linear(ctx, 0, h * 0.46, 0, h * 0.64, [[0, '#1c86a8'], [1, '#4fd1d9']])
  ctx.fillRect(0, h * 0.46, w, h * 0.2)
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = Math.max(1, w * 0.003)
  for (let i = 0; i < 18; i++) {
    const y = h * (0.48 + r() * 0.14), x = r() * w
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w * 0.06, y); ctx.stroke()
  }
  // sand + foam
  ctx.beginPath(); ctx.moveTo(0, h * 0.64)
  for (let x = 0; x <= w; x += w / 24) ctx.lineTo(x, h * 0.62 + Math.sin(x / w * 9) * h * 0.012)
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath()
  ctx.fillStyle = linear(ctx, 0, h * 0.62, 0, h, [[0, '#f6e0b0'], [1, '#e2bd80']])
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = w * 0.008
  ctx.beginPath()
  for (let x = 0; x <= w; x += w / 24) ctx.lineTo(x, h * 0.62 + Math.sin(x / w * 9) * h * 0.012)
  ctx.stroke()
  // palm
  const px = w * 0.1, py = h * 0.88, topX = w * 0.24, topY = h * 0.26
  ctx.lineCap = 'round'
  for (let i = 0; i < 12; i++) {
    const t0 = i / 12, t1 = (i + 1) / 12
    const x0 = px + (topX - px) * t0 + Math.sin(t0 * Math.PI) * w * 0.05
    const y0 = py + (topY - py) * t0
    const x1 = px + (topX - px) * t1 + Math.sin(t1 * Math.PI) * w * 0.05
    const y1 = py + (topY - py) * t1
    ctx.strokeStyle = i % 2 ? '#8a5a32' : '#9c6a3c'
    ctx.lineWidth = w * (0.045 - t0 * 0.02)
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke()
  }
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI * 0.95 + i * (Math.PI * 1.1 / 6)
    const len = w * 0.22
    const ex = topX + Math.cos(a) * len, ey = topY + Math.sin(a) * len * 0.6 + len * 0.3
    ctx.beginPath(); ctx.moveTo(topX, topY)
    ctx.quadraticCurveTo(topX + Math.cos(a) * len * 0.6, topY + Math.sin(a) * len * 0.6 - len * 0.12, ex, ey)
    ctx.quadraticCurveTo(topX + Math.cos(a) * len * 0.5, topY + Math.sin(a) * len * 0.5 + len * 0.05, topX, topY)
    ctx.fillStyle = i % 2 ? '#1f8a4c' : '#27a35b'; ctx.fill()
  }
  // santa hat on the palm
  ctx.fillStyle = '#d0263a'
  ctx.beginPath(); ctx.moveTo(topX - w * 0.04, topY - h * 0.005)
  ctx.quadraticCurveTo(topX, topY - h * 0.09, topX + w * 0.07, topY - h * 0.05)
  ctx.lineTo(topX + w * 0.04, topY - h * 0.005); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#fff'; roundRect(ctx, topX - w * 0.05, topY - h * 0.012, w * 0.1, h * 0.018, h * 0.009); ctx.fill()
  circle(ctx, topX + w * 0.07, topY - h * 0.05, w * 0.016, '#fff')
  // presents + starfish
  present(ctx, w * 0.66, h * 0.84, w * 0.12, h * 0.07, '#b22234', '#d4af37')
  present(ctx, w * 0.8, h * 0.86, w * 0.1, h * 0.05, '#1f6b45', '#faf7f2')
  star(ctx, w * 0.5, h * 0.95, w * 0.035, '#f08a4b', 5, 0.5)
  star(ctx, w * 0.88, h * 0.72, w * 0.022, '#f06b8a', 5, 0.5)
}

function beachDynamic(ctx: Ctx, w: number, h: number, t: number) {
  // twinkling light string spiralling around the palm trunk
  const px = w * 0.1, py = h * 0.88, topX = w * 0.24, topY = h * 0.26
  for (let i = 0; i < 18; i++) {
    const tt = i / 18
    const x = px + (topX - px) * tt + Math.sin(tt * Math.PI) * w * 0.05 + Math.sin(tt * 30) * w * 0.018
    const y = py + (topY - py) * tt
    const on = 0.55 + 0.45 * Math.sin(ph(t, 4) + i * 1.7)
    glow(ctx, x, y, w * 0.025, BULB_COLORS[i % BULB_COLORS.length], on * 0.7)
    circle(ctx, x, y, w * 0.007, BULB_COLORS[i % BULB_COLORS.length])
  }
}

// ---------------------------------------------------------------- city lights (Orchard Road inspired)
interface CityLight { x: number; y: number; r: number; c: string; p: number }
const cityLightCache = new Map<string, CityLight[]>()

function cityLights(w: number, h: number): CityLight[] {
  const key = `${w}x${h}`
  const hit = cityLightCache.get(key)
  if (hit) return hit
  const r = mulberry32(55)
  const out: CityLight[] = []
  const vx = w / 2, vy = h * 0.6
  // street trees wrapped in fairy lights, receding towards the vanishing point
  for (let d = 0; d < 6; d++) {
    const depth = 1 - d / 6 // 1 = near
    const s = 0.25 + depth * 0.75
    for (const side of [-1, 1]) {
      const cx = vx + side * w * (0.12 + depth * 0.42)
      const cy = vy + h * 0.02 - s * h * 0.18
      const rad = w * 0.13 * s
      const count = Math.floor(60 * s)
      for (let i = 0; i < count; i++) {
        const a = r() * Math.PI * 2
        const rr = Math.sqrt(r()) * rad
        out.push({ x: cx + Math.cos(a) * rr * 1.2, y: cy + Math.sin(a) * rr * 0.75, r: w * 0.0045 * s, c: r() < 0.7 ? '#ffe9a8' : '#ffffff', p: r() * 6.28 })
      }
    }
  }
  // overhead arches of coloured bulbs
  for (let d = 0; d < 4; d++) {
    const s = 1 - d * 0.22
    const half = w * 0.5 * s
    const base = vy + h * 0.03 - (h * 0.4) * s * 0.35
    for (let i = 0; i <= 30; i++) {
      const tt = i / 30
      const x = vx - half + tt * half * 2
      const y = base - Math.sin(tt * Math.PI) * h * 0.22 * s
      out.push({ x, y, r: w * 0.007 * s, c: BULB_COLORS[(i + d) % BULB_COLORS.length], p: i * 0.6 })
    }
  }
  cityLightCache.set(key, out)
  return out
}

function cityStatic(ctx: Ctx, w: number, h: number) {
  const r = mulberry32(66)
  ctx.fillStyle = linear(ctx, 0, 0, 0, h * 0.62, [[0, '#120a33'], [0.55, '#3d1a63'], [1, '#a2466e']])
  ctx.fillRect(0, 0, w, h)
  // skyline
  let x = 0
  while (x < w) {
    const bw = w * (0.06 + r() * 0.09)
    const bh = h * (0.18 + r() * 0.32)
    const top = h * 0.6 - bh
    ctx.fillStyle = r() < 0.5 ? '#160f2e' : '#1d1540'
    ctx.fillRect(x, top, bw, bh)
    for (let wy = top + h * 0.012; wy < h * 0.58; wy += h * 0.018) {
      for (let wx = x + bw * 0.1; wx < x + bw * 0.9; wx += bw * 0.16) {
        if (r() < 0.45) {
          ctx.fillStyle = r() < 0.8 ? 'rgba(255,214,140,0.75)' : 'rgba(160,220,255,0.7)'
          ctx.fillRect(wx, wy, bw * 0.08, h * 0.008)
        }
      }
    }
    x += bw + w * 0.005
  }
  // road
  const vx = w / 2, vy = h * 0.6
  ctx.fillStyle = linear(ctx, 0, vy, 0, h, [[0, '#2a2140'], [1, '#110d1d']])
  ctx.beginPath(); ctx.moveTo(vx - w * 0.04, vy); ctx.lineTo(vx + w * 0.04, vy); ctx.lineTo(w * 1.1, h); ctx.lineTo(-w * 0.1, h); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#2f2638'
  ctx.beginPath(); ctx.moveTo(0, vy); ctx.lineTo(vx - w * 0.04, vy); ctx.lineTo(-w * 0.1, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill()
  ctx.beginPath(); ctx.moveTo(w, vy); ctx.lineTo(vx + w * 0.04, vy); ctx.lineTo(w * 1.1, h); ctx.lineTo(w, h); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = 'rgba(255,230,160,0.55)'; ctx.lineWidth = w * 0.006
  for (let i = 0; i < 6; i++) {
    const t0 = i / 6, t1 = t0 + 0.07
    ctx.beginPath()
    ctx.moveTo(vx, vy + (h - vy) * t0 * t0); ctx.lineTo(vx, vy + (h - vy) * t1 * t1)
    ctx.stroke()
  }
  // tree trunks and canopies (lights are animated)
  for (let d = 5; d >= 0; d--) {
    const depth = 1 - d / 6
    const s = 0.25 + depth * 0.75
    for (const side of [-1, 1]) {
      const cx = vx + side * w * (0.12 + depth * 0.42)
      const cy = vy + h * 0.02 - s * h * 0.18
      ctx.fillStyle = '#1a1224'
      ctx.fillRect(cx - w * 0.008 * s, cy, w * 0.016 * s, h * 0.2 * s)
      ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.15 * s, w * 0.1 * s, 0, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(20,40,30,0.9)'; ctx.fill()
    }
  }
  // bokeh
  for (let i = 0; i < 18; i++) glow(ctx, r() * w, h * (0.75 + r() * 0.25), w * (0.03 + r() * 0.05), ['rgba(255,200,120,0.5)', 'rgba(255,120,160,0.4)', 'rgba(140,200,255,0.4)'][i % 3])
}

function cityDynamic(ctx: Ctx, w: number, h: number, t: number) {
  for (const L of cityLights(w, h)) {
    const a = 0.55 + 0.45 * Math.sin(ph(t, 3) + L.p)
    ctx.globalAlpha = a
    circle(ctx, L.x, L.y, L.r, L.c)
  }
  ctx.globalAlpha = 1
  // hanging stars
  for (const [sx, sy] of [[0.3, 0.2], [0.5, 0.14], [0.7, 0.2]] as const) {
    const pulse = 0.8 + 0.2 * Math.sin(ph(t, 2) + sx * 10)
    glow(ctx, w * sx, h * sy, w * 0.08, 'rgba(255,220,120,0.5)', pulse)
    star(ctx, w * sx, h * sy, w * 0.03, '#ffe08a')
  }
}

// ---------------------------------------------------------------- aurora village
function auroraStatic(ctx: Ctx, w: number, h: number) {
  const r = mulberry32(77)
  ctx.fillStyle = linear(ctx, 0, 0, 0, h * 0.7, [[0, '#020b18'], [1, '#0e2c40']])
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 160; i++) circle(ctx, r() * w, r() * h * 0.6, w * 0.0016 * (1 + r() * 1.5), `rgba(255,255,255,${0.3 + r() * 0.7})`)
  // hills
  ctx.fillStyle = '#c6d7e6'
  ctx.beginPath(); ctx.moveTo(0, h * 0.66)
  ctx.quadraticCurveTo(w * 0.3, h * 0.58, w * 0.6, h * 0.66); ctx.quadraticCurveTo(w * 0.85, h * 0.72, w, h * 0.64)
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill()
  for (let i = 0; i < 12; i++) pine(ctx, r() * w, h * (0.66 + r() * 0.03), h * (0.08 + r() * 0.06), '#173a3a', { snowColor: '#dbe7f2' })
  ctx.fillStyle = '#f2f6fb'
  ctx.beginPath(); ctx.moveTo(0, h * 0.78); ctx.quadraticCurveTo(w * 0.5, h * 0.72, w, h * 0.8); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill()
  // cabins
  for (const [cx, s] of [[0.14, 1], [0.86, 0.9], [0.68, 0.6]] as const) {
    const bw = w * 0.16 * s, bh = h * 0.08 * s
    const x = w * cx - bw / 2, y = h * 0.8 - bh + (s < 0.7 ? -h * 0.06 : 0)
    ctx.fillStyle = '#6b3a24'; ctx.fillRect(x, y, bw, bh)
    ctx.fillStyle = '#ffd27a'
    ctx.fillRect(x + bw * 0.15, y + bh * 0.3, bw * 0.2, bh * 0.3)
    ctx.fillRect(x + bw * 0.6, y + bh * 0.3, bw * 0.2, bh * 0.3)
    glow(ctx, x + bw / 2, y + bh * 0.5, bw * 0.7, 'rgba(255,200,100,0.25)')
    ctx.fillStyle = '#fbfdff'
    ctx.beginPath(); ctx.moveTo(x - bw * 0.1, y + bh * 0.05); ctx.lineTo(x + bw / 2, y - bh * 0.6); ctx.lineTo(x + bw * 1.1, y + bh * 0.05); ctx.closePath(); ctx.fill()
  }
}

function auroraDynamic(ctx: Ctx, w: number, h: number, t: number) {
  const bands: [string, number, number][] = [['rgba(80,255,170,', 0.2, 0], ['rgba(60,200,255,', 0.28, 2], ['rgba(190,110,255,', 0.14, 4]]
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const [col, base, phase] of bands) {
    ctx.beginPath()
    const steps = 24
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * w
      const y = h * base + Math.sin(i / steps * 5 + ph(t, 0.4) + phase) * h * 0.05
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
    }
    for (let i = steps; i >= 0; i--) {
      const x = (i / steps) * w
      const y = h * (base + 0.16) + Math.sin(i / steps * 4 + ph(t, 0.3) + phase + 1) * h * 0.04
      ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.fillStyle = linear(ctx, 0, h * base, 0, h * (base + 0.2), [[0, col + '0)'], [0.4, col + '0.28)'], [1, col + '0)']])
    ctx.fill()
  }
  ctx.restore()
}

// ---------------------------------------------------------------- golden bokeh
function bokehStatic(ctx: Ctx, w: number, h: number) {
  const r = mulberry32(88)
  ctx.fillStyle = radial(ctx, w / 2, h * 0.45, 0, Math.max(w, h) * 0.8, [[0, '#24573f'], [0.6, '#163a2b'], [1, '#0a1f16']])
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 55; i++) {
    const rad = w * (0.02 + r() * 0.07)
    const col = r() < 0.75 ? `rgba(212,175,55,${0.15 + r() * 0.35})` : `rgba(178,34,52,${0.15 + r() * 0.3})`
    circle(ctx, r() * w, r() * h, rad, col)
  }
  for (let i = 0; i < 25; i++) glow(ctx, r() * w, r() * h, w * (0.02 + r() * 0.04), 'rgba(255,240,190,0.6)')
}

export const SCENES: Scene[] = [
  { id: 'fireplace', name: 'Cozy Fireplace', drawStatic: fireplaceStatic, drawDynamic: fireplaceDynamic },
  { id: 'forest', name: 'Snowy Pine Forest', drawStatic: forestStatic },
  { id: 'workshop', name: "Santa's Workshop", drawStatic: workshopStatic, drawDynamic: workshopDynamic },
  { id: 'beach', name: 'Tropical Christmas Beach', drawStatic: beachStatic, drawDynamic: beachDynamic },
  { id: 'city', name: 'Orchard Road Lights', drawStatic: cityStatic, drawDynamic: cityDynamic },
  { id: 'aurora', name: 'Northern Lights Village', drawStatic: auroraStatic, drawDynamic: auroraDynamic },
  { id: 'bokeh', name: 'Golden Bokeh', drawStatic: bokehStatic },
]

const staticCache = new Map<string, HTMLCanvasElement>()

/** Static layer of a scene, cached per size (cache is small: few sizes are ever used). */
export function sceneStatic(scene: Scene, w: number, h: number): HTMLCanvasElement {
  const key = `${scene.id}:${w}x${h}`
  let c = staticCache.get(key)
  if (!c) {
    if (staticCache.size > 24) staticCache.clear()
    c = document.createElement('canvas')
    c.width = w
    c.height = h
    scene.drawStatic(c.getContext('2d')!, w, h)
    staticCache.set(key, c)
  }
  return c
}

export function getScene(id: string): Scene {
  return SCENES.find((s) => s.id === id) ?? SCENES[0]
}

/** Small preview image for the gallery. */
export function sceneThumbnail(scene: Scene, w = 200, h = 250): string {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  scene.drawStatic(ctx, w, h)
  scene.drawDynamic?.(ctx, w, h, 1.3)
  return c.toDataURL('image/jpeg', 0.85)
}
