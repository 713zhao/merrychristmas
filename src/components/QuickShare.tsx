import { useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { getState, useStore } from '../store'
import { exportGif, exportPicture } from '../engine/exporter'
import { downloadBlob } from '../engine/media'
import { track } from '../services/analytics'
import { shareInfo } from '../festivals'
import { MUSIC_LABEL } from '../engine/music'
const shareMeta = () => { const i = shareInfo(getState().festival); return { title: i.title, text: i.text } }
import { Notice } from './ui'

const stamp = () => new Date().toISOString().slice(0, 10)

/** Native share sheet with the file attached; falls back to a download. */
async function shareOrDownload(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: blob.type })
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], ...shareMeta() })
      track('share')
      return
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return // share sheet closed
  }
  downloadBlob(blob, filename)
}

/**
 * Share / save straight from the Capture step: snap, then share with the default
 * settings. A PNG is prepared in the background so the share sheet opens on the
 * first tap (browsers only allow it right after a tap).
 */
export function QuickShare() {
  const mode = useStore((s) => s.mode)
  const subject = useStore((s) => s.subject)
  // anything that changes the card invalidates the prepared PNG
  const look = useStore(useShallow((s) => [s.background, s.faceStyle, s.faceCharacter, s.customFaceUrl, s.text, s.effects, s.stickers, s.transform, s.removeBg, s.aspect, s.template, s.audioSource, s.voice, s.bgm]))
  const [png, setPng] = useState<Blob | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setPng(null)
    if (!subject || mode !== 'picture') return
    let alive = true
    const timer = setTimeout(() => {
      exportPicture(getState())
        .then((b) => alive && setPng(b))
        .catch(() => {})
    }, 500)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [subject, mode, ...look]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!subject) return null

  if (mode === 'video') {
    const { audioSource, voice, bgm } = getState()
    const parts = [
      audioSource === 'voice' && voice ? '🎙️ your recorded voice' : audioSource === 'clip' ? '🎤 your voice from the clip' : null,
      bgm.enabled && bgm.volume > 0 ? MUSIC_LABEL[bgm.music] : null,
    ].filter(Boolean)
    return (
      <div className="space-y-2">
        <p className="text-sm text-white/75">Sound: {parts.length ? parts.join(' + ') : '🔇 silent'}</p>
        <p className="text-xs text-white/60">Tap <strong>🎬 Create my video</strong> at the bottom when you're ready.</p>
        {audioSource === 'none' && <p className="text-xs text-white/60">Want your voice in it? Record it under “Your voice” below.</p>}
      </div>
    )
  }

  const getPng = async () => png ?? (await exportPicture(getState()))
  const run = async (label: string, fn: () => Promise<void>) => {
    setError(null)
    setBusy(label)
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message || 'Something went wrong')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        className="btn-gold w-full py-3 text-lg"
        disabled={!!busy}
        onClick={() => run('Preparing…', async () => {
          const b = await getPng()
          track('picture')
          await shareOrDownload(b, `${shareInfo(getState().festival).file}-${stamp()}.png`)
        })}
      >
        📤 Share my card
      </button>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className="btn-primary"
          disabled={!!busy}
          onClick={() => run('Saving…', async () => {
            downloadBlob(await getPng(), `${shareInfo(getState().festival).file}-${stamp()}.png`)
            track('picture')
          })}
        >
          ⬇️ Save PNG
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={!!busy}
          onClick={() => run('Animating… 0%', async () => {
            getState().set({ exporting: true })
            try {
              const b = await exportGif(getState(), (p) => setBusy(`Animating… ${Math.round(p * 100)}%`))
              track('picture')
              await shareOrDownload(b, `${shareInfo(getState().festival).file}-${stamp()}.gif`)
            } finally {
              getState().set({ exporting: false })
            }
          })}
        >
          {busy?.startsWith('Animating') ? busy : '✨ Animated GIF'}
        </button>
      </div>
      <p className="text-xs text-white/60">Want different props, a cartoon look or your own message? Use the steps above. Your photo stays.</p>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  )
}
