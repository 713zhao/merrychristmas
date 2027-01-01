import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getState, useStore } from '../store'
import { MOVIES, MovieLoadError, primeMovie } from '../engine/faceMovie'
import { warmUpFaces } from '../engine/vision'
import { recordMovie, smoothSaveOn, sparklePlayer, templatePlayer, type MoviePlayer } from '../engine/moviePlayer'
import type { SparkleTheme } from '../engine/sparklePortrait'
import { closeCamera } from '../engine/camera'
import { downloadBlob, loadImage, subjectElement } from '../engine/media'
import { FESTIVALS, fill, shareInfo, type Festival } from '../festivals'
import { qrUrlFor } from '../site'
import { track } from '../services/analytics'
import { Notice } from './ui'

const BASE = import.meta.env.BASE_URL
type Photo = HTMLImageElement | HTMLCanvasElement

interface MovieKind {
  id: string
  badge: string
  title: string
  blurb: string
  poster: string
  video?: string
  /** called from the tap that opens the studio (iPhones only load media a tap asked for) */
  prime(): void
  make(photo: Photo): Promise<MoviePlayer>
}

const SKY: Partial<Record<string, [string, string]>> = {
  cny: ['#2a0508', '#5a0d12'],
  valentine: ['#1c0716', '#4a1033'],
  christmas: ['#04121f', '#0f2f3a'],
  halloween: ['#0d0614', '#2b0f2a'],
  diwali: ['#120a02', '#3a1a05'],
}

function sparkleTheme(f: Festival): SparkleTheme {
  const s = getState()
  const word = f.id === 'newyear' ? fill('{year}', f) : f.id === 'cny' ? '福' : f.id === 'valentine' || f.id === 'mothers' ? '♥' : f.emoji
  return {
    word,
    palette: f.look.colors.length >= 4 ? f.look.colors : [...f.look.colors, '#ffd36b', '#fff4d6', '#ff6b9a'],
    sky: SKY[f.id] ?? ['#0b0f2e', '#2a1640'],
    title: s.text.title || fill(f.greeting.title, f),
    subtitle: s.text.subtitle || fill(f.greeting.subtitle, f),
    font: `"${s.text.font || f.greeting.font}", Georgia, serif`,
  }
}

function moviesFor(f: Festival): MovieKind[] {
  const qr = qrUrlFor(f.id)
  const list: MovieKind[] = [
    {
      id: 'sparkle',
      badge: '✨ New · 3D Firework Portrait',
      title: 'You, in fireworks',
      blurb: 'A rocket bursts into thousands of sparks that become a 3D portrait of you, then explode into your greeting.',
      poster: `${BASE}movies/sparkle-poster.jpg`,
      prime: () => warmUpFaces(),
      make: (photo) => sparklePlayer(photo, sparkleTheme(f), qr, 'sparkle'),
    },
  ]
  if (f.id === 'newyear') {
    for (const m of MOVIES) {
      list.push({
        id: m.id,
        badge: '🎬 3D movie',
        title: m.title,
        blurb: m.blurb,
        poster: m.poster,
        video: m.video,
        prime: () => primeMovie(m),
        make: (photo) => templatePlayer(m, photo, qr, '"Cinzel Decorative", Georgia, serif'),
      })
    }
  }
  return list
}

/** Headline cards in the Capture step: movies that star the user's own face. */
export function FaceMovieCard() {
  const festivalId = useStore((s) => s.festival)
  const [open, setOpen] = useState<MovieKind | null>(null)
  const f = FESTIVALS.find((x) => x.id === festivalId)
  if (!f) return null
  const movies = moviesFor(f)
  const [hero, ...more] = movies
  const openIt = (m: MovieKind) => {
    m.prime() // from the tap
    setOpen(m)
  }
  return (
    <div className="space-y-2">
      <section className="card overflow-hidden p-0">
        <button type="button" className="relative block w-full text-left" onClick={() => openIt(hero)}>
          <img src={hero.poster} alt="" className="h-52 w-full object-cover object-[50%_62%]" />
          <div className="absolute inset-0 bg-gradient-to-t from-pine-900/95 via-pine-900/30 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 space-y-1 p-4">
            <div className="text-xs font-bold uppercase tracking-widest text-gold-300">{hero.badge}</div>
            <div className="font-display text-2xl text-snow">{hero.title}</div>
            <p className="text-sm text-white/80">{hero.blurb} Made on your phone, free.</p>
          </div>
        </button>
      </section>
      {more.map((m) => (
        <button key={m.id} type="button" className="card flex w-full items-center gap-3 overflow-hidden p-2 text-left" onClick={() => openIt(m)}>
          <img src={m.poster} alt="" className="h-16 w-12 shrink-0 rounded-lg object-cover" />
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-widest text-gold-300">{m.badge}</div>
            <div className="font-semibold text-snow">{m.title}</div>
            <p className="truncate text-xs text-white/70">{m.blurb}</p>
          </div>
        </button>
      ))}
      {open && createPortal(<MovieStudio kind={open} onClose={() => setOpen(null)} />, document.body)}
    </div>
  )
}

type Phase = { kind: 'pick' } | { kind: 'working'; text: string } | { kind: 'ready' } | { kind: 'recording'; p: number } | { kind: 'done'; url: string; blob: Blob; name: string; info: string }

function MovieStudio({ kind, onClose }: { kind: MovieKind; onClose: () => void }) {
  const subject = useStore((s) => s.subject)
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' })
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(false)
  const photoRef = useRef<Photo | null>(null)
  const playerRef = useRef<MoviePlayer | null>(null)
  const host = useRef<HTMLDivElement>(null)
  const abort = useRef<AbortController | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const selfieRef = useRef<HTMLInputElement>(null)

  // pause the card preview, thumbnails and camera behind the movie (phones run hot otherwise)
  useEffect(() => {
    closeCamera()
    getState().set({ exporting: true })
    return () => {
      abort.current?.abort()
      playerRef.current?.dispose()
      getState().set({ exporting: false })
    }
  }, [])

  // the preview loop: draws only when there is a new frame
  useEffect(() => {
    const p = playerRef.current
    if (phase.kind !== 'ready' || !p) return
    host.current?.replaceChildren(p.canvas)
    p.canvas.className = 'mx-auto block max-h-[62dvh] w-auto max-w-full touch-none rounded-xl'
    let raf = 0
    let lastKey = -1
    let alive = true
    let dragX: number | null = null
    const down = (e: PointerEvent) => (dragX = e.clientX)
    const move = (e: PointerEvent) => {
      if (dragX === null || !p.look) return
      p.look(e.clientX - dragX)
      dragX = e.clientX
      lastKey = -1
    }
    const up = () => (dragX = null)
    p.canvas.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    void p.rewind().then(() => {
      if (!alive) return
      p.start()
      const tick = () => {
        raf = requestAnimationFrame(tick)
        const t = p.time()
        const key = p.frameKey(t)
        if (key !== lastKey) {
          lastKey = key
          p.draw(Math.min(t, p.duration))
        }
        if (t >= p.duration + 0.8) {
          cancelAnimationFrame(raf)
          lastKey = -1
          void p.rewind().then(() => {
            if (!alive) return
            p.start()
            raf = requestAnimationFrame(tick)
          })
        }
      }
      raf = requestAnimationFrame(tick)
    })
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      p.pause()
      p.canvas.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  }, [phase.kind])

  async function build() {
    const photo = photoRef.current
    if (!photo) return
    setError(null)
    setRetry(false)
    setPhase({ kind: 'working', text: 'Putting you in the movie…' })
    try {
      playerRef.current?.dispose()
      playerRef.current = null
      playerRef.current = await kind.make(photo)
      setPhase({ kind: 'ready' })
    } catch (e) {
      setError((e as Error).message || 'Something went wrong.')
      if (e instanceof MovieLoadError) {
        setRetry(true)
        setPhase({ kind: 'working', text: 'Waiting for the movie…' })
      } else setPhase({ kind: 'pick' })
    }
  }

  async function startWith(load: () => Promise<Photo>) {
    setError(null)
    setPhase({ kind: 'working', text: 'Finding your face…' })
    try {
      photoRef.current = await load()
      await build()
    } catch (e) {
      setError((e as Error).message || 'Something went wrong.')
      setPhase({ kind: 'pick' })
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
    void startWith(async () => {
      const c = document.createElement('canvas')
      c.width = el.videoWidth
      c.height = el.videoHeight
      c.getContext('2d')!.drawImage(el, 0, 0)
      return c
    })
  }

  async function save() {
    const p = playerRef.current
    if (!p) return
    setError(null)
    abort.current = new AbortController()
    setPhase({ kind: 'recording', p: 0 })
    try {
      const r = await recordMovie(p, (x) => setPhase({ kind: 'recording', p: x }), abort.current.signal)
      track('video')
      setPhase({ kind: 'done', info: smoothSaveOn() ? r.info : '', blob: r.blob, url: URL.createObjectURL(r.blob), name: `${kind.id}-${new Date().toISOString().slice(0, 10)}.${r.ext}` })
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

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-3 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="card max-h-[96dvh] w-full max-w-md space-y-3 overflow-y-auto bg-pine p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-2xl text-gold-300">{kind.title}</h2>
          <button type="button" className="btn-ghost h-10 min-h-10 w-10 shrink-0 px-0" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>

        {phase.kind === 'pick' && (
          <div className="space-y-3">
            <p className="text-sm text-white/80">Pick a clear, front-facing photo of one face. It all happens on your phone: nothing is uploaded.</p>
            {subject && (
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
              kind.prime()
              void build()
            }}
          >
            🔄 Try again
          </button>
        )}

        <div ref={host} className={phase.kind === 'ready' || phase.kind === 'recording' ? '' : 'hidden'} />

        {phase.kind === 'ready' && (
          <div className="space-y-2">
            {playerRef.current?.look && <p className="text-center text-xs text-white/60">Drag the picture to look around in 3D</p>}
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
            {phase.info && <p className="text-center text-xs text-white/50">Saved by {phase.info}</p>}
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
