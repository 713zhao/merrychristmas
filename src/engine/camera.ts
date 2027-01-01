// Camera control for the Capture step (open, close, snap a frame).

import { getState } from '../store'
import { live, mediaHost, mediaSupported, permissionMessage } from './media'

let stream: MediaStream | null = null
/** bumps on every open/close so a slow permission prompt can't revive a closed camera */
let seq = 0

export function cameraStream() {
  return stream
}

export class CameraError extends Error {}

/** Opens the camera and routes it into the live preview. Throws CameraError with a friendly message. */
export async function openCamera(opts: { facing?: 'user' | 'environment'; audio?: boolean } = {}): Promise<void> {
  const facing = opts.facing ?? 'user'
  if (!mediaSupported()) throw new CameraError('This browser cannot access the camera. Please upload a photo instead.')
  closeCamera()
  const token = ++seq
  // 720p is plenty (the preview is 600 px wide) and far cheaper to process than 1080p
  const video = { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }
  let s: MediaStream
  try {
    s = await navigator.mediaDevices.getUserMedia({ video, audio: !!opts.audio })
  } catch (e) {
    if (!opts.audio) throw new CameraError(permissionMessage(e, 'camera'))
    // maybe only the microphone was refused: retry with the camera alone
    try {
      s = await navigator.mediaDevices.getUserMedia({ video, audio: false })
    } catch (e2) {
      throw new CameraError(permissionMessage(e2, 'camera'))
    }
  }
  if (token !== seq) {
    s.getTracks().forEach((t) => t.stop()) // closed while the permission prompt was open
    return
  }
  stream = s
  const v = document.createElement('video')
  v.playsInline = true
  v.muted = true
  v.srcObject = s
  mediaHost().appendChild(v)
  await v.play().catch(() => {})
  live.video = v
  live.mirror = facing === 'user'
  live.faces = 0
  getState().set({ cameraActive: true })
}

export function closeCamera() {
  seq++
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  if (live.video) {
    live.video.srcObject = null
    live.video.remove()
    live.video = null
  }
  live.faces = 0
  const s = getState()
  if (s.cameraActive || s.countdown !== null || s.recordingElapsed !== null) s.set({ cameraActive: false, countdown: null, recordingElapsed: null })
}

/** Grabs the current camera frame as a JPEG blob URL (mirrored like the preview for selfies). */
export function snapFrame(): Promise<string | null> {
  const v = live.video
  if (!v || !v.videoWidth) return Promise.resolve(null)
  const c = document.createElement('canvas')
  c.width = v.videoWidth
  c.height = v.videoHeight
  const ctx = c.getContext('2d')!
  if (live.mirror) {
    ctx.translate(c.width, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(v, 0, 0)
  return new Promise((resolve) => c.toBlob((b) => resolve(b ? URL.createObjectURL(b) : null), 'image/jpeg', 0.92))
}
