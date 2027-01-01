import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { live, mediaDuration, pickMime } from '../engine/media'
import { cameraStream, closeCamera, openCamera, snapFrame } from '../engine/camera'
import { DropZone, Notice } from './ui'

const MAX_SECONDS = 30

export function CameraCapture() {
  const mode = useStore((s) => s.mode)
  const subject = useStore((s) => s.subject)
  const cameraActive = useStore((s) => s.cameraActive)
  const recordingElapsed = useStore((s) => s.recordingElapsed)
  const countdown = useStore((s) => s.countdown)
  const set = useStore((s) => s.set)
  const setSubject = useStore((s) => s.setSubject)

  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [facing, setFacing] = useState<'user' | 'environment'>('user')
  const recRef = useRef<MediaRecorder | null>(null)
  const timers = useRef<ReturnType<typeof setInterval>[]>([])

  const clearTimers = () => {
    timers.current.forEach(clearInterval)
    timers.current = []
  }

  const stopCamera = () => {
    clearTimers()
    if (recRef.current?.state === 'recording') recRef.current.stop()
    closeCamera()
  }

  // release the camera when leaving the step
  useEffect(() => stopCamera, [])

  const startCamera = async (face = facing) => {
    setError(null)
    setStarting(true)
    stopCamera()
    try {
      await openCamera({ facing: face, audio: mode === 'video' })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setStarting(false)
    }
  }

  // open the camera straight away when there is no photo yet
  useEffect(() => {
    if (!useStore.getState().subject) void startCamera()
  }, [])

  // save battery: the camera goes off after a minute without a touch, and while the
  // app is in the background (one tap brings it back)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (!cameraActive) return
    let lastTouch = performance.now()
    const touched = () => (lastTouch = performance.now())
    const evs = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const
    evs.forEach((e) => window.addEventListener(e, touched, { passive: true }))
    const idle = () => {
      const s = useStore.getState()
      return s.recordingElapsed === null && s.countdown === null && !s.exporting
    }
    const id = setInterval(() => {
      if (idle() && performance.now() - lastTouch > 60_000) {
        stopCamera()
        setPaused(true)
      }
    }, 5000)
    const vis = () => {
      if (document.hidden && idle()) {
        stopCamera()
        setPaused(true)
      }
    }
    document.addEventListener('visibilitychange', vis)
    return () => {
      clearInterval(id)
      evs.forEach((e) => window.removeEventListener(e, touched))
      document.removeEventListener('visibilitychange', vis)
    }
  }, [cameraActive]) // eslint-disable-line react-hooks/exhaustive-deps

  // the camera may have been opened in picture mode (no microphone): when switching
  // to video, reopen it with the mic so the recording has your voice; switching
  // back to picture releases the mic again
  useEffect(() => {
    if (!cameraActive || recordingElapsed !== null) return
    const hasMic = (cameraStream()?.getAudioTracks().length ?? 0) > 0
    if ((mode === 'video') !== hasMic) void startCamera()
  }, [mode, cameraActive]) // eslint-disable-line react-hooks/exhaustive-deps

  // picture mode: snap automatically (3-2-1) once a face has been in view for ~1 s
  const armed = useRef(false)
  useEffect(() => {
    if (!cameraActive || mode !== 'picture') return
    armed.current = true
    let seen = 0
    const id = setInterval(() => {
      if (!armed.current || useStore.getState().countdown !== null) return
      seen = live.faces > 0 ? seen + 1 : 0
      if (seen >= 3) {
        armed.current = false
        snapPhoto()
      }
    }, 250)
    return () => clearInterval(id)
  }, [cameraActive, mode])

  const runCountdown = (then: () => void) => {
    let n = 3
    set({ countdown: n })
    const id = setInterval(() => {
      n -= 1
      if (n <= 0) {
        clearInterval(id)
        set({ countdown: null })
        then()
      } else set({ countdown: n })
    }, 1000)
    timers.current.push(id)
  }

  const snapPhoto = () =>
    runCountdown(async () => {
      const url = await snapFrame()
      if (!url) return
      setSubject({ kind: 'image', url, mirror: false, origin: 'camera' })
      stopCamera()
    })

  const startRecording = () =>
    runCountdown(() => {
      const stream = cameraStream()
      if (!stream) return
      const mime = pickMime('video')
      let rec: MediaRecorder
      try {
        rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 3_000_000 } : undefined)
      } catch {
        setError('Recording is not supported in this browser. Please upload a video instead.')
        return
      }
      const chunks: Blob[] = []
      const started = performance.now()
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      rec.onstop = () => {
        const duration = (performance.now() - started) / 1000
        const blob = new Blob(chunks, { type: rec.mimeType || mime || 'video/webm' })
        setSubject({ kind: 'video', url: URL.createObjectURL(blob), mirror: facing === 'user', origin: 'camera', duration })
        stopCamera()
      }
      recRef.current = rec
      rec.start(500)
      set({ recordingElapsed: 0 })
      const id = setInterval(() => {
        const el = (performance.now() - started) / 1000
        set({ recordingElapsed: el })
        if (el >= MAX_SECONDS) stopRecording()
      }, 100)
      timers.current.push(id)
    })

  const stopRecording = () => {
    clearTimers()
    if (recRef.current?.state === 'recording') recRef.current.stop()
    set({ recordingElapsed: null })
  }

  const onUpload = async (f: File) => {
    setError(null)
    stopCamera()
    const url = URL.createObjectURL(f)
    if (f.type.startsWith('image/')) {
      setSubject({ kind: 'image', url, mirror: false, origin: 'upload' })
    } else if (f.type.startsWith('video/') && mode === 'video') {
      const duration = await mediaDuration(url, 'video')
      setSubject({ kind: 'video', url, mirror: false, origin: 'upload', duration })
      if (duration > MAX_SECONDS) setError(`This clip is ${Math.round(duration)}s long, so only the first ${MAX_SECONDS}s will be used.`)
    } else {
      URL.revokeObjectURL(url)
      setError(mode === 'video' ? 'Please choose a video or image file.' : 'Please choose an image file.')
    }
  }

  const busy = countdown !== null
  const recording = recordingElapsed !== null

  return (
    <div className="space-y-3">
      {!cameraActive ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" className="btn-primary" disabled={starting} onClick={() => (setPaused(false), startCamera())}>
            {starting ? 'Starting camera…' : subject ? '📷 Retake with camera' : paused ? '📷 Camera paused to save battery: tap to resume' : '📷 Open camera'}
          </button>
          <DropZone
            accept={mode === 'video' ? 'video/*,image/png,image/jpeg,image/webp' : 'image/png,image/jpeg,image/webp'}
            onFile={onUpload}
            label={mode === 'video' ? '📁 Upload video or photo' : '📁 Upload a photo'}
          />
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {mode === 'video' &&
            (recording ? (
              <button type="button" className="btn-primary flex-1" onClick={stopRecording}>
                ⏹ Stop ({Math.max(0, MAX_SECONDS - (recordingElapsed ?? 0)).toFixed(0)}s left)
              </button>
            ) : (
              <button type="button" className="btn-primary flex-1" disabled={busy} onClick={startRecording}>
                ⏺ Record (3-2-1)
              </button>
            ))}
          {!recording && (
            <button type="button" className={mode === 'picture' ? 'btn-primary flex-1' : 'btn-ghost'} disabled={busy} onClick={() => { armed.current = false; snapPhoto() }}>
              📸 Snap photo
            </button>
          )}
          {!recording && (
            <button
              type="button"
              className="btn-ghost"
              disabled={busy}
              title="Switch camera"
              onClick={() => {
                const f = facing === 'user' ? 'environment' : 'user'
                setFacing(f)
                void startCamera(f)
              }}
            >
              🔄
            </button>
          )}
          {!recording && (
            <button type="button" className="btn-ghost" disabled={busy} onClick={stopCamera}>
              Cancel
            </button>
          )}
        </div>
      )}
      {cameraActive && mode === 'picture' && recordingElapsed === null && (
        <p className="text-sm text-gold-300">😄 Smile! We snap automatically when we see your face.</p>
      )}
      {subject && !cameraActive && (
        <div className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2 text-sm">
          <span>
            ✅ {subject.kind === 'video' ? `Video clip (${Math.round(subject.duration) || '?'}s)` : 'Photo'} ready
            {subject.origin === 'ai' && ' · AI'}
          </span>
          <button type="button" className="text-white/60 underline hover:text-white" onClick={() => setSubject(null)}>
            Remove
          </button>
        </div>
      )}
      {error && <Notice tone="warn">{error}</Notice>}
    </div>
  )
}
