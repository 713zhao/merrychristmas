import { useRef, useState } from 'react'
import { useStore, type AppState } from '../store'
import type { Subject } from '../types'
import { isFaceSwapConfigured, transformFaceImage, type AiFacePreset } from '../services/aiService'
import { subjectStill } from './FaceTransformSelector'

type Before = { subject: Subject; faceCharacter: AppState['faceCharacter']; faceStyle: AppState['faceStyle'] }

/** Shared "turn my photo into X with AI" flow (Gemini), with undo. */
export function useAiLook() {
  const [busy, setBusy] = useState<AiFacePreset | null>(null)
  const [error, setError] = useState<string | null>(null)
  const previous = useRef<Before | null>(null)
  const [lastPreset, setLastPreset] = useState<AiFacePreset | null>(null)

  const run = async (preset: AiFacePreset) => {
    const st = useStore.getState()
    const subject = st.subject
    if (!subject || busy) return
    setBusy(preset)
    setError(null)
    try {
      const out = await transformFaceImage(await subjectStill(subject), preset, { festival: st.festival })
      const now = useStore.getState()
      // undo goes back to the photo from before any AI look
      if (subject.origin !== 'ai' || !previous.current) previous.current = { subject, faceCharacter: now.faceCharacter, faceStyle: now.faceStyle }
      now.setSubject({ kind: 'image', url: URL.createObjectURL(out), mirror: false, origin: 'ai' })
      // the AI result already contains the look; drop the instant overlays
      now.set({ faceStyle: 'original', faceCharacter: 'none', removeBg: true })
      setLastPreset(preset)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const undo = () => {
    const p = previous.current
    if (!p) return
    previous.current = null
    setLastPreset(null)
    const st = useStore.getState()
    st.setSubject(p.subject)
    st.set({ faceCharacter: p.faceCharacter, faceStyle: p.faceStyle })
  }

  const subject = useStore((s) => s.subject)
  const active = subject?.origin === 'ai' ? lastPreset : null
  return { available: isFaceSwapConfigured(), run, undo, busy, error, active, canUndo: !!previous.current && subject?.origin === 'ai' }
}
