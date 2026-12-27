import { useRef, useState } from 'react'
import { useStore } from '../store'
import type { FaceCharacter, FaceStyle, Subject } from '../types'
import { createVideo, disposeMedia, ensureDuration } from '../engine/media'
import {
  AI_PRESETS,
  isFaceSwapConfigured,
  isVideoFaceSwapConfigured,
  transformFaceImage,
  videoFaceSwap,
  type AiFacePreset,
} from '../services/aiService'
import { DropZone, Notice, Section } from './ui'
import { characterInfo, festivalById } from '../festivals'

const STYLES: { id: FaceStyle; icon: string; label: string }[] = [
  { id: 'original', icon: '🙂', label: 'Original' },
  { id: 'cartoon', icon: '🎨', label: 'Cartoon' },
  { id: 'anime', icon: '🌸', label: 'Anime' },
]


/** Downscale to a sensible upload size (AI models work at ~1024px anyway). */
export async function toUploadJpeg(src: Blob, max = 1024): Promise<Blob> {
  const bmp = await createImageBitmap(src)
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * s)
  c.height = Math.round(bmp.height * s)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Encoding failed'))), 'image/jpeg', 0.9))
}

export async function subjectStill(subject: Subject): Promise<Blob> {
  if (subject.kind === 'image') return toUploadJpeg(await (await fetch(subject.url)).blob())
  const v = createVideo(subject.url)
  await ensureDuration(v)
  v.currentTime = Math.min(0.5, (v.duration || 1) / 2)
  await new Promise((r) => v.addEventListener('seeked', r, { once: true }))
  const c = document.createElement('canvas')
  c.width = v.videoWidth
  c.height = v.videoHeight
  const ctx = c.getContext('2d')!
  if (subject.mirror) {
    ctx.translate(c.width, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(v, 0, 0)
  disposeMedia(v)
  const frame = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Frame capture failed'))), 'image/png'))
  return toUploadJpeg(frame)
}

export function FaceTransformSelector() {
  const mode = useStore((s) => s.mode)
  const subject = useStore((s) => s.subject)
  const faceStyle = useStore((s) => s.faceStyle)
  const faceCharacter = useStore((s) => s.faceCharacter)
  const customFaceUrl = useStore((s) => s.customFaceUrl)
  const visionStatus = useStore((s) => s.visionStatus)
  const set = useStore((s) => s.set)
  const setSubject = useStore((s) => s.setSubject)
  const fest = festivalById(useStore((s) => s.festival))!
  const characters = [...fest.characters.filter((c) => c !== 'none'), 'none' as FaceCharacter, 'custom' as FaceCharacter].map((id) => ({ id, ...characterInfo(id, fest) }))
  const aiPresets = fest.ai
    .map((id) => AI_PRESETS.find((p) => p.id === id))
    .filter((p): p is (typeof AI_PRESETS)[number] => !!p)
    .map((p) => (p.id === 'costume' ? { ...p, label: `${fest.emoji} ${fest.costume ?? 'Festival costume'}` } : p.id === 'pixar3d' ? { ...p, label: `3D ${fest.name} Movie Star` } : p))

  const [aiPreset, setAiPreset] = useState<AiFacePreset>('pixar3d')
  const [aiBusy, setAiBusy] = useState<string | null>(null)
  const [aiError, setAiError] = useState<string | null>(null)
  const previous = useRef<Subject | null>(null)
  const abort = useRef<AbortController | null>(null)

  const imageAi = isFaceSwapConfigured()
  const videoAi = isVideoFaceSwapConfigured()
  const useVideoJob = mode === 'video' && subject?.kind === 'video'
  const aiAvailable = useVideoJob ? videoAi : imageAi

  const runAi = async () => {
    if (!subject) return
    setAiError(null)
    abort.current = new AbortController()
    const signal = abort.current.signal
    try {
      const target = aiPreset === 'custom' && customFaceUrl ? await toUploadJpeg(await (await fetch(customFaceUrl)).blob()) : null
      if (aiPreset === 'custom' && !target) throw new Error('Upload a target face first (choose "Face swap" above).')
      if (useVideoJob) {
        setAiBusy('Uploading clip…')
        const clip = await (await fetch(subject.url)).blob()
        const out = await videoFaceSwap(clip, aiPreset, {
          targetFace: target,
          signal,
          onProgress: (st) => setAiBusy(`AI is working… ${st.progress != null ? Math.round(st.progress * 100) + '%' : st.status}`),
        })
        previous.current = subject
        const url = URL.createObjectURL(out)
        setSubject({ kind: 'video', url, mirror: false, origin: 'ai', duration: subject.duration })
      } else {
        setAiBusy('AI is painting your portrait…')
        const still = await subjectStill(subject)
        const out = await transformFaceImage(still, aiPreset, { targetFace: target, signal, festival: fest.id })
        previous.current = subject
        setSubject({ kind: 'image', url: URL.createObjectURL(out), mirror: false, origin: 'ai' })
      }
      // the AI result already contains the look; drop the instant overlays
      set({ faceStyle: 'original', faceCharacter: 'none' })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setAiError((e as Error).message)
    } finally {
      setAiBusy(null)
    }
  }

  return (
    <div className="space-y-4">
      <Section title="Instant style" hint="Runs on your device in real time, free, and nothing is uploaded.">
        <div className="grid grid-cols-3 gap-2">
          {STYLES.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={faceStyle === o.id}
              onClick={() => set({ faceStyle: o.id })}
              className={`rounded-xl px-2 py-3 text-center ring-1 transition ${faceStyle === o.id ? 'bg-gold text-pine-900 ring-gold' : 'bg-white/5 ring-white/15 hover:bg-white/15'}`}
            >
              <div className="text-2xl">{o.icon}</div>
              <div className="text-sm font-semibold">{o.label}</div>
            </button>
          ))}
        </div>
      </Section>

      <Section title={`${fest.emoji} ${fest.name} props`} hint="AR accessories that follow your face. Works with several faces in a photo.">
        <div className="grid grid-cols-3 gap-2">
          {characters.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={faceCharacter === o.id}
              onClick={() => set({ faceCharacter: o.id })}
              className={`rounded-xl px-2 py-3 text-center ring-1 transition ${faceCharacter === o.id ? 'bg-cranberry ring-cranberry' : 'bg-white/5 ring-white/15 hover:bg-white/15'}`}
            >
              <div className="text-2xl">{o.icon}</div>
              <div className="text-sm font-semibold">{o.label}</div>
            </button>
          ))}
        </div>
        {faceCharacter === 'custom' && (
          <div className="space-y-2">
            <DropZone
              accept="image/png,image/jpeg,image/webp"
              onFile={(f) => {
                if (customFaceUrl) URL.revokeObjectURL(customFaceUrl)
                set({ customFaceUrl: URL.createObjectURL(f) })
              }}
              label={customFaceUrl ? '🔁 Change target face' : '🔁 Upload the face to swap in'}
              sub="A clear, front-facing photo works best"
            />
            {customFaceUrl && <img src={customFaceUrl} alt="Target face" className="h-20 w-20 rounded-xl object-cover ring-1 ring-white/20" />}
            <p className="text-xs text-white/60">The instant swap pastes the face on top. For a realistic blend, use the AI transform below.</p>
          </div>
        )}
        {visionStatus === 'loading' && <Notice>Loading face tracking (about 10 MB, first time only)…</Notice>}
        {!subject && <Notice>Add a photo or video in the previous step to see the effect.</Notice>}
      </Section>

      <Section
        title="AI transform (pro quality)"
        hint={
          aiAvailable
            ? useVideoJob
              ? 'Sends your clip to the AI service for a full video face transformation. This can take a few minutes.'
              : 'Sends a still of your photo to the AI service for a 3D / anime / character portrait.'
            : `Optional: connect a face-swap API (${useVideoJob ? 'VITE_VIDEO_FACE_SWAP_API_URL' : 'VITE_FACE_SWAP_API_URL'}) to turn this on. The instant filters above already work without it.`
        }
      >
        <select className="field" value={aiPreset} disabled={!aiAvailable || !!aiBusy} onChange={(e) => setAiPreset(e.target.value as AiFacePreset)}>
          {aiPresets.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
        <div className="flex gap-2">
          <button type="button" className="btn-gold flex-1" disabled={!aiAvailable || !subject || !!aiBusy} onClick={runAi}>
            {aiBusy ?? '✨ Transform with AI'}
          </button>
          {aiBusy && (
            <button type="button" className="btn-ghost" onClick={() => abort.current?.abort()}>Cancel</button>
          )}
          {!aiBusy && previous.current && subject?.origin === 'ai' && (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setSubject(previous.current)
                previous.current = null
              }}
            >
              Undo
            </button>
          )}
        </div>
        {aiError && <Notice tone="error">{aiError}</Notice>}
      </Section>
    </div>
  )
}
