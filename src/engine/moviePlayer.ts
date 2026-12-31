// One interface for the "starring you" movies (the template clip with your face,
// and the Firework Portrait), so the studio screen, preview loop and recording
// are shared.

import { audioContext, startMix } from './audioMix'
import { FaceMovie, drawKey, movieTime, prepareFace, type MovieTemplate } from './faceMovie'
import { extForMime, pickMime } from './media'
import type { MusicId } from './music'
import { SparklePortrait, type SparkleTheme } from './sparklePortrait'

export interface MoviePlayer {
  readonly canvas: HTMLCanvasElement
  readonly duration: number
  readonly music: MusicId
  /** resolves when it can start from the beginning */
  rewind(): Promise<void>
  start(): void
  pause(): void
  /** current movie time, seconds */
  time(): number
  /** changes only when there is something new to draw (keeps phones cool) */
  frameKey(t: number): number
  draw(t: number): void
  /** drag on the preview to look around (3D movies) */
  look?(dx: number): void
  dispose(): void
}

export class NoFaceError extends Error {
  constructor() {
    super('We could not find a clear face. Try a well-lit, front-facing selfie with your whole face showing.')
  }
}

/** The template clip with the user's face mapped on. */
export async function templatePlayer(tpl: MovieTemplate, photo: HTMLImageElement | HTMLCanvasElement, qrUrl: string, font: string): Promise<MoviePlayer> {
  const face = await prepareFace(photo)
  if (!face) throw new NoFaceError()
  const movie = await FaceMovie.create(tpl, face, { qrUrl, font })
  const v = movie.video
  let ended = 0
  return {
    canvas: movie.canvas,
    duration: movie.duration,
    music: tpl.music,
    async rewind() {
      ended = 0
      v.pause()
      v.loop = false
      if (v.currentTime === 0 && v.readyState >= 2) return
      await new Promise<void>((r) => {
        v.addEventListener('seeked', () => r(), { once: true })
        v.currentTime = 0
      })
    },
    start() {
      void v.play().catch(() => {})
    },
    pause() {
      v.pause()
    },
    time() {
      return movieTime(movie, () => ended, (x) => (ended = x))
    },
    frameKey(t) {
      return drawKey(movie, t)
    },
    draw(t) {
      movie.draw(t, v.currentTime)
    },
    dispose() {
      movie.dispose()
    },
  }
}

/** The Firework Portrait. */
export async function sparklePlayer(photo: HTMLImageElement | HTMLCanvasElement, theme: SparkleTheme, qrUrl: string, music: MusicId): Promise<MoviePlayer> {
  const sp = await SparklePortrait.create(photo, theme, qrUrl)
  if (!sp) throw new NoFaceError()
  return {
    canvas: sp.canvas,
    duration: sp.duration,
    music,
    async rewind() {
      sp.pause()
      sp.restart()
      sp.pause()
    },
    start() {
      sp.play()
    },
    pause() {
      sp.pause()
    },
    time() {
      return sp.time()
    },
    // 30 fps
    frameKey(t) {
      return Math.floor(t * 30)
    },
    draw(t) {
      sp.draw(t)
    },
    look(dx) {
      sp.userYaw = Math.max(-1.2, Math.min(1.2, sp.userYaw + dx * 0.008))
    },
    dispose() {
      sp.dispose()
    },
  }
}

export interface MovieExport {
  blob: Blob
  ext: string
}

/** Records a movie in real time with festive music. */
export async function recordMovie(p: MoviePlayer, onProgress: (x: number) => void, signal?: AbortSignal): Promise<MovieExport> {
  const mime = pickMime('video')
  if (!mime || typeof HTMLCanvasElement.prototype.captureStream !== 'function') {
    throw new Error('Video recording is not supported in this browser.')
  }
  const ac = audioContext()
  const dest = ac.createMediaStreamDestination()
  const cleanups: (() => void)[] = []
  try {
    await p.rewind()
    p.draw(0)
    const mix = await startMix({ voiceEl: null, voiceVolume: 0, bgm: { enabled: true, volume: 0.6, music: p.music }, destination: dest, seconds: p.duration })
    cleanups.push(() => mix.stop())
    const vStream = p.canvas.captureStream(30)
    const stream = new MediaStream([...vStream.getVideoTracks(), ...dest.stream.getAudioTracks()])
    cleanups.push(() => stream.getTracks().forEach((t) => t.stop()))
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 128_000 })
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()))
    rec.start(250)
    p.start()
    let lastKey = -1
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (signal?.aborted) return reject(new DOMException('Export cancelled', 'AbortError'))
        const t = p.time()
        const key = p.frameKey(t)
        if (key !== lastKey) {
          lastKey = key
          p.draw(Math.min(t, p.duration))
        }
        onProgress(Math.min(1, t / p.duration))
        if (t >= p.duration) return resolve()
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }).finally(() => {
      if (rec.state !== 'inactive') rec.stop()
      p.pause()
    })
    await stopped
    const type = mime.split(';')[0]
    return { blob: new Blob(chunks, { type }), ext: extForMime(type) }
  } finally {
    cleanups.reverse().forEach((fn) => {
      try {
        fn()
      } catch {
        /* ignore */
      }
    })
  }
}
