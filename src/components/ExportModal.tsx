import { useEffect, useRef, useState } from 'react'
import { getState, useStore } from '../store'
import { exportGif, exportPicture, exportVideo, type VideoExportResult } from '../engine/exporter'
import { downloadBlob } from '../engine/media'
import { stopPreview } from '../engine/previewPlayer'
import { Notice } from './ui'
import { ShareBar } from './ShareBar'
import { shareInfo } from '../festivals'
const shareMeta = () => { const i = shareInfo(getState().festival); return { title: i.title, text: i.text } }
import { track } from '../services/analytics'

type Result = { blob: Blob; url: string; filename: string; kind: 'image' | 'video'; note?: string }

export function ExportModal({ onClose }: { onClose: () => void }) {
  const mode = useStore((s) => s.mode)
  const [progress, setProgress] = useState(0)
  const [phase, setPhase] = useState<string>('Preparing…')
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const started = useRef(false)
  // picture mode offers a still PNG and an animated GIF (made on demand)
  const [png, setPng] = useState<Result | null>(null)
  const [gif, setGif] = useState<Result | null>(null)
  const [gifProgress, setGifProgress] = useState<number | null>(null)
  const [format, setFormat] = useState<'png' | 'gif'>('png')
  const urls = useRef<string[]>([])
  const objectUrl = (b: Blob) => {
    const u = URL.createObjectURL(b)
    urls.current.push(u)
    return u
  }
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])

  useEffect(() => {
    if (started.current) return
    started.current = true
    stopPreview()
    const s = getState()
    const stamp = new Date().toISOString().slice(0, 10)
    s.set({ exporting: true })
    abort.current = new AbortController()
    const run = async () => {
      try {
        if (s.mode === 'picture') {
          setPhase('Painting your card…')
          const blob = await exportPicture(s)
          const r: Result = { blob, url: objectUrl(blob), filename: `${shareInfo(getState().festival).file}-${stamp}.png`, kind: 'image' }
          setPng(r)
          setResult(r)
          track('picture')
        } else {
          const res: VideoExportResult = await exportVideo(
            s,
            (p, ph) => {
              setProgress(p)
              setPhase(ph === 'preparing' ? 'Preparing…' : ph === 'recording' ? 'Recording your video…' : 'Finishing…')
            },
            abort.current!.signal,
          )
          setResult({
            blob: res.blob,
            url: objectUrl(res.blob),
            filename: `${shareInfo(getState().festival).file}-${stamp}.${res.ext}`,
            kind: 'video',
            note: res.ext === 'webm' ? 'Saved as WebM, which plays in Chrome, Firefox, Android and WhatsApp. Safari exports MP4.' : undefined,
          })
          track('video')
        }
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setError((e as Error).message || 'Export failed')
        else onClose()
      } finally {
        getState().set({ exporting: false })
      }
    }
    void run()
    // no abort in cleanup: StrictMode re-runs effects in dev; closing the dialog aborts explicitly
  }, [onClose])

  const makeGif = async () => {
    setFormat('gif')
    if (gif) return setResult(gif)
    if (gifProgress !== null) return
    setGifProgress(0)
    setError(null)
    getState().set({ exporting: true })
    try {
      const blob = await exportGif(getState(), setGifProgress, abort.current?.signal)
      const r: Result = { blob, url: objectUrl(blob), filename: `${shareInfo(getState().festival).file}-${new Date().toISOString().slice(0, 10)}.gif`, kind: 'image', note: 'Animated GIF loops forever, great for WhatsApp, Telegram and email.' }
      setGif(r)
      setResult(r)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message || 'GIF export failed')
      setFormat('png')
    } finally {
      setGifProgress(null)
      getState().set({ exporting: false })
    }
  }

  const canShare = (() => {
    if (!result || !navigator.canShare) return false
    try {
      return navigator.canShare({ files: [new File([result.blob], result.filename, { type: result.blob.type })] })
    } catch {
      return false
    }
  })()

  const share = async () => {
    if (!result) return
    try {
      await navigator.share({
        files: [new File([result.blob], result.filename, { type: result.blob.type })],
        ...shareMeta(),
      })
    } catch { /* user cancelled */ }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="card w-full max-w-lg space-y-4 bg-pine p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-3xl text-gold-300">{result ? 'Ready to share! 🎉' : mode === 'video' ? 'Making your video' : 'Making your card'}</h2>
          <button type="button" className="btn-ghost h-10 min-h-10 w-10 px-0" aria-label="Close" onClick={() => { abort.current?.abort(); onClose() }}>✕</button>
        </div>

        {!result && !error && (
          <div className="space-y-3">
            <div className="h-3 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full bg-gradient-to-r from-cranberry to-gold transition-[width] ${mode === 'picture' ? 'w-1/2 animate-pulse' : ''}`}
                style={mode === 'video' ? { width: `${Math.round(progress * 100)}%` } : undefined}
              />
            </div>
            <p className="text-sm text-white/80">{phase}{mode === 'video' && ` ${Math.round(progress * 100)}%`}</p>
            {mode === 'video' && <Notice>Videos record in real time, so keep this tab open and visible until it finishes.</Notice>}
          </div>
        )}

        {error && <Notice tone="error">{error}</Notice>}

        {result && (
          <div className="space-y-3">
            {mode === 'picture' && png && (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/25 p-1" role="tablist" aria-label="Format">
                <button type="button" role="tab" aria-selected={format === 'png'} className={`rounded-lg py-2 text-sm font-semibold ${format === 'png' ? 'bg-gold text-pine-900' : 'text-white/75 hover:bg-white/10'}`} onClick={() => { setFormat('png'); setResult(png) }}>
                  🖼️ Still (PNG)
                </button>
                <button type="button" role="tab" aria-selected={format === 'gif'} className={`rounded-lg py-2 text-sm font-semibold ${format === 'gif' ? 'bg-gold text-pine-900' : 'text-white/75 hover:bg-white/10'}`} onClick={() => void makeGif()}>
                  ✨ Animated (GIF)
                </button>
              </div>
            )}
            {gifProgress !== null && (
              <div className="space-y-1">
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-gradient-to-r from-cranberry to-gold transition-[width]" style={{ width: `${Math.round(gifProgress * 100)}%` }} />
                </div>
                <p className="text-xs text-white/70">Animating snow & lights… {Math.round(gifProgress * 100)}%</p>
              </div>
            )}
            <div className="overflow-hidden rounded-xl bg-black/30">
              {result.kind === 'image' ? (
                <img src={result.url} alt="Your greeting card" className="mx-auto max-h-[55dvh] w-auto" />
              ) : (
                <video src={result.url} controls playsInline autoPlay className="mx-auto max-h-[55dvh] w-auto" />
              )}
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn-primary flex-1" disabled={gifProgress !== null} onClick={() => downloadBlob(result.blob, result.filename)}>
                ⬇️ Download {result.filename.split('.').pop()?.toUpperCase()}
              </button>
              {canShare && (
                <button type="button" className="btn-gold flex-1" onClick={() => { track('share'); void share() }}>📤 Share</button>
              )}
            </div>
            <p className="text-xs text-white/60">{(result.blob.size / 1024 / 1024).toFixed(1)} MB{result.note ? ` · ${result.note}` : ''}</p>
            <div className="space-y-2 border-t border-white/10 pt-3">
              <p className="text-sm text-white/80">Invite friends to make their own:</p>
              <ShareBar compact />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
