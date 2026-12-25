import { getState, useStore } from '../store'
import type { Template } from '../types'
import { TEMPLATES } from '../engine/templates'
import { Notice } from './ui'

/** Applies sensible companions for a template (only when the user hasn't chosen otherwise). */
function choose(id: Template) {
  const s = getState()
  const patch: Partial<typeof s> = { template: id }
  if (id === 'aurora' && s.faceCharacter === 'none' && s.faceStyle === 'original') {
    patch.faceCharacter = 'elf'
    patch.faceStyle = 'cartoon'
  }
  if (id === 'snowglobe' || id === 'papercraft' || id === 'cinema') patch.removeBg = true
  s.set(patch)
}

function Hint() {
  const template = useStore((s) => s.template)
  const mode = useStore((s) => s.mode)
  const hasVoice = useStore((s) => s.audioSource !== 'none')
  if (template === 'singalong' && !hasVoice) return <Notice>🎤 Record your voice on the Capture step: the lights, star and sparks react to it.</Notice>
  if (template === 'storyboard' && mode === 'video') return <Notice>🎬 A 16–20 second mini-movie: wide shot, then your voice greeting, then a close-up sign-off.</Notice>
  if (template === 'sleigh') return <Notice>🛷 Your face appears as Santa in the flying sleigh. Look straight at the camera for the best fit. Video: fly-in, close-up for your voice, then off across the moon.</Notice>
  if (template === 'cinema') return <Notice>🎞️ Opening titles, rack focus, twinkling lights and a fairy-dust comet. Looks best with a 🎬 Movie scene, and with the ✨ 3D Movie Star AI look on the Face step.</Notice>
  if (template === 'aurora') return <Notice>🌌 Starts with your original photo, then an aurora wipe reveals your festive look (pick it on the Face step).</Notice>
  if (template !== 'classic' && mode === 'picture') return <Notice>✨ Animated templates look best in 🎬 Video mode or as an animated GIF.</Notice>
  return null
}

export function TemplatePicker({ compact = false }: { compact?: boolean }) {
  const template = useStore((s) => s.template)
  if (compact) {
    return (
      <div className="flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label="Animation style">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={template === t.id}
            title={t.blurb}
            className={`chip shrink-0 ${template === t.id ? 'chip-on' : 'chip-off'}`}
            onClick={() => choose(t.id)}
          >
            {t.emoji} {t.name}
          </button>
        ))}
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Animation style">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={template === t.id}
            onClick={() => choose(t.id)}
            className={`card p-3 text-left transition hover:bg-pine-600/80 ${template === t.id ? 'bg-pine-600/80 ring-2 ring-gold' : ''}`}
          >
            <div className="text-2xl leading-none">{t.emoji}</div>
            <div className="mt-1 font-semibold leading-tight">{t.name}</div>
            <p className="mt-0.5 text-xs leading-snug text-white/70">{t.blurb}</p>
          </button>
        ))}
      </div>
      <Hint />
    </div>
  )
}
