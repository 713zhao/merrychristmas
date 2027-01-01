// One interface for the "starring you" movies (the template clip with your face,
// and the Firework Portrait), so the studio screen, preview loop and recording
// are shared.

import { audioContext, startMix } from './audioMix'
import { FaceMovie, drawKey, movieTime, prepareFace, type MovieTemplate } from './faceMovie'
import { extForMime, pickMime } from './media'
import { loadMusic, scheduleMusic, type MusicId } from './music'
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
  /** frame rate of the saved video (the clip's own rate, so no frame is doubled) */
  readonly fps: number
  /** exact frame-by-frame drawing for saving: draw(i) paints frame i (time i / fps) */
  openFrames(): Promise<FrameSource>
  dispose(): void
}

export interface FrameSource {
  draw(i: number): Promise<void>
  close(): void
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
  void import('mediabunny') // the saver, fetched while the user watches
  void loadMusic(tpl.music)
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
    fps: CLIP_FPS,
    async openFrames() {
      // decode the clip itself, frame by frame, instead of sampling the playing <video>
      const mb = await import('mediabunny')
      const data = await (await fetch(tpl.video)).blob()
      const input = new mb.Input({ source: new mb.BlobSource(data), formats: mb.ALL_FORMATS })
      const track = await input.getPrimaryVideoTrack()
      if (!track) throw new Error('clip has no video')
      const frames = new mb.CanvasSink(track, { poolSize: 2 }).canvases()
      let cur: CanvasImageSource | null = null
      let at = -1
      return {
        async draw(i) {
          const t = i / CLIP_FPS
          if (t < movie.clipEnd) {
            while (at < i) {
              const n = await frames.next()
              if (n.done) break
              cur = n.value.canvas
              at++
            }
          }
          movie.draw(t, t, cur ?? undefined)
        },
        close() {
          void frames.return(undefined)
          input.dispose()
        },
      }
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
  void import('mediabunny')
  void loadMusic(music)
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
    fps: 30,
    async openFrames() {
      return {
        async draw(i) {
          sp.draw(i / 30)
        },
        close() {},
      }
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
  /** how it was saved (shown on the test link) */
  info: string
}

/**
 * Movies are saved frame by frame (smooth after TikTok / RedNote re-encode them).
 * ?smooth=off in the link uses the old real-time recording; any ?smooth shows how it saved.
 */
function smoothFlag(): string | null {
  try {
    const q = new URLSearchParams(location.search).get('smooth')
    if (q != null) sessionStorage.setItem('smoothSave', q)
    return sessionStorage.getItem('smoothSave')
  } catch {
    return null
  }
}
export function smoothSaveOn(): boolean {
  return smoothFlag() !== 'off'
}
/** the "Saved by …" line, for testing */
export function saveInfoOn(): boolean {
  return smoothFlag() != null
}

/** The template clips are made at 24 fps. */
const CLIP_FPS = 24
/** Longest a frame-by-frame save may take before falling back to a real-time recording. */
const SLOW_LIMIT_MS = 30_000

/**
 * Saves a movie with festive music. Renders it frame by frame at a constant frame rate
 * when the browser can encode video (smooth after TikTok / RedNote re-encode it);
 * otherwise records it in real time.
 */
export async function recordMovie(p: MoviePlayer, onProgress: (x: number) => void, signal?: AbortSignal): Promise<MovieExport> {
  const t0 = performance.now()
  const secs = () => ((performance.now() - t0) / 1000).toFixed(1)
  let why = ''
  if (smoothSaveOn()) {
    if (typeof VideoEncoder === 'undefined') why = 'no VideoEncoder'
    else {
      try {
        const r = await renderMovie(p, onProgress, signal)
        return { ...r, info: `frame-by-frame · ${r.info} · ${secs()} s` }
      } catch (e) {
        if ((e as Error).name === 'AbortError') throw e
        why = (e as Error).message
        console.warn('frame-by-frame export failed, recording in real time', e)
      }
    }
  }
  const r = await recordLive(p, onProgress, signal)
  return { ...r, info: `real-time recording${why ? ` (${why})` : ''} · ${r.blob.type} · ${secs()} s` }
}

/** Music for the whole movie, rendered offline (sample-exact, no waiting). */
async function renderMusic(music: MusicId, seconds: number): Promise<AudioBuffer> {
  const rate = 48000
  await loadMusic(music)
  const oac = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate)
  const g = oac.createGain()
  g.gain.value = 0.6
  g.gain.setValueAtTime(0.6, Math.max(0, seconds - 0.6))
  g.gain.linearRampToValueAtTime(0, seconds)
  g.connect(oac.destination)
  scheduleMusic(music, oac, g, 0, seconds)
  return oac.startRendering()
}

async function renderMovie(p: MoviePlayer, onProgress: (x: number) => void, signal?: AbortSignal): Promise<MovieExport> {
  const mb = await import('mediabunny')
  const W = p.canvas.width, H = p.canvas.height
  const fps = p.fps
  // generous bitrate so the sparkles survive the sites' own re-compression
  const bitrate = Math.round(Math.min(16e6, Math.max(8e6, (10e6 * W * H) / (1280 * 720))))
  if (!(await mb.canEncodeVideo('avc', { width: W, height: H, bitrate, frameRate: fps }))) throw new Error('no H.264 encoder')
  const audioCodec = await mb.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000, bitrate: 192e3 })
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() })
  const video = new mb.VideoSampleSource({ codec: 'avc', bitrate, keyFrameInterval: 2 })
  const ctx2d = p.canvas.getContext('2d')
  if (!ctx2d) throw new Error('movie canvas is not 2D')
  output.addVideoTrack(video, { frameRate: fps })
  const audio = audioCodec ? new mb.AudioBufferSource({ codec: audioCodec, bitrate: 192e3 }) : null
  if (audio) output.addAudioTrack(audio)
  const music = renderMusic(p.music, p.duration).catch(() => null)
  p.pause()
  const frames = await p.openFrames()
  try {
    await output.start()
    const n = Math.round(p.duration * fps)
    let tWarm = 0
    for (let i = 0; i < n; i++) {
      if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError')
      // a phone without a hardware encoder would take minutes: record in real time instead
      if (i === 6) tWarm = performance.now()
      if (i === 24 && ((performance.now() - tWarm) / 18) * n > SLOW_LIMIT_MS && sessionStorage.getItem('smoothSave') !== 'force') throw new Error('video encoder too slow')
      await frames.draw(i)
      const px = ctx2d.getImageData(0, 0, W, H).data
      const sample = new mb.VideoSample(px, { format: 'RGBA', codedWidth: W, codedHeight: H, timestamp: i / fps, duration: 1 / fps })
      await video.add(sample)
      sample.close()
      if (i % 4 === 0) {
        onProgress((i / n) * 0.97)
        await new Promise((r) => setTimeout(r, 0)) // let the progress bar paint
      }
    }
    video.close()
    const buf = await music
    if (audio && buf) await audio.add(buf)
    audio?.close()
    await output.finalize()
    onProgress(1)
    return { blob: new Blob([output.target.buffer!], { type: 'video/mp4' }), ext: 'mp4', info: `${fps} fps · ${Math.round(bitrate / 1e6)} Mbps · audio ${audioCodec ?? 'none'}${buf ? '' : ' (music failed)'}` }
  } catch (e) {
    void output.cancel().catch(() => {})
    throw e
  } finally {
    frames.close()
  }
}

/** Records a movie in real time with festive music (browsers without WebCodecs). */
async function recordLive(p: MoviePlayer, onProgress: (x: number) => void, signal?: AbortSignal): Promise<MovieExport> {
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
    return { blob: new Blob(chunks, { type }), ext: extForMime(type), info: '' }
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
