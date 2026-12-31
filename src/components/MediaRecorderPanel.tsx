import { useStore } from '../store'
import type { AudioSource } from '../types'
import { CameraCapture } from './CameraCapture'
import { FaceMovieCard } from './FaceMovieCard'
import { MovieStarButton } from './MovieStarButton'
import { QuickShare } from './QuickShare'
import { StylePicker } from './StylePicker'
import { TemplatePicker } from './TemplatePicker'
import { VoiceRecorder } from './VoiceRecorder'
import { Chips, Section, Slider, Toggle } from './ui'

export function MediaRecorderPanel() {
  const mode = useStore((s) => s.mode)
  const removeBg = useStore((s) => s.removeBg)
  const transform = useStore((s) => s.transform)
  const subject = useStore((s) => s.subject)
  const cameraActive = useStore((s) => s.cameraActive)
  const voice = useStore((s) => s.voice)
  const audioSource = useStore((s) => s.audioSource)
  const set = useStore((s) => s.set)
  const patchTransform = useStore((s) => s.patchTransform)

  const audioOptions: { id: AudioSource; label: string }[] = [
    ...(voice ? [{ id: 'voice' as const, label: '🎙️ Voice track' }] : []),
    ...(subject?.kind === 'video' ? [{ id: 'clip' as const, label: '🎬 Clip sound' }] : []),
    { id: 'none', label: '🔇 Music only' },
  ]

  return (
    <div className="space-y-4">
      {mode === 'video' && <FaceMovieCard />}
      <StylePicker />
      <Section
        title={mode === 'video' ? 'Your selfie video' : 'Your photo'}
        hint={mode === 'video' ? 'Record up to 30 seconds, or upload a clip. A photo works too, and it will gently bounce to your voice.' : 'Snap a selfie or upload a photo (family photos work too).'}
      >
        <CameraCapture />
      </Section>

      {subject && !cameraActive && (
        <Section title={mode === 'video' ? 'Ready? 🎉' : 'Your card is ready! 🎉'}>
          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wide text-white/60">Animation style</div>
            <TemplatePicker compact />
          </div>
          <MovieStarButton />
          <QuickShare />
        </Section>
      )}

      <Section title="Placement">
        <Toggle checked={removeBg} onChange={(v) => set({ removeBg: v })} label="✂️ Remove background (blend into scene)" />
        <Slider label="Size" value={transform.scale} min={0.2} max={1.6} onChange={(v) => patchTransform({ scale: v })} />
        <div className="grid grid-cols-2 gap-3">
          <Slider label="Left ↔ Right" value={transform.x} min={0} max={1} onChange={(v) => patchTransform({ x: v })} />
          <Slider label="Up ↕ Down" value={transform.y} min={0} max={1.2} onChange={(v) => patchTransform({ y: v })} />
        </div>
        <p className="text-xs text-white/60">Tip: you can also drag your photo on the preview, and pinch or scroll to resize it.</p>
      </Section>

      {mode === 'video' && (
        <Section title="Your voice" hint="Record a greeting or upload a song or voice message.">
          <VoiceRecorder />
          {audioOptions.length > 1 && (
            <div className="space-y-1">
              <div className="text-sm text-white/70">Use as the video's sound:</div>
              <Chips value={audioSource} options={audioOptions} onChange={(v) => set({ audioSource: v })} />
            </div>
          )}
        </Section>
      )}
    </div>
  )
}
