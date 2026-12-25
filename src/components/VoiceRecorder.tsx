import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { audioContext } from '../engine/audioMix'
import { mediaDuration, mediaSupported, permissionMessage, pickMime } from '../engine/media'
import { DropZone, Notice, fmtTime } from './ui'

const MAX_SECONDS = 30
const AUDIO_ACCEPT = 'audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/wave,audio/mp4,audio/x-m4a,audio/aac,.mp3,.wav,.m4a'

export function VoiceRecorder() {
  const voice = useStore((s) => s.voice)
  const setVoice = useStore((s) => s.setVoice)
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cleanup = useRef<(() => void) | null>(null)
  const recRef = useRef<MediaRecorder | null>(null)

  useEffect(() => () => cleanup.current?.(), [])

  const start = async () => {
    setError(null)
    if (!mediaSupported()) {
      setError('This browser cannot record audio. Please upload an audio file instead.')
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (e) {
      setError(permissionMessage(e, 'microphone'))
      return
    }
    const ac = audioContext()
    if (ac.state !== 'running') await ac.resume()
    const src = ac.createMediaStreamSource(stream)
    const analyser = ac.createAnalyser()
    analyser.fftSize = 1024
    src.connect(analyser)
    const buf = new Uint8Array(analyser.fftSize)

    const mime = pickMime('audio')
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
    const chunks: Blob[] = []
    const t0 = performance.now()
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    rec.onstop = () => {
      const duration = (performance.now() - t0) / 1000
      const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' })
      setVoice({ url: URL.createObjectURL(blob), name: 'Recorded greeting', duration, source: 'recorded' })
    }
    recRef.current = rec
    rec.start(250)
    setRecording(true)

    let raf = 0
    const draw = () => {
      raf = requestAnimationFrame(draw)
      const el = (performance.now() - t0) / 1000
      setElapsed(el)
      if (el >= MAX_SECONDS) stop()
      const c = canvasRef.current
      if (!c) return
      const ctx = c.getContext('2d')!
      analyser.getByteTimeDomainData(buf)
      ctx.clearRect(0, 0, c.width, c.height)
      ctx.lineWidth = 3
      ctx.strokeStyle = '#d4af37'
      ctx.beginPath()
      for (let i = 0; i < buf.length; i++) {
        const x = (i / buf.length) * c.width
        const y = (buf[i] / 255) * c.height
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
    draw()
    cleanup.current = () => {
      cancelAnimationFrame(raf)
      if (rec.state === 'recording') rec.stop()
      src.disconnect()
      stream.getTracks().forEach((t) => t.stop())
      cleanup.current = null
    }
  }

  const stop = () => {
    cleanup.current?.()
    setRecording(false)
  }

  const onUpload = async (f: File) => {
    setError(null)
    if (!f.type.startsWith('audio/') && !/\.(mp3|wav|m4a)$/i.test(f.name)) {
      setError('Please choose an MP3, WAV or M4A file.')
      return
    }
    const url = URL.createObjectURL(f)
    const duration = await mediaDuration(url, 'audio')
    setVoice({ url, name: f.name, duration, source: 'upload' })
    if (duration > MAX_SECONDS) setError(`This audio is ${Math.round(duration)}s long, so only the first ${MAX_SECONDS}s will be used.`)
  }

  return (
    <div className="space-y-3">
      {recording ? (
        <div className="space-y-2">
          <canvas ref={canvasRef} width={600} height={90} className="h-16 w-full rounded-xl bg-pine-900/70" />
          <button type="button" className="btn-primary w-full" onClick={stop}>
            ⏹ Stop recording · {fmtTime(elapsed)} / 0:30
          </button>
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" className="btn-primary" onClick={start}>
            🎙️ {voice ? 'Re-record voice' : 'Record your voice'}
          </button>
          <DropZone accept={AUDIO_ACCEPT} onFile={onUpload} label="🎵 Upload audio" sub="MP3, WAV or M4A" />
        </div>
      )}
      {voice && !recording && (
        <div className="space-y-2 rounded-xl bg-white/5 p-3">
          <div className="flex items-center justify-between text-sm">
            <span className="truncate">🎧 {voice.name} · {fmtTime(voice.duration)}</span>
            <button type="button" className="text-white/60 underline hover:text-white" onClick={() => setVoice(null)}>
              Remove
            </button>
          </div>
          <audio src={voice.url} controls className="w-full" />
        </div>
      )}
      {error && <Notice tone="warn">{error}</Notice>}
    </div>
  )
}
