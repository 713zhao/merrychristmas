import { isNativeApp, nativeShare } from '../native'
// Media element helpers: loading, hidden hosting, duration fixes, MIME picking,
// and friendly permission errors.

import type { Subject } from '../types'

let host: HTMLDivElement | null = null
/** Off-screen (but rendered) container; iOS Safari only decodes video that is in the DOM. */
export function mediaHost(): HTMLDivElement {
  if (!host) {
    host = document.createElement('div')
    host.setAttribute('aria-hidden', 'true')
    Object.assign(host.style, {
      position: 'fixed', left: '0', top: '0', width: '2px', height: '2px',
      overflow: 'hidden', opacity: '0.01', pointerEvents: 'none', zIndex: '-1',
    })
    document.body.appendChild(host)
  }
  return host
}

export function createVideo(url: string, opts: { muted?: boolean; loop?: boolean } = {}): HTMLVideoElement {
  const v = document.createElement('video')
  v.playsInline = true
  v.setAttribute('playsinline', '')
  v.muted = opts.muted ?? true
  v.loop = opts.loop ?? true
  v.preload = 'auto'
  v.crossOrigin = 'anonymous'
  v.src = url
  mediaHost().appendChild(v)
  return v
}

export function disposeMedia(el: HTMLMediaElement) {
  el.pause()
  el.removeAttribute('src')
  el.load()
  el.remove()
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not load image'))
    img.src = url
  })
}

function once(el: HTMLMediaElement, ev: string, timeoutMs = 8000): Promise<void> {
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); el.removeEventListener(ev, done); resolve() }
    const timer = setTimeout(done, timeoutMs)
    el.addEventListener(ev, done)
  })
}

/**
 * Chrome's MediaRecorder output has no duration header (reports Infinity) and
 * won't loop/seek cleanly; seeking far forward forces it to compute the real one.
 */
export async function ensureDuration(el: HTMLMediaElement): Promise<number> {
  if (el.readyState < 1) await once(el, 'loadedmetadata')
  if (el.duration === Infinity || Number.isNaN(el.duration)) {
    el.currentTime = 1e101
    await once(el, 'durationchange', 3000)
    el.currentTime = 0
  }
  return Number.isFinite(el.duration) ? el.duration : 0
}

export async function waitForFrame(v: HTMLVideoElement): Promise<void> {
  if (v.readyState >= 2) return
  await once(v, 'loadeddata')
}

export async function mediaDuration(url: string, kind: 'audio' | 'video'): Promise<number> {
  const el = document.createElement(kind)
  el.preload = 'metadata'
  el.src = url
  const d = await ensureDuration(el)
  el.removeAttribute('src')
  return d
}

export function pickMime(kind: 'video' | 'audio'): string {
  if (typeof MediaRecorder === 'undefined') return ''
  const list =
    kind === 'video'
      ? [
          // H.264 MP4 plays everywhere (iPhone, WhatsApp, PowerPoint…). AAC first,
          // then Opus audio (Chrome on Linux/Android has no AAC encoder).
          'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
          'video/mp4;codecs=avc1,mp4a.40.2',
          'video/mp4;codecs=avc1.42E01E,opus',
          'video/mp4;codecs=avc1,opus',
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
          // last: plain MP4 — Safari gives H.264 here, but Chrome would put VP9 inside
          'video/mp4',
        ]
      : ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']
  return list.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
}

export function extForMime(mime: string): string {
  if (mime.includes('mp4')) return 'mp4'
  if (mime.includes('ogg')) return 'ogg'
  return 'webm'
}

export function mediaSupported() {
  return !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
}

/** Human message for getUserMedia failures. */
export function permissionMessage(err: unknown, device: 'camera' | 'microphone'): string {
  const name = (err as { name?: string })?.name ?? ''
  if (!window.isSecureContext) return `The ${device} needs a secure (https) connection. Use file upload instead.`
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return `${device === 'camera' ? 'Camera' : 'Microphone'} access was blocked. Allow it in your browser's site settings, or upload a file instead.`
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `No ${device} was found on this device. You can upload a file instead.`
  if (name === 'NotReadableError') return `The ${device} is being used by another app. Close it and try again, or upload a file.`
  return `Could not start the ${device}. You can upload a file instead.`
}

// ---------------------------------------------------------------- preview registry

/** Live camera <video> while the camera panel is open. */
/** Live camera state; `faces` = faces seen in the latest preview frame (for auto-capture). */
export const live: { video: HTMLVideoElement | null; mirror: boolean; faces: number } = { video: null, mirror: true, faces: 0 }

const subjectEls = new Map<string, HTMLVideoElement | HTMLImageElement>()

/** Cached element for the current subject (preview playback). */
export function subjectElement(subject: Subject | null): HTMLVideoElement | HTMLImageElement | null {
  if (!subject) return null
  let el = subjectEls.get(subject.url)
  if (!el) {
    for (const [url, old] of subjectEls) {
      if (old instanceof HTMLVideoElement) disposeMedia(old)
      subjectEls.delete(url)
    }
    if (subject.kind === 'video') {
      const v = createVideo(subject.url)
      v.autoplay = true
      void ensureDuration(v).then(() => v.play().catch(() => {}))
      el = v
    } else {
      const img = new Image()
      img.src = subject.url
      el = img
    }
    subjectEls.set(subject.url, el)
  }
  return el
}

const bgImages = new Map<string, HTMLImageElement>()
export function bgImage(url: string): HTMLImageElement {
  let img = bgImages.get(url)
  if (!img) {
    img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = url
    bgImages.set(url, img)
  }
  return img
}

export function downloadBlob(blob: Blob, filename: string) {
  if (isNativeApp) {
    // app web views ignore <a download>: open the share sheet (Save Image / Save to Files…)
    void nativeShare({ files: [new File([blob], filename, { type: blob.type })], title: filename }).catch(() => {})
    return
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
