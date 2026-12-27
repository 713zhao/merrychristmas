import { useRef, useState } from 'react'
import { useStore } from '../store'
import type { Subject } from '../types'
import { isFaceSwapConfigured, transformFaceImage } from '../services/aiService'
import { subjectStill } from './FaceTransformSelector'
import { Notice } from './ui'

/** One tap: turn the captured photo into a 3D animated-movie character (Gemini). */
export function MovieStarButton() {
  const subject = useStore((s) => s.subject)
  const set = useStore((s) => s.set)
  const setSubject = useStore((s) => s.setSubject)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const previous = useRef<{ subject: Subject; faceCharacter: ReturnType<typeof useStore.getState>['faceCharacter']; faceStyle: ReturnType<typeof useStore.getState>['faceStyle'] } | null>(null)
  if (!isFaceSwapConfigured() || !subject) return null

  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      const out = await transformFaceImage(await subjectStill(subject), 'pixar3d', { festival: useStore.getState().festival })
      const st = useStore.getState()
      previous.current = { subject, faceCharacter: st.faceCharacter, faceStyle: st.faceStyle }
      setSubject({ kind: 'image', url: URL.createObjectURL(out), mirror: false, origin: 'ai' })
      // the AI result already wears the hat and sweater
      set({ faceStyle: 'original', faceCharacter: 'none', removeBg: true })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const undo = () => {
    const p = previous.current
    if (!p) return
    previous.current = null
    setSubject(p.subject)
    set({ faceCharacter: p.faceCharacter, faceStyle: p.faceStyle })
  }

  const isAi = subject.origin === 'ai'
  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        <button type="button" className="btn-gold flex-1" disabled={busy || isAi} onClick={run}>
          {busy ? '✨ Turning you into a movie star… (about 15 s)' : isAi ? '✨ You are a 3D movie star!' : '✨ Make me a 3D movie star (AI)'}
        </button>
        {isAi && previous.current && !busy && (
          <button type="button" className="btn-ghost shrink-0" onClick={undo}>↩ Undo</button>
        )}
      </div>
      {!isAi && !busy && (
        <p className="text-xs text-white/60">Sends one still photo to Google AI. A few free tries per person each day.{subject.kind === 'video' ? ' Your clip becomes an animated portrait.' : ''}</p>
      )}
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  )
}
