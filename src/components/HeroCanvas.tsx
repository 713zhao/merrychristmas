import { useEffect, useRef } from 'react'
import { renderFrame, type RenderSettings } from '../engine/compositor'

const SCENES = ['fireplace', 'city', 'forest', 'aurora', 'workshop', 'beach']
const GREETINGS = ['Merry Christmas!', 'Happy Holidays!', "Season's Greetings", 'Joy to the World', 'Ho Ho Ho!', 'Merry & Bright']
const FONTS = ['Mountains of Christmas', 'Great Vibes', 'Berkshire Swash']

/** Animated card preview cycling through scenes: a live demo of the renderer. */
export function HeroCanvas() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let raf = 0
    const t0 = performance.now()
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const c = ref.current
      if (!c) return
      const t = (performance.now() - t0) / 1000
      const i = Math.floor(t / 3.5) % SCENES.length
      const s: RenderSettings = {
        transform: { x: 0.5, y: 0.7, scale: 0.6 },
        faceStyle: 'original',
        faceCharacter: 'none',
        text: { title: GREETINGS[i], subtitle: 'Made with Christmas Gift Studio', font: FONTS[i % FONTS.length], color: '#faf7f2', position: 'top' },
        effects: { snow: true, lights: true, sparkles: true, frame: (['gold', 'holly', 'candy'] as const)[i % 3], qr: false },
        stickers: [{ id: 'a', emoji: ['🎅', '🦌', '🧝', '⛄', '🎁', '🔔'][i], x: 0.5, y: 0.66, size: 0.32 }],
      }
      renderFrame(c.getContext('2d')!, c.width, c.height, s, { bg: { kind: 'scene', id: SCENES[i] }, subject: null, t, facePatch: null })
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={ref} width={480} height={600} className="h-auto w-full max-w-sm rounded-3xl shadow-2xl shadow-black/60 ring-2 ring-gold/40" aria-label="Animated example greeting cards" />
}
