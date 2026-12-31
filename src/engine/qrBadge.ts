// "Scan to make yours" QR badge stamped on exported cards and videos, so every
// greeting that gets forwarded brings people back to the studio.

import QRCode from 'qrcode'
import { roundRect, type Ctx } from './draw'

let qr: HTMLCanvasElement | null = null
let pending: Promise<void> | null = null
let qrUrl = ''

export function ensureQr(url: string): Promise<void> {
  if (qr && qrUrl === url) return Promise.resolve()
  if (pending && qrUrl === url) return pending
  qrUrl = url
  const c = document.createElement('canvas')
  pending = QRCode.toCanvas(c, url, { margin: 1, width: 360, errorCorrectionLevel: 'M', color: { dark: '#163a2b', light: '#ffffff' } })
    .then(() => {
      qr = c
    })
    .catch(() => {
      qr = null
    })
  return pending
}

/**
 * Small white card with the QR code and a caption, in the corner opposite the
 * greeting text (bottom-right when the text is on top, top-right otherwise).
 */
export function drawQrBadge(ctx: Ctx, W: number, H: number, opts: { textAtTop: boolean; framed: boolean; lights: boolean }) {
  if (!qr) return
  const u = Math.min(W, H) / 1080
  const size = Math.round(Math.min(W, H) * 0.15)
  const pad = 12 * u
  const caption = 30 * u
  const cardW = size + pad * 2
  const cardH = size + pad * 2 + caption
  const margin = (opts.framed ? 72 : 28) * u
  const x = W - margin - cardW
  const y = opts.textAtTop ? H - margin - cardH : margin + (opts.lights ? 70 * u : 0)
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.35)'
  ctx.shadowBlur = 16 * u
  ctx.fillStyle = '#ffffff'
  roundRect(ctx, x, y, cardW, cardH, 16 * u)
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.imageSmoothingEnabled = false // keep QR modules crisp
  ctx.drawImage(qr, x + pad, y + pad, size, size)
  ctx.imageSmoothingEnabled = true
  ctx.fillStyle = '#b22234'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `700 ${Math.round(19 * u)}px Fredoka, "Segoe UI", sans-serif`
  ctx.fillText('Scan to make yours!', x + cardW / 2, y + pad + size + caption / 2 + 1 * u)
  ctx.restore()
}
