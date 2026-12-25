import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { SCENES, sceneThumbnail } from '../engine/backgrounds'
import { PHOTO_SCENES } from '../engine/photoScenes'
import { generateBackground, isImageGenConfigured } from '../services/aiService'
import { DropZone, Notice, Section } from './ui'
import { TemplatePicker } from './TemplatePicker'

const PROMPT_IDEAS = ['Gingerbread village at night', 'Snowy Marina Bay with fireworks', 'Candy cane forest', 'Vintage Christmas living room']

export function BackgroundPicker() {
  const background = useStore((s) => s.background)
  const aspect = useStore((s) => s.aspect)
  const set = useStore((s) => s.set)
  const thumbs = useMemo(() => SCENES.map((s) => ({ scene: s, url: sceneThumbnail(s) })), [])
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const aiOn = isImageGenConfigured()

  const setImage = (url: string, name: string) => {
    const prev = useStore.getState().background
    if (prev.kind === 'image' && prev.url.startsWith('blob:')) URL.revokeObjectURL(prev.url)
    set({ background: { kind: 'image', url, name } })
  }

  const onFile = (f: File) => {
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) {
      setError('Please choose a PNG, JPG or WebP image.')
      return
    }
    setError(null)
    setImage(URL.createObjectURL(f), f.name)
  }

  const onGenerate = async () => {
    if (!prompt.trim()) return
    setBusy(true)
    setError(null)
    try {
      const blob = await generateBackground(prompt.trim(), { aspect })
      setImage(URL.createObjectURL(blob), `AI: ${prompt.trim()}`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <Section title="✨ Animation style" hint="A signature look for your card or video. You can change it any time.">
        <TemplatePicker />
      </Section>
      <Section title="🎬 Movie scenes" hint="Cinematic, photo-quality sets. Lights in the picture twinkle in Movie Magic.">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {PHOTO_SCENES.map((p) => {
            const on = background.kind === 'image' && background.url === p.url
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() => setImage(p.url, p.name)}
                className={`group overflow-hidden rounded-xl text-left ring-2 transition ${on ? 'ring-gold' : 'ring-transparent hover:ring-white/40'}`}
              >
                <img src={p.thumb} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover transition group-hover:scale-105" />
                <div className="bg-pine-900/80 px-2 py-1 text-[11px] leading-tight">{p.name}</div>
              </button>
            )
          })}
        </div>
      </Section>
      <Section title="Illustrated scenes">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {thumbs.map(({ scene, url }) => {
            const on = background.kind === 'preset' && background.id === scene.id
            return (
              <button
                key={scene.id}
                type="button"
                aria-pressed={on}
                onClick={() => set({ background: { kind: 'preset', id: scene.id } })}
                className={`group overflow-hidden rounded-xl text-left ring-2 transition ${on ? 'ring-gold' : 'ring-transparent hover:ring-white/40'}`}
              >
                <img src={url} alt="" className="aspect-[4/5] w-full object-cover transition group-hover:scale-105" />
                <div className="bg-pine-900/80 px-2 py-1 text-[11px] leading-tight">{scene.name}</div>
              </button>
            )
          })}
        </div>
      </Section>

      <Section title="Your own picture">
        <DropZone accept="image/png,image/jpeg,image/webp" onFile={onFile} label="📁 Drop an image or tap to upload" sub="PNG, JPG or WebP" />
        {background.kind === 'image' && !background.url.startsWith('/scenes/') && <p className="text-sm text-white/70">Using: {background.name}</p>}
      </Section>

      <Section
        title="AI background"
        hint={aiOn ? 'Describe the scene you dream of.' : 'Optional: connect an image-generation API (VITE_IMAGE_GEN_API_URL) to enable this.'}
      >
        <div className="flex gap-2">
          <input
            className="field"
            placeholder="e.g. Snowy Marina Bay with fireworks"
            value={prompt}
            disabled={!aiOn || busy}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onGenerate()}
          />
          <button type="button" className="btn-gold shrink-0" disabled={!aiOn || busy || !prompt.trim()} onClick={onGenerate}>
            {busy ? 'Painting…' : '✨ Generate'}
          </button>
        </div>
        {aiOn && (
          <div className="flex flex-wrap gap-1.5">
            {PROMPT_IDEAS.map((p) => (
              <button key={p} type="button" className="chip chip-off text-xs" onClick={() => setPrompt(p)}>{p}</button>
            ))}
          </div>
        )}
      </Section>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  )
}
