import { useStore } from '../store'
import { useAiLook } from './useAiLook'
import { Notice } from './ui'

/** One tap: turn the captured photo into a 3D animated-movie character (Gemini). */
export function MovieStarButton() {
  const subject = useStore((s) => s.subject)
  const ai = useAiLook()
  if (!ai.available || !subject) return null
  const busy = ai.busy === 'pixar3d'
  const isStar = ai.active === 'pixar3d'
  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        <button type="button" className="btn-gold flex-1" disabled={!!ai.busy || isStar} onClick={() => void ai.run('pixar3d')}>
          {busy ? '✨ Turning you into a movie star… (about 15 s)' : isStar ? '✨ You are a 3D movie star!' : '✨ Make me a 3D movie star (AI)'}
        </button>
        {isStar && ai.canUndo && (
          <button type="button" className="btn-ghost shrink-0" onClick={ai.undo}>↩ Undo</button>
        )}
      </div>
      {!isStar && !busy && (
        <p className="text-xs text-white/60">Sends one still photo to Google AI. A few free tries per person each day.{subject.kind === 'video' ? ' Your clip becomes an animated portrait.' : ''}</p>
      )}
      {ai.error && <Notice tone="error">{ai.error}</Notice>}
    </div>
  )
}
