// PNG and video export. Video is rendered in real time onto a canvas whose
// captureStream() is recorded together with the mixed audio by MediaRecorder.

import type { AppState } from '../store'
import type { Aspect } from '../types'
import { audioContext, decodeAudio, startMix } from './audioMix'
import { loadSleighAssets } from './sleigh'
import { renderFrame, type BgSource, type RenderSettings, type Timeline } from './compositor'
import { defaultTimeline } from './templates'
import { getFacePatch } from './faceFilters'
import { createVideo, disposeMedia, ensureDuration, extForMime, loadImage, pickMime, waitForFrame } from './media'
import { SubjectProcessor, type SubjectSource } from './subject'
import { ensureVision } from './vision'
import { ensureQr } from './qrBadge'
import { setLoop } from './draw'
import { qrUrlFor } from '../site'
import type { ProcessedSubject } from './subject'
import type { FacePatch } from './faceFilters'

export function sizeForWidth(aspect: Aspect, width: number): [number, number] {
  const [a, b] = aspect.split(':').map(Number)
  return [width, Math.round((width * b) / a)]
}

export function needsFaces(s: Pick<AppState, 'faceCharacter' | 'faceStyle'>) {
  return s.faceCharacter !== 'none' || s.faceStyle === 'anime'
}

export function settingsOf(s: AppState): RenderSettings {
  return {
    transform: s.transform,
    faceStyle: s.faceStyle,
    faceCharacter: s.faceCharacter,
    text: s.text,
    effects: s.effects,
    stickers: s.stickers,
    template: s.template,
    theme: s.theme,
  }
}

async function loadBg(s: AppState): Promise<BgSource> {
  if (s.template === 'sleigh') await loadSleighAssets()
  if (s.background.kind === 'preset') return { kind: 'scene', id: s.background.id }
  return { kind: 'image', img: await loadImage(s.background.url).catch(() => null) }
}

async function loadFonts(s: AppState) {
  try {
    await Promise.all([
      document.fonts.load(`700 80px "${s.text.font}"`, `${s.text.title} ${s.text.subtitle}`),
      document.fonts.load('600 40px Fredoka'),
      document.fonts.load('700 80px "Cinzel Decorative"', '0123456789'),
      document.fonts.load('400 80px "Ma Shan Zheng"', '福大吉利月春鼠牛虎兔龙蛇马羊猴鸡狗猪'),
    ])
  } catch { /* fonts are a nice-to-have */ }
}

interface PicturePrep {
  bg: BgSource
  processed: (ProcessedSubject & { mirror: boolean }) | null
  facePatch: FacePatch | null
}

/** Loads everything a still card needs (background, processed subject, fonts, QR). */
async function preparePicture(s: AppState, maxSize: number): Promise<PicturePrep> {
  await Promise.all([loadFonts(s), ensureQr(qrUrlFor(s.festival))])
  if (s.subject && (s.removeBg || needsFaces(s))) await ensureVision()
  const bg = await loadBg(s)
  let src: SubjectSource | null = null
  if (s.subject?.kind === 'image') src = await loadImage(s.subject.url)
  else if (s.subject?.kind === 'video') {
    // a card from a video subject uses one good frame
    const v = createVideo(s.subject.url)
    await ensureDuration(v)
    v.currentTime = Math.min(0.5, (v.duration || 1) / 2)
    await new Promise((r) => v.addEventListener('seeked', r, { once: true }))
    const c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    c.getContext('2d')!.drawImage(v, 0, 0)
    disposeMedia(v)
    src = c
  }
  const p = src ? new SubjectProcessor().process(src, { removeBg: s.removeBg, style: s.faceStyle, needFaces: needsFaces(s), isStatic: true, maxSize }) : null
  return {
    bg,
    // copy the canvases: the processor reuses its buffers
    processed: p && { ...p, canvas: cloneCanvas(p.canvas), raw: cloneCanvas(p.raw), mirror: s.subject!.mirror },
    facePatch: s.faceCharacter === 'custom' ? getFacePatch(s.customFaceUrl) : null,
  }
}

function cloneCanvas(c: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas')
  out.width = c.width
  out.height = c.height
  out.getContext('2d')!.drawImage(c, 0, 0)
  return out
}

export async function exportPicture(s: AppState): Promise<Blob> {
  const [W, H] = sizeForWidth(s.aspect, 1080)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const prep = await preparePicture(s, 1400)
  renderFrame(canvas.getContext('2d')!, W, H, settingsOf(s), { bg: prep.bg, subject: prep.processed, t: 1.5, still: true, facePatch: prep.facePatch })
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'),
  )
}

/**
 * Animated GIF of the card (snow, twinkling lights, flickering fire…). Exactly one
 * seamless loop is rendered: see setLoop() in draw.ts.
 */
export async function exportGif(s: AppState, onProgress: (p: number) => void, signal?: AbortSignal): Promise<Blob> {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc')
  const LOOP = Math.PI // seconds; ~3.1 s loop
  const FRAMES = 40
  const [W, H] = sizeForWidth(s.aspect, 480)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const prep = await preparePicture(s, 720)
  const settings = settingsOf(s)
  const frameAt = (i: number) => {
    renderFrame(ctx, W, H, settings, { bg: prep.bg, subject: prep.processed, t: (i / FRAMES) * LOOP, facePatch: prep.facePatch })
    return ctx.getImageData(0, 0, W, H).data
  }
  setLoop(LOOP)
  try {
    // one shared palette from a few sample frames: smaller file, no colour flicker
    const samples = [0, FRAMES / 3, (2 * FRAMES) / 3].map((i) => frameAt(Math.round(i)))
    const joined = new Uint8ClampedArray(samples.reduce((n, a) => n + a.length, 0))
    samples.reduce((off, a) => (joined.set(a, off), off + a.length), 0)
    const palette = quantize(joined, 256)
    const gif = GIFEncoder()
    for (let i = 0; i < FRAMES; i++) {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
      const index = applyPalette(frameAt(i), palette)
      gif.writeFrame(index, W, H, i === 0 ? { palette, delay: Math.round((LOOP * 1000) / FRAMES), repeat: 0 } : { delay: Math.round((LOOP * 1000) / FRAMES) })
      onProgress((i + 1) / FRAMES)
      await new Promise((r) => setTimeout(r, 0)) // keep the UI responsive
    }
    gif.finish()
    return new Blob([gif.bytes().slice()], { type: 'image/gif' })
  } finally {
    setLoop(0)
  }
}

export interface VideoExportResult {
  blob: Blob
  mime: string
  ext: string
  duration: number
}

/** Length and key moments of the video for the chosen template. */
export function planTimeline(s: Pick<AppState, 'audioSource' | 'subject' | 'template'>, subjectDur: number, voiceDur: number): Timeline {
  const soundDur = s.audioSource === 'voice' ? voiceDur : s.audioSource === 'clip' ? subjectDur : 0
  const base = Math.max(s.audioSource === 'voice' ? voiceDur : 0, s.subject?.kind === 'video' ? subjectDur : 0)
  const duration = Math.round(Math.min(30, Math.max(10, base || 10)) * 10) / 10
  return defaultTimeline(s.template, Math.min(soundDur, 30), duration)
}

export function videoDuration(s: Pick<AppState, 'audioSource' | 'subject' | 'template'>, subjectDur: number, voiceDur: number): number {
  return planTimeline(s, subjectDur, voiceDur).duration
}

export async function exportVideo(
  s: AppState,
  onProgress: (p: number, phase: 'preparing' | 'recording' | 'finalizing') => void,
  signal: AbortSignal,
): Promise<VideoExportResult> {
  const mime = pickMime('video')
  if (!mime || typeof HTMLCanvasElement.prototype.captureStream !== 'function') {
    throw new Error('Video recording is not supported in this browser. Try Chrome, Edge, Firefox or Safari 14.1+.')
  }
  onProgress(0, 'preparing')
  const [W, H] = sizeForWidth(s.aspect, 720)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  await Promise.all([loadFonts(s), ensureQr(qrUrlFor(s.festival))])
  if (s.subject && (s.removeBg || needsFaces(s))) await ensureVision()
  const bg = await loadBg(s)

  const cleanups: (() => void)[] = []
  try {
    let src: SubjectSource | null = null
    let subjectDur = 0
    let clipEl: HTMLVideoElement | null = null
    if (s.subject?.kind === 'video') {
      clipEl = createVideo(s.subject.url, { muted: s.audioSource !== 'clip', loop: true })
      cleanups.push(() => disposeMedia(clipEl!))
      subjectDur = (await ensureDuration(clipEl)) || s.subject.duration || 0
      await waitForFrame(clipEl)
      src = clipEl
    } else if (s.subject?.kind === 'image') {
      src = await loadImage(s.subject.url)
    }

    let voiceEl: HTMLAudioElement | null = null
    let voiceDur = 0
    if (s.audioSource === 'voice' && s.voice) {
      voiceEl = new Audio(s.voice.url)
      voiceEl.preload = 'auto'
      cleanups.push(() => disposeMedia(voiceEl!))
      voiceDur = (await ensureDuration(voiceEl)) || s.voice.duration
    }
    const timeline = planTimeline(s, subjectDur, voiceDur)
    const duration = timeline.duration

    const ac = audioContext()
    const dest = ac.createMediaStreamDestination()
    // decode the voice / clip sound into memory; fall back to playing the element
    const soundUrl = s.audioSource === 'clip' ? s.subject?.url : s.audioSource === 'voice' ? s.voice?.url : undefined
    const voiceBuffer = soundUrl ? await decodeAudio(soundUrl) : null
    if (voiceBuffer && voiceEl) {
      disposeMedia(voiceEl)
      voiceEl = null
    }
    const mixEl = voiceBuffer ? null : s.audioSource === 'clip' ? clipEl : voiceEl
    if (clipEl && voiceBuffer && s.audioSource === 'clip') clipEl.muted = true
    const mix = await startMix({
      voiceBuffer,
      voiceLoop: s.audioSource === 'clip' && timeline.voiceDelay === 0,
      voiceEl: mixEl,
      voiceVolume: s.voiceVolume,
      bgm: s.bgm,
      destination: dest,
      seconds: duration,
      voiceDelay: timeline.voiceDelay,
      swellAt: timeline.swellAt,
    })
    cleanups.push(() => mix.stop())

    const vStream = canvas.captureStream(30)
    const stream = new MediaStream([...vStream.getVideoTracks(), ...dest.stream.getAudioTracks()])
    cleanups.push(() => stream.getTracks().forEach((t) => t.stop()))
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5_000_000, audioBitsPerSecond: 128_000 })
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()))

    const proc = new SubjectProcessor()
    const settings = settingsOf(s)
    const facePatch = s.faceCharacter === 'custom' ? getFacePatch(s.customFaceUrl) : null
    const opts = { removeBg: s.removeBg, style: s.faceStyle, needFaces: needsFaces(s), isStatic: !(src instanceof HTMLVideoElement), maxSize: 640 }
    const draw = (t: number) => {
      const processed = src ? proc.process(src, opts) : null
      renderFrame(ctx, W, H, settings, {
        bg,
        subject: processed && { ...processed, mirror: s.subject!.mirror },
        t,
        audioLevel: mix.level(),
        audio: mix.features(),
        timeline,
        animateStill: s.subject?.kind === 'image',
        facePatch,
      })
    }

    draw(0)
    const delayMs = timeline.voiceDelay * 1000
    if (clipEl) {
      clipEl.currentTime = 0
      if (delayMs) {
        const el = clipEl
        setTimeout(() => void el.play().catch(() => {}), delayMs)
      } else await clipEl.play()
    }
    if (voiceEl) {
      voiceEl.currentTime = 0
      if (delayMs) {
        const el = voiceEl
        setTimeout(() => void el.play().catch(() => {}), delayMs)
      } else await voiceEl.play()
    }
    rec.start(250)
    const t0 = performance.now()
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (signal.aborted) return reject(new DOMException('Export cancelled', 'AbortError'))
        const t = (performance.now() - t0) / 1000
        draw(t)
        onProgress(Math.min(1, t / duration), 'recording')
        if (t >= duration) return resolve()
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }).finally(() => {
      if (rec.state !== 'inactive') rec.stop()
    })
    onProgress(1, 'finalizing')
    await stopped
    const type = mime.split(';')[0]
    return { blob: new Blob(chunks, { type }), mime: type, ext: extForMime(type), duration }
  } finally {
    cleanups.reverse().forEach((fn) => {
      try { fn() } catch { /* ignore */ }
    })
  }
}
