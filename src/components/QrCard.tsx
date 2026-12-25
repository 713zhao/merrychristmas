import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { SITE_NAME, SITE_URL } from '../site'
import { getScene, sceneStatic } from '../engine/backgrounds'
import { drawLights, drawSnow } from '../engine/overlays'
import { downloadBlob, loadImage } from '../engine/media'
import { roundRect } from '../engine/draw'

const QR_OPTS = { margin: 1, errorCorrectionLevel: 'M' as const, color: { dark: '#163a2b', light: '#faf7f2' } }

/** Printable A4 poster (2480×3508 @300dpi would be huge; 1240×1754 is plenty for print). */
async function makePoster(url: string): Promise<Blob> {
  const W = 1240, H = 1754
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  await Promise.all([document.fonts.load('700 120px "Mountains of Christmas"'), document.fonts.load('600 40px Fredoka')]).catch(() => {})
  ctx.drawImage(sceneStatic(getScene('city'), W, H), 0, 0)
  getScene('city').drawDynamic?.(ctx, W, H, 2)
  drawSnow(ctx, W, H, 3)
  drawLights(ctx, W, H, 1)
  ctx.fillStyle = 'rgba(14,38,28,0.55)'
  ctx.fillRect(0, 0, W, H)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#d4af37'
  ctx.font = '700 150px "Mountains of Christmas", serif'
  ctx.fillText('Merry Christmas!', W / 2, 300)
  ctx.fillStyle = '#faf7f2'
  ctx.font = '600 54px Fredoka, sans-serif'
  ctx.fillText('Make your own Christmas card', W / 2, 400)
  ctx.fillText('or video greeting, free', W / 2, 470)
  const qrSize = 640
  const qx = (W - qrSize) / 2, qy = 560
  ctx.fillStyle = '#faf7f2'
  roundRect(ctx, qx - 40, qy - 40, qrSize + 80, qrSize + 80, 40)
  ctx.fill()
  const qr = await loadImage(await QRCode.toDataURL(url, { ...QR_OPTS, width: qrSize }))
  ctx.drawImage(qr, qx, qy, qrSize, qrSize)
  ctx.font = '700 64px Fredoka, sans-serif'
  ctx.fillStyle = '#d4af37'
  ctx.fillText('📱 Scan me!', W / 2, qy + qrSize + 150)
  ctx.fillStyle = '#faf7f2'
  ctx.font = '600 42px Fredoka, sans-serif'
  ctx.fillText('🎅 Santa  ·  🧝 Elf  ·  🦌 Reindeer  ·  🎨 Cartoon', W / 2, qy + qrSize + 240)
  ctx.font = '500 38px Fredoka, sans-serif'
  ctx.fillStyle = 'rgba(250,247,242,0.85)'
  ctx.fillText(url.replace(/^https?:\/\//, ''), W / 2, H - 110)
  ctx.font = '600 34px Fredoka, sans-serif'
  ctx.fillText(SITE_NAME, W / 2, H - 60)
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('poster failed'))), 'image/png'))
}

export function QrCard({ url = SITE_URL }: { url?: string }) {
  const [src, setSrc] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    QRCode.toDataURL(url, { ...QR_OPTS, width: 640 }).then(setSrc).catch(() => setSrc(null))
  }, [url])

  return (
    <div className="card flex flex-col items-center gap-3 p-5 text-center">
      <div className="label">Scan to create</div>
      {src ? (
        <img src={src} alt={`QR code linking to ${url}`} className="h-48 w-48 rounded-xl bg-snow p-2 shadow-lg" />
      ) : (
        <div className="h-48 w-48 animate-pulse rounded-xl bg-white/10" />
      )}
      <div className="break-all text-sm text-white/80">{url.replace(/^https?:\/\//, '')}</div>
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          className="btn-ghost"
          disabled={!src}
          onClick={async () => downloadBlob(await (await fetch(src!)).blob(), 'christmas-gift-studio-qr.png')}
        >
          ⬇️ QR code
        </button>
        <button
          type="button"
          className="btn-gold"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              downloadBlob(await makePoster(url), 'christmas-gift-studio-poster.png')
            } finally {
              setBusy(false)
            }
          }}
        >
          🖨️ {busy ? 'Making…' : 'Printable poster'}
        </button>
      </div>
    </div>
  )
}
