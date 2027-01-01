import { useEffect, useRef } from 'react'
import { getState, useStore } from '../store'
import { ART_STYLES, applyArtStyle } from '../engine/artStyles'
import { live, subjectElement } from '../engine/media'
import { sourceReady, sourceSize, type SubjectSource } from '../engine/subject'
import type { FaceStyle } from '../types'
import { useAiLook } from './useAiLook'
import { Notice } from './ui'

const THUMB = 192

let sample: HTMLImageElement | null = null
function sampleImage() {
  if (!sample) {
    sample = new Image()
    sample.src = `${import.meta.env.BASE_URL}style-sample.jpg`
  }
  return sample
}

/** The current camera frame, the captured photo / clip, or the sample face. */
function currentSource(): { src: SubjectSource; mirror: boolean; moving: boolean } | null {
  const s = getState()
  if (s.cameraActive && live.video && sourceReady(live.video)) return { src: live.video, mirror: live.mirror, moving: true }
  const el = !s.cameraActive ? subjectElement(s.subject) : null
  if (el && sourceReady(el)) return { src: el, mirror: !!s.subject?.mirror, moving: el instanceof HTMLVideoElement }
  const img = sampleImage()
  return sourceReady(img) ? { src: img, mirror: false, moving: false } : null
}

/**
 * The studio's headline control: one tap restyles you. Every tile is a live
 * preview of *you* in that style, drawn on the device (no upload).
 */
export function StylePicker() {
  const faceStyle = useStore((s) => s.faceStyle)
  const hasSubject = useStore((s) => !!s.subject)
  const set = useStore((s) => s.set)
  const ai = useAiLook()
  const tiles = useRef(new Map<FaceStyle, HTMLCanvasElement>())
  const aiTile = useRef<HTMLCanvasElement>(null)

  const section = useRef<HTMLElement>(null)
  // redraw the thumbnails: every ~1.5 s while the picture moves (and is on screen), else when it changes
  useEffect(() => {
    let onScreen = true
    const io = new IntersectionObserver(([e]) => (onScreen = e.isIntersecting))
    if (section.current) io.observe(section.current)
    const raw = document.createElement('canvas')
    const out = document.createElement('canvas')
    let lastKey = ''
    let lastAt = 0
    let raf = 0
    const draw = () => {
      raf = requestAnimationFrame(draw)
      if (getState().exporting || !onScreen) return
      const cur = currentSource()
      if (!cur) return
      const now = performance.now()
      const s = getState()
      const key = `${s.subject?.url ?? ''}|${s.cameraActive}|${cur.src instanceof HTMLImageElement ? cur.src.src : 'v'}`
      if (key === lastKey && (!cur.moving || now - lastAt < 1500)) return
      lastKey = key
      lastAt = now
      // square crop, biased towards the top where the face usually is
      const [sw, sh] = sourceSize(cur.src)
      const side = Math.min(sw, sh) * (sh > sw ? 0.8 : 0.9)
      const sx = (sw - side) / 2
      const sy = sh > sw ? Math.max(0, sh * 0.12 - side * 0.05) : (sh - side) / 2
      raw.width = raw.height = out.width = out.height = THUMB
      const rctx = raw.getContext('2d', { willReadFrequently: true })!
      rctx.save()
      if (cur.mirror) {
        rctx.translate(THUMB, 0)
        rctx.scale(-1, 1)
      }
      rctx.drawImage(cur.src, sx, sy, side, side, 0, 0, THUMB, THUMB)
      rctx.restore()
      for (const st of ART_STYLES) {
        const c = tiles.current.get(st.id)
        if (!c) continue
        applyArtStyle(raw, out, st.id, cur.moving)
        c.getContext('2d')!.drawImage(out, 0, 0)
      }
      // the AI tile hints at a painted look with the storybook filter
      if (aiTile.current) {
        applyArtStyle(raw, out, 'watercolor')
        aiTile.current.getContext('2d')!.drawImage(out, 0, 0)
      }
    }
    raf = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
    }
  }, [])

  const busy = !!ai.busy
  return (
    <section ref={section} className="card space-y-2 p-3" aria-label="Pick your look">
      <div className="flex items-baseline justify-between gap-2 px-1">
        <h3 className="label">✨ Pick your look</h3>
        <span className="text-xs text-white/60">Instant styles run on your phone</span>
      </div>
      <div role="radiogroup" aria-label="Art style" className="-mx-3 flex snap-x gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {ART_STYLES.map((st) => {
          const on = faceStyle === st.id && !ai.active
          return (
            <button
              key={st.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={busy}
              onClick={() => {
                if (ai.active) ai.undo()
                set({ faceStyle: st.id })
              }}
              className="w-[76px] shrink-0 snap-start text-center"
            >
              <canvas
                ref={(el) => {
                  if (el) tiles.current.set(st.id, el)
                  else tiles.current.delete(st.id)
                }}
                width={THUMB}
                height={THUMB}
                className={`aspect-square w-full rounded-2xl bg-white/10 ring-2 transition ${on ? 'ring-gold' : 'ring-transparent'}`}
              />
              <div className={`mt-1 truncate text-[11px] font-semibold ${on ? 'text-gold' : 'text-white/80'}`}>{st.label}</div>
            </button>
          )
        })}
        {ai.available && (
          <button
            type="button"
            role="radio"
            aria-checked={ai.active === 'painted'}
            disabled={busy || !hasSubject}
            onClick={() => void ai.run('painted')}
            title={hasSubject ? 'Repaint you as a hand-drawn animated film character with AI' : 'Take a photo first'}
            className="w-[76px] shrink-0 snap-start text-center disabled:opacity-60"
          >
            <span className={`relative block overflow-hidden rounded-2xl ring-2 ${ai.active === 'painted' ? 'ring-gold' : 'ring-gold/40'}`}>
              <canvas ref={aiTile} width={THUMB} height={THUMB} className="block aspect-square w-full bg-white/10" />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent pt-4 pb-1 text-[10px] font-bold text-gold">
                {ai.busy === 'painted' ? 'Painting…' : '✨ AI'}
              </span>
              {ai.busy === 'painted' && <span className="absolute inset-0 animate-pulse bg-gold/25" />}
            </span>
            <div className="mt-1 truncate text-[11px] font-semibold text-gold">Painted film</div>
          </button>
        )}
      </div>
      {ai.busy && <p className="px-1 text-xs text-white/70">✨ AI is painting your portrait… about 15 seconds.</p>}
      {ai.active && !ai.busy && (
        <div className="flex items-center justify-between gap-2 px-1 text-xs text-white/70">
          <span>Painted by AI. Tap any style to go back to your photo.</span>
          {ai.canUndo && <button type="button" className="btn-ghost px-3 py-1 text-xs" onClick={ai.undo}>↩ Undo</button>}
        </div>
      )}
      {ai.available && !hasSubject && <p className="px-1 text-xs text-white/60">Take a selfie below, then try the ✨ AI painted look (sends one still to Google AI; a few free tries a day).</p>}
      {ai.error && <Notice tone="error">{ai.error}</Notice>}
    </section>
  )
}
