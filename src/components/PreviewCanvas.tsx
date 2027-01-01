import { useEffect, useRef } from 'react'
import { getState, useStore } from '../store'
import { renderFrame, type BgSource } from '../engine/compositor'
import { needsFaces, settingsOf, sizeForWidth } from '../engine/exporter'
import { getFacePatch, type Rect } from '../engine/faceFilters'
import { bgImage, live, subjectElement } from '../engine/media'
import { previewLevel, previewElapsed, previewFeatures, previewTimeline } from '../engine/previewPlayer'
import { SubjectProcessor, type SubjectSource } from '../engine/subject'
import { ensureVision } from '../engine/vision'

const PREVIEW_WIDTH = 600

type Drag =
  | { kind: 'subject'; offX: number; offY: number }
  | { kind: 'sticker'; id: string; offX: number; offY: number }
  | { kind: 'pinch'; startDist: number; startScale: number }

export function PreviewCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rectRef = useRef<Rect | null>(null)
  const procRef = useRef<SubjectProcessor | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())

  const countdown = useStore((s) => s.countdown)
  const recordingElapsed = useStore((s) => s.recordingElapsed)
  const visionStatus = useStore((s) => s.visionStatus)
  const visionError = useStore((s) => s.visionError)
  const hasSubject = useStore((s) => !!s.subject || s.cameraActive)
  const aspect = useStore((s) => s.aspect)
  const [W, H] = sizeForWidth(aspect, PREVIEW_WIDTH)

  // render loop
  useEffect(() => {
    procRef.current ??= new SubjectProcessor()
    const proc = procRef.current
    const t0 = performance.now()
    let raf = 0
    let last = 0
    // nothing is drawn while the preview is scrolled out of view
    let onScreen = true
    const io = new IntersectionObserver(([e]) => (onScreen = e.isIntersecting))
    if (canvasRef.current) io.observe(canvasRef.current)
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      // ~30 fps is plenty for the preview and halves the work (phones stay cool);
      // the live camera draws at ~24 fps, since each frame has to be copied off the GPU
      if (now - last < (live.video ? 40 : 30)) return
      last = now
      const s = getState()
      const c = canvasRef.current
      if (!c || s.exporting || (!onScreen && s.recordingElapsed === null)) return
      const ctx = c.getContext('2d')
      if (!ctx) return
      const t = (performance.now() - t0) / 1000
      const playing = s.previewPlaying

      let src: SubjectSource | null = null
      let mirror = false
      let isStatic = false
      if (s.cameraActive && live.video && live.video.readyState >= 2) {
        src = live.video
        mirror = live.mirror
      } else if (s.subject && !s.cameraActive) {
        src = subjectElement(s.subject)
        mirror = s.subject.mirror
        isStatic = s.subject.kind === 'image'
      }
      const faces = needsFaces(s) || s.cameraActive
      if (src && (s.removeBg || faces) && s.visionStatus === 'idle') void ensureVision()

      const processed = src
        ? proc.process(src, { removeBg: s.removeBg, style: s.faceStyle, needFaces: faces, isStatic, maxSize: 540 })
        : null
      if (src === live.video) live.faces = processed?.faces.length ?? 0
      const bg: BgSource =
        s.background.kind === 'preset' ? { kind: 'scene', id: s.background.id } : { kind: 'image', img: bgImage(s.background.url) }
      rectRef.current = renderFrame(ctx, c.width, c.height, settingsOf(s), {
        bg,
        subject: processed && { ...processed, mirror },
        t: playing ? previewElapsed() : t,
        audioLevel: previewLevel(),
        audio: playing ? previewFeatures() : undefined,
        timeline: playing ? (previewTimeline() ?? undefined) : undefined,
        animateStill: s.mode === 'video' && s.subject?.kind === 'image' && !s.cameraActive,
        facePatch: s.faceCharacter === 'custom' ? getFacePatch(s.customFaceUrl) : null,
        showPlaceholder: !s.cameraActive,
      })
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
    }
  }, [])

  // wheel-to-resize needs a non-passive listener
  useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    const onWheel = (e: WheelEvent) => {
      if (!rectRef.current) return
      e.preventDefault()
      const tr = getState().transform
      getState().patchTransform({ scale: clampScale(tr.scale * Math.exp(-e.deltaY * 0.0015)) })
    }
    c.addEventListener('wheel', onWheel, { passive: false })
    return () => c.removeEventListener('wheel', onWheel)
  }, [])

  const norm = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    const p = norm(e)
    pointers.current.set(e.pointerId, p)
    canvasRef.current?.setPointerCapture(e.pointerId)
    const s = getState()
    if (pointers.current.size === 2 && rectRef.current) {
      const [a, b] = [...pointers.current.values()]
      dragRef.current = { kind: 'pinch', startDist: Math.hypot(a.x - b.x, a.y - b.y), startScale: s.transform.scale }
      return
    }
    for (const st of [...s.stickers].reverse()) {
      const dx = (p.x - st.x) * W
      const dy = (p.y - st.y) * H
      if (Math.hypot(dx, dy) < st.size * W * 0.6) {
        dragRef.current = { kind: 'sticker', id: st.id, offX: p.x - st.x, offY: p.y - st.y }
        return
      }
    }
    const r = rectRef.current
    if (r) {
      const px = p.x * W, py = p.y * H
      if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
        dragRef.current = { kind: 'subject', offX: p.x - s.transform.x, offY: p.y - s.transform.y }
      }
    }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    const p = norm(e)
    pointers.current.set(e.pointerId, p)
    const d = dragRef.current
    if (!d) return
    const s = getState()
    if (d.kind === 'pinch' && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      s.patchTransform({ scale: clampScale(d.startScale * (dist / Math.max(0.01, d.startDist))) })
    } else if (d.kind === 'subject') {
      s.patchTransform({ x: clamp(p.x - d.offX, 0, 1), y: clamp(p.y - d.offY, 0, 1.2) })
    } else if (d.kind === 'sticker') {
      s.moveSticker(d.id, clamp(p.x - d.offX, 0, 1), clamp(p.y - d.offY, 0, 1))
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size === 0) dragRef.current = null
  }

  return (
    <div className="relative mx-auto w-fit">
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="block h-auto w-auto max-w-full max-h-[42dvh] lg:max-h-[calc(100dvh-8.5rem)] rounded-2xl shadow-2xl shadow-black/50 ring-1 ring-gold/30 touch-none select-none"
        aria-label="Live preview of your greeting"
      />
      {countdown !== null && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span key={countdown} className="font-display text-[9rem] leading-none text-snow drop-shadow-[0_4px_20px_rgba(0,0,0,.6)] animate-ping [animation-duration:1s] [animation-iteration-count:1]">
            {countdown}
          </span>
        </div>
      )}
      {recordingElapsed !== null && (
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1 text-sm font-semibold">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" /> REC {recordingElapsed.toFixed(1)}s / 30s
        </div>
      )}
      {visionStatus === 'loading' && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-3 py-1 text-xs">
          ✨ Loading on-device face magic…
        </div>
      )}
      {visionStatus === 'error' && visionError && (
        <div className="absolute bottom-3 left-3 right-3 rounded-xl bg-cranberry/90 px-3 py-2 text-xs">{visionError}</div>
      )}
      {hasSubject && visionStatus !== 'loading' && (
        <div className="pointer-events-none absolute bottom-2 right-3 hidden text-[11px] text-white/70 drop-shadow lg:block">
          Drag to move · scroll to resize
        </div>
      )}
    </div>
  )
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const clampScale = (v: number) => clamp(v, 0.2, 1.6)
