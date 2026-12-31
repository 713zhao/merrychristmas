import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getState, useStore } from '../store'
import { FaceMovie, MOVIES, MovieLoadError, movieTime, prepareFace, primeMovie, recordFaceMovie, type MovieTemplate, type UserFace } from '../engine/faceMovie'
import { downloadBlob, loadImage, subjectElement } from '../engine/media'
import { shareInfo } from '../festivals'
import { qrUrlFor } from '../site'
import { track } from '../services/analytics'
import { Notice } from './ui'

/** Templates offered for a festival (only New Year so far). */
function moviesFor(festival: string): MovieTemplate[] {
  return festival === 'newyear' ? MOVIES : []
}

/** Headline card in the Capture step: "Star in a 3D movie" with your own face. */
export function FaceMovieCard() {
  const festival = useStore((s) => s.festival)
  const [open, setOpen] = useState<MovieTemplate | null>(null)
  const movies = moviesFor(festival)
  if (!movies.length) return null
  const m = movies[0]
  return (
    <section className="card overflow-hidden p-0">
      <button type="button" className="relative block w-full text-left" onClick={() => {
          primeMovie(m) // from the tap, so iPhones start loading the clip
          setOpen(m)
        }}>
        <video src={m.video} poster={m.poster} muted loop autoPlay playsInline preload="metadata" className="h-44 w-full object-cover object-[50%_35%] opacity-90" />
        <div className="absolute inset-0 bg-gradient-to-t from-pine-900/95 via-pine-900/40 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 space-y-1 p-4">
          <div className="text-xs font-bold uppercase tracking-widest text-gold-300">🎬 New · Star in a 3D movie</div>
          <div className="font-display text-2xl text-snow">{m.title}</div>
          <p className="text-sm text-white/80">{m.blurb} Your face, made on your phone, free.</p>
        </div>
      </button>
      {open && createPortal(<FaceMovieStudio tpl={open} onClose={() => setOpen(null)} />, document.body)}
    </section>
  )
}

type Phase = { kind: 'pick' } | { kind: 'working'; text: string } | { kind: 'ready' } | { kind: 'recording'; p: number } | { kind: 'done'; url: string; blob: Blob; name: string }

function FaceMovieStudio({ tpl, onClose }: { tpl: MovieTemplate; onClose: () => void }) {
  const subject = useStore((s) => s.subject)
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' })
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(false)
  const faceRef = useRef<UserFace | null>(null)
  const movieRef = useRef<FaceMovie | null>(null)
  const host = useRef<HTMLDivElement>(null)
  const abort = useRef<AbortController | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const selfieRef = useRef<HTMLInputElement>(null)

  useEffect(
    () => () => {
      abort.current?.abort()
      movieRef.current?.dispose()
    },
    [],
  )

  // the picture loop while previewing
  useEffect(() => {
    const movie = movieRef.current
    if (phase.kind !== 'ready' || !movie) return
    host.current?.replaceChildren(movie.canvas)
    movie.canvas.className = 'mx-auto block max-h-[62dvh] w-auto max-w-full rounded-xl'
    const v = movie.video
    v.loop = false
    v.currentTime = 0
    void v.play().catch(() => {})
    let ended = 0
    let raf = 0
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const t = movieTime(movie, () => ended, (x) => (ended = x))
      movie.draw(t, v.currentTime)
      if (t >= movie.duration + 0.6) {
        ended = 0
        v.currentTime = 0
        void v.play().catch(() => {})
      }
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      v.pause()
    }
  }, [phase.kind])

  async function startWith(load: () => Promise<HTMLImageElement | HTMLCanvasElement>) {
    setError(null)
    setPhase({ kind: 'working', text: 'Finding your face…' })
    try {
      const img = await load()
      const face = await prepareFace(img)
      if (!face) {
        setError('We could not find a clear face. Try a well-lit, front-facing selfie with your whole face showing.')
        setPhase({ kind: 'pick' })
        return
      }
      faceRef.current = face
      await openMovie()
    } catch (e) {
      setError((e as Error).message || 'Something went wrong.')
      setPhase({ kind: 'pick' })
    }
  }

  async function openMovie() {
    const face = faceRef.current
    if (!face) return
    setError(null)
    setRetry(false)
    setPhase({ kind: 'working', text: 'Putting you in the movie…' })
    try {
      movieRef.current?.dispose()
      const f = getState().festival
      movieRef.current = await FaceMovie.create(tpl, face, { qrUrl: qrUrlFor(f), font: '"Cinzel Decorative", Georgia, serif' })
      setPhase({ kind: 'ready' })
    } catch (e) {
      setError((e as Error).message || 'Something went wrong.')
      if (e instanceof MovieLoadError) {
        setRetry(true)
        setPhase({ kind: 'working', text: 'Waiting for the movie…' })
      } else setPhase({ kind: 'pick' })
    }
  }

  const fromFile = (file: File | undefined) => {
    if (!file) return
    const url = URL.createObjectURL(file)
    void startWith(() => loadImage(url))
  }

  const fromSubject = () => {
    const el = subjectElement(subject)
    if (!el) return
    if (el instanceof HTMLImageElement) return void startWith(async () => el)
    // a clip: use its current frame
    void startWith(async () => {
      const c = document.createElement('canvas')
      c.width = el.videoWidth
      c.height = el.videoHeight
      c.getContext('2d')!.drawImage(el, 0, 0)
      return c
    })
  }

  async function save() {
    const movie = movieRef.current
    if (!movie) return
    setError(null)
    abort.current = new AbortController()
    setPhase({ kind: 'recording', p: 0 })
    try {
      const r = await recordFaceMovie(movie, (p) => setPhase({ kind: 'recording', p }), abort.current.signal)
      track('video')
      setPhase({ kind: 'done', blob: r.blob, url: URL.createObjectURL(r.blob), name: `${tpl.id}-${new Date().toISOString().slice(0, 10)}.${r.ext}` })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message || 'Recording failed.')
      setPhase({ kind: 'ready' })
    }
  }

  async function share(blob: Blob, name: string) {
    const file = new File([blob], name, { type: blob.type })
    const i = shareInfo(getState().festival)
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: i.title, text: i.text })
        track('share')
        return
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
    downloadBlob(blob, name)
  }

  const canUseSubject = !!subject

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-3 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="card max-h-[96dvh] w-full max-w-md space-y-3 overflow-y-auto bg-pine p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-2xl text-gold-300">🎬 {tpl.title}</h2>
          <button type="button" className="btn-ghost h-10 min-h-10 w-10 shrink-0 px-0" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>

        {phase.kind === 'pick' && (
          <div className="space-y-3">
            <p className="text-sm text-white/80">Pick a clear, front-facing photo of one face. Your face goes onto the star of the movie. It all happens on your phone: nothing is uploaded.</p>
            {canUseSubject && (
              <button type="button" className="btn-gold w-full" onClick={fromSubject}>
                🙂 Use my photo from this card
              </button>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn-primary" onClick={() => selfieRef.current?.click()}>
                🤳 Take a selfie
              </button>
              <button type="button" className="btn-ghost" onClick={() => fileRef.current?.click()}>
                🖼️ Choose photo
              </button>
            </div>
            <input ref={selfieRef} type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => fromFile(e.target.files?.[0])} />
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => fromFile(e.target.files?.[0])} />
          </div>
        )}

        {phase.kind === 'working' && !retry && (
          <div className="space-y-2 py-6 text-center">
            <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-gold/30 border-t-gold" />
            <p className="text-sm text-white/80">{phase.text}</p>
          </div>
        )}
        {retry && (
          <button
            type="button"
            className="btn-gold w-full"
            onClick={() => {
              primeMovie(tpl) // a tap lets the iPhone load the clip
              void openMovie()
            }}
          >
            🔄 Try again
          </button>
        )}

        <div ref={host} className={phase.kind === 'ready' || phase.kind === 'recording' ? '' : 'hidden'} />

        {phase.kind === 'ready' && (
          <div className="space-y-2">
            <button type="button" className="btn-gold w-full" onClick={() => void save()}>
              💾 Save my movie
            </button>
            <button type="button" className="btn-ghost w-full" onClick={() => setPhase({ kind: 'pick' })}>
              🔄 Use a different photo
            </button>
          </div>
        )}

        {phase.kind === 'recording' && (
          <div className="space-y-2">
            <div className="h-3 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-cranberry to-gold transition-[width]" style={{ width: `${Math.round(phase.p * 100)}%` }} />
            </div>
            <p className="text-sm text-white/80">Recording your movie… {Math.round(phase.p * 100)}%. Keep this screen open.</p>
          </div>
        )}

        {phase.kind === 'done' && (
          <div className="space-y-2">
            <video src={phase.url} controls playsInline autoPlay className="mx-auto max-h-[58dvh] w-auto rounded-xl" />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn-primary" onClick={() => void share(phase.blob, phase.name)}>
                📤 Share
              </button>
              <button type="button" className="btn-ghost" onClick={() => downloadBlob(phase.blob, phase.name)}>
                ⬇️ Download
              </button>
            </div>
            <button type="button" className="btn-ghost w-full" onClick={() => setPhase({ kind: 'ready' })}>
              ↩ Back to the movie
            </button>
          </div>
        )}

        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </div>
  )
}
